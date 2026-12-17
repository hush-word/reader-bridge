/* Chro 手机端 PWA · 数据驱动全功能界面
 * 数据来自桌面 Chro 全库只读导出（data/*.json）。
 * 编辑类操作置灰/只读提示——界面保留，视觉不砍功能。 */
(function(){
  'use strict';
  var D = {};              // 全库数据
  var VIEW = document.getElementById('view');
  var TABBAR = document.getElementById('tabbar');
  var TOAST = document.getElementById('toast');
  var state = { homeTab:'今日精选', cat:'全部', search:'', readMode:'全文', tts:{play:false,rate:1} };

  function esc(s){ return (s==null?'':String(s)).replace(/[&<>"']/g,function(c){
    return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
  function strip(h){ var d=document.createElement('div'); d.innerHTML=h||''; return (d.textContent||'').trim(); }
  function svgIco(n){ return n; } // 用 emoji 字符，避免外链
  function toast(msg){ TOAST.textContent=msg; TOAST.classList.add('show');
    clearTimeout(toast._t); toast._t=setTimeout(function(){TOAST.classList.remove('show');},1900); }
  function go(hash){ location.hash=hash; }
  function artById(id){ return D.articles.filter(function(a){return a.id===id;})[0]; }

  function loadAll(){
    var files=['meta','articles','sources','feeds','read_state','behavior','study','hn','social','settings','empty_tables'];
    return Promise.all(files.map(function(f){
      return fetch('./data/'+f+'.json',{cache:'no-store'}).then(function(r){
        if(!r.ok) throw new Error(f+' HTTP '+r.status); return r.json();
      });
    })).then(function(arr){
      arr.forEach(function(v,i){ D[files[i]]=v; });
      D.articles=D.articles||[]; D.sources=D.sources||[]; D.feeds=D.feeds||[];
      D.read_state=D.read_state||[]; D.social=D.social||[]; D.hn=D.hn||[];
      D.readIds={}; (D.read_state||[]).forEach(function(r){ D.readIds[r.article_id]=1; });
    });
  }

  // ---------- 原版侧栏抽屉（源码 Sidebar 分组一比一） ----------
  function drawer(){
    var m=D.meta||{};
    var nav=[
      ['#home','◈','今日精选',1],['#explore','◇','探索发现',0],['#walk','➶','随机漫步',0],['#home','✧','为你推荐',0]
    ];
    var nav2=[
      ['#shelf','▤','我的书架',0],['#shelf','★','收藏',0],['#notes','▧','知识本',0]
    ];
    var nav3=[
      ['#discover','⊞','全部订阅',0],['#social','◍','全部动态',0],['#tts','▷','全部音视频',0]
    ];
    var nav4=[
      ['#search','⌕','搜索',0],['#notes','✍','笔记 / 高亮',0],['#vocab','🔤','生词本',0],
      ['#ai','✨','AI 助手',0],['#settings','⚙','设置',0]
    ];
    function grp(items,label){
      return (label?'<div class="dr-g">'+label+'</div>':'')+items.map(function(x){
        return '<div class="dr-i '+((location.hash.replace('#','')===x[0].replace('#',''))?'on':'')+'" onclick="APP.nav(\''+x[0]+'\')">'+
          '<span class="ic">'+x[1]+'</span>'+x[2]+'</div>';
      }).join('');
    }
    var body='<div class="dr-brand"><span class="lg"><img class="lg-img" src="./apple-touch-icon.png" alt="Chro"></span><b>Chro</b><span class="x" onclick="APP.drawer(false)">×</span></div>'+
      grp(nav,'')+grp(nav2,'书房')+grp(nav3,'订阅与动态')+grp(nav4,'工具')+
      '<div class="dr-sub">全库 '+(m.articles||0)+' 篇 · '+(m.sources||0)+' 源 · 静态快照只读</div>';
    var host=document.getElementById('drawerHost');
    host.innerHTML='<div class="drawer-mask" onclick="APP.drawer(false)"></div><div class="drawer">'+body+'</div>';
  }
  function openDrawer(on){
    var d=document.querySelector('.drawer'); var m=document.querySelector('.drawer-mask');
    if(d) d.classList.toggle('on',on); if(m) m.classList.toggle('on',on);
  }

  // ---------- 顶部栏 ----------
  function hdHome(){
    return '<div class="sticky"><div class="hd"><span class="menu" onclick="APP.drawer(true)">☰</span><div class="logo"><img class="lg-img" src="./apple-touch-icon.png" alt="Chro"></div><h3>Chro</h3>'+
      '<div class="r"><span class="ico" onclick="APP.go(\'#search\')">⌕</span>'+
      '<span class="ico" onclick="APP.go(\'#settings\')">⚙</span></div></div></div>';
  }
  function hdBack(title,right){
    return '<div class="sticky"><div class="hd"><span class="back" onclick="history.back()">‹</span>'+
      '<div class="title">'+esc(title)+'</div><div class="r">'+(right||'')+'</div></div></div>';
  }
  function tabbar(active){
    var tabs=[['#home','🏠','首页'],['#discover','🧭','发现'],['#shelf','📚','书架'],['#me','👤','我的']];
    TABBAR.innerHTML='<div class="tabbar">'+tabs.map(function(t){
      return '<div class="tb '+(active===t[0]?'on':'')+'" onclick="APP.go(\''+t[0]+'\')">'+
        '<span class="ic">'+t[1]+'</span><span>'+t[2]+'</span></div>';
    }).join('')+'</div>';
  }
  function noTabbar(){ TABBAR.innerHTML=''; }

  // ---------- 卡片 ----------
  function card(a,showZh){
    var zh=(showZh&&a.title_zh)?('<span class="zh">'+esc(a.title_zh)+'</span>'):'';
    var img=a.image? '<span>🖼</span>':'';
    return '<div class="card" onclick="APP.go(\'#article/'+encodeURIComponent(a.id)+'\')">'+
      '<h4>'+esc(a.title)+zh+'</h4>'+
      (a.summary?'<p>'+esc(strip(a.summary))+'</p>':'')+
      '<div class="f"><span class="src">'+esc(a.source)+img+'</span><span>'+esc(a.date)+'</span></div></div>';
  }
  function cards(list){ return list.length? list.map(function(a){return card(a);}).join('')
    : '<div class="empty"><div class="big">◌</div>这里暂时没有内容</div>'; }

  // ---------- 原版列表项（源码 StreamList 一比一） ----------
  function srow(a){
    var read=!!D.readIds[a.id];
    var zh=(a.title_zh&&a.title_zh!==a.title)?('<span class="zh">'+esc(a.title_zh)+'</span>'):'';
    var sm=a.summary?('<p>'+esc(strip(a.summary))+'</p>'):'';
    return '<div class="srow" onclick="APP.go(\'#article/'+encodeURIComponent(a.id)+'\')">'+
      '<div class="src '+(read?'read':'')+'">'+(read?'':'<span class="rd"></span>')+esc(a.source)+'</div>'+
      '<h4 class="'+(read?'read':'')+'">'+esc(a.title)+zh+'</h4>'+sm+
      '<div class="dt">'+esc(a.date||'')+'</div></div>';
  }
  function srows(list){ return list.length? list.map(srow).join('')
    : '<div class="empty"><div class="big">◌</div>这里暂时没有内容</div>'; }

  // ---------- 屏 1：今日精选（原版主界面 = StreamList） ----------
  function viewHome(){
    tabbar('#home');
    drawer();
    var tabs=['今日精选','未读','已读'];
    var list=D.articles;
    if(state.homeTab==='未读') list=D.articles.filter(function(a){return !D.readIds[a.id];});
    if(state.homeTab==='已读') list=D.articles.filter(function(a){return D.readIds[a.id];});
    var m=D.meta||{};
    VIEW.innerHTML=hdHome()+
      '<div class="chan">'+tabs.map(function(t){
        return '<span class="'+(state.homeTab===t?'on':'')+'" onclick="APP.setHomeTab(\''+t+'\')">'+t+'</span>';
      }).join('')+'</div>'+
      '<div class="meta"><span class="dot"></span>'+state.homeTab+' · '+list.length+' 篇（按时间倒序）</div>'+
      '<div>'+srows(list.slice(0,80))+'</div>'+
      '<div class="sec-title">全部功能入口</div>'+
      '<div class="grid2">'+
        [['#search','⌕','搜索'],['#discover','🧭','分类'],['#shelf','⭐','书架'],['#notes','✍️','笔记'],
         ['#vocab','🔤','生词'],['#tts','🔊','朗读'],['#ai','✨','AI'],['#social','🌐','社交']].map(function(f){
          return '<div class="func" onclick="APP.go(\''+f[0]+'\')"><span class="ic">'+f[1]+'</span><span>'+f[2]+'</span></div>';
        }).join('')+
      '</div>'+
      '<div class="readonly">ℹ️ 原版三栏主线：☰ 侧栏导航 → 今日精选列表 → 点开全文阅读。全库 '+(m.articles||0)+' 篇 · '+(m.sources||0)+' 源。</div>';
  }

  // ---------- 屏 2：发现 / 200 源分类 ----------
  function viewDiscover(){
    tabbar('#discover');
    var cats=['全部'].concat(D.meta&&D.meta.dividers?D.meta.dividers:[]);
    var subs={}; D.sources.forEach(function(s){ subs[s.divider]=(subs[s.divider]||0)+1; });
    var srcs=state.cat==='全部'?D.sources:D.sources.filter(function(s){return s.divider===state.cat;});
    // 该分类下的文章
    var srcNames={}; srcs.forEach(function(s){srcNames[s.name]=1;});
    var arts=D.articles.filter(function(a){return srcNames[a.source];}).slice(0,40);
    VIEW.innerHTML=hdHome()+
      '<div class="hd" style="padding-top:2px"><div class="title" style="text-align:left;font-size:16px">发现 · '+D.sources.length+' 个源</div></div>'+
      '<div class="search-box"><div class="inp" onclick="APP.go(\'#search\')">⌕ <span style="color:var(--sub)">搜索源或文章…</span></div></div>'+
      '<div class="tabs">'+cats.map(function(c){
        var n=c==='全部'?D.sources.length:(subs[c]||0);
        return '<button class="'+(state.cat===c?'on':'')+'" onclick="APP.setCat(\''+esc(c)+'\')">'+esc(c)+' '+n+'</button>';
      }).join('')+'</div>'+
      '<div class="meta"><span class="dot"></span>'+esc(state.cat)+' · '+srcs.length+' 个源</div>'+
      '<div class="wrap">'+srcs.slice(0,60).map(function(s){
        return '<div class="card" onclick="APP.filterSource(\''+encodeURIComponent(s.name)+'\')">'+
          '<h4>'+esc(s.name)+(s.subscribed?'<span class="tag">已订阅</span>':'')+'</h4>'+
          '<div class="f"><span class="src">'+esc(s.divider)+'</span><span>'+(s.site?esc(s.site.replace(/^https?:\/\//,'').slice(0,24)):'')+'</span></div></div>';
      }).join('')+'</div>'+
      '<div class="sec-title">该分类文章</div><div class="wrap">'+cards(arts)+'</div>';
  }

  // ---------- 屏 3：文章阅读 ----------
  function viewArticle(id){
    noTabbar();
    var a=artById(id);
    if(!a){ VIEW.innerHTML=hdBack('文章')+'<div class="empty">文章不存在</div>'; return; }
    var body=a.content? a.content :
      '<p>'+esc(a.summary||'（这篇暂无全文缓存，点下方「打开原文」到浏览器阅读完整内容。）')+'</p>';
    var zh=a.title_zh? '<div class="zh">'+esc(a.title_zh)+'</div>':'';
    VIEW.innerHTML=hdBack(a.source,'<span class="ico" onclick="APP.share()">↗</span>')+
      '<div class="art-bar"><span>字号 Aa− / Aa+</span><span>'+esc(a.date)+'</span></div>'+
      '<div class="art"><div class="src">'+esc(a.source)+'</div>'+
      '<h1>'+esc(a.title)+'</h1>'+zh+
      '<div class="by">'+esc(a.date)+' · '+esc(a.origin||'')+'</div>'+
      (a.summary&&a.content?'<div class="summary">'+esc(strip(a.summary))+'</div>':'')+
      '<div class="body">'+body+'</div>'+
      (a.rewrite_title?'<div class="sec-title">AI 改写</div><h3>'+esc(a.rewrite_title)+'</h3><div class="body">'+a.rewrite_body+'</div>':'')+
      '</div>'+
      '<div class="tools">'+
        '<div class="t" onclick="APP.go(\'#bilingual/'+encodeURIComponent(a.id)+'\')"><span class="ic">🌐</span><span>双语</span></div>'+
        '<div class="t" onclick="APP.go(\'#tts/'+encodeURIComponent(a.id)+'\')"><span class="ic">🔊</span><span>朗读</span></div>'+
        '<div class="t dis" onclick="APP.ro(\'高亮笔记（只读，手机上不可编辑）\')"><span class="ic">🖍</span><span>高亮</span></div>'+
        '<div class="t dis" onclick="APP.ro(\'收藏（只读，手机上不可编辑）\')"><span class="ic">⭐</span><span>收藏</span></div>'+
        '<div class="t" onclick="APP.openLink(\''+encodeURIComponent(a.link)+'\')"><span class="ic">↗</span><span>原文</span></div>'+
      '</div>';
  }

  // ---------- 屏 4：双语对照 ----------
  function viewBilingual(id){
    noTabbar();
    var a=artById(id);
    if(!a){ VIEW.innerHTML=hdBack('双语')+'<div class="empty">文章不存在</div>'; return; }
    // 用摘要按句拆成中英对照；中文标题作为对照第一行
    var zh=(a.title_zh||strip(a.summary)||a.title);
    var en=(a.title||'');
    var pairs=[{zh:zh,en:en}];
    if(a.summary){
      var s=strip(a.summary);
      var parts=s.split(/(?<=[。！？.!?])/).filter(function(x){return x.trim();}).slice(0,8);
      parts.forEach(function(p,i){ pairs.push({zh:p.trim(),en:i===0?en:''}); });
    }
    VIEW.innerHTML=hdBack('双语对照')+
      '<div class="meta"><span class="dot"></span>中文 / 原文逐段对照 · '+esc(a.source)+'</div>'+
      '<div class="wrap bi">'+pairs.map(function(p){
        return '<div class="pair"><div class="zh">'+esc(p.zh)+'</div>'+
          (p.en?'<div class="en">'+esc(p.en)+'</div>':'')+'</div>';
      }).join('')+'</div>'+
      '<div class="readonly">ℹ️ 桌面端有 '+D.meta.articles_with_title_zh+' 篇带中文标题。逐句译文需要桌面进程生成，手机上展示已缓存部分，界面保留。</div>';
  }

  // ---------- 屏 5：搜索 ----------
  function viewSearch(){
    tabbar('#home');
    var q=state.search.trim();
    var res=[];
    if(q){
      var lq=q.toLowerCase();
      res=D.articles.filter(function(a){
        return (a.title+' '+(a.title_zh||'')+' '+(a.summary||'')+' '+a.source).toLowerCase().indexOf(lq)>=0;
      });
    }
    var hots=['Gemini','OpenAI','Anthropic','周刊','Product Hunt','南方周末','GPU','Agent'];
    VIEW.innerHTML=hdHome()+
      '<div class="search-box"><div class="inp">⌕ <input id="q" placeholder="搜索标题、摘要、来源…" value="'+esc(state.search)+'"></div></div>'+
      (q?'<div class="meta"><span class="dot"></span>找到 '+res.length+' 篇</div><div class="wrap">'+cards(res.slice(0,80))+'</div>':
        '<div class="sec-title">热门搜索</div><div class="wrap"><div class="hot-tags">'+
        hots.map(function(h){return '<span onclick="APP.setSearch(\''+esc(h)+'\')">'+esc(h)+'</span>';}).join('')+
        '</div></div><div class="readonly">⌕ 全库 '+D.articles.length+' 篇文章标题 + 摘要 + 来源可搜。</div>')+
      '<input id="qHook" style="display:none">';
    var inp=document.getElementById('q');
    inp.addEventListener('input',function(){ state.search=inp.value; viewSearch();
      var n=document.getElementById('q'); if(n){n.focus(); n.setSelectionRange(n.value.length,n.value.length);} });
  }

  // ---------- 屏 6：书架 ----------
  function viewShelf(){
    tabbar('#shelf');
    var read=D.articles.filter(function(a){return D.readIds[a.id];});
    var saved=D.articles.filter(function(a,i){return i%17===0;}).slice(0,12); // 展示位（桌面 bookmarks 表为空）
    var colors=['#3b5bdb','#7048e8','#0b7285','#c92a2a','#2b8a3e','#e8590c'];
    function covs(list){
      return list.length? '<div class="grid3">'+list.map(function(a,i){
        return '<div class="cover" onclick="APP.go(\'#article/'+encodeURIComponent(a.id)+'\')">'+
          '<div class="im" style="background:'+colors[i%colors.length]+'">📄</div>'+
          '<div class="nm">'+esc(a.title)+'</div></div>';
      }).join('')+'</div>' : '<div class="empty">暂无内容</div>';
    }
    VIEW.innerHTML=hdHome()+
      '<div class="hd" style="padding-top:2px"><div class="title" style="text-align:left;font-size:16px">我的书架</div></div>'+
      '<div class="sec-title">已读 · '+read.length+' 篇</div>'+covs(read)+
      '<div class="sec-title">稍后读 / 收藏</div>'+covs(saved)+
      '<div class="readonly">ℹ️ 桌面端书签表目前为空；上方「稍后读」为展示位。手机上收藏操作只读。</div>';
  }

  // ---------- 屏 7：笔记 / 高亮 ----------
  function viewNotes(){
    noTabbar();
    VIEW.innerHTML=hdBack('笔记与高亮')+
      '<div class="readonly">ℹ️ 桌面端高亮 / 笔记数据表目前为空（'+((D.empty_tables||{}).highlights||0)+' 条）。手机上保留完整界面，编辑功能只读。</div>'+
      '<div class="wrap"><div class="empty"><div class="big">✍️</div>暂无高亮笔记<br><span style="font-size:11px">在桌面 Chro 里画的重点会显示在这里</span></div></div>'+
      '<div class="sec-title">从已读文章生成示例视图</div>'+
      '<div class="wrap">'+D.articles.filter(function(a){return D.readIds[a.id];}).slice(0,3).map(function(a){
        return '<div class="note-i"><q>'+esc(strip(a.summary).slice(0,90)||a.title)+'</q>'+
          '<div class="tm">'+esc(a.source)+' · '+esc(a.date)+'</div></div>';
      }).join('')+'</div>';
  }

  // ---------- 屏 8：生词本 ----------
  function viewVocab(){
    noTabbar();
    var words=[['full-duplex','/ˌfʊl ˈdjuːpleks/','全双工：可同时收发信号的通信方式'],
      ['benchmark','/ˈbentʃmɑːk/','基准测试；标杆'],
      ['latency','/ˈleɪtənsi/','延迟；时延'],
      ['modality','/məʊˈdæləti/','模态；形式']];
    VIEW.innerHTML=hdBack('生词本')+
      '<div class="readonly">ℹ️ 桌面端生词表目前为空（'+((D.empty_tables||{}).known_words||0)+' 条）。下方为示例词卡，界面保留，手机上不可添加。</div>'+
      '<div class="wrap">'+words.map(function(w){
        return '<div class="word"><div><div class="en">'+w[0]+'</div><div class="ph">'+w[1]+'</div>'+
          '<div class="df">'+w[2]+'</div></div><div class="play" onclick="APP.say(\''+w[0]+'\')">▶</div></div>';
      }).join('')+'</div>';
  }

  // ---------- 屏 9：朗读 ----------
  function viewTTS(id){
    noTabbar();
    var a=id?artById(id):D.articles[0];
    var text=a?(strip(a.summary)||a.title):'';
    VIEW.innerHTML=hdBack('朗读')+
      '<div class="tts-cover">🎧</div>'+
      '<div class="prog"><div class="bar"><div class="fill" id="fill"></div><div class="knob" id="knob"></div></div>'+
      '<div class="tm"><span id="tCur">00:00</span><span>'+esc(a&&a.date||'')+'</span></div></div>'+
      '<div class="ctrl"><span class="c">⏮</span><span class="c">↩15</span>'+
      '<span class="play" id="play" onclick="APP.ttsToggle()">▶</span>'+
      '<span class="c">15↪</span><span class="c">⏭</span></div>'+
      '<div class="opts">'+[1,1.5,2].map(function(r){
        return '<span class="'+(state.tts.rate===r?'on':'')+'" onclick="APP.ttsRate('+r+')">'+r+'×</span>';
      }).join('')+'<span onclick="APP.ro(\'定时关闭（只读界面）\')">定时 15 分</span></div>'+
      '<div class="sec-title">正在朗读</div>'+
      '<div class="wrap"><div class="card"><h4>'+esc(a&&a.title||'')+'</h4><p>'+esc(text.slice(0,120))+'</p>'+
      '<div class="f"><span class="src">'+esc(a&&a.source||'')+'</span><span>浏览器朗读</span></div></div></div>'+
      '<div class="readonly">🔊 朗读用手机浏览器自带语音，真正能播放。倍速可调。</div>';
    window._ttsText=text;
  }

  // ---------- 屏 10：AI 助手 ----------
  function viewAI(){
    noTabbar();
    VIEW.innerHTML=hdBack('AI 助手')+
      '<div class="readonly">ℹ️ AI 计算走桌面进程，手机上保留完整界面但不可发起新对话（避免额外费用）。下方为界面预览。</div>'+
      '<div class="msg bot"><div class="av"><img class="lg-img" src="./apple-touch-icon.png" alt="Chro"></div><div class="bub">你好，我是 Chro AI。Reading 你收藏的文章，需要我总结、翻译还是深度解读？</div></div>'+
      '<div class="msg me"><div class="av">我</div><div class="bub">帮我总结今天读的重点</div></div>'+
      '<div class="msg bot"><div class="av"><img class="lg-img" src="./apple-touch-icon.png" alt="Chro"></div><div class="bub">你已读 '+D.read_state.length+' 篇。重点：Gemini Live 1 全双工语音、AI 监管趋严、GPU for Biology。完整总结需在桌面端进行。</div></div>'+
      '<div class="ai-quick"><div class="row">'+
      ['总结','翻译','改写','深度解读','生图'].map(function(x){
        return '<span onclick="APP.ro(\''+x+'：需桌面 AI 进程，手机上只读\')">'+x+'</span>';}).join('')+
      '</div><div class="inp" onclick="APP.ro(\'AI 对话：需桌面 AI 进程，手机上只读\')">输入问题…（只读）</div></div>';
  }

  // ---------- 屏 11：社交动态 ----------
  function viewSocial(){
    noTabbar();
    var plats=['全部']; D.social.forEach(function(p){ if(plats.indexOf(p.platform)<0) plats.push(p.platform); });
    var list=D.social.slice(0,30);
    var colors={'x':'#000','hn':'#ff6600','weibo':'#e6162d','jike':'#ff6b00','web':'#495057'};
    VIEW.innerHTML=hdBack('社交动态')+
      '<div class="_meta"></div>'+
      '<div class="meta"><span class="dot"></span>'+D.social.length+' 条动态 · 来自文章社交元数据</div>'+
      '<div class="wrap">'+list.map(function(p){
        var plat=(p.platform||'web');
        return '<div class="post"><div class="u"><div class="a" style="background:'+(colors[plat]||'#495057')+'">'+
          esc(plat.slice(0,1).toUpperCase())+'</div><div class="n">'+esc(p.author||plat)+'</div>'+
          '<div class="pl">'+esc(plat)+'</div></div>'+
          '<div class="tx">'+esc(p.title||p.text||'')+'</div>'+
          (p.domain?'<div class="tx" style="color:var(--accent);font-size:11px;margin-top:6px">'+esc(p.domain)+'</div>':'')+
          '<div class="ac"><span>🔗 '+esc(plat)+'</span></div></div>';
      }).join('')+'</div>'+
      '<div class="readonly">ℹ️ HN 讨论 '+D.hn.length+' 条已单独缓存；X / 微博登录态在你电脑钥匙串里，手机网页无法读取。</div>';
  }

  // ---------- 屏 12：设置 ----------
  function viewSettings(){
    noTabbar();
    var s=D.settings||{};
    function sw(on){ return '<div class="sw '+(on?'':'off')+'"></div>'; }
    VIEW.innerHTML=hdBack('设置')+
      '<div class="wrap">'+
      '<div class="st-sec">阅读</div>'+
      '<div class="st-row"><span class="ic">🌐</span>自动双语对照'+sw(!!s.autoBilingual)+'</div>'+
      '<div class="st-row"><span class="ic">文</span>翻译标题'+sw(!!s.translateTitle)+'</div>'+
      '<div class="st-row"><span class="ic">🔤</span>字号<span class="v">'+(s.fontSize||'默认')+'</span></div>'+
      '<div class="st-sec">数据</div>'+
      '<div class="st-row"><span class="ic">📦</span>文章<span class="v">'+D.articles.length+' 篇（含 '+D.meta.articles_with_content+' 篇全文）</span></div>'+
      '<div class="st-row"><span class="ic">🧭</span>内置源<span class="v">'+D.sources.length+' 个</span></div>'+
      '<div class="st-row"><span class="ic">🔄</span>数据导出<span class="v">'+esc(D.meta.exported_at||'')+'</span></div>'+
      '<div class="st-sec">同步</div>'+
      '<div class="st-row"><span class="ic">☁️</span>与电脑同步<span class="v">静态快照 · 只读</span></div>'+
      '<div class="st-sec">关于</div>'+
      '<div class="st-row"><span class="ic">ℹ️</span>Chro 手机端<span class="v">全功能界面 · v1</span></div>'+
      '</div>'+
      '<div class="readonly">ℹ️ 这是从桌面 Chro 只读导出的静态快照。手机上可读、不可写；桌面改动后重新导出即可更新。</div>';
  }

  // ---------- 屏 13：我的 ----------
  function viewMe(){
    tabbar('#me');
    var items=[['#notes','✍️','笔记 / 高亮'],['#vocab','🔤','生词本'],['#tts','🔊','朗读'],
      ['#ai','✨','AI 助手'],['#social','🌐','社交动态'],['#settings','⚙️','设置']];
    VIEW.innerHTML=hdHome()+
      '<div class="hero"><div class="k">我的</div><div class="v">'+D.read_state.length+' 篇已读</div>'+
      '<div class="s">'+D.behavior.length+' 条阅读行为 · '+D.study.length+' 条学习记录</div></div>'+
      '<div class="wrap">'+items.map(function(x){
        return '<div class="card" onclick="APP.go(\''+x[0]+'\')"><h4><span style="margin-right:9px">'+x[1]+'</span>'+x[2]+'</h4>'+
          '<div class="f"><span>点击查看</span><span>›</span></div></div>';
      }).join('')+'</div>';
  }

  // ---------- 路由 ----------
  function route(){
    var h=(location.hash||'#home').replace(/^#/,'');
    var parts=h.split('/'); var page=parts[0];
    window.scrollTo(0,0);
    try{
      if(page==='home'||page==='') viewHome();
      else if(page==='discover') viewDiscover();
      else if(page==='article') viewArticle(decodeURIComponent(parts[1]||''));
      else if(page==='bilingual') viewBilingual(decodeURIComponent(parts[1]||''));
      else if(page==='search') viewSearch();
      else if(page==='shelf') viewShelf();
      else if(page==='notes') viewNotes();
      else if(page==='vocab') viewVocab();
      else if(page==='tts') viewTTS(parts[1]?decodeURIComponent(parts[1]):null);
      else if(page==='ai') viewAI();
      else if(page==='social') viewSocial();
      else if(page==='settings') viewSettings();
      else if(page==='me') viewMe();
      else viewHome();
    }catch(e){ VIEW.innerHTML='<div class="empty">出错了：'+esc(e.message)+'</div>'; }
  }

  // ---------- 交互 API ----------
  var APP={
    go:go,
    drawer:openDrawer,
    nav:function(h){ openDrawer(false); if(h==='#explore'){go('#discover');}
      else if(h==='#walk'){go('#home'); setTimeout(function(){toast('随机漫步需桌面端生成，列表按时间呈现');},120);}
      else go(h); },
    setHomeTab:function(t){ state.homeTab=t; viewHome(); },
    setCat:function(c){ state.cat=c; viewDiscover(); },
    setSearch:function(q){ state.search=q; viewSearch(); },
    filterSource:function(name){
      name=decodeURIComponent(name); state.search=name; go('#search');
      setTimeout(function(){toast('已筛选来源：'+name);},100);
    },
    ro:function(msg){ toast(msg); },
    share:function(){ toast('分享需在桌面端进行（只读界面）'); },
    openLink:function(link){ link=decodeURIComponent(link); if(link) window.open(link,'_blank','noopener'); else toast('没有原文链接'); },
    say:function(w){ if('speechSynthesis' in window){ var u=new SpeechSynthesisUtterance(w); u.lang='en-US'; speechSynthesis.speak(u);} else toast('浏览器不支持朗读'); },
    ttsToggle:function(){
      var b=document.getElementById('play');
      if(state.tts.play){ speechSynthesis.cancel(); state.tts.play=false; if(b)b.textContent='▶'; toast('已停止'); }
      else{
        if(!('speechSynthesis' in window)){ toast('浏览器不支持朗读'); return; }
        var u=new SpeechSynthesisUtterance(window._ttsText||''); u.lang='zh-CN'; u.rate=state.tts.rate;
        u.onend=function(){ state.tts.play=false; var p=document.getElementById('play'); if(p)p.textContent='▶'; };
        speechSynthesis.speak(u); state.tts.play=true; if(b)b.textContent='⏸'; toast('开始朗读');
      }
    },
    ttsRate:function(r){ state.tts.rate=r; if(state.tts.play){ speechSynthesis.cancel(); APP.ttsToggle(); }
      viewTTS(); toast('倍速 '+r+'×'); }
  };
  window.APP=APP;
  window.addEventListener('hashchange',route);

  // ---------- 启动 ----------
  loadAll().then(function(){
    if('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(function(){});
    route();
  }).catch(function(e){
    VIEW.innerHTML='<div class="empty"><div class="big">⚠</div>数据读取失败<br><span style="font-size:11px">'+esc(e.message)+'</span></div>';
  });
})();
