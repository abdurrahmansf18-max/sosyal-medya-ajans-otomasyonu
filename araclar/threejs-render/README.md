# threejs-render — B2

Three.js sahnesini gerçek Chromium WebGL çizimiyle H.264 MP4'e dönüştüren
TypeScript/Fastify servisi. Three.js **0.170.0**, Playwright **1.58.2**,
Chromium Headless Shell **145.0.7632.6 / revizyon 1208** sabittir.
Referans MP4 üretimde okunmaz veya kopyalanmaz; yalnızca kabul karşılaştırmasında kullanılır.

3 Aralık 2026 lider denetimi: **50/50 Vitest**, gerçek 2 CPU render ve HTTP kabulü geçti.
İlk teslim **29393c5** ile commit/push edildi; bu düzeltmeler henüz commit/push/PR
yapılmadan bağımsız inceleme için hazırlanmıştır. Ayrıntılar [LIDER-DENETIMI.md](LIDER-DENETIMI.md).

## Docker ile başlatma

Komutlar depo kökünde Bash/WSL içindir. PowerShell'de ortam değişkeni
`$env:AD='deger'`; stdin için `Get-Content -Raw dosya | docker ...` kullanılır.

```bash
mkdir -p veri
# Test ayarı yoksa yalnızca test kopyasını oluşturun; kök ayarı değiştirmeyin.
test -f veri/ayarlar.test.json || cp sozlesme/ornekler/ayarlar.json veri/ayarlar.test.json
export AYARLAR_DOSYASI=/app/veri/ayarlar.test.json
docker compose -p b2-render -f araclar/threejs-render/compose.yml up -d --build --wait
```

Konteyner portu 8000, yerel adres `http://127.0.0.1:8102`.
Kök Compose include ile `docker compose up threejs-render` de kullanılabilir.
UID/GID ortak `.env` değerlerinden veya varsayılan 1000:1000'dan gelir;
bu servis anahtar veya env_file gerektirmez. AYARLAR_DOSYASI her sağlık/iş isteğinde
yeniden okunup tüm ayarlar şemasıyla doğrulanır. Sağlık modu daima `yok`tur.

## API ve gerçek HTTP doğrulaması

| Uç nokta | Davranış |
|---|---|
| GET /saglik | 200, durum=ok, arac=threejs-render, mod=yok. Geçersiz ayar 503. |
| POST /isler | Ortak threejs-render-istegi şeması, 202/bekliyor/is_id. Hatalı JSON/şema 422 GECERSIZ_ISTEK. |
| GET /isler/{is_id} | bekliyor → calisiyor → tamamlandi veya hata; ilerleme ve UTC zamanları. Bilinmeyen kimlik 404 IS_BULUNAMADI. |

```bash
# Gerçek TCP/HTTP ile resmî istek, ara/son yanıtlar, 422/404, ffprobe ve resmî doğrulayıcı.
docker compose -p b2-render -f araclar/threejs-render/compose.yml exec -T threejs-render node --input-type=module - < araclar/threejs-render/test/http-smoke.mjs
```

Betik resmî JS'yi değişmeden çalışma klasörüne hazırlar. İstek aynı resmî
`sahne-2.json`dur; çıktı
`veri/calistirmalar/2026-12-04-1/sahneler/sahne-2.mp4` ve `.mp4.json`dur.
API/medya/karşılaştırma kanıtları ignored `veri/b2-kanit/` altında saklanır.
Sonuç şeması ek tanı alanlarıyla genişletilmez. Servis varsayılan olarak hiçbir
`b2-kanit` klasörü veya kalıcı tanı dosyası oluşturmaz. Renderer/vendor/sürüm ve
etkin yol yalnızca `render()` dönüşünde bellekte bulunur; HTTP sonuç şemasına eklenmez.
Kontrollü testler bu bilgiyi açıkça kaydeder (`backend-sonucu.json`, `kesir-4.1.json`).
Kalıcı tanı seçeneğine ihtiyaç kalmadığından servis için yeni tanı değişkeni eklenmedi.
Test betikleri kanıt üretir; `http-smoke.mjs` için `B2_KANIT_KLASORU` ile ayrı
kanıt hedefi seçilebilir. Tarihsel `tanilar/` dosyaları yeni servis tarafından yazılmaz.

