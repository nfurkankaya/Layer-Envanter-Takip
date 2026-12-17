# Layer iyileştirme raporu — 17 Aralık 2026

Bu rapor önceki sürüme aittir. Tek ortak belge ve gömülü görsellerle ilgili sınırlamalar sonraki veri mimarisi geçişiyle giderildi. Güncel durum için [kayıt mimarisi v2 raporuna](DATA-ARCHITECTURE.md) bakınız.

Bu sürüm güvenilir kayıt, görünür geri bildirim ve sade işletme takibine odaklanır. Veritabanı şeması, RLS, kullanıcı kayıtları ve mevcut maliyet hesapları değiştirilmedi.

## İnceleme ve kararlar

- [Spoolman](https://github.com/Donkie/Spoolman): makara bazlı kalan miktar ve malzeme takibi. Layer'ın mevcut filament filtreleri ve stok uyarıları korunuyor; ikinci bir stok sistemi eklenmiyor.
- [Odoo replenishment](https://www.odoo.com/documentation/19.0/applications/inventory_and_mrp/inventory/warehouses_storage/replenishment/report.html): mevcut miktar ve ihtiyaçların birlikte görünmesi. Layer'ın mevcut kritik stok bağlantıları ve satın alma önerileri korunuyor.
- [Capacitor güncelleme yaklaşımı](https://capawesome.io/blog/the-right-way-to-update-your-capacitor-app-remotely/): uzak siteyi doğrudan native uygulamaya yüklemek yerine mevcut paketlenmiş uygulama yapısı korunuyor. Ücretli bir güncelleme hizmeti eklenmedi.

## Değişiklikler

- Bulut durumu ve kayıt hataları giriş ekranının arkasında kalmıyor; tüm ekranlarda görülebiliyor.
- Ağ isteği hata fırlatırsa kayıt kilitlenmiyor. Kuyrukta daha yeni değişiklik varsa yeniden denemede o gönderiliyor.
- Gerçek sürüm çakışmasında yerel kopya korunuyor; başka cihazın verisinin üzerine yazılmıyor. Çakışmalar otomatik birleştirilmiyor.
- Canlı bildirim kaçarsa görünür uygulama 30 saniyede bir buluttan kontrol ediyor. Bekleyen yerel kayıt sırasında bu kontrol veriyi değiştirmiyor.
- Kaydedilmemiş bulut değişikliği varken tarayıcıdan ayrılma uyarısı mevcut; mobil işletim sisteminin uygulamayı sonlandırmasına karşı garanti değildir.
- İşletme özetinde giderlerin açıklama, tarih, kategori ve tutarları listeleniyor. Stok ciro tahmininin KDV hariç olduğu açık.
- Kullanılmayan eski sipariş ve işletme ekranı tanımları kaldırıldı. Diğer eski fonksiyonlar bağımlılıkları doğrulanmadan silinmedi.
- Web sürümü yeni dosyaları tek sürüm olarak önbelleğe alır; yeni sürüm hazır olduğunda kullanıcıya güncelleme düğmesi sunar. Form kapanmadan önce onay ister; bekleyen bulut kaydı varsa güncellemeyi durdurur.
- Android derlemesinde SDK hatalarını gizleyen ifade kaldırıldı; bulut regresyon testleri derleme öncesine eklendi.

## Doğrulama

- `npm test`: 4 test başarılı. Ağ hatası + en yeni kuyruk kaydı, sürüm çakışması + yerel yedek, uzak güncelleme + yerel değişiklik korunması, kaçırılan bildirimin periyodik alınması.
- `npm run build`: başarılı.
- Edge otomasyonu: 9 ana modül, 320 / 390 / 768 / 1440 piksel genişlik. Yatay taşma ve JavaScript çalışma hatası yok; gider geçmişi görünüyor. İzole deneme verileri kullanıldı.
- Gerçek kullanıcı verisine test kaydı yazılmadı.
- Gerçek Android/iPhone cihaz testi yapılmadı. Tarayıcı kontrolü native cihaz testi yerine geçmez.

## Web ve uygulama güncellemeleri

İki platform aynı Supabase alanını kullanır; veri değişiklikleri canlı bağlantıyla aktarılır, bağlantı koparsa yeniden bağlantı ve periyodik kontrol devreye girer. Çevrimdışı değişikliğin buluta ulaşması için uygulamanın bağlantıdayken açık olması gerekir.

Kod güncellemeleri farklıdır: aynı kaynak sürümü web yayınına ve Android derlemesine gönderilir. Kurulu APK yeni kodu otomatik indirmez; yeni APK kurulmalıdır. PWA sürümünde güncelleme düğmesi kullanılır. Eski APK'nın kendiliğinden güncellendiği iddia edilmez.

## Kalan sınırlar

Tüm kayıtlar tek ortak durum belgesinde tutulduğundan eşzamanlı farklı cihaz düzenlemeleri çakışabilir. Güvenli çok kullanıcılı otomatik birleştirme ve büyük görsel/yedeklerin depolanması ayrı bir veri mimarisi çalışması gerektirir. Bu sürümde mevcut şema ve veriler korundu. İmzalı mağaza dağıtımı ve iOS cihaz kurulumu ayrıca sertifika gerektirir.
