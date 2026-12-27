# B2 — Gerçek test ve kabul sonuçları

## Güncel durum — 3 Aralık 2026 lider denetimi

**50 Vitest geçti, 0 başarısız; Docker 2 CPU, 131,98 sn, çıkış 0.**
Değişiklik öncesi 34 testlik paket ayrıca **34/34**, aynı 2 CPU sınırında
102,04 sn geçti. Yeni 16 denetim regresyonu `test/audit.test.ts` içindedir.
Güncel origin/main sözleşmesiyle bu 16 regresyon ayrıca **16/16**, 28,05 sn geçti;
argümansız ortak doğrulama çıkış **0**. Tekrar koşular paket sayısına eklenmez.

| Kabul / ölçüm | Güncel gerçek sonuç |
|---|---|
| Servisin kanıt yazmaması | Disk tanısı kaldırıldı; renderer yalnızca bellekte. Ayrı gerçek HTTP testinde başarı/hata/timeout/kurtarma sonrası b2-kanit yok |
| CPU taşınabilirliği | Varsayılan Compose ve GPU ek dosyasında CPU limiti yok. Gerçek test konteynerlerinde --cpus 2; HTTP konteynerinde NanoCpus=2000000000 |
| Resmî video | 1080×1920, H.264/yuv420p, 30 FPS, 150 kare, 5,000000 sn |
| Resmî yazılım üretimi | 24,416056 / 24,122748 sn; ikisi de ≤120 sn |
| Gerçek TCP/HTTP auto üretim | 24,617295 sn; 152 gözlenen ilerleme değeri, HTTP/şema kontrolleri 0 |
| SSIM | **0,998002**; eşik ≥0,90 |
| Deterministiklik | Resmî iki render'ın 150 karelik framemd5 dosyaları eşit; Date.now/performance.now sahnesinin iki 24 karelik dosyası eşit |
| Floating-point regresyonu | 4,1×30=123; 4,2×30=126; 0,1×30=3 kabul; gerçek kesirler ve sınır ihlalleri ret |
| Gerçek 4,1 sn render | 1080×1920, 30 FPS, **123 kare**, **4,100000 sn**, üretim **19,990781 sn** |
| Gerçek GPU yolu | --gpus all; 0,532954 sn sonra TARAYICI_HATASI / WEBGL_YOK; Docker çıkış 1. GPU video/renderer yok |
| Lider T11 | **BEKLİYOR**, işaretlenmedi |

Makine bilgileri README'dedir; seri numarası/kullanıcı/cihaz adı alınmadı.
Güncel dört kare gerçekten incelendi: işaretçilerin konumları ve resmî kaynak
hareketi tarihsel açı tablosuyla uyumludur. Host'taki RTX 4070'in varlığı GPU
render başarısı olarak yorumlanmadı.

İlk teslim **29393c5** ile commit/push edildi. Bu düzeltme turunda stage/commit/
push/PR yapılmadı. Yeni kanıtlar yalnız test betikleri/komutları tarafından
ignored `veri/b2-kanit/lider-denetimi/` altında üretildi; eski kayıtlar korunur.
[Bulgu matrisi, komutlar, değişen dosyalar, kanıt yolları ve PR taslağı](LIDER-DENETIMI.md).

## Tarihsel kayıt — 2 Aralık 2026

Tarih: 2 Aralık 2026 (Türkiye). Dal: `issue-12-threejs-render`.
Hazır B2 worktree başlangıcı: `efec431`.
Yalnızca `araclar/threejs-render/` ve ignored `veri/` kanıtları yazıldı.
Bu tarihsel ölçüm sırasında henüz commit/push yapılmamıştı; sonradan `29393c5`
ile yapıldı. Aşağıdaki 8 CPU komutları ve kalıcı tanı anlatımı eski koşuyu belgeler;
güncel kullanım README'deki 2 CPU test komutlarıdır. Liderin T11 maddesi işaretlenmedi.

## Sonuç

**34 Vitest testi geçti, 0 başarısız.** Testler gerçek Chromium ve FFmpeg ile
Docker içinde, ağsız çalıştı. Son paket çıktısı:

