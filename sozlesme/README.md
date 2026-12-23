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
- Gizli bilgiler hiçbir JSON'da bulunmaz; yalnızca `.env` içindedir. Panelden bağlanan hesapların anahtarları `gizli/.env` dosyasındadır (`gizli/README.md`).
- JSON dosyaları atomik yazılır: önce aynı klasörde geçici dosyaya yazılır, sonra yeniden adlandırılır. Böylece panel yarım yazılmış dosya okumaz.
- **İstisna, `ayarlar.json`:** Tek dosya olarak bağlandığı için yeniden adlandırma ile yazılamaz. İki yazıcısı vardır: panel (Ayarlar ekranı) ve çalıştırıcı (kullanıcının konuşmada istediği veya panelde onayladığı değişiklik). İkisi de `veri/ayarlar.kilit` kilidini alır, dosyayı yeniden okur, yeni içeriği şemaya göre doğrular ve üzerine tek seferde yazar. Panel yalnızca ekranda değiştirilen alanları yazar; ekran açıkken başka yerden değişen alanlar korunur.
- **Birden çok yazıcısı olan dosya, `veri/onay-listesi.json`:** Orkestratör, panel ve `instagram-yayinla` yazar. Yazmadan önce `veri/onay-listesi.kilit` klasörü oluşturularak kilit alınır (klasör oluşturma atomiktir; varsa kısa aralıklarla yeniden denenir, 30 sn'den eski kilit bayat sayılıp kaldırılır). Kilit alınınca dosya **yeniden okunur**, yalnızca ilgili kaydın kendi alanları değiştirilir, atomik yazılır ve kilit klasörü silinir.

## Veri klasörü

Bütün servisler depo kökündeki aynı `veri/` klasörünü paylaşır (doğrudan klasör bağlama; depoya girmez):

```text
veri/
├── onay-listesi.json                  onay-listesi
├── yayin-takvimi.json                 yayin-takvimi (otomatik paylaşımın gün ve saatleri; panel ve çalıştırıcı kilitle yazar; dosya yoksa kapalı)
├── yayin-takvimi-durumu.json          yayin-takvimi-durumu (en son işlenen paylaşım saati; tek yazıcısı çalıştırıcı)
├── uretim-takvimi.json                uretim-takvimi (otomatik üretim ve analiz saatleri; panel ve çalıştırıcı kilitle yazar; dosya yoksa varsayılan)
├── uretim-takvimi-durumu.json         uretim-takvimi-durumu (en son işlenen üretim ve analiz saati; tek yazıcısı çalıştırıcı)
├── oneriler.json                      oneriler (şefin ayar önerileri ve kullanıcının kararı; tek yazıcısı çalıştırıcı)
├── alanlar.json                       alanlar (kullanıcının içerik alanları, kart taslakları ve önceki sürümler; tek yazıcısı çalıştırıcı, alanlar.kilit)
├── alan-taslaklari/<alan_id>.json     alan-karti (şefin konuşmada yazdığı taslak; `ajans alan-taslak` ile çalıştırıcıya verilir)
├── kaynak-taslaklari/<ad>.md          kullanıcının konuşmada verdiği metin (şef yazar; `ajans kaynak-ekle --dosya` ile çalıştırıcıya verilir)
├── hafiza/                            yaşayan hafıza (şef yönetir; harita hafiza/README.md; eksik dosyalar ajans/hafiza-sablonu/'ndan oluşturulur)
├── hafiza/arsiv/                      kapanmış ve 90 günden eski hafıza kayıtları (çalıştırıcı taşır; dosya adları aynı)
│   ├── README.md                      yaşayan hafızanın haritası
│   ├── konu-gecmisi.json              konu-gecmisi (çalıştırıcı ve n8n akışları `ajans` uçlarıyla yazar; her içerik çalıştırmasının başında onay-listesi'ndeki durumlarla eşitlenir)
│   ├── kullanici-tercihleri.md        Markdown tablo: Tarih | Tercih | Dayanak | Durum | Etkilediği alanlar (şef yazar; konu, senaryo, video yönetmeni ve yayın ajanları okur)
│   ├── hedefler.md                    Markdown tablo: Tarih | Hedef | Kaynak | Geçerlilik | Durum (şef yazar; konu ajanı okur)
│   ├── ekip-talepleri.md              kullanıcının ana yapıyla ilgili istekleri (şef yazar, uygulamaz; ekip ele alır)
│   ├── kaynaklar/                     kullanıcının verdiği kaynaklar ve kaynak-indeksi.md (şef: konu listesi, örnek video, not)
│   │   ├── kaynaklar.json             kaynaklar (bilgi kaynakları: metin, PDF metni, bağlantı; tek yazıcısı çalıştırıcı, kaynaklar.kilit)
│   │   └── <alan_id>/<kaynak_id>.md   metin ve PDF kaynağının düz metni (çalıştırıcı yazar; ajanlar okur)
│   └── eski/                          biçimi değişen dosyaların taşıma öncesi kopyaları (çalıştırıcı)
├── istatistik/<tarih>.json            istatistik
├── analiz/<tarih>.json                analiz-raporu
├── sohbetler/<sohbet_id>/             şefle konuşma (ör. s-2026-12-05-1): sohbet.json (sohbet), mesajlar.jsonl (sohbet-mesaji), claude-akisi.jsonl, kayit-turu-akisi.jsonl
├── sohbetler/.claude/                 konuşmaların Claude Code oturum kayıtları (yeniden başlatmada --resume için; kullanılmayan 90 gün saklanır, settings.json)
└── calistirmalar/<calistirma_id>/     ör. 2026-12-04-1
    ├── ayarlar.json                   ayarlar (yalnızca bu videoya özel ayar seçildiyse; genel ayarın yerine geçer; çalıştırıcı yazar)
    ├── calistir-istegi.json           calistir-istegi     (çalıştırıcı yazar; yeniden başlatmada sıradaki iş bununla kuyruğa döner)
    ├── durum.json                     calistirma-durumu   (çalıştırıcı oluşturur, orkestratör günceller, panel okur)
    ├── olaylar.jsonl                  olay (satır başına bir olay; panel canlı gösterir)
    ├── konu.json                      konu                (konu ajanı)
    ├── kaynak-notu.json               kaynak-notu         (konu ajanı: videoda kullanılacak bilgiler ve kaynakları)
    ├── senaryo.json                   senaryo             (senaryo ajanı)
    ├── dogrulama-<tur>.json           dogrulama           (doğrulama ajanı)
    ├── sahne-plani.json               sahne-plani         (video yönetmeni)
    ├── istekler/sahne-<n>.json        threejs-render / wan-uret / gorsel-uret isteği
    ├── istekler/seslendirme.json      seslendir-istegi
    ├── istekler/kurgu.json            kurgu-istegi
    ├── istekler/uretim-ozeti.json     (çalıştırıcı yazar: sahne isteklerinin özeti; değişmeyen sahne yeniden üretilmez)
    ├── sahneler/sahne-<n>.js          Three.js sahne kodu (threejs-sahne.md)
    ├── sahneler/sahne-<n>.mp4|.png    araç çıktıları (+ aynı adla .json sonucu; kullanıcı açtıysa bitmiş videodan 30 gün sonra silinir, "Disk temizliği")
    ├── ses/anlatim.mp3 + anlatim.json ses-sonucu (kelime zamanlamaları)
    ├── son-video.mp4 + son-video.json son-video
    ├── kontrol-kareleri.jpg           videodan eşit aralıklı 12 kare (kurgu yazar; şefe genel bakış)
    ├── kontrol/sahne-<n>.jpg          sahnenin başı, ortası, sonu: üç büyük kare (kurgu yazar; şef sahne sahne inceler)
    ├── kalite-raporu.json             kalite-raporu (kurgu yazar: otomatik denetim; şef incelemesini `ajans kalite` ile ekler)
    ├── paylasim-metni.json            paylasim-metni (yayın ajanı; onaya sunmadan önce)
    ├── istekler/instagram-yayinla.json instagram-yayinla-istegi (yalnızca `yayin` çalıştırmalarında; n8n Yayın akışı yazar)
    ├── istekler/istatistik-al.json    istatistik-al-istegi (yalnızca `analiz` çalıştırmalarında; n8n İstatistik akışı yazar)
    ├── yayin-denemesi.json            yayin-denemesi (yalnızca gerçek modda; Instagram'a gönderilen son yayın isteği, çift paylaşımı önler)
    └── yayin.json                     yayin-sonucu (yalnızca başarılı yayında)
```

`calistirma_id` biçimi: `YYYY-AA-GG-<sıra>` (ör. `2026-12-04-1`). `video_id` biçimi: `v-<calistirma_id>`.

## Akış ve dosyalar

| Adım | Kim | Okur | Yazar |
|---|---|---|---|
| Konu | konu ajanı | `hafiza/konu-gecmisi.json`, `hafiza/hedefler.md`, `hafiza/kullanici-tercihleri.md`, `onay-listesi.json` (karar ve ret notları), son `analiz/*.json`, kullanıcının kaynakları (`hafiza/kaynaklar/`), kart siteleri | `konu.json`, `kaynak-notu.json` |
| Senaryo | senaryo ajanı | `konu.json`, `kaynak-notu.json`, `hafiza/kullanici-tercihleri.md` | `senaryo.json` |
| Doğrulama | doğrulama ajanı | `senaryo.json`, `kaynak-notu.json` | `dogrulama-<tur>.json` (reddedilirse senaryo yeniden yazılır) |
| Sahne planı | video yönetmeni | `senaryo.json`, `hafiza/kullanici-tercihleri.md` | `sahne-plani.json`, `istekler/*.json` (`istekler/kurgu.json` içinde `altyazi.kelimeler` henüz boş liste `[]`) |
| Three.js kodu | Three.js ajanı | sahne bilgisi | `sahneler/sahne-<n>.js` |
| Seslendirme | n8n "Üretim ve kurgu" akışı → seslendir | `istekler/seslendirme.json` | `ses/anlatim.mp3`, `ses/anlatim.json` |
| Üretim | n8n "Üretim ve kurgu" akışı → threejs-render, wan-uret, gorsel-uret | `istekler/sahne-<n>.json` | `sahneler/sahne-<n>.*` ve sonucu |
| Altyazı aktarımı | n8n "Üretim ve kurgu" akışı (çalıştırıcının defter ucuyla) | `ses/anlatim.json` | `istekler/kurgu.json` → `altyazi.kelimeler` (sahneler bitince, kurgudan önce) |
| Kurgu | n8n "Üretim ve kurgu" akışı → kurgu | `istekler/kurgu.json` | `son-video.mp4`, `son-video.json`, `kontrol-kareleri.jpg`, `kontrol/sahne-<n>.jpg`, `kalite-raporu.json` (otomatik denetim) |
| Kalite incelemesi | şef (`ajans kalite`) | `kalite-raporu.json`, `kontrol/sahne-<n>.jpg` | `kalite-raporu.json` → `sef_incelemesi` |
| Paylaşım metni | yayın ajanı | `senaryo.json`, `sahne-plani.json`, `hafiza/kullanici-tercihleri.md` | `paylasim-metni.json` (onaya sunmadan önce) |
| Onaya sunma | n8n "Onaya sunma" akışı (şef başlatır; defter uçlarıyla) | `son-video.json`, `paylasim-metni.json`, `kalite-raporu.json` (kalite kapısı) | `onay-listesi.json`'a `durum: bekliyor` kaydı (son açıklama ve etiketlerle) |
| Onay / ret | panel (kullanıcı) | `onay-listesi.json` | aynı kayda `durum` ve `karar` |
| Yayın | n8n "Yayın" akışı (onay kontrolü, `istekler/instagram-yayinla.json`, işi başlatır; Claude çalışmaz) + instagram-yayinla (sonucu yazar) | `onay-listesi.json` | kayda `durum: yayinlandi` ve `yayin` (ya da `yayin_hatasi` ve `hata`); `yayin.json` |
| Analiz | n8n "İstatistik" akışı → istatistik-al; sonra yalnızca analiz ajanı | `onay-listesi.json` (yayınlananlar) | `istekler/istatistik-al.json`, `istatistik/*.json`, `analiz/*.json` |

**Kalite denetimi:** Onaya yalnızca kalite kontrolünden geçen video gider. Kurgu aracı bitmiş videoyu Claude ve ekran kartı kullanmadan denetler (kenarda beyaz şerit, boş kare, sahne içinde ani sıçrama veya başa sarma; ses `yaziya-dok` ile yazıya dökülüp altyazı kelimeleriyle karşılaştırılır) ve `kalite-raporu.json` yazar (ayrıntı: `araclar/kurgu/README.md` → "Kalite denetimi"). Şef her sahnenin karelerine bakar ve kararını `ajans kalite <id> <gecti|kaldi> --not "..."` ile rapora `sef_incelemesi` olarak yazar; otomatik denetimde `hata` seviyesinde bulgu varken `gecti` yazılamaz. Kusurda en fazla bir düzeltme turu yapılır; kusur sürerse çalıştırma `KALITE_KONTROLU` ile `hata` biter ve panelde Hatalı görünür. **Kalite kapısı kodla uygulanır:** çalıştırıcı onay kaydını oluşturmadan önce raporun var olduğunu, `video_ozeti` alanının `son-video.mp4`'ün güncel SHA-256 özetiyle eşleştiğini, `hata` bulgusu olmadığını ve `sef_incelemesi.sonuc` değerinin `gecti` olduğunu denetler; biri tutmazsa `KALITE_KONTROLU` hatasıyla reddeder. Sahte modda üretilen çalıştırmalar (seslendirme veya bir sahne `sahte`) kapıdan muaftır. Bu kapı kullanıcı onayının yerine geçmez; yalnızca kusurlu videonun onay ekranına gelmesini önler.

**Onay kuralı:** `instagram-yayinla`, `onay-listesi.json` içinde durumu `onaylandi` ya da `yayin_hatasi` (daha önce onaylanmış, yayını hata almış; yeniden deneme) olmayan videoyu `ONAY_YOK` hatasıyla reddeder ve bu durumda **onay listesini değiştirmez**. Bu kontrol kodla yapılır. `yayin_hatasi` yalnızca onay kontrolünden geçmiş bir yayının başarısız olmasıyla yazılır.

**Hesap kuralı:** Onay kaydındaki `hesap`, videonun paylaşılabileceği Instagram hesabıdır (alan kartından gelir). Kayıtta `hesap` yoksa eski ve Bilim kayıtları (`icerik_alani` yok veya `bilim`) ana hesaba gider; başka alanın kaydı hiçbir hesaba gitmez. Şimdilik yalnızca ana hesap (`ana`) vardır. Çalıştırıcı (`POST /calistir`, `tur: yayin`) ve `instagram-yayinla` bu kaydı `HESAP_YOK` hatasıyla reddeder; yayın takvimi onu sıraya almaz.

**Test onayı:** Ekibin test hesabına yapılan test yayınlarında onayı ekip lideri verir ve kayda `karar_veren: "lider-test"` yazılır. Asıl hesapta yalnızca kullanıcının onayı geçerlidir.

**Yayın kaydını kim yazar:** Yayın ajanı (MD) açıklama ve etiketleri **onaya sunmadan önce** son hâline getirir; orkestratör onay kaydını bu son metinle oluşturur ve kullanıcı bu metni onaylar. **Onaydan sonra `aciklama_metni` ve `etiketler` değiştirilmez.** Yayın çalıştırmasında n8n "Yayın" akışı yalnızca kaydın durumunun `onaylandi` veya `yayin_hatasi` olduğunu kontrol edip `instagram-yayinla` işini başlatır; `onay-listesi.json`'a yazmaz. Yayın sonucunu **araç** yazar: başarılıysa kayda `durum: yayinlandi` ve `yayin`, hata olursa `durum: yayin_hatasi` ve `hata`; ayrıca çalıştırma klasörüne `yayin.json` (`yayin-sonucu`). Yapay zekâ ile üretilmiş görüntü içeren videolar Instagram'a yapay zekâ etiketiyle gönderilir: araç, videonun çalıştırma klasöründeki `sahne-plani.json` içinde `arac` değeri `wan-uret` veya `gorsel-uret` olan bir sahne varsa etiketi ekler (Instagram API parametresi `is_ai_generated`; adı aracın raporunda resmî belgeden doğrulanır). `yayin.json` yalnızca başarılı yayında yazılır. Hata olursa kayda `durum: yayin_hatasi` ve `hata` (zorunlu) yazılır; başarılı bir yeniden denemede `hata` alanı kaldırılır.

**Yayın modu:** `instagram-yayinla` ve `istatistik-al` modu `ayarlar.json` → `instagram.yayin_modu` değerinden alır. İstekteki `yayin_modu` alanı yalnızca araç testleri içindir ve ayarı geçersiz kılar; orkestratör, alt ajanlar ve n8n akışları bu alanı **yazmaz**. Aynı şekilde `wan-uret` ve `gorsel-uret` isteklerindeki `mod` alanını da yazmazlar; model seçimi yalnızca `ayarlar.json`'dan gelir.

**Analiz çalıştırması:** n8n "İstatistik" akışı, onay listesinde `yayinlandi` olan kayıtların (gerçek modda `sahte-` ile başlayan kimlikler hariç) `yayin.medya_id` değerleriyle `istatistik-al` isteğini (`istekler/istatistik-al.json`, `cikti_dosyasi: veri/istatistik/<tarih>.json`) hazırlayıp başlatır; ardından çalıştırıcı yalnızca analiz ajanını başlatır, ajan sonucu yorumlar ve `veri/analiz/<tarih>.json` yazar. Hiç uygun kayıt yoksa `istatistik-al` çağrılmaz, `analiz` adımı `atlandi` olur ve Claude başlatılmaz.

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

**İsteğe bağlı hesaplar:** `seslendir` (ElevenLabs) ve `wan-uret` (Higgsfield) kullanıcının kendi ücretli hesabıyla da çalışabilir. Bu iki araçta iki uç nokta daha vardır; anahtar hiçbir istekte veya yanıtta taşınmaz, servis onu `gizli/.env` ya da ortam değişkeninden okur:

| Uç nokta | Açıklama | Şema |
|---|---|---|
| `GET /baglanti` | Anahtar kayıtlı mı, nereden okunuyor, son dört karakteri | `baglanti` |
| `POST /baglanti/test` | Gövdesiz. Kayıtlı anahtarı gerçek serviste dener, üretim yapmaz. Başarısız test de HTTP 200 döner (`basarili: false`, `kod`, `mesaj`) | `baglanti-testi` |

**Ücretsiz seçeneğe dönüş:** Hesap bağlı değilse veya servis hata verirse iş hata almaz; `seslendir` ücretsiz sese (yerel `yazgi` istendiyse o, üretilemezse edge-tts'teki `emma`), `wan-uret` yerel modele döner. Sonuçta gerçekte kullanılan `saglayici` / `uretici` yazılır ve nedeni `yedek` alanında (`istenen`, `kod`, `mesaj`) bulunur; n8n bu mesajı canlı akışa ekler. Yerel model de çalışamazsa iş yerel modelin hatasıyla biter.

**Uzun işler:** Her iş hemen `is_id` döner; sonuç `GET /isler/{is_id}` ile sorgulanır (ör. wan-uret yaklaşık 25 dk sürebilir). Hata durumunda `durum: hata` ve `hata.kod` / `hata.mesaj` döner.

**Sahte mod:** Ağır modelli ve dış servisli araçlar (`wan-uret`, `gorsel-uret`, `seslendir`, `instagram-yayinla`, `istatistik-al`) `sahte` modunu destekler. `wan-uret`, `gorsel-uret` ve `seslendir` için aşağıdaki kopyalama kuralı geçerlidir; `instagram-yayinla` ve `istatistik-al` sahte çıktılarını aşağıda yazılı kurala göre kendileri üretir. `instagram-yayinla` ve `istatistik-al` modu `ayarlar.json` → `instagram.yayin_modu` değerinden alır; `istatistik-al` sahte modda, istekteki **her medya kimliği için** `ornekler/istatistik.json` içindeki ilk gönderinin sayısal değerlerini o kimlikle döner (`toplama_zamani` o anki zamandır). Bu modda model veya dış servis çağrılmaz; `ornekler/calistirma/2026-12-04-1/` içindeki örnek dosya çıktı olarak kopyalanır ve sonuçta sahtelik şöyle gösterilir: `wan-uret`, `gorsel-uret` → `uretici: "sahte"`; `seslendir` → `saglayici: "sahte"`; `instagram-yayinla` → `yayin_modu: "sahte"`; `istatistik-al` sonucunda (şemada) işaret alanı yoktur, sahte mod `/saglik` → `mod: "sahte"` ile görülür. `instagram-yayinla` sahte modda Instagram'a istek göndermez: sonuçta `medya_id: "sahte-<video_id>"`, `permalink` yok ve `yayin_modu: "sahte"`; onay kaydı yine `yayinlandi` olur ve `yayin.json` yazılır. Ekip üyeleri ağır modelleri kendi bilgisayarlarında çalıştırmadan bu modla test eder.

## Panel ↔ orkestratör çalıştırıcısı

Orkestratör konteynerinde Claude Code'u başlatan küçük bir çalıştırıcı servisi bulunur (`ayarlar.json` → `servisler.orkestrator`).

| Uç nokta | Açıklama | Şema |
|---|---|---|
| `POST /calistir` | İçerik, yayın veya analiz çalıştırması başlatır (HTTP 202) | `calistir-istegi` → `calistir-yaniti` |
| `GET /calistirmalar` | Çalıştırmaların listesi | `calistirma-durumu` dizisi |
| `GET /kuyruk` | Yürüyen ve sırada bekleyen çalıştırmalar, sırasıyla ("Çalıştırma kuyruğu") | `kuyruk` |
| `GET /claude-kota` | Claude aboneliğinin son okunan 5 saatlik ve haftalık kullanımı ("Claude kullanım kotası") | `claude-kota` |
| `GET /claude-hesap`, `PUT /claude-hesap` | Ajanların Claude aboneliği: anahtarın kaynağı; yeni hesabın anahtarını deneyip kaydetme ("Claude hesabı") | `claude-hesap` |
| `GET /calistirmalar/{id}` | Bir çalıştırmanın durumu | `calistirma-durumu` |
| `GET /calistirmalar/{id}/olaylar` | Canlı olay akışı (Server-Sent Events; her olay bir satır) | `olay` |
| `POST /oneriler/{oneri_id}/karar` | Kullanıcının şefin ayar önerisine kararı: `{"karar": "onay"}` uygular, `"ret"` uygulamaz ("Şefin ayar değiştirmesi"); öneri kaydı döner | — |
| `GET /yayin-plani` | Paylaşım takviminin sırası ve paylaşılamayan videolar ("Yayın takvimi") | `yayin-plani` |
| `GET /uretim-plani` | Bugünün üretim saatleri ve başlatılanlar, sıradaki saat ("Üretim takvimi") | `uretim-plani` |
| `GET /alanlar`, `POST /alanlar/...` | İçerik alanları, kart taslağı onayı, kapatma, önceki sürüme dönme ("İçerik alanları") | `alanlar`, `alan-karti` |
| `GET`/`POST /kaynaklar`, `DELETE /kaynaklar/{id}` | Kullanıcının kaynakları ("Kaynaklar ve kaynak notu") | `kaynaklar` |

- **Olay akışı biçimi (SSE):** Her mesaj `data: <olay JSON'u, tek satır>` biçimindedir; `event:` alanı kullanılmaz. Bağlanınca `olaylar.jsonl` içindeki geçmiş olaylar baştan gönderilir, sonra yeni olaylar geldikçe gönderilir; `tur: bitis` olayından sonra akış kapanır.
- **Bilinmeyen çalıştırma kimliği:** HTTP 404 ve `{"kod": "CALISTIRMA_BULUNAMADI", "mesaj": "..."}`. Şemaya uymayan `POST /calistir` gövdesi: HTTP 422 ve `GECERSIZ_ISTEK`.
- **Her çalıştırma kendi klasörünü açar:** `icerik`, `yayin` ve `analiz` çalıştırmalarının her biri `veri/calistirmalar/<calistirma_id>/` altında kendi `durum.json` ve `olaylar.jsonl` dosyalarına sahiptir. Yayın çalıştırmasının `durum.json`'u ilgili `video_id`'yi taşır.
- **Başlangıç adımları:** Çalıştırıcı `adimlar` listesini türe göre oluşturur: `icerik` → `konu`, `senaryo`, `dogrulama`, `sahne_plani` (Three.js sahne kodu dahil), `seslendirme`, `uretim`, `kurgu`, `onaya_sunma` (paylaşım metni dahil); `yayin` → `yayin`; `analiz` → `analiz`.
- **Tek giriş noktası:** Panel, n8n "Zamanlama" ve "Yayın takvimi" akışları ve terminalden tek komut, çalıştırmaları her zaman çalıştırıcı üzerinden başlatır (terminal komutu çalıştırıcıyı çağırır). `calistirma_id` (`YYYY-AA-GG-<sıra>`) çalıştırıcı tarafından kilitle atomik üretilir; aynı anda iki başlatmada aynı kimlik verilmez.
- **Sıra:** `icerik` ve `analiz` çalıştırmaları birbirini bekler (abonelik limiti ve tek ekran kartı). `yayin` çalıştırmaları yalnızca birbirini bekler; süren bir üretimi beklemez, çünkü ikisini de kullanmaz ve paylaşım saatinde yapılmalıdır. Ayrıntı: "Çalıştırma kuyruğu".
- **Videoya özel ayar:** `POST /calistir` isteğindeki `ayarlar` (yalnızca `icerik`), genel ayarı değiştirmeden yalnızca o çalıştırmaya uygulanır ("Videoya özel ayar").
- **`not` alanı:** `POST /calistir` isteğindeki `not`, `olaylar.jsonl`'nin ilk (`baslangic`) olayının mesajına eklenir.
- **Şefin kararları:** Şef beklenmedik durumlardaki her kararını (`yeniden-dene`, `geri-gonder`, `talep-kabul`, `talep-red`, `atla`, `bitir`) `ajans karar` ile yazar; çalıştırıcı bunu `tur: ajan_mesaji`, `ajan: orkestrator`, `veri.karar` (tür) ve talep kararlarında `veri.kimden` / `veri.kime` ile olay akışına ekler. Alt ajanların talep biçimi: `ajans/context/gorev-haritasi.md` → "Talepler".
- **Çökme:** Çalıştırma (Claude Code süreci veya n8n akışı) nasıl biterse bitsin çalıştırıcı son olayı yazar (`tur: bitis`; hata varsa önce `tur: hata`), böylece olay akışı her zaman kapanır.
- **Dosya sahipliği:** Çalıştırıcı, Claude Code'u başlatmadan önce `durum.json`'u oluşturur (önce `durum: sirada`, sırası gelince `calisiyor`; adımlar `bekliyor`) ve `olaylar.jsonl`'nin **tek yazıcısıdır** (Claude Code'un `stream-json` çıktısından ve n8n bildirimlerinden üretir). Çalıştırma sırasında `durum.json`'u şef (Claude Code) ve n8n akışları (çalıştırıcının defter uçlarıyla) günceller; ayrıntılar: "Orkestratör ↔ n8n". Çalıştırma bitip `durum` hâlâ `calisiyor` ise çalıştırıcı `durum: hata` yazar.

### Çalıştırma kuyruğu

Aynı anda birden çok çalıştırma istenebilir (panelden iki kez **Başlat**, şefe "iki video üret", üretim saati gelirken elle başlatma). Hiçbiri reddedilmez ve birbirine karışmaz: her biri kendi klasörünü ve kimliğini alır, aynı şeritte sırayla yürür.

- **Durum:** İş kuyruğa girince `durum.json` → `durum: sirada`, `siraya_alinma` (kuyruğa girdiği an). Sırası gelince çalıştırıcı `durum: calisiyor` yazar ve `baslangic`'ı o ana çeker; böylece süre, beklemeyi saymaz. Hiç beklemeyen işte `siraya_alinma` silinir. Olay akışında: ilk olay `baslangic` ("sıraya alındı" veya "başladı"), sırada bekleyen işte `uyari` (`veri.sira`: önündeki iş sayısı), başlarken `ajan_mesaji` ("Sıra geldi…", `veri.bekleme_sn`).
- **`POST /calistir` yanıtı** `sira` taşır: 0 hemen başladı, büyükse önündeki iş sayısı.
- **`GET /kuyruk`** (`kuyruk`): şerit şerit önce yürüyen (`sira: 0`), sonra sıradakiler (`sira: 1, 2…`), `not` ve `ozel_ayar` ile. `tahmini_baslama` / `tahmini_bitis`, aynı türdeki son 10 başarılı çalıştırmanın ortanca süresinden hesaplanır; ortancayı aşmış yürüyen iş için kalan süre en az 5 dk sayılır. Geçmiş yoksa tahmin verilmez.
- **Sınır:** Bir şeritte en çok 10 iş sırada bekler; fazlası 409 `KUYRUK_DOLU` (yanlışlıkla onlarca çalıştırma abonelik limitini tüketmesin).
- **Sıradan çıkarma:** `POST /calistirmalar/{id}/iptal` sıradaki işi başlatmadan kapatır (`hata.kod: KULLANICI_IPTAL`); arkasındakiler bir sıra öne geçer.
- **Yeniden başlatma:** Çalıştırıcı isteği `<calistirma_klasoru>/calistir-istegi.json`'a (`calistir-istegi`) yazar. Kapanıp açılınca `durum: sirada` olanlar `siraya_alinma` sırasıyla kuyruğa geri alınır ve n8n'e ulaşılana kadar (en çok `ACILIS_BEKLEMESI_SN`, varsayılan 600) bekletilir (`bekletiliyor: true`); böylece hepsi `N8N_ULASILAMIYOR` ile düşmez. İsteği okunamayan veya videoya özel seçimi artık geçersiz olan iş hata olarak kapatılır. O sırada yürüyen iş eskisi gibi hata olarak kapanır.
- **Şef:** Konuşmada `ajans calistir` yanıtındaki `sira`'yı kullanıcıya söyler; `ajans kuyruk` ile sırayı okur.
- **Claude kullanım sınırı:** Claude Code aboneliğin sınırına takılırsa (`stream-json`'da `rate_limit_event` → `status: rejected`, ya da `result` → `is_error` ile `api_error: usage_limit_reached` / HTTP 429 / "hit your … limit"), çalıştırıcı:
  - çalıştırmayı `hata.kod: CLAUDE_SINIRI` ile kapatır; `hata.mesaj` sade Türkçedir: "Claude kullanım sınırı doldu; 14:50'de açılıyor. Bu video 14:52'de kendiliğinden bir kez yeniden başlayacak." Açılış anı `resetsAt`'ten (saniye) ya da metindeki "resets 2:50pm"den okunur; okunamazsa 1 saat sonrası varsayılır.
  - şeridi sınır açılana kadar (artı `CLAUDE_SINIR_PAYI_SN`, varsayılan 120) bekletir: sıradaki işler aynı sınıra takılıp boşa düşmez. `GET /kuyruk` bu sürede `bekleme` (`neden: claude_siniri`, `serit`, `acilis`) taşır. O sırada başlatılan iş sıraya girer; `POST /calistir` yanıtı ve `durum.json` `en_erken_baslama` taşır.
  - işi **bir kez** yeniden dener: aynı istekle yeni bir çalıştırma açar (`durum.json` → `yeniden_deneme: {onceki, neden: claude_siniri}`, kuyruk öğesinde `onceki_calistirma`), sıranın başına koyar (ilk isteğin `siraya_alinma`'sıyla; yeniden başlatmada da önde kalır) ve sınır açılınca başlatır.
  - yeniden denemez: kullanıcının durdurduğu iş (`KULLANICI_IPTAL`), süre aşımı, zaten yeniden deneme olan iş, `video_id` almış (videosu çıkmış) iş ve `yayin` çalıştırması. Böylece aynı video iki kez üretilmez. Kullanıcı sıradaki yeniden denemeyi çıkarırsa yenisi açılmaz.

### Claude kullanım kotası

Claude aboneliğinin iki penceresi vardır: 5 saatlik ve haftalık. Claude Code `stream-json` akışına `rate_limit_event` yazar; `rate_limit_info.unifiedWindows` iki pencereyi de taşır (`five_hour`, `seven_day`; her birinde `utilization` 0-1, `resetsAt` saniye, `status`). Bu satır sınır dolmadan da gelir: oturum başında ve kullanım yüzdesi değiştikçe (Claude Code 2.1.314, gerçek kayıtlarda 274 olayın 273'ü `allowed`).

- **Çalıştırıcı** her Claude oturumunun (üretim, analiz, şefle sohbet, kayıt turu) satırlarına bakar ve son bilgiyi `veri/claude-kota.json`'a (`claude-kota`) atomik yazar; her pencerede daha yeni okunan kalır. Olayda zaman alanı yoktur: `okunma`, satırın çalıştırıcıya geldiği andır. `unifiedWindows` vermeyen sürümde yalnızca `rateLimitType`'ın adını verdiği pencere yazılır (`rejected` ise %100). Dosya yoksa (ilk kurulum) son 10 akış dosyasındaki son olay alınır; okunma anı olaydan önceki satırın `timestamp`'idir.
- **`GET /claude-kota`** bu kaydı döner; hiç okunmadıysa `{"pencereler": {}}`.
- **Bilgi eskir:** Claude çalışmadıkça yeni satır gelmez. Pencere içinde kullanım yalnızca artar; eski bir okuma "en az bu kadar kullanıldı" demektir. `yenilenme` geçtiyse o pencerenin değeri artık geçersizdir.
- Kota hesabın tümüne aittir: aynı hesaptaki başka Claude kullanımı da düşürür. Hesap kimliği, oturum kimliği ve e-posta yazılmaz.
- **Hesap değişince** ("Claude hesabı") kayıt sıfırlanır: `hesap_degisimi` yazılır, eski pencereler silinir, geçmiş akışlara bakılmaz; anahtar denemesinin okuduğu yeni hesabın kullanımı yazılır. `hesap_degisimi`'nden önce başlamış Claude süreçlerinin (eski hesapla süren üretim) sonraki satırları yazılmaz.

### Claude hesabı

Ajanlar tek bir Claude aboneliğiyle çalışır. Anahtar kurulumda kökteki `.env` → `CLAUDE_CODE_OAUTH_TOKEN`'dan gelir; kullanıcı panelden (**Ayarlar → Hesap Bağlantıları → Claude**) başka bir hesabın anahtarını girebilir. Birden çok hesap saklanmaz.

- **`GET /claude-hesap`** (`claude-hesap`): `kimlik_modu`, `kaynak` (`panel`, `kurulum`, `yok`), panelden girildiyse `degistirilme`, `deneniyor`. Anahtar ya da bir parçası hiçbir yanıtta, olayda veya günlükte yer almaz.
- **`PUT /claude-hesap`** `{"anahtar": "..."}`: Boşluk ve satır sonları atılır (terminalden bölünmüş kopyalama). Çalıştırıcı anahtarı en küçük istekle dener (`claude -p`, Haiku, araçsız, tek tur, boş klasörde, oturum saklanmadan; en çok 90 sn). Sonuç `result.is_error: false` ise ya da kullanım sınırı satırı geldiyse (sınır yalnızca giriş yapmış hesaba döner) anahtar `gizli/claude/hesap.json`'a (0600) atomik yazılır ve `claude-hesap` + `mesaj` (+ yeni hesabın sınırı doluysa `sinir_acilis`) döner. Sonraki her Claude süreci bu anahtarı kullanır; süren süreç eski anahtarla biter.
- **Hatalar:** `422 ANAHTAR_CALISMADI` (deneme başarısız; `mesaj` sade neden: geçersiz/süresi dolmuş, abonelik yok, Claude'a ulaşılamadı, zaman aşımı), `422 API_ANAHTARI` (`sk-ant-api…` verildi), `422 GECERSIZ_ANAHTAR` / `GECERSIZ_ISTEK`, `409 DENEME_SURUYOR` (aynı anda ikinci deneme), `409 API_MODU` (`CLAUDE_KIMLIK_MODU=api`), `500 HESAP_YAZILAMADI`. Hata durumunda kayıt değişmez, çalışan hesap bozulmaz.
- **Kuyruk:** Hesap değişince eski hesabın kullanım sınırı için bekleyen şerit ve işler beklemez (`durum.json` → `en_erken_baslama` silinir, olay akışına not düşülür). Yeni hesabın da sınırı doluysa üretim şeridi onun açılışını (+ `CLAUDE_SINIR_PAYI_SN`) bekler. Değişimden önce başlamış süreç sonradan eski hesabın sınırına takılırsa iş yeni hesapla beklemeden bir kez yeniden denenir.
- **Panel:** Değiştirme yalnızca panelin kendi sayfasından (`sec-fetch-site`) ve dış linkten gelmeyen istekle yapılır (dış linkte `403 YALNIZCA_YEREL`). Panel anahtarı saklamaz, yalnızca çalıştırıcıya iletir.

Panel, çalıştırıcı hazır olmadan da geliştirilebilir: Örnek çalıştırma klasöründeki `durum.json` ve `olaylar.jsonl` dosyaları okunarak aynı ekranlar test edilir.

Onay ve ret kararlarını panel doğrudan `veri/onay-listesi.json`'a yazar. Onaylanan (`onaylandi`) veya yayını hata almış (`yayin_hatasi`) bir video için yayını başlatmak ya da yeniden denemek üzere `POST /calistir` ile `{"tur": "yayin", "video_id": "..."}` gönderir.

### Yayın takvimi

Kullanıcı otomatik paylaşımın gün ve saatlerini panelde seçer (Ayarlar → Paylaşım Zamanlaması) veya şefe söyler ("Şefin ayar değiştirmesi"). Panel ve çalıştırıcı `veri/yayin-takvimi.json`'u `veri/yayin-takvimi.kilit` kilidiyle yazar; n8n "Yayın takvimi" akışı her dakika çalıştırıcıyı tetikler; neyin paylaşılacağına çalıştırıcı karar verir ve `yayin` çalıştırması başlatır.

- **Kapalıyken** (varsayılan; dosya yok veya `etkin: false`) onaylanan video panelde hemen yayınlanır. **Açıkken** onay yayını başlatmaz, video sıraya girer.
- **Sıra:** Yalnızca durumu `onaylandi` olan ve henüz hiç `yayin` çalıştırması olmayan videolar; önce onaylanan önce. Her paylaşım saatinde bir video. Saat geldikten sonra onaylanan video bir sonraki saate kalır.
- **Saatler** yerel saattir (`TZ`, Europe/Istanbul). Bilgisayar kapalıyken kaçan saat, 3 saat içinde açılırsa paylaşılır; daha geç açılırsa atlanır. Birden çok saat kaçtıysa yalnızca sonuncusu işlenir. Takvimin kaydedilmesinden önceki saatler işlenmez.
- **Aynı saat iki kez işlenmez:** Çalıştırıcı saati, yayını başlatmadan önce `yayin-takvimi-durumu.json`'a yazar.
- **Yeniden deneme** (takvim kapalıyken de): Geçici hatayla biten yayın 5, 20 ve 60 dk sonra kendiliğinden yeniden denenir (toplam 4 deneme; `PAYLASIM_SINIRI` en az 3 saat bekler). Anahtar, yetki veya eksik dosya gibi kendiliğinden düzelmeyecek hatalar ve 24 saatten eski hatalar otomatik denenmez. Kullanıcının durdurduğu yayın (`KULLANICI_IPTAL`) yeniden denenmez.
- **Bildirim:** `GET /yayin-plani` → `sorunlar` paylaşılamayan videoları, son hatayı ve varsa `sonraki_deneme` zamanını verir; panel her sayfada gösterir. `zamanlayici_calisiyor: false`, n8n akışının 5 dakikadır tetiklemediği anlamına gelir.
- **Çift paylaşım koruması** araçtadır: `instagram-yayinla` yayın isteğini göndermeden önce `yayin-denemesi.json`'a yazar; yeniden denemede önce gönderinin hesapta olup olmadığına bakar (`araclar/instagram-yayinla/README.md`).

### Üretim takvimi

Otomatik video üretiminin ve analizin saatleri `veri/uretim-takvimi.json`'dadır. Kullanıcı panelde (Ayarlar → Üretim Zamanlaması) veya şefe söyleyerek ("bugün 4 video olsun: 10, 13, 16, 20") değiştirir; panel ve çalıştırıcı dosyayı `veri/uretim-takvimi.kilit` kilidiyle yazar. n8n "Zamanlama" akışı her dakika `POST /n8n/uretim-takvimi/tetikle` ile çalıştırıcıyı tetikler; hangi saatte ne üretileceğine çalıştırıcı karar verir ve `icerik` / `analiz` çalıştırması başlatır.

- **Her saat bir videodur.** Bir günün saatleri: o tarihe özel liste (`gunler["2026-12-24"]`) > haftanın o gününe özel liste (`gunler["pazar"]`) > her günün listesi (`gunluk`). Boş liste o gün üretim yok demektir. Geçmiş tarihler yazılırken silinir.
- **Saate özel ayar ve not:** Bir saatin `ayarlar`ı yalnızca o videoya uygulanır ("Videoya özel ayar" ile aynı biçim ve denetim); `not` çalıştırmanın notuna eklenir (şef görür).
- **Dosya yoksa** varsayılan takvim geçerlidir: her gün 09:00, 14:30, 20:00; analiz 09:30, iki günde bir (eski Zamanlama akışının saatleri). `etkin: false` otomatik üretimi ve analizi durdurur; elle başlatma etkilenmez.
- **Kaçan saat:** Bilgisayar kapalıyken kaçan saat 3 saat içinde açılırsa üretilir; birden çok kaçtıysa yalnızca sonuncusu. Takvimin kaydedilmesinden önceki saatler işlenmez. İlk tetiklemede (durum dosyası yokken) geriye dönük üretim yapılmaz.
- **Aynı saat iki kez işlenmez:** Çalıştırıcı saati, çalıştırmayı başlatmadan önce `uretim-takvimi-durumu.json`'a yazar. Başlatılamayan saat (ör. saate özel ayar artık geçersiz) yeniden denenmez; `GET /uretim-plani` hatasıyla gösterir.
- **Analiz:** Son analizden bu yana `gun_araligi` gün geçtiyse `analiz.saat`te; analiz sürüyor veya sıradaysa ikincisi başlatılmaz.
- **Bildirim:** `GET /uretim-plani` → `zamanlayici_calisiyor: false`, n8n akışının 5 dakikadır tetiklemediği anlamına gelir.

Panel testinde kullanılan sahte çalıştırıcının servis adı `orkestrator` olamaz (ör. `sahte-calistirici`); test ayar kopyasında `servisler.orkestrator` bu servise yönlendirilir.

### Şefle konuşma

Kullanıcı (veya ekip) içerik ayrıntılarını şefle konuşarak yönetir: durum sorar, konu ve biçim isteklerini söyler (şef hafızaya işler, `ajans/context/README.md` → "İki katman"), istenirse çalıştırma başlatılır. Ana yapıyla ilgili istekler şefte uygulanmaz, `veri/hafiza/ekip-talepleri.md`'ye yazılır. **Onay ve yayın panelde kalır**; şef konuşmada video onaylamaz ve yayın başlatmaz.

| Uç nokta | Gövde / yanıt |
|---|---|
| `POST /sohbetler` | Yeni konuşma → HTTP 201, `sohbet` |
| `GET /sohbetler` | Konuşmalar (son mesaja göre yeniden eskiye), `sohbet` listesi |
| `GET /sohbetler/{sohbet_id}` | `{sohbet, mesajlar: [sohbet-mesaji]}`; bilinmeyen: HTTP 404 `SOHBET_BULUNAMADI` |
| `POST /sohbetler/{sohbet_id}/mesajlar` | `{metin}` (1–4000 karakter) → HTTP 202 `{sohbet_id, sira}` (`sira`: kullanıcının mesajının satır sırası). Şef önceki mesaja yanıt yazıyorsa HTTP 409 `SOHBET_MESGUL`; boş mesaj HTTP 422 `GECERSIZ_ISTEK` |
| `GET /sohbetler/{sohbet_id}/akis?sira=<n>` | Canlı akış (SSE, `data: <sohbet-mesaji>`): `n`. satırdan itibaren; bağlantı açık kalır, yeni mesajlar geldikçe gönderilir. Bir yanıtın sonu `tur: bitti` |

Kurallar:

- `mesajlar.jsonl` ve `sohbet.json`'un tek yazıcısı çalıştırıcıdır. Her yanıt ayrı bir `claude -p` sürecidir (aynı kilitli izin modu ve `ajans/CLAUDE.md` → "Konuşma"); ikinci mesajdan itibaren aynı Claude Code oturumu `--resume <oturum_id>` ile sürer. Oturum kayıtları `veri/sohbetler/.claude/` altındadır, konteyner yeniden başlasa da konuşma kaldığı yerden sürer. Yeniden başlatmada yarım kalan yanıt `uyari` + `bitti` ile kapatılır.
- `tur: arac` satırı şefin kullandığı aracı tek Türkçe satırla gösterir (ör. "Okunuyor: onay listesi", "Konu ajanı çağrıldı"); dosya yolu, komut, arama kalıbı ve şefin araca yazdığı açıklama gösterilmez (`orkestrator/src/sohbet.ts` → `aracOzeti`). Şef de yanıtında dosya adı, kimlik ve komut yazmaz (`ajans/CLAUDE.md` → "Konuşma").
- `tur: islem` satırını çalıştırıcı yazar: bu yanıt sırasında gerçekten yapılan iş (değişen ayar, kaydedilen öneri, başlatılan çalıştırma, hafızadaki değişiklik). Kullanıcı sonucu şefin sözünden değil bu satırdan görür.
- **Hafıza değişikliği:** Çalıştırıcı her yanıttan önce ve sonra `hedefler.md`, `kullanici-tercihleri.md` ve `ekip-talepleri.md`'yi karşılaştırır. Şef bu yanıtta `veri/hafiza/` altına yazdıysa ve kayıt değiştiyse `islem` satırı yazılır: `Hafızaya kaydedildi: Tercih eklendi: «…»; Hedef kaldırıldı: «…»` (`veri.hafiza`: aynı cümleler). Kayıt, tarih ve kayıt metniyle tanınır. Şef hafızaya kaydettiğini söylediği hâlde dosyalar değişmediyse `uyari` yazılır.
- **Yeni konuşmada bağlam:** Oturumu olmayan konuşmanın ilk istemine çalıştırıcı `--- Hazır bağlam ---` bloğu ekler (en çok 4000 karakter): geçerli hedefler ve tercihler, kullanıcıya sorulacaklar (`doğrulanmamış`, `çelişki`), son üç konuşmanın `ozet`i. Konuşma sürerken eklenmez; bağlam oturumdadır.
- **Oturum kaydı bulunamazsa** (`--resume` süreci oturum açamadan biter; ör. silinmiş kayıt): çalıştırıcı `islem` satırı yazar ve yanıtı yeni oturumda yeniden başlatır; hazır bağlama bu konuşmanın `ozet`i ve son 10 mesajı da eklenir. Yeni oturum konuşmanın `oturum_id`'si olur. Oturum kayıtları 90 gün saklanır (`cleanupPeriodDays`); uzun konuşmada Claude Code 150.000 tokende eski mesajları özetler (`CLAUDE_CODE_AUTO_COMPACT_WINDOW`).
- **Kayıt turu:** n8n "Zamanlama" akışı her dakika `POST /n8n/sohbet-kaydi/tetikle` çağırır; uç hemen döner (`{"tamam": true, "baslatilan"?: <sohbet_id>, "suren"?: <sohbet_id>}`). Aday: `hazir`, `oturum_id`'si olan, en az 30 dakika sessiz, son mesajı 7 günden yeni ve `ozet_zamani` son mesajdan eski konuşma (en eskisi önce). Aynı anda en çok bir tur yürür. Şef konuşmanın kopyasında (`--resume <oturum_id> --fork-session`, en çok 15 tur, yetkisiz: ayar değiştiremez) istenip hafızaya işlenmemiş kalanları `hafiza` becerisiyle işler ve son yanıt olarak konuşmanın özetini yazar; çalıştırıcı bunu `ozet` / `ozet_zamani` olarak saklar. Hafıza değiştiyse konuşmaya `Kayıt turu: Hafızaya kaydedildi: …` satırı eklenir. Tur sürerken gelen mesajın yanıtı turun bitmesini bekler. Başarısız tur aynı son mesaj için en çok 3 kez, arası açılarak denenir.
- Bir konuşmada aynı anda tek yanıt yazılır; konuşmalar birbirinden ayrıdır. Konuşma, çalıştırmalarla aynı anda sürebilir; konuşmada başlatılan çalıştırma (`ajans calistir`) çalıştırıcıda sıraya girer (tek giriş noktası ve sıralı çalıştırma kuralı).
- Terminalden: `docker compose exec -it orkestrator sohbet` (yeni), `sohbet --devam <sohbet_id>`, `sohbet --liste`. Panelden: "Sohbet" ekranı.

### Şefin ayar değiştirmesi

Kullanıcı panelin Ayarlar ekranındaki her seçimi, üretim ve paylaşım saatleri dahil, konuşmada şeften isteyebilir. Şef dosyaya yazmaz; `ajans` komutuyla çalıştırıcıdan ister, kurala uygun olup olmadığına çalıştırıcı karar verir.

- **Biçim:** Düz bir nesne, ör. `{"seslendir.varsayilan_ses": "ava", "ajan_modelleri.mimari": "tam_opus"}`. Anahtar, `ayarlar` şemasındaki alanın noktalı yoludur. Bir ajanın elle ayarı `ajan_modelleri.elle.<ajan>.model|effort`; `miras` değeri elle ayarı kaldırır. Liste ve seçenekler: `ajans ayarlar`. Servis adresleri, `instagram.yayin_modu`, `veri_klasoru`, `temizlik` (dosya siler; yalnızca panelden, "Disk temizliği") ve `sahte` değerleri listede yoktur.
- **Takvim anahtarları:** `uretim.*` üretim takvimini, `yayin.*` paylaşım takvimini değiştirir; değerler düz metindir:
  - `uretim.otomatik=acik|kapali`, `uretim.her_gun=09:00,14:30,20:00|yok`, `uretim.analiz=09:30|yok`, `uretim.analiz_araligi=1–14`
  - `uretim.<gün>=10:00,13:00|yok|varsayilan` (`<gün>`: `bugun`, `yarin`, `YYYY-AA-GG` en çok 60 gün ileri, `pazartesi` … `pazar`; `varsayilan` özel listeyi kaldırır)
  - `uretim.<gün>.<SS:DD>.<ayar>=<değer>|varsayilan` (o saatteki videoya özel ayar), `uretim.<gün>.<SS:DD>.not=<metin>|yok`
  - `yayin.otomatik=acik|kapali`, `yayin.<her_gun|hafta_ici|hafta_sonu|pazartesi … pazar>=18:30,21:00|yok`
  Günde en çok 10 saat. `bugun` / `yarin` istek anında tarihe çevrilir (öneri de tarihle saklanır). Yanıttaki farkın `uyari` alanı kullanıcıya söylenecek durumu verir (ör. yazılan saat bugün için geçti, otomatik üretim kapalı). Değişiklikte kilitler hep aynı sırayla alınır: `ayarlar` → `uretim-takvimi` → `yayin-takvimi`.
- **Kullanıcı istediyse hemen uygulanır.** İki koşul birlikte aranır: istek, kullanıcının mesajına yazılmakta olan yanıttan gelir (çalıştırıcı her yanıtın sürecine tek kullanımlık bir yetki verir, yanıt bitince geçersizleşir) ve `dayanak` kullanıcının o konuşmadaki bir mesajında aynen geçer.
- **Geri kalan her şey öneridir.** Üretimdeki şefin ya da konuşmada `--oneri` diyen şefin değişikliği `veri/oneriler.json`'a `bekliyor` durumuyla yazılır; kullanıcı panelde (Ayarlar → Şefin önerileri) onaylarsa o anki ayara uygulanır. Bekleyen aynı öneri ikinci kez yazılmaz, reddedilen öneri 30 gün yeniden sunulmaz. Ücretli hesap kullanan seçenekler (`higgsfield`, `elevenlabs`) önerilemez, yalnızca kullanıcı isterse seçilir.

| Uç nokta (şefin `ajans` komutları) | Gövde / yanıt |
|---|---|
| `GET /sef/ayarlar` | `{ayarlar: [{anahtar, ad, deger, secenekler}], takvim: {uretim, yayin, anahtarlar}}` (takvimin okunur hâli) |
| `POST /sef/ayar-degistir` | `{sohbet_id, yetki, degisiklikler, dayanak}` → `{uygulandi: true, degisiklikler}`; yetki yoksa veya `oneri` doluysa HTTP 202 `{uygulandi: false, oneri_id}` |
| `POST /sef/calistir` | `{sohbet_id, yetki, tur, dayanak, not, ayarlar}` → HTTP 202 `calistir-yaniti`; yetki yoksa HTTP 403 `YALNIZCA_SOHBET` |

Hata kodları: `BILINMEYEN_AYAR`, `GECERSIZ_DEGER`, `DAYANAK_YOK`, `ONERILEMEZ`, `DEGISIKLIK_YOK`, `ONERI_REDDEDILMIS` (422), `ONERI_BULUNAMADI` (404), `ONERI_KARARLI` (409).

### İçerik alanları

Ajans Bilim dışında da üretebilir. Her içerik alanı bir **alan kartıyla** (`alan-karti`) tanımlanır: ne üretildiği (`aciklama`, `amac`, `hedef_kitle`), konu alanları (`konu_alanlari`, 1–6; konu ve konu geçmişindeki `alan` bunlardan biridir), kapsam dışı konular, doğruluk ölçütü, görsel ve anlatım üslubu, kaynak siteleri, bilgilerin kaynağı (`kaynak_kullanimi`), bağlı hesap (`hesap`) ve ekip ayarı (`ekip`). Örnek: `ornekler/alan-karti.json`, `ornekler/alanlar.json`.

- **Bilim** kartı ekibindir: `ajans/alanlar/bilim.json` (konteynerde `/app/alanlar/bilim.json`). Her zaman açıktır; şef ve panel değiştiremez, kapatamaz. Kullanıcının alanları `veri/alanlar.json`'dadır (`alanlar`, `taslaklar`, `gecmis`); tek yazıcısı çalıştırıcıdır.
- **Kart taslağı:** Şef kartı yalnızca konuşmada yazar (`ajans alan-taslak <veri/... json> --gerekce "..."` → `POST /sef/alan-taslak`, yetki gerekir; HTTP 202 `{uygulandi: false, taslak_id, alan_id, surum}`). Kart ajanların talimatına eklendiği için her zaman kullanıcı onayı gerekir: panel Ayarlar → İçerik alanları. Şef `hesap` yazamaz (`HESAP_SEFE_KAPALI`); onayda mevcut kartın hesabı korunur. `surum` = mevcut sürüm + 1. Aynı alanın bekleyen taslağı yenisiyle değişir. `taslak_id`: `t-YYYY-AA-GG-<sıra>`.
- **Onay:** Onaylanan kart geçerli olur, önceki sürüm `gecmis`'e gider (alan başına son 10). `POST /alanlar/{id}/geri-al` önceki sürüme döner (geri alınan sürüm de geçmişe girer). Kararlı taslakların son 30'u saklanır.
- **Ekip ayarı:** `ekip.kapali` yalnızca `threejs` ve `analiz` olabilir. Three.js kapalıysa video türü her zaman `gercek`tir ve çalıştırıcı `--disallowedTools Agent(threejs)` ekler; analiz kapalıysa konu seçimine analiz önerisi verilmez. `ekip.ek_talimat.<ajan>` (şef, konu, senaryo, doğrulama, video yönetmeni, Three.js, yayın; en çok 2000 karakter) o ajanın talimatının sonuna eklenir. `ekip.yardimci` en çok 2 ajan (`yardimci-...`): araçları Read, Glob, Grep, Write; modeli konu ajanınınki.
- **Çalıştırmada:** Çalıştırıcı ayar dosyasındaki `icerik_alani`'nı (genel, videoya özel veya üretim saatine özel; yalnızca açık alan) okur. Alan artık açık değilse Bilim kullanılır ve olay akışına uyarı yazılır. Alan `durum.json`'a (`icerik_alani`) ve olay akışına (`İçerik alanı: <ad> (kart sürümü N); ...`, `veri.icerik_alani`, `veri.surum`) yazılır. Kart şefin istemine ve her alt ajanın talimatının sonuna ("İçerik alanı" bölümü) eklenir; kartın siteleri `konu` ve `dogrulama` için `--allowedTools WebFetch(domain:<site>) WebFetch(domain:*.<site>)` olur. Konuşmada genel ayardaki alan kullanılır.
- **Alana göre ayrım:** Konu (`konu.json`), konu geçmişi, onay kaydı ve analiz önerileri `icerik_alani` taşır (yoksa `bilim`). Hazır bağlamdaki bugünkü konular, son konular, ret nedenleri ve analiz önerileri alana göre süzülür. Hafızada `[Alan: <kimlik>]` ile başlayan hedef ve tercih yalnızca o alanda geçerlidir; etiketsiz kayıt her alanda. Bilim dışındaki videoların işlenmemiş kararları şefe `[Alan: <kimlik>]` önekiyle verilir.
- **Kapatma:** Kapalı alan seçilemez; seçili alan kapanırsa genel `icerik_alani` Bilim'e döner. Daha önce üretilmiş videolar ve kayıtlar değişmez.

| Uç nokta | Gövde / yanıt |
|---|---|
| `GET /alanlar` | `{varsayilan, alanlar: [{kart, durum, onay_zamani, durum_zamani?, ekip_yonetir?, onceki_surum?}], taslaklar: [bekleyen taslak + mevcut?]}` (panel) |
| `POST /alanlar/taslaklar/{taslak_id}/karar` | `{karar: "onay" \| "ret"}` → taslak kaydı. `TASLAK_BULUNAMADI` (404), `TASLAK_KARARLI` (409) |
| `POST /alanlar/{alan_id}/durum` | `{durum: "acik" \| "kapali"}` → alan kaydı (+ `ayar` seçim Bilim'e döndüyse). `ALAN_KORUNUYOR` (Bilim), `ALAN_BULUNAMADI` (404) |
| `POST /alanlar/{alan_id}/geri-al` | Önceki sürüme döner → alan kaydı. `ONCEKI_SURUM_YOK` (409) |
| `GET /sef/alanlar` | `ajans alanlar`: `{secili, alanlar (kısa), bekleyen_taslaklar}` |
| `POST /sef/alan-taslak` | `ajans alan-taslak`: `{sohbet_id, yetki, kart, gerekce}` → HTTP 202. `YALNIZCA_SOHBET` (403), `GECERSIZ_KART`, `ALAN_KORUNUYOR`, `HESAP_SEFE_KAPALI` (422) |
| `POST /sef/alan-durum` | `ajans alan-durum`: `{sohbet_id, yetki, alan_id, durum, dayanak}` → `{uygulandi, alan_id, durum, ayar?}`. `YALNIZCA_SOHBET`, `DAYANAK_YOK` |

### Kaynaklar ve kaynak notu

Videodaki her bilgi bir kaynağa dayanır. Örnekler: `ornekler/kaynaklar.json`, `ornekler/calistirma/2026-12-04-1/kaynak-notu.json`.

- **Kullanıcının kaynakları** (`kaynaklar`, `veri/hafiza/kaynaklar/kaynaklar.json`): kullanıcının bir içerik alanına verdiği metin, PDF veya bağlantı. Tek yazıcısı çalıştırıcıdır (`veri/hafiza/kaynaklar/kaynaklar.kilit`): panel `POST /kaynaklar` ile ekler (PDF'in metnini panel çıkarır, dosyanın kendisi saklanmaz), şef konuşmada `ajans kaynak-ekle` ile. Metin ve PDF kaynağının düz metni `veri/hafiza/kaynaklar/<alan_id>/<kaynak_id>.md`'dedir (en çok 100.000 karakter; uzunsa baş kısmı, `kirpildi: true`). Bağlantının sayfası saklanmaz; konu ve doğrulama ajanları çalıştırmada okur. Bir alanda en çok 30 kaynak. `kaynak_id`: `kyn-YYYY-AA-GG-<6 onaltılık>`. Kaynak kaldırılınca metni de silinir; eski kaynak notlarında kimliği ve başlığı kalır.
- **Bağlantı kuralı:** `http`/`https`, alan adlı (IP adresi, `localhost`, `.local`, `.internal` değil), port ve kullanıcı bilgisi yok, en çok 500 karakter (`GECERSIZ_BAGLANTI`). Alan adı içerik çalıştırmasında `--allowedTools WebFetch(domain:<alan adı>)` olur (alt alan adları değil).
- **Bilgilerin kaynağı** (alan kartı `kaynak_kullanimi`): `ikisi` (varsayılan) önce kullanıcının kaynakları, yetmezse kart siteleri; `kullanici` yalnızca kullanıcının kaynakları (alanda kaynak yoksa çalıştırma Claude başlamadan `KAYNAK_YOK` ile biter); `ajanlar` kullanıcı kaynağı kullanılmaz. Çalıştırıcı `ajanlar` dışında alanın kaynaklarını en az kullanılan önce konu ajanının talimatına listeler (en çok 20) ve olay akışına `Kullanıcının bu alana verdiği N kaynak konu ajanına verildi.` yazar.
- **Kaynak notu** (`kaynak-notu`, `<K>/kaynak-notu.json`): konu ajanı yazar. `kaynaklar` (`kimlik` k1…, `tur`: `kullanici` + `kaynak_id`, `site` + `url`, `genel`: ders kitabı düzeyinde veya hesapla türetilebilen bilgi) ve `bilgiler` (`no`, `bilgi`, `kaynak` = kaynağın kimliği, `alinti`: kaynaktaki dayanak cümle). Senaryo ajanı yalnızca bu bilgileri kullanır; doğrulama ajanı nota dayanmayan iddiayı reddeder. `dogrula.py` her bilginin kaynağının notta olduğunu da denetler.
- **Kullanım:** `ajans konu-ekle` kaynak notundaki kullanıcı kaynaklarını konu geçmişine (`kaynaklar`) yazar; kaynakların kaç konuda kullanıldığı buradan sayılır.

| Uç nokta | Gövde / yanıt |
|---|---|
| `GET /kaynaklar?alan=<alan_id>` | `{kaynaklar: [kaynak + kullanim: {sayi, son?}]}` (panel; `alan` verilmezse hepsi) |
| `POST /kaynaklar` | `{alan_id, baslik, not?, metin \| url, pdf?: {dosya_adi, sayfa}, kirpildi?}` → HTTP 201 kaynak. `ALAN_BULUNAMADI` (404), `GECERSIZ_ISTEK`, `GECERSIZ_BAGLANTI` (422), `KAYNAK_VAR`, `KAYNAK_SINIRI` (409) |
| `DELETE /kaynaklar/{kaynak_id}` | Kaynağı ve metnini siler → silinen kaynak. `KAYNAK_BULUNAMADI` (404) |
| `GET /sef/kaynaklar?alan=` | `ajans kaynaklar`: kısa liste (`kullanildigi_konu`) |
| `POST /sef/kaynak-ekle` | `ajans kaynak-ekle`: `{sohbet_id, yetki, alan_id, baslik, not?, url \| metin, dayanak}` → HTTP 201 `{uygulandi, kaynak_id, alan_id, tur}`. `YALNIZCA_SOHBET` (403), `DAYANAK_YOK` |
| `POST /sef/kaynak-kaldir` | `ajans kaynak-kaldir`: `{sohbet_id, yetki, kaynak_id, dayanak}` → `{uygulandi, kaynak_id}` |

### Videoya özel ayar

"Bu video şu sesle olsun" gibi istekler genel ayarı değiştirmez. `POST /calistir` (`tur: icerik`) isteğindeki `ayarlar` aynı düz biçimdedir. Çalıştırıcı seçimi sıraya alırken denetler, çalıştırma başlayınca genel ayarla birleştirip `<K>/ayarlar.json` olarak yazar. Bu dosya varsa o çalıştırmada **genel ayarın yerine geçer**: şefin ve alt ajanların modeli, `ajans` komutları, üretim uçları ve araçlar (`wan-uret`, `gorsel-uret`, `seslendir`, `kurgu`; istekteki `calistirma_klasoru` ile bulurlar) onu okur. `instagram-yayinla` ve `istatistik-al` her zaman genel ayarı kullanır.

## Panel ↔ mikrofonla yazma

`yaziya-dok` servisi, panelin Sohbet ekranındaki mikrofonun Türkçe konuşmasını yazıya döker. Uçlarını yalnızca panel kullanır (Docker ağında `http://yaziya-dok:8000`; adres `ayarlar.json`'da değildir, panelde `YAZIYA_DOK_ADRESI`). İstek kısa sürdüğü ve kullanıcı yanıtı beklediği için "iş başlat, durumunu sor" düzeni kullanılmaz; yanıt doğrudan döner.

| Uç nokta | Gövde / yanıt |
|---|---|
| `GET /saglik` | `saglik` |
| `GET /durum` | `{"model": "hazir" \| "indiriliyor" \| "yok", "ilerleme"?, "mesaj"?}` |
| `POST /hazirla` | Modeli belleğe alır, inmemişse indirmeyi başlatır → `/durum` yanıtı |
| `POST /cozumle` | Çok parçalı form: `ses` (16 kHz, tek kanal, 16 bit WAV, en çok 120 sn), `asama` (`taslak` \| `kesin`), `onceki` (isteğe bağlı, en çok 400 karakter) → `yazi-sonucu` |

- `taslak` hızlıdır ve konuşma sürerken canlı yazı için istenir; `kesin` daha yavaş ve dikkatlidir, gösterilecek son metin budur. Taslak yanıtındaki `kesme_sn`, konuşmacının durakladığı yerdir; panel o noktaya kadarki sesi `kesin` ile yazıya döker ve sonrasıyla devam eder (`onceki`: önceki parçanın metni).
- Hata kodları: `SES_OKUNAMADI`, `SES_UZUN`, `GECERSIZ_ISTEK` (422), `MESGUL` (409, yalnızca taslak), `MODEL_HAZIR_DEGIL` (503). Ayrıntı: `araclar/yaziya-dok/README.md`.
- Ses dosyaya yazılmaz ve `veri/` altına hiçbir şey kaydedilmez; servis `veri/` ve `ayarlar.json` bağlamaz.

## Panel ↔ dış erişim

`dis-erisim` servisi paneli, kullanıcı istediğinde, internetten parolalı bir linkle açar. Uçlarını yalnızca panel kullanır (Docker ağında `http://dis-erisim:8000`; adres `ayarlar.json`'da değildir). Link servis her başladığında kapalıdır.

| Uç nokta | Gövde / yanıt |
|---|---|
| `GET /durum` | `dis-erisim-durumu` |
| `POST /ac` | `{parola_ozeti, sure_saat}` (`sure_saat`: 1–168 veya `null`) → HTTP 202; sonuç `GET /durum` ile sorulur. Özet yoksa veya geçersizse HTTP 422 `GECERSIZ_ISTEK`, zaten açıksa HTTP 409 `ZATEN_ACIK` |
| `POST /kapat` | Linki kapatır, bütün oturumları bitirir → `dis-erisim-durumu` |

- Parolanın kendisi hiçbir dosyada ve bu isteklerde bulunmaz; panel `scrypt:<N>:<r>:<p>:<tuz>:<özet>` biçiminde özetini `gizli/.env`'de saklar.
- Linkten gelen isteklere kapı `x-dis-erisim: 1` başlığını ekler. Panel bu başlık varken parola değiştirmeyi ve link açmayı reddeder (`YALNIZCA_YEREL`).

## Orkestratör ↔ n8n

Sabit işler (araçları çağırmak, bitmelerini beklemek, kayıt tutmak, yayın, istatistik) **n8n akışlarıyla** yapılır. Düşünme gerektiren işler (konu, senaryo, doğrulama, sahne planı, Three.js kodu, paylaşım metni, analiz yorumu) şefte (orkestratör, Claude Code) ve alt ajanlardadır. n8n şefin emri altındadır: Akışları şef (içerik çalıştırması) veya çalıştırıcı (yayın ve analiz çalıştırmaları) başlatır. **n8n'e ulaşılamazsa sabit iş başka bir yoldan yapılmaz**: Çalıştırıcı kısa bir süre yeniden dener (`N8N_DENEME_SAYISI`, varsayılan 3 × 5 sn), yine ulaşamazsa çalıştırma gerekçeli `hata` ile biter (`N8N_ULASILAMIYOR`). n8n içinde yapay zekâ kutucuğu ve API anahtarı kullanılmaz. n8n kurulumu: `n8n/README.md`.

| Akış | Webhook (`POST http://n8n:5678/webhook/…`) | Kim başlatır | Ne yapar | `sonuc` |
|---|---|---|---|---|
| Üretim ve kurgu | `uretim-ve-kurgu` | şef: `ajans akis uretim-ve-kurgu <id>` (Three.js kodları yazıldıktan sonra) | Seslendirir ve süreyi denetler, sahne planındaki sahneleri sırayla üretir, altyazıyı aktarır, kurgular; `seslendirme`, `uretim`, `kurgu` adımlarını yazar | `{"son_video": "son-video.json"}` |
| Onaya sunma | `onaya-sunma` | şef: `ajans akis onaya-sunma <id>` (paylaşım metninden sonra) | Onay listesine `bekliyor` kaydı (kilit kuralıyla), konu geçmişine ekleme, hafıza eşitleme | `{"video_id": "v-<id>"}` |
| Yayın | `yayin` | çalıştırıcı (`yayin` çalıştırması; **Claude başlatılmaz**) | Onay kontrolü, `istekler/instagram-yayinla.json`, `instagram-yayinla` işi, `yayin` adımı, hafıza eşitleme | `{"medya_id": "...", "yayin_modu": "..."}` |
| İstatistik | `istatistik` | çalıştırıcı (`analiz` çalıştırması; ardından yalnızca analiz ajanı) | Yayınlanmış kimlikler, `istekler/istatistik-al.json`, `istatistik-al` işi; uygun kayıt yoksa `analiz` adımı `atlandi` | `{"istatistik_dosyasi": "veri/istatistik/<tarih>.json"}` ya da `{"atlandi": true}` |
| Zamanlama | — (n8n zamanlayıcısı, her dakika) | n8n | `POST /n8n/uretim-takvimi/tetikle`: vakti gelen içerik ve analiz çalıştırmasını çalıştırıcı başlatır ("Üretim takvimi"); `POST /n8n/sohbet-kaydi/tetikle`: sessiz konuşmanın kayıt turu ("Şefle konuşma") | — |
| Yayın takvimi | — (n8n zamanlayıcısı, her dakika) | n8n | `POST /n8n/yayin-takvimi/tetikle`: vakti gelen paylaşımı ve yeniden denemeleri çalıştırıcı başlatır ("Yayın takvimi") | — |

Yardımcı akışlar: **Araç işi** (alt akış; bir araç işini başlatır, bitene kadar sorar, hata olursa bir kez yeniden dener; diğer akışlar çağırır) ve **Akış hatası** (n8n hata akışı; bir akış kutusu çökerse çalıştırıcıya `yurutme_id` ile `durum: hata` bildirir). Çalıştırıcının kendi zamanlayıcısı yoktur; zamanlama yalnızca n8n'dedir.

**Akış işinin yaşam döngüsü:**

1. Başlatan (şefte `ajans akis`), çalıştırıcıdan akış işi ister: `POST /n8n/akis-baslat` `{"akis", "calistirma_id"}` → HTTP 202, `akis-durumu`. Çalıştırıcı webhook'a `akis-istegi` gönderir (`orkestrator`: çalıştırıcının adresi, `ayarlar.json` → `servisler.orkestrator`). n8n hemen `akis-baslatildi` (`yurutme_id`) döner, akış arka planda sürer.
2. Akış ilerlemesini `POST /n8n/olay` (`akis-bildirimi`), bitişini `POST /n8n/akis-sonucu` (`akis-sonucu`) ile bildirir. Akış bir kutuda çökerse n8n'in hata akışı aynı uca `yurutme_id` ve `durum: hata` ile bildirir.
3. Başlatan `GET /n8n/akis/{akis_is_id}?bekle_sn=<en fazla 60>` (`akis-durumu`) ile bekler. `ajans akis` bunu kendisi yapar: çıkış 0 tamamlandı, 1 hata, 3 sürüyor (`ajans akis-bekle <akis_is_id>` ile devam). Uzun akışlarda (Wan ~25 dk) bekleme Bash süre sınırına takılmaz.
4. Akış `CALISTIRMA_EN_UZUN_DK` içinde bitmezse iş `AKIS_ZAMAN_ASIMI` ile biter.

**Hata kodları** (yanıt gövdesi `{"kod", "mesaj"}`): `N8N_ULASILAMIYOR` (HTTP 503), `N8N_AKIS_YOK` (akış n8n'de yüklü veya etkin değil; 404), `N8N_AKIS_HATASI` (akış başlatılamadı veya bir kutusu çöktü), `AKIS_ZAMAN_ASIMI`, `AKIS_BULUNAMADI` (404).

**Çalıştırıcının n8n için uçları** (n8n → çalıştırıcı, gövde `defter-istegi`; başarılı yanıt `{"tamam": true, ...}` veya aşağıdaki nesne; hata `{"kod", "mesaj"}`, şemaya uymayan gövde HTTP 422 `GECERSIZ_ISTEK`):

| Uç | Gereken alanlar | Ne yapar | `ajans` karşılığı |
|---|---|---|---|
| `POST /n8n/defter/adim` | `calistirma_id`, `adim`, `durum` (+ `cikti`, `hata`) | Adımın durumunu ve zamanlarını yazar | `ajans adim` |
| `POST /n8n/defter/durum` | `calistirma_id`, `durum` (+ `video_id`, `hata`) | Çalıştırmanın durumunu yazar | `ajans durum` |
| `POST /n8n/defter/altyazi-aktar` | `calistirma_id` | `ses/anlatim.json` → `istekler/kurgu.json` → `altyazi.kelimeler` | `ajans altyazi-aktar` |
| `POST /n8n/defter/onaya-sun` | `calistirma_id` | Onay listesine `bekliyor` kaydı (kilit kuralıyla) | `ajans onaya-sun` |
| `POST /n8n/defter/hafiza-esitle` | — | Konu geçmişini onay listesiyle eşitler | `ajans hafiza-esitle` |
| `POST /n8n/defter/konu-ekle` | `calistirma_id` (+ `video_id`) | Konuyu konu geçmişine ekler | `ajans konu-ekle` |
| `POST /n8n/defter/istek-yaz` | `calistirma_id`, `arac`, `istek` | İsteği aracın şemasıyla doğrular (`mod`/`yayin_modu` varsa reddeder), `<K>/istekler/<arac>.json` yazar; `arac-isi` döner | — |
| `POST /n8n/hazirla/uretim` | `calistirma_id` | Sahne planındaki her sahne için sahne sırasıyla `arac-isi` (Three.js kodu yazılmamışsa `SAHNE_KODU_YOK`), seslendirme işi, kurgu istek dosyası. Aynı istek, kod ve model ayarıyla zaten üretilmiş sahnede `hazir: true`; akış onu yeniden üretmez: `{"isler": [...], "seslendirme": {...}, "kurgu_istek_dosyasi": "...", "gpu_sirali": true}` | — |
| `POST /n8n/hazirla/anlatim` | `calistirma_id` | Seslendirmenin süresini sahne planına göre denetler: `{"sure", "plan_suresi", "kelime_sayisi", "denetlendi"}`. Planı 4 sn'den fazla aşan veya senaryo şemasındaki üst sınırı geçen anlatımda `ANLATIM_UZUN` (mesajda izin verilen kelime sayısı). Sahte seslendirme denetlenmez | — |
| `POST /n8n/hazirla/is` | `calistirma_id`, `arac`, `istek_dosyasi` | Var olan istek dosyasından `arac-isi` (ör. altyazı aktarımından sonra kurgu) | — |
| `POST /n8n/hazirla/yayin` | `calistirma_id`, `video_id` | `{"video_id", "kayit_durumu", "uygun"}`; `uygun` yalnızca `onaylandi` ve `yayin_hatasi` için `true` | — |
| `POST /n8n/hazirla/istatistik` | `calistirma_id` | `{"medya_idleri", "uygun_sayisi", "cikti_dosyasi"}` (gerçek modda `sahte-` kimlikler hariç) | — |
| `POST /n8n/hazirla/zamanlama` | `tur` | `{"tur", "calisan_veya_sirada"}`: aynı türden çalıştırma sürüyor veya sırada mı. Yalnızca eski (sabit saatli) Zamanlama akışı içindir; yeni akış kullanmaz | — |
| `POST /n8n/uretim-takvimi/tetikle` | — | Vakti gelen içerik ve analiz çalıştırmasını başlatır: `{"tamam": true, "baslatilan": [{"tur", "saat", "calistirma_id" \| "hata"}]}` | — |
| `POST /n8n/yayin-takvimi/tetikle` | — | Vakti gelen paylaşımı ve yeniden denemeleri başlatır; `yayin-tetikleme-yaniti` döner | — |
| `POST /n8n/olay` | `akis-bildirimi` | Olay akışına yazar | — |
| `POST /n8n/akis-sonucu` | `akis-sonucu` | Akış işini bitirir | — |

**Kurallar:**

- **Olay akışı:** `olaylar.jsonl`'nin tek yazıcısı çalıştırıcı olarak kalır; n8n olaylarını yalnızca `/n8n/olay` ile bildirir. n8n'in yaptığı işler olay akışında `ajan: "n8n"` ve `veri.akis` (akış adı) ile ayırt edilir; n8n'in yürüttüğü adımların `adim` olayları da `ajan: "n8n"` taşır, şefin yürüttüklerinde `ajan: "orkestrator"`, çalıştırıcınınkilerde `ajan: "calistirici"`dir. `olay` şeması değişmedi.
- **`durum.json`:** Çalıştırma sırasında şef (`ajans` komutları) ve n8n akışları (defter uçları) günceller. Her adımın tek sahibi vardır: `konu`–`sahne_plani` ve `onaya_sunma` şef; `uretim`, `seslendirme`, `kurgu`, `yayin` n8n; `analiz` n8n (başlatma, atlama) ve çalıştırıcı (analiz ajanından sonra bitiş). Yalnızca akışla yürüyen çalıştırmada (`yayin`, istatistik sonrası atlanan `analiz`) çalıştırmanın son durumunu akışın sonucuna göre çalıştırıcı yazar.
- **Defter uçları** `ajans` komutlarıyla aynı kodu kullanır: atomik yazma, şema doğrulama, `veri/onay-listesi.json` kilit kuralı. n8n `veri/` klasörüne doğrudan yazmaz.
- n8n akışları araçları "Araçların ortak HTTP API'si" ile çağırır; istek gövdesi çalıştırıcının hazırladığı `arac-isi.istek`'tir; isteklere `mod`/`yayin_modu` yazılmaz. Onay kontrolü ayrıca araçta kodla yapılır.
- Panel ↔ çalıştırıcı API'si ve araç sözleşmeleri bu bölümden etkilenmez.

## Çalışma ortamı

- **Compose düzeni:** Her bileşenin kendi `compose.yml` dosyası vardır (`orkestrator/`, `panel/`, `araclar/<arac>/`). Kökteki `docker-compose.yml` bunları `include` eder. Herkes yalnızca kendi bileşeninin `compose.yml` dosyasını değiştirir; kökteki dosya değiştirilmez.
- **Servis adı:** Bileşenin klasör adıdır (ör. `wan-uret`); konteyner içi port **8000** (panel: 3000). Adresler `ayarlar.json` → `servisler` içindedir.
- **Veri klasörü:** Depo kökündeki `veri/` klasörü her konteynerde **`/app/veri`** olarak bağlanır ve çalışma dizini **`/app`**'tir. Böylece `veri/calistirmalar/...` yolları doğrudan çözülür.
- **Ayarlar:** Depo kökündeki `ayarlar.json` (şema: `ayarlar`) her konteynerde **`/app/ayarlar.json`** olarak bağlanır; yolu `AYARLAR_DOSYASI` ortam değişkeniyle de verilir (varsayılan `/app/ayarlar.json`). Araçlar salt okunur bağlar; panel (Ayarlar ekranı) ve orkestratör (konuşmada istenen değişiklik) yazılabilir bağlar. Çalıştırma klasöründe `ayarlar.json` varsa o çalıştırmada onun değerleri geçerlidir ("Videoya özel ayar").
- **Örnekler:** Testlerde `sozlesme/ornekler/` salt okunur kullanılır; örnek çalıştırma klasörü test için `veri/calistirmalar/` altına kopyalanır. Sahte modu olan araçlar depodaki `sozlesme/` klasörünü konteynerde **`/app/sozlesme`** olarak salt okunur bağlar ve sahte çıktıları oradan kopyalar.
- **Test ayarları:** Testlerde mod değiştirmek için kökteki `ayarlar.json` değiştirilmez; test kopyası `veri/ayarlar.test.json` olarak konur (`veri/` zaten bağlı ve depoya girmez) ve `AYARLAR_DOSYASI=/app/veri/ayarlar.test.json` ile verilir. Ayrı bir bağlama tanımlanmaz. Bunun çalışması için her bileşenin `compose.yml` dosyası `environment` altında `AYARLAR_DOSYASI: ${AYARLAR_DOSYASI:-/app/ayarlar.json}` satırını içerir; değişken sabit bir değerle yazılmaz. Böylece test kopyası komut satırından (`AYARLAR_DOSYASI=/app/veri/ayarlar.test.json docker compose up <servis>`) veya kökteki `.env` dosyasından geçirilir; verilmezse `/app/ayarlar.json` kullanılır.
- **Ayarların okunması:** Araçlar ve orkestratör `ayarlar.json`'u önbelleğe almaz; her işte ve `/saglik` isteğinde yeniden okur. Böylece panelden yapılan değişiklik yeniden başlatma gerektirmez.
- **Orkestratör istisnası:** Orkestratör konteynerinde `ajans/` klasörü **`/app`** olarak bağlanır (Claude Code `CLAUDE.md` ve `.claude/agents/` dosyalarını çalışma dizininden yükler); `veri/`, `ayarlar.json` ve `sozlesme/` bunun içine (`/app/veri`, `/app/ayarlar.json`, `/app/sozlesme`) bağlanır.
- **Göreli yollar:** `include` edilen her `compose.yml` dosyasında göreli yollar o dosyanın kendi klasörüne göre çözülür. Araçlarda (`araclar/<arac>/compose.yml`): `env_file: ../../.env`, `../../veri:/app/veri`, `../../ayarlar.json:/app/ayarlar.json:ro`, `../../sozlesme:/app/sozlesme:ro`. Panel ve orkestratörde (`panel/compose.yml`, `orkestrator/compose.yml`) `../` ile başlar.
- **Anahtarlar:** `.env` dosyasından ortam değişkeni olarak verilir (`env_file`); adları `.env.example`'dadır. Yeni bir ad gerekiyorsa yalnızca kendi aracının başlık yorumunun altına eklenir (paralel PR'larda çakışmayı önler).
- **Bileşene özel ayarlar:** `ayarlar.json` şeması yalnızca ortak seçimleri tutar. Bileşene özel, gizli olmayan ayarlar (ör. Hugging Face Space adı, uzak görsel sağlayıcısının seçimi) bileşenin kendi `compose.yml` dosyasında ortam değişkeni olarak verilir. `ayarlar` şemasının değişmesi gerekirse issue üzerinden ekip liderine sorulur.
- **Kullanıcı kimliği:** Bütün konteynerler ana bilgisayardaki kullanıcıyla aynı UID/GID ile çalışır (`user: "${UID:-1000}:${GID:-1000}"`), böylece `veri/` altındaki dosyaları hem araçlar hem panel yazabilir. `UID` ve `GID` kökteki `.env` dosyasında tanımlanır (`id -u`, `id -g` değerleri); bash bu değişkenleri dışa aktarmadığı için `.env` gereklidir. `veri/` klasörü kurulumda (README) kullanıcı tarafından oluşturulur.
- **Ekran kartı:** Ekran kartını zorunlu olarak yalnızca ağır modelli araçlar (`wan-uret`, `gorsel-uret`) yerel modda ister (`threejs-render` isteğe bağlı kullanır, yoksa yazılımla çizer); ekran kartı olmayan bilgisayarda bu araçlar `sahte` ve `uzak` modlarda yine başlayabilmelidir. İki araç da yerel moddayken aynı ekran kartını paylaşır: Yerel moddaki (`wan-uret` için ayrıca yerel modele dönebilen `higgsfield` modundaki) `wan-uret` ve `gorsel-uret` işleri **aynı anda başlatılmaz**; birinin işi bittikten (`tamamlandi` veya `hata`) sonra diğerininki başlar (n8n "Üretim ve kurgu" akışı sahneleri sırayla üretir). Uzak ve sahte modda bu sınır yoktur. `yaziya-dok` (mikrofonla yazma) ekran kartını hiç kullanmaz, işlemcide çalışır; video ve görsel üretimiyle aynı anda çalışabilir.

## Ortak HTTP hata kuralları

| Durum | Yanıt |
|---|---|
| İstek gövdesi şemaya uymuyor | HTTP **422**, gövde `{"kod": "GECERSIZ_ISTEK", "mesaj": "..."}`; iş oluşturulmaz |
| Bilinmeyen `is_id` | HTTP **404**, gövde `{"kod": "IS_BULUNAMADI", "mesaj": "..."}` |
| İş çalışırken hata | İş `durum: "hata"` ve `hata.kod` / `hata.mesaj` ile biter (`is-durumu`) |

Her araç kendi hata kodlarını README'sinde listeler. Ağır modelli araçlarda (`wan-uret`, `gorsel-uret`) **mod ne olursa olsun** aynı anda tek iş çalışır; diğerleri `bekliyor` durumunda sıra bekler.

**`/saglik` → `mod` değeri:** `wan-uret` ve `gorsel-uret` etkin modu yazar (`yerel`, `uzak`, `sahte`; `wan-uret` ayrıca `higgsfield`). Diğer araçlar sahte moddaysa `sahte`, değilse `yok` yazar.

## Ayarlar

`ayarlar.json` (şema: `ayarlar`), servis adreslerinin ve model seçimlerinin **tek yeridir**: wan-uret ve gorsel-uret için yerel / uzak / sahte (wan-uret için ayrıca higgsfield), seslendirme sağlayıcısı, yayın modu. Kalıcı kullanımda kullanıcı kendi modelini bağlamak isterse yalnızca bu dosya ve ilgili `.env` değerleri değişir.

### Fon müziği ve efektler

`kurgu` (isteğe bağlı): `fon_muzigi` (`kapali`, `az`, `orta`, `cok`) ve `ses_efektleri` (`acik`, `kapali`). Bölüm yoksa müzik `orta`, efektler `acik` kabul edilir. Hangi parçanın çalacağını video yönetmeni `istekler/kurgu.json` → `fon_muzigi` ile seçer; açma ve seviye kararı istekte yer almaz.

### Disk temizliği

`temizlik.ara_dosyalar` (isteğe bağlı): `sakla` (varsayılan; bölüm yoksa da böyledir) veya `sil`. Yalnızca kullanıcı panelde (Ayarlar → Disk temizliği) değiştirir; şefin `ayar-degistir` komutu bu anahtarı kabul etmez, öneri olarak da sunamaz. `sil` seçiliyse çalıştırıcı açılışta ve her içerik çalıştırmasının başında (`orkestrator/src/temizlik.ts`) onay listesinde durumu `yayinlandi` veya `reddedildi` olan ve kararı (yayınlandıysa yayını) 30 günden eski videoların `sahneler/` klasöründeki video ve görselleri (`.mp4`, `.mov`, `.webm`, `.mkv`, `.png`, `.jpg`, `.webp`) siler; yaptığını çalıştırmanın olaylarına yazar. Kayıttaki `video_dosyasi` ve `kapak_dosyasi`, sahne kodu (`.js`) ve sonuç dosyaları (`.json`), `son-video.*`, metinler, ses ve kayıtlar kalır. Bekleyen, onaylanmış ama paylaşılmamış ve yayını hata almış videolara dokunulmaz. Panel, seçeneğin şu an kaç videonun ne kadar dosyasını sileceğini `GET /api/ayarlar` → `temizlik` ile gösterir; kural iki yerde aynıdır.

### Ajan modelleri

`ajan_modelleri` (isteğe bağlı), şefin ve alt ajanların Claude modelini (`opus`, `sonnet`) ve effort seviyesini (`low`, `medium`, `high`, `xhigh`, `max`) belirler:

- `mimari`: Hangi ajanın hangi modeli miras aldığı `ajan-mimarileri.json` → `mimariler` tablosundadır. `karma`: kritik işler (şef, senaryo, doğrulama) Opus, diğer ajanlar Sonnet. `tam_opus`: hepsi Opus.
- `opus_effort`, `sonnet_effort`: O modelle çalışan ajanların miras aldığı effort.
- `elle`: Yalnızca elle değiştirilen ajanlar (`sef`, `konu`, `senaryo`, ...). Yazılmayan ajan veya alan mirası izler; modeli elle değişen ajan, effort'u yeni modelinden miras alır.

Alan yoksa `ajan-mimarileri.json` → `varsayilan` geçerlidir. Tabloyu hem çalıştırıcı (`orkestrator/src/ajan-modelleri.ts`) hem panel (`panel/src/lib/ajan-modelleri.ts`) okur; kritik ajan listesi yalnızca orada değişir.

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
| `paylasim-metni.json`, `kullanici-tercihleri.md` | Yayın ajanının çıktısı ve ajans hafızasındaki kullanıcı tercihleri örneği |
| `yayin-calistirmasi/2026-12-04-2/` | Bir `yayin` çalıştırmasında yayın ajanının yazdığı istek |
| Yayın örnekleri (`calistir-istegi-yayin.json`, `instagram-yayinla-istegi.json`, `yayin-calistirmasi/`, `yayin-sonucu.json`) | `v-2026-12-04-1` kullanıcı tarafından **onaylandıktan sonraki** anı gösterir. `onay-listesi.json` ise aynı videonun onaydan **önceki** anını (`bekliyor`) gösterir; bu iki dosya birlikte kullanıldığında yayın `ONAY_YOK` ile reddedilmelidir. Onaylı yayın testinde onay listesinin test kopyasında bu kayıt `durum: onaylandi` ve geçerli bir `karar` nesnesiyle hazırlanır |
