# LayerStudio Management — dönüşüm kapsamı ve mimari

Durum: inceleme tamamlandı, aşağıdaki modül kapsamları öneridir ve kullanıcı onayı bekler. Bu belge çalışan ERP teslimatı değildir. Canlı şema ve işletme kayıtları değiştirilmedi.

## Hedef ve sınır

Tek kişilik 3D baskı atölyesi için mevcut uygulamanın aşamalı geliştirilmesi. Aynı kişi Windows tarayıcısı/PWA, Android ve iPhone üzerinden aynı kayıtlara ulaşır. Çok kiracılı SaaS, abonelik, şirketler arası yetki sistemi, çalışan bordrosu veya kurumsal muhasebe eklenmez. Mevcut üyelik kontrolü güvenlik amacıyla korunur; yeni kullanıcı/rol yönetimi yapılmaz.

Geçici görünen ad LayerStudio Management olabilir; Android/iOS kimliği `com.layer.envanter`, oturum depolama anahtarları ve Supabase projesi değiştirilmez. Native uygulama adı/simgesi değişikliği APK gerektirebileceğinden web başlığından ayrı ele alınır.

## Mevcut temelin değerlendirmesi

| Katman | Bugünkü yapı | Karar |
|---|---|---|
| Arayüz | index.html içinde büyük inline JavaScript/CSS, features.js ve studio.css | Baştan yazmadan sorumluluklara göre ayır |
| Durum | Global S nesnesi; ekran olayları doğrudan kayıtları değiştiriyor | Önce uyum katmanı, ardından tek işlem servisi |
| Veri | layer_records içinde tür/kimlik bazlı JSONB kayıtlar | Var olan kimlik ve alanları koru |
| Yazma | layer_apply_changes RPC; alan karşılaştırması, atomik işlem, tekrar önleme | İşlem garantilerini koru; yeni iş kurallarını sunucuda doğrula |
| Oturum | Supabase Auth, kalıcı oturum, workspace_members kontrolü | Aynı hesap ve RLS korunur |
| Görsel/yedek | Özel layer-media, imzalı bağlantılar, ayrı layer_backups | Aynı kaynakları koru; dosya arşivini ayrı tasarla |
| Mobil | Capacitor 8, Android/iOS projeleri, PWA | Tek web kodu; platform köprüleri ayrı |
| Yayın | GitHub Pages, Actions, kendi sunucusundan OTA | Modül eklenirken web/native/OTA dosya listeleri birlikte güncellenir |

Yeni React/Next.js dönüşümü, mikroservis, ek sunucu veya ücretli servis bu planın gereği değildir. Mevcut esbuild yeterlidir. Windows desteği mevcut web/PWA üzerinden sürer; ayrıca EXE üretimi önerilmiyor.

## İncelemede bulunan öncelikli noktalar

