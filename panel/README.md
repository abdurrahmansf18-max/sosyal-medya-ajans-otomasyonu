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

Ayarlar ekranı test için olan `sahte` değerini ve seslendirme aracının desteklemediği `cevrimdisi` değerini listelemez (`src/lib/ayarlar.ts`). Araçları sahte modda denemek için değer test ayar dosyasına yazılır; dosyada kayıtlıysa panelden başka bir ayar kaydedilince korunur.

### Sahte çalıştırıcı (yalnızca test)

`sahte-calistirici/sunucu.ts` — gerçek orkestratör çalıştırıcısının **yerine geçmez**. Compose'da `test` profilindedir (normal `docker compose up` ile başlamaz); servis adı `sahte-calistirici` (sözleşme: `orkestrator` olamaz), Docker ağında `http://sahte-calistirici:8000`, ana bilgisayarda `127.0.0.1:8190`.

- `sozlesme/README.md` → "Panel ↔ orkestratör çalıştırıcısı"ndaki dört uç nokta: `POST /calistir` (gövde `calistir-istegi` şemasıyla doğrulanır; uymazsa 422 `GECERSIZ_ISTEK`; yanıt 202 `calistir-yaniti`), `GET /calistirmalar`, `GET /calistirmalar/{id}` (yoksa 404 `CALISTIRMA_BULUNAMADI`), `GET /calistirmalar/{id}/olaylar` (SSE: `data: <olay>`, geçmiş olaylar baştan, `tur: bitis` sonrası kapanır).
- Aldığı her `POST /calistir` gövdesini **`veri/sahte-calistirici/istekler.jsonl`** dosyasına yazar (testte doğrulamak için).
- Yeni çalıştırma için `veri/calistirmalar/<YYYY-AA-GG-n>/` açar ve adımları `SAHTE_OLAY_SN` (varsayılan 1 sn) aralıklarla ilerleterek olay yazar; onay listesine video eklemez.

## Ekranlar

