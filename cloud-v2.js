(function(){
 'use strict';
 const KEY='atolye-v1',model=window.LayerSync,copy=model.clone;
 const db=window.supabase.createClient(window.SUPABASE_URL,window.SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}});
 const media=createLayerMedia(db);let base=null,userId=null,revision=0,transaction=null,busy=false,blocked=false,timer,channel,loading=false,verifiedOnline=false,verifying=false,saveTail=Promise.resolve();
 const $=id=>document.getElementById(id);let releaseTabLock;
 async function claimTab(id){if(releaseTabLock)return;if(!navigator.locks)throw Error('Bu tarayıcı güvenli sekme kilidini desteklemiyor. Güncel Chrome/Safari veya yeni Yazıcı Atölyem uygulamasını kullan.');const acquired=await new Promise((resolve,reject)=>navigator.locks.request('layer-editor-'+id,{ifAvailable:true},lock=>{if(!lock){resolve(false);return;}resolve(true);return new Promise(release=>releaseTabLock=release);}).catch(reject));if(!acquired)throw Error('Yazıcı Atölyem bu tarayıcıda başka sekmede açık. Bekleyen kayıtları korumak için diğer sekmeyi kapatıp burada tekrar aç.');}
 function gate(title,body){document.body.classList.remove('cloud-ready');$('cloud-gate').hidden=false;$('cloud-gate').innerHTML='<section class="cloud-card"><h1>'+title+'</h1>'+body+'<p id="cloud-message" role="status"></p></section>';}
 function say(text,error=false,kind=''){const login=$('cloud-message');if(login)login.textContent=text;let status=$('layer-sync-status');if(!status){status=document.createElement('div');status.id='layer-sync-status';status.setAttribute('role','status');document.body.appendChild(status);}status.textContent=text;status.dataset.error=String(error);status.dataset.kind=kind;status.hidden=!error;}
 function dirty(){return !!transaction||!!base&&!model.equal(model.diff(base,S),[]);}
 window.layerHasUnsyncedChanges=()=>busy||blocked||dirty();
 function persist(){if(!userId)return Promise.resolve();const state={base:copy(base),desired:copy(S),transaction:transaction?copy(transaction):null,blocked};saveTail=saveTail.catch(()=>{}).then(()=>LayerOutbox.put(userId,state));return saveTail;}
 function cache(){try{localStorage.setItem(KEY,JSON.stringify(S));}catch(_){/* IndexedDB is the durable outbox; the compatibility cache is optional. */}}
 async function call(name,args){const r=await db.rpc(name,args);if(r.error)throw r.error;return r.data;}
 function formOpen(){return !!document.querySelector('#feature-modal,.sheet');}
 function draw(){cache();if(!formOpen()&&window.render)render();}
 function download(name,data){const blob=new Blob([JSON.stringify(data,null,1)],{type:'application/json'});if(window.shareLayerBackup)return window.shareLayerBackup(name,blob);const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);}
 function conflict(error){blocked=true;say('Kayıt çakışması: '+(error.message||error)+'. Değişikliklerin bu cihazda korunuyor.',true);persist().catch(()=>{});let panel=$('layer-conflict');if(panel)return;panel=document.createElement('section');panel.id='layer-conflict';panel.className='layer-conflict';panel.innerHTML='<b>Bu işlem otomatik birleştirilemedi</b><p></p><button id="conflict-download">Yerel değişiklikleri indir</button><button id="conflict-refresh">Güncel kaydı al</button>';panel.querySelector('p').textContent=error.message||String(error);document.body.appendChild(panel);$('conflict-download').onclick=()=>download('layer-bekleyen-degisiklikler.json',{base,desired:S,transaction});$('conflict-refresh').onclick=async()=>{if(!verifiedOnline||!navigator.onLine){toast('Bulut bağlantısı kurulunca tekrar dene.');return}if(!confirm('Yerel değişiklikler ayrı kurtarma kopyasında korunacak. Ekrandaki kayıtları buluttan yeniden yüklemek istiyor musun?'))return;try{await LayerOutbox.put(userId+'-recovery-'+Date.now(),{base,desired:copy(S),transaction});transaction=null;blocked=false;base=null;if(typeof draft!=='undefined')draft=null;if($('sheet'))$('sheet').innerHTML='';$('feature-modal')?.remove();await refresh(true);panel.remove();}catch(e){say(e.message,true);}};}
 window.save=function(){if(!base){toast('Bulut verisi henüz hazır değil.');return false;}if(blocked){toast('Önce kayıt çakışmasını çöz.');return false;}model.normalize(S);cache();say(navigator.onLine?'Değişiklikler kaydediliyor…':'Çevrimdışı · Değişiklikler bu cihazda bekliyor.',!navigator.onLine,'connection');persist().then(()=>{clearTimeout(timer);timer=setTimeout(flush,250);}).catch(e=>conflict(Error('Cihaza güvenli kayıt yapılamadı: '+e.message)));return true;};
 async function flush(){
  if(!userId||!verifiedOnline||busy||blocked||!base||!navigator.onLine)return;
  if(!dirty())return;
  busy=true;
  try{
   if(!transaction){const original=copy(S),sent=await media.externalize(original),changes=model.diff(base,sent);if(!changes.length){busy=false;return;}transaction={id:crypto.randomUUID(),changes,original,sent};}
   await persist();
   const sentTransaction=transaction,result=await call('layer_apply_changes',{p_id:transaction.id,p_changes:transaction.changes});
   // Retain edits made while the request was in flight; never resend a committed stock delta.
   while(formOpen())await new Promise(resolve=>setTimeout(resolve,200));
   let next;try{next=model.rebase(sentTransaction.original,S,result.payload);}catch(e){base=copy(result.payload);transaction=null;throw e;}
   base=copy(result.payload);revision=Number(result.revision);S=next;transaction=null;
   await persist();await media.resolve(S);draw();say('Buluta kaydedildi · Cihazlar eşitleniyor.');
  }catch(error){if(!(!error.code&&/fetch|network|offline|timeout|connection/i.test(error.message||'')||error.code==='40P01')){conflict(error);}else{say('Bağlantı kurulamadı. İşlem güvenli kuyrukta; yeniden denenecek.',true,'connection');clearTimeout(timer);timer=setTimeout(flush,5000);}}
  finally{busy=false;}
  if(!blocked&&dirty()&&!timer)timer=setTimeout(flush,250);
  else if(!blocked&&dirty()&&navigator.onLine){clearTimeout(timer);timer=setTimeout(flush,1000);}
 }
 async function refresh(force=false){
  if(!userId||!verifiedOnline||loading||busy||blocked||!navigator.onLine||!force&&(dirty()||formOpen()))return;
  loading=true;
  try{const result=await call('layer_get_state');if(!force&&Number(result.revision)<=revision){if(!busy&&!dirty()&&navigator.onLine&&document.getElementById('layer-sync-status')?.dataset.kind==='connection')say('Canlı eşitleme bağlı.');return;}
   // A user may have edited while this read was in flight.
   if(!force&&(busy||blocked||dirty()||formOpen()))return;
   await media.resolve(result.payload);if(!force&&(busy||blocked||dirty()||formOpen()))return;
   base=copy(result.payload);revision=Number(result.revision);S=copy(result.payload);window.normalizeAppData?.();model.normalize(S);await persist();draw();say('Canlı eşitleme bağlı.');
  }finally{loading=false;}
 }
 function realtime(){if(channel)db.removeChannel(channel);channel=db.channel('layer-record-changes').on('postgres_changes',{event:'INSERT',schema:'public',table:'layer_requests'},()=>{refresh().catch(()=>{});}).subscribe(status=>{if(status==='SUBSCRIBED')refresh().catch(()=>{});});}
 async function verifyMembership(id){
  const membership=await db.from('workspace_members').select('user_id').eq('user_id',id).maybeSingle();
  if(membership.error)throw membership.error;
  if(!membership.data)throw Error('Bu hesap atölyeye yetkili değil.');
 }
 async function syncNow(){
  if(!userId||!navigator.onLine)return;
  if(!verifiedOnline){
   if(verifying)return;verifying=true;const id=userId;
   try{await verifyMembership(id);if(userId!==id)return;verifiedOnline=true;realtime();}
   catch(error){if(userId===id)say('Bulut hesabı doğrulanamadı. Yerel kayıtlar bu cihazda korunuyor.',true,'connection');return}
   finally{verifying=false}
  }
  await flush();await refresh().catch(()=>{});
 }
 async function workspace(session){
  const id=session.user.id,saved=await LayerOutbox.get(id);
  verifiedOnline=false;
  if(navigator.onLine){await verifyMembership(id);verifiedOnline=true;}
  else if(!saved?.base||!saved.desired)throw Error('Bu cihazda çevrimdışı açılabilecek doğrulanmış kayıt yok.');
  await claimTab(id);userId=id;
  if(!verifiedOnline){
   base=copy(saved.base);S=copy(saved.desired);transaction=saved.transaction;blocked=!!saved.blocked;
   model.normalize(S);window.normalizeAppData?.();cache();
   $('cloud-gate').hidden=true;document.body.classList.add('cloud-ready');render();window.dispatchEvent(new CustomEvent('workshop:owner',{detail:id}));
   if(blocked)conflict(Error('Önceki oturumdan kalan işlem inceleme bekliyor.'));else if(dirty())say('Çevrimdışı · Değişiklikler bu cihazda bekliyor.',true,'connection');else say('Çevrimdışı kayıtlar açıldı.');
   return;
  }
  // Preserve pre-upgrade local work before replacing the legacy localStorage cache.
  if(!saved){const legacy=localStorage.getItem(KEY);if(legacy&&!await LayerOutbox.get(userId+'-legacy-upgrade')){let data;try{data=JSON.parse(legacy);}catch(_){data={raw:legacy};}await LayerOutbox.put(userId+'-legacy-upgrade',{data,createdAt:new Date().toISOString()});}}
  if(saved&&saved.base&&(saved.transaction||saved.blocked||model.diff(saved.base,saved.desired).length)){
   base=saved.base;S=saved.desired;transaction=saved.transaction;blocked=saved.blocked;await media.resolve(S);
  }else{base=null;await refresh(true);}
  window.normalizeAppData?.();
  if(blocked)conflict(Error('Önceki oturumdan kalan işlem inceleme bekliyor.'));else await flush();
  if(!dirty()&&!blocked){const backup=await call('layer_backup',{p_action:'daily',p_id:crypto.randomUUID(),p_label:'Otomatik günlük yedek'});S.backups=copy(backup.payload.backups);base.backups=copy(S.backups);await persist();}
  $('cloud-gate').hidden=true;document.body.classList.add('cloud-ready');render();window.dispatchEvent(new CustomEvent('workshop:owner',{detail:id}));realtime();
 }
 async function start(){
  gate('Atölye açılıyor…','');const response=await db.auth.getSession();if(response.error)throw response.error;if(response.data.session)return workspace(response.data.session);
  gate('Yazıcı Atölyem','<form id="cloud-login"><label class="cloud-label">Kullanıcı adı<input id="cloud-username" autocomplete="username" value="layerstudiosivas" required></label><label class="cloud-label">Şifre<input id="cloud-password" type="password" autocomplete="current-password" required></label><label class="cloud-check"><input type="checkbox" id="cloud-remember" checked> Beni hatırla</label><button type="submit">Giriş yap</button></form>');
  window.resetLayerNavigation?.();$('cloud-login').onsubmit=async event=>{event.preventDefault();const name=$('cloud-username').value.trim().toLowerCase();if(name!=='layerstudiosivas'){say('Kullanıcı adı veya şifre yanlış.',true);return;}const result=await db.auth.signInWithPassword({email:'layerstudiosivas@layerstudiosivas.invalid',password:$('cloud-password').value});if(result.error){say('Kullanıcı adı veya şifre yanlış.',true);return;}try{await workspace(result.data.session);}catch(e){say(e.message,true);}};
 }
 window.layerSpoolPending=async review=>{
  if(!verifiedOnline||!navigator.onLine)throw Error('Makara eşleştirmesi için Yazıcı Atölyem oturumu ve internet gerekli.');
  return call('layer_spool_pending',{p_review:review||null});
 };
 window.layerSpoolConfirm=async(review,spools)=>{
  if(!verifiedOnline||!navigator.onLine||busy||blocked||dirty())throw Error('Önce internet bağlantısını ve bekleyen değişikliklerin eşitlenmesini kontrol et.');
  const result=await call('layer_spool_confirm',{p_review:review,p_choices:spools});
  return result;
 };
 window.layerSpoolSync=()=>refresh();
 window.layerBambuCloud=async(action,data={})=>{
  if(!navigator.onLine)throw Error('Bulut bağlantısı için internet gerekli.');
  const {data:session,error}=await db.auth.getSession();
  if(error||!session.session)throw Error('Yazıcı Atölyem oturumunu aç.');
  const response=await fetch(window.SUPABASE_URL+'/functions/v1/layer-bambu-cloud',{method:'POST',headers:{'Content-Type':'application/json',apikey:window.SUPABASE_PUBLISHABLE_KEY,Authorization:'Bearer '+session.session.access_token},body:JSON.stringify({action,...data}),cache:'no-store',signal:AbortSignal.timeout(35000)});
  const result=await response.json();if(!response.ok)throw Error(result.error||'Bambu bulut bağlantısı tamamlanamadı.');return result;
 };
 window.layerPushPublicKey=async()=>{if(!verifiedOnline||!navigator.onLine)throw Error('Bildirim kurulumu için internet gerekli.');const key=await call('layer_push_key');if(!key)throw Error('Bildirim sunucusu henüz hazır değil.');return key};
 window.layerPushRegister=async subscription=>{if(!verifiedOnline||!navigator.onLine)throw Error('Bildirim kurulumu için internet gerekli.');return call('layer_push_subscribe',{p_subscription:subscription})};
 window.layerPushUnregister=async endpoint=>{if(verifiedOnline&&navigator.onLine)await call('layer_push_unsubscribe',{p_endpoint:endpoint})};
 window.layerCreateBackup=async function(exportFile=false){try{await flush();if(dirty()||blocked)throw Error('Önce bekleyen değişikliklerin kaydedilmesini bekle.');const backup=await call('layer_backup',{p_action:'create',p_id:crypto.randomUUID(),p_label:'Manuel yedek'});S.backups=copy(backup.payload.backups);base.backups=copy(S.backups);await persist();draw();if(exportFile)await window.jsonYedekIndir();else toast('Yedek bulutta saklandı.');}catch(e){say(e.message,true);}};
 window.layerRestoreBackup=async function(id){try{await flush();if(dirty()||blocked)throw Error('Önce bekleyen kayıtları tamamla.');const payload=await call('layer_backup',{p_action:'get',p_id:id});if(!payload)throw Error('Yedek bulunamadı.');await window.layerRestoreState(payload);}catch(e){say(e.message,true);}};
 window.layerRestoreState=async function(payload){if(!verifiedOnline||!navigator.onLine)throw Error('Geri yükleme için bulut bağlantısı gerekli.');await flush();if(dirty()||blocked)throw Error('Bekleyen kayıtlar varken geri yükleme yapılamaz.');if(!payload||!Array.isArray(payload.products))throw Error('Geçerli Yazıcı Atölyem yedeği değil.');if(!confirm('Yedek önizlemesi: '+S.products.length+' → '+payload.products.length+' ürün, '+S.fil.length+' → '+(payload.fil||[]).length+' makara, '+S.orders.length+' → '+(payload.orders||[]).length+' sipariş. Geri yükleme yapılsın mı? Önce kurtarma yedeği alınacak.'))return;await call('layer_backup',{p_action:'create',p_id:crypto.randomUUID(),p_label:'Geri yükleme öncesi kurtarma yedeği'});const restored=copy(payload);for(const kind of ['quotes','productionJobs','suppliers','purchases','modelFiles'])if(!Object.hasOwn(restored,kind))restored[kind]=copy(S[kind]||[]);restored.lastRestore={id:crypto.randomUUID(),date:new Date().toISOString()};const desired=model.normalize(restored);desired.backups=S.backups;desired.stockMovements=copy(S.stockMovements||[]);desired.financialEntries=copy(S.financialEntries||[]);const sent=await media.externalize(desired);transaction={id:crypto.randomUUID(),original:copy(desired),sent,changes:model.diff(base,sent,{absolute:true})};S=desired;await persist();await flush();};
 window.jsonYedekIndir=async function(){try{if(!base)throw Error('Önce giriş yap.');const payload=copy(S);delete payload.backups;const data=await media.portable(payload);await download('layer-yedek-'+new Date().toISOString().slice(0,10)+'.json',{meta:{schemaVersion:3,exportedAt:new Date().toISOString()},data});toast('Fotoğraf ve model dosyalarını içeren yedek hazır.');}catch(e){say('Yedek indirilemedi: '+e.message,true);}};
 document.addEventListener('click',async event=>{if(!event.target.closest('[data-cloud-signout]'))return;if(window.layerHasUnsyncedChanges()){toast('Çıkıştan önce bekleyen kayıtları tamamla.');return;}try{await window.layerDisablePush?.()}catch(_){/* Device subscription is removed locally by the push adapter. */}await db.auth.signOut();});
 db.auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT'){window.dispatchEvent(new Event('workshop:logout'));if(channel)db.removeChannel(channel);channel=null;userId=null;base=null;transaction=null;blocked=false;verifiedOnline=false;clearTimeout(timer);releaseTabLock?.();releaseTabLock=null;start().catch(e=>say(e.message,true));}});
 document.addEventListener('click',event=>{if(blocked&&!event.target.closest('#layer-conflict')){event.preventDefault();event.stopImmediatePropagation();toast('Önce bekleyen kayıt çakışmasını çöz.');}},true);
 function recoveryButton(){const row=document.querySelector('.bkp-card .row');if(!row||$('layer-legacy-recovery'))return;const button=document.createElement('button');button.id='layer-legacy-recovery';button.className='sm';button.textContent='Geçiş öncesi cihaz kaydını indir';button.onclick=async()=>{try{const saved=await LayerOutbox.get(userId+'-legacy-upgrade');if(!saved){toast('Bu cihazda eski sürümden kalan kayıt yok.');return;}await download('layer-gecis-oncesi-cihaz-yedegi.json',saved);}catch(e){say(e.message,true);}};row.appendChild(button);}
 document.addEventListener('click',()=>setTimeout(recoveryButton,0));
 window.addEventListener('beforeunload',event=>{if(window.layerHasUnsyncedChanges()){event.preventDefault();event.returnValue='';}});
 window.addEventListener('online',()=>{syncNow().catch(()=>{});});
 window.addEventListener('offline',()=>{if(dirty())say('Çevrimdışı · Değişiklikler bu cihazda bekliyor.',true,'connection');});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden){syncNow().catch(()=>{});}});
 setInterval(()=>{if(!document.hidden){syncNow().catch(()=>{});if(base&&verifiedOnline&&navigator.onLine)media.resolve(S).catch(()=>{});}},30000);
 document.addEventListener('DOMContentLoaded',()=>start().catch(e=>{gate('Bağlantı kurulamadı','<p>İnternet bağlantını kontrol et ve sayfayı tekrar aç. Bekleyen kayıtlar bu cihazda korunur.</p>');say(e.message,true);}));
 window.dispatchEvent(new Event('layer:boot-ready'));
})();