1. `index.html` içinde parts, cost, render, drawSheet gibi fonksiyonların birden fazla tanımı var. Son tanımlar ve olay dinleyicileri birlikte davranışı belirliyor. Tekrar görünen kod ölçmeden silinmemeli.
2. `features.js/revenueSince` ve `business`, henüz tamamlanmamış siparişleri ciroya dahil ediyor. Sipariş tutarı, gerçekleşen satış, tahsilat ve tahmini stok değeri ayrı kavramlar olmalı.
3. Tahsilat yalnızca `orders.paid` toplamında; ödeme tarihi/yöntemi/iade hareketi yok. İrsaliye oluşan siparişler mevcut bekleyen tahsilat hesabından çıkarılıyor. Ödenmemiş tutar görünmez hale gelebilir.
4. Sipariş ve irsaliye toplam maliyet kopyası tutuyor; ürün satırlarında ayrıntılı maliyet kırılımı yok. Geçmiş kâr, güncel ürün maliyetinden yeniden hesaplanmamalı.
5. Üretim tamamlamada tek makara seçilebiliyor; üretim kaydı tüketilen makara kimliğini saklamıyor. Harcanan gram ve fire maliyeti kayda yazılıyor fakat tüm finans raporlarıyla bağlı değil. Yalnızca başarısız baskı kaydı için başarılı adet şartı engel oluşturuyor.
6. Anahtarlık halkası tüketimi ürün kartının stok farkından hesaplanıyor. Gerçek üretim/satın alma hareketiyle ilişkilendirilmiş bir malzeme hareket defteri yok.
7. Müşteri eşleştirmesi ad üzerinden yapılıyor; aynı isimli iki kişi karışabilir. Bağımsız müşteri kartı, görüşme ve görev geçmişi yok.
8. Sipariş, ödeme, kargo durumları serbestçe ayrı değişebiliyor. Geçerli durum geçişlerini tanımlayan tek kural katmanı yok. Sepet ve sipariş iki farklı satış yolu olarak korunmuş.
9. Tarihler bazı alanlarda ISO, bazı alanlarda Türkçe görüntüleme metni. `new Date()` ile Türkçe metinlerin yorumlanmasına güvenilmemeli. Gün/hafta/ay raporu İstanbul saat dilimi ve açık dönem sınırları kullanmalı.
10. `cloud-remember` kutusu giriş ekranında var fakat cloud-v2.js seçimi okumuyor; kalıcılık her zaman açık. Mevcut oturum korunarak kutunun davranışı netleştirilmeli.
11. Sunucu negatif stok ve çakışma kontrolü yapıyor fakat genel JSON alan yazma RPC'si tüm ERP iş kurallarını doğrulamıyor. Yeni modüllerde yalnızca form doğrulaması yeterli değildir.
12. Yeni kayıt türleri bugünkü sunucu beyaz listesinde yok. Yeni dizileri `_root` içine saklamak çözüm değildir; kayıt bazlı eşitlemeyi ve doğrulamayı zayıflatır.
13. Günlük yedek uygulama oturumu açılırken tetikleniyor; uygulama kapalıyken çalışan bir zamanlanmış yedek görevi değil. Mevcut özel görsel alanı yalnızca JPEG/PNG/WebP ve 10 MiB kabul ediyor; STL/3MF arşivi olarak kullanılamaz.
14. README eski oturum ve bütün-belge kayıt davranışını anlatıyor. Yerel/uzak dal commit kimlikleri farklı, üretim main üzerinde değil. Yerel migration adları ile uygulanmış tarih kimlikleri farklı; eski SQL dosyaları tekrar çalıştırılmamalı.

## Modül kapsamları — onay için öneri

