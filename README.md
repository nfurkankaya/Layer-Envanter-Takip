# Layer Envanter Takip

## Atölye modülleri

Ana panelde günlük, haftalık ve aylık satışlardan, stoktan, filament uyarılarından ve tahsilatlardan canlı özetler görünür. Ek modüller üretim kayıtları, filament makara/dara takibi, müşteriler ve siparişler, işletme özeti, yazıcı çalışma ve bakım kayıtlarıdır. Yeni alanlar mevcut bulut kaydına eklenir; önceki ürün, sepet ve irsaliye kayıtları olduğu gibi bırakılır.

Filament kataloğu marka ve malzeme kombinasyonlarından oluşur; elle yeni marka/malzeme de girilebilir. Üretim tamamlandığında iyi adet ürün stokuna eklenir, girilen filament gramajı seçilen makaradan düşer ve başarısız baskı maliyeti üretim kaydına yazılır.

Yedekler Uygulama Hakkında/İşletme alanlarından indirilebilir; günlük oturumda bir otomatik JSON anlık kopya tutulur (son 20). Geri yükleme var olan ortak verinin üzerine yazar ve kullanıcı onayı ister.

Bambu Studio için model dosyası bağlantıları eklenebilir. Dilimleme komut satırıyla yapılabilir; web sayfasından yazıcıya canlı erişim için kullanıcı bilgisayarında çalışan yerel bir köprü gerekir.

Canlı uygulama: https://nfurkankaya.github.io/Layer-Envanter-Takip/

## Giriş ve kullanım

- Giriş ekranında kullanıcı adı doldurulur. Şifreyi cihazın veya tarayıcının şifre yöneticisi saklayıp doldurabilir.
- “Beni hatırla” oturumu otomatik açmaz; her sayfa açılışında ve çıkıştan sonra giriş gerekir.
- Her başarılı girişte uygulama Ürünler bölümünden açılır.
- Bilgisayarın açık kalması gerekmez. Site ve ortak kayıtlar bulutta çalışır; cihazda internet bağlantısı olmalıdır.
- Masaüstünde sol menü açıktır. Telefonda sol kenar menüsü sabittir; kategori listesini menü simgesinden açabilirsin.
- Çıkış seçeneği sol menünün altındadır.

## Veri güvenliği

- Tarayıcıda Supabase publishable key kullanılır; tablo erişimi RLS ile korunur.
- Ortak kayıt, üyelik ve sürüm numarasını doğrulayan `save_app_state` RPC'sinden geçer.
- Arayüz ve giriş güncellemeleri veritabanındaki ürün ve irsaliye kayıtlarını değiştirmez.
- Şifre uygulama koduna veya tarayıcı depolamasına düz metin olarak yazılmaz. Cihazın şifre yöneticisini kullan.

## Yerel çalıştırma

`file://` yerine klasörde şu komutu çalıştır:

```powershell
python -m http.server 8000
```

Ardından `http://localhost:8000` adresini aç. Bulut girişi için internet gerekir.
