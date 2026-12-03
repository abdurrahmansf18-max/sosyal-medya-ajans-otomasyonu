# B2 — Lider denetimi düzeltmeleri (Issue #12)

Kontrol tarihi: **3 Aralık 2026**, Türkiye saati. Mevcut FIFO/Fastify → ayrı Node
worker → Chromium → FFmpeg mimarisi korunmuştur.

## Sonuç ve ön kontrol

- Değişiklik öncesi **34/34 Vitest**, Docker **2 CPU**, 102,04 sn, çıkış 0.
- Güncel tam paket **50/50 Vitest**, Docker **2 CPU**, 131,98 sn, çıkış 0:
  önceki 34 + yeni 16 regresyon. Süre test paketinin toplamıdır; tek render sınırı değildir.
- Güncel main sözleşmesiyle 16 denetim regresyonu **16/16**, 28,05 sn, çıkış 0.
  Bu tekrar paket sayısına eklenmez. İlgili Three.js istek şeması/sahne sözleşmesi
  main ile aynı; main'in ek n8n örnekleri dahil argümansız doğrulama **0**.
- Gerçek TCP/HTTP, SSIM, ffprobe ve kare eşitliği kontrolleri geçti.
- Gerçek `--gpus all` denemesi **başarısız**, Docker çıkış 1; T11 lideri bekliyor.
- İlk teslim **29393c5b75c9f8aed75b6b889a4404b3a7271f87** ile commit/push edilmiş.
  Bu turda stage/commit/push/PR/merge/rebase yapılmadı; HEAD aynı kaldı.
- `git fetch origin` sonrası main **d4c153cde05497d83d02c24f491eb4729bddd0c0**;
  uzak issue-12 dalı HEAD ile aynı. Dal upstream'i origin/main; main'e göre 1 ileri/5 geri.
- Issue #12, altı yorum, AGENTS/CLAUDE talimatları, güncel sözleşme ve eski gerçek
  render kanıtları incelendi. Yalnız B2 worktree dosyaları değiştirildi.

Güncel main, ignored `main-reference/` arşiv kopyasında incelendi ve doğrulandı;
ortak sözleşme çalışma dalına kopyalanmadı/değiştirilmedi. Ana Compose uyumu için
bu referansa yalnız B2 Compose dosyaları uygulandı. Referans `.env` gerçek sır
içermez, `.env.example` kopyasıdır. Diğer worktree'lere dokunulmadı.

## Bulgu matrisi

