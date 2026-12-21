import {CapacitorUpdater} from '@capgo/capacitor-updater';
import {App} from '@capacitor/app';
import {Capacitor} from '@capacitor/core';
import {createUpdater} from './live-update-core.cjs';

if(Capacitor.isNativePlatform()){
 let lastInteraction=Date.now(),ready=false,failedBoot=false,currentStatus='checking';
 const messages={checking:'Güncellemeler kontrol ediliyor…',current:'En yeni sürümü kullanıyorsun.',downloading:'Yeni sürüm indiriliyor…',ready:'Yeni sürüm hazır.',applying:'Layer güncelleniyor…',blocked:'Önce açık formu kapat ve bekleyen kayıtların tamamlanmasını bekle.',rollback:'Son sürüm açılamadı. Çalışan sürüm korundu.',error:'Güncelleme kontrolü başarısız. Tekrar deneyebilirsin.',incompatible:'Bu yayın için yeni APK gerekiyor.'};
 function visible(selector){return [...document.querySelectorAll(selector)].some(el=>el.getClientRects().length>0&&!el.closest('[hidden]'));}
 function canApply(manual){
  return ready&&!document.hidden&&typeof window.layerHasUnsyncedChanges==='function'&&!window.layerHasUnsyncedChanges()&&!visible('#feature-modal,.sheet,#layer-conflict,#cloud-login')&&(manual||Date.now()-lastInteraction>10000&&!document.activeElement?.matches('input,textarea,select,[contenteditable=true]'));
 }
 function card(settings){const element=document.createElement('section');element.id='layer-update-card';element.className='box layer-update-card';element.setAttribute('role','status');const heading=document.createElement('b');heading.textContent=settings?'Uygulama güncellemeleri':'Yeni sürüm kullanılabilir';const description=document.createElement('p');description.textContent=messages[currentStatus]||'';const button=document.createElement('button');button.type='button';button.className='pri';button.textContent=['ready','blocked'].includes(currentStatus)?'Yeni sürümü yükle':'Güncellemeleri kontrol et';button.disabled=['checking','downloading','applying'].includes(currentStatus);button.onclick=async()=>{if(['ready','blocked'].includes(currentStatus)){await updater.apply(true);}else{status('checking');await updater.check();}};element.append(heading,description,button);return element;}
 function refreshCard(){const view=document.getElementById('view');if(!view)return;const page=document.body.dataset.managementPage||window.tab;view.querySelector('#layer-update-card')?.remove();if(page==='settings'||page==='home'&&['ready','blocked','downloading','rollback','incompatible'].includes(currentStatus))view.prepend(card(page==='settings'));}
 function status(state){currentStatus=state;refreshCard();let overlay=document.getElementById('layer-native-update');if(state==='applying'){if(!overlay){overlay=document.createElement('div');overlay.id='layer-native-update';overlay.setAttribute('role','status');overlay.style.cssText='position:fixed;inset:0;z-index:1300;display:grid;place-items:center;background:#212b32;color:white;font:16px system-ui';document.body.appendChild(overlay);}overlay.textContent=messages.applying;}else overlay?.remove();}
 for(const event of ['pointerdown','keydown','input'])document.addEventListener(event,()=>lastInteraction=Date.now(),true);
 window.addEventListener('error',()=>{if(!ready)failedBoot=true;});
 const updater=createUpdater({plugin:CapacitorUpdater,runtime:__LAYER_RUNTIME__,builtinVersion:__LAYER_BUNDLE__,manifest:async()=>{const response=await fetch('https://nfurkankaya.github.io/Layer-Envanter-Takip/updates/latest.json',{cache:'no-store',signal:AbortSignal.timeout(15000)});if(!response.ok)throw Error('Güncelleme sunucusuna ulaşılamadı');return response.json();},canApply,status});
 window.addEventListener('layer:render',refreshCard);
 window.addEventListener('layer:boot-ready',async()=>{if(ready||failedBoot||!window.LayerSync||typeof window.render!=='function')return;try{await CapacitorUpdater.notifyAppReady();ready=true;updater.check();}catch(_){/* Native rollback protection remains active. */}});
 App.addListener('appStateChange',({isActive})=>{if(isActive&&ready){lastInteraction=Date.now();updater.check();}});
 setInterval(()=>{if(ready&&!document.hidden)updater.apply();},15000);
 setInterval(()=>{if(ready&&!document.hidden)updater.check();},300000);
}
