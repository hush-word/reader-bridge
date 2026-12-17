#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
阅读中枢 RSS 桥接
把没有 RSS 的源（aihot API / 纽约时报中文网）转成繁体 RSS，
供 Sip 阅读器订阅。纯标准库 + opencc-python-reimplemented。

用法:
  python3 bridge.py build     # 抓数据生成 RSS 到 feeds/
  python3 bridge.py serve     # 起本地服务 127.0.0.1:8899 托管 feeds/
  python3 bridge.py once      # build + 生成 OPML
"""
import os, re, sys, html, time, gzip, urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone, timedelta
from concurrent.futures import ThreadPoolExecutor
from email.utils import format_datetime
import opencc

BASE = os.path.dirname(os.path.abspath(__file__))
# 输出目录可用环境变量覆盖：服务器定时推送时设为 docs/（Pages 发布目录）
FEEDS = os.environ.get("BRIDGE_FEEDS_DIR") or os.path.join(BASE, "feeds")
os.makedirs(FEEDS, exist_ok=True)

# 本地默认只绑回环；部署到服务器时用环境变量改为 0.0.0.0 和公网地址
BIND_HOST = os.environ.get("BRIDGE_HOST", "127.0.0.1")
BASE_URL = os.environ.get("BRIDGE_BASE_URL", "http://127.0.0.1:8899")

# s2twp = 简体 -> 台湾繁体（用「為」不用异体「爲」，符合用户繁体习惯）
CC = opencc.OpenCC("s2twp")
TZ = timezone(timedelta(hours=8))
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36"


def to_tw(s):
    return CC.convert(s or "").strip()


def fetch(url, timeout=20):
    req = urllib.request.Request(url, headers={
        "User-Agent": UA,
        "Accept-Encoding": "gzip, deflate",
        "Accept-Language": "zh-CN,zh;q=0.9",
    })
    with urllib.request.urlopen(req, timeout=timeout) as r:
        data = r.read()
        enc = r.headers.get("Content-Encoding", "")
        if "gzip" in enc:
            data = gzip.decompress(data)
        return data.decode("utf-8", "ignore")


def esc(s):
    return html.escape(s or "", quote=True)


def rss_date(dt=None):
    return format_datetime(dt or datetime.now(TZ))


def build_rss(channel_title, channel_link, channel_desc, items, tw=True):
    """items: list of dict(title, link, desc, guid, pubdate)
    tw=False 时保留原文（阮一峰源桌面端订的就是原始简体 atom，不转繁体）"""
    now = rss_date()
    conv = to_tw if tw else (lambda s: (s or "").strip())
    parts = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
        "<channel>",
        f"<title>{esc(conv(channel_title))}</title>",
        f"<link>{esc(channel_link)}</link>",
        f"<description>{esc(conv(channel_desc))}</description>",
        "<language>zh-TW</language>",
        f"<lastBuildDate>{now}</lastBuildDate>",
        f"<atom:link href=\"{esc(channel_link)}\" rel=\"self\" type=\"application/rss+xml\" />",
    ]
    for it in items:
        parts.append("<item>")
        parts.append(f"<title>{esc(it.get('title',''))}</title>")
        parts.append(f"<link>{esc(it.get('link',''))}</link>")
        parts.append(f"<guid isPermaLink=\"false\">{esc(it.get('guid') or it.get('link',''))}</guid>")
        parts.append(f"<pubDate>{esc(it.get('pubdate') or now)}</pubDate>")
        d = it.get("desc", "")
        if d:
            parts.append(f"<description>{esc(d)}</description>")
        parts.append("</item>")
    parts += ["</channel>", "</rss>"]
    return "\n".join(parts)


# ---------------- aihot ----------------
def build_aihot():
    """aihot 日报 API -> RSS。返回 items"""
    md = fetch("https://aihot.news/api/v1/agent/daily")
    lines = md.splitlines()
    items = []
    # 形如: 1. [标题](https://aihot.news/items/xxx) · 来源 · 发布于 ... · 分类
    item_re = re.compile(r"^\s*\d+\.\s*\[([^\]]+)\]\((https?://[^\)]+)\)(.*)$")
    cur = None
    for ln in lines:
        m = item_re.match(ln)
        if m:
            if cur:
                items.append(cur)
            title, link, meta = m.group(1), m.group(2), m.group(3)
            # 分类/来源放描述
            tags = meta.strip(" ·-")
            cur = {
                "title": to_tw(title),
                "link": link,
                "guid": "aihot-" + link.rstrip("/").split("/")[-1],
                "desc": to_tw(tags) if tags else "",
                "pubdate": rss_date(),
            }
        elif cur is not None:
            s = ln.strip()
            if s.startswith("摘要：") or s.startswith("摘要:"):
                desc = s.split("：", 1)[-1].lstrip(":").strip()
                cur["desc"] = to_tw(desc)
            elif s.startswith("- 相关：") or s.startswith("原文："):
                pass
    if cur:
        items.append(cur)
    # 去重
    seen, out = set(), []
    for it in items:
        if it["link"] in seen:
            continue
        seen.add(it["link"])
        out.append(it)
    return out


# ---------------- 阮一峰的网络日志（原生 Atom，保留原文简体） ----------------
ATOM_NS = "{http://www.w3.org/2005/Atom}"


def _entry_text(entry, tag):
    el = entry.find(ATOM_NS + tag)
    return (el.text or "").strip() if el is not None else ""


def build_ruanyifeng(limit=20):
    """阮一峰 atom.xml -> RSS items。桌面 Chro 订的就是原始简体 atom，
    这里保留原文（不转繁体），时间用文章原始 published。"""
    xml = fetch("https://www.ruanyifeng.com/blog/atom.xml")
    root = ET.fromstring(xml)
    items = []
    for entry in root.findall(ATOM_NS + "entry"):
        link = ""
        for le in entry.findall(ATOM_NS + "link"):
            if le.get("rel") == "alternate" and le.get("href"):
                link = le.get("href")
                break
        if not link:
            link = _entry_text(entry, "id")
        # 原文是 http，升级为 https（已验证 200）
        link = link.replace("http://www.ruanyifeng.com", "https://www.ruanyifeng.com")
        title = _entry_text(entry, "title")
        summary = _entry_text(entry, "summary")
        ident = _entry_text(entry, "id") or link
        pub = _entry_text(entry, "published") or _entry_text(entry, "updated")
        # ISO8601 -> RFC822，保证浏览器 Date 解析一致
        try:
            dt = datetime.fromisoformat(pub.replace("Z", "+00:00"))
            pubdate = rss_date(dt)
        except Exception:
            pubdate = pub or rss_date()
        items.append({
            "title": title,
            "link": link,
            "guid": "ryf-" + re.sub(r"\W", "", ident)[-32:],
            "desc": summary,
            "pubdate": pubdate,
        })
        if len(items) >= limit:
            break
    return items


# ---------------- 纽约时报中文 ----------------
def nyt_desc(url):
    try:
        h = fetch(url, timeout=15)
        m = re.search(r'<meta[^>]+(?:property="og:description"|name="description")[^>]+content="([^"]+)"', h, re.I)
        if not m:
            m = re.search(r'<meta[^>]+content="([^"]+)"[^>]+(?:property="og:description"|name="description")', h, re.I)
        if m:
            return to_tw(html.unescape(m.group(1)))
    except Exception:
        pass
    return ""


def build_nyt(limit=15, with_desc=True):
    h = fetch("https://cn.nytimes.com/")
    pat = re.compile(r'<a[^>]*href="(/(?:[a-z]+/)?\d{6,8}/[^"]+)"[^>]*title="([^"]+)"', re.I)
    seen = {}
    for href, title in pat.findall(h):
        seen[href] = title.strip()
    rows = list(seen.items())[:limit]
    links = ["https://cn.nytimes.com" + href for href, _ in rows]
    descs = [""] * len(rows)
    if with_desc:
        with ThreadPoolExecutor(max_workers=6) as ex:
            descs = list(ex.map(nyt_desc, links))
    items = []
    for (href, title), link, desc in zip(rows, links, descs):
        items.append({
            "title": to_tw(title),
            "link": link,
            "guid": "nyt-" + href,
            "desc": desc,
            "pubdate": rss_date(),
        })
    return items


def write_feed(name, title, link, desc, items, tw=True):
    xml = build_rss(title, link, desc, items, tw=tw)
    path = os.path.join(FEEDS, name)
    with open(path, "w", encoding="utf-8") as f:
        f.write(xml)
    print(f"  wrote {path}  ({len(items)} items)")


def feed_exists(name):
    p = os.path.join(FEEDS, name)
    return os.path.exists(p) and os.path.getsize(p) > 200


def build_all():
    # 单个源失败不影响其他源：抓取失败时保留该源上一版 feed
    print("building feeds ...")
    try:
        print("  fetching aihot ...")
        aihot = build_aihot()
        write_feed("aihot.xml", "AI 日报 · AIHOT", "https://aihot.news/daily",
                   "每日 AI 要闻，自动转繁体", aihot)
    except Exception as e:
        print(f"  aihot 抓取失败: {e}（保留上一版）", flush=True)
    try:
        print("  fetching 阮一峰的网络日志 ...")
        ryf = build_ruanyifeng()
        write_feed("ruanyifeng.xml", "阮一峰的网络日志", "https://www.ruanyifeng.com/blog/",
                   "阮一峰的网络日志，原文简体", ryf, tw=False)
    except Exception as e:
        print(f"  阮一峰抓取失败: {e}（保留上一版）", flush=True)
        if not feed_exists("ruanyifeng.xml"):
            write_feed("ruanyifeng.xml", "阮一峰的网络日志", "https://www.ruanyifeng.com/blog/",
                       "服务器暂无法访问阮一峰，待网络恢复后自动更新", [], tw=False)
    try:
        print("  fetching 纽约时报中文 ...")
        nyt = build_nyt()
        write_feed("nyt.xml", "纽约时报中文网 · 热门", "https://cn.nytimes.com/",
                   "纽约时报中文网首页热门，自动转繁体", nyt)
    except Exception as e:
        print(f"  纽约时报抓取失败: {e}（保留上一版）", flush=True)
        if not feed_exists("nyt.xml"):
            write_feed("nyt.xml", "纽约时报中文网 · 热门", "https://cn.nytimes.com/",
                       "服务器暂无法访问纽约时报，待网络恢复后自动更新", [])


OPML = """<?xml version="1.0" encoding="UTF-8"?>
<opml version="2.0">
<head>
  <title>阅读中枢 · 小B 定制源</title>
  <dateCreated>{date}</dateCreated>