## Mimari ve sahne yürütme

Fastify yalnızca işi kabul eder ve durumu sunar. Tek FIFO işçisi her render'ı ayrı
Node süreç grubunda çalıştırır. FFmpeg bu gruptadır; Playwright Chromium'u ayrı detached süreç grubunda açar ve onun PID'si ayrıca izlenir.
Aşama veya toplam sınırında işçi ve izlenen bütün Chromium grupları SIGKILL ile kapatılır; sonraki iş çalışır.
HTTP event loop'unda sahne JavaScript'i çalıştırılmaz.

Sahne tek ES modüldür:
`export default function olustur({THREE,canvas,genislik,yukseklik,fps,sure})`.
Dönen nesne `renderAt(t)` sunmalıdır. AST denetimi statik/dinamik import ve
yeniden dışa aktarım üzerinden modül yüklemeyi reddeder. Three.js sahneye parametre
olarak verilir. Yeni tarayıcı/context/tuval her işte sıfırdan kurulur.

Her karede önce saat `t=i/fps` yapılır, sonra renderAt çağrılır. Tuvalin PNG
verisi doğrudan alınır; ekran görüntüsü/compositor veya gerçek zamanlı animasyon
hızı kare seçimini etkilemez. PNG'ler backpressure ile FFmpeg image2pipe'a akar;
ham kareler diskte biriktirilmez. libx264 veryfast/CRF18, iki encoding thread'i,
yuv420p, ses yok, metadata temizliği ve faststart kullanılır.
ffprobe son videodan boyut, fps, süre, codec, piksel biçimi ve kare sayısını ölçer.
Yanlış çıktı iş hatası olur; istek değerleri ölçüm yerine kopyalanmaz.

Date.now ve performance.now sahne başlatılmadan önce ve her renderAt öncesinde
kontrol edilir. Başlangıç epoch'u 1700000000000 ms; performance.now başlangıcı 0'dır.
Math.random sabit tohumludur; rAF/gerçek zamanlı zamanlayıcılar çalıştırılmaz.
Sabit browser/Three/çizici/encoder ortamında resmî sahne ve iki saat API'sini
kullanan sahne için FFmpeg framemd5 birebir karşılaştırılır.
Farklı GPU sürücüleri veya browser sürümleri arasında bit eşitliği doğrulanmış değildir.

## Paralel çizim

Kareler `RENDER_ISCI` (1-8, varsayılan 2; işlemci çekirdeğinin yarısını geçmez) kadar ayrı Chromium'da
çizilir ve tek FFmpeg'e sırasıyla verilir. Kodlayıcıya giden kare dizisi ve ayarları tek çizicidekiyle aynıdır;
video bit bit aynı çıkar (`test/service.test.ts` → "paralel çizim"). İlk çizici hemen başlar, ek çiziciler
açılınca boştaki çizici sıradaki kare parçasını alır; kısa sahnede ek çizici hiç devreye girmeyebilir.

Sahne sözleşmesi `renderAt(t)`'nin durum biriktirmemesini ister. Buna uymayan sahne (ör. her karede bir sayaç
artıran ya da `Math.random()` çağıran) paralel çizimde farklı kare verir. Bunu yakalamak için kendi kaldığı yerden
devam etmeyen parçaya geçen çizici önce bir önceki kareyi çizer ve sırayla çizilmiş aynı kareyle karşılaştırır.
Fark, ek çizicide hata ya da kopukluk olursa iş temiz bir tarayıcıda tek çiziciyle baştan çizilir; sonuç eski
davranışla aynıdır, yalnızca süre uzar. Tanı JSON'u `isci` (kare çizen tarayıcı sayısı) ve `sirali_tekrar` alanlarını taşır.

