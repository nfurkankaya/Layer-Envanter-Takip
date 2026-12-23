const {test}=require('node:test'),assert=require('node:assert/strict');
const W=require('../workshop-model'),D=require('../erp-domain'),Sync=require('../sync-model');
function fixture(){return Sync.normalize({products:[{id:'p',name:'Figür',type:'uretim',stock:2,qty:2,h:4,kwh:3,watt:100,price:100,vat:0,fils:[{filId:'f',kg:600,gram:40}],extras:[]}],fil:[{id:'f',brand:'Bambu',material:'PLA',color:'Kırmızı',weight:1000,left:1000}],filPurchases:[{id:'purchase',spoolId:'f',cost:600,grams:1000}],productionJobs:[{id:'job',productId:'p',printerId:'printer',name:'Figür',qty:4,status:'Planlandı'}],production:[],set:{kwh:3,printers:[{id:'printer',name:'Bambu Lab P2S',hours:0}]}})}
test('forecasts use linked recorded consumptions and only recommend a positive shortage',()=>{
 const s=fixture();s.fil[0].left=50;s.production=[{id:'a',date:'20.12.2026',materials:[{spoolId:'f',grams:600}]},{id:'b',date:'2026-10-01',materials:[{spoolId:'f',grams:5000}]}];
 const r=W.forecast(s,'2026-12-21')[0];assert.equal(r.daily,20);assert.equal(r.daysLeft,2.5);assert.equal(r.buyGrams,1000);
 assert.equal(W.plannedHours(s,s.productionJobs[0]),8);assert.equal(W.profitability(s)[0].perHour,43.7);
});
test('QR codes and stock adjustment reject wrong kinds and negative stock',()=>{
 const s=fixture(),code=W.stockCode('products','p');assert.deepEqual(W.parseCode(code),{kind:'products',id:'p'});assert.throws(()=>W.parseCode('https://example.com'));assert.throws(()=>W.adjustStock(s,'products','p',-3));assert.equal(W.adjustStock(s,'products','p',2),4);assert.throws(()=>W.adjustStock(s,'fil','f',2));assert.equal(W.adjustStock(s,'fil','f',-50),950);
});
test('planned demand increases purchase recommendations without inventing historical consumption',()=>{
 const s=fixture();s.fil[0].left=50;s.productionJobs[0].date='2026-12-22';
 const row=W.forecast(s,'2026-12-21')[0];assert.equal(row.planned,80);assert.equal(row.daysLeft,null);assert.equal(row.buyGrams,1000);
});
test('production schedule detects cross-midnight overlaps and shows printer availability',()=>{
 const s=fixture(),job=s.productionJobs[0];Object.assign(job,{date:'2026-12-21',startTime:'22:00',plannedDuration:5});
 s.productionJobs.push({...job,id:'second',date:'2026-12-22',startTime:'02:00',plannedDuration:3});
 const rows=W.schedule(s);assert(rows.every(row=>row.overlap));assert.equal(W.printerAvailability(s,Date.parse('2026-12-21T20:00:00Z'))[0].until,Date.parse('2026-12-22T05:00:00Z'));
});
test('sales ranking deduplicates invoiced orders and preserves unknown historical costs',()=>{
 const s=fixture();s.invoices=[{no:'i',lines:[{id:'p',qty:2,price:100,unitCost:12,vat:20}]}];s.orders=[{id:'ord',invoiceNo:'i',status:'Onaylandı',lines:[{productId:'p',qty:2,price:100}]},{id:'ord2',status:'Onaylandı',lines:[{productId:'p',qty:1,price:100}]}];
 const row=W.salesRanking(s)[0];assert.equal(row.qty,3);assert.equal(row.known,2);assert.equal(row.total,300);
});
test('cost preserves legacy comma decimal values',()=>{
 const s=fixture(),p=s.products[0];p.fils[0].kg='600,50';assert.equal(W.productParts(s,p).fil,12.01);
});
test('known failed-only print costs increase actual unit cost and default proposed price uses 30% margin',()=>{
 const s=fixture();s.production=[{id:'ok',productId:'p',qty:2,failedQty:0,recordedProductionCost:20},{id:'fail',productId:'p',qty:0,failedQty:2,recordedProductionCost:10,failedCost:3}];
 const result=W.profitability(s)[0];assert.equal(result.actualUnitCost,15);assert.equal(result.failedCost,10);assert.equal(result.failedQty,2);assert.equal(result.targetMargin,30);assert.equal(Math.round(result.targetPrice*100),1800);
});

