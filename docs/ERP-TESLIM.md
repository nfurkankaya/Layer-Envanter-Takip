# LayerStudio Management — ERP iş akışları

Bu sürüm tek atölye hesabındaki 14 modüle işlev ekler. Mevcut Supabase Auth, kayıt eşitlemesi, özel fotoğraf alanı ve yedekleme korunmuştur.

| Modül | Kullanılabilir işlev |
|---|---|
| Yönetim paneli | Gerçekleşen satış, stok, açık tahsilat, sipariş, yazıcı ve üretim özeti |
| CRM | Müşteri kartı, görüşme, takip tarihi, arşiv, sipariş geçmişi |
| Sipariş/teklif | Çok satırlı teklif, siparişe dönüşüm, onay ve irsaliye |
| Envanter | Ürün/makara stokları, kritik eşikler, otomatik hareket geçmişi |
| Üretim | Planla, başlat, birden fazla makarayla ve fire ile tamamla; ek malzeme, süre ve stok değişimi |
| Maliyet | Mevcut ürün hesapları, hedef marj, SKU, planlanan ve kayıtlı üretim maliyeti |
| Finans | Tahsilat, iade, tedarikçi ödemesi, açık bakiye, tarihli hareket ve gerçekleşen ciro |
| Katalog | Ürün kartı/reçetesi, stok kodu, model bağlantısı, ürün maliyet ve ciro raporu |
| Yazıcı/bakım | Tarihli ve saat bazlı bakım planı, tamamlanan bakım, gider bağlantısı |
| Dosya | Özel STL/3MF yükleme, sürüm, ürün bağlantısı, arşivleme, geri alma ve paylaşma |
| Satın alma | Tedarikçi, alış kaydı, mal kabul, yeni makara, ödeme |
| Raporlama | Stok, tahsilat, ürün, müşteri ve yazıcı raporları; CSV ve yazdırma |
| Bildirim | Kritik stok, müşteri takip tarihi, geciken iş ve bakım uyarısı; gizleme ve etkinleştirme |
| Yedek/güvenlik | Eski JSON desteği, model dosyası dahil dışa aktarım, sayısal önizleme, kurtarma yedeği, üyelik kontrollü Storage |

## Doğrulama ve sınırlar

- 34 Node testi, iki cihazlı eşitleme ve mevcut 36 ekran kontrolü başarılı. Yeni sekiz ekran 4 genişlik × 2 tema kontrolünden geçti. Örnek verilerle üretim, satın alma, tahsilat, bakım, dosya ekranı, bildirim ve reçete iş akışları sınandı.
- SQL geçişi geri alınan işlemde idempotent stok/finans hareketleri, geçersiz tahsilat, istemci tarafından yazılamayan hareket kaydı ve geçersiz dosya kaydını sınadı. Canlı geçişte 105 kayıt, 56 ürün, 20 makara, 58 fotoğraf ve 19 yedek sayısı korundu. Yeni kayıt türlerinde test verisi yoktur.
- Dosya içeriğinin hash doğrulaması ve taşınabilir yedeğin tekrar yüklenmesi sahte Storage ile sınandı; canlı müşteri verisiyle fiziksel Android/iPhone dosya transferi denenmedi.
- Özel dosya sınırı 25 MiB. Büyük dosyada tek istek yüklemesi ağ kesintisinde tekrar denenmelidir. Dosyalar değiştirilmez, eski sürümler ve yedek referansları saklanır.
- Hareket geçmişi bu sürümden itibaren oluşur. Önceden mevcut stok ve tahsilatlar açılış toplamıdır; tarihi bilinmeyen işlemler uydurulmaz. Stok hareketleri işlem kimliği ve ilgili kaynak kayıt kimlikleri ile tutulur.
- Tam kapsamlı resmi muhasebe, e-fatura, otomatik dilimleme, canlı yazıcı bağlantısı ve işletim sistemi düzeyinde push bildirimleri bu kişisel kullanım sürümünün kapsamı dışında. Kayıtlı üretim maliyeti mevcut enerji, amortisman, işçilik ve malzeme oranlarına bağlı tahmindir.