Ölçüm (4 çekirdekli bulut makinesi, yazılım çizim, 1080×1920): örnek sahne 150 karede 11-12 sn'den 8,5-9,5 sn'ye
indi. Ağır sahnede tek Chromium zaten ~2,8 çekirdek kullandığından 4 çekirdekte kazanç sınırlıdır; çok çekirdekli
makinede kazanç daha büyüktür. Her ek çizici ~360 MB bellek kullanır (4 çizici ~2 GB, sınır 4 GB).

Liderin bilgisayarında (i7-13700HX, 24 iş parçacığı; 2026-12-25-3 çalıştırmasının üç sahnesi, 1080×1920) ölçüm:

| Çizici | Sahne 1 (135 kare) | Sahne 2 (225 kare) | Sahne 3 (150 kare) | Toplam |
|---|---|---|---|---|
| 1 | 21,6 sn | 39,7 sn | 22,5 sn | 83,8 sn |
| 2 | 16,7 sn | 29,8 sn | 17,2 sn | 63,7 sn |
| 4 | 15,5 sn | 26,9 sn | 29,2 sn (tek çiziciye döndü) | 71,6 sn |
| 6 | 16,1 sn | 27,4 sn | 29,8 sn (tek çiziciye döndü) | 73,3 sn |

Her denemede video bayt bayt aynı. Bir Chromium yazılım çizimde zaten birkaç çekirdek kullandığından 2'den sonra kazanç
küçüktür; sahne 3 ise küçük parçalarda (4 ve 6 çizicide) denetim karesinde fark verdi ve tek çiziciyle baştan çizildi.
Bu yüzden varsayılan 2.

## Çizim yolu seçimi ve gerçek çizici

`RENDER_BACKEND` değerleri:

- `auto` (varsayılan): Önce donanım ANGLE/EGL WebGL denenir.
  WebGL yoksa veya renderer yazılımsa o tarayıcı kapatılıp SwiftShader ile yeniden açılır.
- `software`: ANGLE + SwiftShader açık seçilir; GPU gerektirmez.
- `gpu`: Donanım yolu zorunludur; yazılım çizici başarı sayılmaz, otomatik fallback yapılmaz.

```bash
RENDER_BACKEND=software docker compose -p b2-render -f araclar/threejs-render/compose.yml up -d --force-recreate
```

UNMASKED_RENDERER_WEBGL ve vendor gerçekten sorgulanır; SwiftShader/llvmpipe/
softpipe/lavapipe yazılım olarak sınıflandırılır. İstenen yol, etkin yol, fallback
nedeni ve Chromium sürümü yalnız test betiğinin açıkça kaydettiği tanı JSON'unda raporlanır.

Bu bilgisayardaki Docker CPU testinde GPU yolu WebGL başlatamadı; auto
**software**'a döndü. Gerçek çizici:

```text
ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)
```

İlk tarihsel resmî sahne 8,47 sn'de üretilmişti. Güncel **2 CPU** koşusunda iki
resmî render **24,416 / 24,123 sn**, SSIM **0,998002**; gerçek HTTP auto render
**24,617 sn**. 4,1 sn/30 FPS sahne **123 kare**, süre **4,100000 sn**,
yazılım render süresi **19,991 sn**. Güncel tekrar ölçümleri [test raporundadır](TEST-SONUCLARI.md).
Bunlar donanım GPU başarısı değildir. Liderin T11 maddesi **bekliyor**.

### Gerçek test makinesi — 3 Aralık 2026