```text
Test Files  1 passed (1)
     Tests  34 passed (34)
  Duration  71.62s
```

Gerçek TCP/HTTP Compose testi de çıkış **0**:
sağlık 200/mod=yok, POST 202, ara calisiyor, son tamamlandi,
152 farklı gözlenen ilerleme değeri, HTTP 422/404 ve resmî şema doğrulamaları 0.
Servis salt okunur root filesystem, UID 1000, düşürülmüş capabilities ve
kaynak sınırlarıyla Healthy oldu.

## Resmî video ölçümleri

Resmî sahne JS'si değiştirilmeden, gerçek WebGL ile çizildi.
Referans MP4 üretim girdisi değildir. Her kare `i/fps` zamanında çizildi.

| Ölçüm | Sonuç | Gereklilik |
|---|---|---|
| Boyut | 1080 × 1920 | Aynı |
| Kare hızı | 30/1 FPS | 30 |
| Codec / kapsayıcı | H.264 / MP4 | Aynı |
| Piksel biçimi | yuv420p | Aynı |
| Kare sayısı | 150 | 150 |
| Süre | 5,000000 sn | 5 ± 1/30 sn |
| Birinci yazılım render süresi | 10,054728614 sn | ≤120 sn |
| İkinci yazılım render süresi | 10,054541277 sn | ≤120 sn |
| Compose HTTP/auto render | 9,997796241 sn | ≤120 sn |
| Ortalama SSIM | **0,998002** | ≥0,90 |
| Üretici | threejs-render | Aynı |

Süre başlangıcı dosya hazırlığı/alt süreç/çizim/kodlama/ffprobe'ı içerir;
son atomik yazımın küçük ek süresi API başlangıç/bitiş zamanlarında görülebilir.
Ortalama SSIM gerçek FFmpeg SSIM filtresinin 150 kare üzerindeki sonucudur;
eşik değiştirilmedi, karşılaştırmada kırpma/ölçekleme/blur uygulanmadı.

Temel kanıtlar: `veri/b2-kanit/ffprobe.json`, `http-ffprobe.json`,
`ssim.log`, `ssim-kareler.txt`, `ssim.json`,
`resmi-1-final.json`, `resmi-2-final.json`, `http-final.json`.
İki bağımsız render `resmi-1.mp4` ve `resmi-2.mp4` olarak korunur.
Resmî hedef çıktı çalışma klasöründe, kanıt kopyaları ignored veri altındadır.

## Tam kare eşitliği ve görsel inceleme

FFmpeg `-f framemd5` çıktılarının tamamı bayt bayt eşit bulundu:

| Çift | Karşılaştırılan çözülmüş kare | Sonuç |
|---|---:|---|
| Aynı resmî istek/sahne iki kez | 150 + 150 | BİREBİR EŞİT |
| Başlatmada ve renderAt'ta Date.now + performance.now kullanan sahne iki kez | 24 + 24 | BİREBİR EŞİT |

MD5 dosyası SHA-256 değerleri (her çiftin iki dosyası için aynı):

- Resmî: `589b490bd44c314a0baf059ec56e7d0f78529049d38ab3aeb8ae1f744d7db6b9`
- Saat: `a600de625181dceefd2e31ffadb2cb98898c5efac141a7a9676b32e2a635b716`

Bunlar video dosya boyutu veya yaklaşık benzerlik testi değildir.
Tam frame verisi FFmpeg tarafından çözülüp özetlenmiştir.
Kanıt: `resmi-{1,2}.framemd5`, `saat-{1,2}.framemd5`,
`deterministiklik.json`. Kodlanmış çıktı ve referansın ayrı SHA-256 değerleri
`sha256.json` içinde; sonuç referans dosyanın kopyası değildir.