| Modül | Korunacak mevcut işlev | Önerilen ilk kapsam | Bu kapsamın dışında | Kabul ölçütü |
|---|---|---|---|---|
| 1. Yönetim paneli | Stok, satış, sipariş ve uyarı özetleri | Sipariş hacmi / satış / tahsilat / borç ayrımı; dönem seçimi; ilgili filtreye geçiş | Sahte canlı yazıcı durumu | Kart toplamları kaynak raporlarla aynı |
| 2. CRM | Müşteri adı, telefon, e-posta, sipariş bağlantısı | Bağımsız müşteri kartı, isteğe bağlı adres/not, görüşme geçmişi, takip tarihi, sipariş/tahsilat geçmişi | Toplu mesaj/e-posta kampanyaları, otomatik kişi birleştirme | Aynı adlı müşteriler ayrı kimlikle seçilir; silmek yerine arşivlenir |
| 3. Sipariş ve teklif | Çok satırlı sipariş, özel fiyat, onay, kargo, sepet, irsaliye | Teklif taslağı ve sürümü, geçerlilik tarihi, tekliften sipariş, tutarlı durumlar, müşteri seçimi | E-fatura/e-irsaliye entegrasyonu, pazaryeri/kargo API | Taslak stok düşmez; onay bir kez düşer; dönüşüm iki kez sipariş oluşturmaz |
| 4. Envanter ve filament | Ürün/makara stokları, dara, kritik eşik, alış kaydı | Tarihli giriş/çıkış/düzeltme hareketleri, sebep ve kaynak belge, çok makaralı tüketim | Çok depo/şube, zorunlu barkod donanımı | Stok = açılış + giriş − çıkış; negatif stok engeli |
| 5. Üretim ve baskı | Tamamlanan üretim, süre, ürün artışı, filament düşümü, fire | Üretim işi, planlanan tarih/yazıcı, kuyruk, başlat/tamamla, çok malzeme, yalnız fire kaydı | Otomatik dilimleme, yazıcıya uzaktan baskı gönderme | Tamamlama ürün/malzeme/süreyi tek işlemde işler; tekrar uygulamaz |
| 6. Maliyet ve fiyatlandırma | Filament, elektrik, işçilik, amortisman, paket, ek malzeme | Tek hesaplama kaynağı; tahmini/gerçek maliyet ayrımı; teklif ve satış anı maliyet kopyası; hedef marj | Otomatik piyasa fiyatı, kur/vergi servisi | Aynı girdiler tüm ekranlarda aynı sonucu verir; geçmiş maliyet korunur |
| 7. Finans ve kârlılık | Gider girişi, stok maliyeti ve satılırsa ciro/kâr | Tarihli tahsilat/ödeme/iade, açık bakiye, dönem raporu, gider kategorileri | Banka bağlantısı, resmi muhasebe/beyanname, bordro | Satış ile tahsilat karışmaz; gider veya alış iki kere düşmez |
| 8. Ürün kataloğu | Kart/liste, görsel, kategoriler, arama/filtre, satın alınan/üretilen ürün | Ürün reçetesi, model dosyası ilişkisi, SKU isteğe bağlı, arşiv | Her ürün için zorunlu varyant matrisi, açık e-ticaret sitesi | Mevcut ürün kimlikleri, görselleri ve satış geçmişi korunur |
| 9. Yazıcı ve bakım | Model kataloğu, güç/nozul, saat, bakım/nozul tarihleri | Bakım türü, son işlem, saat/tarih eşiği, geçmiş ve maliyet bağlantısı | Canlı telemetri, zorunlu yerel ajan | Planlanan bakım ile yapılan bakım ayrıdır; geçmiş yazıcı silinmez |
| 10. STL/3MF arşivi | Model indirme bağlantısı | Özel dosya yükleme, ad/sürüm/açıklama, ürün bağlantısı, indir/paylaş | İlk sürümde 3D görüntüleyici, otomatik dilimleme veya dosya içeriği çalıştırma | Yetkisiz dosya erişilemez; silme bağlantıları kırmaz; yedekten geri gelir |
| 11. Tedarikçi/satın alma | Filament alış geçmişi | Tedarikçi kartı, satın alma kaydı, mal kabul, masraf ve ödeme bağlantısı | Otomatik satın alma/sipariş gönderimi, tedarikçi portalı | Mal kabul bir kez stok artırır; ödeme ikinci kez maliyet sayılmaz |
| 12. Raporlama | Temel ciro, stok ve ürün kârı | Dönem/müşteri/ürün/yazıcı raporları, CSV ve yazdırma | Veri ambarı, karmaşık BI altyapısı | Rapor toplamları hareket ve kaynak belgelerle mutabık |
| 13. Bildirim/otomasyon | Kritik stok, basit tüketim tahmini | Uygulama içi stok, vade, bakım, üretim gecikme bildirimleri; kural kapatma | SMS, WhatsApp, ücretli AI ve uygulama kapalıyken push ilk fazda yok | Uyarı kaynağa götürür; aynı uyarı tekrar tekrar çoğalmaz |
| 14. Yedekleme/güvenlik | JSON, bulut yedeği, kurtarma, RLS, kalıcı kuyruk | Sürüm uyumlu yedek, geri yükleme önizlemesi, dosya dahil yedek, düzenli kurtarma provası | Onaysız ücretli PITR, otomatik kalıcı silme | Eski yedek okunur; geri yükleme öncesi kurtarma kopyası ve sayım doğrulaması |

## Onaylanması gereken işletme kuralları

