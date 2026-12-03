# B1 test sonuçları ve ZeroGPU teşhisi

## Güncel durum — 3 Aralık 2026 lider denetimi

**125 geçti, 0 başarısız**, 1 Starlette/AnyIO deprecation uyarısı; Docker ağsız,
çıkış 0. Önceki imajın 99 testlik paketi değişikliklerden önce ayrıca **99/99** geçti.
Güncel `origin/main` sözleşmesinin salt okunur kopyasında da **125/125** ve ortak
doğrulama çıkış **0**. Kök Compose + GPU override hem dalda hem güncel main
referansında assertionlardan geçti. Ana dal ve sözleşme dosyaları değiştirilmedi.

Gerçek sahte HTTP smoke çıkış 0: 202 → calisiyor → tamamlandi, H.264,
704×1280, 24 fps, 5,041667 sn; kaynak/kopya SHA-256 eşit. İzole gerçek HTTP
başarı ve eksik-token hata işleri sonunda `veri/b1-kanit` yok.
Varsayılan tanı kapalı; açık tanı 64 KiB/iş sınırıyla geçici dizindedir ve silinir.

Tek gerçek uzak deneme 14:12:04–14:12:15 Türkiye saati,
`is-99b217f60378413093ac8456d2dfed0c`: **HF_URETIM_HATASI**, smoke çıkış 1,
video yok. Tanı kapalı olduğundan bu hatanın alt nedeni bilinmiyor; önceki
GPU kapasite hatasının tekrarı olduğu varsayılmıyor. Ölçülen kota farkı
4,952560 GPU-sn; ücretsiz hesap, overquotaUsed=0, ücretli çağrı/retry yok.
**U1/U2 açık**, dört lider kabulü işaretlenmedi. Tarihsel calisiyor kanıtları korunur.

İlk teslim **2352465** ile commit/push edildi. Bu denetim turunda commit/push/PR
yapılmadı. [Bulgu tablosu, komutlar, dosyalar, kanıtlar ve PR/Issue taslakları](LIDER-DENETIMI.md).

## Tarihsel kayıt — 2 Aralık ve önceki 3 Aralık denemesi

2 Aralık 2026, `issue-11-wan-uret`, başlangıç HEAD `efec431`.
Bu rapor önceki 90 testlik teslim raporunun güncel sürümüdür.
O tarihte Issue #11 ve altı yorumu kontrol edilmiş, henüz commit/push yapılmamıştı.
Dört lider kabul maddesi işaretlenmedi.

## Sonuç ve somut dış engel

İlk 360 saniyelik hatanın nedeni SDK executor starvation idi.
Gradio Client 1.14.0, aynı ThreadPoolExecutor içinde dış tahmin, SSE bağlantısı,
iptal izleyicisi ve olay ayrıştırıcısını çalıştırır. `max_workers=1` bu zinciri
kilitliyordu. İki thread ilk SSE okuyucusunu açsa da zincirin tamamına yetmedi.
`max_workers=4` ile gerçek kuyruk HTTP çağrısı ve SSE olayları çalıştı.
Servisin tek FIFO üretim işi kuralı değişmedi.

Onarımdan sonra gerçek Space, SDK üzerinden şu hatayı verdi:

> No GPU was available after 60s.

Son yanıtın devamı ücretli PRO önceliği öneriyordu; ödeme/abonelik/Space çoğaltma
yapılmadı. Kaydedilen mesajdan URL temizlendi. Bu hata, token veya günlük kota
hatası değildir: token doğrulaması HTTP 200, ücretsiz hesap; kota öncesi ve sonrası
`295.899288 / 300` saniye, `overquotaUsed=0`.
Kapasite bulunmadığı için GPU tahsisi/model çıkarımı doğrulanamadı.
Yeni GPU işi gönderimi durduruldu. Gerçek MP4 ve başarılı uzak sonuç JSON'u yoktur.

## Aşama bazında gözlem

