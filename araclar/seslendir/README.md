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
| `GET /baglanti`, `POST /baglanti/test` | ElevenLabs hesabı bağlı mı / kayıtlı anahtar çalışıyor mu (üretim yapılmaz; hesaptaki sesleri ve modelleri döner). Şemalar: `baglanti`, `baglanti-testi` |
| `GET /isler/{is_id}` | `is-durumu`: `bekliyor` → `calisiyor` → `tamamlandi` (`sonuc`: `ses-sonucu`) veya `hata` (`hata.kod`, `hata.mesaj`) |

Örnek istek (`sozlesme/ornekler/calistirma/2026-12-04-1/istekler/seslendirme.json`):

```json
{ "calistirma_klasoru": "veri/calistirmalar/2026-12-04-1", "metin": "Bu robot kol …",
  "ses": "emma", "hiz": "+0%", "cikti_dosyasi": "ses/anlatim.mp3" }
```

Çıktılar (çalıştırma klasöründe): `ses/anlatim.mp3` ve sonuç dosyası `ses/anlatim.json` (`cikti_dosyasi` uzantısı `.json` ile değiştirilerek). İkisi de atomik yazılır. İşler bellekte tutulur; servis yeniden başlarsa eski `is_id`'ler 404 döner.

## Sağlayıcılar

Seçim `ayarlar.json` → `seslendir.saglayici` ile yapılır; dosya **her işte ve her `/saglik` isteğinde yeniden okunur**. Çalıştırma klasöründe `ayarlar.json` varsa (videoya özel ayar) o iş için onun değerleri geçerlidir. Dosya okunamaz veya değer geçersizse **sahte** kullanılır.

| `saglayici` | Davranış | `/saglik` → `mod` |
|---|---|---|
| `edge-tts` | Birincil, ücretsiz sesler. `yazgi` bilgisayarda (yerel model), diğerleri edge-tts ile üretilir; `hiz` (ör. `+10%`) konuşma hızına uygulanır. Hesap/anahtar gerekmez | `yok` |
| `elevenlabs` | İsteğe bağlı, ücretli: kullanıcının **kendi** hesabı. Kullanılamazsa edge-tts'e dönülür (aşağıda) | `yok` |
| `sahte` | İnternet ve servis çağrılmaz; `sozlesme/ornekler/calistirma/2026-12-04-1/ses/anlatim.mp3` istenen konuma kopyalanır, kelimeler örnek `anlatim.json`'dan alınır; `saglayici: "sahte"` | `sahte` |
| `azure` | Yedek. Anahtar yoksa `AZURE_ANAHTAR_YOK`. edge-tts yeterli olduğu için V1'de Azure çağrısı yazılmadı; anahtar varsa `AZURE_UYGULANMADI` (bkz. `docs/arastirma/seslendir.md`) | `yok` |
| `cevrimdisi` | V1 kapsamı dışında: `SAGLAYICI_DESTEKLENMIYOR` | `yok` |

### Sesler

Varsayılan ses `ayarlar.json` → `seslendir.varsayilan_ses` ile, panelde **Ayarlar → Varsayılan Ses** ekranından seçilir.

| `ses` | edge-tts sesi | |
|---|---|---|
| `yazgi` | Yazgı `female-04` (yerel, `app/yerel.py`) | Kadın, **varsayılan**. Yalnızca Türkçe konuşan model; internet istemez |
| `emma` | `en-US-EmmaMultilingualNeural` | Kadın, çok dilli. İngilizce kökenli olduğu için bazı yerlerde yabancı aksan duyulur |
| `ava` | `en-US-AvaMultilingualNeural` | Kadın, çok dilli; daha hızlı konuşur, aynı aksan riski |
| `emel` | `tr-TR-EmelNeural` | Kadın |
| `ahmet` | `tr-TR-AhmetNeural` | Erkek |

Seçim ve ölçümler: `docs/arastirma/seslendir.md` → "Aksan şikâyeti ve yerel ses". Ölçüm `betikler/ses_karsilastir.py` ile yinelenebilir.

### Yerel ses (Yazgı)

