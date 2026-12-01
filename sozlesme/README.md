# sozlesme/ — Ortak sözleşme

Ajanlar, araçlar, panel ve orkestratör arasındaki **bütün veri** buradaki biçimlere uyar. Her issue'nun girdileri ve beklenen çıktıları bu klasördeki örneklere dayanır. Böylece herkes birbirini beklemeden, örnek dosyalarla çalışabilir.

| İçerik | Konum |
|---|---|
| JSON şemaları (Draft 2020-12) | `semalar/*.schema.json` |
| Örnek dosyalar | `ornekler/` |
| Örnek bir çalıştırma klasörü (baştan sona) | `ornekler/calistirma/2026-12-04-1/` |
| Three.js sahne kodu biçimi | `threejs-sahne.md` |
| Doğrulama betiği | `dogrula.py` |

## Doğrulama

```bash
# Bütün örnekleri doğrula (depo kökünden)
docker run --rm -v "$PWD:/w" -w /w python:3.12-slim sh -c "pip install -q jsonschema && python sozlesme/dogrula.py"

# Kendi ürettiğin bir dosyayı doğrula
docker run --rm -v "$PWD:/w" -w /w python:3.12-slim sh -c "pip install -q jsonschema && python sozlesme/dogrula.py senaryo yol/senaryo.json"
```

Çıkış kodu 0 ise geçerli, 1 ise hata vardır. Kabul testlerinde "şemaya uygun" ifadesi bu komutun 0 döndürmesi demektir.

## Ortak kurallar

- Dosya yolları **çalıştırma klasörüne göreli** yazılır (ör. `sahneler/sahne-1.mp4`).
- Zamanlar ISO 8601 biçimindedir (UTC, ör. `2026-12-04T07:00:00Z`). Süreler saniye cinsindendir.
- Alan adları Türkçe ve ASCII'dir (ör. `seslendirme_metni`). Metin içerikleri Türkçedir; görsel ve video modelleri için istemler İngilizcedir (`istem_en`).
- Gizli bilgiler hiçbir JSON'da bulunmaz; yalnızca `.env` içindedir.
- JSON dosyaları atomik yazılır: önce geçici dosyaya yazılır, sonra yeniden adlandırılır. Böylece panel yarım yazılmış dosya okumaz.

## Veri klasörü

Bütün servisler aynı `veri/` klasörünü paylaşır (Docker birimi, depoya girmez):

```text
veri/
├── onay-listesi.json                  onay-listesi
├── hafiza/konu-gecmisi.json           konu-gecmisi (ajans hafızası)
├── istatistik/<tarih>.json            istatistik
├── analiz/<tarih>.json                analiz-raporu
└── calistirmalar/<calistirma_id>/     ör. 2026-12-04-1
    ├── durum.json                     calistirma-durumu   (orkestratör yazar, panel okur)
    ├── olaylar.jsonl                  olay (satır başına bir olay; panel canlı gösterir)
    ├── konu.json                      konu                (konu ajanı)
    ├── senaryo.json                   senaryo             (senaryo ajanı)
    ├── dogrulama-<tur>.json           dogrulama           (doğrulama ajanı)
    ├── sahne-plani.json               sahne-plani         (video yönetmeni)
    ├── istekler/sahne-<n>.json        threejs-render / wan-uret / gorsel-uret isteği
    ├── istekler/seslendirme.json      seslendir-istegi
    ├── istekler/kurgu.json            kurgu-istegi
    ├── sahneler/sahne-<n>.js          Three.js sahne kodu (threejs-sahne.md)
    ├── sahneler/sahne-<n>.mp4|.png    araç çıktıları (+ aynı adla .json sonucu)
    ├── ses/anlatim.mp3 + anlatim.json ses-sonucu (kelime zamanlamaları)
    ├── son-video.mp4 + son-video.json son-video
    └── yayin.json                     yayin-sonucu
```

`calistirma_id` biçimi: `YYYY-AA-GG-<sıra>` (ör. `2026-12-04-1`). `video_id` biçimi: `v-<calistirma_id>`.

## Akış ve dosyalar

