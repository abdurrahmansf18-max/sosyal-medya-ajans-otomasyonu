# yaziya-dok

Panelin **Sohbet** ekranındaki mikrofon düğmesinin arkasındaki servis: kullanıcının Türkçe konuşmasını yazıya döker. Kullanıcı konuşurken yazı canlı olarak mesaj kutusunda belirir; mikrofon kapatılınca yazı daha dikkatli bir ikinci geçişle netleşir ve gönderilmeden önce düzeltilebilir.

- Python + FastAPI, Docker'da **8000** portu. Docker ağında: `http://yaziya-dok:8000`; ana bilgisayarda yalnızca `127.0.0.1:8108` (`YAZIYA_DOK_PORT` ile değiştirilebilir).
- Uçları yalnızca panel kullanır (`/api/dikte`); adres `ayarlar.json`'da değildir, panelde `YAZIYA_DOK_ADRESI` (varsayılan `http://yaziya-dok:8000`).
- Sonuç şeması `yazi-sonucu`. Sözleşme: `sozlesme/README.md` → "Mikrofonla yazma".

## Model

**Whisper large-v3** (OpenAI, MIT lisansı), CTranslate2 biçimiyle [faster-whisper](https://github.com/SYSTRAN/faster-whisper) üzerinden çalışır. Ücretsizdir, internete ses gönderilmez.

- **Neden bu model:** Türkçe için ölçülen ücretsiz modeller içinde en az hatayı yapan modeldir. Yayımlanmış Türkçe karşılaştırmalarda kelime hatası (WER) FLEURS'ta yaklaşık %6, Common Voice'ta yaklaşık %7,7'dir; Qwen3-ASR ve Omnilingual gibi yeni modeller Türkçede geride kalır. Daha hızlı olan `large-v3-turbo` da denendi (aşağıda), doğruluğu biraz düşük olduğu için seçilmedi.
- **Neden işlemcide (CPU):** Ekran kartı (RTX 4060, 8 GB) video ve görsel modellerinindir. Bu servis kartı hiç istemez (`compose.yml`'de GPU yok), böylece video üretimi sürerken de mikrofon çalışır ve kartın belleği bölünmez. Model int8 hesapla çalışır, bellekte yaklaşık **2 GB** yer tutar.
- **İndirme:** Servis ilk açılışta modeli (`Systran/faster-whisper-large-v3`, sabit sürüm, yaklaşık **3,1 GB**) Hugging Face'ten `yaziya-dok-modeller` Docker birimine indirir; hesap veya anahtar gerekmez. İndirme bitene kadar mikrofon "model indiriliyor %…" yazar. Birim silinmedikçe bir daha indirilmez.
- **Bellek:** Model mikrofon açılınca yüklenir (`/hazirla`), **10 dakika** kullanılmazsa bellekten atılır (`YAZIYA_DOK_BOSTA_DK`). Yeniden açılışta yükleme birkaç saniye sürer.

## Nasıl doğru yazıyor

| Adım | Ne yapılır |
|---|---|
| Kayıt | Tarayıcı sesi gürültü bastırma ve yankı silme **kapalı** alır (bunlar konuşmayı bozup tanımayı zorlaştırır), 16 kHz WAV'a çevirir. Ses yalnızca bu servise gider, hiçbir yere kaydedilmez |
| Canlı yazı (`taslak`) | Konuşma sürerken birkaç saniyede bir, o ana kadarki parça hızlı ayarla (beam 1) çözülür ve kutuda gösterilir. En az 2 sn konuşma olmadan taslak istenmez |
| Parçalara bölme | Konuşma 10 sn'yi geçince servis son duraklamanın yerini (`kesme_sn`) söyler; panel o noktaya kadarki parçayı hemen **kesin** ayarla netleştirir. Böylece uzun konuşmada mikrofon kapatıldıktan sonra yalnızca son parça beklenir |
| Netleştirme (`kesin`) | Beam 5 arama; ilk deneme güvensizse sıcaklık 0,2 ve 0,4 ile yeniden denenir. Önceki parçanın metni bağlam olarak verilir, böylece cümleler kopmaz |
| Sessizlik | Silero VAD sessizliği bulur; içinde konuşma olmayan seste model hiç çalışmaz (Whisper sessizlikte "Altyazı M.K." gibi cümleler uydurabilir). Bilinen uydurma cümleler süzülür |
| Alan sözlüğü | Projenin sık geçen sözcükleri modele ipucu olarak verilir: Reels, senaryo, seslendirme, FastWan, LTX, ElevenLabs, Higgsfield, LiDAR, Three.js, n8n, Opus, Sonnet, ses adları (Emma, Ava, Emel, Ahmet)… Liste: `app/model.py` → `SOZLUK` |
| Pencere kısaltma | Whisper her sesi 30 sn'lik pencereye doldurur. Servis yalnızca sesin süresi + 3 sn'yi hesaplar; doğruluk aynı kalır, süre yaklaşık yarıya iner |

Tek model aynı anda tek iş yapar. Netleştirme sırası bekler; canlı yazı isteği model meşgulse beklemez (`MESGUL`), çalışan bir canlı yazı da netleştirme beklerken bırakılır.

## Ölçümler

Geliştirme ortamında (4 çekirdekli sunucu işlemcisi, ekran kartı yok), FLEURS Türkçe test kümesinden **60 kayıt** (ortalama 12,2 sn), beam 5:

| Model | Kelime hatası (WER) | Harf hatası (CER) | Kayıt başına süre |
|---|---|---|---|
| **large-v3** (seçilen) | **%6,4** | %2,2 | 11,9 sn |
| large-v3-turbo | %7,1 | %2,1 | 8,5 sn |

- Pencere kısaltmayla `kesin` geçiş (10 kayıt): WER %4,3 → %3,8, süre 18,4 sn → 10,8 sn.
- Panelde uçtan uca (Playwright, sahte mikrofon, Docker'daki servis):
  - 47 sn'lik dört cümlelik konuşma: ilk canlı yazı 6,7 sn'de, sonra 3–6 sn arayla güncellendi; konuşma sürerken dört parça netleşti, mikrofon kapatıldıktan **5,1 sn** sonra son metin kutudaydı ve doğruydu.
  - 14 sn'lik iki cümle (parçaya bölünecek kadar uzun değil): kapattıktan sonra bekleme 8,5–13 sn. Bekleme, son parçanın uzunluğuna ve işlemcinin hızına bağlıdır.
- Alan cümleleri (dört cümle, üç farklı Türkçe yapay sesle, `kesin`): FastWan, ElevenLabs, LiDAR, Opus ve Reels her seste doğru yazıldı; Three.js ve Emma üç sesin ikisinde doğru (Three.js iki cümle birlikte söylenince bazen "THC" yazıldı). Sözlük olmadan FastWan, ElevenLabs ve LiDAR yanlış yazılıyordu.
- Ölçümler bu ortamda dönüştürülmüş int8 ağırlıklarla yapıldı; servis Hugging Face'teki asıl ağırlıkları indirir. Gerçek mikrofon ve gerçek insan sesiyle, ekip liderinin bilgisayarında denenmedi. O bilgisayarın işlemcisi bu ortamdakinden güçlü olduğu için süreler daha kısa olmalı.

## Başlatma ve test

Depo kökünden:

```bash
# Servisi derleyip başlat (ilk açılışta model indirilir: docker compose logs -f yaziya-dok)
docker compose up -d --build yaziya-dok

# Testler (pytest, Docker içinde; model indirmez, internet gerekmez)
docker compose run --rm --no-deps -w /opt/yaziya-dok yaziya-dok python -m pytest -q

# Sağlık ve model durumu
curl -s 127.0.0.1:8108/saglik
curl -s 127.0.0.1:8108/durum
```

Modeli indirmeden denemek için: `YAZIYA_DOK_MODU=sahte docker compose up -d yaziya-dok` (sabit bir metin döner).

## API

| Uç nokta | Yanıt |
|---|---|
| `GET /saglik` | `{"durum":"ok","arac":"yaziya-dok","surum":"1.0.0","mod":"yok"}`; sahte modda `mod: "sahte"` |
| `GET /durum` | `{"model":"hazir"}`, `{"model":"indiriliyor","ilerleme":0.42}` veya `{"model":"yok","mesaj":"…"}` (indirme başarısız) |
| `POST /hazirla` | Model hazırsa belleğe yükler (mikrofon açılınca çağrılır); indirme başarısız olduysa yeniden dener. Yanıt `/durum` ile aynı |
| `POST /cozumle` | Çok parçalı form: `ses` (16 kHz, tek kanal, 16 bit WAV; en çok 120 sn), `asama` (`taslak` veya `kesin`), `onceki` (isteğe bağlı, önceki parçanın metni, en çok 400 karakter). Yanıt `yazi-sonucu`: `{"asama","metin","sure_sn"}`, taslakta gerekirse `kesme_sn` |

Bu servis "iş başlat, durumunu sor" düzenini kullanmaz: tek istek en çok 120 sn'lik sesi birkaç saniyede çözer ve kullanıcı yanıtı beklemektedir.

### Hata kodları

| HTTP | `kod` | Ne zaman |
|---|---|---|
| 422 | `SES_OKUNAMADI` | Ses 16 kHz / tek kanal / 16 bit WAV değil |
| 422 | `SES_UZUN` | Ses 120 sn'den uzun (panel uzun konuşmayı parçalara böler) |
| 422 | `GECERSIZ_ISTEK` | Form alanı eksik veya geçersiz |
| 409 | `MESGUL` | Canlı yazı isteği geldiğinde model başka bir işte (panel bir sonrakini bekler) |
| 503 | `MODEL_HAZIR_DEGIL` | Model henüz indirilmedi veya indirme başarısız (`mesaj` nedenini söyler) |

## Ortam değişkenleri

| Değişken | Varsayılan | |
|---|---|---|
| `YAZIYA_DOK_PORT` | `8108` | Ana bilgisayardaki port (yalnızca `127.0.0.1`) |
| `YAZIYA_DOK_IS_PARCACIGI` | `0` | İşlemci iş parçacığı sayısı; `0` çekirdek sayısına göre seçer (en çok 8) |
| `YAZIYA_DOK_BOSTA_DK` | `10` | Bu kadar dakika kullanılmayan model bellekten atılır |
| `YAZIYA_DOK_MODU` | `yerel` | `sahte`: model indirilmez ve çalıştırılmaz (yalnızca test) |

## Gizlilik

- Ses dosyası diske yazılmaz, yalnızca istek süresince bellekte tutulur.
- Erişim kaydı kapalıdır (`--no-access-log`); servis günlüğüne konuşma içeriği düşmez.
- Port yalnızca `127.0.0.1`'e açılır. Panel dışarıdan linkle açıldığında (`dis-erisim`) mikrofon isteği de parolalı kapıdan geçer.
- Tarayıcılar mikrofonu yalnızca güvenli adreste açar: bilgisayarda `http://127.0.0.1:3000` veya `http://localhost:3000`, telefonda dış erişim linki (`https://…`). Yerel ağdaki `http://192.168…` adresinde mikrofon açılmaz.