0,0 / 0,5 / 1,0 / 1,5 sn kareleri `kare-0.png` … `kare-3.png` olarak
çıkarıldı ve dört görüntü gerçekten incelendi. Beyaz işaretçiler:
başlangıçta ikisi yukarı; 0,5 sn'de büyük sol-yukarı, küçük sağ-aşağı;
1 sn'de büyük sola, küçük sol-yukarı; 1,5 sn'de büyük sol-aşağı,
küçük sağ-yukarı yönünde. Mavi küçük dişlinin daha hızlı ters hareketi gözlenir.
Kaynakta değişmeden korunan açısal hareket bu gözlemle uyumludur:

| t (sn) | Büyük turuncu açı | Küçük mavi açı |
|---:|---:|---:|
| 0 | 0° | 0° |
| 0,5 | +36° | −144° |
| 1,0 | +72° | −288° |
| 1,5 | +108° | −432° |

Oran −4'tür. Dört görüntüye ek olarak kaynak formülü tam tur sayısı/yönü doğrular;
tek bir durağan kareden hız oranı çıkarıldığı iddia edilmez.

## Çizici ve izolasyon bulguları

Bu bilgisayarda isteğe bağlı GPU yolu denendi; yaklaşık 0,5 sn sonunda
`TARAYICI_HATASI: ... WEBGL_YOK` döndü. Bu test GPU uyumluluğu başarısı sayılmadı.
Auto ayrı yazılım tarayıcısına geçti. Gerçek renderer:

```text
ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)
```

Chromium 145.0.7632.6, Three.js 0.170.0. Etkin yol software;
tanı dosyalarında requested/actual ayrımı, vendor ve fallback nedeni var.
GPU sonucuyla ilgili assertion donanımın varlığını varsaymaz; GPU başarısızsa
auto'nun software/fallback sonucu ayrıca denetlenir.
Liderin RTX 4060/Docker GPU doğrulaması **T11 BEKLİYOR**.
GPU Compose override yalnızca `config --quiet` ile doğrulandı; NVIDIA imajı indirilmedi.

**Güncelleme (2026-12-28, RTX 4060):** Yukarıdaki `WEBGL_YOK` ekran kartından değil çizicinin
ayarından geliyordu: `--use-angle=egl` ANGLE'ın tanıdığı bir değer değildi ve imajda glvnd
`libEGL.so.1` yoktu, bu yüzden canlı çizici de her işte yazılıma düşüyordu. İmaja `libegl1 libgles2`
eklendi ve GPU yolu `--use-angle=gl-egl` ile açılıyor. `compose.gpu.yml` ile çalışan kapsayıcıda gerçek renderer:

```text
ANGLE (NVIDIA Corporation, NVIDIA GeForce RTX 4060 Laptop GPU/PCIe/SSE2, OpenGL ES 3.2)
```

