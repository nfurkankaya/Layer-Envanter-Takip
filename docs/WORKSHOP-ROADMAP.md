# Atölye geliştirmeleri ve sonraki aşama

Canlı sürümün odağı akıllı stok, gelişmiş maliyet analizi, üretim takvimi, dijital ürün arşivi ve mobil kullanımdır.

- Filament ihtiyacı, son 30 günlük tüketim ve planlanan üretim reçetelerinden hesaplanır.
- QR stok etiketleri ve fotoğraftan kod okuma yerel olarak çalışır. Kamera izni yoksa etiket fotoğrafı veya metin kodu seçilebilir.
- Takvimde planlanan süreler ve yazıcı çakışmaları gösterilir.
- Çevrimdışı açılış, geçerli oturumu ve daha önce doğrulanmış yerel kayıtları gerektirir. Bulut dosyaları ve sistem bildirimleri cihazın bağlantı ve platform olanaklarına bağlıdır.

## Daha sonra: Bambu Lab ve otomatik üretim

Kullanıcı bu aşamayı erteledi. Hazırlanan MQTT bağlantısı ve otomatik üretim prototipi yerel Git dalı feature/bambu-lab-integration-draft üzerinde (6afbebf) saklanıyor. Canlı sürüme dahil edilmedi. Devam ederken önce yazıcının fiziksel LAN erişimi ve gerçek firmware davranışı doğrulanacak; üretim gramajı reçete tahmini veya doğrulanmış baskı verisi olarak açıkça etiketlenecek.
