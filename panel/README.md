# panel — yönetim ve onay paneli

Hocanın ve ekibin sistemi tek ekrandan yönettiği web paneli: çalıştırma başlatma, ajanları canlı izleme, videoyu izleyip **onaylama / reddetme**, geçmiş ve ayarlar. Next.js 16 (App Router) + Tailwind CSS 4 + TypeScript; testler Vitest. Arayüz Türkçedir (font: Noto Sans, Türkçe harfler dahil).

Panel giriş sistemi içermez (V1); bu yüzden yalnızca yerel bilgisayardan açılır: **http://127.0.0.1:3000**.

## Başlatma

Depo kökünden (`veri/` kurulumda oluşturulur: `mkdir -p veri`):

```bash
docker compose up -d --build panel        # http://127.0.0.1:3000
```

Çalıştırıcının adresi `ayarlar.json` → `servisler.orkestrator`'dır (gerçek sistemde `http://orkestrator:8000`).

## Test (sahte çalıştırıcıyla)

```bash
# 1) Test verisini kur (var olan veri/calistirmalar, veri/onay-listesi.json silinmez, veri/yedek/<zaman>/ altına taşınır)
docker compose run --rm --no-deps panel node /opt/panel/betikler/test-verisi-kur.mjs

# 2) Paneli test ayar kopyasıyla ve sahte çalıştırıcıyla başlat (kökteki ayarlar.json değişmez)
AYARLAR_DOSYASI=/app/veri/ayarlar.test.json docker compose --profile test up -d --build panel sahte-calistirici

# 3) Otomatik testler (Vitest, Docker içinde)
docker compose run --rm --no-deps -w /opt/panel panel npm test
```

Test verisi (`betikler/test-verisi-kur.mjs`):

| Kaynak | Hedef |
|---|---|
| `sozlesme/ornekler/onay-listesi.json` | `veri/onay-listesi.json` (beş video: `bekliyor`, `onaylandi`, `reddedildi`, `yayinlandi`, `yayin_hatasi`) |
| `sozlesme/ornekler/calistirma/2026-12-04-1/` | `veri/calistirmalar/2026-12-04-1/` (`onay_bekliyor`, sekiz adım, `son-video.mp4`) |
| `panel/ornek-veri/calistirmalar/` | `2026-12-04-3` (`calisiyor`), `2026-12-03-1` (`hata`), `2026-11-28-2` (yayın), `2026-11-30-2` (analiz) |
| `sozlesme/ornekler/ayarlar.json` + `servisler.orkestrator: http://sahte-calistirici:8000` | `veri/ayarlar.test.json` |

Örnek onay listesindeki `2026-11-27-1` … `2026-11-30-1` çalıştırmalarının klasörleri yoktur; panel çökmez, "Video bulunamadı" uyarısı gösterir.

### Sahte çalıştırıcı (yalnızca test)

`sahte-calistirici/sunucu.ts` — gerçek orkestratör çalıştırıcısının **yerine geçmez**. Compose'da `test` profilindedir (normal `docker compose up` ile başlamaz); servis adı `sahte-calistirici` (sözleşme: `orkestrator` olamaz), Docker ağında `http://sahte-calistirici:8000`, ana bilgisayarda `127.0.0.1:8190`.

- `sozlesme/README.md` → "Panel ↔ orkestratör çalıştırıcısı"ndaki dört uç nokta: `POST /calistir` (gövde `calistir-istegi` şemasıyla doğrulanır; uymazsa 422 `GECERSIZ_ISTEK`; yanıt 202 `calistir-yaniti`), `GET /calistirmalar`, `GET /calistirmalar/{id}` (yoksa 404 `CALISTIRMA_BULUNAMADI`), `GET /calistirmalar/{id}/olaylar` (SSE: `data: <olay>`, geçmiş olaylar baştan, `tur: bitis` sonrası kapanır).
- Aldığı her `POST /calistir` gövdesini **`veri/sahte-calistirici/istekler.jsonl`** dosyasına yazar (testte doğrulamak için).
- Yeni çalıştırma için `veri/calistirmalar/<YYYY-AA-GG-n>/` açar ve adımları `SAHTE_OLAY_SN` (varsayılan 1 sn) aralıklarla ilerleterek olay yazar; onay listesine video eklemez.

## Ekranlar

