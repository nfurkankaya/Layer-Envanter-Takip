const cacheName='layer-shell-workshop-12';
const shell=['./','./index.html','./push-client.js?v=3','./workshop-model.js?v=6','./workshop-ui.js?v=11','./workshop-qr.js?v=1','./web-supabase.js?v=1','./management.css?v=16','./management-model.js?v=3','./management-ui.js?v=6','./crm.js?v=3','./erp-domain.js?v=3','./erp-planning.js?v=6','./erp-operations.js?v=3','./studio.css?v=8','./features.js?v=34','./cloud-v2.js?v=11','./sync-model.js?v=3','./sync-storage.js?v=2','./supabase-config.js','./layer.svg','./manifest.webmanifest','./icons/layer-192.png','./icons/layer-512.png'];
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

self.addEventListener('push',event=>{
 let payload={};try{payload=event.data?.json()||{}}catch(_){}
 const page=['prod','fil','orders','prn'].includes(payload.page)?payload.page:'home';
 const title=String(payload.title||'Yazıcı Atölyem').slice(0,100),body=String(payload.body||'Yeni atölye bildirimi var.').slice(0,200);
 const spoolReview=page==='prn'&&/^[a-f0-9-]{36}$/i.test(payload.spoolReview||'')?payload.spoolReview:null;
 event.waitUntil(self.registration.showNotification(title,{body,icon:new URL('./icons/layer-192.png',self.registration.scope).href,tag:String(payload.tag||'layer-alert').slice(0,100),data:{page,spoolReview}}));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();const page=['prod','fil','orders','prn'].includes(event.notification.data?.page)?event.notification.data.page:'home';
 event.waitUntil((async()=>{
  const tabs=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  const tab=tabs.find(c=>c.url.startsWith(self.registration.scope));
  const spoolReview=event.notification.data?.spoolReview;
  if(tab){await tab.focus();tab.postMessage({type:'LAYER_PUSH_OPEN',page,spoolReview});return}
  const link=new URL('./',self.registration.scope);link.searchParams.set('open',page);if(spoolReview)link.searchParams.set('spoolReview',spoolReview);await self.clients.openWindow(link.href);
 })());
});
