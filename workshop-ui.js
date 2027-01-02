(function(){
 'use strict';
 const W=window.LayerWorkshop,M=window.LayerManagementModel,D=window.LayerERPDomain;
 const e=esc,n=v=>Number.isFinite(Number(v))?Number(v):0;
 const button=(action,label,id='',extra='')=>'<button type="button" class="sm" data-workshop="'+action+'" data-id="'+e(id)+'" '+extra+'>'+label+'</button>';
 const section=(title,body,actions='')=>'<section class="box workshop-panel"><div class="feature-head"><h2>'+title+'</h2>'+actions+'</div>'+body+'</section>';
 const table=(headers,rows)=>rows.length?'<div class="management-table-wrap"><table class="management-table"><thead><tr>'+headers.map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(cell=>'<td>'+cell+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>':'<p class="about-note">Henüz yeterli kayıt yok.</p>';
 const date=()=>M.today();
 let scanStream=null,scanTick=null,calendarShift=0,bambuAccountStatus=null,bambuStatusAt=0,bambuStatusLoading=false;
 function modal(title,body){if(document.getElementById('feature-modal'))return null;const el=document.createElement('div');el.className='feature-modal-back';el.id='feature-modal';el.innerHTML='<div class="feature-modal" role="dialog" aria-modal="true"><div class="feature-head"><h2>'+title+'</h2><button type="button" class="sm" data-workshop="close" data-x="workshop-cancel">Kapat</button></div>'+body+'</div>';document.body.appendChild(el);return el;}
 function stopCamera(){clearInterval(scanTick);scanStream?.getTracks().forEach(t=>t.stop());scanStream=null;}
 function close(){stopCamera();document.getElementById('feature-modal')?.remove()}
 function printerStatus(p){const cloud=p.bambuCloudTelemetry,lan=p.bambuTelemetry;
  const t=Date.now()-Date.parse(lan?.reportedAt)<120000?lan:cloud,age=Date.now()-Date.parse(t?.reportedAt);
  if(!t||!Number.isFinite(age)||age>(t.source==='cloud'?720000:120000))return '<span class="status-pill">Bağlantı bekleniyor</span>';
  const labels={IDLE:'Boşta',RUNNING:'Baskıda',PREPARE:'Hazırlanıyor',PAUSE:'Duraklatıldı',FINISH:'Tamamlandı',FAILED:'Başarısız',SLICING:'Dilimleniyor',INIT:'Hazırlanıyor',INITING:'Hazırlanıyor',OFFLINE:'Çevrimdışı',UNKNOWN:'Durum bekleniyor'};
  return '<span class="status-pill">'+e(labels[t.state]||t.state)+'</span>'+(t.task?'<p>'+e(t.task)+'</p>':'')+(t.percent!=null&&['RUNNING','PAUSE','PREPARE'].includes(t.state)?'<progress max="100" value="'+n(t.percent)+'"></progress><small>%'+n(t.percent)+' · '+(t.remainingMinutes==null?'Süre bekleniyor':n(t.remainingMinutes)+' dk kaldı')+'</small>':'')+'<small>'+[t.nozzle==null?'':n(t.nozzle)+'°C nozul',t.bed==null?'':n(t.bed)+'°C tabla'].filter(Boolean).join(' · ')+'</small>';
 }
 function matchInbox(){
  const active=window.LayerPush?.enabled()&&window.Notification?.permission==='granted';
  return '<div class="spool-inbox"><div><b>Makara eşleştirmeleri</b><small>'+e(active?'Eşleşmeyen baskılar için telefon bildirimi açık.':'Eşleşmeyen baskıları buradan inceleyebilirsin.')+'</small></div><div class="row">'+button('spool-inbox','Bekleyenleri aç')+(!active&&window.LayerPush?.supported()?button('push-enable','Telefon bildirimlerini aç'):'')+'</div></div>';
 }
 async function openSpoolReview(review){
  const panel=modal('Makara eşleştirme','<div id="spool-body" role="status">Baskı bilgisi alınıyor…</div>');if(!panel)return;
  const body=panel.querySelector('#spool-body');
  try{
   const list=await window.layerSpoolPending(review);
   if(!panel.isConnected)return;
   if(!list.length){body.textContent=review?'Bu baskı zaten işlendi veya artık eşleştirme beklemiyor.':'Bekleyen makara eşleştirmesi yok.';return;}
   if(!review){body.innerHTML=list.map(r=>'<div class="bambu-map"><div><b>'+e(r.task.title)+'</b><small>'+e(r.name)+' · '+e(timestamp(r.task.endTime))+' · '+e(r.task.weight??'—')+' g</small></div>'+button('spool-open','Makara seç',r.id)+'</div>').join('');return;}
   const {name,task}=list[0];
   body.innerHTML='<div><h3>'+e(task.title)+'</h3><small>'+e(name)+' · '+e(timestamp(task.endTime))+'</small></div><p class="about-note">'+e(task.reason||'Kullandığın makarayı seç.')+'</p>'+
    task.materials.map(m=>{
     const candidates=S.fil.filter(f=>!f.archivedAt&&!f.removedAt&&W.materialKey(f.material||f.type)===W.materialKey(m.type));
     const suggestion=W.smartSpool(S,m),suggested=suggestion.candidates;
     const printer=S.set.printers.find(p=>p.id===list[0].printerId),key=W.cloudMaterialKey(m);
     const selected=task.materials.length>1?(printer?.bambuSpoolMap?.[key]||suggestion.spoolId):null;
     candidates.sort((a,b)=>Number(suggested.includes(b.id))-Number(suggested.includes(a.id))||Number(b.opened)-Number(a.opened));
     return '<label class="spool-choice"><span><i class="bambu-dot" style="display:inline-block;background:'+e(/^#[a-f0-9]{6}$/i.test(m.color)?m.color:'#888')+'"></i> '+e(m.type)+' · '+e(m.color)+' · <b>'+e(m.grams)+' g</b></span><select data-spool-choice-review><option value="">Kullanılan makarayı seç</option>'+candidates.map(f=>'<option value="'+e(f.id)+'" '+(n(f.left)<Number(m.grams)?'disabled':selected===f.id?'selected':'')+'>'+e([f.brand,f.material||f.type,f.color].filter(Boolean).join(' · '))+' · '+e(f.left)+' g · '+(f.opened?'Açık':'Kapalı')+' · '+e(String(f.id).slice(-5))+'</option>').join('')+'</select></label>';
    }).join('')+'<p class="about-note">Bambu’nun bildirdiği gramaj seçtiğin makaradan düşer. Uygulama bu yazıcıdaki yuva, tür ve rengi sonraki baskılar için hatırlar.</p><p role="alert" id="spool-alert"></p>'+button('spool-confirm','Stoktan düş ve eşleşmeyi hatırla',review);
  }catch(error){body.textContent=error.message||'Baskı bilgisi alınamadı.';body.insertAdjacentHTML('beforeend',button('spool-open','Tekrar dene',review||''));}
 }
 window.layerOpenSpoolReview=openSpoolReview;
 async function confirmSpools(b){
  const panel=b.closest('#feature-modal'),notice=panel.querySelector('#spool-alert'),selects=[...panel.querySelectorAll('[data-spool-choice-review]')];
  if(b.disabled)return;
  const ids=selects.map(s=>s.value);if(!ids.length||ids.some(id=>!id)){notice.textContent='Her renk için kullandığın makarayı seç.';return;}
  b.disabled=true;notice.textContent='Stok kontrol ediliyor…';
  try{
   const result=await window.layerSpoolConfirm(b.dataset.id,ids);
   if(panel.isConnected)close();
   toast(result.already?'Bu baskı daha önce işlendi.':Number(result.grams).toLocaleString('tr-TR',{maximumFractionDigits:2})+' g stoktan düşüldü. Eşleşme kaydedildi.');
   await window.layerSpoolSync().catch(()=>toast('İşlem kaydedildi. Ekran sonraki kontrolde güncellenecek.'));
  }catch(error){notice.textContent=error.message||'Kayıt doğrulanamadı. Yeniden dene.';b.disabled=false;}
 }
 const bambuViews=new Map();
 const bambuTabs=[['monitor','Baskı durumu'],['ams','AMS ve makaralar'],['history','Baskı geçmişi'],['rules','Otomatik üretim'],['connection','Bağlantı']];
 // Optional browser connections. Credentials stay out of S, backups and URL parameters.
 const protocols={
  moon:['Klipper / Moonraker','printer/objects/query?print_stats&virtual_sdcard&extruder&heater_bed'],
  octo:['OctoPrint','api/job'],
  prusa:['PrusaLink v1','api/v1/status']
 };
 const connections=new Map();
 // Local HTTPS printers: persist only on the signed-in device, separate from backups.
 let deviceOwner=null,deviceEpoch=0;
 function linkStore(){
  return new Promise((resolve,reject)=>{
   const req=indexedDB.open('workshop-printer-links',1);
   req.onupgradeneeded=()=>req.result.createObjectStore('links');
   req.onsuccess=()=>resolve(req.result);
   req.onerror=()=>reject(req.error);
  });
 }
 async function linkIO(owner,id,op,value){
  const db=await linkStore();
  try{return await new Promise((resolve,reject)=>{
   const tx=db.transaction('links',op==='read'?'readonly':'readwrite'),store=tx.objectStore('links');
   const key=[owner,String(id)];
   const request=op==='read'?store.get(key):op==='save'?store.put(value,key):store.delete(key);
   tx.oncomplete=()=>resolve(request.result);tx.onabort=()=>reject(tx.error);tx.onerror=()=>reject(tx.error);
  });}finally{db.close();}
 }
 const context=(owner,id)=>new TextEncoder().encode(JSON.stringify([owner,String(id)]));
 async function rememberLink(owner,id,link){
  const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const value=new TextEncoder().encode(JSON.stringify([link.kind,link.address,link.key]));
  const bytes=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:context(owner,id)},key,value);
  await linkIO(owner,id,'save',{key,iv,bytes});
 }
 const restoring=new Set();
 async function restoreDevices(){
  const owner=deviceOwner,epoch=deviceEpoch;
  if(!owner||!document.body.classList.contains('cloud-ready'))return;
  for(const p of S.set.printers){
   const id=String(p.id);
   if(p.removedAt||connections.has(id)||restoring.has(id))continue;
   restoring.add(id);
   try{
    const item=await linkIO(owner,id,'read');if(!item)continue;
    const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:item.iv,additionalData:context(owner,id)},item.key,item.bytes);
    const [kind,address,key]=JSON.parse(new TextDecoder().decode(raw));
    if(epoch!==deviceEpoch||connections.has(id))return;
    connections.set(id,{kind,address,key,url:deviceUrl(address,kind)});paintDevice(id);void pollDevice(id);
   }catch{if(epoch===deviceEpoch)toast('Bu cihazdaki yazıcı bağlantısı okunamadı.');}
   finally{restoring.delete(id);}
  }
 }
 window.addEventListener('workshop:owner',event=>{deviceOwner=event.detail;deviceEpoch++;void restoreDevices()});

 function deviceReading(kind,body){
  const moon=body?.result?.status;
  let state,task,percent,seconds,nozzle,bed;
  if(kind==='moon'){
   state=moon?.print_stats?.state;task=moon?.print_stats?.filename;
   if(moon?.virtual_sdcard?.progress!=null)percent=moon.virtual_sdcard.progress*100;
   nozzle=moon?.extruder?.temperature;bed=moon?.heater_bed?.temperature;
  }else if(kind==='octo'){
   state=body?.state;task=body?.job?.file?.display||body?.job?.file?.name;
   percent=body?.progress?.completion;seconds=body?.progress?.printTimeLeft;
  }else{
   state=body?.printer?.state;percent=body?.job?.progress;seconds=body?.job?.time_remaining;
   nozzle=body?.printer?.temp_nozzle;bed=body?.printer?.temp_bed;
  }
  if(typeof state!=='string'||!state.trim())throw Error('Yanıt seçilen bağlantı türüyle uyuşmuyor.');
  const states={printing:'RUNNING',busy:'PREPARE',paused:'PAUSE',pausing:'PAUSE',standby:'IDLE',idle:'IDLE',ready:'IDLE',operational:'IDLE',finished:'FINISH',complete:'FINISH',cancelled:'FAILED',error:'FAILED',offline:'OFFLINE',closed:'OFFLINE',stopped:'FAILED',attention:'PAUSE',connecting:'INIT',cancelling:'PAUSE'};
  const now=new Date().toISOString();
  return {state:states[state.trim().toLowerCase()]||'UNKNOWN',reportedAt:now,detailAt:now,task:typeof task==='string'?task.slice(0,180):'',percent:Number.isFinite(percent)?Math.min(100,Math.max(0,Math.round(percent))):null,remainingMinutes:Number.isFinite(seconds)&&seconds>=0?Math.ceil(seconds/60):null,nozzle:Number.isFinite(nozzle)?Math.round(nozzle):null,bed:Number.isFinite(bed)?Math.round(bed):null};
 }
 function deviceUrl(value,kind){
  let url;try{url=new URL(value)}catch{throw Error('Yazıcının tam HTTPS adresini gir.')}
  if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash||!Object.hasOwn(protocols,kind))throw Error('Kullanıcı bilgisi ve sorgu içermeyen bir HTTPS adresi gir.');
  if(!url.pathname.endsWith('/'))url.pathname+='/';
  return new URL(protocols[kind][1],url).href;
 }
 async function readDevice(link){
  const abort=new AbortController(),timeout=setTimeout(()=>abort.abort(),10000);
  link.abort=abort;
  try{
   const response=await fetch(link.url,{method:'GET',mode:'cors',redirect:'error',cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal:abort.signal,headers:link.key?{'X-Api-Key':link.key}:{}});
   if(!response.ok)throw Error([401,403].includes(response.status)?'Yetki reddedildi. API anahtarını kontrol et.':'Yazıcı yanıtı '+response.status+' · Adresi ve bağlantı türünü kontrol et.');
   return deviceReading(link.kind,await response.json());
  }catch(err){
   if(err.name==='AbortError')throw Error('Yazıcı zamanında yanıt vermedi.');
   if(err instanceof TypeError)throw Error('Erişilemedi. Ağı, HTTPS sertifikasını ve tarayıcı erişim iznini (CORS) kontrol et.');
   if(err instanceof SyntaxError)throw Error('Yazıcı geçerli veri göndermedi.');
   throw err;
  }finally{clearTimeout(timeout);link.abort=null;}
 }
 function detach(id){
  const link=connections.get(id);connections.delete(id);
  if(link){link.abort?.abort();link.key='';}
 }
 function directPanel(p){
  const link=connections.get(String(p.id)),t=link?.reading;
  const live=t&&Date.now()-Date.parse(t.reportedAt)<120000&&!link.error;
  const label={IDLE:'Boşta',RUNNING:'Baskıda',PREPARE:'Meşgul',PAUSE:'Duraklatıldı',FAILED:'İşlem durdu',FINISH:'Tamamlandı',OFFLINE:'Çevrimdışı',INIT:'Bağlanıyor'};
  return '<article class="bambu-panel direct-panel" data-device="'+e(p.id)+'"><div class="feature-head"><h3>'+e(p.name)+'</h3><small>'+(link?protocols[link.kind][0]:'Bağlantı isteğe bağlı')+'</small></div>'+
    (live?'<div class="bambu-run"><div><b>'+e(label[t.state]||'Durum bilinmiyor')+'</b><small>'+e(t.task)+'</small></div>'+(['RUNNING','PAUSE'].includes(t.state)&&t.percent!=null?'<div class="bambu-progress"><strong>%'+t.percent+'</strong><progress max="100" value="'+t.percent+'"></progress></div>':'')+'</div><div class="bambu-metrics">'+metric('Son veri',timestamp(t.reportedAt))+(t.nozzle!=null?metric('Nozul',t.nozzle,' °C'):'')+(t.bed!=null?metric('Tabla',t.bed,' °C'):'')+(t.remainingMinutes!=null?metric('Kalan süre',t.remainingMinutes,' dk'):'')+'</div>':'<p class="about-note">'+e(link?.error||(link?'Güncel veri bekleniyor.':'Bağlamadan da üretim ve bakım kaydı tutabilirsin.'))+'</p>')+
    '<div class="row">'+(link?button('device-reload','Yenile',p.id)+button('device-stop','Bağlantıyı kes',p.id):button('device-add','Yazıcıya bağlan',p.id))+'</div></article>';
 }
 function paintDevice(id){
  const p=S.set.printers.find(p=>!p.removedAt&&String(p.id)===id);
  if(!p){detach(id);return;}
  for(const el of document.querySelectorAll('.direct-panel'))if(el.dataset.device===id)el.outerHTML=directPanel(p);
  window.dispatchEvent(new Event('workshop:telemetry'));
 }
 async function pollDevice(id){
  const link=connections.get(id);
  if(!link||link.abort||document.hidden)return;
  if(!S.set.printers.some(p=>String(p.id)===id&&!p.removedAt)){detach(id);return;}
  try{link.reading=await readDevice(link);link.error='';}catch(err){link.error=err.message;}
  if(connections.get(id)===link)paintDevice(id);
 }
 function connectDevice(id){
  const printer=S.set.printers.find(p=>!p.removedAt&&String(p.id)===id);if(!printer)return;
  const el=modal('Yazıcı bağlantısı','<form id="device-form"><b>'+e(printer.name)+'</b><label>Bağlantı türü<select name="kind">'+Object.entries(protocols).map(([k,[name]])=>'<option value="'+k+'">'+name+'</option>').join('')+'</select></label><label>Yazıcı veya sunucu adresi<input name="address" type="url" required autocomplete="off" placeholder="https://yazicim.example/"></label><label>API anahtarı (gerekiyorsa)<input type="password" name="key" autocomplete="off"></label><p class="about-note">Yalnızca kendi güvendiğin HTTPS sunucunu kullan. Sunucu bu uygulamadan erişime izin vermeli. Anahtar sadece girdiğin sunucuya gönderilir.</p><label class="device-remember"><input type="checkbox" name="remember" checked> Bu cihazda bağlantıyı hatırla</label><p class="about-note">Bilgiler bu cihazda şifrelenerek saklanır. Paylaşılan cihazlarda işareti kaldır.</p><p class="about-note">Salt okunur izleme · Ekran açıkken 30 saniyede bir. Stok hareketi oluşturmaz.</p><p role="alert"></p><button type="submit" class="pri">Test et ve bağlan</button></form>');
  if(!el)return;
  el.querySelector('form').onsubmit=async ev=>{
   ev.preventDefault();const form=ev.currentTarget,submit=form.querySelector('button'),note=form.querySelector('[role=alert]');
   if(submit.disabled)return;submit.disabled=true;note.textContent='Kontrol ediliyor…';
   try{
    const values=new FormData(form),kind=values.get('kind');
    const link={kind,address:values.get('address'),url:deviceUrl(values.get('address'),kind),key:values.get('key').trim()};
    link.reading=await readDevice(link);
    if(!el.isConnected||!document.body.classList.contains('cloud-ready'))return;
    let remembered=false;
    const epoch=deviceEpoch;
    if(values.has('remember')&&deviceOwner){
     try{await rememberLink(deviceOwner,id,link);remembered=true;}catch{ /* session only */ }
    }
    if(epoch!==deviceEpoch||!el.isConnected)return;
    detach(id);connections.set(id,link);close();paintDevice(id);
    toast(remembered?'Bağlantı bu cihazda hatırlanacak.':'Yazıcı yalnızca bu oturum için bağlandı.');
   }catch(err){note.textContent=err.message;}finally{submit.disabled=false;}
  };
 }
 window.workshopPrinterData=id=>{
  const link=connections.get(String(id));return link&&!link.error?link.reading:null;
 };
 function pollAll(){if(!document.hidden&&document.body.classList.contains('cloud-ready'))for(const id of connections.keys())void pollDevice(id);}
 setInterval(pollAll,30000);
 document.addEventListener('visibilitychange',pollAll);
 window.addEventListener('workshop:logout',()=>{deviceOwner=null;deviceEpoch++;bambuViews.clear();bambuAccountStatus=null;bambuStatusAt=0;cloudEmail='';for(const id of connections.keys())detach(id);if(document.getElementById('device-form'))close();});
 function printers(){
  const rows=(S.set.printers||[]).filter(p=>!p.removedAt&&(/bambu|\b(p2s|p1s|p1p|x1c|a1|h2d)\b/i.test(p.name+' '+(p.model||''))||p.bambuTelemetry||p.bambuCloudTelemetry));

  const other=(S.set.printers||[]).filter(p=>!p.removedAt&&!rows.includes(p));
  if(rows.some(p=>bambuViews.get(String(p.id))==='connection'))void bambuStatus();
  return '<section class="box bambu-center"><h2>Yazıcı kontrol merkezi</h2>'+(rows.length||other.length?rows.map(bambuPanel).join('')+other.map(directPanel).join(''):'<p class="about-note">İzlemek için önce bir yazıcı ekle.</p>'+button('cloud-account','Hesap bağlantısı'))+'</section>';
 }
 const metric=(label,value,unit='')=>'<div class="bambu-metric"><small>'+label+'</small><strong>'+(value==null||value===''?'—':e(value)+unit)+'</strong></div>';
 const timestamp=value=>value&&Number.isFinite(Date.parse(value))?new Date(value).toLocaleString('tr-TR'):'Henüz alınmadı';
 function redrawPrinter(panel){
  const p=S.set.printers.find(p=>!p.removedAt&&String(p.id)===panel.dataset.printer);
  if(!p)return;
  const focus=panel.querySelector('.bambu-tabs button:focus');
  const template=document.createElement('template');
  template.innerHTML=bambuPanel(p);
  const next=template.content.firstElementChild;
  panel.replaceWith(next);
  if(focus)next.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
 }
 function refreshConnections(){
  document.querySelectorAll('.bambu-panel[data-pane="connection"]').forEach(redrawPrinter);
 }
 function bambuPanel(p){
  const bambuView=bambuViews.get(String(p.id))||'monitor';
  const tabs='<nav class="bambu-tabs" aria-label="'+e(p.name)+' izleme menüsü">'+bambuTabs.map(([key,label])=>button('bambu-tab',label,key,'aria-pressed="'+(key===bambuView)+'"')).join('')+'</nav>';
  const t=p.bambuCloudTelemetry||{},history=t.history||[],age=Date.now()-Date.parse(t.reportedAt),fresh=Number.isFinite(age)&&age<=720000;
  const title='<div class="feature-head bambu-summary"><h3>'+e(p.name)+'</h3><span class="status-pill">'+(fresh?t.online===true?'● Bulut çevrimiçi':t.online===false?'● Yazıcı çevrimdışı':'● Bulut kontrolü alındı':'● Bulut verisi bekleniyor')+'</span>'+printerStatus(p)+'</div>'+tabs;
  if(bambuView==='connection'){
   const link=bambuAccountStatus?.links?.find(l=>l.printerId===p.id);
   const a=link?{...bambuAccountStatus,...link,error:bambuAccountStatus.error||link.error,status:bambuAccountStatus.status==='needs_login'?'needs_login':link.status}:null,linked=a?.connected&&a.status!=='needs_login';
   const status=bambuAccountStatus?.waiting?.includes(p.id)?'Model bekleniyor':a?linked?a.status==='missing'?'Hesapta bulunamadı':a.error?'Eşitleme bekliyor':'Bağlı':a.status==='needs_login'?'Yeniden giriş gerekli':'Bağlı değil':!window.layerBambuCloud?'Kullanılamıyor':!bambuAccountStatus?'Kontrol ediliyor':bambuAccountStatus.error&&!bambuAccountStatus.printerId?'Kontrol başarısız':'Eşleşme yok';
   return '<article class="bambu-panel" data-printer="'+e(p.id)+'" data-pane="'+bambuView+'">'+title+'<div class="bambu-metrics">'+metric('Bambu hesabı',status)+metric('Yazıcı',fresh?t.online===true?'Çevrimiçi':t.online===false?'Çevrimdışı':'Bilinmiyor':'Veri eski')+metric('Son eşitleme',timestamp(a?.lastSuccessAt||t.reportedAt))+metric('Sonraki kontrol',linked?timestamp(a.nextPollAt):'—')+'</div><p class="about-note">'+e(!a?'Bu yazıcı için doğrulanmış bir bulut bağlantısı yok.':a.error||(!fresh?'Son durum bilgisi güncel değil. Bulut hesabını ve yazıcının internet bağlantısını kontrol et.':'Bulut durumu alınabiliyor. Kontroller 3–5 dakika aralıklarla yapılır.'))+'</p><p><b>Ayrıntı kanalı</b> · '+e(t.detailStatus==='received'?'Veri alındı':t.detailReason||'Henüz doğrulanmadı')+'</p><div class="row">'+(linked?button('bambu-refresh','Durumu yenile',p.id):'')+button('cloud-account',linked?'Hesabı yönet':'Hesap bağlantısı',p.id)+button('bridge-help','Yerel bağlantı')+'</div></article>';
  }
  if(bambuView==='monitor'){
   const detailFresh=fresh&&t.online===true&&t.detailAt&&Date.now()-Date.parse(t.detailAt)<720000;
   const code=detailFresh?t.errorCode:null;
   const errors=detailFresh&&Array.isArray(t.errors)?t.errors:[];
   return '<article class="bambu-panel" data-printer="'+e(p.id)+'" data-pane="'+bambuView+'">'+title+'<div class="bambu-run"><div><small>Son baskı görevi</small><h3>'+e(t.task||'Baskı adı alınmadı')+'</h3><small>'+e(timestamp(t.reportedAt))+'</small></div><div class="bambu-progress"><strong>'+(fresh&&t.percent!=null?'%'+e(t.percent):fresh&&t.state==='FINISH'?'Tamamlandı':'—')+'</strong>'+(fresh&&t.percent!=null?'<progress max="100" value="'+n(t.percent)+'"></progress>':'')+'</div></div><div class="bambu-metrics">'+metric('Kalan süre',fresh?t.remainingMinutes:null,' dk')+metric('Katman',detailFresh&&t.layer!=null?t.layer+(t.totalLayers!=null?' / '+t.totalLayers:''):null)+metric('Nozul',detailFresh?t.nozzle:null,' °C')+metric('Nozul hedefi',detailFresh?t.nozzleTarget:null,' °C')+metric('Tabla',detailFresh?t.bed:null,' °C')+metric('Tabla hedefi',detailFresh?t.bedTarget:null,' °C')+metric('Kabin',detailFresh?t.chamber:null,' °C')+metric('Hız',detailFresh?t.speed:null,'%')+metric('Wi-Fi',detailFresh?t.wifi:null,' dBm')+metric('Soğutma fanı seviyesi',detailFresh?t.fan:null)+metric('Yardımcı fan seviyesi',detailFresh?t.auxFan:null)+metric('Kabin fan seviyesi',detailFresh?t.chamberFan:null)+'</div>'+(fresh&&t.state==='FAILED'?'<div class="bambu-warning">Baskı başarısız veya iptal edildi.</div>':'')+(code?'<div class="bambu-warning">Yazıcı hata kodu: '+e(code)+'</div>':'')+errors.map(h=>'<div class="bambu-warning">HMS '+e(h.attr??'')+' / '+e(h.code??'')+'</div>').join('')+'<p class="about-note">'+e(detailFresh?'Ayrıntı mesajı '+timestamp(t.detailAt):t.detailReason||'Anlık sensör alanları Bambu ayrıntı kanalından bekleniyor.')+'</p></article>';
  }
  if(bambuView==='ams'){
   const live=fresh&&t.detailAt&&Date.now()-Date.parse(t.detailAt)<720000&&Array.isArray(t.ams)?t.ams:null;
   const keys=new Set(Object.keys(p.bambuSpoolMap||{}));for(const h of history)for(const m of h.materials||[])if(m.amsId!=null&&m.slotId!=null)keys.add(W.cloudMaterialKey(m));
   for(const u of live||[])for(const slot of u.trays||[])if(u.id!=null&&slot.id!=null&&slot.color)keys.add(W.cloudMaterialKey({amsId:u.id,slotId:slot.id,color:slot.color,type:slot.type}));
   const cards=live?live.map(u=>'<section><div class="feature-head"><h3>AMS '+e(u.id??'—')+'</h3><small>'+e(u.temperature==null?'Sıcaklık —':u.temperature+' °C')+' · '+e(u.humidityPercent!=null?'Nem %'+u.humidityPercent:u.humidity==null?'Nem —':'Nem göstergesi '+u.humidity)+'</small></div><div class="bambu-ams-grid">'+u.trays.map(slot=>'<article class="bambu-slot'+(u.id!=null&&slot.id!=null&&t.activeTray===u.id*4+slot.id?' is-active':'')+'"><span class="bambu-spool" style="--slot-color:'+e(slot.color||'#8b8b8b')+'"></span><b>Yuva '+e(slot.id==null?'—':slot.id+1)+'</b><small>'+e(slot.brand||'')+' '+e(slot.type||'Malzeme alınmadı')+'</small><small>'+e(slot.remaining==null?'Kalan bilinmiyor':'Kalan %'+slot.remaining)+'</small>'+(slot.nozzleMin!=null&&slot.nozzleMax!=null?'<small> '+e(slot.nozzleMin)+'–'+e(slot.nozzleMax)+' °C</small>':'')+'</article>').join('')+'</div></section>').join(''):'<p class="about-note">'+e(t.detailReason||'AMS sensör verileri henüz alınmadı.')+'</p>';
   const mapping=[...keys].sort().map(key=>{
    const [unit,slot,type,color]=key.split(':'),observed=live?.find(u=>String(u.id)===unit)?.trays?.find(t=>String(t.id)===slot&&t.color===color),automatic=W.smartSpool(S,{type,color,brand:observed?.brand}),manual=p.bambuSpoolMap?.[key],spool=S.fil.find(f=>f.id===(manual||automatic.spoolId));
    return '<div class="bambu-map"><div><b>AMS '+e(unit)+' · Yuva '+e(slot)+'</b>'+(color?'<small><i class="bambu-dot" style="display:inline-block;background:'+e(color)+'"></i> '+e(type)+' · '+e(color)+'</small>':'')+'</div><div><b>'+e(spool?[spool.brand,spool.material||spool.type,spool.color].filter(Boolean).join(' · '):'Eşleşme gerekli')+'</b><small>'+e(manual?'El ile eşleştirildi':automatic.reason)+'</small></div>'+button('bambu-map-edit',spool?'Değiştir':'Eşleştir',p.id,'data-slot="'+e(key)+'"')+'</div>';
   }).join('');
   return '<article class="bambu-panel" data-printer="'+e(p.id)+'" data-pane="'+bambuView+'">'+title+cards+'<div class="feature-head"><h3>Akıllı makara eşleştirme</h3>'+button('bambu-map-edit','Yuva ekle',p.id)+'</div><p class="about-note">Marka bilgisi varsa, renk ve malzeme türü ile mevcut makaralar otomatik karşılaştırılır. Tekil eşleşmeler kullanılır; belirsiz olanlarda fiziksel makarayı seçebilirsin.</p>'+mapping+'</article>';
  }
  if(bambuView==='history'){
   return '<article class="bambu-panel" data-printer="'+e(p.id)+'" data-pane="'+bambuView+'">'+title+'<small>Geçmiş eşitlemesi · '+e(timestamp(t.historyAt))+'</small>'+(t.historyError?'<p class="bambu-warning">'+e(t.historyError)+'</p>':'')+(history.length?history.map(h=>{const record=S.production.find(r=>r.printerId===p.id&&r.bambuCloudTaskId===h.id),review=t.review?.find(r=>r.id===h.id),consumption=t.filamentConsumption?.[h.id],pendingConsumption=t.consumptionReview?.find(r=>r.id===h.id),guess=W.smartProduct(S,h),suggested=S.products.find(x=>x.id===(guess.productId||guess.suggestedProductId));return '<details class="bambu-history"><summary><div><b>'+e(h.title||'Baskı')+'</b><small>'+e(timestamp(h.endTime))+'</small></div><span class="status-pill">'+(record?'Kaydedildi':h.status===2?'Tamamlandı':h.status===3?'Başarısız / iptal':'Durum '+e(h.status??'—'))+'</span></summary><div class="bambu-history-body">'+metric('Dilimleme gramajı',h.weight,' g')+(h.materials||[]).map(m=>'<div class="bambu-map"><span class="bambu-dot" style="background:'+e(m.color||'#8b8b8b')+'"></span><span>'+e(m.type||'Filament')+' · AMS '+e(m.amsId??'—')+' / yuva '+e(m.slotId??'—')+'</span><b>'+e(m.grams??'—')+' g</b></div>').join('')+(consumption?'<p class="about-note">Filament stoğu otomatik düşüldü: '+e(consumption.materials.reduce((sum,m)=>sum+Number(m.grams),0).toFixed(2))+' g</p>':pendingConsumption?'<p class="bambu-warning">Filament bekliyor: '+e(pendingConsumption.reason)+'</p>':'')+(suggested&&!record?'<p class="about-note">'+(guess.productId?'Tanınan ürün: ':'Ürün önerisi: ')+e(suggested.name)+(guess.qty?' · '+e(guess.qty)+' adet · '+e(guess.qtySource||''):'')+'</p>':'')+(review?'<p class="about-note">'+e(review.reason)+'</p>':'')+(record?'':'<div class="row">'+(h.status===2?button('bambu-review','Üretime işle',p.id,'data-task-id="'+e(h.id)+'"'):'')+button('bambu-rule-edit','Sonraki baskılar için kural oluştur',p.id,'data-task="'+e(h.title)+'"')+'</div>')+'</div></details>'}).join(''):'<p class="about-note">Baskı geçmişi bekleniyor.</p>')+'</article>';
  }
  const rules=p.bambuRules||[];
  return '<article class="bambu-panel" data-printer="'+e(p.id)+'" data-pane="'+bambuView+'">'+title+'<div class="feature-head"><h3>Akıllı üretim tanıma</h3><span class="status-pill">'+(t.autoStartedAt?'Etkin':'Bulut kontrolü bekleniyor')+'</span></div><p class="about-note">Baskı adı ürün adı veya bağlı model dosyasıyla ve adet bilgisi dosya adıyla, reçete gramajıyla veya ürün kartındaki parti adediyle belirlenirse üretim otomatik kaydedilir. Belirsiz baskılar geçmişte incelemeye ayrılır.</p><div class="feature-head"><h3>Özel görev kuralları</h3>'+button('bambu-rule-edit','Kural ekle',p.id)+'</div>'+(rules.length?rules.map(r=>'<div class="bambu-map"><div><b>'+e(r.title)+'</b><small>'+e(S.products.find(x=>x.id===r.productId)?.name||'Ürün silinmiş')+' · '+e(r.qty)+' adet</small></div>'+button('bambu-rule-remove','Kaldır',p.id,'data-rule="'+e(r.id)+'"')+'</div>').join(''):'<p class="about-note">Özel kural yok. Akıllı tanıma devrede.</p>')+'</article>';
 }
 function bambuMapping(p,key){
  const [unit,slot,type,color]=(key||'0:0').split(':');
  const live=p.bambuCloudTelemetry?.ams?.find(u=>String(u.id)===unit)?.trays?.find(t=>String(t.id)===slot&&t.color===color),automatic=W.smartSpool(S,{type,color,brand:live?.brand}),selected=p.bambuSpoolMap?.[key]||automatic.spoolId;
  modal('AMS makarasını eşleştir','<div class="g2"><label>AMS kimliği<input id="bambu-map-unit" type="number" min="0" max="255" value="'+e(unit)+'" '+(color?'readonly':'')+'></label><label>Yuva kimliği<input id="bambu-map-slot" type="number" min="0" max="255" value="'+e(slot)+'" '+(color?'readonly':'')+'></label></div>'+(color?'<p><i class="bambu-dot" style="display:inline-block;background:'+e(color)+'"></i> '+e(type)+' · '+e(color)+'</p>':'')+'<label>Stoktaki makara<select id="bambu-map-spool"><option value="">Otomatik eşleştirmeyi kullan</option>'+S.fil.filter(f=>!type||W.materialKey(f.material||f.type)===W.materialKey(type)).map(f=>'<option value="'+e(f.id)+'" '+(selected===f.id?'selected':'')+'>'+e([f.brand,f.material||f.type,f.color].filter(Boolean).join(' · '))+' · '+e(f.left)+' g</option>').join('')+'</select></label><p class="about-note">'+e(automatic.reason)+' · Özel eşleşme yalnızca sonraki baskılarda kullanılır.</p>'+button('bambu-map-save','Eşleşmeyi kaydet',p.id,color?'data-slot="'+e(key)+'"':''));
 }
 function bambuRule(p,task){
  const history=p.bambuCloudTelemetry?.history?.find(h=>h.title===task),guess=W.smartProduct(S,history||{title:task}),selected=guess.productId||guess.suggestedProductId;
  modal('Otomatik üretim kuralı','<label>Bambu görev adı<input id="bambu-rule-task" value="'+e(task||'')+'" placeholder="Bambu Studio’daki tam görev adı"></label><label>Ürün<select id="bambu-rule-product"><option value="">Ürün seç</option>'+S.products.filter(x=>!x.archivedAt).map(x=>'<option value="'+e(x.id)+'" '+(selected===x.id?'selected':'')+'>'+e(x.name)+'</option>').join('')+'</select></label><label>Baskı başına ürün adedi<input id="bambu-rule-qty" type="number" min="1" step="1" value="'+e(guess.qty??1)+'"></label><p class="about-note">Yalnızca kayıt sonrasında başlatılan, başarılı biten ve gramajı doğrulanabilen baskılar otomatik işlenir.</p>'+button('bambu-rule-save','Kuralı kaydet',p.id));
 }
 function bambuReview(p,task){
  const consumed=p.bambuCloudTelemetry?.filamentConsumption?.[task.id],materials=consumed?.materials?.length?consumed.materials:task.materials?.length?task.materials:[{type:'',color:null,grams:task.weight}],guess=W.smartProduct(S,task),selected=guess.productId||guess.suggestedProductId,product=S.products.find(x=>x.id===selected);
  modal('Bulut baskısını üretime işle','<p><b>'+e(task.title)+'</b> · '+e(timestamp(task.endTime))+'</p><p class="about-note">'+(consumed?'Filament stoğu daha önce otomatik düşüldü. Bu işlem yalnızca üretim kaydını tamamlar.':'Önerilen ürün, adet ve makaraları doğrula. Yalnızca daha önce stoğa işlenmemiş baskıları kaydet.')+'</p><label>Ürün<select id="bambu-review-product"><option value="">Ürün seç</option>'+S.products.filter(x=>!x.archivedAt).map(x=>'<option value="'+e(x.id)+'" '+(selected===x.id?'selected':'')+'>'+e(x.name)+'</option>').join('')+'</select></label><label>Başarılı adet<input id="bambu-review-qty" type="number" min="1" step="1" value="'+e(guess.qty??1)+'"></label>'+materials.map((m,i)=>{const auto=W.smartSpool(S,m,product),spool=m.spoolId||p.bambuSpoolMap?.[W.cloudMaterialKey(m)]||auto.spoolId;return '<div class="bambu-review-material" data-i="'+i+'"><label>Makara · '+e(m.type||'Filament')+' '+e(m.color||'')+'<select data-review-spool '+(consumed?'disabled':'')+'><option value="">Makara seç</option>'+S.fil.filter(f=>!m.type||W.materialKey(f.material||f.type)===W.materialKey(m.type)).map(f=>'<option value="'+e(f.id)+'" '+(spool===f.id?'selected':'')+'>'+e([f.brand,f.material||f.type,f.color].filter(Boolean).join(' · '))+'</option>').join('')+'</select></label><label>Kullanılan gram<input data-review-grams '+(consumed?'readonly':'')+' type="number" min="0.01" step="any" value="'+e(m.grams??'')+'"></label></div>'}).join('')+'<label class="bambu-learn-option"><input type="checkbox" id="bambu-review-learn" checked> Aynı görev adında ürün ve adedi hatırla</label><label class="bambu-learn-option"><input type="checkbox" id="bambu-review-learn-spools" '+(consumed?'disabled':'')+'> Seçilen fiziksel makaraları sonraki baskılar için hatırla</label>'+button('bambu-review-save','Üretim ve stoğu kaydet',p.id,'data-task-id="'+e(task.id)+'"'));
 }
 async function bambuStatus(force=false){
  if(bambuStatusLoading||!window.layerBambuCloud||!force&&Date.now()-bambuStatusAt<60000)return;
  bambuStatusLoading=true;bambuStatusAt=Date.now();
  try{bambuAccountStatus=await window.layerBambuCloud('status');}catch(error){bambuAccountStatus={error:error.message};}finally{bambuStatusLoading=false;refreshConnections();}
 }
 let cloudEmail='';
 function drawCloudAccount(el,data,code=false){
  const body=el.querySelector('#workshop-cloud-body');if(!body)return;
  const connected=data.connected&&data.status!=='needs_login';
  if(!connected){body.innerHTML='<p>Bambu hesabındaki yazıcıyı internet üzerinden takip etmek için e-posta koduyla bağlan.</p><label>Bambu hesabı e-posta<input type="email" id="workshop-cloud-email" value="'+e(cloudEmail)+'" autocomplete="email"></label>'+button('cloud-code',code?'Yeni kod gönder':'Doğrulama kodu gönder')+'<label>E-postadaki doğrulama kodu<input id="workshop-cloud-code" inputmode="numeric" autocomplete="one-time-code" placeholder="Kodu buraya yapıştır" maxlength="8"></label><p class="about-note" id="workshop-cloud-message" role="status">'+(code?'Kod gönderildi. E-postadaki kodu gir.':'Kod zaten geldiyse doğrudan aşağıdaki butonla hesabını bağlayabilirsin.')+'</p>'+button('cloud-verify','Hesabı bağla');return;}
  const links=data.links||[],target=el.dataset.targetPrinter,link=links.find(l=>l.printerId===target);
  const device=link&&data.devices?.find(d=>d.serial===link.serial);
  const local=S.set.printers.find(p=>p.id===target&&!p.removedAt);
  const free=(data.devices||[]).filter(d=>!links.some(l=>l.serial===d.serial));
  el.dataset.serial=link?.serial||'';
  const options=free.map(d=>'<option value="'+e(d.serial)+'">'+e([d.name,d.model,'…'+d.serial.slice(-4)].join(' · '))+'</option>').join('');
  const printers=S.set.printers.filter(p=>!p.removedAt&&!links.some(l=>l.printerId===p.id)&&(!target||target===p.id)).map(p=>'<option value="'+e(p.id)+'">'+e(p.name)+'</option>').join('');
  body.innerHTML='<p><b>'+e(local?.name||'Bambu Lab')+'</b></p><p>'+links.length+' yazıcı eşleşti. Uygulama kapalıyken de bulut kontrolü devam eder.</p>'+
   (link?'<div class="box">'+e(device?device.name+' · '+device.model:'Hesapta görünmüyor')+'<small> · …'+e(link.serial.slice(-4))+'</small><p>Son eşitleme · '+e(timestamp(link.lastSuccessAt))+'</p><p>'+e(link.error||'')+'</p><div class="row">'+button('cloud-refresh','Durumu yenile')+button('cloud-unlink','Yalnız bu yazıcıyı ayır')+'</div></div>':
   '<label>Atölye yazıcısı<select id="workshop-cloud-printer">'+printers+'</select></label><label>Bambu hesabındaki yazıcı<select id="workshop-cloud-serial"><option value="">Bulut yazıcısını seç</option>'+options+'</select></label>'+
   (options&&printers?button('cloud-select','Bu yazıcıyı bağla'):'<p>Eşleşmemiş yazıcı bulunamadı. Bambu Handy’de aynı hesabı kontrol et.</p>'))+
   (!link&&local?.model?(data.waiting?.includes(target)?'<p>'+e(local.model)+' hesabında tek bir cihaz olarak göründüğünde otomatik bağlanacak.</p>'+button('cloud-stop-wait','Otomatik eşleştirmeyi kapat'):button('cloud-wait','Tek '+e(local.model)+' bulununca bağla')):'')+
   '<div class="row">'+button('cloud-status','Listeyi tekrar göster')+'</div><details class="settings-fold"><summary>Hesap ayarları</summary><p>Hesabı ayırırsan tüm yazıcıların bulut takibi durur.</p>'+button('cloud-disconnect','Bambu hesabını ayır')+'</details>';
 }
 async function cloudAccount(printerId){const el=modal('Bambu Cloud','<div id="workshop-cloud-body"><p>Bağlantı kontrol ediliyor…</p></div>');if(!el)return;el.dataset.targetPrinter=printerId||'';try{drawCloudAccount(el,await window.layerBambuCloud('status'))}catch(error){drawCloudAccount(el,{});el.querySelector('#workshop-cloud-message').textContent=error.message}}
 async function cloudAction(action,b){
  const el=document.getElementById('feature-modal');if(!el)return;b.disabled=true;
  try{
   if(action==='cloud-code'||action==='cloud-verify'){
    cloudEmail=document.getElementById('workshop-cloud-email').value.trim();
    if(action==='cloud-code'){
     if(!document.getElementById('workshop-cloud-email').checkValidity()||!cloudEmail)throw Error('Geçerli bir e-posta adresi gir.');
     const message=el.querySelector('#workshop-cloud-message');message.textContent='Kod isteniyor…';
     try{await window.layerBambuCloud('request-code',{email:cloudEmail});message.textContent='Kod gönderildi. E-postadaki kodu gir.';}
     catch(error){message.textContent=error.message+' Kod e-postana ulaştıysa buradan doğrulayabilirsin.';}
     return;
    }
    drawCloudAccount(el,await window.layerBambuCloud('verify',{email:cloudEmail,code:document.getElementById('workshop-cloud-code').value.trim()}));await bambuStatus(true);return;
   }
   if(action==='cloud-disconnect'&&!confirm('Bu hesaba bağlı tüm yazıcıların bulut takibi duracak. Hesabı ayırmak istiyor musun?'))return;
   if(action==='cloud-wait'&&!confirm('Hesapta bu modelden yalnız bir yazıcı bulunursa otomatik bağlansın mı?'))return;
   if(action==='cloud-unlink'&&!confirm('Sadece bu yazıcının bulut takibi duracak. Eşleşme kaldırılsın mı?'))return;
   const args=action==='cloud-select'?{serial:document.getElementById('workshop-cloud-serial').value,printerId:document.getElementById('workshop-cloud-printer').value}:{printerId:el.dataset.targetPrinter,serial:el.dataset.serial};
   if(action==='cloud-select'){
    if(!args.serial||!args.printerId)throw Error('Bulut yazıcısını ve Atölye yazıcısını seç.');

    el.dataset.targetPrinter=args.printerId;
   }
   drawCloudAccount(el,await window.layerBambuCloud(action.slice(6),args));
   await bambuStatus(true);if(action==='cloud-select'||action==='cloud-refresh')toast('Bulut kontrolü sıraya alındı');
  }finally{b.disabled=false;}
 }
 function timeline(rows,availability,now,formatTime){
  const hour=3600000,from=Math.floor(now/hour)*hour+calendarShift*168*hour,to=from+12*hour;
  const pos=t=>100*(t-from)/(to-from);
  const heading=Array.from({length:6},(_,i)=>'<span>'+new Date(from+2*i*hour).toISOString().slice(11,16)+'</span>').join('');
  if(!availability.length)return '';
  return '<div class="farm-plan"><h3>Yazıcı planı · '+e(formatTime(from))+' – '+e(formatTime(to))+'</h3><small>Planlanan saatler · Kırmızı çizgi şu anı gösterir.</small><div class="farm-scale">'+heading+'</div>'+availability.map(p=>{
   const tasks=rows.filter(r=>r.job.printerId===p.id&&r.end!=null&&r.end>from&&r.start<to);
   const lanes=[];
   const bars=tasks.sort((a,b)=>a.start-b.start).map(r=>{
    let i=lanes.findIndex(end=>end<=r.start);if(i<0)i=lanes.length;lanes[i]=r.end;
    const name=e(r.job.productName||r.job.name||'Baskı'),label=name+' · '+e(formatTime(r.start))+' – '+e(formatTime(r.end))+(r.overlap?' · Çakışma':'');
    return '<button data-erp="edit" data-kind="productionJobs" data-id="'+e(r.job.id)+'" aria-label="'+label+'" title="'+label+'" class="'+(r.overlap?'conflict':'')+'" style="left:'+pos(Math.max(from,r.start))+'%;width:'+(pos(Math.min(to,r.end))-pos(Math.max(from,r.start)))+'%;top:'+(i*42+2)+'px">'+name+'</button>';
   }).join('');
   return '<div class="farm-row"><div><b>'+e(p.name)+'</b><small>'+(p.until?'Son bitiş '+e(formatTime(p.until)):'Gelecek saatli iş yok')+(p.unscheduled?' · '+p.unscheduled+' eksik saat':'')+'</small></div><div class="farm-track" style="height:'+Math.max(46,lanes.length*42+4)+'px">'+(bars||'<small>Bu aralıkta plan yok</small>')+(now>=from&&now<to?'<i style="left:'+pos(now)+'%"></i>':'')+'</div></div>';
  }).join('')+'</div>';
 }
 function calendar(){
  const start=new Date(date()+'T00:00:00Z');start.setUTCDate(start.getUTCDate()+calendarShift*7);
  const days=Array.from({length:7},(_,i)=>{const d=new Date(start);d.setUTCDate(d.getUTCDate()+i);return d});
  const rows=W.schedule(S),formatTime=value=>new Intl.DateTimeFormat('tr-TR',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'UTC'}).format(new Date(value));
  const now=Date.parse(date()+'T'+new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Istanbul',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date())+':00Z');
  const availability=W.printerAvailability(S,now);
  const body='<div class="row sp">'+button('calendar-prev','‹ Önceki hafta')+button('calendar-now','Bugün')+button('calendar-next','Sonraki hafta ›')+'</div>'+
    timeline(rows,availability,now,formatTime)+'<div class="workshop-calendar">'+days.map(d=>{
     const key=d.toISOString().slice(0,10),dayStart=d.getTime(),dayEnd=dayStart+86400000;
     const jobs=rows.filter(r=>r.start==null?r.day===key:r.start<dayEnd&&(r.end??r.start+1)>dayStart).sort((a,b)=>(a.start??Infinity)-(b.start??Infinity));
     const fmtDate=new Intl.DateTimeFormat('tr-TR',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'}).format(d);
     return '<article class="workshop-tile"><b>'+e(fmtDate)+'</b><small>'+jobs.length+' iş</small>'+jobs.map(r=>'<button class="sm" data-erp="edit" data-kind="productionJobs" data-id="'+e(r.job.id)+'">'+e(r.job.productName||r.job.name)+'</button><small>'+e(S.set.printers.find(p=>p.id===r.job.printerId)?.name||'Yazıcı atanmamış')+' · '+r.hours+' sa</small>'+(r.end!=null?'<small>'+e(formatTime(r.start))+' → '+e(formatTime(r.end))+'</small>':'<small>Saat atanmamış</small>')+(r.overlap?'<small class="text-warn">Yazıcıda çakışan baskı</small>':'')).join('')+'</article>';
    }).join('')+'</div><details class="settings-fold"><summary>Yazıcıların planlanan boşalma zamanı</summary>'+table(['Yazıcı','Son planlanan bitiş','Saati eksik işler'],availability.map(p=>[e(p.name),p.until!=null?e(formatTime(p.until)):'Saatli planı yok',p.unscheduled+(p.overlap?' · çakışma var':'')]))+'<p class="about-note">Takvim, planlanan süreleri gösterir. Yazıcıdan canlı ölçüm alınmaz.</p></details>';
  return section('Üretim takvimi',body);
 }
 function automationPanel(){
  const jobs=W.active(S).filter(j=>S.set.printers.some(p=>p.id===j.printerId&&!p.removedAt&&(/bambu|p2s|p1s|x1c|a1|h2d/i.test(p.name+' '+(p.model||''))||p.bambuTelemetry)));
  return section('Otomatik üretim',jobs.length?jobs.map(j=>'<article class="workshop-tile"><b>'+e(j.name)+'</b><small>'+e(S.set.printers.find(p=>p.id===j.printerId)?.name||'Yazıcı')+' · '+n(j.qty)+' adet</small>'+(j.bambuReview?'<p class="text-warn">'+e(j.bambuReview)+'</p>':'')+(j.bambuAutomation?.enabled?'<p>Etkin · '+e(j.bambuAutomation.task)+'</p>'+button('disarm','Otomatiği durdur',j.id):button('arm','Bambu görevi bağla',j.id))+'</article>').join(''):'<p class="about-note">Üretim planına ürün, adet ve yazıcı atandıktan sonra Bambu görevini bağlayabilirsin.</p>');
 }
 function forecasts(){return section('Akıllı filament satın alma',table(['Filament','Kalan','Günlük tüketim','Tahmini süre','Planlanan ihtiyaç','14 günlük öneri'],W.forecast(S,date()).map(r=>[e(r.name),n(r.remaining).toLocaleString('tr-TR')+' g',r.used?r.daily+' g':'—',r.daysLeft==null?'—':r.daysLeft+' gün',r.planned?n(r.planned)+' g':'—',r.buyGrams?r.buyGrams/1000+' kg':'—']))+'<p class="about-note">Son 30 gün tüketimi ve önümüzdeki 14 günlük üretim reçetelerine göre hesaplanır. Tüketim kaydı yoksa bitiş tarihi gösterilmez.</p>');}
 function printerProfits(){return section('Yazıcı bazında üretim getirisi',table(['Yazıcı','Üretim saati','Kayıtlı maliyet','Tahmini kâr','Fire'],(S.set.printers||[]).map(p=>{const rows=S.production.filter(x=>x.printerId===p.id),known=rows.filter(x=>x.recordedProductionCost!=null&&S.products.some(product=>product.id===x.productId)),cost=known.reduce((a,x)=>a+n(x.recordedProductionCost),0),revenue=known.reduce((a,x)=>{const product=S.products.find(p=>p.id===x.productId);return a+n(x.qty)*n(product.price)/(1+n(product.vat)/100)},0);return [e(p.name),rows.reduce((a,x)=>a+n(x.durationHours),0).toFixed(1)+' sa',known.length?fmt(cost):'—',known.length?fmt(revenue-cost):'—',rows.reduce((a,x)=>a+n(x.failedQty),0)+' adet · '+fmt(rows.reduce((a,x)=>a+n(x.failedCost),0))]}))+'<p class="about-note">Tahmini kâr, tamamlanan üretimin güncel KDV hariç satış fiyatına göre hesaplanır; gerçekleşen satış kârı finans ekranındadır.</p>')}
 function profits(){return section('Baskı saati başına kârlılık',table(['Ürün','Birim maliyet','Gerçekleşen maliyet','Fire','Tahmini kâr / saat','Önerilen satış'],W.profitability(S).map(p=>[e(p.name),fmt(p.cost),p.actualUnitCost==null?'—':fmt(p.actualUnitCost),p.failedQty+' adet · '+fmt(p.failedCost),p.perHour==null?'—':fmt(p.perHour),p.targetPrice==null?'—':fmt(p.targetPrice)+' (%'+n(p.targetMargin)+')']))+'<p class="about-note">Saatlik kâr mevcut satış fiyatı ve ürün reçetesinden tahmin edilir. Gerçekleşen maliyet tamamlanmış üretimlerden alınır; tamamen başarısız baskıların bilinen maliyeti de dahildir. Hedef marj tanımlı değilse %30 kullanılır.</p>')+printerProfits()+section('En çok satan ürünler',table(['Ürün','Satılan adet','Ciro (KDV dahil)','Kayıtlı brüt kâr'],W.salesRanking(S).map(r=>[e(r.name),n(r.qty),fmt(r.total),r.known===r.qty&&r.qty>0?fmt(r.profit):'—']))+'<p class="about-note">Onaylı satış ve irsaliye kayıtları kullanılır. Maliyeti veya KDV oranı bulunmayan eski kayıtlarda kâr tahmini yapılmaz.</p>');}
 function advice(){
  const buy=W.forecast(S,date()).filter(r=>r.buyGrams>0).slice(0,3),rank=W.profitability(S).find(r=>r.perHour!=null&&r.perHour>0),warnings=D.alerts(S,date()).filter(a=>!S.set.disabledAlerts?.includes(a.id));
  return section('Atölye önerileri','<div class="workshop-grid"><article class="workshop-tile"><b>Satın alma</b><p>'+ (buy.length?buy.map(r=>e(r.name)+' · '+r.buyGrams/1000+' kg').join('<br>'):'Tüketim verilerine göre ek alım önerisi yok.')+'</p><button class="sm" data-x="goto-fil">Filamentler</button></article><article class="workshop-tile"><b>Üretim önceliği</b><p>'+(rank?e(rank.name)+' · '+fmt(rank.perHour)+' / saat tahmini kâr':'Saat ve maliyet bilgisi olan ürün bekleniyor.')+'</p><button class="sm" data-x="goto-business">Kârlılık</button></article><article class="workshop-tile"><b>Dikkat gerektirenler</b><p>'+warnings.length+' açık uyarı</p><button class="sm" data-x="goto-alerts">Bildirimler</button></article></div>');
 }
 function printProfile(p){
  const input=(key,label,step='any',max='')=>'<label>'+label+'<input type="number" min="0" step="'+step+'" '+(max?'max="'+max+'"':'')+' data-f="'+key+'" value="'+e(p[key]??'')+'"></label>';
  return '<details class="settings-fold"><summary>Baskı ayarları (isteğe bağlı)</summary><div class="g2">'+input('layerHeight','Katman yüksekliği (mm)','0.01')+input('infill','Doluluk (%)','1','100')+input('nozzleTemp','Nozul sıcaklığı (°C)','1','400')+input('bedTemp','Tabla sıcaklığı (°C)','1','200')+'</div></details>';
 }
 function productArchive(p){
  const modelFiles=(S.modelFiles||[]).filter(f=>f.productId===p.id&&!f.archivedAt),production=S.production.filter(x=>x.productId===p.id);
  const invoices=S.invoices.filter(i=>!i.cancelled),orders=S.orders.filter(o=>!o.deletedAt&&!o.invoiceNo&&o.status==='Onaylandı');
  const sales=[...invoices.map(i=>({date:i.date,lines:i.lines})),...orders.map(o=>({date:o.date,lines:o.lines}))].flatMap(i=>(i.lines||[]).filter(l=>(l.productId||l.id)===p.id).map(l=>[e(i.date),n(l.qty),fmt(n(l.qty)*n(l.price))]));
  return '<details class="settings-fold" data-product-archive><summary>Ürün arşivi ve stok etiketi</summary><div class="row">'+button('label','QR etiket',p.id,'data-kind="products"')+'<button class="sm" data-ops="model-add" data-id="'+e(p.id)+'">+ Model dosyası</button></div><h3>Model dosyaları</h3>'+ (modelFiles.length?modelFiles.map(f=>'<button class="sm" data-ops="model-download" data-id="'+e(f.id)+'">'+e(f.name)+'</button>').join(''):'<p class="about-note">Model arşivinde bağlı dosya yok.</p>')+'<h3>Üretim geçmişi</h3>'+table(['Tarih','Adet','Süre','Maliyet'],production.slice().reverse().map(r=>[e(r.date),n(r.qty),n(r.durationHours)+' sa',r.recordedProductionCost==null?'—':fmt(r.recordedProductionCost)]))+'<h3>Satış geçmişi</h3>'+table(['Tarih','Adet','Tutar'],sales.reverse())+'</details>';
 }
 function stockPanel(){return section('Hızlı stok işlemi','<div class="row">'+button('scan','QR okut / kod gir')+button('label-select','QR etiket oluştur')+'</div>')}
 function labelOptions(query=''){
  const term=value=>String(value||'').toLocaleLowerCase('tr').normalize('NFD').replace(/\p{M}/gu,'').replace(/ı/g,'i');
  const words=term(query).trim().split(/\s+/).filter(Boolean);
  return [...S.products.map(p=>({code:W.stockCode('products',p.id),name:p.name})),...S.fil.map(f=>({code:W.stockCode('fil',f.id),name:[f.brand,f.color].filter(Boolean).join(' · ')}))].filter(x=>words.every(w=>term(x.name).includes(w))).map(x=>'<option value="'+e(x.code)+'">'+e(x.name)+'</option>').join('');
 }
 function labelSelect(){modal('Stok etiketi','<label>Ürün / makara ara<input id="workshop-label-search" type="search" placeholder="Ürün adı, marka veya renk"></label><label>Ürün / makara<select id="workshop-label-item">'+labelOptions()+'</select></label>'+button('label-create','Etiketi oluştur'))}
 async function label(code){const {kind,id}=W.parseCode(code),item=S[kind].find(x=>x.id===id);if(!item)throw Error('Stok kaydı bulunamadı');close();const el=modal('QR stok etiketi','<div class="workshop-label"><b>'+e(item.name||[item.brand,item.color].join(' · '))+'</b><img alt="Stok QR kodu" id="workshop-qr-img"><code>'+e(code)+'</code></div><div class="row">'+button('label-download','QR indir')+'</div>');const url=await window.LayerQR.make(code);if(el?.isConnected)el.querySelector('img').src=url;}
 function openStock(code){const {kind,id}=W.parseCode(code),item=S[kind].find(x=>x.id===id);if(!item)throw Error('Stok kaydı bulunamadı');const unit=kind==='fil'?'g':'adet';close();const current=kind==='fil'?n(item.left):n(item.stock);modal('Stok giriş / çıkış','<h3>'+e(item.name||[item.brand,item.color].join(' · '))+'</h3><p class="about-note">Fiziksel stok giriş ve çıkışı kaydedilir.</p><p>Mevcut stok <b>'+current+' '+unit+'</b></p><form id="workshop-adjust" data-kind="'+kind+'" data-id="'+e(id)+'"><label>İşlem<select name="direction"><option value="in">Stok girişi</option><option value="out">Stok çıkışı</option></select></label><label>Miktar ('+unit+')<input name="qty" type="number" min="'+(kind==='fil'?'0.01':'1')+'" step="'+(kind==='fil'?'0.01':'1')+'" required></label><button class="pri" type="submit">Kaydet</button></form>');}
 function scan(){modal('QR stok kodu','<label>Kodu gir<input id="workshop-code" placeholder="LAYER:..."></label><div class="row">'+button('scan-code','Kodu aç')+button('camera','Kamera aç')+'</div><label>QR fotoğrafı seç / çek<input id="workshop-qr-file" type="file" accept="image/*" capture="environment"></label><video id="workshop-video" autoplay playsinline hidden></video>')}
 function decodeImage(source){const c=document.createElement('canvas'),width=source.videoWidth||source.naturalWidth,height=source.videoHeight||source.naturalHeight;if(!width||!height)return null;const scale=Math.min(1,1200/Math.max(width,height));c.width=Math.round(width*scale);c.height=Math.round(height*scale);const context=c.getContext('2d',{willReadFrequently:true});context.drawImage(source,0,0,c.width,c.height);const data=context.getImageData(0,0,c.width,c.height);return window.LayerQR.decode(data.data,c.width,c.height)}
 async function camera(){if(!navigator.mediaDevices?.getUserMedia)throw Error('Kamera açılamıyor; QR fotoğrafını seçebilirsin');const video=document.getElementById('workshop-video');stopCamera();const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});if(!video?.isConnected){stream.getTracks().forEach(t=>t.stop());return}scanStream=stream;video.srcObject=stream;video.hidden=false;await video.play();scanTick=setInterval(()=>{try{if(!video.isConnected){stopCamera();return}const code=decodeImage(video);if(code){openStock(code)}}catch(error){stopCamera();toast(error.message)}},350)}
 function setupHelp(){modal('Bambu Lab bağlantısı','<p>Yazıcı farklı bir yerdeyse bağlantı programı o ağda çalıştırılır. Yazıcı Atölyem web ve telefon sürümleri durumları buluttan alır.</p><ol><li>Yazıcının bağlı olduğu ağdaki Windows bilgisayara kurulum paketini indir.</li><li>ZIP dosyasını aç, Node.js 24 yüklü bilgisayarda <code>bambu-setup.cmd</code> dosyasını çalıştır.</li><li>Yazıcı Atölyem hesabına giriş yap. Bambu Studio içinde kayıtlı yazıcı varsa erişim kodu yerel olarak alınabilir; aksi halde IP, seri numarası ve LAN kodunu gir.</li><li><code>bambu-start.cmd</code> ile izlemeyi başlat. Yazıcıyla aynı ağdaki bilgisayar veya yerel sunucu açık kalmalı.</li></ol><a class="sm" href="https://nfurkankaya.github.io/Layer-Envanter-Takip/bridge/layer-bambu-bridge.cjs" download>Bağlantı programını indir</a> <a class="sm" href="https://nfurkankaya.github.io/Layer-Envanter-Takip/bridge/layer-bambu-kurulum.zip" download>Windows kurulum paketi</a><p><a href="https://github.com/bambulab/BambuStudio/wiki/Command-Line-Usage" target="_blank" rel="noopener">Bambu Studio belgeleri</a></p><p class="about-note">Yazıcının firmware sürümünün yerel telemetriye izin vermesi gerekir. Gerekirse yazıcı ayarlarından LAN erişimini aç. Yazıcıya hareket veya baskı başlatma komutu gönderilmez.</p>')}
 function notifications(){
  const push=window.LayerPush,supported=push?.supported(),on=push?.enabled();
  return section('Telefon bildirimleri',supported?'<p class="about-note">Makara eşleşmediğinde, yazıcı uyarılarında, kritik stok ve sipariş değişikliklerinde telefonuna bildirim gelir. Makara bildirimine dokunarak gramajı stoktan düşebilirsin.</p>'+button(on?'push-disable':'push-enable',on?'Telefon bildirimlerini kapat':'Telefon bildirimlerini aç')+(on?button('push-enable','Aboneliği yenile'):''):'<p class="about-note">Kapalıyken bildirim almak için Yazıcı Atölyem web sürümünü telefon tarayıcısında aç, ana ekrana ekle ve bu bölümden bildirimlere izin ver.</p><a class="sm" href="https://nfurkankaya.github.io/Layer-Envanter-Takip/" target="_blank" rel="noopener">Web sürümünü aç</a>')+section('Uygulama içi bildirimler','<p class="about-note">Kritik stok ve tamamlanan işlemler uygulamayı kullanırken gösterilir.</p>'+button('notifications',localStorage.getItem('layer-notifications')==='1'?'Bildirimleri kapat':'Bildirimleri aç'));
 }
 function notify(){
  if(!document.body.classList.contains('cloud-ready')||localStorage.getItem('layer-notifications')!=='1')return;
  const ids=[...D.alerts(S,date()).map(a=>a.id),...S.orders.filter(o=>o.status==='Onaylandı'&&!o.deletedAt).map(o=>'done-order:'+o.id),...S.production.map(p=>'done-print:'+p.id)];
  let previous=null;try{previous=JSON.parse(localStorage.getItem('layer-notification-seen')||'null')}catch(_){}if(previous){const unseen=ids.filter(id=>!previous.includes(id));if(unseen.length){const message=unseen.length+' yeni atölye bildirimi';toast(message);if(!window.LayerPush?.enabled()&&window.Notification?.permission==='granted'){if(navigator.serviceWorker?.controller)navigator.serviceWorker.ready.then(reg=>reg.showNotification('Layer', {body:message,icon:'./icons/layer-192.png'})).catch(()=>{});else try{new Notification('Layer',{body:message})}catch(_){}}}}
  localStorage.setItem('layer-notification-seen',JSON.stringify(ids));
 }
 function decorate(){const page=document.body.dataset.managementPage||tab,view=document.getElementById('view');if(!view)return;
  view.querySelectorAll('.workshop-added').forEach(x=>x.remove());const markup=page==='prn'?matchInbox()+printers():page==='productionJobs'?calendar()+automationPanel():page==='fil'?stockPanel():page==='prod'?stockPanel():page==='business'?profits():page==='home'?advice():page==='settings'?notifications():'';
  if(markup){const wrapper=document.createElement('div');wrapper.className='workshop-added';wrapper.innerHTML=markup;const menu=view.querySelector('.module-tabs');if(menu&&(page==='prn'||page==='prod'||page==='productionJobs'||page==='fil'))menu.after(wrapper);else view.append(wrapper);}
  if(page==='fil'){const analysis=document.createElement('div');analysis.className='workshop-added';analysis.innerHTML=forecasts();view.append(analysis)}
  notify();
 }
 document.addEventListener('input',event=>{if(event.target.id==='workshop-label-search'){document.getElementById('workshop-label-item').innerHTML=labelOptions(event.target.value)}});
 document.addEventListener('submit',event=>{if(event.target.id!=='workshop-adjust')return;event.preventDefault();const form=event.target,f=new FormData(form),delta=Number(f.get('qty'))*(f.get('direction')==='out'?-1:1);try{const item=S[form.dataset.kind]?.find(x=>x.id===form.dataset.id);const snapshot=item?{...item}:null;W.adjustStock(S,form.dataset.kind,form.dataset.id,delta);if(!save()){Object.assign(item,snapshot);return}close();render();toast('Stok güncellendi')}catch(error){toast(error.message)}});
 document.addEventListener('change',async event=>{if(event.target.id!=='workshop-qr-file'||!event.target.files?.length)return;const url=URL.createObjectURL(event.target.files[0]);try{const img=new Image();img.src=url;await img.decode();const code=decodeImage(img);if(!code)throw Error('QR kodu okunamadı');openStock(code)}catch(error){toast(error.message)}finally{URL.revokeObjectURL(url)}});
 document.addEventListener('click',async event=>{const b=event.target.closest('[data-workshop]');if(!b)return;const a=b.dataset.workshop,id=b.dataset.id;try{
  if(a==='photo-view'){
   const p=S.products.find(x=>String(x.id)===id);
   if(!p?.photo)return;
   const url=window.layerPhotoUrl?layerPhotoUrl(p.photo):p.photo;
   const box=modal(e(p.name),'<figure class="studio-photo"><img src="'+e(url)+'" alt="'+e(p.name)+'"></figure>');
   box?.querySelector('img')?.addEventListener('error',()=>{box.querySelector('figure').textContent='Fotoğraf açılamadı.'});
   box?.querySelector('button')?.focus();
  }else if(a==='device-add')connectDevice(id);else if(a==='device-stop'){if(deviceOwner)await linkIO(deviceOwner,id,'delete');detach(id);paintDevice(id);}else if(a==='device-reload')await pollDevice(id);else if(a==='close')close();else if(a==='spool-inbox')await openSpoolReview();else if(a==='spool-open'){close();await openSpoolReview(id)}else if(a==='spool-confirm')await confirmSpools(b);else if(a==='cloud-account')await cloudAccount(id);else if(a.startsWith('cloud-')){await cloudAction(a,b);bambuStatusAt=0;}else if(a==='bridge-help')setupHelp();else if(a==='bambu-tab'){
   const panel=b.closest('.bambu-panel[data-printer]');
   if(!panel||!bambuTabs.some(([key])=>key===id))return;
   bambuViews.set(panel.dataset.printer,id);
   redrawPrinter(panel);
   if(id==='connection')await bambuStatus();
  }
  else if(a==='bambu-refresh'){if(!bambuAccountStatus?.links?.some(l=>String(l.printerId)===id))return;b.disabled=true;try{await window.layerBambuCloud('refresh',{printerId:id});toast('Bulut kontrolü sıraya alındı');await bambuStatus(true)}finally{b.disabled=false}}
  else if(a==='bambu-review'||a==='bambu-review-save'){
   const printer=S.set.printers.find(x=>x.id===id&&!x.removedAt),task=printer?.bambuCloudTelemetry?.history?.find(x=>x.id===b.dataset.taskId);if(!task)throw Error('Baskı geçmişi bulunamadı');
   if(a==='bambu-review')bambuReview(printer,task);
   else{
    const productId=document.getElementById('bambu-review-product').value,qty=Number(document.getElementById('bambu-review-qty').value);
    const materials=[...document.querySelectorAll('.bambu-review-material')].map(el=>({spoolId:el.querySelector('[data-review-spool]').value,grams:Number(el.querySelector('[data-review-grams]').value)}));
    const next=window.LayerSync.clone(S),draftPrinter=next.set.printers.find(x=>x.id===id);W.cloudReviewTask(next,draftPrinter,task,productId,qty,materials,D);
    if(!confirm(printer.bambuCloudTelemetry?.filamentConsumption?.[task.id]?'Bu baskı için önceden düşülen filamentler korunacak. Ürün adedini stoğa ekleyelim mi?':'Bu baskı daha önce üretim veya stok kaydına işlenmedi mi? Onaylarsan ürün adedi eklenecek, seçilen makaralardan gramaj düşülecek.'))return;
    const learnedAt=new Date().toISOString();
    if(document.getElementById('bambu-review-learn').checked&&!(draftPrinter.bambuRules||[]).some(r=>r.title.trim().toLocaleLowerCase('tr')===task.title.trim().toLocaleLowerCase('tr')))draftPrinter.bambuRules=[...(draftPrinter.bambuRules||[]),{id:crypto.randomUUID(),title:task.title,productId,qty,createdAt:learnedAt}];
    if(document.getElementById('bambu-review-learn-spools').checked&&task.materials?.length===materials.length){
     const map={...(draftPrinter.bambuSpoolMap||{})},dates={...(draftPrinter.bambuSpoolMappedAt||{})};
     task.materials.forEach((m,i)=>{if(m.amsId!=null&&m.slotId!=null&&m.color){const key=W.cloudMaterialKey(m);map[key]=materials[i].spoolId;dates[key]=learnedAt;}});
     draftPrinter.bambuSpoolMap=map;draftPrinter.bambuSpoolMappedAt=dates;
    }
    const previous=S;S=next;if(!save()){S=previous;return;}close();render();toast('Bulut baskısı üretime işlendi');
   }
  }else if(a.startsWith('bambu-map-')||a.startsWith('bambu-rule-')){
   const p=S.set.printers.find(x=>x.id===id&&!x.removedAt);if(!p)throw Error('Yazıcı bulunamadı');
   if(a==='bambu-map-edit')bambuMapping(p,b.dataset.slot);
   else if(a==='bambu-rule-edit')bambuRule(p,b.dataset.task);
   else if(a==='bambu-map-save'){
    const unit=Number(document.getElementById('bambu-map-unit').value),slot=Number(document.getElementById('bambu-map-slot').value),spool=document.getElementById('bambu-map-spool').value;
    if(![unit,slot].every(v=>Number.isInteger(v)&&v>=0&&v<=255))throw Error('Geçerli AMS ve yuva kimliği gir');
    const key=b.dataset.slot||unit+':'+slot;if(spool&&!S.fil.some(f=>f.id===spool))throw Error('Makara bulunamadı');
    if(p.bambuSpoolMap?.[key]!==spool){p.bambuSpoolMap={...(p.bambuSpoolMap||{}),[key]:spool};p.bambuSpoolMappedAt={...(p.bambuSpoolMappedAt||{}),[key]:new Date().toISOString()};save();}
    close();render();toast('Makara eşleşmesi kaydedildi');
   }else if(a==='bambu-rule-save'){
    const title=document.getElementById('bambu-rule-task').value.trim(),productId=document.getElementById('bambu-rule-product').value,qty=Number(document.getElementById('bambu-rule-qty').value);
    if(!title||!S.products.some(x=>x.id===productId&&!x.archivedAt)||!Number.isInteger(qty)||qty<1)throw Error('Görev adı, ürün ve geçerli adet gerekli');
    if((p.bambuRules||[]).some(r=>r.title.trim().toLocaleLowerCase('tr')===title.toLocaleLowerCase('tr')))throw Error('Bu görev için kural zaten var');
    p.bambuRules=[...(p.bambuRules||[]),{id:crypto.randomUUID(),title,productId,qty,createdAt:new Date().toISOString()}];save();close();render();toast('Otomatik üretim kuralı kaydedildi');
   }else if(a==='bambu-rule-remove'&&confirm('Bu görev için otomatik üretim kuralı kaldırılsın mı?')){p.bambuRules=(p.bambuRules||[]).filter(r=>r.id!==b.dataset.rule);save();render();}
  }else if(a==='calendar-prev'||a==='calendar-now'||a==='calendar-next'){calendarShift=a==='calendar-now'?0:calendarShift+(a==='calendar-prev'?-1:1);decorate()}
  else if(a==='arm'){const job=W.active(S).find(j=>j.id===id);if(!job)throw Error('Üretim bulunamadı');const materials=W.plannedMaterials(S,job);modal('Bambu görevini bağla','<p>Bambu Studio’da görünen görev adını aynen gir. Bu iş tamamlandığında '+n(job.qty)+' ürün ve aşağıdaki reçete gramajları işlenecek.</p>'+materials.map(m=>'<p>'+e(S.fil.find(f=>f.id===m.spoolId)?.color)+' · '+m.grams+' g</p>').join('')+'<label>Baskı görev adı<input id="workshop-task" placeholder="Bambu Studio görev adı"></label>'+button('arm-confirm','Otomatik takibi başlat',id))}
  else if(a==='arm-confirm'){const job=W.active(S).find(j=>j.id===id);W.arm(S,job,document.getElementById('workshop-task').value,new Date().toISOString());save();close();render();toast('Otomatik üretim takibi açıldı')}
  else if(a==='disarm'){const job=W.active(S).find(j=>j.id===id);if(job?.bambuAutomation){job.bambuAutomation.enabled=false;save();render()}}
  else if(a==='scan')scan();else if(a==='scan-code')openStock(document.getElementById('workshop-code').value);else if(a==='camera')await camera();
  else if(a==='label-select')labelSelect();else if(a==='label-create')await label(document.getElementById('workshop-label-item').value);else if(a==='label')await label(W.stockCode(b.dataset.kind,id));else if(a==='label-download'){const img=document.getElementById('workshop-qr-img');if(!img?.src)throw Error('QR hazırlanıyor');const response=await fetch(img.src),blob=await response.blob();if(window.shareLayerBinary)await window.shareLayerBinary('layer-stok-qr.png',blob);else{const link=document.createElement('a');link.href=img.src;link.download='layer-stok-qr.png';link.click()}}
  else if(a==='push-enable'){b.disabled=true;try{await window.LayerPush.enable();toast('Telefon bildirimleri açıldı')}finally{b.disabled=false;decorate()}}
  else if(a==='push-disable'){b.disabled=true;try{await window.LayerPush.disable();toast('Telefon bildirimleri kapatıldı')}finally{b.disabled=false;decorate()}}
  else if(a==='notifications'){if(localStorage.getItem('layer-notifications')==='1')localStorage.removeItem('layer-notifications');else{localStorage.setItem('layer-notifications','1');localStorage.removeItem('layer-notification-seen');if(window.Notification?.permission==='default')await Notification.requestPermission()}decorate()}
 }catch(error){toast(error.message||'İşlem tamamlanamadı')}});
 window.addEventListener('layer:render',decorate);
 window.addEventListener('online',pollAll);
 window.addEventListener('pagehide',stopCamera);
 window.LayerWorkshopUI={productArchive,printProfile};
})();
