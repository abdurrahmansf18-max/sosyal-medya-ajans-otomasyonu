# istatistik-al

Yayınlanan gönderilerin Instagram verilerini (izlenme, erişim, beğeni, yorum, kaydetme, paylaşım) toplar. Sonuç analiz ajanının raporuna girdi olur.

- TypeScript + Fastify, Docker'da **8000** portu. Docker ağında: `http://istatistik-al:8000`; ana bilgisayarda yalnızca `127.0.0.1:8107` (`ISTATISTIK_AL_PORT` ile değiştirilebilir).
- API ve dosya biçimleri: `sozlesme/README.md` → "Araçların ortak HTTP API'si". İstek şeması `istatistik-al-istegi`, sonuç şeması `istatistik`.

## Başlatma ve test

Depo kökünden (`veri/` kurulumda oluşturulur: `mkdir -p veri`):

```bash
# Servisi derleyip başlat
docker compose up -d --build istatistik-al

# Testler (Vitest, Docker içinde; internet gerekmez, Instagram taklit edilir)
docker compose run --rm --no-deps -w /opt/istatistik-al istatistik-al npm test

# Sağlık
curl -s 127.0.0.1:8107/saglik
```

Testte modu değiştirmek için kökteki `ayarlar.json` değiştirilmez; test kopyası kullanılır (sözleşme → "Test ayarları"):

```bash
cp ayarlar.json veri/ayarlar.test.json      # instagram.yayin_modu değerini düzenle
AYARLAR_DOSYASI=/app/veri/ayarlar.test.json docker compose up -d istatistik-al
```

## API

| Uç nokta | Yanıt |
|---|---|
| `GET /saglik` | `{"durum":"ok","arac":"istatistik-al","surum":"1.0.0","mod":"sahte"}`; gerçek modda `mod: "yok"` |
| `POST /isler` | Gövde `istatistik-al-istegi`. HTTP 202 + `{"is_id":"is-…","durum":"bekliyor"}` |
| `GET /isler/{is_id}` | `is-durumu`: `tamamlandi` (`sonuc`: `istatistik`) veya `hata` (`hata.kod`, `hata.mesaj`) |

Örnek istek (`sozlesme/ornekler/istatistik-al-istegi.json`):

```json
{ "medya_idleri": ["17900000000000001", "17900000000000002"], "cikti_dosyasi": "veri/istatistik/2026-12-05.json" }
```

İstekte `cikti_dosyasi` varsa sonuç bu dosyaya da atomik yazılır (yol `veri/` ile başlar ve çalışma dizinine, `/app`, görelidir; `veri/` dışına yazılmaz). İşler bellekte tutulur; servis yeniden başlarsa eski `is_id`'ler 404 döner.

## Modlar

Mod `ayarlar.json` → `instagram.yayin_modu` değerinden gelir; dosya **her işte ve her `/saglik` isteğinde yeniden okunur**. Dosya okunamazsa **sahte** kullanılır.

| Mod | Davranış |
|---|---|
| `sahte` | Instagram'a ve internete istek gönderilmez. İstekteki **her medya kimliği için** `sozlesme/ornekler/istatistik.json` içindeki ilk gönderinin sayısal değerleri o kimlikle döner; `toplama_zamani` o anki zamandır. Sahtelik `/saglik` → `mod: "sahte"` ile görülür (şemada işaret alanı yoktur). |
| `gercek` | Instagram Graph API'den okunur (aşağıda). `INSTAGRAM_ACCESS_TOKEN` yoksa iş `ANAHTAR_YOK` ile biter. |

## Instagram'dan okuma (gerçek mod)

Erişim anahtarı Meta iş portföyündeki bir **sistem kullanıcısının** anahtarıdır ve `https://graph.facebook.com` adresinde çalışır (`graph.instagram.com` bu anahtarı kabul etmez; ayrıntı `docs/arastirma/istatistik-al.md`). Anahtar URL'ye değil `Authorization: Bearer …` başlığına konur; yanıtlarda ve kayıtlarda (log) görünmez.

Her medya kimliği için:

1. `GET /{medya_id}?fields=id,permalink,timestamp,like_count,comments_count`
2. `GET /{medya_id}/insights?metric=<metrik>`: her metrik ayrı istenir; böylece medya türünün desteklemediği bir metrik yalnızca o alanı boş bırakır.