Önerilen varsayılanlar aşağıdadır; mevcut veriye otomatik uygulanmaz:

- **Satış:** Taslak/bekleyen sipariş sadece sipariş hacmidir. Gerçekleşen satış, tamamlanan veya sevk edilen işlemden oluşur. Tahsilat, para alınan tarihte ayrı hareket olarak gösterilir. Hangi durumun satış sayılacağı ilk faz onayında kesinleşir.
- **Stok:** Şimdiki beklenti korunur: sipariş taslağı stoğu değiştirmez, onay stoğu bir kez düşürür. İlk sürümde ayrıca rezervasyon getirilmez. İptal/iade tekrar çalıştırıldığında ikinci kez stok artırmamalı.
- **Maliyet:** Stoktaki mevcut tahmini maliyet ile satılmış ürünün kayıt anı maliyeti ayrı tutulur. Alış bedeli, malzeme tüketimi ve ödeme aynı gider olarak üç kez sayılmaz. Marj ile maliyet üzerine eklenen oran ayrı adlandırılır.
- **Para:** Yeni para alanları kuruş duyarlığında hesaplanır; sunucu decimal/numeric veya integer kuruş sözleşmesi kullanır. KDV dahil/hariç alanları açık olur. Eski rakamlar sessizce dönüştürülmez.
- **Açılış:** Geçmişte tutulmamış stok hareketi veya tahsilat tarihi uydurulmaz. Mevcut miktar ve bakiye, onaylanan geçiş tarihindeki açılış olarak alınır; orijinal kayıt korunur.
- **Üretim:** Reçete planı ile fiilen harcanan gram ayrıdır. Başarısız baskı da tüketim/süre maliyeti doğurabilir. Ürün kartını düzenlemek tek başına üretim sayılmamalı; mevcut halka düşümünün geçişi ayrıca onaylanır.
- **Dosya:** İlk arşiv yalnızca özel yükleme/indirme ve sürüm metadatasıdır. Önerilen ilk dosya üst sınırı 25 MiB; kullanıcı ihtiyacı ve mevcut kota doğrulandıktan sonra kesinleşir.
- **Silme:** Yeni finans/stok hareketleri ters kayıtla düzeltilir; kullanıcı ana kayıtları arşivler. Eski silme işlevleri geçiş ekranı ve kullanıcı onayı olmadan kaldırılmaz.

## Modüler uygulama mimarisi

Önerilen dizinler, henüz oluşturulmuş çalışan modüller değildir:

```text
src/
  core/          oturum adaptörü, durum deposu, yönlendirme, para/tarih
  data/          Supabase repository, mevcut S uyum katmanı, outbox, dosya/yedek
  domain/        saf hesaplama ve durum geçiş kuralları
  modules/
    dashboard/ crm/ sales/ inventory/ production/ costing/
    finance/ catalog/ printers/ files/ purchasing/ reports/
    notifications/ settings/
  ui/            form, diyalog, tablo/kart, boş durum, bildirim
  platform/      web ve Capacitor dosya/paylaşım/güncelleme adaptörleri
```

Akış: **ekran → doğrulanmış iş komutu → alan servisi → veri adaptörü → atomik RPC → aynı kaynaktan rapor**.

İlk olarak maliyet/tarih/seçiciler gibi saf fonksiyonlar çıkarılır. Mevcut global isimler geçici uyum sarmalayıcıları olarak korunur. Ardından yalnızca bir modülün olay işleme ve görünümü taşınır. Eski-yeni sonuç karşılaştırması geçmeden sonraki modüle geçilmez. Ürün, sepet, irsaliye ve eski yedek alanlarının anlamı değişmez.

Yeni modüller boş dizi ekleyerek çalışıyormuş gibi gösterilmez. Veri adaptörü ve sunucu doğrulaması onaylanıp hazır olmadan yazma ekranı açılmaz. Yeni dosyalar build.cjs, OTA içerik özeti, Pages kopyalama listesi ve PWA kabuğuna birlikte dahil edilir. ESM parçaları kullanılırsa sürüm listesi elle unutulmayacak şekilde üretilecek; bu ayrı test edilir.

