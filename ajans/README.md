# ajans/

Ürünün kendisi: dijital ajans ekibi.

- `CLAUDE.md`: Şefin (orkestratör) talimatı ve hafıza kuralları.
- `.claude/agents/`: Alt ajanlar (konu, senaryo, doğrulama, video yönetmeni, Three.js, yayın, analiz).
- `.claude/skills/hafiza/`: Şefin hafıza becerisi ("hafızayı güncelle", "hafızayı denetle", "kaynakları denetle").
- `alanlar/bilim.json`: Varsayılan içerik alanının (Bilim) kartı. Kullanıcının açtığı diğer alanlar `veri/alanlar.json`'da durur (aşağıda "İçerik alanları").
- `context/`: Temel hafıza (harita: `context/README.md`).
- `hafiza-sablonu/`: Yaşayan hafızanın (`veri/hafiza/`) başlangıç dosyaları; eksik olanları çalıştırıcı açılışta ve içerik çalıştırmasının başında buradan oluşturur.

Bu klasör ekip liderinin sorumluluğundadır.

## İki katmanlı yönetim

Sistem kullanıcıya olduğu gibi verilir ve iki katmanda yönetilir:

| Katman | Ne | Nerede | Kim değiştirir |
|---|---|---|---|
| **Ana yapı** | Ajanlar, şefin talimatı ve kuralları, onay kuralı, içerik kuralları, araçlar, n8n akışlarının yapısı | Depo: `ajans/` (temel hafıza `context/` dahil), `n8n/`, `araclar/` | Ekip, PR ile. Şef salt okur |
| **İçerik alanları** | Bilim dışındaki konu ve amaçlar: alan kartı (konu alanları, doğruluk ölçütü, üslup, ekip ayarı) | `veri/alanlar.json` (depoya girmez) | Şef konuşmada taslak hazırlar, kullanıcı panelde onaylar (Ayarlar → İçerik alanları) |
| **İçerik ayrıntıları** | Konu istekleri, kullanıcının hedefleri, video biçimi, üslup, tanıtım içeriği, kullanıcının kaynakları | `veri/hafiza/` (depoya girmez; harita `veri/hafiza/README.md`) | Şef; kullanıcının onay/ret notları ve kullanıcıyla konuşmalarla dolar |

Kullanıcı içerik ayrıntılarını şefle panelin **Sohbet** ekranından veya terminalden (`docker compose exec -it orkestrator sohbet`) konuşarak söyler; şef hafızaya işler, durum sorularını kayıtlardan cevaplar, istenirse çalıştırma başlatır (onay ve yayın panelde kalır). Kullanıcının ana yapıyla ilgili istekleri (ör. "onaysız paylaş", "yeni bir ajan ekle") şefte uygulanmaz; `veri/hafiza/ekip-talepleri.md`'ye yazılır. Ekip bu dosyayı okur, isteği ele alır ve durumunu günceller.

Hafıza kuralları:

- Yalnızca kesinleşmiş, gelecekte yeniden kullanılacak bilgi işlenir; konuşmanın tamamı kopyalanmaz.
- Kalıcı mı geçici mi belirsiz bilgi çalıştırmada `doğrulanmamış` olarak işaretlenir; konuşmada kullanıcıya sorulur.
- Çelişki sessizce seçilmez: İki kayıt da `çelişki` olarak işaretlenir ve kullanıcıya sorulur.
- Satır silinmez; değişen kaydın durumu güncellenir. Haritalar her değişiklikte güncel tutulur.
- Hafızaya yalnızca şef yazar (konu geçmişini çalıştırıcı ve n8n akışları da günceller); alt ajanlar yalnızca görev haritasında kendileri için yazılı dosyaları okur.
- Gizli bilgi ve gereksiz kişisel veri tutulmaz.

## İçerik alanları

Ajans Bilim dışında da üretebilir ("yemek tarifleri", "tarih" gibi). Şef sabit kalır; değişen, alan kartıdır:

- Kullanıcı şefe ne istediğini anlatır. Şef kartı hazırlar (`veri/alan-taslaklari/<alan_id>.json`) ve `ajans alan-taslak` ile taslak olarak kaydeder. Kart, panelde **Ayarlar → İçerik alanları**'nda kullanıcı onaylayınca geçerli olur; önceki sürüme dönülebilir, alan kapatılabilir.
- Çalıştırıcı her içerik çalıştırmasında seçili alanın (`icerik_alani` ayarı) kartını şefin istemine ve her alt ajanın talimatının sonuna ekler. Kart Three.js ve analiz ajanlarını kapatabilir, ajanlara kısa ek talimat ve en çok iki yardımcı ajan ekleyebilir; kuralları, doğrulamayı ve onay kuralını gevşetemez.
- Kartın siteleri yalnızca `konu` ve `doğrulama` ajanlarına `WebFetch` izni olarak verilir (alan adı ve alt alan adları).
- Şimdilik yalnızca Bilim asıl hesaba bağlıdır. Diğer alanların videoları onaya sunulur ve indirilebilir, ama paylaşılmaz (çalıştırıcı ve yayın aracı reddeder: `HESAP_YOK`).
- Biçim: `sozlesme/semalar/alan-karti.schema.json`, `sozlesme/semalar/alanlar.schema.json`; ayrıntı `sozlesme/README.md` → "İçerik alanları".

## Kaynaklar ve kaynak notu

Videodaki bilgiler bir kaynağa dayanır:

- Kullanıcı bir alana **kaynak** verir: panelde Ayarlar → İçerik alanları → alanın **Kaynaklar** bölümünden metin, PDF (yalnızca metni saklanır) veya bağlantı; ya da şefe söyler, şef `ajans kaynak-ekle` ile ekler. Kayıt `veri/hafiza/kaynaklar/kaynaklar.json`, metinler `veri/hafiza/kaynaklar/<alan>/`.
- Kartın `kaynak_kullanimi` değeri bilgilerin nereden geleceğini söyler: `ikisi` (varsayılan; önce kullanıcının kaynakları, yetmezse kart siteleri), `kullanici` (yalnızca kullanıcının kaynakları; kaynak yoksa üretim başlamaz, `KAYNAK_YOK`), `ajanlar` (yalnızca siteler).
- Çalıştırıcı kullanıcının kaynaklarını en az kullanılan önce konu ajanının talimatına listeler; bağlantıların alan adını `WebFetch` iznine ekler.
- Konu ajanı konuyla birlikte `kaynak-notu.json` yazar: bilgiler ve her birinin kaynağı (`kullanici`, `site` veya ders kitabı düzeyinde `genel`), kaynaktaki dayanak cümle. Senaryo ajanı yalnızca bu bilgileri kullanır; doğrulama ajanı nota dayanmayan iddiayı reddeder. Konu geçmişi hangi kullanıcı kaynağının kullanıldığını tutar.
- Biçim: `sozlesme/semalar/kaynak-notu.schema.json`, `sozlesme/semalar/kaynaklar.schema.json`; ayrıntı `sozlesme/README.md` → "Kaynaklar ve kaynak notu".