| Bulgu | Kök neden | Düzeltme | Regresyon/kanıt | Gerçek sonuç | Kalan engel |
|---|---|---|---|---|---|
| Servis veri/b2-kanit oluşturuyor | render.ts her başarılı üretimden sonra tanı JSON'u yazıyordu | mkdir/writeFile kaldırıldı. Diagnostic yalnız render() dönüşünde bellekte; kalıcı kaydı isteyen test betiği yazar | `audit.test.ts`: ayrı gerçek HTTP servisi, başarı → hata → timeout → başarılı kurtarma | Dört işten sonra da `b2_kanit_var=false`; hata RENDERAT_YOK, timeout RENDER_ZAMAN_ASIMI. Renderer bilgisi kontrollü testte alınabiliyor | Yok |
| Sabit 8 CPU düşük CPU host'unda başlangıcı engelliyor | Compose cpus: 8 ve README --cpus 8 | Üretim varsayılanında CPU limiti kaldırıldı; README testleri 2 CPU. İsteğe bağlı sınır ayrı kullanıcı/test override'ı | `test/compose-dogrula.ps1`, `test/http-kabul.ps1`; bütün gerçek Vitest koşuları --cpus 2 | Kök ve GPU ek dosyası, güncel main referansı geçti; HTTP konteyneri NanoCpus=2000000000. Resmî render 24,416 / 24,123 sn | Fiziksel host 16 mantıksal çekirdek; 2 CPU **kota** testi, fiziksel 2 çekirdek iddiası yok |
| 4.1×30 geçerli isteği reddediliyor | JS çarpımı 122.99999999999999; Number.isInteger katı kontrolü | Ortak kareSayisi fonksiyonu: en yakın tam sayıya 8*EPSILON*max(1,abs(çarpım)) toleransı; pozitif/güvenli/en çok 1200 kare | 4.1/4.2/0.1, gerçek kesirler, sonlu olmayan sayılar, şema/kaynak sınırları; tam çözünürlük gerçek render | 4,1 sn/30 FPS: **123 kare / 4,100000 sn**, 19,990781 sn üretim. Loop/progress/validasyon/çıktı kontrolü aynı fonksiyon | Yok |
| Makine/gerçek renderer/performance bilgisi eksik | Önceki raporda makine özellikleri yok; GPU başlangıç hatası başarıdan ayrılmalı | Seri numarası almayan makine betiği, güncel ölçüm tablosu ve açık GPU denemesi | `test/makine.ps1`, `test/gpu-deneme.ps1`, `backend-sonucu.json`, `kesir-4.1.json` | CPU SwiftShader; --gpus all GPU yolu 0,532954 sn sonra WEBGL_YOK, GPU renderer/video yok | Lider T11 açık; başarılı donanım renderı doğrulanmadı |
| Eski commit/push ve tanı/CPU anlatımı | Commit öncesi rapor güncel görünüyordu | README/TEST-SONUCLARI güncel bölüm, tarihsel kanıt ayrımı ve bu rapor | Git kapsamı ve belgelerin gerçek çıktılarla karşılaştırılması | 29393c5 commit/push bilgisi doğru; eski başarısız deneyler korunur | Bağımsız inceleme bekliyor |

## Kare hesabı ve sınırlar

`src/core.ts` içindeki `kareSayisi(sure,fps)`, çarpımı yalnızca birkaç ULP'lik
temsil hatası varsa tam sayıya kabul eder. 123 civarında tolerans yaklaşık
2,18×10⁻¹³ karedir; keyfî süre yuvarlaması yapılmaz. `4.100000001×30`,
`4.11×30` ve `0.11×30` reddedilir. Fonksiyon pozitif süre/fps, sonlu sayı,
en az 1 ve en çok 1200 kare arar. Ortak şema süreyi (0,20], FPS'i [23,60]
aralığında tutmaya devam eder; 0,1 sn/30 FPS şemaya uygundur.

Üç kullanım aynı kaynaktan gelir: `sinirlar` validasyonu; worker'ın döngüsü,
ilerlemesi ve diagnostic.kare alanı; render.ts ffprobe kare sayısı doğrulaması.
Metadata son videodan ölçülür; istek değerleri metaveri yerine kopyalanmaz.
H.264 çift boyut/3840 kenar/8.294.400 piksel kaynak sınırları korunur.

## Gerçek medya ölçümleri — 2 CPU

| Ölçüm | Sonuç |
|---|---|
| Resmî çıktı | H.264 MP4, yuv420p, **1080×1920**, **30/1 FPS**, **150 kare**, **5,000000 sn** |
| Resmî yazılım render 1 / 2 | **24,416055657 / 24,122748487 sn**; ikisi de ≤120 sn |
| Gerçek Compose TCP/HTTP auto | **24,617294999 sn**, 152 gözlenen ilerleme değeri; 200/202/422/404 ve şemalar geçti |
| Ortalama SSIM | **0,998002**, eşik ≥0,90; gerçek FFmpeg filtresi, resmî referans değişmedi |
| İki resmî render'ın framemd5'i | 150 karelik dosyaların tamamı birebir eşit |
| Date.now/performance.now sahnesi | İki ayrı 24 karelik framemd5 birebir eşit |
| 4,1 sn/30 FPS çıktı | **1080×1920**, H.264/yuv420p, **123 kare**, **4,100000 sn** |
| 4,1 sn render süresi | **19,990780966 sn**; güncel main referansındaki tekrar da geçti |
| GPU modu | **TARAYICI_HATASI: İstenen çizim yolu veya Chromium başlatılamadı: WEBGL_YOK** |
| GPU hata süresi | Render çağrısı **0,532953841 sn**, Docker toplamı **1,8276241 sn**, çıkış **1** |