| Adım | Kim | Okur | Yazar |
|---|---|---|---|
| Konu | konu ajanı | `hafiza/konu-gecmisi.json`, son `analiz/*.json` | `konu.json` |
| Senaryo | senaryo ajanı | `konu.json` | `senaryo.json` |
| Doğrulama | doğrulama ajanı | `senaryo.json` | `dogrulama-<tur>.json` (reddedilirse senaryo yeniden yazılır) |
| Sahne planı | video yönetmeni | `senaryo.json` | `sahne-plani.json`, `istekler/*.json` |
| Three.js kodu | Three.js ajanı | sahne bilgisi | `sahneler/sahne-<n>.js` |
| Üretim | threejs-render, wan-uret, gorsel-uret | `istekler/sahne-<n>.json` | `sahneler/sahne-<n>.*` ve sonucu |
| Seslendirme | seslendir | `istekler/seslendirme.json` | `ses/anlatim.mp3`, `ses/anlatim.json` |
| Kurgu | kurgu | `istekler/kurgu.json` | `son-video.mp4`, `son-video.json` |
| Onaya sunma | orkestratör | `son-video.json`, `senaryo.json` | `onay-listesi.json`'a `durum: bekliyor` kaydı |
| Onay / ret | panel (hoca) | `onay-listesi.json` | aynı kayda `durum` ve `karar` |
| Yayın | yayın ajanı + instagram-yayinla | `onay-listesi.json` | kayda `durum: yayinlandi` ve `yayin`; `yayin.json` |
| Analiz | istatistik-al + analiz ajanı | `onay-listesi.json` (yayınlananlar) | `istatistik/*.json`, `analiz/*.json` |

**Onay kuralı:** `instagram-yayinla`, `onay-listesi.json` içinde durumu `onaylandi` olmayan videoyu `ONAY_YOK` hatasıyla reddeder. Bu kontrol kodla yapılır.

**Yayın kaydını kim yazar:** Yayın ajanı (MD) yalnızca açıklama ve etiketleri son hâline getirip onay kaydına yazar ve `instagram-yayinla` işini başlatır. Yayın sonucunu **araç** yazar: başarılıysa kayda `durum: yayinlandi` ve `yayin`, hata olursa `durum: yayin_hatasi` ve `hata`; ayrıca çalıştırma klasörüne `yayin.json` (`yayin-sonucu`). Yapay zekâ ile üretilmiş görüntü içeren videolar Instagram'a yapay zekâ etiketiyle (`is_ai_generated`) gönderilir.

## Araçların ortak HTTP API'si

Her araç kendi konteynerinde **8000** portunda çalışan bir HTTP servisidir. Docker ağı içindeki adresler `ayarlar.json` içindedir. Bütün araçlar `veri/` klasörünü aynı yolda görür.

| Uç nokta | Açıklama | Şema |
|---|---|---|
| `GET /saglik` | Araç ayakta mı, hangi modda? | `saglik` |
| `POST /isler` | İş başlatır; gövde aracın istek şemasıdır. HTTP 202 döner | istek → `is-baslatildi` |
| `GET /isler/{is_id}` | İşin durumu, ilerlemesi ve bittiyse sonucu | `is-durumu` (`sonuc`, aracın sonuç şemasına uyar) |

| Araç | İstek şeması | Sonuç şeması |
|---|---|---|
| threejs-render | `threejs-render-istegi` | `video-sonucu` |
| wan-uret | `wan-uret-istegi` | `video-sonucu` |
| gorsel-uret | `gorsel-uret-istegi` | `gorsel-sonucu` |
| seslendir | `seslendir-istegi` | `ses-sonucu` |
| kurgu | `kurgu-istegi` | `son-video` |
| instagram-yayinla | `instagram-yayinla-istegi` | `yayin-sonucu` |
| istatistik-al | `istatistik-al-istegi` | `istatistik` |

**Uzun işler:** Her iş hemen `is_id` döner; sonuç `GET /isler/{is_id}` ile sorgulanır (ör. wan-uret yaklaşık 25 dk sürebilir). Hata durumunda `durum: hata` ve `hata.kod` / `hata.mesaj` döner.

**Sahte mod:** Ağır modelli ve dış servisli araçlar (`wan-uret`, `gorsel-uret`, `seslendir`, `instagram-yayinla`, `istatistik-al`) `sahte` modunu destekler. `instagram-yayinla` ve `istatistik-al` modu `ayarlar.json` → `instagram.yayin_modu` değerinden alır; `istatistik-al` sahte modda `ornekler/istatistik.json` içeriğini döner. Bu modda model veya dış servis çağrılmaz; `ornekler/calistirma/2026-12-04-1/` içindeki örnek dosya çıktı olarak kopyalanır ve sonuçta `uretici: "sahte"` (yayında `yayin_modu: "sahte"`) yazar. Ekip üyeleri ağır modelleri kendi bilgisayarlarında çalıştırmadan bu modla test eder.

## Panel ↔ orkestratör çalıştırıcısı

Orkestratör konteynerinde Claude Code'u başlatan küçük bir çalıştırıcı servisi bulunur (`ayarlar.json` → `servisler.orkestrator`).

| Uç nokta | Açıklama | Şema |
|---|---|---|
| `POST /calistir` | İçerik, yayın veya analiz çalıştırması başlatır (HTTP 202) | `calistir-istegi` → `calistir-yaniti` |
| `GET /calistirmalar` | Çalıştırmaların listesi | `calistirma-durumu` dizisi |
| `GET /calistirmalar/{id}` | Bir çalıştırmanın durumu | `calistirma-durumu` |
| `GET /calistirmalar/{id}/olaylar` | Canlı olay akışı (Server-Sent Events; her olay bir satır) | `olay` |

