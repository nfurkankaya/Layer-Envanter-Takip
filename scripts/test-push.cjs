const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function fixture(){
 const events=[],storage=new Map(),listeners={},key=Buffer.alloc(65,1).toString('base64url');
 let subscription=null,fail=false;
 const reg={active:{},pushManager:{getSubscription:async()=>subscription,subscribe:async options=>{
  events.push('subscribe');subscription={endpoint:'https://fcm.googleapis.com/fcm/send/example',options,
   toJSON(){return {endpoint:this.endpoint,keys:{p256dh:'test',auth:'test'}}},
   async unsubscribe(){events.push('unsubscribe');subscription=null;return true}};return subscription
 }}};
 const context={console,Uint8Array,atob,Notification:{permission:'default',requestPermission:async()=>{events.push('permission');context.Notification.permission='granted';return 'granted'}},
  PushManager:function(){},navigator:{onLine:true,serviceWorker:{getRegistration:async()=>reg,addEventListener(){}}},
  document:{body:{classList:{contains:()=>true}}},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
  addEventListener:(k,f)=>listeners[k]=f,layerPushPublicKey:async()=>{events.push('key');return key},
  layerPushRegister:async()=>{events.push('register');if(fail)throw Error('network')},
  layerPushUnregister:async()=>events.push('unregister')};
 context.window=context;vm.createContext(context);vm.runInContext(fs.readFileSync('push-client.js','utf8'),context);
 return {context,events,fail:v=>fail=v};
}
test('web push permission is requested before network registration and unsubscribe removes local device',async()=>{
 const f=fixture();await f.context.LayerPush.enable();assert.deepEqual(f.events,['permission','key','subscribe','register']);assert(f.context.LayerPush.enabled());
 await f.context.LayerPush.disable();assert.deepEqual(f.events.slice(-2),['unregister','unsubscribe']);assert.equal(f.context.LayerPush.enabled(),false);
});
test('a temporary registration failure does not delete an existing push subscription',async()=>{
 const f=fixture();await f.context.LayerPush.enable();f.fail(true);await assert.rejects(f.context.LayerPush.enable());assert.equal(f.events.filter(x=>x==='unsubscribe').length,0);assert(f.context.LayerPush.enabled());
});
test('native APK does not claim Web Push capability',()=>{const f=fixture();f.context.Capacitor={isNativePlatform:()=>true};assert.equal(f.context.LayerPush.supported(),false)});
test('service worker shows push while no client is open, notification tap opens the relevant application page',async()=>{
 const callbacks={},notifications=[],opened=[];
 const self={registration:{scope:'https://example.com/app/',showNotification:async(title,options)=>notifications.push({title,options})},addEventListener:(name,fn)=>callbacks[name]=fn,clients:{matchAll:async()=>[],openWindow:async url=>opened.push(url)}};
 vm.runInNewContext(fs.readFileSync('sw.js','utf8'),{self,URL});
 let pending;callbacks.push({data:{json:()=>({title:'Kritik filament stoğu',body:'Kalan 20 g',page:'fil',tag:'event'})},waitUntil:p=>pending=p});await pending;
 assert.equal(notifications[0].title,'Kritik filament stoğu');assert.equal(notifications[0].options.tag,'event');
 callbacks.notificationclick({notification:{data:{page:'fil'},close(){}},waitUntil:p=>pending=p});await pending;assert.equal(opened[0],'https://example.com/app/?open=fil');
});
test('service worker offline navigation uses the shell index for shortcut URLs',async()=>{
 const callbacks={},matches=[];
 const self={registration:{scope:'https://example.com/app/'},addEventListener:(name,fn)=>callbacks[name]=fn};
 const caches={open:async()=>({match:async url=>{matches.push(url);return 'offline shell'}})};
 vm.runInNewContext(fs.readFileSync('sw.js','utf8'),{self,caches,URL,fetch:async()=>{throw Error('offline')}});
 let response;callbacks.fetch({request:{method:'GET',mode:'navigate',url:'https://example.com/app/?open=prod'},respondWith:p=>response=p});
 assert.equal(await response,'offline shell');assert.deepEqual(matches,['https://example.com/app/index.html']);
});
test('spool review notification routes the exact request to open or closed app',async()=>{
 const callbacks={},alerts=[],links=[],messages=[],id='44c96783-d76e-4a30-83a5-71cb763dcb02';
 let tabs=[],pending;
 const self={registration:{scope:'https://example.com/app/',showNotification:async(_,options)=>alerts.push(options)},addEventListener:(k,f)=>callbacks[k]=f,clients:{matchAll:async()=>tabs,openWindow:async url=>links.push(url)}};
 vm.runInNewContext(fs.readFileSync('sw.js','utf8'),{self,URL});
 const send=async spoolReview=>{callbacks.push({data:{json:()=>({page:'prn',spoolReview,tag:'spool-'+spoolReview})},waitUntil:p=>pending=p});await pending;callbacks.notificationclick({notification:{data:alerts.at(-1).data,close(){}},waitUntil:p=>pending=p});await pending;};
 await send(id);assert.equal(links[0],'https://example.com/app/?open=prn&spoolReview='+id);
 tabs=[{url:'https://example.com/app/',focus:async()=>{},postMessage:x=>messages.push(x)}];await send(id);assert.equal(messages[0].spoolReview,id);assert.equal(links.length,1);
 await send('not-a-uuid');assert.equal(messages[1].spoolReview,null);
});
test('a pending spool link waits for sign-in and never interrupts an open editor',()=>{
 const callbacks={},opened=[],id='44c96783-d76e-4a30-83a5-71cb763dcb02';
 let ready=false,safe=false;
 const context={URL,navigator:{onLine:true},location:{href:'https://example.com/app/?open=prn&spoolReview='+id},history:{replaceState:(_,__,url)=>context.location.href=url},document:{body:{classList:{contains:()=>ready}}},requestAnimationFrame:f=>f(),addEventListener:(event,listener)=>(callbacks[event]??=[]).push(listener),layerCanApplyUpdate:()=>safe,layerOpenSpoolReview:r=>opened.push(r),toast(){}};
 context.window=context;vm.runInNewContext(fs.readFileSync('push-client.js','utf8'),context);
 const fire=event=>callbacks[event].forEach(f=>f());
 fire('layer:render');assert.equal(opened.length,0);ready=true;fire('layer:render');assert.equal(opened.length,0);
 safe=true;fire('focus');fire('layer:render');assert.deepEqual(opened,[id]);assert.equal(context.location.href,'https://example.com/app/');
});

