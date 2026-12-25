# gorsel-uret — B4

Python/FastAPI servisi; ortak API ve dosya biçimleri `sozlesme/` tarafından belirlenir.
İlk teslim `b48d829` commit'iyle push edildi. 3 Aralık lider denetimi düzeltmeleri
henüz commit/push edilmedi; PR açılmadı. Sonuçlar [LIDER-DENETIMI.md](LIDER-DENETIMI.md) içinde.
Konteyner çalışma dizini `/app`, portu `8000`, ana bilgisayar adresi varsayılan
`http://127.0.0.1:8103` olur. Komutlar aksi belirtilmedikçe depo kökünde Bash/WSL içindir.
Windows PowerShell'de ortam değişkenini `$env:AYARLAR_DOSYASI="/app/veri/ayarlar.test.json"`
biçiminde atayın; stdin yönlendirmesi yerine `Get-Content -Raw <betik> | docker ... python -` kullanın.

## Başlatma ve API

Mevcut `veri/ayarlar.test.json` kullanılır; `gorsel_uret.mod` değeri `sahte` olmalı.
Kök ayarlar ve resmî örnekler değiştirilmez. `.env` isteğe bağlıdır; gerçek uzak kullanımda
yalnızca `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` ve ortak `UID`/`GID` değerleri gerekir.
Anahtarlar zaten kök `.env.example` dosyasında tanımlıdır.

```bash
export AYARLAR_DOSYASI=/app/veri/ayarlar.test.json
docker compose -f docker-compose.yml up -d --build --wait gorsel-uret
docker compose -f docker-compose.yml exec -T gorsel-uret python - < araclar/gorsel-uret/tests/smoke.py
```

Kök Compose mevcut servisi include eder. Orkestratör, model hazırlama ve üretimde aynı Compose proje adını kullanın (varsayılan veya hepsinde aynı `-p`). Farklı proje adı ayrı ağ ve model birimi açar.

| Uç nokta | Davranış |
|---|---|
| `GET /saglik` | Etkin ayar modunu ve sürümü döner; kimlik bilgisi veya GPU hazırlığı testi değildir. |
| `POST /isler` | `gorsel-uret-istegi` JSON gövdesi; HTTP 202, `is_id`, `durum: bekliyor`. |
| `GET /isler/{is_id}` | `bekliyor`, `calisiyor`, `tamamlandi` veya `hata`; ilerleme 0–1, UTC zamanları. |

`tests/smoke.py` resmî `istekler/sahne-3.json` dosyasını gönderir, sonucu sorgular,
PNG boyutunu/SHA-256 değerlerini ölçer ve API kanıtlarını `veri/b4-kanit/` altına kaydeder.
Normal sahte çıktı `veri/calistirmalar/2026-12-04-1/sahneler/sahne-3.png`,
sonuç `sahne-3.png.json` olur. Betik aynı çıktı adını yeniden yazabilir; test çalıştırması için ayrılmıştır.

## Modlar, ayarlar ve mimari

Her `/saglik` ve her iş kabulünde ayarlar diskten okunur ve `ayarlar` şemasıyla doğrulanır.
Çalıştırma klasöründe `ayarlar.json` varsa (videoya özel ayar) o iş için onun değerleri geçerlidir.
İstekte `mod` varsa ayarı geçersiz kılar; bu alan yalnızca araç testleri içindir.
Kuyruğa alınan iş kabul anındaki modu korur. Eksik/bozuk ayarlarda sessiz mod değişimi yapılmaz:
sağlık HTTP 503, iş `AYARLAR_GECERSIZ` ile biter; açık test modu verilmişse bu mod kullanılabilir.

- `sahte`: Sağlayıcı veya ağ çağrısı olmadan resmî PNG'nin baytları aynen kopyalanır.
  İstenen boyut örnekten farklı olsa bile dosya değiştirilmez; sonuç **gerçek örnek boyutlarını** taşır.
  Sözleşmenin sahte kopyalama kuralı bu modda önceliklidir.
