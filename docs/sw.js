var CACHE = 'chro-v3';
var CORE = ['./','./index.html','./app.js','./manifest.json','./apple-touch-icon.png','./icon-192.png','./aihot.xml','./ruanyifeng.xml','./nyt.xml'];
var DATA = ['meta','articles','sources','feeds','read_state','behavior','study','hn','social','settings','empty_tables'].map(function(f){return './data/'+f+'.json';});
CORE = CORE.concat(DATA);
self.addEventListener('install',function(e){
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(function(c){return c.addAll(CORE).catch(function(){});}));
});
self.addEventListener('activate',function(e){
  e.waitUntil(caches.keys().then(function(ks){
    return Promise.all(ks.filter(function(k){return k!==CACHE;}).map(function(k){return caches.delete(k);}));
  }).then(function(){return self.clients.claim();}));
});
self.addEventListener('fetch',function(e){
  if(e.request.method!=='GET')return;
  e.respondWith(
    fetch(e.request).then(function(res){
      var copy=res.clone();
      caches.open(CACHE).then(function(c){c.put(e.request,copy).catch(function(){});});
      return res;
    }).catch(function(){return caches.match(e.request);})
  );
});
