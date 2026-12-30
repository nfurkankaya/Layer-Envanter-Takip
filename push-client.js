(function(){
 'use strict';
 const supported=()=>!window.Capacitor?.isNativePlatform()&&'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
 const keyBytes=value=>Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(value.length/4)*4,'=')),c=>c.charCodeAt(0));
 function enabled(){return localStorage.getItem('layer-push-enabled')==='1'}
 async function registration(){const reg=await navigator.serviceWorker.getRegistration();if(!reg?.active)throw Error('Bildirim altyapısı hazırlanıyor. Uygulamayı tekrar aç.');return reg}
 async function enable(){
  if(!supported())throw Error('Bu cihazda ana ekrana eklenmiş web sürümünden bildirimleri aç.');
  // Ask permission directly from the user's tap, before the network request.
  const permission=Notification.permission==='granted'?'granted':await Notification.requestPermission();
  if(permission!=='granted')throw Error('Telefon ayarlarından bildirim iznini ver.');
  const reg=await registration(),key=await window.layerPushPublicKey();
  let subscription=await reg.pushManager.getSubscription();
  if(subscription){
   const existing=subscription.options?.applicationServerKey;
   if(existing&&new Uint8Array(existing).join(',')!==keyBytes(key).join(',')){await subscription.unsubscribe();subscription=null;}
  }
  const created=!subscription;
  if(created)subscription=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:keyBytes(key)});
  try{await window.layerPushRegister(subscription.toJSON())}
  catch(error){if(created)await subscription.unsubscribe().catch(()=>{});throw error}
  localStorage.setItem('layer-push-enabled','1');
 }
 async function disable(){
  if(!supported()){localStorage.removeItem('layer-push-enabled');return}
  const reg=await navigator.serviceWorker.getRegistration(),subscription=await reg?.pushManager.getSubscription();
  if(subscription){try{await window.layerPushUnregister(subscription.endpoint)}finally{await subscription.unsubscribe();localStorage.removeItem('layer-push-enabled')}}
  else localStorage.removeItem('layer-push-enabled');
 }
 window.layerDisablePush=disable;
 window.LayerPush={supported,enabled,enable,disable};
 let refreshed=false;
 window.addEventListener('layer:render',()=>{if(!refreshed&&document.body.classList.contains('cloud-ready')&&supported()&&enabled()&&navigator.onLine&&Notification.permission==='granted'){refreshed=true;enable().catch(()=>{})}});
 function openNotificationPage(page){
  if(!['prod','fil','orders','prn'].includes(page))return;
  if(!window.layerCanApplyUpdate?.()){toast('Açık işlemini tamamladıktan sonra bildirimleri kontrol et.');return}
  const button=document.querySelector('[data-a="tab"][data-v="'+(page==='fil'?'prod':page==='prn'?'productionJobs':page)+'"]');button?.click();
  if(page==='fil')document.querySelector('[data-module-target="fil"]')?.click();
  if(page==='prn')document.querySelector('[data-module-target="prn"]')?.click();
 }
 let queuedSpool=null;
 function resumeSpool(){
  if(!queuedSpool||!document.body.classList.contains('cloud-ready')||!window.layerCanApplyUpdate?.()||!window.layerOpenSpoolReview)return;
  const review=queuedSpool;queuedSpool=null;window.layerOpenSpoolReview(review);
 }
 function routePush(page,review){
  if(page==='prn'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(review||'')){
   queuedSpool=review;resumeSpool();
   if(queuedSpool&&document.body.classList.contains('cloud-ready'))toast('Açık işlemini bitirince makara seçimi açılacak.');
  }else openNotificationPage(page);
 }
 if('serviceWorker' in navigator)navigator.serviceWorker.addEventListener('message',event=>{if(event.data?.type==='LAYER_PUSH_OPEN')routePush(event.data.page,event.data.spoolReview)});
 document.addEventListener?.('visibilitychange',resumeSpool);
 window.addEventListener('focus',resumeSpool);
 window.addEventListener('online',resumeSpool);
 window.addEventListener('layer:render',()=>{if(queuedSpool)requestAnimationFrame(resumeSpool)});
 if(typeof setInterval==='function')setInterval(()=>{if(queuedSpool&&!document.hidden)resumeSpool()},1500);
 window.addEventListener('layer:render',()=>{
  if(!document.body.classList.contains('cloud-ready'))return;
  const url=new URL(location.href),page=url.searchParams.get('open');if(!page)return;
  const review=url.searchParams.get('spoolReview');
  url.searchParams.delete('open');url.searchParams.delete('spoolReview');history.replaceState(history.state,'',url.toString());requestAnimationFrame(()=>routePush(page,review));
 });
})();

