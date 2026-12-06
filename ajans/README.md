# ajans/

Ürünün kendisi: dijital ajans ekibi.

- `CLAUDE.md`: Şefin (orkestratör) talimatı ve hafıza kuralları.
- `.claude/agents/`: Alt ajanlar (konu, senaryo, doğrulama, video yönetmeni, Three.js, yayın, analiz).
- `.claude/skills/hafiza/`: Şefin hafıza becerisi ("hafızayı güncelle", "hafızayı denetle", "kaynakları denetle").
- `context/`: Temel hafıza (harita: `context/README.md`).
- `hafiza-sablonu/`: Yaşayan hafızanın (`veri/hafiza/`) başlangıç dosyaları; eksik olanları çalıştırıcı içerik çalıştırmasının başında buradan oluşturur.

Bu klasör ekip liderinin sorumluluğundadır.

## İki katmanlı yönetim

Sistem hocaya olduğu gibi verilir ve iki katmanda yönetilir:

| Katman | Ne | Nerede | Kim değiştirir |
|---|---|---|---|
| **Ana yapı** | Ajanlar, şefin talimatı ve kuralları, onay kuralı, içerik kuralları, araçlar, n8n akışlarının yapısı | Depo: `ajans/` (temel hafıza `context/` dahil), `n8n/`, `araclar/` | Ekip, PR ile. Şef salt okur |
| **İçerik ayrıntıları** | Konu istekleri, hocanın hedefleri, video biçimi, üslup, tanıtım içeriği, hocanın kaynakları | `veri/hafiza/` (depoya girmez; harita `veri/hafiza/README.md`) | Şef; hocanın onay/ret notları ve hocayla konuşmalarla dolar |

Hoca içerik ayrıntılarını şefle panelin **Sohbet** ekranından veya terminalden (`docker compose exec -it orkestrator sohbet`) konuşarak söyler; şef hafızaya işler, durum sorularını kayıtlardan cevaplar, istenirse çalıştırma başlatır (onay ve yayın panelde kalır). Hocanın ana yapıyla ilgili istekleri (ör. "onaysız paylaş", "yeni bir ajan ekle") şefte uygulanmaz; `veri/hafiza/ekip-talepleri.md`'ye yazılır. Ekip bu dosyayı okur, isteği ele alır ve durumunu günceller.

Hafıza kuralları:

- Yalnızca kesinleşmiş, gelecekte yeniden kullanılacak bilgi işlenir; konuşmanın tamamı kopyalanmaz.
- Kalıcı mı geçici mi belirsiz bilgi çalıştırmada `doğrulanmamış` olarak işaretlenir; konuşmada hocaya sorulur.
- Çelişki sessizce seçilmez: İki kayıt da `çelişki` olarak işaretlenir ve hocaya sorulur.
- Satır silinmez; değişen kaydın durumu güncellenir. Haritalar her değişiklikte güncel tutulur.
- Hafızaya yalnızca şef yazar (konu geçmişini çalıştırıcı ve n8n akışları da günceller); alt ajanlar yalnızca görev haritasında kendileri için yazılı dosyaları okur.
- Gizli bilgi ve gereksiz kişisel veri tutulmaz.
