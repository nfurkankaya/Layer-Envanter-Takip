(function(){
 'use strict';
 const model=window.LayerManagementModel;
 const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const periods=[['all','Tümü'],['day','Bugün'],['week','Bu hafta'],['month','Bu ay'],['year','Bu yıl']];
 let financePeriod='all',orderPeriod='all',orderQuery='';
 const periodButtons=(selected,target)=>'<div class="management-periods" role="group" aria-label="Dönem">'+periods.map(([key,label])=>'<button type="button" data-management-period="'+target+'" data-period="'+key+'" aria-pressed="'+(selected===key)+'">'+label+'</button>').join('')+'</div>';
 function finance(state,{cost,net,fmt,expenseHistory}){
  const r=model.report(state,financePeriod),stock=state.products.reduce((v,p)=>{const qty=Math.max(0,Number(p.stock)||0);return [v[0]+qty*cost(p),v[1]+qty*net(p,p.price)]},[0,0]);
  const metric=(label,value,note,cls='')=>'<article class="management-metric '+cls+'"><small>'+label+'</small><strong>'+fmt(value)+'</strong><span>'+note+'</span></article>';
  const openBalance=state.orders.filter(o=>!o.deletedAt&&o.status!=='İptal edildi'&&!o.invoiceNo).reduce((sum,o)=>sum+Math.max(0,(Number(o.total)||0)-(Number(o.paid)||0)),0);
  const max=Math.max(r.total,r.cost,r.expense,Math.abs(r.result),1);
  const bars=[['Sipariş + satış tutarı',r.total,'accent'],['Ürün maliyeti',r.cost,'muted'],['İşletme gideri',r.expense,'warn'],['Tahmini sonuç',r.result,r.result<0?'bad':'good']];
  return '<header class="management-heading"><div><span class="eyebrow">İŞLETMENİN GÖRÜNÜMÜ</span><h2>Finansal özet</h2><p>Tutarları, maliyetleri ve eldeki stok değerini birlikte takip et.</p></div><button class="pri" data-x="expense-add">+ Gider ekle</button></header>'+periodButtons(financePeriod,'finance')+
   '<div class="management-metrics">'+metric('Sipariş + satış tutarı',r.total,r.rows.length+' kayıt · bekleyen siparişler dahil')+metric('Kayıtlı ürün maliyeti',r.cost,'Seçili kayıtlardaki maliyet')+metric('İşletme gideri',r.expense,r.expenses.length+' gider kaydı')+metric('Tahmini sonuç',r.result,'Tutar − ürün maliyeti − gider',r.result<0?'is-negative':'is-positive')+'</div>'+
   '<section class="box management-analysis"><div class="feature-head"><h2>Dönemin dağılımı</h2><span class="tag">'+escape(periods.find(p=>p[0]===financePeriod)[1])+'</span></div>'+bars.map(([label,value,color])=>'<div class="management-bar-row"><div><span>'+label+'</span><b>'+fmt(value)+'</b></div><div class="management-track"><span class="'+color+'" style="width:'+(Math.abs(value)/max*100).toFixed(2)+'%"></span></div></div>').join('')+'<p class="management-note">Bu görünüm mevcut sipariş ve satış kayıtlarını özetler; tahsilat veya kesinleşmiş net kâr raporu değildir.'+(r.unknownDates?' Tarihi okunamayan '+r.unknownDates+' kayıt yalnızca Tümü görünümündedir.':'')+'</p></section>'+
   '<section class="box"><div class="feature-head"><div><span class="eyebrow">ELDEKİ ÜRÜNLER</span><h2>Stok potansiyeli</h2></div><span class="tag">Güncel stok · dönemden bağımsız</span></div><div class="management-stock">'+metric('Toplam maliyet',stock[0],'Mevcut adet × birim maliyet')+metric('Tamamı satılırsa ciro',stock[1],'Mevcut fiyatlarla · KDV hariç')+metric('Beklenen ürün kârı',stock[1]-stock[0],'İşletme giderleri öncesi')+'</div></section>'+
   '<section class="box"><div class="feature-head"><h2>Sipariş ve satış dökümü</h2><span class="tag">'+r.rows.length+' kayıt</span></div><div class="management-table-wrap"><table class="management-table"><thead><tr><th>Kayıt / müşteri</th><th>Tarih</th><th>Tutar</th><th>Maliyet</th><th>Fark</th></tr></thead><tbody>'+(r.rows.length?r.rows.map(x=>'<tr><td><b>'+escape(x.customer||'Müşteri belirtilmedi')+'</b><small>'+escape(x.kind+' · '+x.id)+'</small></td><td>'+escape(x.date||'—')+'</td><td>'+fmt(x.total)+'</td><td>'+fmt(x.cost)+'</td><td>'+fmt(x.total-x.cost)+'</td></tr>').join(''):'<tr><td colspan="5" class="empty">Bu dönemde kayıt yok.</td></tr>')+'</tbody></table></div></section>'+
   '<section class="box"><div class="receivable-strip"><span>İrsaliyesiz açık sipariş bakiyesi · tüm dönemler</span><b>'+fmt(openBalance)+'</b></div></section>'+
   '<section class="box"><div class="feature-head"><h2>Gider kayıtları</h2><button data-x="expense-add">+ Gider ekle</button></div>'+expenseHistory(r.expenses)+'</section>'+
   '<section class="box"><h2>Ürün bazlı stok kârlılığı</h2>'+state.products.slice().sort((a,b)=>Number(b.stock)-Number(a.stock)).map(p=>'<div class="line"><span>'+escape(p.name)+' · stok '+Math.max(0,Number(p.stock)||0)+'</span><b>'+fmt((net(p,p.price)-cost(p))*Math.max(0,Number(p.stock)||0))+'</b></div>').join('')+'</section>';
 }
 function filterOrders(){
  const cards=[...document.querySelectorAll('#view .order-card')];let visible=0;
  cards.forEach(card=>{const index=card.querySelector('[data-i]')?.dataset.i,order=S.orders[Number(index)];if(!order)return;
   const matches=(!orderQuery||card.textContent.toLocaleLowerCase('tr-TR').includes(orderQuery))&&model.inPeriod(order.date,orderPeriod);
   card.hidden=!matches;if(matches)visible++;
  });
  const count=document.getElementById('management-order-count');if(count)count.textContent=visible+' / '+cards.length+' sipariş';
  let empty=document.getElementById('management-order-empty');if(!empty&&cards.length){empty=document.createElement('div');empty.id='management-order-empty';empty.className='empty';empty.textContent='Arama ve döneme uygun sipariş yok.';cards[0].parentNode.appendChild(empty);}if(empty)empty.hidden=visible>0;
 }
 function decorate(page){
  document.body.dataset.managementPage=page;
  const top=document.getElementById('top');if(top&&!top.querySelector('.management-subtitle')){const subtitle=document.createElement('p');subtitle.className='management-subtitle';subtitle.textContent=({home:'Atölyenin bugünkü görünümü',prod:'Ürünlerini, fiyatlarını ve stoklarını yönet',orders:'Müşteriden teslimata, satışlarını tek yerden takip et',fil:'Her makara için net ve okunabilir stok takibi',production:'Tamamlanan baskılar ve malzeme tüketimi',prn:'Yazıcılar, çalışma saatleri ve bakım',business:'Gelir, maliyet ve stok potansiyeli',settings:'Görünüm, yedekler ve uygulama bilgileri',irs:'Sevkiyat kayıtların ve belge ayrıntıları',sell:'Hızlı satış için ürünlerini seç'})[page]||'';top.appendChild(subtitle);}
  if(page==='home'){const finance=document.querySelector('.dashboard-finance'),kpis=document.querySelector('.dashboard-kpis');if(finance&&kpis)kpis.before(finance);}
  if(page==='orders'&&!document.getElementById('management-order-tools')){
   const bar=document.createElement('div');bar.id='management-order-tools';bar.className='management-toolbar';bar.innerHTML='<label><span class="sr-only">Sipariş ara</span><input id="management-order-search" type="search" placeholder="Müşteri veya ürün ara" value="'+escape(orderQuery)+'"></label>'+periodButtons(orderPeriod,'orders')+'<span id="management-order-count" role="status"></span>';document.querySelector('.order-tabs')?.after(bar);filterOrders();
  }
 }
 function total(){const modal=document.getElementById('feature-modal'),lines=modal?.querySelector('#of-lines');if(!lines)return;let output=modal.querySelector('#management-order-total');if(!output){output=document.createElement('div');output.id='management-order-total';output.className='management-order-total';output.setAttribute('aria-live','polite');lines.after(output);}let sum=0,qty=0;lines.querySelectorAll('[data-order-line]').forEach(row=>{const q=Math.max(0,Math.floor(Number(row.querySelector('[data-order-qty]').value)||0)),price=Math.max(0,Number(row.querySelector('[data-order-price]').value)||0);sum+=q*price;qty+=q;});const text=qty+' adet · Sipariş toplamı '+fmt(sum);if(output.textContent!==text)output.textContent=text;}
 document.addEventListener('click',event=>{const button=event.target.closest('[data-management-period]');if(button){if(button.dataset.managementPeriod==='finance'){financePeriod=button.dataset.period;render();}else{orderPeriod=button.dataset.period;document.querySelectorAll('[data-management-period="orders"]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));filterOrders();}}if(event.target.closest('[data-x="order-add"],[data-x="order-line-add"],[data-x="order-line-remove"]'))queueMicrotask(total);});
 document.addEventListener('input',event=>{if(event.target.id==='management-order-search'){orderQuery=event.target.value.toLocaleLowerCase('tr-TR');filterOrders();}if(event.target.closest('#of-lines'))total();});
 document.addEventListener('change',event=>{if(event.target.closest('#of-lines'))queueMicrotask(total);});
 window.LayerManagementUI={finance,decorate};
})();