</head>
<body>
  <outline text="AI 资讯" title="AI 资讯">
    <outline type="rss" text="AI 日报 · AIHOT（繁体）" title="AI 日报 · AIHOT（繁体）" xmlUrl="{base}/aihot.xml" htmlUrl="https://aihot.news/daily" />
  </outline>
  <outline text="深度媒体" title="深度媒体">
    <outline type="rss" text="阮一峰的网络日志" title="阮一峰的网络日志" xmlUrl="{base}/ruanyifeng.xml" htmlUrl="https://www.ruanyifeng.com/blog/" />
    <outline type="rss" text="纽约时报中文网 · 热门（繁体）" title="纽约时报中文网 · 热门（繁体）" xmlUrl="{base}/nyt.xml" htmlUrl="https://cn.nytimes.com/" />
  </outline>
</body>
</opml>
"""


def gen_opml():
    path = os.path.join(BASE, "阅读中枢.opml")
    with open(path, "w", encoding="utf-8") as f:
        f.write(OPML.format(date=rss_date(), base=BASE_URL.rstrip("/")))
    print(f"  wrote {path}")


def serve():
    from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
    import threading
    REFRESH_SEC = 1800  # 每 30 分钟自动重新抓源、刷新 feed
    def refresher():
        while True:
            time.sleep(REFRESH_SEC)
            try:
                print(f"[{datetime.now(TZ):%H:%M}] 自动刷新 feeds ...", flush=True)
                build_all()
                gen_opml()
            except Exception as e:
                print(f"刷新失败: {e}", flush=True)
    threading.Thread(target=refresher, daemon=True).start()
    os.chdir(FEEDS)
    class H(SimpleHTTPRequestHandler):
        def log_message(self, fmt, *args):
            pass
    srv = ThreadingHTTPServer((BIND_HOST, 8899), H)
    print(f"RSS 服务已启动: {BASE_URL}/aihot.xml", flush=True)
    print(f"              {BASE_URL}/ruanyifeng.xml", flush=True)
    print(f"              {BASE_URL}/nyt.xml", flush=True)
    print(f"每 {REFRESH_SEC // 60} 分钟自动刷新", flush=True)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\n已停止")


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "once"
    if cmd == "build":
        build_all()
    elif cmd == "once":
        build_all()
        gen_opml()
    elif cmd == "serve":
        serve()
    else:
        print(__doc__)
