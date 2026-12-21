(function(root){
 'use strict';
 const number=value=>Number.isFinite(Number(value))?Number(value):0;
 function day(value){
  const text=String(value||'');let m=text.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|T|\s)/);
  if(!m){const tr=text.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})(?:$|\s|,)/);if(tr)m=[tr[0],tr[3],tr[2],tr[1]];}
  if(!m)return null;const date=new Date(Date.UTC(+m[1],+m[2]-1,+m[3]));
  return date.getUTCFullYear()===+m[1]&&date.getUTCMonth()===+m[2]-1&&date.getUTCDate()===+m[3]?date.toISOString().slice(0,10):null;
 }
 function today(now=new Date()){const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Istanbul',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);const get=k=>parts.find(x=>x.type===k).value;return get('year')+'-'+get('month')+'-'+get('day');}
 function inPeriod(value,period,now){if(period==='all')return true;const key=day(value);if(!key)return false;const end=today(now),date=new Date(end+'T00:00:00Z');let start=end;
  if(period==='week'){date.setUTCDate(date.getUTCDate()-((date.getUTCDay()+6)%7));start=date.toISOString().slice(0,10);}
  else if(period==='month')start=end.slice(0,7)+'-01';else if(period==='year')start=end.slice(0,4)+'-01-01';
  return key>=start&&key<=end;
 }
 function report(state,period='all',now=new Date()){
  const orders=(state.orders||[]).filter(o=>!o.deletedAt&&o.status!=='İptal edildi'&&!o.invoiceNo);
  const values=x=>({total:number(x.total),cost:number(x.cost),tax:x.tax==null?null:number(x.tax),profit:x.profit==null?number(x.total)-number(x.cost)-number(x.tax):number(x.profit)});
  const documents=[...(state.invoices||[]).filter(i=>!i.cancelled).map(i=>({kind:'İrsaliye',id:i.no,customer:i.cust,date:i.date,...values(i)})),...orders.map(o=>({kind:'Sipariş',id:o.id,customer:o.customerName,date:o.date,...values(o)}))];
  const rows=documents.filter(x=>inPeriod(x.date,period,now)).sort((a,b)=>(day(b.date)||'').localeCompare(day(a.date)||''));
  const expenses=(state.expenses||[]).filter(x=>inPeriod(x.date,period,now));
  const total=rows.reduce((s,x)=>s+x.total,0),cost=rows.reduce((s,x)=>s+x.cost,0),expense=expenses.reduce((s,x)=>s+number(x.amount),0);
  return {rows,expenses,total,cost,expense,result:rows.reduce((sum,row)=>sum+row.profit,0)-expense,unknownDates:documents.filter(x=>!day(x.date)).length};
 }
 function productAnalysis(state,unitCost,unitNet,period='all',now=new Date()){
  const rows=new Map((state.products||[]).map(p=>{const stock=Math.max(0,number(p.stock)),cost=number(unitCost(p)),price=number(unitNet(p,p.price));return [String(p.id),{id:String(p.id),name:p.name,stock,unitCost:cost,stockCost:stock*cost,potential:stock*price,profit:stock*(price-cost),sold:0,revenue:0}];}));
  for(const invoice of state.invoices||[]){if(invoice.cancelled||!inPeriod(invoice.date,period,now))continue;for(const line of invoice.lines||[]){const id=String(line.productId||line.id||line.name);if(!rows.has(id))rows.set(id,{id,name:line.name||'Eski ürün',stock:0,unitCost:null,stockCost:0,potential:0,profit:0,sold:0,revenue:0});const row=rows.get(id);row.sold+=number(line.qty);row.revenue+=number(line.qty)*number(line.price);}}
  return [...rows.values()].sort((a,b)=>b.profit-a.profit||String(a.name).localeCompare(String(b.name),'tr'));
 }
 const api={day,today,inPeriod,report,productAnalysis};if(typeof module!=='undefined')module.exports=api;else root.LayerManagementModel=api;
})(typeof window!=='undefined'?window:globalThis);
