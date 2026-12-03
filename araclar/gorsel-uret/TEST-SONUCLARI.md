# B4 teslim ve test raporu

Tarihsel ilk rapor: 2 Aralık 2026. Dal: `issue-14-gorsel-uret`. İlk teslim daha sonra `b48d829` olarak commit edildi ve push yapıldı. Bu denetim turunda commit/push/PR yapılmadı; 3 Aralık sonuçları aşağıdadır.
Issue #14 gövdesi ve altı güncel yorum okundu. `AGENTS.md`, `CLAUDE.md`, ortak sözleşme,
şemalar/örnekler, seslendir uygulaması ve PR şablonu incelendi.
Başlangıç commit'i `6cbcb22`; çalışma sırasında uzak main `efec431` oldu. GitHub karşılaştırması
sonraki değişikliklerin yalnızca `panel/` altında olduğunu gösterdi; ortak sözleşme aynı kaldı.
Diğer bileşenler veya kök ayarlar değiştirilmedi.

## Dosyalar

Değiştirilen mevcut dosya: `araclar/gorsel-uret/compose.yml`.

Yeni dosyalar:

- `araclar/gorsel-uret/.dockerignore`
- `araclar/gorsel-uret/Dockerfile`
- `araclar/gorsel-uret/Dockerfile.gpu`
- `araclar/gorsel-uret/compose.gpu.yml`
- `araclar/gorsel-uret/requirements.txt`
- `araclar/gorsel-uret/requirements-test.txt`
- `araclar/gorsel-uret/requirements-gpu.txt`
- `araclar/gorsel-uret/app/__init__.py`
- `araclar/gorsel-uret/app/core.py`
- `araclar/gorsel-uret/app/main.py`
- `araclar/gorsel-uret/app/generation.py`
- `araclar/gorsel-uret/app/providers/__init__.py`
- `araclar/gorsel-uret/app/providers/sahte.py`
- `araclar/gorsel-uret/app/providers/cloudflare.py`
- `araclar/gorsel-uret/app/providers/yerel.py`
- `araclar/gorsel-uret/tests/conftest.py`
- `araclar/gorsel-uret/tests/test_api.py`
- `araclar/gorsel-uret/tests/test_cloudflare.py`
- `araclar/gorsel-uret/tests/test_local_adapter.py`
- `araclar/gorsel-uret/tests/smoke.py`
- `araclar/gorsel-uret/README.md`
- `araclar/gorsel-uret/TEST-SONUCLARI.md`
- `docs/arastirma/gorsel-uret.md`

`veri/` altındaki test çıktıları ve kanıtlar Git tarafından dışlanır. Resmî örnekler salt okunur
bağlandı; değişmedi. `.env.example` zaten iki Cloudflare adını içerdiğinden değiştirilmedi.

## Mimari kararları

Tek süreç/tek FIFO işçisi, üretim thread'i, kabul anında mod seçimi ve her işte/sağlıkta
şemayla doğrulanmış ayar okuması kullanıldı. Sağlayıcılar yalnızca seçilince import edilir.
Yeni uzak sağlayıcı tek modül ve `UZAK_SAGLAYICI` seçimiyle eklenir.
Varsayılan imaj hafiftir; GPU bağımlılıkları ayrı Dockerfile ve Compose ek dosyasındadır.
PNG ve JSON atomik yazılır; iki dosyanın birlikte işlem garantisi yoktur.
İş geçmişi bellektedir ve yeniden başlatmada kaybolur; dosyalar kalır.

Cloudflare SDXL kullanım dışı olduğu için FLUX.1-schnell seçildi. Doğal 9:16 API girdisi
belgelenmediğinden ortak merkez kırpması uygulanır. PNG ölçüleri kesin, oran korunur.
Sahte mod resmî dosyayı değiştirmez ve onun gerçek boyutunu bildirir.
Yerel mod BF16, sequential CPU offload ve 576×1024 doğal üretimle bellek baskısını azaltır;
gerçek 8 GB başarısı lider testi olmadan tamamlandı sayılmaz.

## Çalıştırılan komutlar ve sonuçlar

PowerShell'de depo kökünde çalıştırıldı. Tekrarlanabilir tam komutlar README'de bulunur.

