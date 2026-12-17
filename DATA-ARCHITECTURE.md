# Layer kayıt mimarisi v2

## Yapılan değişiklik

Ürün, makara, sipariş, müşteri, üretim, gider, irsaliye ve yazıcı kayıtları artık `layer_records` tablosunda ayrı satırlardır. Arayüz mevcut veri alanlarını korur. Kayıtta bütün atölye belgesini yazmak yerine yalnızca değişen satır ve alanlar gönderilir.

- Farklı satırlar ve aynı kaydın farklı alanları birleştirilir.
- Ürün stok miktarı, filamentin kalan gramı ve yazıcı saati değişimleri miktar farkı olarak işlenir. Eksi stoğa izin verilmez.
- Sipariş onayı, ürün düşümü ve ilgili diğer değişiklikler aynı veritabanı işlemi içinde tamamlanır. Bir koşul tutmazsa hiçbir parçası kaydedilmez.
- İşlemler benzersiz kimlik taşır. Yanıt kaybolsa ve istek tekrar gelse de stok ikinci kez düşmez.
- Aynı alanın iki farklı değere değiştirilmesi, aynı siparişin iki kez onaylanması ve silinen kaydın düzenlenmesi sessizce birleştirilmez. Yerel değişiklik korunur; kurtarma dosyası indirme ve güncel kaydı alma seçenekleri sunulur.
- Çevrimdışı kuyruk IndexedDB'de kalıcı tutulur. Yenileme sonrası aynı işlem kimliğiyle devam edilir. Yeniden açılışta buluta bağlanmak gerekir. Aynı tarayıcıda iki sekmenin kurtarma kuyruğunu ezmemesi için tek düzenleyici sekme kilidi kullanılır; farklı cihazlar eşzamanlı çalışabilir.

## Görseller ve yedekler

`layer-media` özel Supabase Storage alanıdır. Dosyalar içerik özetine göre adlandırılır; aynı görsel tekrar saklanmaz. Kayıtta yalnızca dosya referansı bulunur. Görüntüleme bağlantıları bir saat geçerli imzalı adreslerdir ve uygulama açıkken yenilenir. Fotoğraf dosyaları üyelik kontrolü olmadan indirilemez; istemciden mevcut dosyaları silme/üzerine yazma izni yoktur.

Yedeklerin içerikleri ayrı `layer_backups` tablosundadır. Ana ekranlara sadece tarih/başlık/kimlik gelir. Yedek içeriği ancak geri yükleme istendiğinde alınır. Günlük yedek tekilleştirilir; eski yedekler otomatik silinmez. JSON dışa aktarımı fotoğrafları tekrar dosyanın içine ekleyerek taşınabilir bir yedek oluşturur. Geri yüklemeden önce kurtarma yedeği alınır ve stoklar mutlak değer karşılaştırmasıyla geri yüklenir.

## Geçiş ve güvenlik

Eski `app_state` belgesi değiştirilmeden kurtarma kaynağı olarak tutulur. Eski bütün-belge yazma işlemi kapatılır; eski APK'nın yeni kayıtların üzerine yazmasına izin verilmez. Kullanıcı yeni APK'yı kurmalı veya web sürümünü güncellemelidir.

Yeni tablolar RLS korumalıdır. İstemci doğrudan kayıt değiştiremez; public RPC girişleri security invoker, yetkili işlem fonksiyonları private şemada ve açık üyelik kontrolündedir. Her grup değişiklik sunucuda atomik olarak uygulanır. İşlemlerin kısa yazma bölümü atölye kilidiyle sıralanır; bu kişisel/küçük atölye ölçeği içindir, çok kiracılı büyük SaaS kapasitesi iddiası değildir.

## Testler

- 9 yeni model testi: bağımsız kayıt/alan birleştirme, stok farkları, yetersiz stok, aynı alan çakışması, silme-düzenleme çakışması, çift onay, yedek ayrımı, mutlak geri yükleme ve istek sürerken eklenen değişiklikler.
- 4 önceki eşitleme regresyon testi korunuyor.
- Veritabanında geri alınan işlem içinde: tekrarlanan istek, stok farkı, alan birleştirme, atomik geri alma, negatif stok engeli, üye olmayan kullanıcının okuma/yazma engeli ve doğrudan tablo yazma engeli.
- İki bağımsız tarayıcı oturumu: eşzamanlı alan ve stok değişiklikleri, çevrimdışı bağlantı dönüşü, sunucuda kaydedilip yanıtı kaybolan işlemin sayfa yenileme sonrası tekrar düşmemesi.
- 9 ana modül × 320/390/768/1440 piksel: taşma ve çalışma hatası yok.
- Geçiş provası: 105 kayıt ve 7 yedeğin sayıları, her koleksiyondaki eski alan değerleriyle karşılaştırıldı; mevcut kayıtlarda gömülü görsel kalmadı.
- 58 benzersiz fotoğraf özel alana yüklendi; imzalı erişim doğrulandı.
- Gerçek Android/iOS cihaz testi yapılmadı.

Canlı geçiş de doğrulandı: 56 ürün, 20 makara, toplam 105 kayıt ve 7 eski yedek korundu. 58 görselin dosya özeti indirilen içerikle tek tek eşleşti. Ana kayıt boyutu 2.802.440 bayttan 29.359 bayta indi; ayrı yedek içerikleri toplam 45.327 bayt. Anonim kayıt/görsel erişimi ve eski bütün-belge yazma işlemi reddediliyor. Eski cihaz kaydı yeni sürümün ilk açılışında ayrıca korunur; Ayarlar'dan indirilebilir.

## Bilinen sınırlar

Aynı metin/fiyat alanına çelişen iki düzenleme kullanıcı kararı gerektirir. Sıralı irsaliye numarasının aynı anda iki cihazda alınması güvenli biçimde çakışma olarak durdurulur; benzersiz numara rezervasyonu ayrı iyileştirmedir. Kayıtların okunması halen tek küçük görünüm halinde yapılır; yazma ve depolama kayıt bazlıdır. Büyük çok kullanıcılı kurulumlarda sayfalı sorgular ve atölye bazlı yetki ayrımı ayrıca gerekir.

Referanslar: [Supabase Storage erişim kontrolü](https://supabase.com/docs/guides/storage/security/access-control), [veritabanı fonksiyonları](https://supabase.com/docs/guides/database/functions).