1080×1920, 150 karelik camlı/parlamalı örnek sahne GPU'da 7,7 sn, yazılımda 25,9 sn sürdü
(`sozlesme/ornekler/threejs/isik-kirilmasi.js`). Yazılım yolu (GPU'suz bilgisayar) değişmedi.
Test komutunda `--pids-limit 256` üç paralel testte FFmpeg'i süreç sınırına takıyordu
(main'de de aynı); aşağıdaki komut 1024 kullanır, paket 57/57 geçer.

Sahne ayrı browser context'te çalışır; Node/fs yetkisi verilmez.
CSP/route/import AST denetimi, Worker/WebRTC/popup/WebSocket kısıtları ve ayrı
süreç grubu uygulanır. Ağ/host dosyası/Worker/eval izolasyon testi gerçek Chromium'da geçti.
Container root salt okunur, cap_drop=ALL, no-new-privileges, 8 CPU/4 GiB/256 PID;
her render ayrı özel /tmp dizini ve sınırlı ortam değişkenleri kullanır.

Chromium user-namespace sandbox denemesi bu host'ta gerçekten başarısız oldu
(`sandbox-denemesi.txt`). Çalışan mod Playwright'ın sandbox kapalı varsayılanıdır.
Browser context izolasyonu, güçlü OS sandbox veya browser açığına karşı çok kiracılı
koruma ile eş tutulmaz. Bu mevcut sınır README'de açıklandı; sandbox çalıştı denmedi.

Türkçe font desteği yalnızca paket adına bakılarak kabul edilmedi:
fc-query charset aralıklarında ç,ğ,ı,İ,ö,ş,ü karakterlerinin tamamı doğrulandı
(`font.json`). Kullanılan paket lisansları kurulu package.json'lardan kaydedildi
(`lisanslar.json`).

## Hata ve sonraki işin kurtarılması

Her başarısız testten sonra yeni geçerli sahne gerçekten render edildi ve tamamlandı.

| Durum | Beklenen/gözlenen kod |
|---|---|
| Eksik dosya | SAHNE_BULUNAMADI |
| Default export yok / fonksiyon değil | SAHNE_EXPORT_YOK |
| renderAt yok | RENDERAT_YOK |
| Başlatma exception | SAHNE_CALISMA_HATASI |
| renderAt exception | SAHNE_CALISMA_HATASI |
| Başlatmada sonsuz döngü | RENDER_ZAMAN_ASIMI; yaklaşık 5,48 sn |
| renderAt'ta sonsuz döngü | RENDER_ZAMAN_ASIMI; yaklaşık 5,58 sn |
| Statik/dinamik import | SAHNE_IMPORT_YASAK |
| Geçersiz JavaScript | SAHNE_SOZDIZIMI |
| FFmpeg çalıştırılamaması | FFMPEG_HATASI |
| Browser çalıştırılamaması | TARAYICI_HATASI |
| Traversal / symlink girdi | GECERSIZ_YOL |
| Symlink çıktı ebeveyni | DOSYA_YAZILAMADI |
| Tek boyut/aşırı boyut/kesirli kare | RENDER_SINIRI |

Eksik FFmpeg/browser gerçek executable yolunu geçersiz vererek test edildi;
sadece taklit fonksiyon çağrısı değildir. Sonsuz döngüde süreç grubu öldürülür,
Fastify sağlık/iş sorguları ve sonraki render çalışır.
FIFO testinde ikinci iş bekler, sağlık yanıtları alınır ve gerçek kare ilerlemesi artar.
Ayar testi test kopyasını geçici bozup düzelterek restart olmadan reload'u doğrular.

## Çalıştırılan komutlar

Depo kökünde PowerShell kullanıldı; aşağıda Bash eşdeğerleri:

```bash
docker run --rm --user 1000:1000 -e npm_config_cache=/tmp/npm-cache \
 -v "$PWD/araclar/threejs-render:/w" -w /w node:22.23.5-bookworm-slim \
 npm install --package-lock-only --ignore-scripts --no-audit --no-fund
docker build -t b2-threejs araclar/threejs-render
docker run --rm --init --network none --user 1000:1000 --cpus 8 --memory 4g --pids-limit 1024 --shm-size 512m \
 -v "$PWD/veri:/app/veri" -v "$PWD/sozlesme:/app/sozlesme:ro" b2-threejs \
 /opt/threejs-render/node_modules/.bin/vitest run --root /opt/threejs-render --configLoader native --maxWorkers=1 --reporter=verbose
AYARLAR_DOSYASI=/app/veri/ayarlar.test.json docker compose -p b2-render -f araclar/threejs-render/compose.yml up -d --wait
docker compose -p b2-render -f araclar/threejs-render/compose.yml exec -T threejs-render node --input-type=module - < araclar/threejs-render/test/http-smoke.mjs
docker compose -p b2-render -f araclar/threejs-render/compose.yml -f araclar/threejs-render/compose.gpu.yml config --quiet
git diff --check
```

Son build/tsc, 34-test Vitest, HTTP smoke ve GPU Compose config çıkışları 0.
Tüm resmî doğrulamalar container'da:
`/opt/validator/bin/python sozlesme/dogrula.py <sema> <dosya>`;
saglik, is-baslatildi, ara/son is-durumu, gerçek video-sonucu ve argümansız bütün
ortak sözleşme **0**. Çıktılar `sema-dogrulama.json` / `http-sema.json` içinde.

Medya komutları testte gerçekten çalışır:
```bash
ffprobe -v error -count_frames -show_streams -show_format -of json <video>
ffmpeg -v error -i <video> -f framemd5 -
ffmpeg -i <uretilen> -i <resmi-referans> -lavfi ssim=stats_file=veri/b2-kanit/ssim-kareler.txt -f null -
ffmpeg -v error -ss <0|0.5|1|1.5> -i <uretilen> -frames:v 1 -y <kare.png>
```

## Başarısız ilk kontroller

İlk build TS7006 (route parametresinin tipi) verdi; açık tip eklenince tsc geçti.
İlk Vitest başlangıcında UID 1000 Vite'ın config geçici dosyasını uygulama
dizinine yazamadı. `--configLoader native` ile düzeltildi; uygulama dizini
yazılabilir hale getirilmedi.
Sonraki hazırlıkta Docker Desktop read-only kaynak bind'ından fs.copyFile EPERM
verdi; sadece örnek JS hazırlığı readFile/writeFile ile değiştirildi.
İlk tam pakette 30 geçti/1 başarısızdı: izolasyon testi Worker constructor
nesnesinin dönmesini worker kodunun çalışması sanıyordu. Gerçek onmessage
kontrolüne çevrildi; kaynak izolasyonuna ek savunmalar ve kaynak-sınırı olguları
sonrasında **34/34** paket geçti. Bu başarısız çıktılar silinmedi/geçti sayılmadı.

Son kaynak incelemesinde Playwright'ın Chromium'u ayrı detached süreç grubunda
başlattığı doğrulandı (surec-kaynagi.txt). Worker grubunun yanında BrowserServer
PID'si de üst sürece bildirilir ve bütün browser grupları sınırda kapatılır.
Bu düzeltmeyle tam paket yeniden 34/34, 71,62 sn geçti. İki sonsuz döngüden sonra
/proc taramasında kalan Chromium PID listesi boş bulundu (init-loop-yetim-kontrol.json,
render-loop-yetim-kontrol.json); gerçek HTTP işi sonrası son kontrol de boştur.
Backend testinin tarihsel tanı dosyasını seçmemesi için sadece o işte yeni oluşan
tanı dosyası kontrol edilir. Bu son test iyileştirmesi ayrıca hedeflenerek çalıştırıldı:
1 passed / 33 skipped, 1,92 sn; paket sayısı 34 olarak kalır, 35 diye toplanmaz.

## Issue #12 kabul matrisi

| Madde | Durum | Kanıt |
|---|---|---|
| A1 — Compose başlangıcı, saglik şeması | GEÇTİ | Healthy, HTTP 200/mod=yok, doğrulama 0. |
| A2 — Resmî istek POST 202 | GEÇTİ | http-post.json, şema 0. |
| A3 — Ara/son durum ve sonuç şeması | GEÇTİ | Gerçek calisiyor/tamamlandi, tümü 0. |
| A4 — Sonuç JSON'u/ffprobe eşleşmesi | GEÇTİ | Gerçek dosya ve http-ffprobe.json. |
| A5 — 422/404 | GEÇTİ | Gerçek TCP/HTTP ve Vitest. |
| V1 — 1080×1920/30FPS/h264/yuv420p/150kare/5sn | GEÇTİ | ffprobe ve otomatik assertion. |
| V2 — SSIM ≥0,90 | GEÇTİ | 0,998002. |
| V3 — Dört zamanın karesi, ters 4:1 hareket | GEÇTİ | Dört PNG gerçekten incelendi, açı tablosu yukarıda. |
| V4 — Render ≤120sn | GEÇTİ | Yazılım 10,055/10,055sn; auto HTTP 9,998sn. |
| D1 — Resmî istek kare eşitliği | GEÇTİ | 150 karelik iki framemd5 tam eşit. |
| D2 — Date/performance kare eşitliği | GEÇTİ | 24 karelik iki framemd5 tam eşit. |
| H1 — Hatalı/sonsuz sahne ve sonraki işe devam | GEÇTİ | Gerçek browser hata/timeout ve sonraki başarılı render. |
| C1 — GPU'suz yazılım testleri | GEÇTİ | Ağsız Docker, gerçek SwiftShader. |
| C2 — GPU seçimi ve bu bilgisayardaki sonucu | GEÇTİ | GPU WEBGL_YOK, auto software; başarı uydurulmadı. |
| C3 — Lider GPU T11 | LİDER BEKLİYOR | Liderde çalıştırılmadı; işaretlenmedi. |
| T1 — Vitest Docker içinde | GEÇTİ | 34/34, çıkış 0. |
| T2 — Tam ortak doğrulama/sözleşme değişmemesi | GEÇTİ | Argümansız doğrulama 0; korunan yollar diff'i boş. |
| T3 — Medya/sır/kişisel veri depoya girmez | GEÇTİ | Kanıtlar ignored veri altında; yalnızca izinli kaynaklar untracked. |

Toplam **17 geçti, 0 başarısız, 1 lider doğrulaması bekliyor**.
Ek kullanıcı gereklilikleri: FIFO/non-blocking HTTP, progress, güvenli/atomik yollar,
missing export/init/render/browser/encoder hata kurtarma, modül/ağ izolasyonu,
font ve gerçek renderer raporlama da test/kanıt kapsamındadır.

## Ağ, disk ve Git kapsamı

Bu görevde ağır model, CUDA/NVIDIA imajı, PyTorch veya ücretli hizmet yoktur.
Tek browser türü (headless Chromium) kuruldu; Firefox/WebKit indirilmedi.
Node tabanı ilk kez indirildi. İlk bağımlılık katmanından sonra bütün tekrar
buildlerde apt/pip/npm/browser katmanları CACHED kaldı.

Build logundaki ölçülebilir indirmeler:
- Debian indeksleri 9.424 kB; browser bağımlılık arşivleri 100 MB.
- FFmpeg/Python/font ve ek bağımlılık arşivleri 81,2 MB.
- Chromium Headless Shell 110,9 MiB; Playwright yardımcı FFmpeg 2,3 MiB.
- npm/pip ve Node tabanı ayrıca trafik oluşturdu; toplam internet baytı ölçülmedi.

Son imajın mantıksal boyutu **1.732.417.767 B** (yaklaşık 1,61 GiB).
Bu paylaşılan katmanlarla fiziksel Docker disk tüketimi olarak eş tutulmaz.
Ölçüm anında kanıtlar **210 dosya / 4.828.977 B** idi; ölçüm/logun kendisi ve
son rapor ekleriyle artar. `olcumler.json` ölçüm snapshot'ıdır.
GPU modeli indirme/ücretli çağrı 0; referans görüntüsü ilk incelemede önbellekteki
CPU FFmpeg imajıyla salt okunur çıkarıldı. B2 build/runtime bu imaja veya B1'e bağlı değildir.

Değişiklik kapsamı 18 dosya: mevcut compose.yml ve 17 yeni dosya:
Dockerfile, .dockerignore, compose.gpu.yml, package.json/package-lock.json,
tsconfig.json, vitest.config.mjs; src/{app,core,files,index,render,worker}.ts;
test/{service.test.ts,http-smoke.mjs}; README.md ve TEST-SONUCLARI.md.

`git diff --stat HEAD` sadece tracked Compose farkını gösterir:
**1 file changed, 31 insertions(+), 3 deletions(-)**.
Bu tarihsel ölçümde yeni dosyalar henüz commit edilmediği için bu stat'a girmiyordu;
ilk teslim sonradan `29393c5` ile commit/push edildi. Güncel diff kapsamı LIDER-DENETIMI.md'dedir.
Başlangıç HEAD'i efec431 ile yerel main arasındaki önceden mevcut panel farkı
bu görevde yapılmış değişiklik olarak raporlanmaz.
sozlesme/, ajans/, B1, B4, kök ayarlar ve .env.example diff'i boş.
git diff --check 0; LF/CRLF dönüşüm uyarısı içerik hatası değildir.

Son servis Healthy olarak bırakıldı. API iş geçmişi bellektedir; restart'ta kaybolur.
Tek açık kabul T11 lider ölçümüdür; Chromium OS sandbox sınırlaması yukarıda ayrıca kayıtlıdır.