| Aşama | Gözlenen kanıt |
|---|---|
| HF kimliği | whoami-v2 HTTP 200, geçerli token, isPro=false; kimlik/token kaydedilmedi. |
| Space metadata | RUNNING, zero-a10g, revizyon f70992d594d5db9f9e77930048f560d90b53283c. |
| SDK başlatma | Son denemede 2,989 sn; 1.14.0, Space Gradio 5.30.0. |
| API keşfi | 0,006 sn, /generate_video gerçek parametreleri doğrulandı. |
| Yerel submit dönüşü | 0,007 sn; bu, GPU tahsisi demek değildir. |
| Gerçek queue/join HTTP | 0,608 sn; ayrı stage kaydı. |
| SSE | sse_v3; yaklaşık 5. saniyede LOG olayı; WebSocket kullanılmadı. |
| ZeroGPU tahsisi | SSE başladıktan yaklaşık 60,16 sn sonra AppError: GPU bulunamadı. |
| Model çıkarımı | Başladığı doğrulanmadı; video yok. |
| Çıktı alma/indirme | Ulaşılmadı. |
| SDK kapanışı | 1,003 sn; kapanış kilitlenmesi görülmedi. |

İlk hata Docker DNS/TLS veya SDK kurulumu kaynaklı değildi: salt okunur kimlik,
metadata, config, API ve SSE HTTP kontrolleri geçti. Konteynerde proxy ortamı yoktu.
Son dış engel, sağlayıcının açık GPU tahsis yanıtıdır. Sadece RUNNING durumu
üretim başarısı olarak sayılmadı. İş zaman sınırı 300, alt süreç sınırı 360 saniye
olarak korundu; timeout artırılmadı, SDK/paket sürümü değiştirilmedi.

## Kontrollü denemeler ve başarısız sonuçlar

Saatler UTC; Türkiye saati UTC+3'tür. Bütün denemeler resmî sahne-1 isteğini,
`mod: uzak` ve sahte kanıtı koruyan `sahne-1-uzak.mp4` hedefini kullandı.

| Deneme / iş kimliği | Sonuç | Geçen süre |
|---|---|---|
| Kullanıcının ilk denemesi: is-2cf0afbc17974bc782d8fadb7a329949 | HF_ZAMAN_ASIMI; max_workers=1. | 360,29 sn |
| Kısmi düzeltme: is-7b986b00f38d42a3a3a82d513a5d63af | HF_ZAMAN_ASIMI; 2 thread hâlâ yetersiz. | 305,83 sn |
| Tam SDK zinciri düzeltmesi: is-d11d8a5382244a6f8ed09eb8c56388e9 | AppError; API'de genel HF_URETIM_HATASI. | 65,90 sn |
| Temizlenmiş hata ayrıntısı: is-8c0f059623e249a3b5ec825ce82d668b | No GPU was available after 60s; API'de genel HF_URETIM_HATASI. | 66,51 sn |

Son iki deneme birer submit içerir; sınırsız/otomatik retry yoktur.
İlk iki thread'lik regresyon modeli yalnızca dış çağrı ve SSE görevini temsil ediyordu;
tam SDK yardımcı görevleri incelendikten sonra 1/2/3 thread'in yetersizliğini ve
4 thread'in tamamlanmasını doğrulayan testle değiştirildi.
Son tanı denemesi kaybolan AppError ayrıntısını elde etmek içindi.
Bu çalışma sırasında üç yeni gerçek submit yapıldı; kullanıcı tarafından başlatılan
ilk deneme dahil toplam dört kayıt vardır. Başarısız denemeler geçti sayılmaz.

Son kod, gözlenen bu sunucu mesajını `HF_GPU_MESGUL` olarak sınıflandırır.
Bu eşleme regresyonda gözlenen hata metniyle ve tek submit kontrolüyle doğrulandı;
yeni kod için fazladan gerçek GPU işi gönderilmedi.
Önceden kaydedilmiş gerçek API yanıtları tarihsel olarak HF_URETIM_HATASI kalır.

## Yapılan değişiklikler ve mimari

Bu teşhis turunda:
- `app/providers/zerogpu.py`: SDK için dört thread; başlatma, keşif, submit,
  gerçek kuyruk HTTP/SSE, durum, hata, indirme, kapanış ve alt süreç zamanlamaları;
  HF_GPU_MESGUL ayrımı.