| Ekran | Yol | İçerik |
|---|---|---|
| Özet | `/` | Kullanıcı odaklı sade özet: onay bekleyen, yayına hazır/yayında ve sistem durumu kartları; öncelikli eylem şeridi, son videolar (İzle / Yayınla) ve kapalı teknik servis durumu açılır paneli. Daraltılabilir sol menü, koyu/açık tema ve `Ctrl+K` komut paleti tüm ekranlarda geçerlidir. |
| Canlı Akış | `/canli` | Etkileşimli 3B izometrik sistem ve ajan haritası (Orkestratör ↔ Şef ↔ 7 alt ajan ↔ n8n ↔ araçlar/Instagram). Aktif çalıştırma varsa SSE üzerinden anlık geçişleri canlı ışıklı akış çizgileriyle gösterir; boşta iken örnek akış önizlemesi ve tek tıkla yeni video başlatma sunar. |
| Onay | `/onay` | Yalnızca `bekliyor` videolar: 9:16 video oynatıcı, isteğe bağlı Reels güvenli alan rehberi, başlık, açıklama, etiketler, karar veren (`hoca`, `lider-test`, diğer) ve isteğe bağlı not ile "Onayla" / "Reddet". Onaylanan video otomatik olarak yayına alınır; paylaşım zamanlaması açıksa sırasına girer. 8 sn'de bir otomatik yenilenir (yazarken duraklar). |
| Paylaşım Zamanlaması | `/ayarlar` (en alttaki kart) | Otomatik paylaşımı açma/kapama, haftanın günleri ve saatleri, sıradaki paylaşımlar. Ayarlar formundan ayrı kaydedilir. |
| Videolar (Geçmiş) | `/gecmis` | 2 sütunlu kompakt kart ızgarası, dönem (`Tüm zamanlar` / `Bugün` / `Son 7 gün`) ve durum süzgeci, arama, sayfalama (`12`/sayfa) ve 9:16 izleme modalı; karar veren, ret notu, Instagram bağlantısı, yayın hata mesajı. `onaylandi` → **Yayınla**, `yayin_hatasi` → **Yeniden dene** (yedek/elle tetikleme). |
| Analiz | `/analiz` | Paylaşılan Instagram Reels performans verileri (izlenme, erişim, etkileşim, alan karşılaştırması), analiz ajanının özeti, öne çıkan gönderiler, sonraki video önerileri ve tek tıkla canlı **Analizi Güncelle** düğmesi. Ajanların okuduğu `veri/analiz/` ve `veri/istatistik/` dosyalarıyla birebir senkronizedir. |
| Çalıştırmalar | `/calistirmalar` | Tek satırlık sade başlatma çubuğu (İçerik / Analiz + isteğe bağlı not), üstte sabit aktif çalıştırma şeridi, tür/durum/arama süzgeci ve günlere göre katlanabilir geçmiş listesi (Bugün açık, eski günler kapalı; 7 gün sayfalı). |
| Çalıştırma ayrıntısı | `/calistirmalar/{id}` | Tıklanabilir yatay boru hattı akışı (Claude / n8n rozetli), adım süre şelalesi, çalıştırmanın hata kodu ve mesajı. Olaylar canlı akar (SSE); kaynağa, türe ve metne göre süzülebilir; açılır JSON `veri` detayı içerir. |
| n8n Akışları | `/akislar` | Canlı 3B izometrik akış haritası (Tetikleyici → n8n Akışları → Çıktı/Araçlar; canlı etkinlik ve çalışma durumları) ve altında tek satırlık sade akış listesi ile **n8n'de aç** bağlantıları. 5 sn'de bir yenilenir. |
| Sohbet | `/sohbet` | Şefle yalın konuşma arayüzü: konuşmalar listesi, hazır örnek sorular, canlı mesaj akışı ve kalıcı oturum (`?id=<sohbet_id>`). |
| Ayarlar | `/ayarlar` | Video türü (`otomatik`: ajan günde 2 insanlı gerçek + 1 animasyon seçer, `gercek` veya `animasyon`) ve üretim modelleri (`wan_uret`, `gorsel_uret`, `seslendir`); **Hesap Bağlantıları**: isteğe bağlı ElevenLabs ve Higgsfield hesabı (anahtar girişi, bağlantı testi, ses/model seçimi); **Ajan Modelleri** (Karma / Tam Opus, Opus ve Sonnet effort'u, ajan ajan elle ayar); Docker servis adresleri kapalı *Gelişmiş* bölümündedir. |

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
- **`veri/yayin-takvimi.json`** (şema `yayin-takvimi`): Paylaşım gün ve saatleri; tek yazıcısı paneldir, atomik yazılır. Saatler sıralanır ve tekilleştirilir; saatsiz takvim açılamaz (`GECERSIZ_TAKVIM`). Kurallar: `sozlesme/README.md` → "Yayın takvimi".
- **Paylaşım uyarısı:** Paylaşılamayan video ve çalışmayan zamanlayıcı her sayfanın üstünde gösterilir (30 sn'de bir yenilenir). Otomatik yeniden denenecekse zamanı, denenmeyecekse nedeni yazar; "Şimdi dene" yayını hemen başlatır. İzin verilirse masaüstü bildirimi de gönderilir (panel açıkken).
- **Yayın isteği:** Panel `{"tur": "yayin", "video_id": ...}` isteğini yalnızca `onaylandi` ve `yayin_hatasi` durumundaki video için gönderir; sunucu tarafında da kontrol edilir (`YAYINLANAMAZ`).
- **`gizli/.env`** (`gizli/README.md`): Yalnızca "Hesap Bağlantıları"nda girilen ElevenLabs / Higgsfield anahtarları; atomik ve `0600` izniyle yazılır. Kaydedilen anahtar tarayıcıya geri gönderilmez, yalnızca son dört karakteri gösterilir. Anahtarı değiştiren istekler başka sitelerden kabul edilmez (`KOKEN_REDDEDILDI`). Görünüş: `panel/ekran/hesap-baglantilari.png` (taklit yanıtlarla).

## Yapılandırma

| Ad | Varsayılan | Açıklama |
|---|---|---|
| `AYARLAR_DOSYASI` | `/app/ayarlar.json` | Ayar dosyası (panel için yazılabilir bağlanır). Test: `/app/veri/ayarlar.test.json`. `compose.yml`'da sabit yazılmaz. |
| Veri klasörü | `/app/veri` | Kökteki `veri/` (çalışma dizini `/app`; `veri/...` yolları buna görelidir). `CALISMA_DIZINI` ile değiştirilebilir. |
| `GIZLI_DOSYASI` | `/app/gizli/.env` | Panelden girilen hesap anahtarları (`gizli/` yazılabilir bağlanır). |
| Çalıştırıcı adresi | `ayarlar.json` → `servisler.orkestrator` | Her istekte yeniden okunur. |
| `SOZLESME_KLASORU` | `/app/sozlesme` | Şemalar (salt okunur bağlanır). |
| `CALISTIRICI_ZAMAN_ASIMI_MS` | `2500` | Çalıştırıcıya istek zaman aşımı. |
| `PANEL_PORT` | `3000` | Ana bilgisayarda yalnızca `127.0.0.1`. |
| `SAHTE_CALISTIRICI_PORT`, `SAHTE_OLAY_SN` | `8190`, `1` | Yalnızca sahte çalıştırıcı (test). |
| `UID`, `GID` | `1000` | Konteyner kullanıcısı (kökteki `.env`). |

## Panel API'si (tarayıcı ↔ panel sunucusu)

| Uç nokta | Açıklama |
|---|---|
| `GET /api/sistem` | Servis `/saglik` yoklamaları, ayar özeti (gizli bilgi yok), video/çalıştırma sayıları ve `veri/hafiza/` özeti |
| `GET /api/analiz` | Paylaşılan Instagram Reels istatistikleri, alan bazlı performans, en güncel analiz ajanı raporu, konu önerileri ve geçmiş raporlar |
| `GET /api/calistirmalar` | `{liste, calistirici: {erisilebilir, adres, hata?}}` (çalıştırıcı, yoksa veri klasörü) |
| `GET /api/calistirmalar/{id}` | `durum.json` (veri klasöründen) |
| `GET /api/calistirmalar/{id}/olaylar` | SSE (çalıştırıcıdan aktarılır; yoksa `olaylar.jsonl`) |
| `POST /api/calistir` | `{tur, not?}` (`tur`: `icerik` veya `analiz`) → çalıştırıcı `POST /calistir` |
| `POST /api/calistirmalar/{id}/iptal` | Çalışan veya sıradaki çalıştırmayı durdurur (`POST /calistirmalar/{id}/iptal`) |
| `GET`/`PUT /api/yayin-takvimi` | `{takvim, plan, plan_hatasi?}` (plan: çalıştırıcının `GET /yayin-plani` yanıtı) / takvimi `{etkin, gunler}` ile kaydeder. Takvim açıkken `POST /api/onay` yayın başlatmaz, `takvimde: {zaman?}` döner |
| `POST /api/yayinla` | `{video_id}` → yalnızca `onaylandi`/`yayin_hatasi` için `POST /calistir {tur: "yayin", video_id}` |
| `GET /api/onay-listesi` | Videolar + `video_var` |
| `POST /api/onay` | `{video_id, karar, karar_veren, not?}` (`karar`: `onaylandi` veya `reddedildi`; `onaylandi` durumunda yayını otomatik başlatır) |
| `GET`/`PUT /api/ayarlar` | Ayarlar + şemadaki seçenekler + ajanların geçerli modeli ve effort'u (`ajan_modelleri`) / doğrulayıp kaydet |
| `GET /api/baglantilar` | ElevenLabs ve Higgsfield bağlantı durumu (servislerin `GET /baglanti` yanıtı; servis kapalıysa `hata`) |
| `PUT`/`DELETE /api/baglantilar/{elevenlabs\|higgsfield}` | Anahtarı kaydeder / kaldırır; yanıtta anahtar yoktur |
| `POST /api/baglantilar/{…}/test` | Servisin `POST /baglanti/test` sonucu |
| `GET`/`POST /api/sohbetler`, `GET /api/sohbetler/{id}`, `POST /api/sohbetler/{id}/mesajlar`, `GET /api/sohbetler/{id}/akis?sira=` | Çalıştırıcının konuşma uçlarına aracılık (SSE dahil); `SOHBET_BULUNAMADI` (404), `SOHBET_MESGUL` (409) |
| `GET /api/video/{video_id}` | Onay listesindeki kaydın videosu (`video/mp4`, Range destekli) |

Hata yanıtları `{kod, mesaj}`: `CALISTIRICI_ERISILEMIYOR` (502), `GECERSIZ_ISTEK` (422), `GECERSIZ_AYAR` (422), `GECERSIZ_ANAHTAR` / `GECERSIZ_SAGLAYICI` (422), `KOKEN_REDDEDILDI` (403), `SERVIS_ULASILAMIYOR` (503), `KARAR_VERILMIS` (409), `YAYINLANAMAZ` (409), `VIDEO_BULUNAMADI` / `VIDEO_DOSYASI_YOK` / `CALISTIRMA_BULUNAMADI` (404), `KILIT_ALINAMADI` (503).