- Model: [yazgi-tts-1-safe](https://huggingface.co/muhammedekinci/yazgi-tts-1-safe) (Apache-2.0; [yazgi-tts-1](https://huggingface.co/erkamk/yazgi-tts-1)'in yalnızca safetensors dosyalarıyla paketlenmiş hâli). İşlemcide çalışır, ekran kartı kullanmaz; bir anlatımı yaklaşık gerçek zamanda üretir (8 çekirdekte 15 sn'lik metin ≈ 12 sn).
- Model kelime zamanı vermez. Zamanlar, Türkçe tanıyıcıyla ([mpoyraz/wav2vec2-xls-r-300m-cv7-turkish](https://huggingface.co/mpoyraz/wav2vec2-xls-r-300m-cv7-turkish), CC BY 4.0) metnin harfleri sese hizalanarak bulunur (`app/hizalama.py`, CTC zorunlu hizalama). Ölçümde edge-tts'in kendi zamanlarından farkı ortanca 0,08 sn çıktı.
- Model kelime atlarsa diye her üretim tanıyıcıyla denetlenir; harf hatası yüksekse başka tohumla en çok 3 kez yeniden üretilir, yine de kötüyse ses kullanılmaz. Her deneme konteyner günlüğüne `yerel ses: tohum …, harf hatası …` satırıyla yazılır. Bir deneme 20 sn'lik anlatımda yaklaşık 20 sn sürer.
- Yerel ses üretilemezse (model dosyası yok, bellek yetmedi vb.) iş durmaz: anlatım `emma` ile edge-tts'te üretilir, sonuçta `saglayici: "edge-tts"` ve `yedek.istenen: "cevrimdisi"` yazar. Yerel üretimde `saglayici: "cevrimdisi"` yazar.
- Modeller imaj derlenirken sabit sürümle indirilir ve sha256 özetiyle doğrulanır (`model_indir.py`, yaklaşık 1,6 GB). İmaj bu yüzden önceki sürümden büyüktür (diskte yaklaşık 5 GB, önceki 256 MB); çalışırken internet gerekmez. Model ilk işte belleğe yüklenir ve yüklü kalır (yaklaşık 0,5 GB, iş sırasında en çok 0,9 GB).

### ElevenLabs (isteğe bağlı)

Panelde **Ayarlar → Hesap Bağlantıları** ekranından API anahtarı girilir, bağlantı test edilir, hesaptaki seslerden biri kadın sesleri (`yazgi`, `emma`, `ava`, `emel`), biri `ahmet` (erkek) yerine kullanılmak üzere seçilir. Seçimler `ayarlar.json` → `seslendir.elevenlabs` alanına yazılır (`model`, `emel_ses_id`, `ahmet_ses_id`); anahtar oraya yazılmaz (`gizli/README.md`).

- Uç nokta: `POST /v1/text-to-speech/{ses}/with-timestamps`. Harf zamanlarından kelime sınırları çıkarılır ve aşağıdaki eşleştirme aynen uygulanır.
- Varsayılan model `eleven_multilingual_v2` (Türkçe). `hiz` bu modelde 0,7–1,2 aralığına sınırlanır; `eleven_v3` / `eleven_v4` hız ayarını desteklemez, gönderilmez.
- Kodda hazır ses kimliği yoktur: ElevenLabs'in "Default voices" sesleri 31 Aralık 2026'da kalkıyor. Ücretsiz planda Voice Library sesleri API ile kullanılamaz.
- Anahtar için gereken izinler: Text to Speech, Voices (okuma), Models (okuma); kalan karakterin görünmesi için User (okuma).
- **Dönüş:** Anahtar, ses seçimi, kredi, bağlantı veya kelime zamanı sorununda aynı metin edge-tts ile seslendirilir. Sonuçta `saglayici: "edge-tts"` ve nedeni `yedek` alanında olur.

Kaynaklar: [zaman damgalı üretim](https://elevenlabs.io/docs/api-reference/text-to-speech/convert-with-timestamps), [modeller](https://elevenlabs.io/docs/overview/models), [hatalar](https://elevenlabs.io/docs/eleven-api/resources/errors), [Default voices](https://elevenlabs.io/docs/help-center/product/voice-customization/my-voices/what-are-default-voices).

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
| `ELEVENLABS_API_KEY` | **Evet** | `gizli/.env` (panel yazar) veya kökteki `.env`; ikisi de doluysa panelden girilen geçerlidir |
| `GIZLI_DOSYASI` | Hayır | Panelin yazdığı anahtar dosyası, varsayılan `/app/gizli/.env` (salt okunur bağlanır) |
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
| `ELEVENLABS_…` | `yedek.kod`, bağlantı testi | İşi durdurmaz, edge-tts'e dönülür: `ANAHTAR_YOK`, `ANAHTAR_GECERSIZ`, `IZIN_YOK`, `KREDI_YETERSIZ`, `PLAN_YETERSIZ`, `SES_SECILMEDI`, `SES_BULUNAMADI`, `MODEL_GECERSIZ`, `SINIR`, `SERVIS_HATASI`, `BAGLANTI`, `ZAMAN_ASIMI`, `YANIT_GECERSIZ`, `HATASI` |
| `ORNEK_BULUNAMADI` | iş hatası | Sahte modda `/app/sozlesme` altındaki örnek dosyalar okunamadı |
| `DOSYA_YAZILAMADI` | iş hatası | Çıktı dosyası yazılamadı (izin, disk) |
| `SONUC_GECERSIZ` | iş hatası | Üretilen sonuç `ses-sonucu` şemasına uymadı (dosya yazılmaz) |
| `BEKLENMEYEN_HATA` | iş hatası | Beklenmeyen hata; servis çökmez |