- `uzak`: `UZAK_SAGLAYICI=cloudflare`; FLUX.1-schnell, dört adım. Model kodda sabittir;
  ücretli bir modele ayarla geçiş yapılmaz. Kimlikler `.env` üzerinden gelir.
- `yerel`: Önceden hazırlanmış Z-Image-Turbo, yalnızca isteğe bağlı GPU imajında.
  Varsayılan imaj PyTorch/CUDA içermez ve model indirmez.

Tek Uvicorn süreci ve tek FIFO işçisi vardır. Üretim ayrı thread'de yürür;
sağlık ve durum sorguları üretim sırasında cevaplanır. 128 bekleyen işten sonra yeni istek HTTP 503 alır.
İş geçmişi bellektedir; yeniden başlatmada kimlikler kaybolur. Tamamlanan dosyalar kalır.
Birden fazla worker/replica başlatmayın. Normal kapanış kuyruğu tüketir; zorla sonlandırmada
devam eden işler kurtarılmaz. Wan ile GPU sıralamasını orkestratör sağlar.

Gerçek sağlayıcının görseli Pillow ile RGB PNG'ye çevrilir; EXIF yönü uygulanır,
oran korunarak merkezden kırpılır ve LANCZOS ile kesin boyuta getirilir. Yazı katmanı eklenmez;
isteme yazı/filigran istemeyen yönlendirme eklenir, modelin yazı üretmediği gözle kontrol edilir.
Çıktı en çok 16 megapiksel ve bir kenarda 8192 piksel; kaynak en çok 16 megapikseldir.

Çalıştırma dizini `veri/calistirmalar/` altında olmalıdır. `veri/` önekli çıktı `/app`'e,
diğer çıktı çalıştırma klasörüne göre çözülür; her durumda aynı çalıştırma içinde kalır.
Mutlak yollar, `..`, Windows sürücü/ters eğik çizgi yolları ve sembolik bağlantılar reddedilir.
Linux `dir_fd`/`O_NOFOLLOW` işlemleri dosya yazımında bağlantı değiştirme yarışını da engeller.
PNG ve JSON ayrı ayrı aynı dizindeki geçici dosyadan `fsync` + atomik rename ile yazılır;
ikisi birlikte bir işlem değildir. JSON yazımı başarısızsa iş hata alabilir ve PNG kalabilir.

## Uzak mod ve ücretsiz kota

Cloudflare **Workers Free** hesabı kullanın; kart/ücretli plan eklemeyin. Hesaba kısıtlı
Workers AI token şablonu kullanılır; resmî REST belgesi elle token oluşturulduğunda
Workers AI Read ve Edit izinlerini ister. Token veya tam servis hata gövdesi loglanmaz.
HTTP yönlendirmeleri ve ortam proxy'leri kapalıdır; TLS doğrulaması açıktır.
Bağlantı 10 sn, okuma/yazma işlemi 120 sn zaman aşımına sahiptir; yanıt 32 MiB ile sınırlıdır.
Otomatik yeniden deneme yoktur: tekrar çağrı kota harcayabilir.

```bash
# .env içindeki değerleri servis ortamına almak için yeniden oluşturun.
docker compose -f docker-compose.yml up -d --force-recreate gorsel-uret
docker compose -f docker-compose.yml exec -T gorsel-uret python - --real < araclar/gorsel-uret/tests/smoke.py
# Kimlikler eksikse yalnızca eksik anahtar hata kanıtı:
docker compose -f docker-compose.yml exec -T gorsel-uret python - --missing-credentials < araclar/gorsel-uret/tests/smoke.py
```

Gerçek test çıktısı `sahneler/sahne-3-uzak.png` olur; sahte kanıt korunur.
Kimlikler eksikse `--real` çıkış kodu **2** ile engeli bildirir, geçmiş sayılmaz.
FLUX.1-schnell için uygulamanın doğrulanmış payload alanları yalnızca prompt ve steps; tohum yalnızca yerel modda uygulanır. 9:16 çıktı merkez kırpmasıyla sağlanır.
Konu kadrajda merkezde olmalıdır; kenarlardaki içerik kaybolabilir. Özgün içerik kalitesi,
robot kol eklemi/dişli kutusu uyumu ve okunabilir yazı bulunmaması insan tarafından incelenir.
Güncel kota, boyut desteği ve lisans kaynakları [araştırma raporunda](../../docs/arastirma/gorsel-uret.md).

