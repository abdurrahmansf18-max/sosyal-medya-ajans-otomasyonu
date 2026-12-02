# seslendir

Senaryonun anlatım metnini Türkçe sese (MP3) çevirir ve her kelimenin seste başladığı/bittiği zamanı verir. Kelime zamanları kurgu aracında altyazıyı sesle eş zamanlı yapmak için kullanılır.

- Python + FastAPI, Docker'da **8000** portu. Docker ağında: `http://seslendir:8000`; ana bilgisayarda yalnızca `127.0.0.1:8104` (`SESLENDIR_PORT` ile değiştirilebilir).
- API ve dosya biçimleri: `sozlesme/README.md` → "Araçların ortak HTTP API'si". İstek şeması `seslendir-istegi`, sonuç şeması `ses-sonucu`.

## Başlatma ve test

Depo kökünden (`veri/` klasörü kurulumda oluşturulur: `mkdir -p veri`):

```bash
# Servisi derleyip başlat
docker compose up -d --build seslendir

# Testler (pytest, Docker içinde; internet gerekmez)
docker compose run --rm --no-deps -w /opt/seslendir seslendir python -m pytest -v

# Sağlık
curl -s 127.0.0.1:8104/saglik
```

Testte sağlayıcıyı değiştirmek için kökteki `ayarlar.json` değiştirilmez; test kopyası kullanılır (sözleşme → "Test ayarları"):

```bash
cp ayarlar.json veri/ayarlar.test.json      # seslendir.saglayici değerini düzenle
AYARLAR_DOSYASI=/app/veri/ayarlar.test.json docker compose up -d seslendir
```

## API

| Uç nokta | Yanıt |
|---|---|
| `GET /saglik` | `{"durum":"ok","arac":"seslendir","surum":"1.0.0","mod":"yok"}`; sahte sağlayıcıda `mod: "sahte"` |
| `POST /isler` | Gövde `seslendir-istegi`. HTTP 202 + `{"is_id":"is-…","durum":"bekliyor"}`. İş arka planda çalışır |
| `GET /isler/{is_id}` | `is-durumu`: `bekliyor` → `calisiyor` → `tamamlandi` (`sonuc`: `ses-sonucu`) veya `hata` (`hata.kod`, `hata.mesaj`) |

Örnek istek (`sozlesme/ornekler/calistirma/2026-12-04-1/istekler/seslendirme.json`):

```json
{ "calistirma_klasoru": "veri/calistirmalar/2026-12-04-1", "metin": "Bu robot kol …",
  "ses": "emel", "hiz": "+0%", "cikti_dosyasi": "ses/anlatim.mp3" }
```

Çıktılar (çalıştırma klasöründe): `ses/anlatim.mp3` ve sonuç dosyası `ses/anlatim.json` (`cikti_dosyasi` uzantısı `.json` ile değiştirilerek). İkisi de atomik yazılır. İşler bellekte tutulur; servis yeniden başlarsa eski `is_id`'ler 404 döner.

## Sağlayıcılar

Seçim `ayarlar.json` → `seslendir.saglayici` ile yapılır; dosya **her işte ve her `/saglik` isteğinde yeniden okunur**. Dosya okunamaz veya değer geçersizse **sahte** kullanılır.

| `saglayici` | Davranış | `/saglik` → `mod` |
|---|---|---|
| `edge-tts` | Birincil. `emel` → `tr-TR-EmelNeural`, `ahmet` → `tr-TR-AhmetNeural`; `hiz` (ör. `+10%`) konuşma hızına uygulanır. İnternet gerekir, hesap/anahtar gerekmez | `yok` |
| `sahte` | İnternet ve servis çağrılmaz; `sozlesme/ornekler/calistirma/2026-12-04-1/ses/anlatim.mp3` istenen konuma kopyalanır, kelimeler örnek `anlatim.json`'dan alınır; `saglayici: "sahte"` | `sahte` |
| `azure` | Yedek. Anahtar yoksa `AZURE_ANAHTAR_YOK`. edge-tts yeterli olduğu için V1'de Azure çağrısı yazılmadı; anahtar varsa `AZURE_UYGULANMADI` (bkz. `docs/arastirma/seslendir.md`) | `yok` |
| `cevrimdisi` | V1 kapsamı dışında: `SAGLAYICI_DESTEKLENMIYOR` | `yok` |

