const cacheName='layer-shell-20261215-1';
const shell=['./','./index.html','./studio.css?v=4','./features.js?v=17','./cloud.js?v=5','./supabase-config.js','./layer.svg','./manifest.webmanifest','./icons/layer-192.png','./icons/layer-512.png'];
const urls=new Set(shell.map(path=>new URL(path,self.registration.scope).href));
self.addEventListener('install',event=>event.waitUntil(caches.open(cacheName).then(c=>c.addAll(shell))));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('layer-shell-')&&k!==cacheName).map(k=>caches.delete(k))))));
self.addEventListener('fetch',event=>{if(event.request.method==='GET'&&urls.has(event.request.url))event.respondWith(fetch(event.request).catch(()=>caches.match(event.request)))});