| Komut / işlem | Gerçek sonuç |
|---|---|
| `git status --short`, `git branch --show-current`, `git remote -v`, `git log -1` | Başlangıç temiz, doğru dal; remote okundu. |
| GitHub issue ve yorum okuma; main commit karşılaştırması | Issue #14 ve 6 yorum; main farkı yalnızca panel. |
| `docker version` | Docker motoru 29.10.1; ilk sandbox erişimi reddedildi, izinli erişimle çalıştı. |
| `docker build --target test -t b4-gorsel-test araclar/gorsel-uret` | Başarılı; yalnızca hafif Python bağımlılıkları. Son build bağımlılık katmanlarını önbellekten kullandı. |
| `$env:AYARLAR_DOSYASI="/app/veri/ayarlar.test.json"; docker compose -p b4-gorsel -f araclar/gorsel-uret/compose.yml up -d --build --wait gorsel-uret` | GPU istenmeden servis `Healthy`, etkin mod `sahte`. |
| `docker run --rm --network none --user 1000:1000 --mount "type=bind,source=${PWD}/sozlesme,target=/app/sozlesme,readonly" b4-gorsel-test` | **56 passed, 1 warning in 1.32s**, çıkış 0. |
| `Get-Content -Raw araclar/gorsel-uret/tests/smoke.py \| docker compose -p b4-gorsel -f araclar/gorsel-uret/compose.yml exec -T gorsel-uret python -` | Sağlık 200, başlatma 202, tamamlanan iş, PNG 1080×1920, eşit SHA-256; 422/404 doğru. Çıkış 0. |
| Aynı smoke komutu, `python - --missing-credentials` | Gerçek API işi `hata`, kod `CLOUDFLARE_ANAHTAR_YOK`; çıkış 0. |
| Aynı smoke komutu, `python - --real` | **ENGELLİ**, Cloudflare kimlik bilgileri eksik; **çıkış 2**. Dış üretim çağrısı yapılmadı. |
| Konteynerde `python sozlesme/dogrula.py saglik veri/b4-kanit/saglik.json` | `geçerli`, çıkış 0. |
| Konteynerde `python sozlesme/dogrula.py is-baslatildi veri/b4-kanit/is-baslatildi.json` | `geçerli`, çıkış 0. |
| Konteynerde `python sozlesme/dogrula.py is-durumu veri/b4-kanit/is-durumu.json` | `geçerli`, çıkış 0. |
| Konteynerde `python sozlesme/dogrula.py gorsel-sonucu veri/calistirmalar/2026-12-04-1/sahneler/sahne-3.png.json` | `geçerli`, çıkış 0. |
| Konteynerde eksik anahtar iş kaydının `is-durumu` doğrulaması | `geçerli`, çıkış 0. |
| Konteynerde argümansız `python sozlesme/dogrula.py` | **SONUÇ: geçerli**, çıkış 0; JSONL satırları dahil tüm örnekler. |
| `docker compose ... -f araclar/gorsel-uret/compose.gpu.yml config --quiet` | Geçerli, çıkış 0; GPU başlatılmadı. |
| `docker manifest inspect pytorch/pytorch:2.9.1-cuda12.8-cudnn9-runtime --verbose` | Linux amd64 manifesti var; GPU imaj katmanları indirilmedi. |
| Çalışma konteynerinde `importlib.util.find_spec` | `torch: False`, `diffusers: False`, `pytest: False`. |
| `git diff --check`; korunan yolların diff kontrolü | Hata yok; `sozlesme/`, `ajans/`, kök `ayarlar.json` farkı boş. |
| `docker compose -p b4-gorsel -f araclar/gorsel-uret/compose.yml down` | Test servisi ve ağı kaldırıldı; veri dosyaları ve model birimi korundu, çıkış 0. |

Test uyarısı Starlette TestClient'ın AnyIO `BlockingPortal` takma adının kullanımdan kalkmasıdır;
test başarısızlığı değildir. İlk paket 47, GPU adaptör testleriyle 49, kuyruk/sınır testleriyle 55,
bozuk JSON nesne yanıtı testiyle son paket 56 geçti. Gerçek GPU üretimi bu sayıların içinde değildir.

Test kapsamı: JSON Schema/formatlar, 422/404, ayar yenileme ve override, SHA-256, metadata,
PNG boyutu ve dairenin gerilmeden kalması, FIFO/tek iş/ilerleme/hata sonrası devam/kuyruk doluluğu,
eksik kimlik, Cloudflare yetki/kota/servis/ağ/zaman aşımı/bozuk yanıt, yol kaçışı ve symlink yarışı,
atomik yazma başarısızlığında eski dosyanın korunması, yerel adaptör parametreleri/tohum aktarımı/OOM temizliği.

