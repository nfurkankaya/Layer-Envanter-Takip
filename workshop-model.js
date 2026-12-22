(function(root){
 'use strict';
 const num=value=>{const n=parseFloat(String(value).replace(',','.'));return Number.isFinite(n)?n:0};
 const round=value=>Math.round(value*100)/100;
 const active=state=>(state.productionJobs||[]).filter(j=>!j.archivedAt&&!j.completedAt&&['Planlandı','Üretimde'].includes(j.status));
 const nameKey=value=>String(value||'').trim().normalize('NFKC').toLocaleLowerCase('tr');
 function plannedMaterials(state,job){
  const p=state.products.find(p=>p.id===job.productId),qty=Number(job.qty);
  if(!p||!Number.isInteger(qty)||qty<1)throw Error('Ürün ve adet geçersiz');
  const recipe=(p.fils||[]).filter(f=>num(f.gram)>0);
  if(!recipe.length)throw Error('Ürün reçetesinde kullanılan filament gramajı yok');
  const usage=new Map();
  for(const line of recipe){
   const spool=state.fil.find(f=>f.id===line.filId);
   if(!spool)throw Error('Reçetedeki tüm filamentleri mevcut makaralara bağla');
   usage.set(spool.id,(usage.get(spool.id)||0)+num(line.gram)*qty/Math.max(1,num(p.qty)));
  }
  return [...usage].map(([spoolId,grams])=>({spoolId,grams:round(grams)}));
 }
 function arm(state,job,task,now){
  if(!active(state).includes(job)||!state.set.printers.some(p=>p.id===job.printerId&&!p.removedAt))throw Error('Aktif üretim ve yazıcı seç');
  if(!String(task||'').trim())throw Error('Bambu Studio baskı görev adını gir');
  if(active(state).some(j=>j.id!==job.id&&j.printerId===job.printerId&&j.bambuAutomation?.enabled))throw Error('Bu yazıcıda başka bir otomatik üretim açık');
  const materials=plannedMaterials(state,job);for(const m of materials){if(num(state.fil.find(f=>f.id===m.spoolId)?.left)<m.grams)throw Error('Reçete için yeterli filament stoğu yok');}
  job.bambuAutomation={enabled:true,task:String(task).trim(),armedAt:now,qty:job.qty,materials};
  delete job.bambuRun;delete job.bambuReview;
 }
 function normalizeReport(previous,report,now){
  const p=report?.print;if(!p||typeof p!=='object')return null;
  const state=String(p.gcode_state??previous?.state??'').toUpperCase();
  if(!['IDLE','RUNNING','PREPARE','PAUSE','FINISH','FAILED','SLICING','INIT','INITING'].includes(state))return null;
  const field=(key,old,min,max)=>{const v=p[key];return v!==undefined&&v!==null&&Number.isFinite(Number(v))?Math.max(min,Math.min(max,Number(v))):old??null};
  const starts=['IDLE','FINISH','FAILED'].includes(previous?.state)&&['PREPARE','RUNNING'].includes(state);
  const task=String(p.subtask_name??p.gcode_file??(starts?'':previous?.task)??'').slice(0,240);
  const taskId=String(p.subtask_id??p.task_id??(starts?'':previous?.taskId)??'').slice(0,100);
  return {state,task,taskId,percent:field('mc_percent',starts?null:previous?.percent,0,100),remainingMinutes:field('mc_remaining_time',starts?null:previous?.remainingMinutes,0,100000),nozzle:field('nozzle_temper',previous?.nozzle,0,400),bed:field('bed_temper',previous?.bed,0,200),reportedAt:now};
 }
 function productParts(state,p){
  const q=Math.max(1,num(p.qty)||1),h=num(p.h)+num(p.m)/60,pr=state.set?.printers?.find(x=>x.id===p.printer)||{};
  const rate=(v,f)=>v===undefined||v===''?num(f):num(v);
  const parts={fil:0,el:0,lab:0,am:0,wa:0,pack:num(p.pack),alis:0,ex:(p.extras||[]).reduce((a,x)=>a+num(x.cost),0)};
  if(p.type==='uretim'){
   parts.fil=p.fils?p.fils.reduce((a,s)=>a+num(s.gram)*num(s.kg)/1000,0):num(p.gram)*num(p.kg)/1000;
   parts.el=rate(p.watt,pr.watt)/1000*h*rate(p.kwh,state.set?.kwh);parts.lab=num(p.labor)*h;
   parts.am=rate(p.amort,num(pr.life)>0?num(pr.price)/num(pr.life):0)*h;parts.wa=(parts.fil+parts.el+parts.lab+parts.am)*num(p.waste)/100;
   for(const key of ['fil','el','lab','am','wa'])parts[key]/=q;
  }else parts.alis=p.mode==='bulk'?num(p.bulk)/Math.max(1,num(p.bq)||1):num(p.alis);
  return parts;
 }
 function estimatedCost(state,p){return Object.values(productParts(state,p)).reduce((a,v)=>a+v,0)}
 function processReport(state,printerId,report,sessionId,domain){
  const printer=state.set.printers.find(p=>p.id===printerId&&!p.removedAt);if(!printer)throw Error('Yazıcı kaydı bulunamadı');
  printer.bambuTelemetry=report;
  const jobs=active(state).filter(j=>j.printerId===printerId&&j.bambuAutomation?.enabled);
  if(jobs.length!==1)return null;
  const job=jobs[0],plan=job.bambuAutomation;
  if(nameKey(plan.task)!==nameKey(report.task)){
   if(job.bambuRun&&['RUNNING','PREPARE','IDLE'].includes(report.state)&&report.task){job.bambuReview='Yazıcı görevi değişti; önceki üretimi doğrula.';plan.enabled=false;}
   return null;
  }
  if(job.bambuRun&&report.state==='IDLE'){job.bambuReview='Baskı bitişi doğrulanamadı; üretimi kontrol et.';plan.enabled=false;return null;}
  if(Date.parse(report.reportedAt)<Date.parse(plan.armedAt))return null;
  if(['RUNNING','PAUSE'].includes(report.state)){
   if(!job.bambuRun||job.bambuRun.sessionId!==sessionId){
    // A new connection may see a running task. Never infer completion from an old terminal report.
    job.bambuRun={sessionId,taskId:report.taskId,startedAt:report.reportedAt};
   }else if(job.bambuRun.taskId&&report.taskId&&job.bambuRun.taskId!==report.taskId){job.bambuReview='Baskı kimliği değişti; otomatik işlem durduruldu.';plan.enabled=false;return null;}
   job.status='Üretimde';return null;
  }
  if(!['FINISH','FAILED'].includes(report.state)||!job.bambuRun)return null;
  if(job.bambuRun.sessionId!==sessionId){job.bambuReview='Bağlantı kesildikten sonra tamamlanma görüldü. Üretim miktarını doğrula.';plan.enabled=false;return null;}
  if(job.bambuRun.taskId&&report.taskId&&job.bambuRun.taskId!==report.taskId)return null;
  if(report.state==='FAILED'){job.bambuReview='Baskı başarısız. Gerçek fire ve gramajı üretim kaydından gir.';plan.enabled=false;return null;}
  if(report.percent!==100){job.bambuReview='Baskı tamamlanma yüzdesi doğrulanamadı.';plan.enabled=false;return null;}
  const hours=round(Math.max(0,(Date.parse(report.reportedAt)-Date.parse(job.bambuRun.startedAt))/3600000));
  try{
   const result=domain.completeProduction(state,job,{qty:plan.qty,failedQty:0,hours,failedCost:0,materials:plan.materials},'bambu-'+job.id,report.reportedAt,p=>estimatedCost(state,p));
   const dayParts=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Istanbul',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(report.reportedAt));const dayPart=key=>dayParts.find(x=>x.type===key).value;result.date=dayPart('year')+'-'+dayPart('month')+'-'+dayPart('day');
   result.source='Bambu Lab';result.materialSource='Planlanan reçete';result.durationSource='Gözlemlenen süre';result.bambuTask=report.task;plan.enabled=false;return result;
  }catch(error){job.bambuReview=String(error.message||error);plan.enabled=false;return null;}
 }
 function cloudDevices(value){
  if(!Array.isArray(value?.devices))throw Error('Bambu cihaz listesi okunamadı');
  return value.devices.filter(x=>/^[A-Za-z0-9_-]{6,80}$/.test(String(x.dev_id||''))).map(x=>({serial:String(x.dev_id),name:String(x.name||x.dev_name||'Bambu yazıcı').slice(0,100),model:String(x.dev_product_name||x.dev_model_name||'').slice(0,80),online:typeof x.online==='boolean'?x.online:typeof x.dev_online==='boolean'?x.dev_online:null,status:String(x.print_status||'').slice(0,40),taskId:String(x.print_job??'').slice(0,100)}));
 }
 function cloudReport(device,print,now){
  const online=device.online??(typeof print?.dev_online==='boolean'?print.dev_online:null);
  const labels={RUNNING:'RUNNING',PRINTING:'RUNNING',PREPARE:'PREPARE',PREPARING:'PREPARE',PAUSE:'PAUSE',PAUSED:'PAUSE',SUCCESS:'FINISH',FINISH:'FINISH',FINISHED:'FINISH',FAILED:'FAILED',FAIL:'FAILED',IDLE:'IDLE',OFFLINE:'OFFLINE',SLICING:'SLICING'};
  const printId=String(print?.task_id??''),bindId=String(device.taskId??'');
  const details=print&&(!bindId||!printId||bindId===printId)?print:null;
  const state=online===false?'OFFLINE':labels[String(details?.task_status??device.status??'').toUpperCase()]||labels[String(device.status||'').toUpperCase()]||'UNKNOWN';
  const raw=details?.progress,progress=raw!==null&&raw!==undefined&&raw!==''&&Number.isFinite(Number(raw))&&Number(raw)>=0&&Number(raw)<=100?Number(raw):null;
  return {source:'cloud',online,state,task:String(details?.task_name??'').slice(0,240),taskId:bindId||printId,percent:progress,remainingMinutes:null,nozzle:null,bed:null,reportedAt:now};
 }
 const observedNumber=(value,min,max)=>value!==null&&value!==undefined&&value!==''&&Number.isFinite(Number(value))&&Number(value)>=min&&Number(value)<=max?Number(value):null;
 const colorHex=value=>/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(String(value||'').replace(/^#/,''))?'#'+String(value).replace(/^#/,'').slice(0,6).toUpperCase():null;
 function cloudTaskHistory(raw,serial){
  return (Array.isArray(raw)?raw:[]).filter(t=>String(t.deviceId)===String(serial)&&/^[A-Za-z0-9_-]{1,100}$/.test(String(t.id??''))&&String(t.id)!=='0').slice(0,15).map(t=>({id:String(t.id),title:String(t.title||'').slice(0,240),status:observedNumber(t.status,0,20),startTime:String(t.startTime||''),endTime:String(t.endTime||''),weight:observedNumber(t.weight,0,100000),estimatedSeconds:observedNumber(t.costTime,0,10000000),failedType:observedNumber(t.failedType,0,100000000),skipped: Array.isArray(t.skipObjects)?t.skipObjects.length:observedNumber(t.skipObjects,0,100000),repetitions:observedNumber(t.repetitions,0,100000),materials:(Array.isArray(t.amsDetailMapping)?t.amsDetailMapping:[]).slice(0,16).map(m=>({amsId:observedNumber(m.amsId,0,255),slotId:observedNumber(m.slotId,0,255),color:colorHex(m.targetColor||m.sourceColor),type:String(m.targetFilamentType||m.filamentType||'').slice(0,40),grams:observedNumber(m.weight,0,100000)}))}));
 }
 const cloudMaterialKey=m=>m.amsId+':'+m.slotId+(m.color?':'+String(m.type||'').toUpperCase()+':'+m.color:'');
 function cloudDetails(report,raw,at){
  if(!raw||typeof raw!=='object')return report;
  const fields={percent:['mc_percent',0,100],remainingMinutes:['mc_remaining_time',0,100000],nozzle:['nozzle_temper',0,400],nozzleTarget:['nozzle_target_temper',0,400],bed:['bed_temper',0,200],bedTarget:['bed_target_temper',0,200],chamber:['chamber_temper',0,200],layer:['layer_num',0,100000],totalLayers:['total_layer_num',0,100000],speed:['spd_mag',0,1000],speedLevel:['spd_lvl',0,10],fan:['cooling_fan_speed',0,100],auxFan:['big_fan1_speed',0,100],chamberFan:['big_fan2_speed',0,100],stage:['stg_cur',0,10000],errorCode:['print_error',0,4294967295]};
  const live={};for(const [key,[source,min,max]] of Object.entries(fields)){const v=observedNumber(raw[source],min,max);if(v!==null)live[key]=v;}
  const ams=Array.isArray(raw.ams?.ams)?raw.ams.ams.slice(0,8).map(unit=>({id:observedNumber(unit.id,0,255),temperature:observedNumber(unit.temp,0,100),humidity:observedNumber(unit.humidity,0,100),humidityPercent:observedNumber(unit.humidity_raw,0,100),trays:(Array.isArray(unit.tray)?unit.tray:[]).slice(0,8).map(t=>({id:observedNumber(t.id,0,255),color:colorHex(t.tray_color),type:String(t.tray_type||'').slice(0,40),brand:String(t.tray_sub_brands||'').slice(0,70),remaining:observedNumber(t.remain,0,100),nozzleMin:observedNumber(t.nozzle_temp_min,0,400),nozzleMax:observedNumber(t.nozzle_temp_max,0,400)}))})):null;
  const errors=Array.isArray(raw.hms)?raw.hms.slice(0,12).map(h=>({attr:observedNumber(h.attr,0,4294967295),code:observedNumber(h.code,0,4294967295)})):null;
  const taskId=String(raw.subtask_id??raw.task_id??'');const same=!taskId||taskId==='0'||!report.taskId||taskId===report.taskId;
  if(same){Object.assign(report,live);if(raw.subtask_name)report.task=String(raw.subtask_name).slice(0,240);const wifi=String(raw.wifi_signal||'').match(/^(-?\d+)(dBm)?$/i);if(wifi)report.wifi=observedNumber(wifi[1],-150,0);}
  report.ams=ams;report.activeTray=observedNumber(raw.ams?.tray_now,0,255);report.errors=errors;report.detailAt=at;
  return report;
 }
 function cloudMaterials(state,printer,task){
  if(!task.materials.length)throw Error('Bambu baskı gramajı alınamadı');
  const usage=new Map();
  for(const m of task.materials){
   if(m.grams===null||m.grams<=0||m.amsId===null||m.slotId===null)throw Error('Baskıdaki makara veya gramaj eksik');
   const slot=m.amsId+':'+m.slotId,exact=cloudMaterialKey(m),key=printer.bambuSpoolMap?.[exact]?exact:slot,spoolId=printer.bambuSpoolMap?.[key],spool=state.fil.find(f=>f.id===spoolId);
   if(!spool)throw Error('AMS yuvasını Layer makarasıyla eşleştir');
   if(!Number.isFinite(Date.parse(printer.bambuSpoolMappedAt?.[key]))||Date.parse(printer.bambuSpoolMappedAt[key])>Date.parse(task.startTime))throw Error('Makara eşleştirmesi baskı başlamadan önce yapılmalı');
   if(key===slot&&m.color&&task.materials.some(x=>x.amsId===m.amsId&&x.slotId===m.slotId&&x.color&&x.color!==m.color))throw Error('Aynı AMS yuvasındaki farklı renkleri ayrı ayrı eşleştir');
   if(m.type&&nameKey(spool.material||spool.type)!==nameKey(m.type))throw Error('AMS filament türü, eşleştirilen makaradan farklı');
   const mappedColor=colorHex(spool.hex||spool.colorHex||spool.color);
   if(key===slot&&mappedColor&&m.color&&mappedColor!==m.color)throw Error('AMS filament rengi, eşleştirilen makaradan farklı');
   if(m.color&&key===slot&&!mappedColor)throw Error('Bambu rengi için ayrı makara eşleşmesi gerekli');
   if(m.color&&task.materials.some(x=>x.color&&x.color!==m.color&&printer.bambuSpoolMap?.[cloudMaterialKey(x)]===spoolId))throw Error('Farklı renkler aynı makaraya bağlanamaz');
   usage.set(spoolId,round((usage.get(spoolId)||0)+m.grams));
  }
  if(task.weight!==null&&Math.abs([...usage.values()].reduce((a,b)=>a+b,0)-task.weight)>Math.max(1,task.weight*.03))throw Error('Bambu toplam gramajı, makaralara dağıtılan gramajla uyuşmuyor');
  return [...usage].map(([spoolId,grams])=>({spoolId,grams}));
 }
 function cloudRuleTask(state,printer,task,domain){
  if(task.status!==2||state.production.some(p=>p.bambuCloudTaskId===task.id&&p.printerId===printer.id))return null;
  const rules=(printer.bambuRules||[]).filter(r=>nameKey(r.title)===nameKey(task.title)&&Date.parse(task.startTime)>=Date.parse(r.createdAt));
  if(rules.length!==1)return null;
  const rule=rules[0],product=state.products.find(p=>p.id===rule.productId&&!p.archivedAt);
  if(!product||!Number.isInteger(rule.qty)||rule.qty<1)throw Error('Baskı kuralındaki ürün veya adet geçersiz');
  if(task.skipped>0||task.repetitions>1)throw Error('Atlanan nesne veya tekrarlanan baskı var; gerçek adedi doğrula');
  return completeCloudRecord(state,printer,task,product,rule.qty,cloudMaterials(state,printer,task),'Bambu dilimleme gramajı',domain);
 }
 function completeCloudRecord(state,printer,task,product,qty,materials,materialSource,domain){
  if(task.status!==2||state.production.some(p=>p.bambuCloudTaskId===task.id&&p.printerId===printer.id))throw Error('Baskı tamamlanmamış veya daha önce kaydedilmiş');
  const start=Date.parse(task.startTime),end=Date.parse(task.endTime);
  if(!Number.isFinite(end)||end<=start||end>Date.now()+300000)throw Error('Baskı bitiş zamanı doğrulanamadı');
  const id='bambu-cloud-'+printer.id+'-'+task.id,job={id:'job-'+id,printerId:printer.id,productId:product.id,name:product.name,qty,status:'Planlandı'};
  const record=domain.completeProduction(state,job,{qty,failedQty:0,hours:round((end-start)/3600000),failedCost:0,materials},id,new Date(end).toISOString(),p=>estimatedCost(state,p));
  state.productionJobs.push(job);record.source='Bambu Cloud';record.materialSource=materialSource;record.durationSource='Bulut baskı kaydı';record.bambuCloudTaskId=task.id;record.bambuTask=task.title;
  const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Istanbul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(end));record.date=day;
  return record;
 }
 function cloudReviewTask(state,printer,task,productId,qty,materials,domain){
  const product=state.products.find(p=>p.id===productId&&!p.archivedAt);
  if(!product||!Number.isInteger(qty)||qty<1)throw Error('Ürün ve geçerli adet gerekli');
  if(!Array.isArray(materials)||!materials.length||materials.some(m=>!m.spoolId||!Number.isFinite(m.grams)||m.grams<=0))throw Error('Kullanılan makaraları ve gramajları doğrula');
  return completeCloudRecord(state,printer,task,product,qty,materials,'Elle onaylanan bulut gramajı',domain);
 }
 function cloudAutomatic(state,printer,history,domain){
  const blocked=[];
  for(const task of history.slice().reverse()){
   if(state.production.some(p=>p.bambuCloudTaskId===task.id&&p.printerId===printer.id))continue;
   if(active(state).some(j=>j.printerId===printer.id&&j.bambuAutomation?.enabled&&nameKey(j.bambuAutomation.task)===nameKey(task.title)))continue;
   if(task.status===3){blocked.push({id:task.id,reason:'Baskı başarısız veya iptal edildi; gerçek fireyi kontrol et.'});continue;}
   if(task.status!==2)continue;
   try{if(!cloudRuleTask(state,printer,task,domain))blocked.push({id:task.id,reason:'Ürün ve adet kuralı gerekli.'});}catch(error){blocked.push({id:task.id,reason:String(error.message||error).slice(0,200)});}
  }
  return blocked;
 }
 function applyCloudTasks(state,printerId,serial,report,tasks,domain){
  const printer=state.set?.printers?.find(p=>p.id===printerId&&!p.removedAt);if(!printer)throw Error('Yazıcı bulunamadı');
  printer.bambuCloudTelemetry=report;
  const jobs=active(state).filter(j=>j.printerId===printerId&&j.bambuAutomation?.enabled);
  if(jobs.length!==1)return null;
  const job=jobs[0],plan=job.bambuAutomation,armed=Date.parse(plan.armedAt);
  if(report.state==='RUNNING'&&nameKey(report.task)===nameKey(plan.task))job.status='Üretimde';
  if(!Array.isArray(tasks)||!Number.isFinite(armed))return null;
  const matching=tasks.filter(t=>String(t.deviceId)===String(serial)&&nameKey(t.title)===nameKey(plan.task)&&Date.parse(t.startTime)>=armed&&/^[A-Za-z0-9_-]{1,100}$/.test(String(t.id??''))&&String(t.id)!=='0'&&[2,3].includes(Number(t.status)));
  const unique=Array.from(new Map(matching.map(t=>[String(t.id),t])).values()).filter(t=>!state.production.some(p=>p.bambuCloudTaskId===String(t.id)&&p.printerId===printerId));
  if(!unique.length)return null;
  if(unique.length!==1){job.bambuReview='Bulutta aynı adla birden fazla baskı bulundu; üretimi doğrula.';plan.enabled=false;return null}
  const task=unique[0],start=Date.parse(task.startTime),end=Date.parse(task.endTime);
  if(Number(task.status)===3){job.bambuReview='Bulut baskısı iptal edildi veya başarısız oldu. Gerçek fireyi üretim kaydından gir.';plan.enabled=false;return null}
  if(!Number.isFinite(end)||end<=start||end>Date.parse(report.reportedAt)+300000){job.bambuReview='Buluttaki baskı bitişi doğrulanamadı.';plan.enabled=false;return null}
  try{
   const result=domain.completeProduction(state,job,{qty:plan.qty,failedQty:0,hours:round((end-start)/3600000),failedCost:0,materials:plan.materials},'bambu-cloud-'+job.id,new Date(end).toISOString(),p=>estimatedCost(state,p));
   const dayParts=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Istanbul',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(end));const dayPart=key=>dayParts.find(x=>x.type===key).value;
   result.date=dayPart('year')+'-'+dayPart('month')+'-'+dayPart('day');result.source='Bambu Cloud';result.materialSource='Planlanan reçete';result.durationSource='Bulut baskı kaydı';result.bambuCloudTaskId=String(task.id);result.bambuTask=String(task.title).slice(0,240);plan.enabled=false;return result;
  }catch(error){job.bambuReview=String(error.message||error);plan.enabled=false;return null}
 }
 function dateKey(value){const text=String(value||'');const match=text.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})/);return match?match[3]+'-'+match[2].padStart(2,'0')+'-'+match[1].padStart(2,'0'):text.slice(0,10)}
 function forecast(state,today,days=14){
  const groups=new Map(),spools=new Map();const start=Date.parse(today+'T00:00:00Z')-29*86400000;
  for(const f of state.fil||[]){const key=[f.brand||'',f.material||f.type||'',f.color||''].map(nameKey).join('|');const row=groups.get(key)||{name:[f.brand,f.material||f.type,f.color].filter(Boolean).join(' · '),remaining:0,used:0,planned:0};row.remaining+=num(f.left);groups.set(key,row);spools.set(f.id,row)}
  for(const p of state.production||[]){const d=Date.parse(dateKey(p.date));if(!Number.isFinite(d)||d<start||d>=Date.parse(today+'T00:00:00Z')+86400000)continue;for(const m of p.materials||[]){const row=spools.get(m.spoolId);if(row)row.used+=num(m.grams)}}
  const horizon=Date.parse(today+'T00:00:00Z')+days*86400000;
  for(const job of active(state)){const d=Date.parse(dateKey(job.date));if(!Number.isFinite(d)||d>=horizon)continue;let materials;try{materials=plannedMaterials(state,job)}catch(_){continue}for(const m of materials){const row=spools.get(m.spoolId);if(row)row.planned+=m.grams}}
  return [...groups.values()].map(r=>({...r,daily:round(r.used/30),daysLeft:r.used>0?round(r.remaining/(r.used/30)):null,buyGrams:Math.ceil(Math.max(0,Math.max(r.used/30*days,r.planned)-r.remaining)/1000)*1000})).sort((a,b)=>b.buyGrams-a.buyGrams||(a.daysLeft??Infinity)-(b.daysLeft??Infinity));
 }
 function plannedHours(state,j){if(num(j.plannedDuration)>0)return num(j.plannedDuration);const p=state.products.find(p=>p.id===j.productId);return p?round((num(p.h)+num(p.m)/60)*num(j.qty)/Math.max(1,num(p.qty))):0}
 function schedule(state){
  const rows=active(state).map(job=>{
   const hours=plannedHours(state,job),day=dateKey(job.date),time=String(job.startTime||'');
   const start=/^\d{2}:\d{2}$/.test(time)?Date.parse(day+'T'+time+':00Z'):NaN;
   return {job,hours,day,start:Number.isFinite(start)?start:null,end:Number.isFinite(start)&&hours>0?start+hours*3600000:null,overlap:false};
  });
  for(const row of rows){if(!row.job.printerId||row.end==null)continue;row.overlap=rows.some(other=>other!==row&&other.job.printerId===row.job.printerId&&other.end!=null&&row.start<other.end&&other.start<row.end);}
  return rows;
 }
 function printerAvailability(state,now){
  const rows=schedule(state);
  return (state.set.printers||[]).filter(p=>!p.removedAt).map(p=>{
   const jobs=rows.filter(r=>r.job.printerId===p.id),ends=jobs.filter(r=>r.end!=null&&r.end>now).map(r=>r.end);
   return {id:p.id,name:p.name,until:ends.length?Math.max(...ends):null,unscheduled:jobs.filter(r=>r.end==null).length,overlap:jobs.some(r=>r.overlap)};
  });
 }
 function profitability(state){
  return (state.products||[]).filter(p=>p.type==='uretim').map(p=>{
   const hours=plannedHours(state,{productId:p.id,qty:1}),cost=estimatedCost(state,p),net=num(p.price)/(1+num(p.vat)/100);
   const records=(state.production||[]).filter(x=>x.productId===p.id),stats=records.filter(x=>x.recordedProductionCost!=null);
   const failedCost=records.reduce((a,x)=>a+(num(x.qty)===0&&num(x.failedQty)>0&&x.recordedProductionCost!=null?num(x.recordedProductionCost):num(x.failedCost)),0);
   const actual=stats.reduce((a,x)=>a+num(x.recordedProductionCost),0),units=stats.reduce((a,x)=>a+num(x.qty),0);
   return {id:p.id,name:p.name,cost,net,profit:net-cost,perHour:hours>0?(net-cost)/hours:null,actualUnitCost:units?actual/units:null,failedQty:records.reduce((a,x)=>a+num(x.failedQty),0),failedCost,targetMargin:p.targetMargin==null?30:num(p.targetMargin),targetPrice:num(p.targetMargin??30)<100?cost/(1-num(p.targetMargin??30)/100)*(1+num(p.vat)/100):null};
  }).sort((a,b)=>(b.perHour??-Infinity)-(a.perHour??-Infinity));
 }
 function salesRanking(state){
  const rows=new Map();
  const docs=[...(state.invoices||[]).filter(i=>!i.cancelled),...(state.orders||[]).filter(o=>!o.deletedAt&&!o.invoiceNo&&o.status==='Onaylandı')];
  for(const document of docs)for(const line of document.lines||[]){
   const id=String(line.productId||line.id||line.name),p=state.products.find(p=>p.id===id);
   const row=rows.get(id)||{id,name:line.name||p?.name||'Ürün',qty:0,total:0,profit:0,known:0};
   const qty=num(line.qty),total=qty*num(line.price);row.qty+=qty;row.total+=total;
   if(line.unitCost!=null&&line.vat!=null){row.profit+=total/(1+num(line.vat)/100)-qty*num(line.unitCost);row.known+=qty}rows.set(id,row);
  }
  return [...rows.values()].sort((a,b)=>b.qty-a.qty||b.total-a.total);
 }
 function stockCode(kind,id){if(!['products','fil'].includes(kind)||!id)throw Error('Stok kodu geçersiz');return 'LAYER:'+kind+':'+encodeURIComponent(id)}
 function parseCode(value){const m=String(value||'').trim().match(/^LAYER:(products|fil):(.+)$/);if(!m)throw Error('Layer stok kodu okunamadı');return {kind:m[1],id:decodeURIComponent(m[2])}}
 function adjustStock(state,kind,id,delta){const item=state[kind]?.find(x=>x.id===id),field=kind==='products'?'stock':'left',change=Number(delta);if(!item||!['products','fil'].includes(kind)||!Number.isFinite(change)||!change||kind==='products'&&!Number.isInteger(change))throw Error('Stok miktarı geçersiz');const next=round(num(item[field])+change);if(next<0||kind==='fil'&&num(item.weight)>0&&next>num(item.weight))throw Error('Stok sınırı aşılıyor');item[field]=next;if(kind==='fil'&&change<0)item.opened=true;return next}
 const api={active,plannedMaterials,arm,normalizeReport,productParts,estimatedCost,processReport,cloudDevices,cloudReport,cloudTaskHistory,cloudMaterialKey,cloudDetails,cloudMaterials,cloudRuleTask,cloudReviewTask,cloudAutomatic,applyCloudTasks,forecast,plannedHours,schedule,printerAvailability,profitability,salesRanking,stockCode,parseCode,adjustStock};
 if(typeof module!=='undefined')module.exports=api;else root.LayerWorkshop=api;
})(typeof window!=='undefined'?window:globalThis);

