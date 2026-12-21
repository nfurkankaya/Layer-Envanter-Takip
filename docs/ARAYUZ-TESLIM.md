# LayerStudio arayüzü — teslim ve sınırlar

Kullanıcının örnek ekranları doğrultusunda mevcut Genel Bakış, finans, sipariş listesi ve form görünümü sadeleştirildi. Mevcut ürün formları ve diğer ekranlar ortak görsel stile uyarlanır; iş kuralları korunur.

## Değişiklikler

- LayerStudio Management görünen başlığı; eski logo ve native paket kimliği korunur.
- Açık/koyu tema, kontrollü vurgu rengi, daha sade kartlar, ortak tipografi ve form aralıkları.
- Genel Bakış'ta işletme özeti öne gelir; mevcut stok, üretim ve sipariş bilgileri korunur.
- Sipariş listesinde müşteri/ürün araması ve takvim dönemi filtresi; masaüstünde yatay düzen, telefonda kart düzeni.
- Çok ürünlü sipariş formunda adet/fiyat değiştikçe anlık toplam. Bu hesap kayıt oluşturmaz; Kaydet ve Onayla işlevleri eski akışı kullanır.
- Finans ekranında takvim dönemi seçimi, tutar/maliyet/gider dağılımı ve kaynak kayıt tablosu. Güncel stok maliyeti, satılırsa ciro ve beklenen ürün kârı ayrı gösterilir.
- Finans tutarı bekleyen siparişleri içerdiğinden kesinleşmiş ciro/net kâr olarak etiketlenmez. Muhasebe kuralı dönüşümü ve tahsilat hareket defteri ayrı kapsam onayı bekler.
- Yeni dosyalar web dağıtımı, native build, PWA önbelleği ve OTA sürüm hesabına dahil edildi. Native runtime sözleşmesi değiştirilmedi.

## Korunanlar

Veritabanına DDL/DML uygulanmadı. İnceleme yalnızca salt okunur şema, politika ve toplu sayım sorgularıyla yapıldı. Sipariş onayından önce stok düşmez. Üretim/filament hesapları, kullanıcı oturumu, eşitleme, görseller ve yedek/geri yükleme kodları değişmedi. Main dalına dokunulmadı.

## Doğrulama

- 26 Node testi: mevcut eşitleme ve OTA testleri ile yeni dönem/tarih/döküm testleri.
- Yerel web ve native web varlık derlemesi başarılı.
- Sahte arka uçla iki cihaz: alan/stock birleştirme, çevrimdışı dönüş, kaybolan yanıt; 9 ekran × 4 genişlikte taşma veya JavaScript hatası yok.
- Yapay işletme verileriyle arama/dönem filtresi, 450 TL çok satırlı form toplamı, salt görünüm işlemlerinde sıfır yazma; açık/koyu 32 ekran kombinasyonu ve dört form genişliği kontrol edildi.
- Yapay kayıtlarda sipariş oluşturmanın stok düşürmediği, onayın bir kez düşürdüğü ve irsaliye oluşturmanın ikinci kez düşürmediği doğrulandı.
- Masaüstü ve telefon ekran görüntüleri yerel olarak incelendi. Gerçek müşteri bilgisi ekran görüntülerine alınmadı.
- Bu sürümde fiziksel Android/iPhone testi ve yeni iOS derlemesi yapılmadı. Önceki 50251792144 çalışmasında Android işi başarılı, iOS işi iptal edilmiş; genel workflow sonucu iOS başarısı olarak sunulmaz.

## Devamı için onay

Arayüz güncellemesi, 14 modülün tamamlandığı anlamına gelmez. Yeni CRM, teklif, hareket defterleri, üretim planlama ve dosya arşivi için LAYERSTUDIO-PLAN.md içindeki kapsamlar ve ardından uygulanacak veritabanı taslağı ayrı onaylanmalıdır. Bu sınır kullanıcının “Her modülün işlevlerini ve sınırlarını benim onayımla belirle” ve “Onaydan önce veritabanında değişiklik yapma” talimatlarından gelir.
