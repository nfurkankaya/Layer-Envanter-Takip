# Atölyeye sor

Genel Bakış ekranında **Atölyeye sor** bölümünü aç. Kısayolları veya soru alanını kullan. Bu bölüm uygulamadaki verilerden belirli konularda yanıt üretir. Harici yapay zekâya bağlanmaz. Geçmiş sayfadan çıkınca temizlenir.

## Yerel MCP bağlantısı

Bu isteğe bağlı bağlantı bilgisayarda Node.js 24 ve yerel stdio MCP destekleyen bir istemci gerektirir. Genel Bakış → Atölyeye sor → Asistan için özet paylaş → Özeti indir ile dosyayı kaydet. Dosya aylık finans toplamlarını da içerir. Sadece güvendiğin istemcilerde kullan. İstemci bu içeriği kendi model sağlayıcısına gönderebilir.

İstemcinin MCP ayarlarında sunucu programını `node`, iki bağımsız argümanı da sırayla indirilen `layer-mcp.cjs` ve `layer-ozet.json` dosyalarının tam yolları olarak tanımla. Örnek yapılandırma:

```json
{"mcpServers":{"layer":{"command":"node","args":["C:/Layer/layer-mcp.cjs","C:/Layer/layer-ozet.json"]}}}
```

Tek araç `layer_summary` son dosyayı okur. Güncellemek için aynı konuma yeni özeti kaydet. Bağlantıyı kesmek için istemciden sunucuyu kaldır. Bu işlem daha önce paylaşılan içeriği geri çekmez. Bulut üzerinden çalışan uzak MCP istemcileri için bir HTTPS uç noktası sunulmaz. Sipariş, tahsilat ve stok yazma yetkisi yoktur.