const start='2026-12-21T10:00:00Z',finish='2026-12-21T12:00:00Z';
function report(state,at,extra={}){return {state,task:'Figür.3mf',taskId:'123',percent:state==='FINISH'?100:10,reportedAt:at,...extra}}
function armed(){const state=fixture();W.arm(state,state.productionJobs[0],'Figür.3mf',start);return state}
test('cloud device list excludes access codes and rejects mismatched progress',()=>{
 const [device]=W.cloudDevices({devices:[{dev_id:'serial123',name:'P2S',online:true,print_status:'RUNNING',print_job:'123',dev_access_code:'private'}]});
 assert.equal(device.dev_access_code,undefined);
 assert.equal(W.cloudReport(device,{task_id:'other',progress:60},finish).percent,null);
 assert.equal(W.cloudReport({...device,online:false},null,finish).state,'OFFLINE');
});
test('cloud history completes a matching armed task once and ignores unrelated tasks',()=>{
 const s=armed(),r={source:'cloud',state:'FINISH',reportedAt:finish};
 const t={deviceId:'serial123',id:'987',title:'Figür.3mf',status:2,startTime:start,endTime:finish};
 assert.equal(W.applyCloudTasks(s,'printer','serial123',r,[{...t,deviceId:'other'}],D),null);
 const record=W.applyCloudTasks(s,'printer','serial123',r,[t],D);
 assert.equal(record.source,'Bambu Cloud');assert.equal(s.products[0].stock,6);assert.equal(s.fil[0].left,920);
 assert.equal(W.applyCloudTasks(s,'printer','serial123',r,[t],D),null);assert.equal(s.production.length,1);
});
test('automatic cloud printing requires confirmed mappings and records sliced gram weights once',()=>{
 const s=fixture(),p=s.set.printers[0];
 p.bambuRules=[{title:'Figür.3mf',productId:'p',qty:4,createdAt:start}];
 p.bambuSpoolMap={'0:1':'f'};p.bambuSpoolMappedAt={'0:1':start};
 const task={id:'123',deviceId:'serial123',title:'Figür.3mf',status:2,startTime:start,endTime:finish,weight:65,amsDetailMapping:[{amsId:0,slotId:1,weight:65,filamentType:'PLA'}]};
 const [h]=W.cloudTaskHistory([task],'serial123');
 assert.deepEqual(W.cloudAutomatic(s,p,[h],D),[]);assert.equal(s.products[0].stock,6);assert.equal(s.fil[0].left,935);assert.equal(s.production[0].materialSource,'Bambu dilimleme gramajı');
 W.cloudAutomatic(s,p,[h],D);assert.equal(s.production.length,1);assert.equal(s.fil[0].left,935);
 const later={...h,id:'124',startTime:'2026-12-21T11:00:00Z'};p.bambuSpoolMappedAt['0:1']='2026-12-21T11:30:00Z';
 assert.match(W.cloudAutomatic(s,p,[later],D)[0].reason,/başlamadan önce/);assert.equal(s.production.length,1);
 const failed={...h,id:'125',status:3};assert.match(W.cloudAutomatic(s,p,[failed],D)[0].reason,/başarısız/);assert.equal(s.fil[0].left,935);
});
test('missing telemetry never invents AMS data or temperatures and errors are sanitized',()=>{
 const r=W.cloudDetails({taskId:'1'},{subtask_id:'1',mc_percent:35,nozzle_temper:205,ams:{ams:[{id:'0',humidity:'2',tray:[{id:'1',tray_color:'AB1234FF',tray_type:'PLA',remain:-1,tag_uid:'private'}]}]},hms:[{attr:1,code:2}]},finish);
 assert.equal(r.percent,35);assert.equal(r.nozzle,205);assert.equal(r.bed,undefined);assert.equal(r.ams[0].trays[0].color,'#AB1234');assert.equal(r.ams[0].trays[0].remaining,null);assert.equal(r.ams[0].trays[0].tag_uid,undefined);assert.deepEqual(r.errors,[{attr:1,code:2}]);
});
test('a multi-color task sharing one reported slot requires distinct color mappings',()=>{
 const s=fixture(),p=s.set.printers[0];s.fil.push({...s.fil[0],id:'f2',color:'Sarı'});
 const task={startTime:start,weight:10,materials:[{amsId:0,slotId:0,type:'PLA',color:'#F98C36',grams:6},{amsId:0,slotId:0,type:'PLA',color:'#FFF144',grams:4}]};
 p.bambuSpoolMap={'0:0':'f'};p.bambuSpoolMappedAt={'0:0':start};assert.throws(()=>W.cloudMaterials(s,p,task),/farklı renkleri/);
 for(const [i,m] of task.materials.entries()){const key=W.cloudMaterialKey(m);p.bambuSpoolMap[key]=i?'f2':'f';p.bambuSpoolMappedAt[key]=start;}
 assert.deepEqual(W.cloudMaterials(s,p,task),[{spoolId:'f',grams:6},{spoolId:'f2',grams:4}]);
 p.bambuSpoolMap[W.cloudMaterialKey(task.materials[1])]='f';assert.throws(()=>W.cloudMaterials(s,p,task),/aynı makaraya/);
});
test('reviewed cloud print can be imported by explicit confirmation data and cannot be imported twice',()=>{
 const s=fixture(),p=s.set.printers[0],task={id:'review123',title:'Figür',status:2,startTime:start,endTime:finish};
 W.cloudReviewTask(s,p,task,'p',3,[{spoolId:'f',grams:70}],D);
 assert.equal(s.products[0].stock,5);assert.equal(s.fil[0].left,930);assert.equal(s.production[0].bambuCloudTaskId,'review123');
 assert.throws(()=>W.cloudReviewTask(s,p,task,'p',3,[{spoolId:'f',grams:70}],D),/daha önce/);assert.equal(s.fil[0].left,930);
});
test('smart AMS recognizes unique basic color categories and legacy PLA strings, but keeps ambiguous spools pending',()=>{
 const s=fixture();s.fil=[{id:'red',brand:'Creality Ender',material:'Bambu Lab · PLA+',color:'Kırmızı',opened:true,left:1000},{id:'yellow',brand:'Filamix',material:'PLA+',color:'Sarı',opened:true,left:1000},{id:'glow',brand:'Creality',material:'PLA',color:'Luminous Sarı',opened:false,left:1000},{id:'black1',brand:'Creality',material:'PLA',color:'Siyah',opened:true,left:1000},{id:'black2',brand:'eSUN',material:'PLA',color:'Siyah',opened:true,left:1000}];
 assert.equal(W.smartSpool(s,{type:'PLA',color:'#F72323'}).spoolId,'red');
 assert.equal(W.smartSpool(s,{type:'PLA',color:'#FFF144'}).spoolId,'yellow');
 assert.equal(W.smartSpool(s,{type:'PLA',color:'#161616'}).spoolId,null);
 assert.equal(W.smartSpool(s,{type:'PLA',color:'#161616',brand:'ESUN'}).spoolId,'black2');
 assert.equal(W.smartSpool(s,{type:'PLA',color:'#F98C36'}).spoolId,null);
});
test('smart product recognition matches exact normalized name or linked model, respects batch count and rejects unclear matches',()=>{
 const s=fixture();s.products[0].name='Çift Taraflı İsimlik';s.products[0].qty=2;s.products[0].fils=[];
 assert.equal(W.smartProduct(s,{title:'Cift_Tarafli_Isimlik_x3.3mf'}).qty,3);
 assert.equal(W.smartProduct(s,{title:'Çift Taraflı İsimlik'}).qty,2);
 s.modelFiles=[{name:'custom_name.3mf',productId:'p'}];assert.equal(W.smartProduct(s,{title:'custom_name'}).productId,'p');
 assert.equal(W.smartProduct(s,{title:'Çift Taraflı İsimlik parça taban'}).productId,null);
 s.products.push({...s.products[0],id:'duplicate'});assert.equal(W.smartProduct(s,{title:'Çift Taraflı İsimlik'}).productId,null);
});
test('smart matching automatically records future exact prints once, while past and ambiguous jobs stay pending',()=>{
 const s=fixture(),p=s.set.printers[0];s.products[0].name='Figür';s.products[0].qty=2;s.products[0].fils=[];s.fil[0].color='Kırmızı';s.fil[0].opened=true;
 const h={id:'smart-1',title:'Figur_x3',status:2,startTime:start,endTime:finish,weight:60,materials:[{amsId:0,slotId:0,type:'PLA',color:'#F72323',grams:60}]};
 assert.equal(W.cloudAutomatic(s,p,[h],D,'2026-12-21T11:00:00Z').length,1);assert.equal(s.production.length,0);
 assert.deepEqual(W.cloudAutomatic(s,p,[h],D,'2026-12-21T09:00:00Z'),[]);assert.equal(s.products[0].stock,5);assert.equal(s.fil[0].left,940);assert.equal(s.production[0].bambuQtySource,'Görev adındaki adet');
 W.cloudAutomatic(s,p,[h],D,'2026-12-21T09:00:00Z');assert.equal(s.production.length,1);
});
test('unrecognized successful cloud print consumes mapped filament once before product review',()=>{
 const s=fixture(),p=s.set.printers[0];s.fil[0].color='Kırmızı';p.bambuCloudTelemetry={};
 const h={id:'usage-1',title:'Bilinmeyen baskı',status:2,startTime:start,endTime:finish,weight:50,materials:[{amsId:0,slotId:0,type:'PLA',color:'#F72323',grams:50}]};
 assert.deepEqual(W.cloudConsumeOnly(s,p,[h],'2026-12-21T09:00:00Z'),[]);assert.equal(s.fil[0].left,950);assert.equal(s.products[0].stock,2);assert.equal(s.production.length,0);
 W.cloudConsumeOnly(s,p,[h],'2026-12-21T09:00:00Z');assert.equal(s.fil[0].left,950);
 assert.throws(()=>W.cloudReviewTask(s,p,h,'p',2,[{spoolId:'f',grams:51}],D),/önceden düşüldü/);
 W.cloudReviewTask(s,p,h,'p',2,[{spoolId:'f',grams:50}],D);assert.equal(s.fil[0].left,950);assert.equal(s.products[0].stock,4);assert.equal(s.production[0].materialGrams,50);
});
test('filament-only polling refuses historical, failed or ambiguous consumption',()=>{
 const s=fixture(),p=s.set.printers[0];p.bambuCloudTelemetry={};s.fil[0].color='Kırmızı';
 const h={id:'usage-2',title:'Bilinmeyen',status:2,startTime:start,endTime:finish,weight:50,materials:[{amsId:0,slotId:0,type:'PLA',color:'#F72323',grams:50}]};
 W.cloudConsumeOnly(s,p,[h,{...h,id:'failed',status:3}],'2026-12-21T11:00:00Z');assert.equal(s.fil[0].left,1000);
 s.fil.push({...s.fil[0],id:'duplicate'});assert.equal(W.cloudConsumeOnly(s,p,[h],'2026-12-21T09:00:00Z').length,1);assert.equal(s.fil[0].left,1000);
});
test('Bambu success requires observed matching running task and deducts planned material once',()=>{
 const s=armed();assert.deepEqual(s.productionJobs[0].bambuAutomation.materials,[{spoolId:'f',grams:80}]);
 assert.equal(W.processReport(s,'printer',report('FINISH',finish),'session',D),null);assert.equal(s.products[0].stock,2);
 W.processReport(s,'printer',report('RUNNING',start),'session',D);
 const result=W.processReport(s,'printer',report('FINISH',finish),'session',D);
 assert.equal(result.source,'Bambu Lab');assert.equal(result.materialSource,'Planlanan reçete');assert.equal(s.products[0].stock,6);assert.equal(s.fil[0].left,920);assert.equal(s.set.printers[0].hours,2);
 assert.equal(W.processReport(s,'printer',report('FINISH',finish),'session',D),null);assert.equal(s.production.length,1);assert.equal(s.fil[0].left,920);
});
test('failed or disconnected Bambu task is reviewed without stock deduction',()=>{
 for(const variant of ['failed','new session','wrong task','incomplete progress']){
  const s=armed();W.processReport(s,'printer',report('RUNNING',start),'session',D);
  const r=variant==='failed'?report('FAILED',finish):variant==='wrong task'?report('RUNNING',finish,{task:'OTHER'}):report('FINISH',finish,{percent:variant==='incomplete progress'?95:100});
  W.processReport(s,'printer',r,variant==='new session'?'other':'session',D);
  assert.equal(s.production.length,0);assert.equal(s.products[0].stock,2);assert.equal(s.fil[0].left,1000);assert(s.productionJobs[0].bambuReview);
 }
});
test('insufficient stock is rejected at arm and after safe concurrent changes',()=>{
 const s=fixture();s.fil[0].left=20;assert.throws(()=>W.arm(s,s.productionJobs[0],'Figür.3mf',start));
 const next=armed();W.processReport(next,'printer',report('RUNNING',start),'session',D);next.fil[0].left=20;
 W.processReport(next,'printer',report('FINISH',finish),'session',D);assert.equal(next.products[0].stock,2);assert(next.productionJobs[0].bambuReview);
});
test('partial MQTT reports retain task identity but reset it when a new run starts',()=>{
 let p=W.normalizeReport(null,{print:{gcode_state:'RUNNING',subtask_name:'Figür',subtask_id:'0',mc_percent:10,mc_remaining_time:30}},start);
 p=W.normalizeReport(p,{print:{mc_percent:50}},finish);assert.equal(p.task,'Figür');assert.equal(p.remainingMinutes,30);assert.equal(p.percent,50);
 p=W.normalizeReport(p,{print:{gcode_state:'FINISH',mc_percent:100}},finish);p=W.normalizeReport(p,{print:{gcode_state:'PREPARE'}},finish);assert.equal(p.task,'');assert.equal(p.percent,null);
});
test('bridge retry after a lost acknowledgement does not replay stock deduction',async()=>{
 const {commitReport}=require('./bambu-bridge.cjs');const s=armed();
 W.processReport(s,'printer',report('RUNNING',start),'session',D);
 let remote=s,applies=0;
 const db={rpc:async(name,args)=>{
  if(name==='layer_get_state')return {data:{payload:Sync.clone(remote)}};
  applies++;
  const next=Sync.clone(remote);
  for(const change of args.p_changes){
   const list=change.kind==='printers'?next.set.printers:next[change.kind];
   if(change.action==='create'){list.push(change.data);continue}
   const row=list.find(r=>(r.id||r.no)===change.id);
   for(const f of change.fields){if(f.mode==='delta')row[f.key]=Number(row[f.key]||0)+f.delta;else if(f.remove)delete row[f.key];else row[f.key]=f.value;}
  }
  remote=next;
  if(applies===1)return {error:{message:'lost response'}};
  return {data:{payload:next}};
 }};
 await commitReport(db,'printer',report('FINISH',finish),'session');
 assert.equal(remote.production.length,1);assert.equal(remote.products[0].stock,6);assert.equal(remote.fil[0].left,920);assert.equal(applies,1);
});