GPU denemesi gerçekten `--gpus all` ile çalıştırıldı. WebGL context oluşmadığından
GPU renderer adı **alınamadı (null)** ve GPU video üretilmedi. Host GPU'sunun
görünmesi veya Chromium başlatma denemesi başarılı donanım çizimi sayılmadı.
Auto fallback'in gerçek renderer'ı:

```text
ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)
```

Chromium **145.0.7632.6**, Three.js **0.170.0**. Vendor `Google Inc. (Google)`;
auto fallback nedeni `WEBGL_YOK`. Liderin RTX 4060/T11 kabulü işaretlenmedi.

Framemd5 dosyalarının SHA-256'ları her çiftte aynıdır:

- Resmî çift: `589b490bd44c314a0baf059ec56e7d0f78529049d38ab3aeb8ae1f744d7db6b9`.
- Saat çifti: `a600de625181dceefd2e31ffadb2cb98898c5efac141a7a9676b32e2a635b716`.

t=0 / 0,5 / 1 / 1,5 sn PNG'lerinin dördü gerçekten incelendi. Başlangıçta iki
işaretçi yukarıda; sonra büyük işaretçi sol-yukarı, sol ve sol-aşağı ilerlerken
küçük işaretçi sağ-aşağı, sol-yukarı, sağ-yukarı konumlarında. Resmî JS'nin
açısal hareketi büyük +36/+72/+108°, küçük −144/−288/−432°; oran −4.
Durağan görüntüden tek başına hız oranı çıkarılmadı; değişmeyen kaynak formülüyle birlikte değerlendirildi.

## Test makinesi

| Alan | Gerçek ölçüm |
|---|---|
| CPU | AMD Ryzen 9 8945H w/ Radeon 780M Graphics |
| Mantıksal çekirdek | Windows ve Docker host 16; kabul konteyneri 2 CPU kotası |
| RAM | Windows 33.601.822.720 bayt (yaklaşık 31,29 GiB); Docker 16.395.399.168 bayt |
| GPU | AMD Radeon 780M Graphics; NVIDIA GeForce RTX 4070 Laptop GPU |
| OS | Windows 11 Home Single Language 10.0.26300 |
| Docker | Docker Desktop, Engine 29.10.1, Linux x86_64, kernel 6.18.58.1-microsoft-standard-WSL2 |

Yalnız bu teknik alanlar alındı; kullanıcı/cihaz adı, seri numarası veya hesap
bilgisi kaydedilmedi. GPU görünürlüğüyle WebGL çizim sonucu ayrı raporlanır.

## Çalıştırılan gerçek komutlar ve çıktılar

Komutlar B2 depo kökünde PowerShell'de; Node/Python/render Docker içinde çalışır.

```powershell
# Başlangıç: eski imaj, eski 34 test, ayrı veri bind'ı; eski kanıtlar korunur.
docker run --rm --init --network none --cpus 2 --memory 4g --pids-limit 256 --shm-size 512m --user 1000:1000 -e HOME=/tmp -v "${PWD}/veri/b2-kanit/lider-denetimi/baslangic:/app/veri" -v "${PWD}/sozlesme:/app/sozlesme:ro" b2-threejs /opt/threejs-render/node_modules/.bin/vitest run --root /opt/threejs-render --configLoader native --maxWorkers=1 --reporter=verbose
# Tests 34 passed (34); Duration 102.04s; çıkış 0

docker build -t b2-threejs araclar/threejs-render
# tsc ve build 0; npm/browser/apt/pip katmanları CACHED
docker run --rm --init --network none --cpus 2 --memory 4g --pids-limit 256 --shm-size 512m --user 1000:1000 -e HOME=/tmp -v "${PWD}/veri/b2-kanit/lider-denetimi/guncel:/app/veri" -v "${PWD}/sozlesme:/app/sozlesme:ro" b2-threejs /opt/threejs-render/node_modules/.bin/vitest run --root /opt/threejs-render --configLoader native --maxWorkers=1 --reporter=verbose
# Test Files 2 passed (2); Tests 50 passed (50); Duration 131.98s; çıkış 0

./araclar/threejs-render/test/compose-dogrula.ps1
# GEÇTİ: kök Compose ve GPU ek dosyasında sabit CPU limiti yok;
# servis, port 8000, /app ve ortak ağ korunur.
./araclar/threejs-render/test/http-kabul.ps1
# Ana Compose + testin cpus: 2 override'ı, Healthy; NanoCpus 2000000000
# Gerçek TCP/HTTP üretim 24.617294999 sn; ilerleme_sayisi 152; sema_exit 0
./araclar/threejs-render/test/makine.ps1
./araclar/threejs-render/test/gpu-deneme.ps1
# --gpus all --cpus 2; TARAYICI_HATASI / WEBGL_YOK; Docker exit 1
```

