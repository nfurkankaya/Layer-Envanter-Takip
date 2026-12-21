const cacheName='layer-shell-workshop-1';
const shell=['./','./index.html','./workshop-model.js?v=1','./workshop-ui.js?v=1','./workshop-qr.js?v=1','./web-supabase.js?v=1','./management.css?v=10','./management-model.js?v=3','./management-ui.js?v=4','./crm.js?v=3','./erp-domain.js?v=2','./erp-planning.js?v=5','./erp-operations.js?v=3','./studio.css?v=8','./features.js?v=27','./cloud-v2.js?v=7','./sync-model.js?v=3','./sync-storage.js?v=2','./supabase-config.js','./layer.svg','./manifest.webmanifest','./icons/layer-192.png','./icons/layer-512.png'];
const urls=new Set(shell.map(path=>new URL(path,self.registration.scope).href));
self.addEventListener('install',event=>event.waitUntil(caches.open(cacheName).then(c=>c.addAll(shell.map(path=>new Request(path,{cache:'reload'}))))));
self.addEventListener('message',event=>{if(event.data==='ACTIVATE_UPDATE')self.skipWaiting()});
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('layer-shell-')&&k!==cacheName).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
// Only cache the public shell of one release; never Supabase or user data.
self.addEventListener('fetch',event=>{
 if(event.request.method!=='GET')return;
 const url=new URL(event.request.url),scope=new URL(self.registration.scope);
 if(event.request.mode==='navigate'&&url.origin===scope.origin&&[scope.pathname,scope.pathname+'index.html'].includes(url.pathname)){
  event.respondWith(caches.open(cacheName).then(async cache=>(await cache.match(new URL('./index.html',scope).href))||fetch(event.request)));return;
 }
 if(urls.has(event.request.url))event.respondWith(caches.open(cacheName).then(async cache=>(await cache.match(event.request))||fetch(event.request)));
});