| Alan | Ölçülen bilgi |
|---|---|
| İşlemci | AMD Ryzen 9 8945H w/ Radeon 780M Graphics |
| Mantıksal çekirdek | 16; Docker host 16, kabul konteyneri kota ile **2 CPU** |
| RAM | Windows bildirimi 33.601.822.720 bayt (yaklaşık 31,29 GiB); Docker 16.395.399.168 bayt |
| GPU | AMD Radeon 780M Graphics; NVIDIA GeForce RTX 4070 Laptop GPU |
| OS | Windows 11 Home Single Language, 10.0.26300 |
| Docker | Docker Desktop, Engine 29.10.1; Linux x86_64, WSL2 kernel 6.18.58.1-microsoft-standard-WSL2 |
| Chromium / Three.js | 145.0.7632.6 / 0.170.0 |

Makine alanları `test/makine.ps1` ile seri numarası/cihaz adı/kullanıcı bilgisi
alınmadan kaydedildi. Gerçek `--gpus all` denemesi **0,533 sn** sonra
`TARAYICI_HATASI: ... WEBGL_YOK` ile bitti (Docker toplamı 1,828 sn, çıkış 1).
GPU WebGL context oluşmadığı için GPU renderer adı alınamadı; video üretilmedi.
Host'ta RTX 4070 bulunması başarılı Chromium GPU çizimi sayılmadı.

## Liderin T11 doğrulaması

Liderin NVIDIA Container Toolkit ve grafik erişimi hazır makinesinde:

```bash
# NVIDIA/CUDA taban imajı indirmez; host sürücüsünü Toolkit üzerinden ister.
export RENDER_BACKEND=gpu
docker compose -p b2-render -f araclar/threejs-render/compose.yml -f araclar/threejs-render/compose.gpu.yml up -d --build --wait
docker compose -p b2-render -f araclar/threejs-render/compose.yml exec -T threejs-render node --input-type=module - < araclar/threejs-render/test/http-smoke.mjs
```

Tanı kaydında etkin yol gpu olmalı; gerçek donanım adı, süre, ffprobe ve SSIM
kaydedilmelidir. Toolkit/WSL/EGL uyumsuzsa gpu işi hata verir; aynı makinede
RENDER_BACKEND=auto veya software ile devam edilir ve durum açık raporlanır.
Yalnızca NVIDIA cihazının görünmesi Chromium GPU çiziminin çalıştığını kanıtlamaz.
Linux DRI aygıtları gereken ortamda host'a uygun cihaz erişimini lider ayrıca tanımlar.
T11 yalnızca liderin ölçümüyle işaretlenir.

Kontrollü donanım denemesi `test/gpu-deneme.ps1` ile yapılabilir; mevcut imajı
`--gpus all --cpus 2` ile başlatır ve yalnız bu test betiği ignored kanıt yazar.
`test/backend.mjs` gerçek resmî sahneyi gpu modunda dener; yalnız başlatma başarısını
tamamlanmış GPU render olarak raporlamaz. Başarıda MP4/ffprobe/renderer, hatada kod ve süre kaydeder.

## Dosya ve kaynak sınırları

Çalıştırma yolu `veri/calistirmalar/` altında kalır. `veri/` önekli dosyalar
/app'e, diğerleri çalıştırma klasörüne görelidir. Mutlak, sürücü, ters eğik çizgi,
NUL, boş bileşen, . ve .. reddedilir. Linux açık dizin FD'leri ve O_NOFOLLOW ile
girdi ve çıktı ebeveynleri yürünür; symlink üzerinden host dosyasına gidilmez.
Sahne düzenli dosya, en çok 1 MiB'dir; okunduktan sonra child'a içerik snapshot'ı verilir.

MP4 ve JSON aynı hedef dizindeki benzersiz geçici dosyaya yazılır, fsync edilir,
atomik rename ile yayınlanır. Çift dosya tek transaction değildir; hata durumunda
önceki başarılı çıktı veya JSON'suz yeni MP4 kalabilir. Tüketici iş durumunu esas alır.