- Yeni `app/providers/tani.py`: izinli alanlar, HF_TOKEN/Bearer/URL temizliği,
  thread kilidiyle sağlam JSONL kaydı. Ham HTTP başlıkları ve kimlik yanıtları yazılmaz.
- Yeni `betikler/uzak_teshis.py`: yalnızca GET/init/API/SSE ön kontrolü; submit/predict yok.
- Yeni `tests/test_gradio_sse_regression.py`: kurulu SDK send_data ve
  get_pred_from_sse_v1plus zinciriyle ağsız starvation tekrarı, temizleme ve eşzamanlı kayıt.
- `tests/test_remote.py`: dört thread yapılandırması ve kapasite hatası/tek submit testi.
- README, bu rapor ve araştırma raporu güncellendi.

Tek FastAPI worker ve FIFO kuyruğu, dinamik ayarlar, şema doğrulaması, güvenli no-follow
dosya işlemleri ve atomik çıktılar korunur. Başlangıç görseli sahte modda da kontrol edilir.
Sağlayıcı sonucu FFmpeg ile oranı korunarak H.264 MP4'e normalleştirilir, ffprobe'dan
metaveri yazılır. Bu medya yolu sentetik ve sahte testlerde doğrulandı; gerçek uzak
video olmadığı için gerçek medya kabulü açık kalır.

Dört-thread ilk canlı kaydında Windows bind üzerinde eşzamanlı append nedeniyle
bir JSONL satırı bozuldu. Orijinal kayıt korundu; log yazımına thread kilidi eklendi
ve 100 paralel yazımın tamamını JSON olarak okuyan regresyon geçti.
Temiz son canlı kaydın her satırı JSON'dur. Kanıtı temizlemek için GPU yeniden çalıştırılmadı.

## Çalıştırılan komutlar ve gerçek çıktılar

Komutlar B1 depo kökünde, Python/testler Docker içinde çalıştırıldı.
PowerShell stdin karşılığı README'dedir.

```bash
docker build --target test -t b1-wan-test araclar/wan-uret
docker run --rm --network none --user 1000:1000 -v "$PWD/sozlesme:/app/sozlesme:ro" b1-wan-test
docker compose -p b1-wan -f araclar/wan-uret/compose.yml build wan-uret
AYARLAR_DOSYASI=/app/veri/ayarlar.test.json docker compose -p b1-wan -f araclar/wan-uret/compose.yml up -d --wait
docker compose -p b1-wan -f araclar/wan-uret/compose.yml exec -T wan-uret python - < araclar/wan-uret/betikler/uzak_teshis.py
docker compose -p b1-wan -f araclar/wan-uret/compose.yml exec -T wan-uret python - --real < araclar/wan-uret/tests/smoke.py
```

Son tam ağsız regresyon:
```text
........................................................................ [ 72%]
...........................                                              [100%]
99 passed, 1 warning in 6.67s
```

Çıkış kodu 0. Önceki 90 test + 9 yeni regresyon olgusu geçer.
Tek uyarı Starlette TestClient/AnyIO BlockingPortal kullanımdan kaldırma bildirimidir.
Ara paketler 92, 96 ve 98 test geçti; bunlar son 99 testin yerine sunulmaz.

Gerçek son smoke çıkışı **1**: POST 202, ara calisiyor, son hata.
Sağlık 200 ve mod sahte olması normaldir: test yalnızca istek üzerinde uzak override yapar.
Son canlı yanıtların saglik/is-baslatildi/is-durumu doğrulamaları ayrı ayrı **0**;
argümansız `python sozlesme/dogrula.py` **0**.
Sonuçlar `teshis/sema-son.json` içinde. Bu, gerçek uzak video-sonucu doğrulaması değildir.