## Kanıtlar

Yerel `veri/b4-kanit/pytest.txt`, `http-sahte.txt`, `eksik-anahtar.txt`, `uzak-engel.txt`,
`sema-dogrulama.txt` ve API JSON dosyaları kayıtlıdır.
Sahte çıktı ve metadata `veri/calistirmalar/2026-12-04-1/sahneler/` altındadır.

Örnek ve çıktı SHA-256 değeri aynıdır:

```text
66245172d82340cd50a2b6561ea42f95a4504cedbed7ed6ad833b0510253c5d4
```

Son sahte işte üretim süresi 0,026 sn ölçüldü; bu model performans ölçümü değildir.
PNG boyutu Docker içindeki Pillow ölçümüyle 1080×1920 doğrulandı.

## Issue #14 kabul matrisi

| Madde | Durum | Kanıt / kalan iş |
|---|---|---|
| A1 — Test ayarlarıyla GPU istemeyen sahte servis başlangıcı | GEÇTİ | Compose `Healthy`, aynı UID/GID, sahte sağlık. |
| A2 — Sağlık dosyası ve şeması, etkin mod | GEÇTİ | `saglik.json`, resmî doğrulama 0. |
| A3 — Örnek istek POST 202 ve başlatma şeması | GEÇTİ | Gerçek HTTP kaydı ve resmî doğrulama 0. |
| A4 — Son iş durumu ve iç sonuç şemaları | GEÇTİ | Durum dosyası doğrulama 0, smoke iç sonuç doğrulaması. |
| A5 — `.png.json` sonucu ve gerçek boyut eşleşmesi | GEÇTİ | Resmî doğrulama 0, Pillow 1080×1920. |
| A6 — HTTP 422/GECERSIZ_ISTEK ve 404/IS_BULUNAMADI | GEÇTİ | Gerçek HTTP kaydı ve pytest. |
| A7 — Ayardan mod ve istekte override | GEÇTİ | Pytest, yeniden başlatmadan değişiklik. |
| S1 — Ağsız sahte kopya ve SHA-256 eşitliği | GEÇTİ | `--network none` pytest ve smoke hash ölçümü. |
| U1 — Cloudflare ile gerçek görsel üretimi | GEÇTİ | 2 Aralık gerçek FLUX.1-schnell isteği, tamamlandi, çıkış 0. |
| U2 — Gerçek uzak PNG 1080×1920 ve gerilmeme | GEÇTİ | PNG 1080×1920, 1.700.136 bayt; oran koruyan kırpma ve görsel inceleme. |
| U3 — Gerçek görselde dişli kutusu/robot kol uyumu ve yazısızlık | GEÇTİ | Görsel incelemede mekanik eklem ve dişli görünür, okunabilir yazı yok. |
| U4 — Anahtar yokken anlaşılır iş hatası | GEÇTİ | Gerçek API `CLOUDFLARE_ANAHTAR_YOK`. |
| B1 — Yeni sağlayıcı anlatımı, ücretli çağrı yok | GEÇTİ | README arayüzü/Compose seçimi, yalnızca Cloudflare kodu. |
| D1 — Docker pytest bütünü geçer | GEÇTİ | 56 passed, çıkış 0. |
| D2 — Argümansız ortak doğrulama, sözleşmede değişiklik yok | GEÇTİ | Çıkış 0; korunan yol diff'i boş. |
| D3 — Git değişikliklerinde model/.env/sır/kişisel veri/üretilmiş görsel yok | GEÇTİ | Yalnızca servis kaynak/test/dokümantasyonu; çıktılar dışlanan veri altında. |
| D4 — README ve araştırma raporunun gerekli içeriği | GEÇTİ | Modlar, kurulum, lisanslar, fiyat/kota kaynakları, hata kodları, lider yönergesi. |
| L1 — Lider yönergesinin başka bilgi olmadan izlenmesi | LİDER BEKLİYOR | Yönerge hazır; bağımsız uygulama yapılmadı. |
| L2 — Gerçek yerel PNG, OOM olmaması, süre/tepe bellek | LİDER BEKLİYOR | Ağır model burada indirilmedi/çalıştırılmadı. |
| L3 — İki gerçek yerel üretimde aynı tohumla hash eşitliği | LİDER BEKLİYOR | Adaptör aktarımı test edildi; gerçek üretim eşitliği ölçülmedi. |