## Yeni sağlayıcı ekleme

`app/providers/yeni_saglayici.py` ekleyin. Modülün `uret(istek: dict, ilerle)` fonksiyonu
`(gorsel_baytlari, uretici_adi)` döndürür; `ilerle(0.1..0.85)` bildirebilir.
Hatalar `AracHatasi(kod, Turkce_mesaj)` ile yükseltilir; sırlar istisna metnine konmaz.
Ortak `generation.py` boyutlandırmayı, şema doğrulamasını ve atomik yazımı yapar.
Compose ortamında `UZAK_SAGLAYICI=yeni_saglayici` seçip imajı yeniden oluşturun.
Diğer sağlayıcılar, istek/sonuç şemaları ve `ayarlar.json` değişmez. Gerekirse yalnızca
yeni modülün bağımlılığını imaja ekleyin. İleride ücretli sağlayıcı da bu arayüzle eklenebilir;
bu teslimde ücretli çağrı kodu yoktur. Yeni sır gerekiyorsa kök `.env.example` dosyasına yalnızca adı eklenir.

## Liderin bilgisayarında yerel çalıştırma

Bu bölüm **yalnızca lider içindir**. Buradaki indirme/GPU build/üretim komutları geliştirme
bilgisayarında çalıştırılmadı. Docker Desktop/WSL2 GPU desteği veya Linux NVIDIA sürücüsü ve
NVIDIA Container Toolkit gerekir. Docker'a yaklaşık 26 GB kullanılabilir RAM ayırın;
işletim sistemi için RAM bırakın. En az 60 GB boş disk önerilir.

Modelin resmî dosyaları: `Tongyi-MAI/Z-Image-Turbo`; `transformer/` 24,6 GB (3 shard),
`text_encoder/` 8,05 GB (3 shard), `vae/` 168 MB; ayrıca `tokenizer/`, `scheduler/`,
`model_index.json`, JSON indeksleri gerekir. Toplam yaklaşık 32,8 GB indirilen modeldir.
Kaynak ve lisans dosyaları korunur. BF16 yükleme ağırlıkların RAM kullanımını yaklaşık yarıya indirir.
İmaj CUDA tabanı tek başına yaklaşık 4,45 GB sıkıştırılmış katman içerir; toplam kurulum daha büyüktür.
Model ve HF önbelleği adlandırılmış `gorsel-modeller` birimindedir, depoya girmez.
Kök Compose ile GPU override **aynı mevcut servisi** genişletir. Ek ağ veya servis yoktur;
orkestratörün ağı, `/app`, UID/GID, salt okunur ayar/sözleşme mount'ları korunur.
Model hazırlama ve üretimde aynı proje adıyla fiziksel `<proje>_gorsel-modeller` birimi
`/modeller` olarak bağlanır. `HF_HOME=/modeller/hf`; checkpoint `/modeller/Z-Image-Turbo`.
GPU ek dosyası yalnız kök `docker-compose.yml` üzerine uygulanır; tek başına kullanılmaz.

