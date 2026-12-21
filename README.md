# Layer Envanter Takip

## Atölye modülleri

Ana panelde günlük, haftalık ve aylık satışlardan, stoktan, filament uyarılarından ve tahsilatlardan canlı özetler görünür. Ek modüller üretim kayıtları, filament makara/dara takibi, müşteriler ve siparişler, işletme özeti, yazıcı çalışma ve bakım kayıtlarıdır. Yeni alanlar mevcut bulut kaydına eklenir; önceki ürün, sepet ve irsaliye kayıtları olduğu gibi bırakılır.

Filament kataloğu marka ve malzeme kombinasyonlarından oluşur; elle yeni marka/malzeme de girilebilir. Üretim tamamlandığında iyi adet ürün stokuna eklenir, girilen filament gramajı seçilen makaradan düşer ve başarısız baskı maliyeti üretim kaydına yazılır.

Yedekler Ayarlar alanından indirilir. Oturum açılırken günlük bulut yedeği oluşturulur; geçmiş yedekler otomatik silinmez. Geri yükleme kullanıcı onayı ister ve önce kurtarma yedeği alır. Ayrıntı: [kayıt mimarisi](DATA-ARCHITECTURE.md).

Bambu Studio için model dosyası bağlantıları eklenebilir. Dilimleme komut satırıyla yapılabilir; web sayfasından yazıcıya canlı erişim için kullanıcı bilgisayarında çalışan yerel bir köprü gerekir.

Canlı uygulama: https://nfurkankaya.github.io/Layer-Envanter-Takip/

## Giriş ve kullanım

- Giriş ekranında kullanıcı adı doldurulur. Şifreyi cihazın veya tarayıcının şifre yöneticisi saklayıp doldurabilir.
- Mevcut oturum Supabase tarafından kalıcı tutulur; sayfa yenilemek çıkış yaptırmaz. Giriş ekranındaki “Beni hatırla” kutusu şu anda kalıcılığı değiştirmiyor.
- Yeni giriş Genel Bakış'tan başlar; sayfa yenilemede tarayıcı geçmişindeki bölüm korunur.
- Bilgisayarın açık kalması gerekmez. Site ve ortak kayıtlar bulutta çalışır; cihazda internet bağlantısı olmalıdır.
- Masaüstünde sol menü açıktır. Telefonda sol kenar menüsü sabittir; kategori listesini menü simgesinden açabilirsin.
- Çıkış seçeneği sol menünün altındadır.

## Veri güvenliği

- Tarayıcıda Supabase publishable key kullanılır; tablo erişimi RLS ile korunur.
- Kayıtlar `layer_records` tablosunda ayrı satırlardır. `layer_apply_changes` RPC'si üyelik, çakışma, negatif stok ve tekrar istek kontrolüyle değişiklikleri atomik uygular. Eski `save_app_state` yazma yolu kapalıdır.
- Arayüz ve giriş güncellemeleri veritabanındaki ürün ve irsaliye kayıtlarını değiştirmez.
- Şifre uygulama koduna veya tarayıcı depolamasına düz metin olarak yazılmaz. Cihazın şifre yöneticisini kullan.

## Yerel çalıştırma

`file://` yerine klasörde şu komutu çalıştır:

```powershell
python -m http.server 8000
```

Ardından `http://localhost:8000` adresini aç. Bulut girişi için internet gerekir.

## LayerStudio Management çalışması

[Dönüşüm planı ve modül sınırları](docs/LAYERSTUDIO-PLAN.md) kullanıcı onayı bekleyen ERP/CRM kapsamını açıklar. [Kaynak envanteri](docs/DOSYA-ENVANTERI.md) inceleme tabanını içerir. Yeni arayüz katmanı `management-model.js`, `management-ui.js` ve `management.css` dosyalarında ayrıdır; mevcut kayıt sözleşmesini değiştirmez. Finans ekranı bekleyen siparişleri de içeren tutarı açıkça etiketler; henüz ayrı tahsilat hareket defteri değildir.

Web ve native paket kontrolü: `npm test`, `npm run build`. Mobil kurulum için [MOBIL.md](MOBIL.md), APK yeniden kurmadan web güncellemeleri için [AUTOMATIC-UPDATES.md](AUTOMATIC-UPDATES.md).
