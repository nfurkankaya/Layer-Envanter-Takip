(function(){
 'use strict';
 const model=window.LayerManagementModel;
 const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const periods=[['all','Tümü'],['day','Bugün'],['week','Bu hafta'],['month','Bu ay'],['year','Bu yıl']];
 let financePeriod='all',orderPeriod='all',orderQuery='';
 const amount=value=>Number.isFinite(Number(value))?Number(value):0;
 const integer=value=>amount(value).toLocaleString('tr-TR',{maximumFractionDigits:1});
 function table(headers,rows,kind=''){
  return '<div class="management-table-wrap '+kind+'"><table class="management-table responsive-report"><thead><tr>'+headers.map(h=>'<th>'+escape(h)+'</th>').join('')+'</tr></thead><tbody>'+(rows.length?rows.map(row=>'<tr>'+row.map((cell,index)=>'<td data-label="'+escape(headers[index])+'">'+cell+'</td>').join('')+'</tr>').join(''):'<tr><td class="empty" colspan="'+headers.length+'">Kayıt bulunmuyor.</td></tr>')+'</tbody></table></div>';
 }
 function productTable(state,helpers){const rows=model.productAnalysis(state,helpers.cost,helpers.net,financePeriod);const money=v=>v===null?'—':helpers.fmt(v);return '<section class="box"><div class="feature-head"><div><h2>Ürün kârlılığı ve maliyetleri</h2><p class="about-note">Stok maliyeti ve potansiyeli güncel, gerçekleşen ciro seçili dönem irsaliyelerinden hesaplanır.</p></div></div><div class="management-toolbar"><label><input type="search" id="finance-product-search" placeholder="Ürün adına göre ara" aria-label="Finans tablosunda ürün ara"></label><span id="finance-product-count">'+rows.length+' ürün</span></div>'+table(['Ürün','Stok','Birim maliyet','Toplam maliyet','Potansiyel ciro (KDV hariç)','Potansiyel kâr','Satılan adet','Gerçekleşen ciro'],rows.map(p=>['<b>'+escape(p.name)+'</b>',integer(p.stock),money(p.unitCost),money(p.stockCost),money(p.potential),'<b class="'+(p.profit<0?'neg':'pos')+'">'+money(p.profit)+'</b>',integer(p.sold),money(p.revenue)]),'product-finance-table')+'</section>';}
 function telemetry(p){
  const states={IDLE:'Boşta',RUNNING:'Baskıda',PAUSE:'Duraklatıldı',PREPARE:'Hazırlanıyor',INIT:'Hazırlanıyor',INITING:'Hazırlanıyor',SLICING:'Dilimleniyor',FAILED:'Başarısız',FINISH:'Tamamlandı',OFFLINE:'Çevrimdışı'};
   const recent=(time,limit)=>{const age=Date.now()-Date.parse(time);return age>=-60000&&age<=limit};
   const local=window.workshopPrinterData?.(p.id)||p.bambuTelemetry;
   const lan=recent(local?.reportedAt,120000);
   const t=(lan?local:p.bambuCloudTelemetry)||{};
   const fresh=lan||recent(t.reportedAt,720000);
   const state=fresh?(t.online===false?'OFFLINE':t.state):null;
   const active=['RUNNING','PAUSE','PREPARE'].includes(state);
   const detail=!!state&&state!=='OFFLINE'&&(lan||recent(t.detailAt,720000));
   return {data:t,label:states[state]||'Veri bekleniyor',state,active,detail};
 }
 function printerRack(printers){
  const cards=printers.filter(p=>!p.removedAt).map(p=>{
   const {data:t,label,state,active,detail}=telemetry(p);
   const pct=state==='FINISH'?100:active&&t.percent!=null&&Number.isFinite(+t.percent)?Math.min(100,Math.max(0,+t.percent)):null;
   const mins=active&&t.remainingMinutes!=null?Math.max(0,Math.round(amount(t.remainingMinutes))):null;
   const time=mins==null?'':(mins>=60?Math.floor(mins/60)+' sa ':'')+mins%60+' dk kaldı';
   const trays=detail?(t.ams||[]).flatMap(u=>u.trays||[]):[];
   const colors=trays.slice(0,4).map(r=>/^#?[0-9a-f]{6}([0-9a-f]{2})?$/i.test(r.color)?'#'+r.color.replace('#','').slice(0,6):'#52616d');
   const spools=colors.map((color,i)=>'<rect x="'+(28+i*15)+'" y="8" width="12" height="16" rx="3" fill="'+color+'" stroke="#93a6b4"/><path d="M'+(31+i*15)+' 10v11" stroke="white" opacity=".4"/>').join('');
   const machine='<svg class="rack-machine" viewBox="0 0 112 130" aria-hidden="true">'+
    (spools?'<rect x="22" y="4" width="69" height="24" rx="6" fill="#26333f" stroke="#748794"/>'+spools:'')+
    '<path d="M7 32L17 25H99L105 32V122H7Z" fill="#566878"/><rect x="8" y="32" width="96" height="89" rx="3" fill="#273440" stroke="#90a2ac"/><path d="M14 39H47M14 42H32" stroke="#78909e"/><rect x="74" y="35" width="24" height="9" rx="2" fill="#10212a"/><path d="M77 39H92" stroke="currentColor" stroke-width="3"/><rect x="15" y="48" width="82" height="66" fill="#111a20" stroke="#768994"/><path d="M24 50v62m64 0V50M18 60h76" stroke="#50626f" stroke-width="3"/><path d="M41 49L19 87v17l32-55M58 49l-37 62h6l37-62" fill="#ffffff0e"/><path d="M23 98H89l5 7H18Z" fill="#81929e"/><path d="M19 106H93" stroke="currentColor" stroke-width="2"/>'+
    (pct!=null&&pct>0?'<rect x="32" y="'+(99-pct*.29)+'" width="48" height="'+pct*.29+'" rx="2" fill="currentColor" opacity=".85"/>':'')+
    '<rect x="45" y="52" width="22" height="13" rx="2" fill="#91a4b0"/><circle cx="56" cy="58" r="5" fill="#273440"/><path d="M53 65h6l-3 4Z" fill="#f5be66"/><path d="M13 124h14m58 0h14" stroke="#586c78" stroke-width="4"/></svg>';
   const metrics=[time,detail&&active&&t.layer!=null?'Katman '+amount(t.layer)+(t.totalLayers?' / '+amount(t.totalLayers):''):'',detail&&t.nozzle!=null?'Nozul '+amount(t.nozzle)+' °C':'',detail&&t.bed!=null?'Tabla '+amount(t.bed)+' °C':''].filter(Boolean);
   const tone=['FAILED','OFFLINE','PAUSE'].includes(state)?'warn':active?'run':['FINISH','IDLE'].includes(state)?'ok':'wait';
   return '<article class="rack-unit" data-tone="'+tone+'">'+machine+'<div class="rack-info"><div class="rack-heading"><b>'+escape(p.name)+'</b><span>'+label+'</span></div>'+
    '<div class="rack-job">'+escape((active||state==='FINISH'||state==='FAILED')&&t.task?t.task:integer(p.hours)+' saat çalışma')+'</div>'+
    (pct==null?'':'<div class="rack-bar"><progress max="100" value="'+pct+'" aria-label="Baskı ilerlemesi"></progress><strong>%'+pct+'</strong></div>')+
    '<div class="rack-meta">'+metrics.map(m=>'<span>'+m+'</span>').join('')+'<span>'+ (t.reportedAt&&Number.isFinite(Date.parse(t.reportedAt))?'Son veri '+new Date(t.reportedAt).toLocaleString('tr-TR',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):'Henüz veri yok')+'</span></div></div></article>';
  });
  return '<section class="rack"><div class="feature-head"><h2>Yazıcılar</h2><button class="sm" data-x="goto-prn">Yazıcı yönetimi →</button></div><div class="rack-grid">'+(cards.join('')||'<p>Henüz yazıcı eklenmedi.</p>')+'</div></section>';
 }
 function summary(state){
  const printers=state.set.printers.filter(p=>!p.removedAt).map(p=>{
   const t=telemetry(p),name=p.name;
   return {name,status:t.label,remainingMinutes:t.active?t.data.remainingMinutes??null:null};
  });
  const low=state.fil.filter(f=>amount(f.left)<=amount(f.criticalAt??150)).map(f=>[f.brand,f.color,amount(f.left)+' g'].join(' '));
  const items=state.products.filter(p=>amount(p.stock)<=amount(p.criticalAt??2)).map(p=>p.name+' ('+amount(p.stock)+')');
  const orders=state.orders.filter(o=>!o.deletedAt&&!window.LayerERPDomain.orderCancelled(state,o)&&!o.invoiceNo&&!['Onaylandı','Tamamlandı'].includes(o.status));
  const r=model.report(state,'month'),sales=r.rows.filter(x=>x.kind==='İrsaliye');
  return {generatedAt:new Date().toISOString(),printers,criticalFilaments:low,criticalProducts:items,pendingOrders:orders.length,monthlyRevenue:sales.reduce((a,x)=>a+x.total,0),monthlyResult:sales.reduce((a,x)=>a+x.profit,0)-r.expense};
 }
 function askPanel(){
  return '<details class="farm-ask"><summary>Atölyeye sor</summary><p>Bu cihazdaki kayıtlardan hızlı yanıt al.</p><div class="farm-prompts">'+['Yazıcılar ne durumda?','Kritik stoklar','Bekleyen siparişler','Bu ay kârım ne?'].map(q=>'<button type="button" data-ask="'+q+'">'+q+'</button>').join('')+'</div><div class="farm-chat" role="log"></div><form id="farm-question"><input required maxlength="180" aria-label="Atölye sorusu" placeholder="Hangi yazıcı boş?"><button class="pri">Sor</button></form><details><summary>Asistan için özet paylaş</summary><p>Yazıcı durumları, kritik stok adları, sipariş sayısı ve aylık finans toplamları JSON dosyasına kaydedilir. Müşteri ve oturum bilgileri eklenmez. Dosya kendiliğinden gönderilmez.</p><button type="button" data-farm-export>Özeti indir</button></details></details>';
 }
 function answer(question){
  const q=question.toLocaleLowerCase('tr-TR').normalize('NFD').replace(/\p{M}/gu,'').replaceAll('ı','i'),s=summary(S);
  if(/yazici|baski|bosta|musait|printer|p2s|bos/.test(q))return s.printers.map(p=>p.name+' • '+p.status+(p.remainingMinutes!=null?' · '+p.remainingMinutes+' dk kaldı':'')).join('\n')||'Kayıtlı yazıcı yok.';
  if(/siparis/.test(q))return s.pendingOrders+' bekleyen sipariş var.';
  if(/kar|ciro|gelir|kazanc|finans/.test(q))return 'Bu ay gerçekleşen ciro '+fmt(s.monthlyRevenue)+', giderler sonrası tahmini sonuç '+fmt(s.monthlyResult)+'.';
  if(/stok|filament|kritik|makara|urun|bit/.test(q))return 'Kritik makaralar • '+(s.criticalFilaments.join(', ')||'Yok')+'\nAz stoklu ürünler • '+(s.criticalProducts.join(', ')||'Yok');
  return 'Yazıcı durumu, kritik stok, bekleyen sipariş sayısı veya bu ayın ciro ve kârını sorabilirsin.';
 }
 function ask(q){
  const log=document.querySelector('.farm-chat');if(!log||!q.trim())return;
  for(const text of [q,answer(q)]){const p=document.createElement('p');p.textContent=text;log.append(p);}
  while(log.children.length>12)log.firstChild.remove();
  log.scrollTop=log.scrollHeight;
 }
 document.addEventListener('submit',ev=>{if(ev.target.id==='farm-question'){ev.preventDefault();const input=ev.target.querySelector('input');ask(input.value);input.value='';}});
 document.addEventListener('click',ev=>{
  const b=ev.target.closest('[data-ask]');if(b)ask(b.dataset.ask);
  if(ev.target.closest('[data-farm-export]')){
   const a=document.createElement('a');a.download='layer-ozet.json';a.href=URL.createObjectURL(new Blob([JSON.stringify(summary(S))],{type:'application/json'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  }
 });
 function trend(sales,expenses,fmt){
  const buckets=new Map();
  function add(row,rev,profit){let key=model.day(row.date);if(!key)return;if(['all','year'].includes(financePeriod))key=key.slice(0,7);const pair=buckets.get(key)||[0,0];pair[0]+=rev;pair[1]+=profit;buckets.set(key,pair);}
  sales.forEach(r=>add(r,r.total,r.profit));expenses.forEach(r=>add(r,0,-amount(r.amount)));
  const rows=[...buckets].sort(([a],[b])=>a.localeCompare(b)).slice(-31);
  if(!rows.length)return '';
  const values=rows.flatMap(r=>r[1]),lo=Math.min(0,...values),hi=Math.max(0,...values),y=v=>112-100*(v-lo)/(hi-lo||1);
  const xs=i=>rows.length===1?300:8+i*584/(rows.length-1);
  return '<section class="box farm-trend"><h2>Ciro ve tahmini sonuç</h2><p>Son 31 işlem dönemi · '+(['all','year'].includes(financePeriod)?'Aylık':'Günlük')+'</p><svg viewBox="0 0 600 124" role="img" aria-label="Ciro ve giderler sonrası sonuç"><path stroke="var(--mut)" stroke-dasharray="4 4" d="M0 '+y(0)+'H600"/>'+['var(--acc)','var(--farm-green)'].map((c,k)=>'<polyline fill="none" stroke="'+c+'" stroke-width="2" points="'+rows.map((r,i)=>xs(i)+','+y(r[1][k])).join(' ')+'"/>'+rows.map((r,i)=>'<circle cx="'+xs(i)+'" cy="'+y(r[1][k])+'" fill="'+c+'" r="4"><title>'+r[0]+' · '+fmt(r[1][k])+'</title></circle>').join('')).join('')+'</svg><div class="rack-heading">'+rows[0][0]+'<span>'+rows.at(-1)[0]+'</span></div><details><summary><b style="color:var(--acc)">Ciro</b> / <b style="color:var(--farm-green)">Tahmini sonuç</b> · Tutarları gör</summary>'+table(['Dönem','Ciro','Tahmini sonuç'],rows.map(([d,v])=>[d,fmt(v[0]),fmt(v[1])]))+'</details></section>';
 }
 function dashboard(state,{cost,fmt}){
  const lowProducts=state.products.filter(p=>amount(p.stock)<=amount(p.criticalAt??2)).sort((a,b)=>amount(a.stock)-amount(b.stock)),lowFil=state.fil.filter(f=>amount(f.left)<=amount(f.criticalAt??150)).sort((a,b)=>amount(a.left)-amount(b.left));
  const orders=state.orders.filter(o=>!o.deletedAt&&!window.LayerERPDomain.orderCancelled(state,o)),pending=orders.filter(o=>!o.invoiceNo&&!['Onaylandı','Tamamlandı'].includes(o.status));
  const revenue=state.invoices.filter(i=>!i.cancelled&&model.inPeriod(i.date,'month')).reduce((sum,i)=>sum+amount(i.total),0),balance=orders.reduce((sum,o)=>sum+Math.max(0,amount(o.total)-amount(o.paid)),0),stockCost=state.products.reduce((sum,p)=>sum+Math.max(0,amount(p.stock))*cost(p),0);
  const material=new Map();for(const f of state.fil){const name=f.material||f.type||'Diğer';material.set(name,(material.get(name)||0)+Math.max(0,amount(f.left)));}const total=[...material.values()].reduce((a,b)=>a+b,0),palette=['#21c4db','#31bc8b','#9583ed','#eea43b','#de7caa','#78909c'];let angle=0;const parts=[...material].filter(([,g])=>g>0).sort((a,b)=>b[1]-a[1]).map(([name,g],index)=>{const from=angle;angle+=360*g/Math.max(1,total);return {name,g,color:palette[index%palette.length],segment:palette[index%palette.length]+' '+from+'deg '+angle+'deg'};});
  const kpi=(label,value,detail,action)=>'<article class="dashboard-kpi"><small>'+label+'</small><b>'+value+'</b><button class="text-action" data-x="'+action+'">'+detail+' →</button></article>';
  const card=(title,body,action,label)=>'<section class="box dashboard-panel"><div class="feature-head"><h2>'+title+'</h2><button class="sm" data-x="'+action+'">'+label+' →</button></div>'+body+'</section>';
  const filTable=table(['Makara','Kalan','Kritik eşik'],lowFil.slice(0,6).map(f=>[escape([f.brand,f.material||f.type,f.color].filter(Boolean).join(' · ')),integer(f.left)+' g',integer(f.criticalAt??150)+' g']));
  const productRows=table(['Ürün','Stok'],lowProducts.slice(0,6).map(p=>['<b>'+escape(p.name)+'</b>',integer(p.stock)+' adet']));
  const orderRows=table(['Müşteri','Durum','Tutar'],pending.slice().reverse().slice(0,6).map(o=>[escape(o.customerName||'—'),escape(o.status),fmt(o.total)]));
  const recent=table(['Ürün','Adet','Süre'],state.production.slice().reverse().slice(0,5).map(p=>[escape(p.productName),integer(p.qty),integer(p.durationHours)+' sa']));
  const distribution='<div class="dashboard-stock-split"><div class="material-donut" role="img" aria-label="Filament türlerine göre mevcut stok" style="background:'+(parts.length?'conic-gradient('+parts.map(p=>p.segment).join(',')+')':'var(--line)')+'"><div><b>'+integer(total/1000)+' kg</b><small>kalan filament</small></div></div><div class="material-legend">'+(parts.length?parts.map(p=>'<div><i style="--mix-color:'+p.color+'"></i><span>'+escape(p.name)+'</span><b>'+integer(p.g/1000)+' kg</b></div>').join(''):'<small>Filament yok.</small>')+'</div></div><div class="dashboard-mini-stats"><div><small>Toplam makara</small><b>'+state.fil.length+'</b></div><div><small>Açık makara</small><b>'+state.fil.filter(f=>f.opened).length+'</b></div><div><small>Kritik</small><b>'+lowFil.length+'</b></div></div>';
  return '<section class="dashboard-welcome"><div><span class="eyebrow">ATÖLYE PANELİ</span><h2>'+new Date().toLocaleDateString('tr-TR',{weekday:'long',day:'numeric',month:'long',timeZone:'Europe/Istanbul'})+'</h2><p>'+state.products.length+' ürün · '+state.fil.length+' makara · '+(state.set.printers||[]).filter(p=>!p.removedAt).length+' yazıcı</p></div><div class="dashboard-actions"><button class="pri" data-x="order-add">+ Sipariş oluştur</button><button data-x="prod-add">Üretim kaydı</button><button data-x="fil-add">Makara ekle</button></div></section>'+
   '<section class="dashboard-kpis dashboard-overview-kpis">'+kpi('Bu ay gerçekleşen ciro',fmt(revenue),'Finansal özet','goto-business')+kpi('Bekleyen sipariş',integer(pending.length),'Siparişleri aç','goto-orders')+kpi('Açık tahsilat',fmt(balance),'Satış yönetimi','goto-orders')+kpi('Ürün stok maliyeti',fmt(stockCost),'Ürünleri aç','goto-prod')+'</section>'+
   printerRack(state.set.printers||[])+askPanel()+'<div class="dashboard-columns overview-columns">'+card('Filament dağılımı',distribution,'goto-fil','Makaralar')+card('Kritik filamentler · '+lowFil.length,filTable,'low-fil','Tüm kritik makaralar')+card('Az stoklu ürünler · '+lowProducts.length,productRows,'low-prod','Az stoklu ürünler')+card('Bekleyen siparişler · '+pending.length,orderRows,'goto-orders','Siparişler')+card('Son üretim kayıtları',recent,'goto-production','Üretim kayıtları')+'</div>';
 }
 const periodButtons=(selected,target)=>'<div class="management-periods" role="group" aria-label="Dönem">'+periods.map(([key,label])=>'<button type="button" data-management-period="'+target+'" data-period="'+key+'" aria-pressed="'+(selected===key)+'">'+label+'</button>').join('')+'</div>';
 function finance(state,{cost,net,fmt,expenseHistory}){
  const r=model.report(state,financePeriod),stock=state.products.reduce((v,p)=>{const qty=Math.max(0,Number(p.stock)||0);return [v[0]+qty*cost(p),v[1]+qty*net(p,p.price)]},[0,0]);
  const metric=(label,value,note,cls='')=>'<article class="management-metric '+cls+'"><small>'+label+'</small><strong>'+fmt(value)+'</strong><span>'+note+'</span></article>';
  const openBalance=state.orders.reduce((sum,o)=>sum+window.LayerERPDomain.orderBalance(state,o),0);
  const realized=r.rows.filter(row=>row.kind==='İrsaliye'),sales=realized.reduce((sum,row)=>sum+row.total,0),salesCost=realized.reduce((sum,row)=>sum+row.cost,0),orderVolume=r.total-sales,profit=realized.reduce((sum,row)=>sum+row.profit,0)-r.expense;
  const max=Math.max(sales,salesCost,r.expense,Math.abs(profit),orderVolume,1);
  const bars=[['Gerçekleşen satış',sales,'accent'],['Bekleyen sipariş hacmi',orderVolume,'muted'],['Satılan ürün maliyeti',salesCost,'muted'],['İşletme gideri',r.expense,'warn'],['Kayıtlı tahmini sonuç',profit,profit<0?'bad':'good']];
  return '<header class="management-heading"><div><span class="eyebrow">İŞLETMENİN GÖRÜNÜMÜ</span><h2>Finansal özet</h2><p>Tutarları, maliyetleri ve eldeki stok değerini birlikte takip et.</p></div><button class="pri" data-x="expense-add">+ Gider ekle</button></header>'+periodButtons(financePeriod,'finance')+
   '<div class="management-metrics">'+metric('Gerçekleşen ciro',sales,realized.length+' irsaliye kaydı')+metric('Satılan ürün maliyeti',salesCost,'İrsaliye kayıtlarındaki maliyet')+metric('İşletme gideri',r.expense,r.expenses.length+' gider kaydı')+metric('Tahmini sonuç',profit,'Kayıtlı satış kârı − gider',profit<0?'is-negative':'is-positive')+'</div>'+
   trend(realized,r.expenses,fmt)+'<section class="box management-analysis"><div class="feature-head"><h2>Dönemin dağılımı</h2><span class="tag">'+escape(periods.find(p=>p[0]===financePeriod)[1])+'</span></div>'+bars.map(([label,value,color])=>'<div class="management-bar-row"><div><span>'+label+'</span><b>'+fmt(value)+'</b></div><div class="management-track"><span class="'+color+'" style="width:'+(Math.abs(value)/max*100).toFixed(2)+'%"></span></div></div>').join('')+'<p class="management-note">Bu görünüm mevcut sipariş ve satış kayıtlarını özetler; tahsilat veya kesinleşmiş net kâr raporu değildir.'+(r.unknownDates?' Tarihi okunamayan '+r.unknownDates+' kayıt yalnızca Tümü görünümündedir.':'')+'</p></section>'+
   '<section class="box"><div class="feature-head"><div><span class="eyebrow">ELDEKİ ÜRÜNLER</span><h2>Stok potansiyeli</h2></div><span class="tag">Güncel stok · dönemden bağımsız</span></div><div class="management-stock">'+metric('Toplam maliyet',stock[0],'Mevcut adet × birim maliyet')+metric('Tamamı satılırsa ciro',stock[1],'Mevcut fiyatlarla · KDV hariç')+metric('Beklenen ürün kârı',stock[1]-stock[0],'İşletme giderleri öncesi')+'</div></section>'+
   '<section class="box"><div class="feature-head"><h2>Sipariş ve satış dökümü</h2><span class="tag">'+r.rows.length+' kayıt</span></div>'+table(['Kayıt / müşteri','Tarih','Tutar','Maliyet','KDV','Kâr'],r.rows.map(x=>['<b>'+escape(x.customer||'Müşteri belirtilmedi')+'</b><small>'+escape(x.kind+' · '+x.id)+'</small>',escape(x.date||'—'),fmt(x.total),fmt(x.cost),x.tax==null?'—':fmt(x.tax),fmt(x.profit)]))+'</section>'+
   '<section class="box"><div class="receivable-strip"><span>Açık sipariş bakiyesi · tüm dönemler</span><b>'+fmt(openBalance)+'</b></div><button class="text-action" data-x="goto-finance">Tahsilat hareketleri →</button></section>'+
   '<section class="box"><div class="feature-head"><h2>Gider kayıtları</h2><button data-x="expense-add">+ Gider ekle</button></div>'+expenseHistory(r.expenses)+'</section>'+
   productTable(state,{cost,net,fmt});
 }
 function filterOrders(){
  const cards=[...document.querySelectorAll('#view .order-card')];let visible=0;
  cards.forEach(card=>{const index=card.dataset.orderIndex??card.querySelector('[data-i]')?.dataset.i,order=S.orders[Number(index)];if(!order)return;
   const matches=(!orderQuery||card.textContent.toLocaleLowerCase('tr-TR').includes(orderQuery))&&model.inPeriod(order.date,orderPeriod);
   card.hidden=!matches;if(matches)visible++;
  });
  document.querySelectorAll('.flow-lane').forEach(lane=>{lane.querySelector('header b').textContent=lane.querySelectorAll('.order-card:not([hidden])').length;});
  const count=document.getElementById('management-order-count');if(count)count.textContent=visible+' / '+cards.length+' sipariş';
  let empty=document.getElementById('management-order-empty');if(!empty&&cards.length){empty=document.createElement('div');empty.id='management-order-empty';empty.className='empty';empty.textContent='Arama ve döneme uygun sipariş yok.';cards[0].parentNode.appendChild(empty);}if(empty)empty.hidden=visible>0;
 }

 function refreshRack(){
  const rack=document.querySelector('#view .rack-grid');
  if(!document.hidden&&rack&&typeof S!=='undefined'){
   const template=document.createElement('template');
   template.innerHTML=printerRack(S.set.printers||[]);
   rack.replaceWith(template.content.querySelector('.rack-grid'));
  }
 }
 window.addEventListener('workshop:telemetry',refreshRack);
 setInterval(refreshRack,30000);
 document.addEventListener('visibilitychange',refreshRack);
 function decorate(page){
  document.body.dataset.managementPage=page;
  const top=document.getElementById('top');if(top&&!top.querySelector('.management-subtitle')){const subtitle=document.createElement('p');subtitle.className='management-subtitle';subtitle.textContent=({home:'Atölyenin bugünkü görünümü',prod:'Ürünlerini, fiyatlarını ve stoklarını yönet',orders:'Müşteriden teslimata, satışlarını tek yerden takip et',fil:'Her makara için net ve okunabilir stok takibi',production:'Tamamlanan baskılar ve malzeme tüketimi',prn:'Yazıcılar, çalışma saatleri ve bakım',business:'Gelir, maliyet ve stok potansiyeli',settings:'Görünüm, yedekler ve uygulama bilgileri',irs:'Sevkiyat kayıtların ve belge ayrıntıları',sell:'Hızlı satış için ürünlerini seç',purchases:'Tedarikçi alımları ve stok kabulü',movements:'Otomatik stok giriş ve çıkış kayıtları',models:'Özel model dosyaları ve sürümleri',catalog:'Reçete, stok kodu ve hedef kâr marjı',maintenance:'Bakım planı ve bakım geçmişi',finance:'Ödeme, tahsilat ve iade hareketleri',reports:'Atölye raporları ve dışa aktarım',alerts:'Takip edilmesi gereken durumlar'})[page]||'';top.appendChild(subtitle);}
  if(page==='home'){const finance=document.querySelector('.dashboard-finance'),kpis=document.querySelector('.dashboard-kpis');if(finance&&kpis)kpis.before(finance);}
  if(page==='orders'&&!document.getElementById('management-order-tools')){
   const bar=document.createElement('div');bar.id='management-order-tools';bar.className='management-toolbar';bar.innerHTML='<label><span class="sr-only">Sipariş ara</span><input id="management-order-search" type="search" placeholder="Müşteri veya ürün ara" value="'+escape(orderQuery)+'"></label>'+periodButtons(orderPeriod,'orders')+'<span id="management-order-count" role="status"></span>';document.querySelector('.order-tabs')?.after(bar);filterOrders();
  }
 }
 function total(){const modal=document.getElementById('feature-modal'),lines=modal?.querySelector('#of-lines');if(!lines)return;let output=modal.querySelector('#management-order-total');if(!output){output=document.createElement('div');output.id='management-order-total';output.className='management-order-total';output.setAttribute('aria-live','polite');lines.after(output);}let sum=0,qty=0;lines.querySelectorAll('[data-order-line]').forEach(row=>{const q=Math.max(0,Math.floor(Number(row.querySelector('[data-order-qty]').value)||0)),price=Math.max(0,Number(row.querySelector('[data-order-price]').value)||0);sum+=q*price;qty+=q;});const text=qty+' adet · Sipariş toplamı '+fmt(sum);if(output.textContent!==text)output.textContent=text;}
 document.addEventListener('click',event=>{const button=event.target.closest('[data-management-period]');if(button){if(button.dataset.managementPeriod==='finance'){financePeriod=button.dataset.period;render();}else{orderPeriod=button.dataset.period;document.querySelectorAll('[data-management-period="orders"]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));filterOrders();}}if(event.target.closest('[data-x="order-add"],[data-x="order-line-add"],[data-x="order-line-remove"]'))queueMicrotask(total);});
 document.addEventListener('input',event=>{if(event.target.id==='management-order-search'){orderQuery=event.target.value.toLocaleLowerCase('tr-TR');filterOrders();}if(event.target.id==='finance-product-search'){const query=event.target.value.toLocaleLowerCase('tr-TR').trim();let count=0;document.querySelectorAll('.product-finance-table tbody tr').forEach(row=>{row.hidden=!row.firstElementChild.textContent.toLocaleLowerCase('tr-TR').includes(query);if(!row.hidden)count++;});document.getElementById('finance-product-count').textContent=count+' ürün';}if(event.target.closest('#of-lines'))total();});
 document.addEventListener('change',event=>{if(event.target.closest('#of-lines'))queueMicrotask(total);});
 window.LayerManagementUI={finance,decorate,dashboard};
})();