| Ekran | Yol | İçerik |
|---|---|---|
| Çalıştırmalar | `/calistirmalar` | Liste (kimlik, tür, durum, başlangıç/bitiş, `video_id`; 3 sn'de bir yenilenir). "Çalıştır": İçerik veya Analiz + isteğe bağlı not; yanıttaki `calistirma_id` gösterilir. Çalıştırıcıya ulaşılamazsa sayfa çökmez: liste veri klasöründen gösterilir, uyarı görünür, "Çalıştır" anlaşılır hata verir. |
| Çalıştırma ayrıntısı | `/calistirmalar/{id}` | Adımlar (durum, **yürüten**: şef, n8n akışı ya da çalıştırıcı; başlangıç, süre, çıktı, hata), çalıştırmanın hata kodu ve mesajı. `durum.json` 2 sn'de bir yeniden okunur. Olaylar canlı akar (SSE; çalıştırıcı yoksa `olaylar.jsonl`'den); her olayın **kaynağı** rozetle görünür (Şef, alt ajan adı, `n8n · <akış>`, Çalıştırıcı) ve olaylar kaynağa göre süzülebilir. Kaynak, olayın `ajan` ve `veri.akis` alanlarından gelir (sözleşme → "Orkestratör ↔ n8n"); bu alanlar olmayan eski çalıştırmalarda adımın yürüteni "—" görünür. |
| Onay | `/onay` | Yalnızca `bekliyor` videolar: oynatıcı, başlık, açıklama, etiketler. Karar veren seçilir (`hoca` varsayılan, `lider-test`, ya da ad yazılır); not isteğe bağlı. "Onayla" / "Reddet". |
| Geçmiş | `/gecmis` | Bütün videolar, duruma göre filtre; karar veren, zaman, ret notu, Instagram bağlantısı, yayın hata mesajı, "video bulunamadı" uyarısı. `onaylandi` → **Yayınla**, `yayin_hatasi` → **Yeniden dene** (başka durumda düğme yok). Geçmiş çalıştırmalar ve ayrıntılarına bağlantı. |
| Akışlar | `/akislar` | n8n akışları (sabit işler): Türkçe adı, ne yaptığı (akışın başındaki notun ilk satırı), etkin / kapalı, kim başlatır, zamanlama (ör. "Her gün 10:00"), son beş çalışması (başarılı / hatalı / sürüyor, zaman, süre) ve her biri için **n8n'de aç** bağlantısı (akış kutular hâlinde açılır; çalışmalar n8n'deki yürütme görünümüne gider). 10 sn'de bir yenilenir. n8n'e ulaşılamazsa veya anahtar yoksa sayfa çökmez, uyarı gösterir; diğer ekranlar etkilenmez. |
| Sohbet | `/sohbet` | Şefle konuşma: konuşmalar listesi, mesajlar (şefin yanıtları ve kullandığı araçlar canlı akar), mesaj kutusu. Şef yanıt yazarken yeni mesaj gönderilemez. Konuşma bağlamı korunur; panel yeniden açılınca kaldığı yerden sürer (`?id=<sohbet_id>`). Çalıştırıcıya ulaşılamazsa anlaşılır hata gösterir. |
| Ayarlar | `/ayarlar` | `wan_uret.mod`, `wan_uret.yerel_model`, `gorsel_uret.mod`, `seslendir.saglayici`, `seslendir.varsayilan_ses`, `instagram.yayin_modu` (seçenekler doğrudan `ayarlar` şemasından) ve servis adresleri. |

## n8n bağlantısı ("Akışlar" ekranı)

