# Atölye geliştirmeleri ve sonraki aşama

Canlı sürümün odağı akıllı stok, gelişmiş maliyet analizi, üretim takvimi, dijital ürün arşivi ve mobil kullanımdır.

- Filament ihtiyacı, son 30 günlük tüketim ve planlanan üretim reçetelerinden hesaplanır.
- QR stok etiketleri ve fotoğraftan kod okuma yerel olarak çalışır. Kamera izni yoksa etiket fotoğrafı veya metin kodu seçilebilir.
- Takvimde planlanan süreler ve yazıcı çakışmaları gösterilir.
- Çevrimdışı açılış, geçerli oturumu ve daha önce doğrulanmış yerel kayıtları gerektirir. Bulut dosyaları ve sistem bildirimleri cihazın bağlantı ve platform olanaklarına bağlıdır.

## Bambu Lab ve otomatik üretim

Yazıcı telemetrisi için ücretsiz yerel MQTT bağlantı programı hazırlandı. Yerel erişim kodu ve yazıcı sertifikası bilgisayarda saklanır. Bambu Studio kayıtlı yazıcıyı algılarsa seri numarası ve erişim kodu tekrar girilmez; aynı ağda IP otomatik olarak aranır. Görev, üretim planına bağlandıktan sonra doğrulanmış tamamlanma olayında üretim ve stok işlemi otomatik kaydedilir. Kullanılan gramaj planlanan reçeteden gelir; başarısız veya bağlantısı kesilen baskılar kullanıcı incelemesine bırakılır. Baskı veya hareket komutları gönderilmez.

## Kapalı uygulama bildirimleri

Web Push aboneliği, cihazdaki tarayıcı iznini gerektirir. Android Chrome ve iOS/iPadOS 16.4+ ana ekrana eklenen web uygulaması desteklenen kullanım yoludur. Supabase, kritik stok sınırı geçişi ve sipariş durumu değişikliğini kalıcı teslim kuyruğuna ekler; zamanlanmış Edge Function alıcı cihazlara gönderir. Telefonun native APK sürümünde doğrudan FCM bildirimi için Firebase yapılandırması ve yeni native paket gerekir; iOS native bildirimler için APNs imzalama bilgileri gerekir.