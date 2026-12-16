(function () {
  'use strict';
  var KEY = 'atolye-v1', BACKUP = 'atolye-v1-before-cloud';
  var LOGIN_NAME = 'layerstudiosivas';
  var LOGIN_EMAIL = 'layerstudiosivas@layerstudiosivas.invalid';
  var remember = true;
  try { remember = localStorage.getItem('layer-login-remember') !== '0'; } catch (_) {}
  var lastPassword = '';
  var db = window.supabase.createClient(window.SUPABASE_URL, window.SUPABASE_PUBLISHABLE_KEY,
    {auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false,storage:window.localStorage}});
  var revision = 0, member = false, userId = null, pending = null, inFlight = null, busy = false, blocked = false, timer, realtimeChannel = null, realtimeReady = false;
  var $ = function (id) { return document.getElementById(id); };
  window.layerHasUnsyncedChanges = function(){return !!(pending || busy || blocked);};
  function gate(title, html) {
    document.body.classList.remove('cloud-ready');
    var root = $('cloud-gate');
    root.hidden = false;
    root.innerHTML = '<section class="cloud-card"><h1>' + title + '</h1>' + html + '<p id="cloud-message" role="status"></p></section>';
  }
  function say(text, error) {
    var node = $('cloud-message');
    if (node) { node.textContent = text || ''; node.className = error ? 'cloud-error' : 'cloud-note'; }
    var status = $('layer-sync-status');
    if (!status) {
      status = document.createElement('div'); status.id = 'layer-sync-status';
      status.setAttribute('role','status'); status.setAttribute('aria-live','polite');
      document.body.appendChild(status);
    }
    status.textContent = text || ''; status.dataset.error = error ? 'true' : 'false';
    status.hidden = !member;
  }
  function ready() { $('cloud-gate').hidden = true; document.body.classList.add('cloud-ready'); }
  function emptyState() {
    return {products:[],invoices:[],baskets:[],fil:[],cart:[],seq:1,set:{kwh:3.25,printers:[{id:'pr0',name:'Genel FDM yazıcı',watt:120,price:0,life:3000}]}};
  }
  function readLocal() { try { return localStorage.getItem(KEY); } catch (_) { return null; } }
  function preserveLocal() {
    var value = readLocal();
    if (!value) return;
    try { localStorage.setItem(BACKUP, value); } catch (_) {}
  }
  function canonical(value) {
    if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
    if (value && typeof value === 'object') return '{' + Object.keys(value).sort().map(function (key) { return JSON.stringify(key) + ':' + canonical(value[key]); }).join(',') + '}';
    return JSON.stringify(value);
  }
  async function refreshRemote() {
    if (!member || busy || pending || blocked || !navigator.onLine) return;
    var result = await db.from('app_state').select('payload,revision').eq('id',1).single();
    if (result.error) { say('Bulut verisi yenilenemedi: ' + result.error.message, true); return; }
    var row = result.data;
    if (!row || Number(row.revision) <= revision) return;
    if (busy || pending || blocked) {
      blocked = true; pending = null; clearTimeout(timer); preserveLocal();
      say('Başka cihaz veriyi değiştirdi. Yerel değişiklik korundu; kayıt çakışmasını önlemek için sayfayı yenile.', true);
      toast('Başka cihazda değişiklik var. Yenileyip son veriyi al.'); return;
    }
    revision = Number(row.revision); S = row.payload;
    if (window.normalizeAppData) window.normalizeAppData();
    localStorage.setItem(KEY, JSON.stringify(S));
    if (window.render) window.render();
    toast('Başka cihazdaki değişiklik geldi.');
  }
  function queue(force) {
    if (!member || blocked) return;
    pending = JSON.parse(JSON.stringify(S));
    say(navigator.onLine ? 'Değişiklikler kaydediliyor…' : 'Çevrimdışı · Değişiklikler bu cihazda, buluta henüz kaydedilmedi.', !navigator.onLine);
    clearTimeout(timer);
    timer = setTimeout(flush, force ? 0 : 450);
  }
  async function flush() {
    if (!member || blocked || busy || !pending) return;
    busy = true;
    var snapshot = pending;
    pending = null;
    inFlight = snapshot;
    var result;
    try { result = await db.rpc('save_app_state', {p_payload:snapshot,p_expected_revision:revision}); }
    catch (error) { result = {error:error}; }
    busy = false;
    inFlight = null;
    if (result.error) {
      if (result.error.code === '40001') {
        blocked = true; pending = null;
        preserveLocal();
        say('Başka bir cihaz önce kayıt yaptı. Bu cihazdaki değişiklik yerel yedekte duruyor; sayfayı yenileyip güncel veriyi al.', true);
        return;
      }
      pending = pending || snapshot;
      say('Bağlantı yok veya kayıt gecikti. Bu cihazdaki değişiklik korundu; bağlantı gelince tekrar denenecek.', true);
      setTimeout(flush, 5000);
      return;
    }
    revision = Math.max(revision, Number(result.data[0].revision));
    if (blocked) return;
    if (pending) flush();
    else say('Buluta kaydedildi.');
  }
  window.save = function () {
    try { localStorage.setItem(KEY, JSON.stringify(S)); }
    catch (_) { toast('Bu cihazın depolama alanı dolu. JSON yedeği al.'); return false; }
    queue(false);
    return true;
  };
  function startRealtime() {
    if (realtimeChannel) return;
    realtimeChannel = db.channel('shared-app-state')
      .on('postgres_changes',{event:'UPDATE',schema:'public',table:'app_state',filter:'id=eq.1'},function (event) {
        var row = event.new;
        if (!row || Number(row.revision) <= revision) return;
        // The same login can be open on multiple devices. Ignore only this device's own
        // in-flight echo; other revisions from the same user must reach every device.
        if (busy && inFlight && canonical(row.payload) === canonical(inFlight)) {
          revision = Number(row.revision);
          return;
        }
        if (busy || pending || blocked) {
          blocked = true; pending = null; clearTimeout(timer);
          preserveLocal();
          say('Başka cihaz veriyi değiştirdi. Sayfayı yenileyip en güncel sürümü al; bu cihazdaki yedek korunuyor.', true);
          return;
        }
        revision = Number(row.revision);
        S = row.payload;
        if (window.normalizeAppData) window.normalizeAppData();
        localStorage.setItem(KEY, JSON.stringify(S));
        render();
        say('Diğer cihazdaki değişiklik geldi.');
      }).subscribe(function (status, error) {
        if (status === 'SUBSCRIBED') {
          var wasReady = realtimeReady;
          realtimeReady = true;
          say('Canlı eşitleme bağlı.');
          if (wasReady) toast('Canlı eşitleme yeniden bağlandı.');
          refreshRemote();
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          realtimeReady = false;
          say('Canlı eşitleme bağlantısı yenileniyor. ' + (error && error.message || ''), true);
          toast('Canlı eşitleme bağlantısı kesildi; yeniden bağlanıyor.');
        }
      });
  }
  async function workspace(session) {
    var membership = await db.from('workspace_members').select('display_name').eq('user_id',session.user.id).maybeSingle();
    if (membership.error) throw membership.error;
    if (!membership.data) {
      gate('Erişim beklemede','<p>Bu hesap ortak atölye alanına eklenmemiş. Yönetici hesabı ekledikten sonra tekrar giriş yap.</p><button id="cloud-out">Çıkış yap</button>');
      $('cloud-out').onclick = function () { db.auth.signOut(); };
      return;
    }
    member = true;
    userId = session.user.id;
    var result = await db.from('app_state').select('payload,revision').eq('id',1).single();
    if (result.error) throw result.error;
    revision = Number(result.data.revision);
    var local = readLocal();
    if (revision > 0) {
      var remote = JSON.stringify(result.data.payload);
      if (local && local !== remote) preserveLocal();
      S = result.data.payload;
    } else {
      if (local) preserveLocal();
      S = result.data.payload || emptyState();
    }
    localStorage.setItem(KEY,JSON.stringify(S));
    document.body.classList.remove('sidebar-open');
    if (window.normalizeAppData) window.normalizeAppData();

    if (typeof sumPane !== 'undefined') sumPane = 'summary';
    if (typeof cf !== 'undefined') cf = 'all';
    if (typeof q !== 'undefined') q = '';
    ready(); if(window.render) window.render(); startRealtime();
    try {
      var stampKey='layer-auto-backup-day',today=new Date().toISOString().slice(0,10);
      if(localStorage.getItem(stampKey)!==today && S && window.normalizeAppData){
        var snapshot=JSON.parse(JSON.stringify(S));delete snapshot.backups;
        S.backups=Array.isArray(S.backups)?S.backups:[];
        S.backups.push({date:new Date().toLocaleString('tr-TR'),label:'Otomatik günlük yedek',data:snapshot});
        S.backups=S.backups.slice(-20);localStorage.setItem(stampKey,today);save();window.render();
      }
    } catch(_) {}
    if (revision === 0 && local) toast('Boş ortak alan açıldı; bu cihazdaki eski kayıt ayrı yedeklendi.');
  }
  async function start() {
    gate('Atölye açılıyor…','');
    var session = await db.auth.getSession();
    if (session.error) throw session.error;
    if (session.data.session) return workspace(session.data.session);

    gate('Atölye hesabıyla giriş yap',
      '<form id="cloud-login" autocomplete="on"><label class="cloud-label" for="cloud-username">Kullanıcı adı</label><input id="cloud-username" name="username" type="text" value="'+LOGIN_NAME+'" autocomplete="username" autocapitalize="none" spellcheck="false" required>'+
      '<label class="cloud-label" for="cloud-password">Şifre</label><input id="cloud-password" name="password" type="password" value="'+esc(lastPassword)+'" autocomplete="current-password" required>'+
      '<label class="cloud-check"><input id="cloud-remember" type="checkbox" '+(remember?'checked':'')+'> Kullanıcı adımı hatırla</label><small class="cloud-note">Giriş yaptıktan sonra bu cihazda oturum açık kalır; çıkış yaptığında kapanır. Şifren saklanmaz.</small><button class="cloud-primary" type="submit">Giriş yap</button></form>');
    window.resetLayerNavigation?.();
    $('cloud-login').onsubmit = async function (event) {
      event.preventDefault();
      remember = $('cloud-remember').checked;
      try { localStorage.setItem('layer-login-remember',remember?'1':'0'); if (remember) localStorage.setItem('layer-login-name',LOGIN_NAME); else localStorage.removeItem('layer-login-name'); } catch (_) {}
      if ($('cloud-username').value.trim().toLowerCase() !== LOGIN_NAME) {
        say('Kullanıcı adı veya şifre yanlış.',true);
        return;
      }
      lastPassword = $('cloud-password').value;
      var result = await db.auth.signInWithPassword({email:LOGIN_EMAIL,password:lastPassword});
      if (result.error) { say('Kullanıcı adı veya şifre yanlış.',true); return; }
      try { await workspace(result.data.session); } catch (error) { say(error.message || 'Hesap denetlenemedi.',true); }
    };
  }
  db.auth.onAuthStateChange(function (event) {
    if (event === 'SIGNED_OUT') { realtimeReady = false; if (realtimeChannel) db.removeChannel(realtimeChannel); realtimeChannel = null; member = false; userId = null; start().catch(function () {}); }
  });
  document.addEventListener('click',function (event) {
    if (event.target.closest('[data-cloud-signout]')) db.auth.signOut();
  });
  window.addEventListener('online',function () { if (pending && !blocked) flush(); if (member) { if (!realtimeChannel || !realtimeReady) { if (realtimeChannel) db.removeChannel(realtimeChannel); realtimeChannel = null; startRealtime(); } else refreshRemote(); } });
  window.addEventListener('offline',function () { say('Çevrimdışı · Bulut eşitlemesi bağlantı gelince devam edecek.',true); });
  window.addEventListener('beforeunload',function(event){if(pending||busy||blocked){event.preventDefault();event.returnValue='';}});
  setInterval(function(){if(member&&!document.hidden) refreshRemote().catch(function(){say('Buluta ulaşılamıyor; yeniden denenecek.',true);});},30000);
  document.addEventListener('visibilitychange',function () { if (!document.hidden && member) refreshRemote(); });
  document.addEventListener('DOMContentLoaded',function () {
    start().catch(function (error) {
      gate('Bağlantı kurulamadı','<p>İnterneti ve Supabase proje ayarlarını kontrol et.</p>');
      say(error.message || 'Supabase bağlantı hatası.',true);
    });
  });
}());
