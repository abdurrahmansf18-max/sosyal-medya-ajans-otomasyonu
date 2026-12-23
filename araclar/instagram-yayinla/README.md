# instagram-yayinla

Kullanıcının onayladığı videoyu Instagram'a **Reels** olarak paylaşır ve sonucu onay listesine yazar. Proje kuralı kodla uygulanır: onay listesinde durumu `onaylandi` veya `yayin_hatasi` (daha önce onaylanmış, yeniden deneme) olmayan video **`ONAY_YOK`** ile reddedilir; bu durumda Instagram'a istek gitmez, tünel açılmaz, onay listesi değişmez.

- TypeScript + Fastify, Docker'da **8000** portu. Docker ağında: `http://instagram-yayinla:8000`; ana bilgisayarda yalnızca `127.0.0.1:8106` (`INSTAGRAM_YAYINLA_PORT` ile değiştirilebilir).
- API ve dosya biçimleri: `sozlesme/README.md` → "Araçların ortak HTTP API'si", "Onay kuralı". İstek şeması `instagram-yayinla-istegi`, sonuç şeması `yayin-sonucu`.

## Başlatma ve test

Depo kökünden (`veri/` kurulumda oluşturulur: `mkdir -p veri`):

```bash
# Servisi derleyip başlat
docker compose up -d --build instagram-yayinla

# Testler (Vitest, Docker içinde; internet gerekmez, Instagram, doğrudan yükleme ve tünel taklit edilir)
docker compose run --rm --no-deps -w /opt/instagram-yayinla instagram-yayinla npm test

# Sağlık
curl -s 127.0.0.1:8106/saglik
```

Testte modu değiştirmek için kökteki `ayarlar.json` değiştirilmez; test kopyası kullanılır (sözleşme → "Test ayarları"):

```bash
cp ayarlar.json veri/ayarlar.test.json      # instagram.yayin_modu değerini düzenle
AYARLAR_DOSYASI=/app/veri/ayarlar.test.json docker compose up -d instagram-yayinla
```

## API

| Uç nokta | Yanıt |
|---|---|
| `GET /saglik` | `{"durum":"ok","arac":"instagram-yayinla","surum":"1.0.0","mod":"sahte"}`; gerçek modda `mod: "yok"` |
| `POST /isler` | Gövde `instagram-yayinla-istegi`. HTTP 202 + `{"is_id":"is-…","durum":"bekliyor"}` |
| `GET /isler/{is_id}` | `is-durumu`: `tamamlandi` (`sonuc`: `yayin-sonucu`) veya `hata` (`hata.kod`, `hata.mesaj`) |

Örnek istek (`sozlesme/ornekler/instagram-yayinla-istegi.json`):

```json
{ "video_id": "v-2026-12-04-1", "onay_listesi_dosyasi": "veri/onay-listesi.json", "yayin_modu": "sahte" }
```

`onay_listesi_dosyasi` verilmezse `veri/onay-listesi.json` kullanılır. Yollar sözleşmenin yol kuralına uyar: `veri/` ile başlayanlar çalışma dizinine (`/app`), `video_dosyasi` çalıştırma klasörüne görelidir; `veri/` dışına çıkan yol `GECERSIZ_YOL` alır. İşler bellekte tutulur; servis yeniden başlarsa eski `is_id`'ler 404 döner.

## Bir işin adımları