```bash
export AYARLAR_DOSYASI=/app/veri/ayarlar.test.json
# İki dosya birlikte: GPU yalnızca bu ek dosyada istenir.
docker compose -f docker-compose.yml -f araclar/gorsel-uret/compose.gpu.yml build gorsel-uret
# Aşağıdaki 1000:1000 değerini .env içindeki UID:GID ile eşleyin.
docker compose -f docker-compose.yml -f araclar/gorsel-uret/compose.gpu.yml run --rm --no-deps --user 0 --entrypoint sh gorsel-uret -c 'mkdir -p /modeller/Z-Image-Turbo && chown -R 1000:1000 /modeller'
# Bu adım ağır indirme yapar; yalnızca lider çalıştırır. Resmî checkpoint commit'i kullanılır.
docker compose -f docker-compose.yml -f araclar/gorsel-uret/compose.gpu.yml run --rm --no-deps --entrypoint python gorsel-uret -c 'from huggingface_hub import snapshot_download; snapshot_download("Tongyi-MAI/Z-Image-Turbo", revision="8baca7f", local_dir="/modeller/Z-Image-Turbo", allow_patterns=["model_index.json","transformer/*","text_encoder/*","vae/*","tokenizer/*","scheduler/*","LICENSE*","README.md"])'
docker compose -f docker-compose.yml -f araclar/gorsel-uret/compose.gpu.yml up -d --wait gorsel-uret
# Resmî sahne-3.json üzerine yalnızca test için mod:yerel koyar, 202 ve sonucu kaydeder:
docker compose -f docker-compose.yml -f araclar/gorsel-uret/compose.gpu.yml exec -T gorsel-uret python - --local < araclar/gorsel-uret/tests/smoke.py
docker compose -f docker-compose.yml logs gorsel-uret
```

Normal kullanım için lider test ayar kopyasında `gorsel_uret.mod=yerel` seçer;
yeniden başlatma gerekmez. Test betiği açık `mod:yerel` verdiği için ayarı değiştirmesi gerekmez.

Beklenen çıktı: `veri/calistirmalar/2026-12-04-1/sahneler/sahne-3-yerel.png`, tam
1080×1920 PNG ve yanındaki `.png.json`; `uretici: "Z-Image-Turbo / Tongyi-MAI/Z-Image-Turbo"`.
Yerel iş doğal çözünürlük olarak 576×1024 üretir, ortak işlem bunu 1080×1920 yapar.
BF16, blok blok CPU offload (sıradaki blok ayrı CUDA akışında önceden yüklenir), VAE tiling/slicing
ve en çok 589.824 doğal piksel kullanılır. RTX 4060 Laptop ölçümünde (2026-12-25, `docs/olcum/gorsel_deneme.py`)
eski alt modül offload'a göre üretim 45 → 29 sn, toplam iş 56 → 37 sn sürdü; pikseller birebir aynı,
tepe VRAM ~1,4 GB, süreç RAM tepesi ~22 GB (eskisi ~20 GB).
Model her iş sonunda bırakılır ve CUDA önbelleği boşaltılır; Wan için VRAM serbest kalır.

Mühendislik hedefi tepe VRAM'in 8 GB altında, RAM'in 30 GB altında kalmasıdır;
**bu donanımda henüz ölçülmedi veya garanti edilmedi**. CPU offload ve her işte yükleme nedeniyle
ilk iş/sonraki işler birkaç dakika sürebilir; 15–20 sn blog tahmini burada geçerli kabul edilmez.
`uretim_suresi_sn` model yüklemeyi içerir; logdaki `tepe_vram_bayt` PyTorch ayrılmış tepe belleğidir.
Lider ayrıca `nvidia-smi` ve `docker stats` ile toplam GPU/RAM tepesini kaydetmelidir.

Aynı `tohum` CPU generator'ına verilir (64 bite indirgenir); deterministik algoritmalar açık,
TF32 ve cuDNN benchmark kapalıdır. Aynı model, paketler, sürücü ve cihazda iki kez `--local`
çalıştırıp PNG SHA-256 değerlerini karşılaştırın. Farklı donanım/sürüm arasında bit eşitliği vaat edilmez.
İkinci işten önce ilk PNG'nin hash'ini kaydedin; aynı yol yeniden yazılır.

Yakalanabilen CUDA/RAM OOM işi `BELLEK_YETERSIZ` ile bitirir; işçi sonraki işi alır.
Wan ve diğer GPU uygulamalarını kapatın, Docker RAM sınırını/boş RAM'i kontrol edin.
Gerekirse `yerel.py` içindeki doğal çözünürlük tavanını düşürerek yeniden build edin; sonuç yine
istenen boyuta ölçeklenir. İşletim sistemi OOM-kill yaparsa süreç hata yanıtı yazamaz;
`docker inspect` içindeki `OOMKilled` ve container loglarını inceleyip servisi yeniden başlatın.
Deterministik kernel bulunmaması `YEREL_URETIM_HATASI` verebilir; sürüm değişikliğini kaydedin.

