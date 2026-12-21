const test=require('node:test'),assert=require('node:assert/strict');
const {day,today,inPeriod,report}=require('../management-model');
test('product report separates current stock potential from historical sales and retains deleted invoice revenue',()=>{
 const {productAnalysis}=require('../management-model');const state={products:[{id:'p',name:'Anahtarlık',stock:3,price:50}],invoices:[{deletedAt:'2026-12-18',date:'2026-12-18',lines:[{id:'p',qty:2,price:40}]},{cancelled:true,date:'2026-12-18',lines:[{id:'p',qty:1,price:40}]},{date:'2025-01-01',lines:[{id:'p',qty:5,price:40}]}]};const row=productAnalysis(state,()=>10,(_p,x)=>x,'month',new Date('2026-12-18T12:00:00Z'))[0];assert.deepEqual([row.stockCost,row.potential,row.profit,row.sold,row.revenue],[30,150,120,2,80]);
});
test('calendar dates accept legacy Turkish records and reject impossible dates',()=>{
 assert.equal(day('18.12.2026 10:12:00'),'2026-12-18');assert.equal(day('2026-12-18T10:12:00Z'),'2026-12-18');assert.equal(day('31.02.2026'),null);assert.equal(day('not a date'),null);
});
test('periods use Istanbul day and Monday week boundaries',()=>{
 const now=new Date('2026-12-20T21:30:00Z');assert.equal(today(now),'2026-12-21');assert(inPeriod('21.12.2026','day',now));assert(!inPeriod('20.12.2026','week',now));assert(inPeriod('01.12.2026','month',now));assert(!inPeriod('2026-12-22','month',now));
});
test('report excludes cancelled/deleted records and avoids invoiced order duplication without mutating state',()=>{
 const s={orders:[{id:'a',total:100,cost:40,date:'2026-12-18'},{id:'b',total:100,cost:40,invoiceNo:'IRS-1'},{id:'c',total:999,deletedAt:'x'},{id:'d',total:999,status:'İptal edildi'}],invoices:[{no:'IRS-1',total:100,cost:40,date:'18.12.2026 10:00:00'},{total:999,cancelled:true}],expenses:[{amount:15,date:'2026-12-18'}]};
 const before=JSON.stringify(s),r=report(s);assert.equal(r.total,200);assert.equal(r.cost,80);assert.equal(r.result,105);assert.equal(r.rows.length,2);assert.equal(JSON.stringify(s),before);
});
test('period report keeps undated records in all-time only and includes negative results',()=>{
 const s={orders:[{total:100,cost:200,date:'unknown'}],expenses:[{amount:50,date:'2026-12-18'}]};
 assert.equal(report(s).result,-150);assert.equal(report(s).unknownDates,1);const r=report(s,'month',new Date('2026-12-18T12:00:00Z'));assert.equal(r.total,0);assert.equal(r.result,-50);
});