## Veri planı — uygulanmadı

### İlk aşama

Mevcut products, fil, customers, orders, invoices, baskets, production, expenses, maintenance, filPurchases, printers ve _root kayıtları yerinde kalır. Tür başına doğrulama sözleşmeleri hazırlanır. Kimlikler değişmez; türler arası bağlantılar doğrulanır. Tek atölye üyelik kontrolü korunur.

CRM için customerActivities, teklifler için quotes, planlama için productionJobs ve tedarikçiler için suppliers gibi yeni türler ancak onaylanan migration ile hem istemci hem sunucu listesine eklenebilir. Her tür için alan doğrulaması, eski yedek varsayılanı, silme/arşiv kuralı ve test zorunludur. Şirket/tenant/subscription tabloları eklenmez.

### Hareket kayıtları

Stok ve finans için tercihen ayrı, tarih ve kaynak kimliği ile sorgulanabilen ek tablolar önerilir:

| Öneri | Temel alanlar | Kural |
|---|---|---|
| stock_movements | id, item_kind, item_id, quantity_delta, unit, reason, source_type/id, occurred_at, operation_id, reversal_of | Kaynak/işlem tekilliği; mevcut stok ile aynı transaction |
| financial_entries | id, type, amount, currency, customer_id, source_type/id, occurred_at, operation_id, reversal_of | Tahsilat/ödeme/iade ayrımı; tutar doğrulaması; değişmez kayıt |
| document_files | id, storage_path, name, type, size, version, product_id, created_at | Özel bucket ve yetkili erişim; dosya değişimi yeni sürüm |

Bunlar kesin şema değildir. Modül onayı sonrası SQL ve veri geçiş eşlemesi hazırlanıp ayrıca onaylanır. İş komutları örneğin sipariş onayı, üretim tamamlama, mal kabul ve ödeme kaydı olacaktır. Komutun iş kuralı sunucuda doğrulanır. Genel alan-yama RPC'sinden yeni hareket güvenceleri aşılamaz; ilgili miktar alanlarına doğrudan eski yolun erişimi geçiş sırasında açıkça sınırlandırılır. Tek kişilik kullanımda bile iki cihazdaki tekrar istekleri güvenle ele alınır.

### Geçiş sırası

1. Mevcut veri ve dosya yedeği, adet/toplam/birim kontrolleri; önizleme.
2. Yalnızca eklemeli şema ve erişim politikası taslağı; kullanıcı onayı.
3. Yapay veri veya kullanıcının izin verdiği test ortamında migration ve rollback provası; ücretli bulut branch açılmaz.
4. Eski tarihleri koruyan eşleme, belirsiz kayıtlar listesi ve onaylı açılış bakiyeleri.
5. Sunucu uyumluluk sürümü ve istemci geçiş kontrolü. Eski APK'nın yeni hareket kurallarını aşmasına izin verilmez; eski istemci gerektiğinde açıklamalı güncelleme ekranına yönlendirilir.
6. Aynı işlemde kaynak belge + stok + hareket kaydı. Çift yazma iki ayrı HTTP çağrısına bölünmez.
7. Kayıt sayıları, stoklar, para toplamları ve dosya bağlantıları karşılaştırılır; rapor onaylanır.
8. Geri dönüş planı: ilk yazma öncesinde eski istemciye dönüş mümkün; yeni hareketler oluştuysa eski modele sessiz dönüş yapılmaz, kurtarma yedeği ve ileri düzeltme gerekir.

Eski app_state arşivi ve yedekler silinmez. Eski migration SQL'i yeniden uygulanmaz. Yeni dosya arşivi yedeklere metadata + dosya içeriği olarak dahil edilir; yalnızca süreli URL saklayan yedek yeterli değildir. Oturum anahtarları dışa aktarılmaz.

## Ekran düzeni