| Şema alanı | Instagram kaynağı |
|---|---|
| `permalink` | medya alanı `permalink` |
| `yayin_zamani` | medya alanı `timestamp` (UTC ISO 8601'e çevrilir) |
| `begeni` | medya alanı `like_count` |
| `yorum` | medya alanı `comments_count` |
| `izlenme` | insights metriği `views` |
| `erisim` | insights metriği `reach` |
| `kaydetme` | insights metriği `saved` |
| `paylasim` | insights metriği `shares` |

**Uydurma değer yok:** Instagram'ın vermediği değer sonuca yazılmaz (alan hiç bulunmaz); sıfırla veya tahminle doldurulmaz. Bilinen durumlar:

- Hesap sahibi beğeni sayısını gizlemişse `like_count` gelmez → `begeni` yazılmaz.
- Medya türünün desteklemediği metrik Instagram'dan hata (kod 100) döner → o alan yazılmaz (ör. bazı eski veya farklı türdeki gönderilerde `shares`).
- Instagram'ın artık vermediği eski metrikler (`impressions`, `plays`) kullanılmaz; izlenme için `views` okunur.

## Ortam değişkenleri

| Ad | Gizli mi | Açıklama |
|---|---|---|
| `INSTAGRAM_ACCESS_TOKEN` | **Evet** | Yalnızca gerçek mod; kökteki `.env` içinde (`env_file`) |
| `INSTAGRAM_GRAPH_URL` | Hayır | Varsayılan `https://graph.facebook.com` (`compose.yml`) |
| `INSTAGRAM_GRAPH_SURUM` | Hayır | Graph API sürümü, varsayılan `v27.0` (`compose.yml`) |
| `AYARLAR_DOSYASI` | Hayır | Ayar dosyası yolu, varsayılan `/app/ayarlar.json` |
| `SOZLESME_KLASORU` | Hayır | Şemalar ve sahte mod örneği, varsayılan `/app/sozlesme` (salt okunur bağlanır) |
| `ISTATISTIK_AL_PORT` | Hayır | Ana bilgisayardaki port, varsayılan `8107` |
| `UID`, `GID` | Hayır | Konteyner kullanıcısı (kökteki `.env`), varsayılan `1000` |

`INSTAGRAM_USER_ID` bu araçta kullanılmaz; istatistikler medya kimlikleriyle okunur.

## Hata kodları

| Kod | Nerede | Anlamı |
|---|---|---|
| `GECERSIZ_ISTEK` | HTTP 422 | Gövde JSON değil veya şemaya uymuyor (ör. boş `medya_idleri`); iş oluşturulmaz |
| `IS_BULUNAMADI` | HTTP 404 | Bilinmeyen `is_id` |
| `GECERSIZ_YOL` | iş hatası | `cikti_dosyasi` `veri/` dışında; Instagram'a istek gönderilmez |
| `ANAHTAR_YOK` | iş hatası | Gerçek mod, `INSTAGRAM_ACCESS_TOKEN` boş; Instagram'a istek gönderilmez |
| `ANAHTAR_GECERSIZ` | iş hatası | Instagram anahtarı reddetti (kod 190: geçersiz, iptal edilmiş veya süresi dolmuş) |
| `YETKI_YOK` | iş hatası | Anahtarın bu medya için izni yok (kod 10/200; ör. `instagram_manage_insights` eksik) |
| `MEDYA_BULUNAMADI` | iş hatası | Medya kimliği yok veya bu hesaba ait değil; dosya yazılmaz, uydurma değer yok |
| `INSTAGRAM_HATASI` | iş hatası | Instagram'ın diğer hataları (ör. istek sınırı); mesajda Instagram'ın kodu yazar |
| `BAGLANTI_HATASI` | iş hatası | Instagram'a ulaşılamadı (ağ) |
| `ORNEK_BULUNAMADI` | iş hatası | Sahte modda `/app/sozlesme/ornekler/istatistik.json` okunamadı |
| `DOSYA_YAZILAMADI` | iş hatası | `cikti_dosyasi` yazılamadı (izin, disk) |
| `SONUC_GECERSIZ` | iş hatası | Sonuç `istatistik` şemasına uymadı (dosya yazılmaz) |
| `BEKLENMEYEN_HATA` | iş hatası | Beklenmeyen hata; servis çökmez |

Bir medya kimliğinde hata olursa iş tümüyle `hata` ile biter ve `cikti_dosyasi` yazılmaz (eksik veya karışık sonuç yazılmaz).
