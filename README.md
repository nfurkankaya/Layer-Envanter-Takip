# Layer Envanter Takip

Bu çalışma klasörü mevcut atölye uygulamasını korur ve Supabase ile ortak kullanım için giriş ve senkronizasyon katmanı ekler.

## Dosyalar

- index.html: Mevcut uygulama arayüzü ve işlevleri.
- cloud.js: E-posta/şifre oturumu, üyelik kontrolü, ortak JSON durumunun eşzamanlanması.
- supabase-config.js: Proje URL'si ve tarayıcıda kullanılabilen publishable anahtar.
- supabase/migrations/202612130001_shared_app_state.sql: Üye tablosu, ortak durum tablosu, RLS ve çakışma kontrollü kayıt RPC'si.
- supabase/bootstrap_members.sql: Auth kullanıcıları oluşturulduktan sonra üç üyeyi eklemek için şablon.

## Güvenlik ve veri akışı

- main ve mevcut yedekleme dalına dokunulmaz. Değişiklikler feature/supabase-integration dalında tutulur.
- Tarayıcıda yalnızca Supabase publishable anahtarı kullanılır. service_role/secret anahtar tarayıcıya konmaz.
- Veritabanında RLS açıktır. Yalnızca workspace_members tablosunda üyeliği bulunan oturumlar ortak veriyi okuyabilir; yazma yalnızca üyelik ve sürüm numarasını doğrulayan RPC'den geçer.
- atolye-v1 biçimi değiştirilmeden JSONB içinde tutulur; fotoğraflar ve eski alanlar korunur.
- Uygulama boş ortak envanterle başlar. Eski tarayıcı kaydı buluta yüklenmez; varsa bu cihazda atolye-v1-before-cloud anahtarı altında saklanır.
- Eşzamanlı güncellemede sürüm uyuşmazlığı varsa son yazan sessizce diğerini ezmez. Bulut yazımı durur, bu cihazın localStorage kopyası korunur ve kullanıcıdan sayfayı yenilemesi istenir.
- save_app_state RPC'si SECURITY DEFINER kullanır; bu, tabloya doğrudan yazma izni vermeden üyelik ve revision kontrolü yapabilmesi içindir. Diğer SECURITY DEFINER yardımcı fonksiyonu API'ye açık olmayan private şemasındadır.
- Çevrimdışı kayıtlar önce bu cihazdaki localStorage'a yazılır; internet gelince sıraya alınır. İnternet olmadan yeni oturum açmak veya ilk ortak veriyi indirmek mümkün değildir.

## Çalıştırma

Supabase CDN ve oturum yönlendirmesi için index.html dosyasını file:// ile açma. Klasörde basit bir HTTP sunucusu çalıştır:

    python -m http.server 8000

Ardından http://localhost:8000 adresine git. Hesaplar Supabase Dashboard > Authentication üzerinden e-posta/şifre ile oluşturulmalı. Üç hesabın e-posta adresi bootstrap_members.sql içindeki örneklerle değiştirildikten sonra SQL Editor'da çalıştırılmalı. Bu işlemden önce hesap şifrelerini veya secret anahtarları paylaşma.

JSON yedeği yüklemek gerekmez. İlk açılışta ortak alan boştur ve yeni ürünlerle kullanılabilir.