Toplam: 17 geliştirici kabul maddesi geçti; 3 lider doğrulaması bekliyor.

## 2 Aralık 2026 — gerçek uzak test ve düzeltme

Kimlikler yerel `.env` dosyasına eklendikten sonra ilk gerçek istek HTTP 400 ile bitti. FLUX.1-schnell'in resmi girdi şemasına (https://developers.cloudflare.com/workers-ai/models/flux-1-schnell/) uygun olarak uzak istekte yalnızca `prompt` ve `steps` bırakıldı; `seed` yerel moda özgü. Mock testi de yalnızca bu iki alanı kabul edecek şekilde güncellendi. Docker test imajı yeniden oluşturuldu ve ağ kapalı olarak 56 test geçti (1.47 sn, 1 aynı deprecation uyarısı). Gerçek smoke testi yeniden çalıştırıldı: HTTP 200 sağlık, HTTP 202 iş, `tamamlandi`, `REAL_TEST_EXIT=0`; 422 ve 404 kontrolleri de geçti. Üretim süresi 3.329 sn; 1080×1920 PNG, 1.700.136 bayt. SHA-256: `455db302998e3b7cae85842aed8102d6a45d401c469e4a86f820f4e3a9d8b71f`. Çıktı: `veri/calistirmalar/2026-12-04-1/sahneler/sahne-3-uzak.png`; yanındaki `.png.json` ve `veri/b4-kanit/uzak-is-durumu.json` ortak doğrulamada çıkış 0. Görsel incelendi: dişli ve mekanik robot eklemiyle uyumlu, okunabilir metin yok. İlk başarısız deneme tarihsel kayıttır; sonraki gerçek test başarılıdır. Docker servisi durduruldu. Model/GPU imajı indirilmedi. Bu test kaydından sonra ilk teslim `b48d829` olarak commit edildi ve push yapıldı; PR açılmadı.
PR teslimi kullanıcının talimatı gereği henüz yapılmadı.

## Ağ ve depolama

Docker build günlüğündeki Python taban katmanları yaklaşık **43,25 MB sıkıştırılmış** veri indirdi.
Pip wheel indirmeleri yaklaşık **12 MB** düzeyindeydi; ara build sırasında pytest paketleri
bir kez daha indirildi. Bunlar logdan yaklaşık değerlerdir; toplam ağ trafiği sayaçla ölçülmedi.
GitHub/resmî belge ve manifest okumalarının trafiği ayrıca ölçülmedi.
Model indirme ve GPU imaj katmanı indirme miktarı **0 bayt**; ücretli API çağrısı **0**.

İmaj boyutları yaklaşık **239,2 MB çalışma**, **245,3 MB test** (Docker mantıksal boyutları).
Son kesin ölçüm çalışma imajında 239.204.894, test imajında 245.316.547 bayttır.
Katmanlar ortak olduğundan toplanmamalıdır. Ölçüm anında `docker system df` imajlar için
245,4 MB, build cache için 251,8 MB bildirdi; bunlar da ortak depolama içerebilir.
Adlandırılmış model birimi boştu (0 B). Diskteki fiziksel Docker sanal disk artışı ölçülmedi.

## İlk teslim öncesi tarihsel Git fark özeti

24 dosya: 1 mevcut Compose dosyası değişti, 23 yeni kaynak/test/yapılandırma/doküman eklendi.
Dosyalar stage edilmediğinden `git diff --stat main` yalnızca mevcut Compose farkını gösterir:
`1 file changed, 27 insertions(+), 1 deletion(-)`.
Yeni dosyalar `git ls-files --others --exclude-standard` ile ayrıca listelendi.
Kapsam yalnızca `araclar/gorsel-uret/` ve `docs/arastirma/gorsel-uret.md`.

## 3 Aralık 2026 — lider denetimi düzeltmeleri

İlk teslim `b48d829` olarak commit edildi ve origin'e push yapıldı. Yukarıdaki commit
öncesi dosya sayıları tarihsel kayıttır. Bu tur commit/push/PR yapılmadı.
Güncel main `d4c153cde05497d83d02c24f491eb4729bddd0c0` ile ayrıca doğrulandı.