1. **Onay kontrolü:** Onay listesi okunur ve `onay-listesi` şemasıyla doğrulanır. Video listede yoksa veya durumu `onaylandi` / `yayin_hatasi` değilse (`bekliyor`, `reddedildi`, `yayinlandi`) → `ONAY_YOK`. Videonun içerik alanı bu hesaba bağlı değilse → `HESAP_YOK` (şimdilik yalnızca Bilim alanı ve `hesap: "ana"` kayıtları paylaşılır). Aynı video için başka bir iş sürüyorsa → `YAYIN_SURUYOR` (çift gönderi olmaz). Bu adımlarda hiçbir dosya yazılmaz.
2. **Mod** belirlenir (aşağıda).
3. **Video ve parametreler:** `<calistirma_klasoru>/<video_dosyasi>` yoksa → `VIDEO_BULUNAMADI`. Gönderi açıklaması, onay kaydındaki `aciklama_metni` **olduğu gibi** + boş satır + `etiketler` (boşlukla). Videonun çalıştırma klasöründeki `sahne-plani.json` içinde `arac` değeri `wan-uret` veya `gorsel-uret` olan sahne varsa **`is_ai_generated=true`** (yapay zekâ etiketi) eklenir; yoksa eklenmez. `sahne-plani.json` okunamazsa güvenli taraf seçilir: etiket eklenir ve kayda uyarı yazılır.
4. **Yayın** (gerçek modda, aşağıda) veya sahte sonuç.
5. **Sonucun kaydı:** `<calistirma_klasoru>/yayin.json` (`yayin-sonucu`) atomik yazılır; onay kaydı **kilit kuralıyla** `durum: yayinlandi` + `yayin` (`medya_id`, `permalink`, `zaman`) olur, varsa `hata` kaldırılır.

Onay kontrolünden **sonra** bir hata olursa kayıt `durum: yayin_hatasi` + `hata` (`kod`, `mesaj`) olur ve `yayin.json` yazılmaz (yazılmışsa geri alınır). Bu kaydı çalıştırıcı kendiliğinden (sözleşme → "Yayın takvimi") veya kullanıcı panelden yeniden dener.

