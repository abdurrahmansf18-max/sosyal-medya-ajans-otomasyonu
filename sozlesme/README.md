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
docker run --rm -v "$PWD:/w" -w /w python:3.12-slim sh -c "pip install -q 'jsonschema[format-nongpl]' && python sozlesme/dogrula.py"

# Kendi ürettiğin bir dosyayı doğrula
docker run --rm -v "$PWD:/w" -w /w python:3.12-slim sh -c "pip install -q 'jsonschema[format-nongpl]' && python sozlesme/dogrula.py senaryo yol/senaryo.json"
```

Çıkış kodu 0 ise geçerli, 1 ise hata vardır. `.jsonl` uzantılı dosyalarda (ör. `olaylar.jsonl`) her satır ayrı doğrulanır. Kabul testlerinde "şemaya uygun" ifadesi bu komutun 0 döndürmesi demektir. `jsonschema[format-nongpl]` kurulumu biçim denetimini (ör. `uri`, `date-time`) de açar; yalnızca `jsonschema` kurulursa biçimler denetlenmez.

## Ortak kurallar

- **Yol kuralı:** `veri/` ile başlayan yollar (ör. `calistirma_klasoru`, `onay_listesi_dosyasi`, istatistikteki `cikti_dosyasi`) çalışma dizinine (`/app`) görelidir. Diğer bütün dosya yolları (ör. `cikti_dosyasi`, `dosya`, `video_dosyasi`, `sahne_kodu_dosyasi`, `ses_dosyasi`) ilgili çalıştırma klasörüne görelidir (ör. `sahneler/sahne-1.mp4`).
- Zamanlar ISO 8601 biçimindedir (UTC, ör. `2026-12-04T07:00:00Z`). Süreler saniye cinsindendir.
- Alan adları Türkçe ve ASCII'dir (ör. `seslendirme_metni`). Metin içerikleri Türkçedir; görsel ve video modelleri için istemler İngilizcedir (`istem_en`).
- Gizli bilgiler hiçbir JSON'da bulunmaz; yalnızca `.env` içindedir.
- JSON dosyaları atomik yazılır: önce aynı klasörde geçici dosyaya yazılır, sonra yeniden adlandırılır. Böylece panel yarım yazılmış dosya okumaz.
- **İstisna, `ayarlar.json`:** Tek dosya olarak bağlandığı için yeniden adlandırma ile yazılamaz. Tek yazıcısı paneldir; yeni içerik şemaya göre doğrulandıktan sonra dosyanın üzerine tek seferde yazılır.
- **Birden çok yazıcısı olan dosya, `veri/onay-listesi.json`:** Orkestratör, panel ve `instagram-yayinla` yazar. Yazmadan önce `veri/onay-listesi.kilit` klasörü oluşturularak kilit alınır (klasör oluşturma atomiktir; varsa kısa aralıklarla yeniden denenir, 30 sn'den eski kilit bayat sayılıp kaldırılır). Kilit alınınca dosya **yeniden okunur**, yalnızca ilgili kaydın kendi alanları değiştirilir, atomik yazılır ve kilit klasörü silinir.

## Veri klasörü

Bütün servisler depo kökündeki aynı `veri/` klasörünü paylaşır (doğrudan klasör bağlama; depoya girmez):

```text
veri/
├── onay-listesi.json                  onay-listesi
├── hafiza/konu-gecmisi.json           konu-gecmisi (ajans hafızası; orkestratör yazar, her çalıştırmanın başında onay-listesi'ndeki durumlarla eşitler)
├── hafiza/hoca-tercihleri.md          serbest metin (orkestratör onay ve ret notlarından çıkarır; konu ve senaryo ajanları okur)
├── istatistik/<tarih>.json            istatistik
├── analiz/<tarih>.json                analiz-raporu
└── calistirmalar/<calistirma_id>/     ör. 2026-12-04-1
    ├── durum.json                     calistirma-durumu   (çalıştırıcı oluşturur, orkestratör günceller, panel okur)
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
    ├── paylasim-metni.json            paylasim-metni (yayın ajanı; onaya sunmadan önce)
    ├── istekler/instagram-yayinla.json instagram-yayinla-istegi (yalnızca `yayin` çalıştırmalarında)
    └── yayin.json                     yayin-sonucu (yalnızca başarılı yayında)
```

`calistirma_id` biçimi: `YYYY-AA-GG-<sıra>` (ör. `2026-12-04-1`). `video_id` biçimi: `v-<calistirma_id>`.

## Akış ve dosyalar

| Adım | Kim | Okur | Yazar |
|---|---|---|---|
| Konu | konu ajanı | `hafiza/konu-gecmisi.json`, `hafiza/hoca-tercihleri.md`, `onay-listesi.json` (karar ve ret notları), son `analiz/*.json` | `konu.json` |
| Senaryo | senaryo ajanı | `konu.json`, `hafiza/hoca-tercihleri.md` | `senaryo.json` |
| Doğrulama | doğrulama ajanı | `senaryo.json` | `dogrulama-<tur>.json` (reddedilirse senaryo yeniden yazılır) |
| Sahne planı | video yönetmeni | `senaryo.json` | `sahne-plani.json`, `istekler/*.json` (`istekler/kurgu.json` içinde `altyazi.kelimeler` henüz boş liste `[]`) |
| Three.js kodu | Three.js ajanı | sahne bilgisi | `sahneler/sahne-<n>.js` |
| Üretim | threejs-render, wan-uret, gorsel-uret | `istekler/sahne-<n>.json` | `sahneler/sahne-<n>.*` ve sonucu |
| Seslendirme | seslendir | `istekler/seslendirme.json` | `ses/anlatim.mp3`, `ses/anlatim.json` |
| Altyazı aktarımı | orkestratör | `ses/anlatim.json` | `istekler/kurgu.json` → `altyazi.kelimeler` (seslendirme bitince, kurgudan önce) |
| Kurgu | kurgu | `istekler/kurgu.json` | `son-video.mp4`, `son-video.json` |
| Paylaşım metni | yayın ajanı | `senaryo.json`, `sahne-plani.json` | `paylasim-metni.json` (onaya sunmadan önce) |
| Onaya sunma | orkestratör | `son-video.json`, `paylasim-metni.json` | `onay-listesi.json`'a `durum: bekliyor` kaydı (son açıklama ve etiketlerle) |
| Onay / ret | panel (hoca) | `onay-listesi.json` | aynı kayda `durum` ve `karar` |
| Yayın | yayın ajanı (`istekler/instagram-yayinla.json` yazar ve işi başlatır) + instagram-yayinla (sonucu yazar) | `onay-listesi.json` | kayda `durum: yayinlandi` ve `yayin` (ya da `yayin_hatasi` ve `hata`); `yayin.json` |
| Analiz | istatistik-al + analiz ajanı | `onay-listesi.json` (yayınlananlar) | `istatistik/*.json`, `analiz/*.json` |

**Onay kuralı:** `instagram-yayinla`, `onay-listesi.json` içinde durumu `onaylandi` ya da `yayin_hatasi` (daha önce onaylanmış, yayını hata almış; yeniden deneme) olmayan videoyu `ONAY_YOK` hatasıyla reddeder ve bu durumda **onay listesini değiştirmez**. Bu kontrol kodla yapılır. `yayin_hatasi` yalnızca onay kontrolünden geçmiş bir yayının başarısız olmasıyla yazılır.

**Test onayı:** Ekibin test hesabına yapılan test yayınlarında onayı ekip lideri verir ve kayda `karar_veren: "lider-test"` yazılır. Hocanın kullanacağı asıl hesapta yalnızca hocanın onayı geçerlidir.

**Yayın kaydını kim yazar:** Yayın ajanı (MD) açıklama ve etiketleri **onaya sunmadan önce** son hâline getirir; orkestratör onay kaydını bu son metinle oluşturur ve hoca bu metni onaylar. **Onaydan sonra `aciklama_metni` ve `etiketler` değiştirilmez.** Yayın çalıştırmasında yayın ajanı yalnızca kaydın durumunun `onaylandi` veya `yayin_hatasi` olduğunu kontrol edip `instagram-yayinla` işini başlatır; `onay-listesi.json`'a yazmaz. Yayın sonucunu **araç** yazar: başarılıysa kayda `durum: yayinlandi` ve `yayin`, hata olursa `durum: yayin_hatasi` ve `hata`; ayrıca çalıştırma klasörüne `yayin.json` (`yayin-sonucu`). Yapay zekâ ile üretilmiş görüntü içeren videolar Instagram'a yapay zekâ etiketiyle gönderilir: araç, videonun çalıştırma klasöründeki `sahne-plani.json` içinde `arac` değeri `wan-uret` veya `gorsel-uret` olan bir sahne varsa etiketi ekler (Instagram API parametresi `is_ai_generated`; adı aracın raporunda resmî belgeden doğrulanır). `yayin.json` yalnızca başarılı yayında yazılır. Hata olursa kayda `durum: yayin_hatasi` ve `hata` (zorunlu) yazılır; başarılı bir yeniden denemede `hata` alanı kaldırılır.

**Yayın modu:** `instagram-yayinla` ve `istatistik-al` modu `ayarlar.json` → `instagram.yayin_modu` değerinden alır. İstekteki `yayin_modu` alanı yalnızca araç testleri içindir ve ayarı geçersiz kılar; orkestratör ve yayın ajanı bu alanı **yazmaz**. Aynı şekilde `wan-uret` ve `gorsel-uret` isteklerindeki `mod` alanını da orkestratör ve alt ajanlar yazmaz; model seçimi yalnızca `ayarlar.json`'dan gelir.

**Analiz çalıştırması:** Orkestratör, onay listesinde `yayinlandi` olan kayıtların (gerçek modda `sahte-` ile başlayan kimlikler hariç) `yayin.medya_id` değerleriyle `istatistik-al` isteğini (`cikti_dosyasi: veri/istatistik/<tarih>.json`) hazırlayıp başlatır; analiz ajanı sonucu yorumlar ve `veri/analiz/<tarih>.json` yazar. Hiç uygun kayıt yoksa `istatistik-al` çağrılmaz, `analiz` adımı `atlandi` olur.

## Araçların ortak HTTP API'si

Her araç kendi konteynerinde **8000** portunda çalışan bir HTTP servisidir. Docker ağı içindeki adresler `ayarlar.json` içindedir. Bütün araçlar `veri/` klasörünü aynı yolda görür.

| Uç nokta | Açıklama | Şema |
|---|---|---|
| `GET /saglik` | Araç ayakta mı, hangi modda? | `saglik` |
| `POST /isler` | İş başlatır; gövde aracın istek şemasıdır. HTTP 202 döner | istek → `is-baslatildi` |
| `GET /isler/{is_id}` | İşin durumu, ilerlemesi ve bittiyse sonucu | `is-durumu` (`sonuc`, aracın sonuç şemasına uyar) |

| Araç | İstek şeması | Sonuç şeması | Sonuç dosyası (iş sonucunun ayrıca yazıldığı yer) |
|---|---|---|---|
| threejs-render | `threejs-render-istegi` | `video-sonucu` | `cikti_dosyasi` sonuna `.json` eklenerek (ör. `sahneler/sahne-2.mp4.json`) |
| wan-uret | `wan-uret-istegi` | `video-sonucu` | `cikti_dosyasi` sonuna `.json` eklenerek (ör. `sahneler/sahne-1.mp4.json`) |
| gorsel-uret | `gorsel-uret-istegi` | `gorsel-sonucu` | `cikti_dosyasi` sonuna `.json` eklenerek (ör. `sahneler/sahne-3.png.json`) |
| seslendir | `seslendir-istegi` | `ses-sonucu` | `cikti_dosyasi` uzantısı `.json` ile değiştirilerek (ör. `ses/anlatim.json`) |
| kurgu | `kurgu-istegi` | `son-video` | `cikti_dosyasi` uzantısı `.json` ile değiştirilerek (ör. `son-video.json`) |
| instagram-yayinla | `instagram-yayinla-istegi` | `yayin-sonucu` | `<calistirma_klasoru>/yayin.json` (videonun çalıştırma klasörü) |
| istatistik-al | `istatistik-al-istegi` | `istatistik` | istekte `cikti_dosyasi` varsa oraya |

**Uzun işler:** Her iş hemen `is_id` döner; sonuç `GET /isler/{is_id}` ile sorgulanır (ör. wan-uret yaklaşık 25 dk sürebilir). Hata durumunda `durum: hata` ve `hata.kod` / `hata.mesaj` döner.

**Sahte mod:** Ağır modelli ve dış servisli araçlar (`wan-uret`, `gorsel-uret`, `seslendir`, `instagram-yayinla`, `istatistik-al`) `sahte` modunu destekler. `wan-uret`, `gorsel-uret` ve `seslendir` için aşağıdaki kopyalama kuralı geçerlidir; `instagram-yayinla` ve `istatistik-al` sahte çıktılarını aşağıda yazılı kurala göre kendileri üretir. `instagram-yayinla` ve `istatistik-al` modu `ayarlar.json` → `instagram.yayin_modu` değerinden alır; `istatistik-al` sahte modda, istekteki **her medya kimliği için** `ornekler/istatistik.json` içindeki ilk gönderinin sayısal değerlerini o kimlikle döner (`toplama_zamani` o anki zamandır). Bu modda model veya dış servis çağrılmaz; `ornekler/calistirma/2026-12-04-1/` içindeki örnek dosya çıktı olarak kopyalanır ve sonuçta sahtelik şöyle gösterilir: `wan-uret`, `gorsel-uret` → `uretici: "sahte"`; `seslendir` → `saglayici: "sahte"`; `instagram-yayinla` → `yayin_modu: "sahte"`; `istatistik-al` sonucunda (şemada) işaret alanı yoktur, sahte mod `/saglik` → `mod: "sahte"` ile görülür. `instagram-yayinla` sahte modda Instagram'a istek göndermez: sonuçta `medya_id: "sahte-<video_id>"`, `permalink` yok ve `yayin_modu: "sahte"`; onay kaydı yine `yayinlandi` olur ve `yayin.json` yazılır. Ekip üyeleri ağır modelleri kendi bilgisayarlarında çalıştırmadan bu modla test eder.

## Panel ↔ orkestratör çalıştırıcısı

Orkestratör konteynerinde Claude Code'u başlatan küçük bir çalıştırıcı servisi bulunur (`ayarlar.json` → `servisler.orkestrator`).

| Uç nokta | Açıklama | Şema |
|---|---|---|
| `POST /calistir` | İçerik, yayın veya analiz çalıştırması başlatır (HTTP 202) | `calistir-istegi` → `calistir-yaniti` |
| `GET /calistirmalar` | Çalıştırmaların listesi | `calistirma-durumu` dizisi |
| `GET /calistirmalar/{id}` | Bir çalıştırmanın durumu | `calistirma-durumu` |
| `GET /calistirmalar/{id}/olaylar` | Canlı olay akışı (Server-Sent Events; her olay bir satır) | `olay` |

- **Olay akışı biçimi (SSE):** Her mesaj `data: <olay JSON'u, tek satır>` biçimindedir; `event:` alanı kullanılmaz. Bağlanınca `olaylar.jsonl` içindeki geçmiş olaylar baştan gönderilir, sonra yeni olaylar geldikçe gönderilir; `tur: bitis` olayından sonra akış kapanır.
- **Bilinmeyen çalıştırma kimliği:** HTTP 404 ve `{"kod": "CALISTIRMA_BULUNAMADI", "mesaj": "..."}`. Şemaya uymayan `POST /calistir` gövdesi: HTTP 422 ve `GECERSIZ_ISTEK`.
- **Her çalıştırma kendi klasörünü açar:** `icerik`, `yayin` ve `analiz` çalıştırmalarının her biri `veri/calistirmalar/<calistirma_id>/` altında kendi `durum.json` ve `olaylar.jsonl` dosyalarına sahiptir. Yayın çalıştırmasının `durum.json`'u ilgili `video_id`'yi taşır.
- **Başlangıç adımları:** Çalıştırıcı `adimlar` listesini türe göre oluşturur: `icerik` → `konu`, `senaryo`, `dogrulama`, `sahne_plani`, `uretim` (Three.js sahne kodu dahil), `seslendirme`, `kurgu`, `onaya_sunma` (paylaşım metni dahil); `yayin` → `yayin`; `analiz` → `analiz`.
- **Tek giriş noktası:** Panel, zamanlayıcı ve terminalden tek komut, çalıştırmaları her zaman çalıştırıcı üzerinden başlatır (terminal komutu çalıştırıcıyı çağırır). `calistirma_id` (`YYYY-AA-GG-<sıra>`) çalıştırıcı tarafından kilitle atomik üretilir; aynı anda iki başlatmada aynı kimlik verilmez.
- **`not` alanı:** `POST /calistir` isteğindeki `not`, `olaylar.jsonl`'nin ilk (`baslangic`) olayının mesajına eklenir.
- **Çökme:** Claude Code süreci nasıl biterse bitsin çalıştırıcı son olayı yazar (`tur: bitis`; hata varsa önce `tur: hata`), böylece olay akışı her zaman kapanır.
- **Dosya sahipliği:** Çalıştırıcı, Claude Code'u başlatmadan önce `durum.json`'u oluşturur (`durum: calisiyor`, adımlar `bekliyor`) ve `olaylar.jsonl`'nin **tek yazıcısıdır** (Claude Code'un `stream-json` çıktısından üretir). Çalıştırma sırasında `durum.json`'u orkestratör (Claude Code) günceller. Claude Code süreci bitip `durum` hâlâ `calisiyor` ise çalıştırıcı `durum: hata` yazar.

Panel, çalıştırıcı hazır olmadan da geliştirilebilir: Örnek çalıştırma klasöründeki `durum.json` ve `olaylar.jsonl` dosyaları okunarak aynı ekranlar test edilir.

Onay ve ret kararlarını panel doğrudan `veri/onay-listesi.json`'a yazar. Onaylanan (`onaylandi`) veya yayını hata almış (`yayin_hatasi`) bir video için yayını başlatmak ya da yeniden denemek üzere `POST /calistir` ile `{"tur": "yayin", "video_id": "..."}` gönderir.

Panel testinde kullanılan sahte çalıştırıcının servis adı `orkestrator` olamaz (ör. `sahte-calistirici`); test ayar kopyasında `servisler.orkestrator` bu servise yönlendirilir.

## Çalışma ortamı

- **Compose düzeni:** Her bileşenin kendi `compose.yml` dosyası vardır (`orkestrator/`, `panel/`, `araclar/<arac>/`). Kökteki `docker-compose.yml` bunları `include` eder. Herkes yalnızca kendi bileşeninin `compose.yml` dosyasını değiştirir; kökteki dosya değiştirilmez.
- **Servis adı:** Bileşenin klasör adıdır (ör. `wan-uret`); konteyner içi port **8000** (panel: 3000). Adresler `ayarlar.json` → `servisler` içindedir.
- **Veri klasörü:** Depo kökündeki `veri/` klasörü her konteynerde **`/app/veri`** olarak bağlanır ve çalışma dizini **`/app`**'tir. Böylece `veri/calistirmalar/...` yolları doğrudan çözülür.
- **Ayarlar:** Depo kökündeki `ayarlar.json` (şema: `ayarlar`) her konteynerde **`/app/ayarlar.json`** olarak bağlanır; yolu `AYARLAR_DOSYASI` ortam değişkeniyle de verilir (varsayılan `/app/ayarlar.json`). Araçlar salt okunur bağlar; panel ayarlar ekranı için yazılabilir bağlar.
- **Örnekler:** Testlerde `sozlesme/ornekler/` salt okunur kullanılır; örnek çalıştırma klasörü test için `veri/calistirmalar/` altına kopyalanır. Sahte modu olan araçlar depodaki `sozlesme/` klasörünü konteynerde **`/app/sozlesme`** olarak salt okunur bağlar ve sahte çıktıları oradan kopyalar.
- **Test ayarları:** Testlerde mod değiştirmek için kökteki `ayarlar.json` değiştirilmez; test kopyası `veri/ayarlar.test.json` olarak konur (`veri/` zaten bağlı ve depoya girmez) ve `AYARLAR_DOSYASI=/app/veri/ayarlar.test.json` ile verilir. Ayrı bir bağlama tanımlanmaz. Bunun çalışması için her bileşenin `compose.yml` dosyası `environment` altında `AYARLAR_DOSYASI: ${AYARLAR_DOSYASI:-/app/ayarlar.json}` satırını içerir; değişken sabit bir değerle yazılmaz. Böylece test kopyası komut satırından (`AYARLAR_DOSYASI=/app/veri/ayarlar.test.json docker compose up <servis>`) veya kökteki `.env` dosyasından geçirilir; verilmezse `/app/ayarlar.json` kullanılır.
- **Ayarların okunması:** Araçlar ve orkestratör `ayarlar.json`'u önbelleğe almaz; her işte ve `/saglik` isteğinde yeniden okur. Böylece panelden yapılan değişiklik yeniden başlatma gerektirmez.
- **Orkestratör istisnası:** Orkestratör konteynerinde `ajans/` klasörü **`/app`** olarak bağlanır (Claude Code `CLAUDE.md` ve `.claude/agents/` dosyalarını çalışma dizininden yükler); `veri/`, `ayarlar.json` ve `sozlesme/` bunun içine (`/app/veri`, `/app/ayarlar.json`, `/app/sozlesme`) bağlanır.
- **Göreli yollar:** `include` edilen her `compose.yml` dosyasında göreli yollar o dosyanın kendi klasörüne göre çözülür. Araçlarda (`araclar/<arac>/compose.yml`): `env_file: ../../.env`, `../../veri:/app/veri`, `../../ayarlar.json:/app/ayarlar.json:ro`, `../../sozlesme:/app/sozlesme:ro`. Panel ve orkestratörde (`panel/compose.yml`, `orkestrator/compose.yml`) `../` ile başlar.
- **Anahtarlar:** `.env` dosyasından ortam değişkeni olarak verilir (`env_file`); adları `.env.example`'dadır. Yeni bir ad gerekiyorsa yalnızca kendi aracının başlık yorumunun altına eklenir (paralel PR'larda çakışmayı önler).
- **Bileşene özel ayarlar:** `ayarlar.json` şeması yalnızca ortak seçimleri tutar. Bileşene özel, gizli olmayan ayarlar (ör. Hugging Face Space adı, uzak görsel sağlayıcısının seçimi) bileşenin kendi `compose.yml` dosyasında ortam değişkeni olarak verilir. `ayarlar` şemasının değişmesi gerekirse issue üzerinden ekip liderine sorulur.
- **Kullanıcı kimliği:** Bütün konteynerler ana bilgisayardaki kullanıcıyla aynı UID/GID ile çalışır (`user: "${UID:-1000}:${GID:-1000}"`), böylece `veri/` altındaki dosyaları hem araçlar hem panel yazabilir. `UID` ve `GID` kökteki `.env` dosyasında tanımlanır (`id -u`, `id -g` değerleri); bash bu değişkenleri dışa aktarmadığı için `.env` gereklidir. `veri/` klasörü kurulumda (README) kullanıcı tarafından oluşturulur.
- **Ekran kartı:** Ekran kartını zorunlu olarak yalnızca ağır modelli araçlar (`wan-uret`, `gorsel-uret`) yerel modda ister (`threejs-render` isteğe bağlı kullanır, yoksa yazılımla çizer); ekran kartı olmayan bilgisayarda bu araçlar `sahte` ve `uzak` modlarda yine başlayabilmelidir. İki araç da yerel moddayken aynı ekran kartını paylaşır: Orkestratör yerel moddaki `wan-uret` ve `gorsel-uret` işlerini **aynı anda başlatmaz**; birinin işi bittikten (`tamamlandi` veya `hata`) sonra diğerinin işini başlatır. Uzak ve sahte modda bu sınır yoktur.

## Ortak HTTP hata kuralları

| Durum | Yanıt |
|---|---|
| İstek gövdesi şemaya uymuyor | HTTP **422**, gövde `{"kod": "GECERSIZ_ISTEK", "mesaj": "..."}`; iş oluşturulmaz |
| Bilinmeyen `is_id` | HTTP **404**, gövde `{"kod": "IS_BULUNAMADI", "mesaj": "..."}` |
| İş çalışırken hata | İş `durum: "hata"` ve `hata.kod` / `hata.mesaj` ile biter (`is-durumu`) |

Her araç kendi hata kodlarını README'sinde listeler. Ağır modelli araçlarda (`wan-uret`, `gorsel-uret`) **mod ne olursa olsun** aynı anda tek iş çalışır; diğerleri `bekliyor` durumunda sıra bekler.

**`/saglik` → `mod` değeri:** `wan-uret` ve `gorsel-uret` etkin modu yazar (`yerel`, `uzak`, `sahte`). Diğer araçlar sahte moddaysa `sahte`, değilse `yok` yazar.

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
| `istekler/kurgu.json` | Altyazı kelimeleri doldurulmuş, yani orkestratörün aktarımından **sonraki** hâli; video yönetmeni bu alanı boş liste (`[]`) olarak yazar |
| `onay-listesi.json` | Beş kayıt: `bekliyor`, `onaylandi`, `reddedildi`, `yayinlandi`, `yayin_hatasi`. `2026-12-04-1` dışındaki kayıtların çalıştırma klasörleri örneklerde yoktur |
| `paylasim-metni.json`, `hoca-tercihleri.md` | Yayın ajanının çıktısı ve ajans hafızasındaki hoca tercihleri örneği |
| `yayin-calistirmasi/2026-12-04-2/` | Bir `yayin` çalıştırmasında yayın ajanının yazdığı istek |
| Yayın örnekleri (`calistir-istegi-yayin.json`, `instagram-yayinla-istegi.json`, `yayin-calistirmasi/`, `yayin-sonucu.json`) | `v-2026-12-04-1` hoca tarafından **onaylandıktan sonraki** anı gösterir. `onay-listesi.json` ise aynı videonun onaydan **önceki** anını (`bekliyor`) gösterir; bu iki dosya birlikte kullanıldığında yayın `ONAY_YOK` ile reddedilmelidir. Onaylı yayın testinde onay listesinin test kopyasında bu kayıt `durum: onaylandi` ve geçerli bir `karar` nesnesiyle hazırlanır |