Başlangıçta eski paket Docker 2 CPU/ağsız ortamda **56 passed (1,54 sn)**.
Yeni gerçek HTTP regresyonuyla **57 passed (2,27 sn)**; main sözleşmesiyle de
**57 passed (2,27 sn)**. Bir Starlette/AnyIO deprecation uyarısı var.
Yeni test üç gerçek HTTP işinden sonra bütün dosya ve dizinleri kontrol eder:
sahte başarı, eksik Cloudflare anahtarı hatası, yeniden sahte başarı. Servis yalnız
beklenen PNG/JSON yazar; `b4-kanit` veya başka kanıt dizini oluşturmaz.

Kök Compose + GPU override build context düzeltildi. Normalize assertionlar hem dalda
hem main arşiv kopyasında geçti: mevcut tek servis, aynı orkestratör ağı, aynı fiziksel
model birimi, doğru GPU Dockerfile, /app, UID/GID ve readonly mount'lar; port 8103:8000,
kurgu çakışması yok. Ağır GPU build/yerel model indirme yapılmadı.

Yeni bağımsız sahte HTTP smoke: sağlık 200, iş 202→tamamlandi, 422/404 doğru;
1080×1920 PNG, 0,025 sn; örnek ve çıktı SHA-256 eşit
(`66245172d82340cd50a2b6561ea42f95a4504cedbed7ed6ad833b0510253c5d4`).
İlk smoke servis hazır olmadan bağlantı reddi aldı; başarısız log silinmedi.
Sağlık 200 kontrolünden sonra sonraki deneme geçti.

Önceki gerçek uzak PNG tekrar doğrulandı: **1.700.136 B, PNG 1080×1920, 9:16**;
SHA-256 `455db302998e3b7cae85842aed8102d6a45d401c469e4a86f820f4e3a9d8b71f`.
Üretim **3,329 sn** önceki gerçek isteğe aittir. Yeni API çağrısı/retry yapılmadı.
Özgün dosyalar aynen korunarak PR kopyası
`veri/b4-kanit/lider-denetimi/uzak-pr/sahneler/sahne-3.png[.json]` hazırlandı.
JSON'da yalnız `dosya` alanı uyarlandı; özgün JSON ayrıca `ozgun/` altında korunur.
`-uzak` adı smoke betiğinin sahte çıktıyı koruma seçimidir; geçmiş tamamlanan iş
kaydı ve metadata eşleşir. Ayrı başarılı istek gövdesi kaydı bulunmadı.

Görsel gerçekten incelendi: mekanik eklem ve dişli; okunabilir metin/belirgin filigran
görülmedi, görünür gerilme yok. Üretim app kodu/payload değişmedi; önceki kabul geçerli.
Yeni metadata ve iş kayıtları ortak şemayla geçerli; argümansız doğrulama dal/main çıkış 0.
Tarihsel HTTP 400, seed çıkarılması ve sonraki gerçek başarı yukarıda korunmuştur.

Yeni kanıtlar ignored `veri/b4-kanit/lider-denetimi/` altında; sahte çıktı ayrı
`veri/calistirmalar/2026-12-03-94/` dizinindedir. Eski kanıtlara yazılmadı.
Komutlar, ayrıntılı bulgu matrisi, değişen dosyalar ve **Closes #14** içeren PR taslağı
[LIDER-DENETIMI.md](LIDER-DENETIMI.md) içindedir. Araştırma 3 Aralık resmî kaynaklarıyla
yenilendi; model lisansı, Cloudflare/BFL şartları ve kota/fiyat ayrı açıklandı.
**L1 kurulumun lider tarafından uygulanması, L2/T10 yerel OOM/süre/bellek, L3 aynı
tohumla iki gerçek yerel üretim açık kalır.**

Son güçlendirilmiş paket: dalda **57/57, 2,33 sn**; main sözleşmesiyle **57/57,
2,26 sn**. Son Compose assertionları da iki ortamda geçti. Yedi özgün/yeni çıktı/API
kanıtı main resmî doğrulayıcısında ayrı ayrı çıkış 0 (`kanit-semalari.txt`).
Kapsam/sır kontrolü: 9 değişen/yeni dosya, sır eşleşmesi 0, korunan yol değişimi 0;
`git diff --check` çıkış 0. Ayrıntı `git-denetimi.json`.