`http-kabul.ps1` sadece test ayar kopyası ve test CPU override'ı oluşturur;
kök ayarlar/Compose değişmez. Servis adı ve konteyner portu aynı kalır.
Varsayılan üretim Compose'unda CPU kotası yoktur; GPU ek dosyası da kota eklemez.
İsteğe bağlı CPU sınırı ayrı bir kullanıcı override'ıyla verilebilir.

Güncel main uyumu için aynı Docker imajında `test/audit.test.ts` çalıştırıldı;
sozlesme bind kaynağı `veri/b2-kanit/lider-denetimi/main-reference/sozlesme`,
veri bind'ı `veri/b2-kanit/lider-denetimi/main-uyum` idi. **16 passed**, çıkış 0.
Kopyanın kökünde B2 Compose assertionları da geçti. Yeni n8n örnekleri dahil:

```powershell
docker run --rm --network none --user 1000:1000 -v "${PWD}/veri/b2-kanit/lider-denetimi/main-reference/sozlesme:/app/sozlesme:ro" b2-threejs /opt/validator/bin/python sozlesme/dogrula.py
# SONUÇ: geçerli; çıkış 0
```

Gerçek medya komutları testlerde çalıştırıldı:

```text
ffprobe -v error -count_frames -show_streams -show_format -of json <video>
ffmpeg -v error -i <video> -f framemd5 -
ffmpeg -i <üretilen> -i <resmî referans> -lavfi ssim=stats_file=<kanıt> -f null -
ffmpeg -v error -ss <0|0.5|1|1.5> -i <video> -frames:v 1 -y <kare.png>
```

İlk başlangıç çağrısı `npm test` ile native loader vermeden UID 1000'de config
geçici dosyası EACCES hatası verdi; testler başlamadı. Belgelenmiş
`--configLoader native` komutuyla 34/34 geçti. Başarısız ilk çağrı geçti sayılmadı.
Mevcut package-lock/bağımlılıklar değiştirilmedi; yeni ağır paket indirilmedi.

## Yeni regresyonların kapsamı

`test/audit.test.ts` 16 olgu içerir:

- Beş doğru kare hesabı: 4,1×30, 4,2×30, 0,1×30, 20×60 ve 1/30×30.
- Sekiz kesirli/geçersiz/kaynak aşımı: 4,11; 0,11; 4,100000001; sıfır;
  negatif; Infinity; NaN; 21×60.
- Ortak şema ve boyut/kaynak sınırları.
- Gerçek 1080×1920 Chromium/FFmpeg 4,1 sn render ve 123 kare.
- Sıfırdan başlatılan gerçek TCP/HTTP servisi: başarı/hata/timeout/kurtarma,
  her birinden sonra kanıt klasörü yok.

Önceki 34 test korunur; backend testi artık servisin yazdığı klasörü okumak
yerine kontrollü `render()` çağrısından diagnostic alıp **test içinde** kaydeder.
Önceki gerçek browser hata/timeout sonrası kurtarma ve yetim Chromium denetimleri geçti.
Yeni normal HTTP zincirinde timeout 5,595 sn, ardından başarılı iş 0,789 sn'dir.

