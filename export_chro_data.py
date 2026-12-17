#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
从桌面 Chro 的 sip-rss.db 导出全库数据为静态 JSON，供手机端 PWA 读取。
只读桌面数据库，不修改、不删除任何东西。
用法：python3 export_chro_data.py
输出：docs/data/*.json
"""
import sqlite3, json, os, re, html
from datetime import datetime

DB = os.path.expanduser("~/Library/Application Support/ai.qiaomu.sip/sip-rss.db")
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "docs", "data")
os.makedirs(OUT, exist_ok=True)

def jdump(name, obj):
    p = os.path.join(OUT, name)
    with open(p, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
    print(f"  {name:22} {os.path.getsize(p)/1024:8.1f} KB  ({len(obj) if hasattr(obj,'__len__') else '?'} 项)")

def ts_label(ts):
    try:
        ts = int(ts)
        if ts > 1e12: ts //= 1000
        if ts < 1e9: return ""
        d = datetime.fromtimestamp(ts)
        return d.strftime("%Y-%m-%d")
    except Exception:
        return ""

def clean_html(s):
    """去掉 script/style，保留正文结构，前端再渲染。"""
    if not s: return ""
    s = re.sub(r"<(script|style)\b[^>]*>.*?</\1>", "", s, flags=re.S | re.I)
    return s.strip()

c = sqlite3.connect(f"file:{DB}?mode=ro", uri=True)
c.row_factory = sqlite3.Row

print("=== 导出 Chro 全库数据 ===")

# 1. 文章（全量，含全文/译文/中文标题/社交元数据）
arts = []
for r in c.execute("select * from articles order by published_ts desc"):
    d = dict(r)
    social = {}
    if d.get("social_meta_json"):
        try: social = json.loads(d["social_meta_json"])
        except Exception: social = {}
    arts.append({
        "id": d["id"], "source_id": d["source_id"], "source": d["source_name"],
        "origin": d["origin"], "title": d["title"], "title_zh": d["title_zh"] or "",
        "summary": d["summary"] or "", "link": d["link"] or "",
        "image": d["image"] or "", "date": ts_label(d["published_ts"]),
        "ts": d["published_ts"], "content": clean_html(d["content_html"]),
        "rewrite_title": d["rewrite_title"] or "", "rewrite_body": clean_html(d["rewrite_body"]),
        "translation": d["translation_md"] or "", "social": social,
    })
jdump("articles.json", arts)

# 2. 内置源（200）+ 分类
sources = []
for r in c.execute("select * from qiaomu_sources order by divider, name"):
    d = dict(r)
    sources.append({
        "id": d["id"], "name": d["custom_name"] or d["name"],
        "divider": d["divider"] or "其他", "category": d["category"] or "",
        "site": d["site_url"] or "", "subscribed": bool(d["subscribed"]),
    })
jdump("sources.json", sources)

# 3. 自建订阅源
feeds = []
for r in c.execute("select * from personal_feeds order by created_at"):
    d = dict(r)
    feeds.append({
        "id": d["id"], "title": d["title"], "url": d["url"],
        "site": d["site_url"] or "", "kind": d["feed_kind"] or "rss",
        "platform": d["platform"] or "",
    })
jdump("feeds.json", feeds)

# 4. 阅读状态 / 行为 / 学习（真实存在，反映"已读、稍后读、学习"）
read_state = [dict(r) for r in c.execute("select * from read_state order by read_at desc")]
jdump("read_state.json", read_state)

behavior = [dict(r) for r in c.execute("select * from behavior_events order by created_at desc")]
jdump("behavior.json", behavior)

study = [dict(r) for r in c.execute("select * from study_pulse order by day desc")]
jdump("study.json", study)

# 5. HN 讨论（社交功能真实数据）
hn = []
for r in c.execute("select * from hn_discussions"):
    d = dict(r)
    try: story = json.loads(d["story_json"] or "{}")
    except Exception: story = {}
    try: comments = json.loads(d["comments_json"] or "[]")
    except Exception: comments = []
    hn.append({
        "id": d["hn_id"],
        "title": story.get("title", ""), "title_zh": story.get("titleZh", ""),
        "url": story.get("url", ""), "summary_zh": story.get("summaryZh", ""),
        "comments": comments if isinstance(comments, list) else [],
    })
jdump("hn.json", hn)

# 6. 社交动态：从 articles.social_meta 抽取（X/HN/微博等）
social_posts = []
for a in arts:
    sm = a["social"]
    if not sm or not isinstance(sm, dict): continue
    if sm.get("platform") not in ("x", "hn", "weibo", "jike", "twitter"):
        # 首页精选等也带 social_meta，取其中 platform 字段
        pass
    linkcard = sm.get("linkCard") or {}
    social_posts.append({
        "platform": sm.get("platform") or "web",
        "author": sm.get("author") or "", "handle": sm.get("handle") or "",
        "text": (sm.get("text") or a["summary"] or "")[:300],
        "title": linkcard.get("title") or a["title"],
        "url": linkcard.get("url") or a["link"],
        "domain": linkcard.get("domain") or "",
    })
jdump("social.json", social_posts[:60])

# 7. 设置（用户实际开关，用于界面状态对齐）
settings = {}
row = c.execute("select value from kv_settings where key='sip_settings'").fetchone()
if row:
    try: settings = json.loads(row[0])
    except Exception: settings = {}
jdump("settings.json", settings)

# 8. 空功能标记（桌面端本身就空，手机端保留界面显示真实空状态）
empty_tables = {}
for t in ("bookmarks", "highlights", "known_words", "weread_books", "x_bookmarks_meta", "obsidian_sources"):
    try:
        empty_tables[t] = c.execute(f'select count(*) from "{t}"').fetchone()[0]
    except Exception:
        empty_tables[t] = 0
jdump("empty_tables.json", empty_tables)

# 9. 汇总元信息
meta = {
    "exported_at": datetime.now().strftime("%Y-%m-%d %H:%M"),
    "articles": len(arts),
    "articles_with_content": sum(1 for a in arts if a["content"]),
    "articles_with_title_zh": sum(1 for a in arts if a["title_zh"]),
    "sources": len(sources),
    "feeds": len(feeds),
    "dividers": sorted({s["divider"] for s in sources}),
    "read": len(read_state), "social": len(social_posts[:60]), "hn": len(hn),
}
jdump("meta.json", meta)

c.close()
print("\n完成。所有数据只读导出，桌面 Chro 数据库未做任何修改。")
print("汇总：", json.dumps(meta, ensure_ascii=False))
