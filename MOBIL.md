# Layer kurulumu

Web uygulamasını Android'de Chrome, iPhone'da Safari ile açın. Aynı Layer hesabıyla giriş yapın. Telefonda ana ekrana eklemek için Android'de tarayıcı menüsünden Uygulamayı yükle veya Ana ekrana ekle, iPhone'da Paylaş ve Ana Ekrana Ekle seçeneklerini kullanın.

## Android APK

GitHub deposunda Actions → Layer mobile → başarılı çalışma → Artifacts → Layer-Android yolunu açın. ZIP'i indirip çıkarın ve app-debug.apk dosyasına dokunun. Android isterse dosyayı açtığınız uygulamaya geçici yükleme izni verin. Play Store dağıtımı için aynı iş akışı AAB ve release APK üretir. İmzalı release için ANDROID_KEYSTORE_BASE64, ANDROID_STORE_PASSWORD, ANDROID_KEY_ALIAS ve ANDROID_KEY_PASSWORD depo sırlarını tanımlayın. Güncellemeler aynı imzalama anahtarı ve artan versionCode gerektirir. Debug paketinin imzası farklı CI çalışmalarında değişebilir.

## iPhone ve iPad

Simulator çıktısı Mac'te Xcode Simulator içindir. Telefon üzerinde native dağıtım için Apple Developer üyeliği, com.layer.envanter uygulama kaydı, Apple Distribution sertifikası ve uygun App Store provisioning profile gerekir. GitHub Secrets alanları IOS_CERTIFICATE_BASE64 (P12), IOS_CERTIFICATE_PASSWORD, IOS_PROFILE_BASE64, IOS_TEAM_ID. TestFlight yüklemesi ayrıca ASC_KEY_BASE64 (P8), ASC_KEY_ID ve ASC_ISSUER_ID kullanır. Layer mobile iş akışında export imzalı arşiv, testflight App Store Connect yüklemesi yapar. Sürüm işlendiğinde TestFlight grubuna ekleyin. Telefonda Apple TestFlight uygulamasını kurup davet bağlantısına ve Yükle'ye dokunun. App Store yayını App Store Connect incelemesi gerektirir.

## Geliştirme

Node 24 ile npm ci, npm run build ve npx cap sync çalıştırın. Android için JDK 21 ve SDK 36, iOS için Xcode 26 ve macOS kullanın. Android projesi android, iOS projesi ios/App dizinindedir. Native uygulamalar web kodunu paket içinde taşır ve aynı Supabase projesine bağlanır. Web dağıtımı Pages iş akışındaki dosya listesiyle sınırlıdır. Web kabuğunu güncellerken sw.js içindeki cacheName sürümünü artırın. Oturum ve envanter çevrimdışı giriş için service worker önbelleğine alınmaz.
