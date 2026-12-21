(function(){
 'use strict';
 const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 let query='',showArchived=false;
 const activeOrders=state=>state.orders.filter(o=>!o.deletedAt&&!window.LayerERPDomain.orderCancelled(state,o));
 function customerStats(state,id){
  const orders=id?activeOrders(state).filter(o=>String(o.customerId)===String(id)):[];
  return {orders,total:orders.reduce((sum,o)=>sum+(Number(o.total)||0),0),balance:orders.reduce((sum,o)=>sum+Math.max(0,(Number(o.total)||0)-(Number(o.paid)||0)),0)};
 }
 function view(){
  const customers=S.customers.filter(c=>(showArchived||!c.archivedAt)&&[c.name,c.phone,c.email,c.address,c.notes].join(' ').toLocaleLowerCase('tr-TR').includes(query));
  return '<section class="box"><div class="feature-head"><div><h2>Müşteri ilişkileri</h2><p class="about-note">Müşteri kartları, görüşmeler ve sipariş geçmişi</p></div><button class="pri" data-crm="new">+ Müşteri ekle</button></div><div class="management-toolbar"><label><input id="crm-search" type="search" placeholder="Müşteri ara" value="'+esc(query)+'"></label><label class="crm-toggle"><input id="crm-archived" type="checkbox" '+(showArchived?'checked':'')+'><span>Arşivlenenleri göster</span></label></div><div id="crm-list">'+customers.map(c=>{const stats=customerStats(S,c.id);return '<article class="crm-card"><div><h3>'+esc(c.name)+(c.archivedAt?' <small>Arşivde</small>':'')+'</h3><p>'+esc([c.phone,c.email].filter(Boolean).join(' · ')||'İletişim bilgisi yok')+'</p>'+(c.nextContact?'<p>Sonraki takip: '+esc(c.nextContact)+'</p>':'')+'</div><div><small>'+stats.orders.length+' sipariş</small><b>'+fmt(stats.balance)+'</b><small>Açık bakiye</small></div><button data-crm="edit" data-id="'+esc(c.id)+'">Müşteri kartı</button></article>'}).join('')+(customers.length?'':'<p class="empty">Müşteri bulunamadı.</p>')+'</div></section>';
 }
 function open(id){
  if(document.getElementById('feature-modal'))return;
  const c=S.customers.find(c=>String(c.id)===String(id))||{};
  const modal=document.createElement('div');modal.id='feature-modal';modal.className='feature-modal-back';modal.dataset.customerId=c.id||'';
  const input=(label,key,type='text')=>'<label>'+label+'<input id="crm-'+key+'" type="'+type+'" value="'+esc(c[key])+'"></label>';
  const stats=customerStats(S,c.id);
  modal.innerHTML='<div class="feature-modal" role="dialog" aria-modal="true" aria-label="Müşteri kartı"><h2>'+ (c.id?'Müşteri kartı':'Yeni müşteri')+'</h2>'+input('Müşteri adı','name')+'<div class="g2">'+input('Telefon','phone','tel')+input('E-posta','email','email')+'</div>'+input('Adres','address')+input('Sonraki takip tarihi','nextContact','date')+'<label>Notlar<textarea id="crm-notes" rows="3">'+esc(c.notes)+'</textarea></label><label>Yeni görüşme notu<textarea id="crm-activity" rows="2" placeholder="İsteğe bağlı"></textarea></label>'+(c.id?'<h3>Görüşme geçmişi</h3>'+((c.activities||[]).slice().reverse().map(a=>'<div class="line"><span>'+esc(a.note)+'</span><small>'+esc(a.date)+'</small></div>').join('')||'<p class="about-note">Henüz görüşme yok.</p>')+'<h3>Sipariş geçmişi</h3>'+ (stats.orders.map(o=>'<div class="line"><span>'+esc(o.date)+' · '+esc(o.status)+'</span><b>'+fmt(o.total)+'</b></div>').join('')||'<p class="about-note">Henüz sipariş yok.</p>')+'<div class="crm-archive-panel"><label class="crm-toggle"><input type="checkbox" id="crm-archive" '+(c.archivedAt?'checked':'')+'><span>Müşteriyi arşivle<small>Aktif müşteri listesinden gizler.</small></span></label><button type="button" class="dan" data-crm="delete">Müşteriyi sil</button></div>':'')+'<div class="row"><button data-x="crm-cancel" data-crm="cancel">Vazgeç</button><button class="pri" data-crm="save">Kaydet</button></div></div>';
  document.body.appendChild(modal);modal.querySelector('#crm-name').focus();
 }
 function deleteCustomer(){
  const modal=document.getElementById('feature-modal'),customer=S.customers.find(c=>String(c.id)===modal?.dataset.customerId);
  if(!customer)return;
  if(S.orders.some(o=>String(o.customerId)===String(customer.id))||(S.quotes||[]).some(q=>String(q.customerId)===String(customer.id))){toast('Bu müşterinin sipariş veya teklif geçmişi var. Arşivleyebilirsin.');return;}
  if(window.layerHasUnsyncedChanges?.()){toast('Bekleyen kayıtların tamamlanmasını bekle');return;}
  if(!confirm(customer.name+' müşteri kaydı silinsin mi?'))return;
  if(!confirm('Son onay: müşterinin iletişim bilgileri ve görüşme geçmişi silinecek. Emin misin?'))return;
  S.customers=S.customers.filter(c=>c!==customer);modal.remove();save();render();toast('Müşteri silindi');
 }
 function saveCustomer(){
  const modal=document.getElementById('feature-modal');if(!modal)return;
  const get=key=>modal.querySelector('#crm-'+key)?.value.trim()||'';
  const name=get('name'),email=get('email');if(!name){toast('Müşteri adı gir');return;}
  if(email&&!modal.querySelector('#crm-email').checkValidity()){toast('Geçerli e-posta gir');return;}
  const c=S.customers.find(c=>String(c.id)===modal.dataset.customerId);if(modal.dataset.customerId&&!c){toast('Müşteri bulunamadı');return;}
  if(window.layerHasUnsyncedChanges?.()){toast('Bekleyen kayıtların tamamlanmasını bekle');return;}
  const changes={name,phone:get('phone'),email,address:get('address'),notes:get('notes'),nextContact:get('nextContact')};
  const note=get('activity');if(note)changes.activities=[...(c?.activities||[]),{id:crypto.randomUUID(),note,date:new Date().toISOString()}];
  if(c)changes.archivedAt=modal.querySelector('#crm-archive').checked?(c.archivedAt||new Date().toISOString()):null;
  if(c)Object.assign(c,changes);else S.customers.push({id:crypto.randomUUID(),...changes});
  modal.remove();save();render();toast('Müşteri kaydedildi');
 }
 document.addEventListener('click',event=>{const button=event.target.closest('[data-crm]');if(!button)return;switch(button.dataset.crm){case 'new':open();break;case 'edit':open(button.dataset.id);break;case 'cancel':document.getElementById('feature-modal')?.remove();break;case 'save':saveCustomer();break;case 'delete':deleteCustomer();break;}});
 document.addEventListener('input',event=>{if(event.target.id==='crm-search'){query=event.target.value.toLocaleLowerCase('tr-TR');const target=document.getElementById('crm-list');if(target){const temp=document.createElement('div');temp.innerHTML=view();target.replaceChildren(...temp.querySelector('#crm-list').children);}}});
 document.addEventListener('change',event=>{if(event.target.id==='crm-archived'){showArchived=event.target.checked;render();}});
 document.addEventListener('click',event=>{if(!event.target.closest('[data-x="order-add"]'))return;queueMicrotask(()=>{
  const name=document.getElementById('of-name');if(!name||document.getElementById('crm-order-customer'))return;
  const label=document.createElement('label');label.innerHTML='Kayıtlı müşteri<select id="crm-order-customer"><option value="">Yeni müşteri</option>'+S.customers.filter(c=>!c.archivedAt).map(c=>'<option value="'+esc(c.id)+'">'+esc(c.name+(c.phone?' · '+c.phone:''))+'</option>').join('')+'</select>';name.closest('label').before(label);
  label.querySelector('select').onchange=event=>{const c=S.customers.find(c=>String(c.id)===event.target.value);for(const key of ['name','phone','email']){const input=document.getElementById('of-'+key);input.value=c?.[key]||'';input.readOnly=!!c;}};
 });});
 window.LayerCRM={view,customerStats};
})();
