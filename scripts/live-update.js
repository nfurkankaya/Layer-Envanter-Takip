import {CapacitorUpdater} from '@capgo/capacitor-updater';
import {App} from '@capacitor/app';
import {Capacitor} from '@capacitor/core';
import {createUpdater} from './live-update-core.cjs';

if(Capacitor.isNativePlatform()){
 let lastInteraction=Date.now(),ready=false,failedBoot=false;
 const status=(state)=>{
  let node=document.getElementById('layer-native-update');
  if(!node){node=document.createElement('div');node.id='layer-native-update';node.setAttribute('role','status');node.style.cssText='position:fixed;bottom:calc(65px + env(safe-area-inset-bottom));left:12px;right:12px;z-index:1300;padding:10px 14px;border-radius:12px;background:#212b32;color:white;font:13px system-ui;pointer-events:none';document.body.appendChild(node);}
  node.hidden=state==='error';
  node.textContent=({downloading:'Yeni sürüm indiriliyor…',ready:'Yeni sürüm hazır. İşlemin bitince otomatik uygulanacak.',applying:'Layer güncelleniyor…',rollback:'Son güncelleme açılamadı. Çalışan sürüm korundu.'})[state]||'';
  if(state==='applying'){node.style.inset='0';node.style.borderRadius='0';node.style.display='grid';node.style.placeItems='center';node.style.pointerEvents='auto';}
 };
 for(const event of ['pointerdown','keydown','input'])document.addEventListener(event,()=>lastInteraction=Date.now(),true);
 window.addEventListener('error',()=>{if(!ready)failedBoot=true;});
 const updater=createUpdater({plugin:CapacitorUpdater,runtime:__LAYER_RUNTIME__,builtinVersion:__LAYER_BUNDLE__,
  manifest:async()=>{const response=await fetch('https://nfurkankaya.github.io/Layer-Envanter-Takip/updates/latest.json',{cache:'no-store',signal:AbortSignal.timeout(15000)});if(!response.ok)throw Error('Güncelleme sunucusuna ulaşılamadı');return response.json();},
  canApply:()=>ready&&!document.hidden&&Date.now()-lastInteraction>10000&&typeof window.layerHasUnsyncedChanges==='function'&&!window.layerHasUnsyncedChanges()&&!document.querySelector('#feature-modal,.sheet,#layer-conflict,#cloud-login')&&!document.activeElement?.matches('input,textarea,select,[contenteditable=true]'),status});
 window.addEventListener('layer:boot-ready',async()=>{
  if(ready||failedBoot||!window.LayerSync||typeof window.render!=='function')return;
  try{await CapacitorUpdater.notifyAppReady();ready=true;updater.check();}catch(_){/* Keep native rollback protection armed. */}
 });
 App.addListener('appStateChange',({isActive})=>{if(isActive&&ready){lastInteraction=Date.now();updater.check();}});
 setInterval(()=>{if(ready&&!document.hidden)updater.apply();},15000);
 setInterval(()=>{if(ready&&!document.hidden)updater.check();},300000);
}