H.264 yuv420p için çift boyut, kenar başına en çok 3840, en çok 8.294.400 piksel ve
tam sayı kare sayısı gerekir. `kareSayisi(sure,fps)` validasyon, render döngüsü,
ilerleme ve çıktı doğrulamasının ortak hesabıdır: çarpımın en yakın tam sayıya
uzaklığı en çok `8 * Number.EPSILON * max(1, abs(sure*fps))` ise temsil hatası
kabul edilir. Böylece 4,1×30=123, 4,2×30=126 ve 0,1×30=3 kabul edilir;
4,11×30 veya 4,100000001×30 reddedilir. En az 1, en çok 1500 kare (şemanın
25 sn/60 FPS üst sınırı) korunur. Ortak şemaya uyan fakat bu kaynak sınırını aşan istek
202'den sonra açık iş hatası alır. Bekleyen kuyruk 32; bellek iş geçmişi en çok
512 kayıt çevresinde tutulur. Yeniden başlatmada iş geçmişi kaybolur.

Varsayılan render alt süreci toplam sınırı 225 sn (RENDER_TIMEOUT_MS, 1–600 sn).
Tarayıcı hazırlığı 15 sn, sahne başlatma/kare başına 5 sn, encoder kapanışı 20 sn;
ffprobe 20 sn. Compose varsayılanında **CPU sınırı yoktur**; düşük çekirdekli
makinede sabit 8 CPU talep edilmez. İsteğe bağlı sınır ayrı kullanıcı/test Compose
override'ındaki `cpus` ile verilebilir. `test/http-kabul.ps1` yalnız test için
`cpus: 2` override'ı oluşturur ve Docker NanoCpus değerinin 2.000.000.000 olduğunu doğrular.
Diğer Compose sınırları 4 GiB RAM, 1024 PID (paralel Chromium'lar için), /tmp 1 GiB,
shared memory 512 MiB ile sınırlar; root filesystem salt okunur, capabilities yoktur.

Tarayıcı sadece servis tarafından bellekte sağlanan HTML/Three modüllerini alır.
CSP, request route ve WebSocket route dış ağ erişimini; AST import denetimi
izinsiz modülleri engeller. Service Worker, Worker, WebRTC, popup ve zamanlayıcı
API'leri kapatılır. Browser context'te Node/fs yetkisi veya host bağlaması sunulmaz.
Child ortamına token/servis sırları aktarılmaz.

Bu Docker host'unda Chromium'un user-namespace sandbox açılışı ayrıca denendi ve
başarısız oldu; Playwright'ın varsayılan sandbox kapalı yürütmesi kullanıldı.
Bu sınır [sandbox-denemesi.txt](../../veri/b2-kanit/sandbox-denemesi.txt) kanıtındadır.
İzolasyon burada browser context/CSP/route, ayrı süreç ve kısıtlı Docker sınırlarıyla
sağlanır; browser açığına karşı güçlü çok kiracılı güvenlik iddiası yapılmaz.
SwiftShader'ın unsafe opt-in anahtarı da bilinçli kullanılır.

## Hata kodları

| Kod | Anlam |
|---|---|
| GECERSIZ_ISTEK | HTTP 422; JSON veya ortak istek şeması geçersiz. |
| IS_BULUNAMADI | HTTP 404; iş yok. |
| AYARLAR_GECERSIZ | HTTP 503; ayar dosyası/şeması geçersiz. |
| KUYRUK_DOLU | HTTP 503; 32 bekleyen iş sınırı. |
| SUNUCU_HATASI | Beklenmeyen HTTP hatası. |
| GECERSIZ_YOL | Yol traversal/symlink/güvensiz açma. |
| DOSYA_YAZILAMADI | Atomik çıktı yazılamadı. |
| SAHNE_BULUNAMADI | Girdi dosyası yok. |
| SAHNE_SINIRI | Sahne düzenli dosya değil veya 1 MiB sınırını aştı. |
| RENDER_SINIRI | Boyut/piksel/tam kare/MP4 kaynak sınırı. |
| SAHNE_SOZDIZIMI | Geçersiz JavaScript; mesajda hata ve konumu. |
| SAHNE_IMPORT_YASAK | Statik/dinamik import veya modülden re-export. |
| SAHNE_EXPORT_YOK | Varsayılan fonksiyon yok. |
| RENDERAT_YOK | Dönen nesnede renderAt yok. |
| SAHNE_CALISMA_HATASI | Başlatma veya renderAt exception; mesajda hatanın ilk satırı (en çok 200 karakter) ve kod satırı, Three.js ajanı düzeltebilsin diye. Yığın izi taşınmaz. |
| RENDER_ZAMAN_ASIMI | Aşama veya toplam sınırı; süreç grubu öldürüldü. |
| CIZIM_AYARI | Geçersiz backend değeri. |
| TARAYICI_HATASI | Browser/WebGL/alt süreç hatası. |
| FFMPEG_HATASI | Encoder/pipe hatası. |
| MEDYA_HATASI | ffprobe başarısız. |
| VIDEO_SOZLESME_HATASI | Gerçek medya ölçümleri istekle uyuşmuyor. |
| SEMA_HATASI | Üretilen veri ortak sonuç şemasına uymuyor. |
| BEKLENMEYEN_HATA | Diğer iş hatası; ham sahne hatası dışarı aktarılmaz. |

## Vitest ve kanıtları yeniden üretme

```bash
docker build -t b2-threejs araclar/threejs-render
docker run --rm --init --network none --user 1000:1000 --cpus 2 --memory 4g --pids-limit 256 --shm-size 512m \
  -v "$PWD/veri:/app/veri" -v "$PWD/sozlesme:/app/sozlesme:ro" b2-threejs \
  /opt/threejs-render/node_modules/.bin/vitest run --root /opt/threejs-render --configLoader native --maxWorkers=1 --reporter=verbose
```

configLoader=native, UID 1000 ile Vite'ın salt okunur uygulama dizinine geçici
config yazmasını önler. Testler gerçek Chromium/FFmpeg kullanır ve ağsızdır.
Aynı veri klasöründe testi ve gerçek servisi eşzamanlı çalıştırmayın; ayar
yenileme testi test kopyasını geçici değiştirir, sonunda eski içeriği geri yazar.

Vitest resmî iki render'ın ve saat sahnesinin framemd5 dosyalarını, ffprobe,
ortalama/per-frame SSIM, dört istenen zamanın PNG'lerini ve API kayıtlarını saklar.
Görsel test haricindeki bütün ölçümler otomatik assertion içerir.
Görsel inceleme ve güncel kabul matrisi TEST-SONUCLARI.md'dedir.

## Bağımlılıklar, lisans ve kaynaklar

Three.js, Fastify, Ajv, ajv-formats, Acorn ve Vitest MIT; TypeScript/Playwright
Apache-2.0; Node.js MIT ve üçüncü taraf bildirimleri. Debian FFmpeg/libx264
GPL koşulları ve bağlı kütüphane lisansları geçerlidir.
DejaVu fontu Türkçe ç,ğ,ı,İ,ö,ş,ü karakterlerini içerir; Bitstream/DejaVu
bildirimleri `/usr/share/doc/fonts-dejavu-core/copyright` içinde korunur.
Chromium/SwiftShader kendi üçüncü taraf lisans dosyalarıyla gelir.
Model, ücretli API ve Remotion kullanılmaz.

Birincil teknik kaynaklar:
[Three r170](https://github.com/mrdoob/three.js/tree/r170),
[Playwright 1.58.2 browser kilidi](https://github.com/microsoft/playwright/blob/v1.58.2/packages/playwright-core/browsers.json),
[Docker ve sandbox](https://playwright.dev/docs/docker),
[SwiftShader anahtarları ve güvenlik sınırı](https://chromium.googlesource.com/chromium/src/+/main/docs/gpu/swiftshader.md),
[FFmpeg filtreleri/SSIM](https://ffmpeg.org/ffmpeg-filters.html#ssim).
İndirme/disk ölçümleri ve bütün gerçek komut sonuçları test raporundadır.
