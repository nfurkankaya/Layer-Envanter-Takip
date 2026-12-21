# Layer otomatik uygulama güncellemeleri

Layer 1.2 APK bir kez kurulduktan sonra HTML/CSS/JavaScript güncellemeleri APK indirmeden alınır. Uygulama açılışta, ön plana geldiğinde ve açıkken beş dakikada bir mevcut GitHub Pages yayınını kontrol eder. İnternet yoksa mevcut paket çalışmaya devam eder.

Yeni paket açılışta veya uygulama ön plana geldiğinde kontrol edilir ve indirilir. Güvenli olduğunda hemen otomatik uygulanır. Açık form, odaklanmış giriş alanı, şifresi girilmiş giriş ekranı, kayıt çakışması veya buluta gönderilmemiş değişiklik varsa işlemin tamamlanması beklenir. Web ve PWA da bekleyen Service Worker güncellemesini aynı güvenli koşullarda otomatik etkinleştirir. Supabase oturumu, localStorage ve IndexedDB farklı bir sunucuya taşınmaz.

## Yayın akışı

`feature/supabase-integration` dalının her yayını testleri çalıştırır, aynı kaynaktan web ve mobil paket oluşturur. Web dosyaları, mobil ZIP ve `updates/latest.json` tek Pages yayınına dahildir. Dosya adı içerik sürümüne bağlıdır; manifest SHA-256 içerir. PWA kabuk önbelleğinin sürümü de otomatik değişir.

Güncelleme eklentisi `@capgo/capacitor-updater` 8.54.6 (Capacitor 8 uyumlu, MPL-2.0) kendi sunucumuzla manuel API modunda kullanılır. Capgo hesabı/aboneliği gerekmez. Eklentinin üçüncü taraf güncelleme ve istatistik uçları kapalıdır. Paket yalnızca uygulamanın HTTPS GitHub Pages güncelleme dizininden alınır ve SHA-256 doğrulanır. Bu bütünlük kontrolüdür; ayrıca bağımsız kod imzalama anahtarı kullanılmaz. Yayın güvenliği GitHub deposunun erişim güvenliğine ve HTTPS'e dayanır.

## Güvenlik ve geri dönüş

Native ayarlar, paket kimliği, Android uygulama yapılandırması ve native eklenti sürümleri için uyumluluk özeti oluşturulur. Özet uyuşmuyorsa paket uygulanmaz; yeni APK gerekir. Yeni native bağımlılık veya izinde bu sözleşme de güncellenmelidir. Android/iOS işletim sistemi kodu, uygulama simgesi ve mağaza izinleri OTA kapsamı dışındadır.

Yeni paket temel JavaScript başlangıcını başarıyla tamamlayınca native katmana hazır sinyali gönderir. 30 saniyede bu sinyal gelmezse eklenti önceki çalışan pakete döner. Başarısız paket tekrar uygulanmaz. Bu mekanizma sonraki bütün işlevlerin hatasız olduğunu garanti etmez; yayın öncesi testler yine gereklidir.

## Kullanıcı için

1. Otomatik güncellemeli Layer 1.2 APK'yı bir kez kur.
2. Normal hesabınla giriş yap.
3. Sonraki arayüz/işlev güncellemelerinde APK indirmen gerekmez. İnternet açıkken uygulamayı kullan; güncelleme otomatik uygulanır; açık işlemin varsa tamamlanması beklenir.

Eski APK'lar bu desteği uzaktan kazanamaz; bir defalık native kurulum gerekir. Yeni Android izni/eklenti veya işletim sistemi altyapısı değişirse ileride yeniden APK gerekebilir.

## Doğrulama

Otomatik testler: uyumlu paket, bekleyen kayıt/form nedeniyle erteleme, aynı sürümü tekrar indirmeme, başarısız sürümü tekrar uygulamama, bozuk özet, bağlantı kesintisi, native uyumsuzluğu, izin verilmeyen adres ve eşzamanlı kontrol.

Android CI ayrıca bir emülatörde yayınlanan ZIP'i indirip etkinleştirmeyi, localStorage'ın korunmasını ve hazır sinyalinin geri dönüş süresini geçmesini sınar. Gerçek fiziksel telefon testi ve iPhone testi ayrı doğrulamadır.

18 Aralık 2026 doğrulaması: 22 Node testi, iki cihazlı tarayıcı senkronizasyon kontrolü ve 36 ekran kontrolü geçti. Android API 35 emülatöründe iki uygulama testi de geçti; canlı paketi indirme/etkinleştirme, localStorage koruma ve 30 saniyelik hazır sinyali süresi doğrulandı. 50250270644 çalışmasının uygulama raporu başarılıdır; genel iş, sonradan çalıştırılan Cordova bağımlılığının test derlemesinde durdu. Workflow artık yalnızca `:app:connectedDebugAndroidTest` çalıştırır. Fiziksel Android ve iPhone testi yapılmadı.

Kaynaklar: [güncelleme API'si](https://capgo.app/docs/plugins/updater/api/), [geri dönüş koruması](https://capgo.app/docs/live-updates/rollbacks/).