Yan menüde 14 ayrı başlık zorunlu değildir: **Genel Bakış · Satış ve Müşteriler · Ürün ve Stok · Üretim ve Yazıcılar · Finans ve Raporlar · Ayarlar**. Alt sayfalar modül sorumluluklarıyla ayrılır. Sepet mevcut hızlı satış yolu olarak Satış içinde kalır; geçmiş sepetler siparişe zorla çevrilmez.

Telefon ekranında liste/kartlar, satır yanında adet, altta sabit birincil işlem, tek el kullanımına uygun dokunma alanları; masaüstünde daha yoğun tablolar. Ortak arama/filtre ve durum etiketleri. Yalnızca çalışan modül görünür. Mevcut açık/koyu tema, logo, geri davranışı, son sayfa ve form taslak koruması sürer.

## Fazlar ve onay kapıları

| Faz | Teslimat | Başlama şartı |
|---|---|---|
| 0 | Saf maliyet/tarih fonksiyonları ve ortak UI ayrımı; davranış karşılaştırma testleri; modül adaptörleri | İlk faz kapsam onayı; DB değişikliği yok |
| 1 | CRM + teklif/sipariş + tahsilat/satış ayrımı; sınırlı dashboard | Modül 1/2/3/6/7 için ilk kapsam; ayrı şema onayı |
| 2 | Stok hareketleri + reçete + üretim kuyruğu + yazıcı/bakım bağlantıları | Modül 4/5/8/9 kapsamı; hareket modeli onayı |
| 3 | Dosya arşivi + tedarikçi/satın alma + mal kabul | Modül 10/11 kapsamı, kota ve dosya politikası onayı |
| 4 | Raporlar + uygulama içi otomasyon + geliştirilmiş geri yükleme | Modül 12/13/14 kapsamı ve kurtarma provası |

Önerilen ilk onay: **Faz 0 ve Faz 1 işlev kapsamı**. Bu onay canlı veritabanında henüz tasarlanmamış değişiklikler için açık çek değildir; uygulanacak SQL, etkilediği kayıtlar ve geri dönüş yöntemi ayrıca sunulur. Sonraki fazların kapsamı da başlamadan önce onaylanır.

## Kabul ve test planı

- Bugünkü 22 test taban çizgisidir; bütün ERP işlemlerinin testi olarak sunulmaz.
- Saf hesaplama: çok renkli filament, satın alınan/toplu alınan ürün, işçilik, enerji, fire, ek malzeme, KDV dahil/hariç ve yuvarlama karşılaştırmaları.
- İş akışı: tekliften sipariş tekrarında tek kayıt; çift onayda tek stok düşümü; yetersiz stokta tüm işlemin geri alınması; kısmi ödeme/iade; silinmiş/arşivlenmiş kaynak.
- Veri: aynı anda iki cihaz, bağlantı kesintisi, yanıt kaybı, sayfa yenileme, kayıt çakışması ve geri yükleme.
- Yedek: eski JSON içe alma, yeni dosyalı yedek, eksik dosya uyarısı, önizleme, kurtarma yedeği; test canlı kayıtları değiştirmez.
- Güvenlik: yetkisiz okuma/yazma/dosya erişimi; tanımsız alan/tür; fiyat/miktar sunucu doğrulaması; kullanıcı metninin HTML/URL güvenliği.
- Platform: 320/390/768/1440 px, klavye/safe area, Android geri, dosya paylaşımı, çevrimdışı geri dönüş; Android emulator ve iOS simulator ayrı raporlanır. Gerçek cihaz test edilmediyse açıkça belirtilir.
- Yayın: yalnız ayrı branch; inceleme/testten sonra üretim dalına kontrollü aktarım. Main doğrudan değişmez. OTA uyumluluğu ve native değişiklik gereksinimi her sürümde kontrol edilir.

Referans: Supabase [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [Storage erişim kontrolü](https://supabase.com/docs/guides/storage/security/access-control), [güncel değişiklikler](https://supabase.com/changelog). Gerçek projeye ilişkin bulgular kaynak kod ve salt okunur şema incelemesinden elde edildi.