### Kelime zamanlamaları nasıl üretilir

1. edge-tts'ten ses parçaları ve **kelime sınırı** olayları (`WordBoundary`) alınır. edge-tts 7.x varsayılan olarak cümle sınırı verdiği için `boundary="WordBoundary"` açıkça istenir. Zamanlar 100 ns biriminden saniyeye çevrilir.
2. Sonuçtaki kelimeler **istekteki metinden** alınır: boşluklara göre bölünür, baştaki/sondaki noktalama atılır (`oranında:` → `oranında`), Türkçe harfler korunur.
3. Metnin kelimeleri servisin sınırlarıyla **harf düzeyinde** eşleştirilir (Türkçe küçük harf kuralıyla: `I` → `ı`, `İ` → `i`). Servis bir kelimeyi bölse veya birleştirse de doğru zaman bulunur. Harfler tutmazsa uydurma zaman yazılmaz, iş `KELIME_ESLESMEDI` ile biter.
4. `sure`, yazılan MP3 dosyasının gerçek süresidir (mutagen). Kurallar garanti edilir: `bitis ≥ baslangic`, `baslangic` azalmaz, son `bitis ≤ sure`.

## Ortam değişkenleri

| Ad | Gizli mi | Açıklama |
|---|---|---|
| `AYARLAR_DOSYASI` | Hayır | Ayar dosyası yolu, varsayılan `/app/ayarlar.json` (compose: `${AYARLAR_DOSYASI:-/app/ayarlar.json}`) |
| `SOZLESME_KLASORU` | Hayır | Şemalar ve sahte mod örnekleri, varsayılan `/app/sozlesme` (salt okunur bağlanır) |
| `SESLENDIR_PORT` | Hayır | Ana bilgisayardaki port, varsayılan `8104` |
| `UID`, `GID` | Hayır | Konteyner kullanıcısı (kökteki `.env`), varsayılan `1000` |
| `AZURE_SPEECH_KEY`, `AZURE_SPEECH_REGION` | **Evet** | Yalnızca Azure yedeği için, `.env` içinde. Yanıtlarda ve kayıtlarda yazılmaz |

## Hata kodları

| Kod | Nerede | Anlamı |
|---|---|---|
| `GECERSIZ_ISTEK` | HTTP 422 | Gövde JSON değil veya `seslendir-istegi` şemasına uymuyor (ör. `ses: "zeynep"`, `hiz: "hızlı"`); iş oluşturulmaz |
| `IS_BULUNAMADI` | HTTP 404 | Bilinmeyen `is_id` |
| `GECERSIZ_YOL` | iş hatası | `calistirma_klasoru` `veri/` dışında, `cikti_dosyasi` çalıştırma klasörü dışında veya `.mp3` değil |
| `SESLENDIRME_HATASI` | iş hatası | edge-tts'e ulaşılamadı, ses döndürmedi veya üretilen ses okunamadı |
| `KELIME_ESLESMEDI` | iş hatası | Servisin kelime sınırları metinle eşleşmedi (uydurma zaman yazılmaz) |
| `AZURE_ANAHTAR_YOK` | iş hatası | `azure` seçili, `AZURE_SPEECH_KEY` / `AZURE_SPEECH_REGION` yok |
| `AZURE_UYGULANMADI` | iş hatası | `azure` seçili ve anahtar var, ama V1'de Azure çağrısı yok |
| `SAGLAYICI_DESTEKLENMIYOR` | iş hatası | `cevrimdisi` seçili (V1 kapsamı dışında) |
| `ORNEK_BULUNAMADI` | iş hatası | Sahte modda `/app/sozlesme` altındaki örnek dosyalar okunamadı |
| `DOSYA_YAZILAMADI` | iş hatası | Çıktı dosyası yazılamadı (izin, disk) |
| `SONUC_GECERSIZ` | iş hatası | Üretilen sonuç `ses-sonucu` şemasına uymadı (dosya yazılmaz) |
| `BEKLENMEYEN_HATA` | iş hatası | Beklenmeyen hata; servis çökmez |
