const cacheName='layer-shell-management-6';
const shell=['./','./index.html','./management.css?v=8','./management-model.js?v=3','./management-ui.js?v=4','./crm.js?v=3','./erp-domain.js?v=2','./erp-planning.js?v=4','./erp-operations.js?v=2','./studio.css?v=7','./features.js?v=26','./cloud-v2.js?v=5','./sync-model.js?v=3','./sync-storage.js?v=2','./supabase-config.js','./layer.svg','./manifest.webmanifest','./icons/layer-192.png','./icons/layer-512.png'];
const urls=new Set(shell.map(path=>new URL(path,self.registration.scope).href));
self.addEventListener('install',event=>event.waitUntil(caches.open(cacheName).then(c=>c.addAll(shell.map(path=>new Request(path,{cache:'reload'}))))));
self.addEventListener('message',event=>{if(event.data==='ACTIVATE_UPDATE')self.skipWaiting()});
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('layer-shell-')&&k!==cacheName).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
// Only cache the public shell of one release; never Supabase or user data.
self.addEventListener('fetch',event=>{if(event.request.method==='GET'&&urls.has(event.request.url))event.respondWith(caches.open(cacheName).then(async cache=>(await cache.match(event.request))||fetch(event.request)))});