**Kilit kuralı (sözleşme → "Ortak kurallar"):** `veri/onay-listesi.kilit` klasörü oluşturularak kilit alınır (varsa 100 ms aralıkla en fazla 60 sn beklenir; 30 sn'den eski kilit bayat sayılıp kaldırılır), dosya kilit altında **yeniden okunur**, yalnızca ilgili kaydın `durum` / `yayin` / `hata` alanları değişir, dosya atomik yazılır ve kilit klasörü silinir. Diğer kayıtlar ve kaydın diğer alanları (açıklama, etiketler, karar) değişmez.

## Modlar

Seçilme sırası (sözleşme → "Yayın modu"):

1. İstekteki `yayin_modu` (**yalnızca araç testleri** için; orkestratör ve yayın ajanı bu alanı yazmaz),
2. `ayarlar.json` → `instagram.yayin_modu` (her işte ve her `/saglik` isteğinde yeniden okunur),
3. İkisi de yoksa veya ayarlar okunamazsa **`sahte`** (yanlışlıkla gerçek paylaşım olmaz).

`/saglik` → `mod` yalnızca ayara bakar: sahteyse `sahte`, değilse `yok`.

| Mod | Davranış |
|---|---|
| `sahte` | Instagram'a ve internete istek gönderilmez, video yüklenmez, tünel açılmaz. Sonuç `medya_id: "sahte-<video_id>"`, `permalink` yok, `yayin_modu: "sahte"`. Onay kontrolü ve sonuç kaydı gerçek moddakiyle aynıdır. Instagram'a gönderilecek parametreler kayda (Docker log) yazılır: `sahte mod: Instagram'a gönderilecek parametreler`. |
| `gercek` | Aşağıdaki akış. `INSTAGRAM_ACCESS_TOKEN` boşsa `ANAHTAR_YOK`, `INSTAGRAM_USER_ID` boşsa `HESAP_KIMLIGI_YOK` (Instagram'a istek gitmez, video yüklenmez, tünel açılmaz; servis çalışmaya devam eder). |

## Gerçek yayın akışı

Videonun Instagram'a ulaşma yolu `INSTAGRAM_YUKLEME_YONTEMI` ile seçilir:

- **`dogrudan` (varsayılan, 2026-12-16):** Video baytları Instagram'ın yükleme adresine (`rupload.facebook.com`) doğrudan yüklenir (resumable upload). Herkese açık adres, tünel veya DNS kaydı gerekmez. Sistem kullanıcısı anahtarıyla `graph.facebook.com` yolunda desteklenir (Meta: *Instagram Platform → Content Publishing → Resumable Uploads*).
- **`tunel` (yedek):** Instagram videoyu Cloudflare Quick Tunnel adresinden kendisi indirir (`video_url`). 2026-12-16'da Cloudflare yeni Quick Tunnel adlarına DNS kaydı açmadığı için (`530`/hata `1016`, `TUNEL_ACILAMADI`) varsayılan yol değiştirildi.

1. **Doğrudan yükleme (`dogrudan`):**
   1. `POST /{INSTAGRAM_USER_ID}/media` — `media_type=REELS`, `upload_type=resumable`, `caption`, `share_to_feed=true`, gerekirse `is_ai_generated=true` → `{ id, uri }`
   2. `POST {uri}` (`https://rupload.facebook.com/ig-api-upload/<sürüm>/<konteyner>`) — başlıklar `Authorization: OAuth …`, `offset: 0`, `file_size: <bayt>`; gövde videonun ham baytları → `{"success": true}`. Yanıttaki adres `https://rupload.facebook.com/` ile başlamıyorsa video ve anahtar gönderilmez (`INSTAGRAM_HATASI`).
2. **Tünel (`tunel`):**
   1. **Video sunucusu:** Konteyner içinde yalnızca `127.0.0.1`'i dinleyen küçük bir HTTP sunucusu, **yalnızca bu videoyu** rastgele bir yolda sunar (`/<32 onaltılık>/video.mp4`, `video/mp4`, aralık/Range destekli). Başka her yol (`/saglik`, `/isler`, `veri/` dosyaları…) 404 alır. Aracın API'si (8000) tünele bağlı değildir.
   2. **Cloudflare Quick Tunnel:** `cloudflared` (imajın içinde, `cloudflare/cloudflared:2026.11.0`'dan) yalnızca bu sunucuya yönlenir ve `https://<rastgele>.trycloudflare.com` adresi alır; hesap gerekmez. Araç videonun tünelden `video/mp4` olarak geldiğini doğrular (yeni adın yerel DNS'te "bulunamadı" olarak önbelleğe alınmaması için kontrol 1.1.1.1 / 8.8.8.8 ile çözer).
   3. `POST /{INSTAGRAM_USER_ID}/media` — `media_type=REELS`, `video_url`, `caption`, `share_to_feed=true`, gerekirse `is_ai_generated=true` → konteyner kimliği
   4. **Tünel kapanır** (başarılı veya hatalı; yayın bittikten sonra): önce video sunucusu durur, sonra `cloudflared` sonlandırılır; video artık o adresten sunulmaz.
3. **Ortak adımlar** (`INSTAGRAM_GRAPH_URL`/`INSTAGRAM_GRAPH_SURUM`, varsayılan `https://graph.facebook.com/v27.0`):
   1. `GET /{konteyner}?fields=status_code,status` — `FINISHED` olana kadar (varsayılan 10 sn aralık, en fazla 300 sn); `ERROR`/`EXPIRED` → `INSTAGRAM_HATASI`
   2. `POST /{INSTAGRAM_USER_ID}/media_publish` — `creation_id` → medya kimliği
   3. `GET /{medya_id}?fields=permalink` (alınamazsa yayın yine başarılıdır; `permalink` şemada isteğe bağlıdır)

### Çift paylaşım koruması

Yeniden deneme aynı videoyu ikinci kez paylaşmaz. Instagram, `media_publish` isteğine hata döndüğü hâlde gönderiyi yayınlamış olabilir; bu yüzden hataya güvenilmez, hesaba bakılır:

1. `media_publish`'ten hemen önce `<calistirma_klasoru>/yayin-denemesi.json` (`yayin-denemesi`) yazılır: konteyner kimliği ve `asama: yayin_istendi`. Başarılı yanıttan sonra `asama: yayinlandi` ve `medya_id` olur.
2. `media_publish` hata verirse kısa bir beklemeden sonra hesabın son 50 gönderisine bakılır (`GET /{INSTAGRAM_USER_ID}/media`). Açıklaması aynı olan gönderi varsa yayın başarılı sayılır; yoksa hata döner.
3. Yeniden denemede (önceki deneme kaydı varsa veya kayıt `yayin_hatasi` ise):
   - `asama: yayinlandi` → Instagram'a yayın isteği gitmez, yalnızca sonuç kaydedilir.
   - Gönderi hesapta bulunursa → yayınlanmaz, bulunan gönderi kaydedilir.
   - Bulunamazsa önceki konteynere bakılır: `FINISHED` → aynı konteyner yayınlanır (video yeniden yüklenmez); `ERROR` / `EXPIRED` → yeni konteyner açılır; `PUBLISHED` → `YAYIN_DOGRULANAMADI`, yayınlanmaz.
   - Hesap listesi, önceki konteyner veya deneme kaydı okunamazsa **yayınlanmaz**.

Erişim anahtarı URL'ye veya gövdeye değil `Authorization` başlığına konur (`graph.facebook.com`'da `Bearer …`, `rupload.facebook.com`'da `OAuth …`); yanıtlarda, iş sonuçlarında ve kayıtlarda (log) görünmez. `cloudflared` alt sürecine aracın ortam değişkenleri (anahtar dahil) verilmez.

Instagram'da yayınlandıktan **sonra** kayıt yazılamazsa (ör. kilit alınamadı) iş `YAYIN_KAYDEDILEMEDI` ile biter, mesajda `medya_id` yazar ve kayıt **`yayin_hatasi` yapılmaz**. Yeniden denemede gönderi yeniden paylaşılmaz, yalnızca kayıt tamamlanır.

## Ortam değişkenleri

| Ad | Gizli mi | Açıklama |
|---|---|---|
| `INSTAGRAM_ACCESS_TOKEN` | **Evet** | Yalnızca gerçek mod; kökteki `.env` içinde (`env_file`) |
| `INSTAGRAM_USER_ID` | Hayır (hesap kimliği) | Yayın yapılacak Instagram hesabının kimliği; `.env` içinde |
| `INSTAGRAM_GRAPH_URL` | Hayır | Varsayılan `https://graph.facebook.com` (`compose.yml`) |
| `INSTAGRAM_GRAPH_SURUM` | Hayır | Graph API sürümü, varsayılan `v27.0` (`compose.yml`) |
| `INSTAGRAM_YUKLEME_YONTEMI` | Hayır | `dogrudan` (varsayılan; video `rupload.facebook.com`'a yüklenir) veya `tunel` (yedek; Quick Tunnel + `video_url`) |
| `TUNEL_PROTOKOLU` | Hayır | Yalnızca `tunel` yönteminde: `cloudflared` bağlantısı, `http2` (varsayılan, TCP) veya `quic` |
| `TUNEL_ACILMA_SURESI_SN` | Hayır | Yalnızca `tunel` yönteminde: tünelin açılıp videonun erişilebilir olması için en fazla bekleme, varsayılan `90` |
| `INSTAGRAM_DURUM_ARALIGI_SN` / `INSTAGRAM_DURUM_SURESI_SN` | Hayır | Konteyner durumunu sorma aralığı / en fazla bekleme, varsayılan `10` / `300` |
| `AYARLAR_DOSYASI` | Hayır | Ayar dosyası yolu, varsayılan `/app/ayarlar.json` |
| `SOZLESME_KLASORU` | Hayır | Şemalar, varsayılan `/app/sozlesme` (salt okunur bağlanır) |
| `INSTAGRAM_YAYINLA_PORT` | Hayır | Ana bilgisayardaki port, varsayılan `8106` |
| `UID`, `GID` | Hayır | Konteyner kullanıcısı (kökteki `.env`), varsayılan `1000` |

## Hata kodları

| Kod | Nerede | Anlamı | Onay kaydı |
|---|---|---|---|
| `GECERSIZ_ISTEK` | HTTP 422 | Gövde JSON değil veya şemaya uymuyor (ör. `video_id` yok); iş oluşturulmaz | değişmez |
| `IS_BULUNAMADI` | HTTP 404 | Bilinmeyen `is_id` | — |
| `ONAY_YOK` | iş hatası | Video listede yok veya durumu `onaylandi` / `yayin_hatasi` değil; Instagram'a istek yok, tünel yok | **değişmez** |
| `HESAP_YOK` | iş hatası | Videonun içerik alanının bağlı hesabı yok: kayıttaki `hesap` `ana` değil veya `hesap` yok ve `icerik_alani` `bilim` değil (`sozlesme/README.md` → "Hesap kuralı"); Instagram'a istek yok, tünel yok | **değişmez** |
| `YAYIN_SURUYOR` | iş hatası | Aynı video için başka bir yayın işi sürüyor | değişmez |
| `ONAY_LISTESI_OKUNAMADI` | iş hatası | Onay listesi yok, JSON değil veya `onay-listesi` şemasına uymuyor | değişmez |
| `GECERSIZ_YOL` | iş hatası | `onay_listesi_dosyasi` / `calistirma_klasoru` `veri/` dışında veya `video_dosyasi` çalıştırma klasörü dışında | liste yolu için değişmez; kayıttaki yol için `yayin_hatasi` |
| `VIDEO_BULUNAMADI` | iş hatası | `<calistirma_klasoru>/<video_dosyasi>` yok | `yayin_hatasi` |
| `ANAHTAR_YOK` | iş hatası | Gerçek mod, `INSTAGRAM_ACCESS_TOKEN` boş | `yayin_hatasi` |
| `HESAP_KIMLIGI_YOK` | iş hatası | Gerçek mod, `INSTAGRAM_USER_ID` boş | `yayin_hatasi` |
| `TUNEL_ACILAMADI` | iş hatası | Yalnızca `tunel` yönteminde: Quick Tunnel adresi alınamadı veya video tünelden erişilemedi | `yayin_hatasi` |
| `ANAHTAR_GECERSIZ` | iş hatası | Instagram anahtarı reddetti (kod 190: geçersiz, iptal edilmiş, süresi dolmuş) | `yayin_hatasi` |
| `YETKI_YOK` | iş hatası | Anahtarın yayın izni yok (kod 10/200; `instagram_content_publish`) | `yayin_hatasi` |
| `PAYLASIM_SINIRI` | iş hatası | Instagram istek veya 24 saatlik paylaşım sınırı (kod 4/17/32/613, alt kod 2207042) | `yayin_hatasi` |
| `INSTAGRAM_HATASI` | iş hatası | Instagram'ın diğer hataları; video işlenemedi (`status_code: ERROR/EXPIRED`) ve doğrudan yüklemenin reddedilmesi dahil. Mesajda Instagram'ın kodu yazar | `yayin_hatasi` |
| `INSTAGRAM_ZAMAN_ASIMI` | iş hatası | Instagram videoyu `INSTAGRAM_DURUM_SURESI_SN` içinde işlemedi | `yayin_hatasi` |
| `BAGLANTI_HATASI` | iş hatası | Instagram'a veya yükleme adresine ulaşılamadı (ağ) | `yayin_hatasi` |
| `KILIT_ALINAMADI` | iş hatası | Onay listesi kilidi süresinde alınamadı (sahte modda; `yayin.json` geri alınır) | değişmez |
| `ONAY_LISTESI_YAZILAMADI` | iş hatası | Kayıt kilit altındayken listeden silinmiş veya güncellenen liste şemaya uymuyor | değişmez |
| `YAYIN_KAYDEDILEMEDI` | iş hatası | Gönderi Instagram'da **yayınlandı** ama kayıt yazılamadı; mesajda `medya_id` | **`yayin_hatasi` yapılmaz** |
| `YAYIN_DOGRULANAMADI` | iş hatası | Instagram önceki denemenin konteynerini yayınlanmış gösteriyor ama gönderi hesapta bulunamadı; ikinci gönderi açılmadı. Hesabı kontrol edin | `yayin_hatasi` |
| `DENEME_KAYDI_OKUNAMADI` | iş hatası | `yayin-denemesi.json` bozuk; önceki denemenin sonucu bilinmediği için yayınlanmadı | `yayin_hatasi` |
| `DOSYA_YAZILAMADI` | iş hatası | `yayin.json` veya onay listesi yazılamadı (izin, disk) | `yayin_hatasi` |
| `SONUC_GECERSIZ` | iş hatası | Sonuç `yayin-sonucu` şemasına uymadı | `yayin_hatasi` |
| `BEKLENMEYEN_HATA` | iş hatası | Beklenmeyen hata; servis çökmez | `yayin_hatasi` |