## Değişen dosyalar

Yalnız `araclar/threejs-render/` altında **16 dosya**; 8 tracked değişiklik,
8 yeni untracked dosya. Staged boş.

- `src/core.ts`, `src/render.ts`, `src/worker.ts`: kare hesabı ve disk tanısının kaldırılması.
- `compose.yml`: sabit 8 CPU kaldırıldı; `compose.gpu.yml` incelendi/değiştirilmedi.
- `test/service.test.ts`, `test/http-smoke.mjs`: test kanıtı ve seçilebilir kanıt hedefi.
- Yeni `test/audit.test.ts`, `test/normal-http.mjs`: yeni regresyonlar.
- Yeni `test/backend.mjs`, `test/gpu-deneme.ps1`, `test/makine.ps1`:
  açık GPU denemesi ve kişisel veri içermeyen teknik ölçümler.
- Yeni `test/compose-dogrula.ps1`, `test/http-kabul.ps1`: normalize Compose ve 2 CPU HTTP kabulü.
- `README.md`, `TEST-SONUCLARI.md`; yeni `LIDER-DENETIMI.md`.

Ortak sözleşme/resmî örnekler, kök Compose/ayarlar/.env.example, diğer bileşenler
değiştirilmedi. Model/medya/.env tracked değişiklik olarak eklenmedi.
Git kapsamı, staged/unstaged/untracked ve gerçek sır eşleşmeleri son teslim
denetiminde kontrol edildi: **16 dosya, staged 0, kapsam dışı 0, korunan yollar
diff'i boş, kaynak/kanıt gerçek sır eşleşmesi 0/0, git diff --check 0**.
`.env` tracked değil; yeni kanıtlar ignored. Çıktı `git-denetimi.json` içindedir.
Son sağlık HTTP **200/mod=yok**; konteyner **NanoCpus=2000000000,
ReadonlyRootfs=true, User=1000:1000** ile çalışıyor.

## PR'a eklenecek gerçek kanıt yolları

Depo köküne göre yollar; tamamı ignored veri altındadır, Git'e eklenmez.
`main-reference/` arşiv kopyasını ve ZIP'i PR'a yüklemek gerekmez.

| Kanıt | Yol |
|---|---|
| Eski 34 test | `veri/b2-kanit/lider-denetimi/baslangic-vitest.txt` |
| Güncel 50 test | `veri/b2-kanit/lider-denetimi/vitest.txt` |
| Main uyumu | `veri/b2-kanit/lider-denetimi/main-uyum-vitest.txt`, `main-sozlesme.txt`, `compose-main.txt` |
| Güncel iki resmî video | `veri/b2-kanit/lider-denetimi/guncel/b2-kanit/resmi-1.mp4`, `resmi-2.mp4` |
| Dört kare | `veri/b2-kanit/lider-denetimi/guncel/b2-kanit/kare-0.png`, `kare-1.png`, `kare-2.png`, `kare-3.png` |
| Resmî kare özetleri | Aynı dizinde `resmi-1.framemd5`, `resmi-2.framemd5` |
| Saat deterministikliği | Aynı dizinde `saat-1.mp4`, `saat-2.mp4`, `saat-1.framemd5`, `saat-2.framemd5` |
| Metadata/SSIM | Aynı dizinde `ffprobe.json`, `video-sonucu.json`, `resmi-1-final.json`, `resmi-2-final.json`, `ssim.json`, `ssim.log`, `ssim-kareler.txt` |
| 4,1 sn gerçek video ve ffprobe/renderer | Aynı dizinde `kesir-4.1.mp4`, `kesir-4.1.json` |
| Varsayılan serviste klasör yok | Aynı dizinde `normal-http.json` |
| Auto renderer ve hata kurtarma | Aynı dizinde `backend-sonucu.json`, `hata-*-final.json`, `*-yetim-kontrol.json` |
| Gerçek TCP/HTTP | `veri/b2-kanit/lider-denetimi/http-smoke.txt`, `http/http-*.json`; resmî video/sonuç `veri/calistirmalar/2026-12-04-1/sahneler/sahne-2.mp4` ve `.mp4.json` |
| CPU, makine, GPU başarısızlık | `veri/b2-kanit/lider-denetimi/cpu-2.json`, `makine.json`, `gpu-docker.json`, `gpu-deneme.txt`, `gpu/sonuc.json` |
| Compose/build/Git | `veri/b2-kanit/lider-denetimi/compose.txt`, `build-final.txt`, `git-denetimi.json` |