Panel, akışları ve son çalışmalarını n8n'in API'sinden okur (yalnızca okuma). Gerekenler (`panel/compose.yml`, değerler kökteki `.env`'den):

| Değişken | Varsayılan | Açıklama |
|---|---|---|
| `N8N_API_KEY` | — | n8n editörü → **Settings → n8n API → Create an API key**; okuma yetkisi yeterli. Yalnızca `.env`'de tutulur, depoya girmez |
| `N8N_ADRESI` | `http://n8n:5678` | Panel sunucusunun n8n'e ulaştığı Docker ağı adresi |
| `N8N_EDITOR_ADRESI` | `http://127.0.0.1:<N8N_PORT>` | Tarayıcıda açılan editör adresi (bağlantılar) |

Görünüşleri: `panel/ekran/akislar.png`, `ayrinti-icerik.png` (adımları ve olayları kimin yaptığı), `ayrinti-icerik-n8n-suzgec.png`, `n8n-kapali-akislar.png`.

Anahtar tanımlı değilse veya n8n kapalıysa "Akışlar" ekranı anlaşılır bir uyarı gösterir. Bu durumda çalıştırmalar `N8N_ULASILAMIYOR` ile biter; panelin diğer ekranları çalışır.

## Panelin yazdığı dosyalar ve kurallar

- **`veri/onay-listesi.json`** (şema `onay-listesi`): Karar yalnızca `bekliyor` durumundaki videoya verilir; verilmiş karar değiştirilemez (`KARAR_VERILMIS`). Sözleşmenin kilit kuralı: `veri/onay-listesi.kilit` klasörüyle kilit (varsa beklenir, 30 sn'den eskisi bayat sayılıp kaldırılır), dosya kilit altında **yeniden okunur**, yalnızca ilgili kaydın `durum` ve `karar` (`karar_veren`, `zaman` UTC ISO 8601, varsa `not`) alanları değişir, şemayla doğrulanır, **atomik** yazılır (geçici dosya + yeniden adlandırma), kilit silinir.
- **`ayarlar.json`** (şema `ayarlar`): Tek dosya olarak bağlandığı için atomik yazılamaz; yeni içerik şemayla (biçim denetimli: servis adresi `uri`) doğrulandıktan sonra dosyanın üzerine **tek seferde** yazılır. Geçersiz içerik yazılmaz, ekranda nedeni gösterilir.
- **Yayın isteği:** Panel `{"tur": "yayin", "video_id": ...}` isteğini yalnızca `onaylandi` ve `yayin_hatasi` durumundaki video için gönderir; sunucu tarafında da kontrol edilir (`YAYINLANAMAZ`).
- **Gizli bilgi yok:** Panel hiçbir anahtar veya token göstermez, istemez, saklamaz; `.env` kullanmaz. `.env.example`'a ekleme yapılmadı.

## Yapılandırma

| Ad | Varsayılan | Açıklama |
|---|---|---|
| `AYARLAR_DOSYASI` | `/app/ayarlar.json` | Ayar dosyası (panel için yazılabilir bağlanır). Test: `/app/veri/ayarlar.test.json`. `compose.yml`'da sabit yazılmaz. |
| Veri klasörü | `/app/veri` | Kökteki `veri/` (çalışma dizini `/app`; `veri/...` yolları buna görelidir). `CALISMA_DIZINI` ile değiştirilebilir. |
| Çalıştırıcı adresi | `ayarlar.json` → `servisler.orkestrator` | Her istekte yeniden okunur. |
| `SOZLESME_KLASORU` | `/app/sozlesme` | Şemalar (salt okunur bağlanır). |
| `CALISTIRICI_ZAMAN_ASIMI_MS` | `2500` | Çalıştırıcıya istek zaman aşımı. |
| `PANEL_PORT` | `3000` | Ana bilgisayarda yalnızca `127.0.0.1`. |
| `SAHTE_CALISTIRICI_PORT`, `SAHTE_OLAY_SN` | `8190`, `1` | Yalnızca sahte çalıştırıcı (test). |
| `UID`, `GID` | `1000` | Konteyner kullanıcısı (kökteki `.env`). |

## Panel API'si (tarayıcı ↔ panel sunucusu)

| Uç nokta | Açıklama |
|---|---|
| `GET /api/calistirmalar` | `{liste, calistirici: {erisilebilir, adres, hata?}}` (çalıştırıcı, yoksa veri klasörü) |
| `GET /api/calistirmalar/{id}` | `durum.json` (veri klasöründen) |
| `GET /api/calistirmalar/{id}/olaylar` | SSE (çalıştırıcıdan aktarılır; yoksa `olaylar.jsonl`) |
| `POST /api/calistir` | `{tur, not?}` (`tur`: `icerik` veya `analiz`) → çalıştırıcı `POST /calistir` |
| `POST /api/yayinla` | `{video_id}` → yalnızca `onaylandi`/`yayin_hatasi` için `POST /calistir {tur: "yayin", video_id}` |
| `GET /api/onay-listesi` | Videolar + `video_var` |
| `POST /api/onay` | `{video_id, karar, karar_veren, not?}` (`karar`: `onaylandi` veya `reddedildi`) |
| `GET`/`PUT /api/ayarlar` | Ayarlar + şemadaki seçenekler / doğrulayıp kaydet |
| `GET`/`POST /api/sohbetler`, `GET /api/sohbetler/{id}`, `POST /api/sohbetler/{id}/mesajlar`, `GET /api/sohbetler/{id}/akis?sira=` | Çalıştırıcının konuşma uçlarına aracılık (SSE dahil); `SOHBET_BULUNAMADI` (404), `SOHBET_MESGUL` (409) |
| `GET /api/video/{video_id}` | Onay listesindeki kaydın videosu (`video/mp4`, Range destekli) |

Hata yanıtları `{kod, mesaj}`: `CALISTIRICI_ERISILEMIYOR` (502), `GECERSIZ_ISTEK` (422), `GECERSIZ_AYAR` (422), `KARAR_VERILMIS` (409), `YAYINLANAMAZ` (409), `VIDEO_BULUNAMADI` / `VIDEO_DOSYASI_YOK` / `CALISTIRMA_BULUNAMADI` (404), `KILIT_ALINAMADI` (503).