Önceki sahte kanıtlar korunur: H.264, 704×1280, 24 fps, 5,041667 sn;
kaynak ve kopya SHA-256:
`20a36c9780529226aeb601a29374921aacec16aa4e96f0665f67fd7e1b2a4fc5`.
Kuyruk, 422/404, ayar yenileme, sahte SHA/ffprobe, görsel/yol güvenliği, quota/timeout,
sağlayıcı hataları ve medya geometrisi mevcut paketle yeniden geçti.

## Issue #11 güncel kabul matrisi

| Madde | Durum | Kanıt |
|---|---|---|
| A1 — GPU'suz test ayarlarıyla sahte başlangıç | GEÇTİ | Compose Healthy, GET 200 sahte. |
| A2 — Sağlık ve etkin mod şeması | GEÇTİ | Resmî doğrulama 0, reload regresyonu. |
| A3 — Resmî istek POST 202 | GEÇTİ | Gerçek HTTP ve is-baslatildi doğrulama 0. |
| A4 — Ara/son durum ve tamamlanan sonuç şeması | GEÇTİ | Sahte başarı kanıtı korunur; uzak hata/ara yanıtları ayrıca 0. |
| A5 — Yanlış boyut 422/iş açılmaz, bilinmeyen kimlik 404 | GEÇTİ | Ağsız API regresyonu ve önceki HTTP kanıtları. |
| A6 — JSON ve ffprobe ölçümleri aynı | GEÇTİ | Sahte gerçek dosya 704×1280/24fps/5,041667sn. |
| A7 — Ayar modu ve override | GEÇTİ | Yenileme ve snapshot testleri. |
| A8 — FIFO, aynı anda tek üretim | GEÇTİ | Bariyerli kuyruk regresyonu; SDK thread sayısı iş sayısı değildir. |
| A9 — Eksik başlangıç görseli iş hatası | GEÇTİ | API ve şema kanıtı; regresyon. |
| S1 — Ağsız sahte SHA eşitliği | GEÇTİ | --network none; hash yukarıda. |
| U1 — Gerçek klip ve hf-zerogpu | DIŞ ENGEL | ZeroGPU 60 sn içinde GPU tahsis edemedi. Video yok. |
| U2 — Gerçek uzak H.264/oran/süre/ffprobe | DIŞ ENGEL | Gerçek çıktı yok; sentetik test gerçek kabul sayılmaz. |
| U3 — Gerçek uzak istekte calisiyor | GEÇTİ | Dört canlı denemenin kaydedilmiş ara yanıtları, şema 0. |
| U4 — Eksik token veya kota için anlaşılır hata | GEÇTİ | Önceki eksik-token gerçek API; quota ve kapasite hata regresyonları. |
| U5 — HF_SPACE ile kodsuz Space seçimi | GEÇTİ | Compose/env testi; canlı imza kontrolü. |
| D1 — Docker pytest | GEÇTİ | 99 passed, çıkış 0. |
| D2 — Ortak doğrulama ve sözleşme değişmemesi | GEÇTİ | Argümansız doğrulama 0; korunan yollar diff'i boş. |
| D3 — Sır/model/video depoya girmez | GEÇTİ | Kanıtlar ignored veri altında; token gösterilmedi. |
| D4 — Dokümantasyon | GEÇTİ | Kurulum, uzaktan teşhis, modeller/lisans/kota/hatalar/araştırma güncel. |
| L1 — Lider kurulum yönergesini izler | LİDER BEKLİYOR | İşaretlenmedi. |
| L2 — FastWan gerçek üretim, OOM/bellek/süre | LİDER BEKLİYOR | Ağır model çalıştırılmadı; 8 GB uyum iddiası yok. |
| L3 — Wan2.2 yedeği gerçek üretim | LİDER BEKLİYOR | İşaretlenmedi. |
| L4 — Yerel I2V | LİDER BEKLİYOR | İşaretlenmedi. |

Toplam: **17 geçti, 2 dış engel, 4 lider bekliyor**.
Ek gerçek doğrulamalar: tamamlandi, gerçek video-sonucu şeması, H.264/oran/süre,
görsel kalite ve robot kol/dişli istemine uygunluk henüz değerlendirilemedi.
Kapasite sağlandığında kullanıcı tek kontrollü gerçek testle devam edebilir; otomatik takip/retry yok.