## Kalan sınırlamalar

T11 lider doğrulaması açık. Bu host'ta başarılı donanım WebGL/GPU renderı yoktur.
Tarihsel Chromium OS sandbox başarısızlığı/sınırı aynen korunur; browser
context/CSP/route izolasyonu güçlü OS sandbox eşdeğeri olarak sunulmaz.
Farklı GPU/driver/browser ortamları arasında bit eşitliği iddiası yoktur.
CPU kotası testi fiziksel host çekirdek sayısını değiştirmez. İş geçmişi bellektedir;
servis restart'ında kaybolur. Önceki başarısız deneyler tarihsel raporda korunur.

## PR açıklaması taslağı — gönderilmedi

### İlgili issue

Closes #12

### Ne yapıldı

Three.js servisi artık üretim sırasında b2-kanit/tanı dosyası yazmıyor; renderer
bilgilerini isteyen kontrollü testler kanıtı kendileri kaydediyor. Sabit 8 CPU
zorunluluğu kaldırıldı. Floating-point temsil hatalarını güvenli toleransla ele
alan ortak kareSayisi fonksiyonu validasyon/render/çıktı kontrolünde kullanılıyor.
Makine/GPU/CPU ölçümleri, kullanım belgeleri ve regresyon kanıtları güncellendi.

### Kabul ölçütleri

- [x] Önceki 34 ve yeni 16 test Docker'da geçti: 50/50, 2 CPU.
- [x] Başarı/hata/timeout ve sonraki kurtarma işlerinde servis b2-kanit oluşturmaz.
- [x] Varsayılan Compose/GPU ek dosyasında sabit CPU sınırı yok; gerçek HTTP 2 CPU kotası doğrulandı.
- [x] 4,1×30=123; 4,2×30=126; 0,1×30=3; gerçek kesir ve kaynak sınırları ret.
- [x] Gerçek 1080×1920/30 FPS/150 kare/5 sn; SSIM 0,998002; render ≤120 sn.
- [x] İki resmî render ve Date/performance sahnesi framemd5 eşitliği.
- [x] Gerçek 4,1 sn render: 123 kare, 4,100000 sn.
- [x] Ortak doğrulama 0; güncel main sözleşmesi ve Compose uyumu.
- [x] Gerçek --gpus all başarısız denemesi hata/süre ile raporlandı.
- [ ] Lider T11: liderin makinesinde başarılı donanım çizimi/kabulü bekliyor.

### Kanıtlar

- Çıktı dosyaları: yukarıdaki video/dört kare/framemd5/metadata/SSIM tablosu.
- Çalıştırılan test komutu: yukarıdaki gerçek Docker/Vitest/Compose komutları.
- Test sonucu: eski 34/34, güncel 50/50; main denetim tekrarı 16/16; ortak şema 0.
  Resmî render 24,416/24,123 sn; SSIM 0,998002. GPU WEBGL_YOK, Docker exit 1.

### Kontrol listesi

- [x] Gizli bilgi veya kişisel veri eklenmedi.
- [x] Ücretli araç kullanılmadı.
- [x] Çıktılar sozlesme/ şemalarına uyuyor; sözleşme ve örnekler değiştirilmedi.

Bağımsız inceleme için taslaktır; bu turda PR açılmadı, commit/push yapılmadı.