## Hata kodları

| Kod | Açıklama |
|---|---|
| `GECERSIZ_ISTEK` | HTTP 422, JSON/şema hatası, iş açılmaz. |
| `IS_BULUNAMADI` | HTTP 404, bilinmeyen veya yeniden başlatmadan önceki kimlik. |
| `KUYRUK_DOLU` | HTTP 503, 128 bekleyen iş sınırı. |
| `AYARLAR_GECERSIZ` | Ayarlar okunamadı/şemaya uymuyor; sağlıkta HTTP 503. |
| `GECERSIZ_YOL` | Çalıştırma dışına çıkma, symlink veya PNG olmayan çıktı. |
| `DOSYA_YAZILAMADI` | İzin, disk veya güvenli dizin açma/yazma hatası. |
| `BOYUT_SINIRI` | İstenen çıktı kaynak sınırını aşıyor. |
| `ORNEK_BULUNAMADI` | Salt okunur sözleşme örneği yok. |
| `SAGLAYICI_YOK` | Seçilen sağlayıcı modülü geçersiz/yüklenemedi. |
| `SAGLAYICI_SINIRI` | Cloudflare istem uzunluğu aşıldı. |
| `CLOUDFLARE_ANAHTAR_YOK` | Hesap kimliği/token eksik. |
| `CLOUDFLARE_KIMLIK_GECERSIZ` | Hesap kimliği biçimi hatalı. |
| `CLOUDFLARE_YETKI` | HTTP 401/403; izin, hesap veya plan kısıtı. |
| `CLOUDFLARE_KOTA` | HTTP 402/429; ücretsiz kota/hız/kapasite sınırı; yükseltme yapılmaz. |
| `CLOUDFLARE_ZAMAN_ASIMI` | İstemci bağlantı/okuma/yazma zaman aşımı. |
| `CLOUDFLARE_AG` | TLS/DNS/bağlantı hatası. |
| `CLOUDFLARE_SERVIS` | Diğer başarısız HTTP veya `success:false`. |
| `CLOUDFLARE_YANIT` | Bozuk JSON/base64 veya 32 MiB üstü yanıt. |
| `GECERSIZ_GORSEL` | Görsel çözümlenemedi veya kaynak piksel sınırı aşıldı. |
| `YEREL_BAGIMLILIK_YOK` | GPU imajı kullanılmamış. |
| `GPU_YOK` | CUDA GPU görünmüyor. |
| `YEREL_MODEL_YOK` | Önceden indirilen model bulunamadı. |
| `BELLEK_YETERSIZ` | Yakalanan CUDA/RAM OOM. |
| `YEREL_URETIM_HATASI` | Yerel yükleme/kernel/üretim hatası. |
| `BEKLENMEYEN_HATA` | Ayrıntıları sır sızdırmamak için dışarı verilmeyen hata. |

Üretim hataları HTTP 202'den sonra işin `hata.kod`/`hata.mesaj` alanlarında görünür.

## Docker testleri ve doğrulama

```bash
docker build --target test -t b4-gorsel-test araclar/gorsel-uret
docker run --rm --network none --user 1000:1000 -v "$PWD/sozlesme:/app/sozlesme:ro" b4-gorsel-test
docker run --rm --network none --user 1000:1000 -v "$PWD/sozlesme:/app/sozlesme:ro" b4-gorsel-test python sozlesme/dogrula.py
docker compose -f docker-compose.yml exec -T gorsel-uret python sozlesme/dogrula.py saglik veri/b4-kanit/saglik.json
docker compose -f docker-compose.yml exec -T gorsel-uret python sozlesme/dogrula.py is-baslatildi veri/b4-kanit/is-baslatildi.json
docker compose -f docker-compose.yml exec -T gorsel-uret python sozlesme/dogrula.py is-durumu veri/b4-kanit/is-durumu.json
docker compose -f docker-compose.yml exec -T gorsel-uret python sozlesme/dogrula.py gorsel-sonucu veri/calistirmalar/2026-12-04-1/sahneler/sahne-3.png.json
docker compose -f docker-compose.yml stop gorsel-uret
```