## Kanıtlar ve kullanım ölçümü

Tüm yeni kanıtlar ignored `veri/b1-kanit/` altında:
- `ilk-auth-deneme/`, `iki-thread-denemesi/`, `dort-thread-ilk/`: önceki JSON'lar.
- `uzak-*.json`: son gerçek denemenin API kayıtları.
- `teshis/uretim-*.jsonl`: aşama/timing ve temizlenmiş sunucu hatası.
- `teshis/on-kontrol.jsonl`, config/api-info: kimlik/HTTP/SSE/API ön kontrolü.
- `teshis/kota-*.json`: seçilmiş kota alanları; kimlik veya token içermez.
- `teshis/gercek-test-*.txt`, `pytest-final.txt`, `sema-son.json`.
- `teshis/alternatifler.json`, `alternatif-metadata.json`, `space-adaylar.json`:
  GPU işi göndermeden araştırılan adaylar ve resmî kaynak kopyaları.

Bu turda ağır model/PyTorch/CUDA/GPU katmanı indirme **0 B**, ücretli çağrı **0**.
Apt/pip katmanları CACHED; yalnızca küçük Docker manifest, belge, metadata, API ve SSE trafiği.
Toplam internet baytı ölçülmedi; sıfır diye raporlanmaz.
Ölçülen kota farkı **0 saniye**, ek ücretli tüketim **0**. İlk kullanıcının denemesinden
önceki kota bilinmediğinden tüm geçmiş tüketim için sıfır iddiası yapılmaz.
Disk/imaj ölçümleri `teshis/olcum-son.json` içine kaydedilir.

## Son imaj ve Git kapsamı

Son çalışma imajı **598.159.895 B**, test imajı **602.769.615 B** (mantıksal imaj
boyutları; ortak katmanlar nedeniyle toplanarak fiziksel disk kullanımı sayılmaz).
Ölçüm anındaki kanıtlar **217.833 B / 79 dosya**; sonraki ölçüm ve SDK kaynak
kanıtları bu sayıya dahil değildir. Kaynak/doküman kapsamı 31 dosya / 129.205 B
olarak ölçüldü; bu belgeye eklenen son bölümle artar.

Çalışma ağacındaki bütün B1 teslimi: 31 dosya, mevcut compose.yml ve 30 yeni dosya.
Bu teşhis turunda bunların sekizi yazıldı: zerogpu.py, tani.py, uzak_teshis.py,
test_remote.py, test_gradio_sse_regression.py ve üç doküman.
Bu tarihsel ölçümde ilk implementasyon henüz commit edilmemişti; sonradan `2352465`
ile commit/push edildi. Aşağıdaki eski diff sayıları güncel çalışma ağacı sayıları değildir.
`git diff --stat HEAD`: 1 file changed, 33 insertions(+), 3 deletions(-)
(yalnızca mevcut Compose farkı; untracked dosyaları içermez).

`git diff --check` çıkış 0; LF/CRLF dönüşüm uyarısı içerik hatası değildir.
sozlesme/, ajans/, kök ayarlar ve B4 için tracked diff boş.
Teslim kaynak/dokümanlarında gerçek HF_TOKEN ile birebir eşleşme sayısı 0;
.env tracked değildir, veri/b1-kanit ignored olarak doğrulandı.
Son servis güncel runtime imajıyla **Healthy** bırakıldı; sağlık 200/sahte.
Yeniden başlatma bellekteki iş geçmişini sıfırlar; kaydedilmiş kanıtlar korunur.

## 3 Aralik: son kontrollu uzak deneme

Is is-545fda932a07460286d772efe3c0a678, 68.322 sn sonra HF_GPU_MESGUL ile sonlandi. POST 202, calisiyor ve hata yaniti kaydedildi; gercek video yok, smoke cikis 1. U1/U2 dis engel olarak kalir. Entegrasyon worktree'sinde sahte Wan ciktisi gercek B2/B3 ile kullanildi ve tam sozlesme dogrulamasi 0 verdi. Otomatik retry yok.
