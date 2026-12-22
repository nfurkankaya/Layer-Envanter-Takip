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
 if('serviceWorker' in navigator)navigator.serviceWorker.addEventListener('message',event=>{if(event.data?.type==='LAYER_PUSH_OPEN')openNotificationPage(event.data.page)});
 window.addEventListener('layer:render',()=>{
  if(!document.body.classList.contains('cloud-ready'))return;
  const url=new URL(location.href),page=url.searchParams.get('open');if(!page)return;
  url.searchParams.delete('open');history.replaceState(history.state,'',url.toString());requestAnimationFrame(()=>openNotificationPage(page));
 });
})();