Pytest dış ağı kapalı çalışır. Cloudflare HTTP yanıtları ve yerel pipeline test dublörleriyle
sınanır; bunlar gerçek görsel üretimi kanıtı değildir. Gerçek uzak test `--real`, gerçek yerel
test `--local` ile ayrıca yapılır. Gerçek sonuçlar ve kabul matrisi [TEST-SONUCLARI.md](TEST-SONUCLARI.md) içindedir.

Lisanslar: Z-Image-Turbo ve FLUX.1-schnell Apache-2.0; modellerin lisans/NOTICE koşulları ve
Cloudflare hizmet şartları geçerlidir. Resmî örnek yer tutucudur; yapay zekâ üretimi diye sunulmaz.

## Lider denetimi — yeniden doğrulama

Varsayılan servis yalnız istenen PNG ve `.png.json` yazar; `b4-kanit` oluşturmaz.
İş kayıtları bellektedir. Kalıcı kanıtları `tests/smoke.py` ve `tests/uzak_kanit.py`
gibi açıkça çalıştırılan test betikleri yazar. Tanı için ek üretim seçeneği eklenmedi.
Yeni HTTP regresyonu boş geçici dizinde gerçek Uvicorn/TCP ile başarı, eksik anahtar
hatası ve tekrar başarı sonrası bütün dosya listesini kontrol eder; dış ağ kapalıdır.

Eski kanıtları korumak için smoke betiğinde `B4_KANIT_KLASORU` ve
`B4_CALISTIRMA_KLASORU` ortam değişkenleriyle yeni test dizinleri seçilebilir.
3 Aralık testi `veri/b4-kanit/lider-denetimi/http` ve
`veri/calistirmalar/2026-12-03-94` kullandı. Bunlar yalnız test betiğinin seçenekleridir.

```powershell
& araclar/gorsel-uret/tests/compose_dogrula.ps1
docker run --rm --network none --cpus 2 --user 1000:1000 -v "${PWD}/sozlesme:/app/sozlesme:ro" b4-gorsel-test
docker run --rm --network none --user 1000:1000 -v "${PWD}/sozlesme:/app/sozlesme:ro" -v "${PWD}/veri:/app/veri" -v "${PWD}/araclar/gorsel-uret/tests:/denetim:ro" b4-gorsel-test python /denetim/uzak_kanit.py
```

Son komut mevcut gerçek uzak PNG'yi doğrular, yeni API çağrısı yapmaz. PR paketi
`veri/b4-kanit/lider-denetimi/uzak-pr/` altında oluşturulur. Hedef varsa betik durur;
eski kanıtları silmeyin, yeni tekrar için betikte farklı bir hedef seçin.
PNG baytları aynıdır, kopyanın JSON'unda yalnız `dosya` alanı `sahneler/sahne-3.png`
olur; özgün JSON `ozgun/` altında aynen korunur. Bu işlem yeni üretim değildir.
Özgün `-uzak` adı smoke betiğinin gerçek modda sahte `sahne-3.png` dosyasını korumasından
gelir; geçmiş iş kaydı ve metadata bu adla eşleşir. Ayrı başarılı istek gövdesi kaydı
bulunmadığından elde olmayan bir istek günlüğü kanıt olarak sunulmaz.

Başlangıç 56/56; yeni HTTP regresyonuyla 57/57. Güncel main sözleşmesiyle 57/57.
Kök Compose + GPU normalize assertionları hem dalda hem main anlık kopyasında geçer.
L1 kurulumun lider tarafından bağımsız uygulanması, L2 gerçek yerel OOM/süre/bellek
(T10), L3 aynı tohumla iki gerçek yerel üretimin hash eşitliği açık kalır.
