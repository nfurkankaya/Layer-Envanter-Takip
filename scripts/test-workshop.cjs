const {test}=require('node:test'),assert=require('node:assert/strict');
const W=require('../workshop-model'),Sync=require('../sync-model');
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