Panel, çalıştırıcı hazır olmadan da geliştirilebilir: Örnek çalıştırma klasöründeki `durum.json` ve `olaylar.jsonl` dosyaları okunarak aynı ekranlar test edilir.

Onay ve ret kararlarını panel doğrudan `veri/onay-listesi.json`'a yazar. Onaylanan bir video için yayını başlatmak üzere `POST /calistir` ile `{"tur": "yayin", "video_id": "..."}` gönderir.

## Çalışma ortamı

- **Compose düzeni:** Her bileşenin kendi `compose.yml` dosyası vardır (`orkestrator/`, `panel/`, `araclar/<arac>/`). Kökteki `docker-compose.yml` bunları `include` eder. Herkes yalnızca kendi bileşeninin `compose.yml` dosyasını değiştirir; kökteki dosya değiştirilmez.
- **Servis adı:** Bileşenin klasör adıdır (ör. `wan-uret`); konteyner içi port **8000** (panel: 3000). Adresler `ayarlar.json` → `servisler` içindedir.
- **Veri klasörü:** Depo kökündeki `veri/` klasörü her konteynerde **`/app/veri`** olarak bağlanır ve çalışma dizini **`/app`**'tir. Böylece `veri/calistirmalar/...` yolları doğrudan çözülür.
- **Ayarlar:** Depo kökündeki `ayarlar.json` (şema: `ayarlar`) her konteynerde **`/app/ayarlar.json`** olarak bağlanır; yolu `AYARLAR_DOSYASI` ortam değişkeniyle de verilir (varsayılan `/app/ayarlar.json`). Araçlar salt okunur bağlar; panel ayarlar ekranı için yazılabilir bağlar.
- **Örnekler:** Testlerde `sozlesme/ornekler/` salt okunur kullanılır; örnek çalıştırma klasörü test için `veri/calistirmalar/` altına kopyalanır.
- **Anahtarlar:** `.env` dosyasından ortam değişkeni olarak verilir (`env_file`); adları `.env.example`'dadır.
- **Ekran kartı:** Yalnızca ağır modelli araçlar (`wan-uret`, `gorsel-uret`) ekran kartı ister; ekran kartı olmayan bilgisayarda bu araçlar `sahte` ve `uzak` modlarda yine başlayabilmelidir.

## Ortak HTTP hata kuralları

| Durum | Yanıt |
|---|---|
| İstek gövdesi şemaya uymuyor | HTTP **422**, gövde `{"kod": "GECERSIZ_ISTEK", "mesaj": "..."}`; iş oluşturulmaz |
| Bilinmeyen `is_id` | HTTP **404**, gövde `{"kod": "IS_BULUNAMADI", "mesaj": "..."}` |
| İş çalışırken hata | İş `durum: "hata"` ve `hata.kod` / `hata.mesaj` ile biter (`is-durumu`) |

Her araç kendi hata kodlarını README'sinde listeler. Ağır modelli araçlarda aynı anda tek iş çalışır; diğerleri `bekliyor` durumunda sıra bekler.

## Ayarlar

`ayarlar.json` (şema: `ayarlar`), servis adreslerinin ve model seçimlerinin **tek yeridir**: wan-uret ve gorsel-uret için yerel / uzak / sahte, seslendirme sağlayıcısı, yayın modu. Kalıcı kullanımda hoca kendi modelini bağlamak isterse yalnızca bu dosya ve ilgili `.env` değerleri değişir.

## Örnek dosyalar hakkında

| Dosya | Nasıl üretildi |
|---|---|
| `sahneler/sahne-1.mp4` | **Gerçek:** Wan2.2-TI2V-5B, ekip liderinin bilgisayarında (704×1280, 24 fps, 5 sn) |
| `sahneler/sahne-2.mp4` | **Gerçek:** `sahne-2.js`, Docker'da Chromium (yazılımla çizim) ile kare kare render edildi (1080×1920, 30 fps) |
| `sahneler/sahne-3.png` | Yer tutucu görsel (yapay zekâ ile üretilmedi) |
| `ses/anlatim.mp3` + `anlatim.json` | **Gerçek:** edge-tts, `tr-TR-EmelNeural`, kelime zamanlamalarıyla |
| `son-video.mp4` | Üç sahne ve ses FFmpeg ile birleştirildi (1080×1920, 30 fps, H.264/AAC, 16,3 sn). Altyazı ve ekran yazıları **içermez**; bunlar kurgu aracının işidir |
| `senaryo-hatali.json` | Doğrulama ajanını test etmek için kasıtlı bilimsel hata içerir (sahne 2: dişli oranı ters) |
