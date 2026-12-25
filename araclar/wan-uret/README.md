# wan-uret — B1

Wan video üretimi için Python/FastAPI servisi. Sözleşme: `sozlesme/`.
Konteyner çalışma dizini `/app`, portu `8000`; ana bilgisayar adresi varsayılan
`http://127.0.0.1:8101`. Aşağıdaki Bash/WSL komutları depo kökünde çalıştırılır.
PowerShell'de ortam değişkenlerini `$env:AD="deger"` biçiminde atayın ve
`< betik.py` yerine `Get-Content -Raw betik.py | docker ... python -` kullanın.

## Başlatma ve API

Mevcut `veri/ayarlar.test.json` içindeki `wan_uret.mod` değeri `sahte` olmalıdır.
Kök ayarlar ve resmî örnekler değiştirilmez. UID/GID kök `.env` üzerinden ortak kullanıcıya
ayarlanır; varsayılan 1000:1000. GPU veya HF_TOKEN sahte başlangıç için gerekmez.

```bash
export AYARLAR_DOSYASI=/app/veri/ayarlar.test.json
docker compose -f docker-compose.yml up -d --build --wait wan-uret
docker compose -f docker-compose.yml exec -T wan-uret python - < araclar/wan-uret/tests/smoke.py
```

Kök Compose include düzeninde `docker compose up wan-uret` de kullanılabilir.

| Uç nokta | Yanıt |
|---|---|
| `GET /saglik` | `saglik`: etkin ayar modu, araç adı ve sürüm. |
| `POST /isler` | `wan-uret-istegi` gövdesi; HTTP 202, `is_id`, `durum: bekliyor`. |
| `GET /isler/{is_id}` | `is-durumu`; ilerleme 0–1, UTC zamanları, sonuç veya hata. |
| `GET /baglanti` | `baglanti`; Higgsfield hesabı bağlı mı (anahtar dönmez). |
| `POST /baglanti/test` | `baglanti-testi`; kayıtlı anahtarı dener, üretim yapmaz. |

`smoke.py` resmî sahne-1 isteğini gönderir, ara ve son durumları sorgular,
ffprobe ölçümü yapar ve kanıtları dışlanan `veri/b1-kanit/` altına yazar.
Sahte çıktı `veri/calistirmalar/2026-12-04-1/sahneler/sahne-1.mp4`,
sonuç ise `sahne-1.mp4.json` olur. Test tekrarında aynı dosyalar yenilenir.

## Modlar, ayarlar ve kuyruk

Her iş kabulünde ve her sağlık sorgusunda ayarlar yeniden okunur ve bütün `ayarlar` şemasıyla
doğrulanır. `wan_uret.mod` modu, `wan_uret.yerel_model` yerel modeli belirler.
Çalıştırma klasöründe `ayarlar.json` varsa (videoya özel ayar) o iş için onun değerleri geçerlidir.
İstekteki `mod` yalnızca testler için ayarı geçersiz kılar; orkestratör yazmaz.
Kuyruktaki iş, kabul anındaki ayarların kopyasını korur. Bozuk/eksik ayarlar sağlıkta HTTP 503,
işte `AYARLAR_GECERSIZ` üretir; sessiz varsayılan model seçilmez.

Tek Uvicorn worker ve tek FIFO işçisi kullanılır. Üretim bir thread'de çalışır; HTTP döngüsü
engellenmez. 128 bekleyen işten sonra yeni başlatma HTTP 503 alır. İş geçmişi bellektedir;
yeniden başlatmada kimlikler kaybolur, tamamlanan çıktı dosyaları kalır. Birden fazla worker
veya replica açmayın. Normal kapanış kuyruğu tüketir; zorla durdurma işi kurtarmaz.

- `sahte`: Resmî MP4 bayt bayt kopyalanır. Gerçek genişlik/yükseklik/fps/süre ffprobe ile
  ölçülür; `uretici: sahte`. İstenen kısa süre için bile örnek kesilmez.
- `uzak`: HF_TOKEN ile ücretsiz ZeroGPU; varsayılan `HF_SPACE=KingNish/wan2-2-fast`.
  `uretici: hf-zerogpu`.
- `yerel`: **FastWan2.2-TI2V-5B** (varsayılan, 8 GB GPU), **LTX-2.5-Fast** (22B damıtılmış 8 adımlı, `Lightricks/LTX-2.5-Diffusers`, RTX 3090 / 24 GB VRAM için `LTX_QUANT=4bit` NF4 + CPU offload) veya **Wan2.2-TI2V-5B**; yalnızca ayrı GPU imajında, önceden hazırlanmış adlandırılmış model biriminden. Servis model indirmez.
  LTX-2.5-Fast damıtılmış model olduğu için CFG, STG ve modality yönlendirmeleri (görüntü ve ses) kapalıdır;
  açık kalırsa her adımda transformer üç kez çalışır. İstem zenginleştirme parçaları (`processor/`,
  `prompt_enhancer/`) indirilmez ve yüklenmez.
- `higgsfield`: İsteğe bağlı, ücretli; kullanıcının **kendi** Higgsfield API hesabı. Kullanılamazsa
  `yerel` moda dönülür. `uretici: higgsfield/<model>`.

## Higgsfield (isteğe bağlı)

Panelde **Ayarlar → Hesap Bağlantıları** ekranından anahtar kimliği ve gizli anahtar girilir, bağlantı
test edilir, model seçilir (`ayarlar.json` → `wan_uret.higgsfield.model`). Anahtar ayarlara yazılmaz;
`gizli/.env` veya kök `.env` içindedir (`gizli/README.md`). `HF_TOKEN` ile ilgisi yoktur.

**Web aboneliği API'yi kapsamaz.** Higgsfield API'si ayrı, ön ödemeli USD bakiyesiyle çalışır.
22 Aralık 2026 belgelerindeki fiyatlar (değişebilir):

| `model` | Çözünürlük | Yaklaşık 5 sn |
|---|---|---|
| `happy-wan` (varsayılan) | 720p | 0,50 USD |
| `kling-4.5-preview` | 1080p | 0,99 USD |
| `seedance-2.5` | 720p | 0,59 USD |

- İş gönderilir, durumu sorulur, video indirilip diğer gerçek videolarla aynı biçime (704×1280, 24 fps,
  sessiz) çevrilir. Başlangıç görseli varsa önce Higgsfield'a yüklenir.
- Her iş tek `Idempotency-Key` ile gönderilir; yanıt kaybolursa aynı anahtarla yinelenir, ikinci kez
  ücretlendirilmez. Durum sorgusundaki kısa kesintiler ve indirme hatası işi hemen düşürmez.
- Bekleme sınırı `HIGGSFIELD_ZAMAN_SINIRI_SN` (varsayılan 900 sn).
- **Dönüş:** Anahtar, bakiye, bağlantı, içerik reddi veya üretim hatasında aynı sahne yerel modelle
  üretilir; nedeni sonuçtaki `yedek` alanındadır. Zaman aşımında Higgsfield işi sürüyor ve
  ücretlendirilmiş olabilir. Yerel model de yoksa iş yerel modelin hatasıyla biter.
- Bu modellerin istek şemasında bulunmadığı için olumsuz istem ve tohum gönderilmez.

Kaynaklar: [kimlik doğrulama](https://docs.higgsfield.ai/docs/authentication.md),
[istekler](https://docs.higgsfield.ai/docs/concepts/requests.md),
[hatalar](https://docs.higgsfield.ai/docs/concepts/errors.md),
[faturalama](https://docs.higgsfield.ai/docs/concepts/billing-and-retention.md),
[API ve abonelik farkı](https://higgsfield.ai/creator-hub/help-center/integrations/what-is-the-higgsfield-api).

## Medya ve dosya güvenliği

`calistirma_klasoru` `veri/calistirmalar/` altında olmalıdır. `veri/` önekli dosyalar
`/app`'e, diğerleri çalıştırma klasörüne göre çözülür; çıktı ve başlangıç görseli aynı
çalıştırma içinde kalır. Mutlak yol, `..`, sürücü adı, ters eğik çizgi ve symlink reddedilir.
Linux `dir_fd`/`O_NOFOLLOW` yazma ve görsel açma sırasında bağlantı değiştirme yarışını engeller.
Başlangıç görseli düzenli dosya ve en çok 32 MiB olmalıdır; özel geçici kopyası kullanılır.
**Sahte modda da görselin varlığı kontrol edilir**; görselin içeriği üretimde kullanılmaz.
Gerçek modlarda görsel ayrıca çözülür, en çok 16 megapiksel kabul edilir ve oran korunarak
hedefe kırpılır.

Gerçek videolar FFmpeg ile H.264/yuv420p MP4'e çevrilir: oranı koruyan ölçekleme ve merkez
kırpması, 704×1280, 24 fps, ses yok. Bu işlem görüntüyü germez; kenarları kırpabilir.
Süre uzatılmaz/kare tekrarıyla doldurulmaz, en fazla istenen süreye kesilir.
Uzak istek süresi en az 2 saniye olmalıdır; daha kısa istek geçerli ortak şemaya sahip
olsa da bu sağlayıcıda açık iş hatası alır. Son uzak dosya ayrıca H.264 MP4,
0,54–0,58 oran ve 2 sn ≤ süre ≤ istenen süre + 0,2 sn koşullarıyla denetlenir.
Medya alt süreçlerinde ağ protokolleri kapalıdır, ffprobe 20 sn, ffmpeg 180 sn ile sınırlıdır.

MP4 akış halinde, JSON UTF-8 olarak aynı dizindeki geçici dosyaya yazılır; `fsync` ve atomik
rename uygulanır. İki dosya birlikte bir işlem değildir: JSON yazılamazsa MP4 kalabilir.
Gerçek çıktı metaverisi daima son dosyadan ölçülür; istekteki değerler kopyalanmaz.

## ZeroGPU kullanımı ve Space değişimi

HF hesabı ve yalnızca gerekli okuma/Space erişim yetkili token kullanıcı tarafından hazırlanır.
`HF_TOKEN` yalnızca kök `.env` içinde tutulur; adı zaten `.env.example` dosyasındadır.
Ücretsiz hesap kullanın; ücretli kota/ön ödemeli kredi eklemeyin. Token kaydetme/giriş,
Space kopyalama veya ücretli donanım açma çağrısı yoktur.

```bash
export HF_SPACE=KingNish/wan2-2-fast
docker compose -f docker-compose.yml up -d --force-recreate wan-uret
# İş başına yalnızca bir submit; otomatik GPU yeniden denemesi yapılmaz.
docker compose -f docker-compose.yml exec -T wan-uret python - --real < araclar/wan-uret/tests/smoke.py
```

Gerçek test hedefi `sahneler/sahne-1-uzak.mp4` seçilerek sahte kanıt korunur.
HF_TOKEN eksikse betik **çıkış 2 / ENGELLİ** verir; gerçek üretim geçmiş sayılmaz.

2 Aralık 2026 tarihinde iki Space metadata ve canlı `/gradio_api/info` ile sorgulandı;
ikisi de RUNNING idi. Bu, üretimin başarılı olduğu anlamına gelmez.
Doğrulanan imzalar ve kaynak revizyonları araştırma raporundadır.
KingNish T2V ve I2V sunar; 576×1024 istenir (Space slider sınırı en çok 1024).
Diğer Space yalnızca I2V'dir ve zorunlu görsel ister:

```bash
export HF_SPACE=zerogpu-aoti/wan2-2-fp8da-aoti-faster
docker compose -f docker-compose.yml up -d --force-recreate wan-uret
# Önce örnek PNG'yi resmî örneği değiştirmeden çalışma klasörüne kopyalayın:
docker compose -f docker-compose.yml exec -T wan-uret python -c 'import shutil; shutil.copyfile("/app/sozlesme/ornekler/calistirma/2026-12-04-1/sahneler/sahne-3.png","/app/veri/calistirmalar/2026-12-04-1/baslangic.png")'
docker compose -f docker-compose.yml exec -T wan-uret python - --real --image baslangic.png < araclar/wan-uret/tests/smoke.py
```

Her çağrıda canlı API imzası doğrulanır. Tanınmayan imza GPU submit öncesi reddedilir;
yeni Space bu iki imzadan birini sunuyorsa sadece HF_SPACE değişir.
Yeni arayüz için `zerogpu.py` içinde kaynak ve canlı şemaya dayanarak yeni profil eklenmeli,
parametre uydurulmamalı ve test yazılmalıdır. I2V sunmayan imzada görsel verilirse
`HF_I2V_DESTEKLENMIYOR`; I2V-only Space'te görsel yoksa
`HF_BASLANGIC_GORSELI_GEREKLI` döner.

Gradio istemcisi HF token aktarımını yapar, telemetri kapalıdır. API isteği 30 sn,
uzak iş bekleme 300 sn; istemci/indirme dahil ayrı süreç 360 sn ile sınırlıdır.
Zaman aşımında iptal istenir, gerekirse istemci süreci sonlandırılır. Sunucuda başlamış bir
GPU işinin hemen duracağı garanti edilemez; kullanıcı otomatik tekrar yapmamalıdır.
Uzak video en çok 256 MiB indirilir; HTTPS ve seçilmiş Space kökeni doğrulanır.
Uzak dosya yolu yerel dosya olarak açılmaz. Token veya ham servis istisnası yanıta/loga taşınmaz.

## Liderin bilgisayarında yerel çalıştırma

Bu bölüm **yalnızca lider içindir**. Ağır model/GPU imajı bu geliştirme bilgisayarında
indirilmedi ve çalıştırılmadı. NVIDIA sürücüsü ve Docker GPU/WSL2 veya Container Toolkit
gereklidir. Wan ile gorsel-uret yerel işlerini sırayla başlatma orkestratörün sorumluluğudur.

Gerekli dosyalar: seçilen modelin `model_index.json`, `scheduler/`, `tokenizer/`,
`text_encoder/`, `transformer/`, `vae/` ve ilgili safetensors JSON indeksleri.
Resmî Wan deposu yaklaşık 34,2 GB: transformer 20 GB, T5 11,4 GB, VAE 2,82 GB.
FastWan deposu yaklaşık 24,2 GB; transformer 10 GB.
Sürüme göre boyut değişir. İki modeli sıfırdan kurmak için imaj/geçici alanla birlikte
en az 80 GB boş disk önerilir. Model lisanslarını koruyun.
Kaynaklar: [Wan](https://huggingface.co/Wan-AI/Wan2.2-TI2V-5B-Diffusers/tree/main),
[FastWan](https://huggingface.co/FastVideo/FastWan2.2-TI2V-5B-FullAttn-Diffusers/tree/main).

### Mevcut wan-deneme-cache birimini yeniden kullanma

Birim aynı makinedeyse **yeniden kullanılabilir**; taşınmış farklı bilgisayarda otomatik
bulunmaz. İçindeki Hugging Face `models--Wan-AI--Wan2.2-TI2V-5B-Diffusers/snapshots/`
ve `blobs/` yapısı tam olmalı, UID/GID okuma hakkı bulunmalıdır.
Önbelleğin iç yolu lider betiklerinde belirtilmediğinden tahmin edilmez; salt okunur inceleyin:

```bash
docker build --target test -t b1-wan-test araclar/wan-uret
docker run --rm -v wan-deneme-cache:/modeller:ro b1-wan-test find /modeller -maxdepth 5 -type d -name 'models--Wan-AI--Wan2.2-TI2V-5B-Diffusers'
export WAN_MODEL_VOLUME=wan-deneme-cache
# Bulunan dizinin üst dizini örneğin /modeller/huggingface/hub ise:
export WAN_HUB_CACHE=/modeller/huggingface/hub
```

Bu yalnızca örnektir; bulunan **gerçek üst dizini** kullanın.
Yeni birimde varsayılan `WAN_MODEL_VOLUME=wan-uret-modeller`,
`WAN_HUB_CACHE=/modeller/hub` olur. Var olan birim silinmez.
Her işi kabul eden servis `local_files_only=True` ile cache'i okur;
eksik modelde `YEREL_MODEL_YOK` verir, gizlice indirmez.

### Kurulum, model seçimi ve iş başlatma

```bash
export AYARLAR_DOSYASI=/app/veri/ayarlar.test.json
docker compose -f docker-compose.yml -f araclar/wan-uret/compose.gpu.yml config --quiet
docker compose -f docker-compose.yml -f araclar/wan-uret/compose.gpu.yml build wan-uret
# Yalnızca yeni/boş birim için, 1000:1000 değerini .env UID:GID ile eşleyin.
docker compose -f docker-compose.yml -f araclar/wan-uret/compose.gpu.yml run --rm --no-deps --user 0 --entrypoint sh wan-uret -c 'mkdir -p "$HF_HUB_CACHE" && chown 1000:1000 /modeller "$HF_HUB_CACHE"'
# Mevcut Wan modelinin indirmeden hazır olduğunu kontrol eder:
docker compose -f docker-compose.yml -f araclar/wan-uret/compose.gpu.yml run --rm --no-deps --entrypoint python wan-uret /opt/wan-uret/betikler/model_hazirla.py --model Wan2.2-TI2V-5B
# YALNIZCA LİDER: FastWan eksikse açık indirme; snapshot hash'ini kaydedin.
docker compose -f docker-compose.yml -f araclar/wan-uret/compose.gpu.yml run --rm --no-deps --entrypoint python wan-uret /opt/wan-uret/betikler/model_hazirla.py --model FastWan2.2-TI2V-5B --indir
docker compose -f docker-compose.yml -f araclar/wan-uret/compose.gpu.yml up -d --wait wan-uret
# Yalnızca test ayarını değiştirir; kök ayarlara yazmaz.
docker compose -f docker-compose.yml exec -T wan-uret python -c 'import json; from pathlib import Path; p=Path("/app/veri/ayarlar.test.json"); a=json.loads(p.read_text()); a["wan_uret"]={"mod":"yerel","yerel_model":"FastWan2.2-TI2V-5B"}; p.write_text(json.dumps(a),encoding="utf-8")'
docker compose -f docker-compose.yml exec -T wan-uret python - --local < araclar/wan-uret/tests/smoke.py
```

Yedek modele geçişte aynı ayar komutunda sadece `yerel_model` değerini
`Wan2.2-TI2V-5B` yapın; servis yeniden başlamadan sonraki iş bunu kullanır.
Yerel I2V için yukarıdaki örnek PNG kopyasını oluşturup aynı smoke komutuna
`--local --image baslangic.png` verin. `mod: yerel` test betiğinde açıkça eklenir;
istek ve sorgulanan kimlik/sonuç stdout ve kanıt dosyalarında görünür.
Aynı test hedefi yeniden yazılacağından modellerin kanıtlarını ayrı kopyalayın.

Beklenen çıktı `sahneler/sahne-1-yerel.mp4` ve `.mp4.json`; 704×1280 H.264 MP4,
24 fps, 5 sn istek için yaklaşık 5 sn, `uretici` seçilen model adıdır.
Yerel denoise 121 kare üretir; ortak kodlama en fazla 5 saniyeye kırpar.
Wan yedeği 30 adım/CFG 5; FastWan, doğrulanmış KingNish uygulamasındaki dört adım/CFG 0
ve UniPC flow_shift 8 ayarını kullanır. FastVideo'nun üç adımlı özel DMD tarifinin
birebir uygulaması olduğu iddia edilmez; kalite ve I2V uyumu lider tarafından sınanır.

T5 yalnız CPU'da, BF16 yüklenir; metin gömmeleri üretildikten sonra T5 bırakılır.
Transformer BF16, tek blok group offload ile çalışır; sıradaki blok ayrı CUDA akışında önceden
yüklenir (`use_stream`, `low_cpu_mem_usage`). Pipeline'ın VAE'si (I2V görsel kodlama) 256 piksel/192 stride
tiling kullanır. Çözme önce 384 piksel/320 stride parçayla yapılır; ekran kartı yetmezse aynı işte
256/192'ye düşülür (`cozme_bellek_yetmedi` metriği), o da yetmezse `BELLEK_YETERSIZ`. Diffusers VAE zaman
bloklarını causal cache koruyarak çözer; bağımsız zaman dilimlerini kesip birleştirme yapılmaz.

RTX 4060 Laptop 8 GB ölçümü (2026-12-25, FastWan, 5 sn/121 kare, `docs/olcum/wan_cozme_deneme.py tam`,
üretimin tam yolu tek süreçte): eski ayar (akışsız, 256/192) T5 15 sn + üretim 110 sn + çözme 241 sn = 370 sn,
tepe RAM 19,9 GB. Yeni ayar T5 16 sn + üretim 93 sn + çözme 181 sn = 298 sn, tepe RAM 11,4 GB. Gizli video
birebir aynı; çözülen video 256/192'ye göre ortalama PSNR 48,6 dB (en düşük kare 47,4 dB), 16'dan büyük fark
piksellerin %0,012'sinde, parça ek yerlerinde. Çözme tepesi PyTorch'ta 7,1 GB ayrılmış 7,4 GB, nvidia-smi'de
7,8/8,0 GB: kartı başka uygulama kullanıyorsa küçük parçaya düşülür. 512/448 ve parçasız çözme bellek aşar.
T2V sırasında da VAE CPU'da tutulur: pipeline'ın 5B için spatial ölçek 16'yı alması gerekir.
Denoise bitince transformer bırakılır, VAE ayrı GPU aşamasında çözülür.
Tam video float32'ye çevrilmeden önce CPU'ya taşınır. CPU/float32 decode geri dönüşü yoktur.

Liderin **önceki ayrı denemesi**: Wan 30 adım üretim 1334 sn, BF16 çözme 176,8 sn;
çözme tepe VRAM 4,18 GiB. T5/yükleme ve üretim tepe VRAM'i kaydedilmedi.
Bu servisin süresi/belleği ölçülmüş değildir. Wan için 25 dakika üzeri iş bütçesi ayırın;
stream kapalı yaklaşım daha yavaş olabilir. FastWan için güvenilir süre/bellek sayısı henüz yoktur.
**8 GB VRAM/30 GB RAM uyumluluğu doğrulanmadı ve garanti edilmez.**
Loglar aşama süresi ve PyTorch ayrılmış tepe VRAM'ini sayısal olarak yazar;
`docker stats` ve `nvidia-smi` ile toplam RAM/VRAM tepesini ayrıca kaydedin.

OOM yakalanırsa `BELLEK_YETERSIZ`; modeli bırakma/önbellek temizliği yapılır.
Wan/gorsel-uret işlerini üst üste bindirmeyin, diğer GPU uygulamalarını kapatın, Docker'a
yeterli RAM bırakın. Gerekirse VAE tile boyutunu küçültüp lider tarafında tekrar ölçün.
OS OOM-kill yaparsa uygulama hata yanıtı yazamaz: `docker inspect` içindeki OOMKilled ve
logları inceleyip yeniden başlatın. Çözüm olarak tam float32/CPU decode açmayın.
FastWan başarısızsa ayardan Wan yedeğini seçin; başarısız üretim otomatik tekrarlanmaz.

## Hata kodları

| Kod | Anlam |
|---|---|
| GECERSIZ_ISTEK | HTTP 422, geçersiz JSON/şema/sonlu olmayan sayı; iş açılmaz. |
| IS_BULUNAMADI | HTTP 404, bilinmeyen veya yeniden başlatmadan önceki kimlik. |
| KUYRUK_DOLU | HTTP 503; 128 bekleyen iş sınırı. |
| AYARLAR_GECERSIZ | Ayarlar okunamadı/şemaya uymuyor; sağlıkta HTTP 503. |
| GECERSIZ_YOL | Yol kaçışı, symlink, uygunsuz dosya veya çıktı uzantısı. |
| DOSYA_YAZILAMADI | İzin/disk/güvenli atomik yazma hatası. |
| GORSEL_BULUNAMADI | Başlangıç görseli mevcut değil; sahte modda da geçerli. |
| GORSEL_GECERSIZ | Gerçek üretimde görsel çözülemedi/boyut sınırı aşıldı. |
| ORNEK_BULUNAMADI | Resmî sahte MP4 bulunamadı. |
| MEDYA_HATASI | ffprobe/ffmpeg başarısız veya metaveri geçersiz. |
| MEDYA_ZAMAN_ASIMI | Medya alt süreci süre sınırını aştı. |
| UZAK_SURE_DESTEKLENMIYOR | Uzak sağlayıcıya 2 saniyeden kısa istek. |
| VIDEO_COK_KISA | Uzak sağlayıcıdan 2 saniyeden kısa video. |
| VIDEO_SOZLESME_HATASI | Son gerçek video codec/oran/süre koşulunu sağlamadı. |
| HF_TOKEN_YOK | HF_TOKEN eksik; dış çağrı yapılmaz. |
| HF_SPACE_GECERSIZ | Space adı owner/space biçiminde değil. |
| HF_API_UYUMSUZ | Canlı API doğrulanmış profillerden farklı. |
| HF_I2V_DESTEKLENMIYOR | Görsel verilmiş, Space imzasında görsel girdisi yok. |
| HF_BASLANGIC_GORSELI_GEREKLI | I2V-only Space'e görselsiz istek. |
| HF_GPU_MESGUL | ZeroGPU ücretsiz GPU tahsis edemedi; kota hatasından ayrıdır, otomatik retry yok. |
| HF_KOTA | Kota/hız sınırı; otomatik tekrar/ödeme yok. |
| HF_YETKI | HF token/Space erişimi reddedildi. |
| HF_SPACE_KAPALI | Space yok/uyuyor/kullanılamıyor. |
| HF_ZAMAN_ASIMI | SDK/iş/istemci süreç zaman sınırı. |
| HF_URETIM_HATASI | Diğer Space/model hatası; ham hata dışarı verilmez. |
| HF_YANIT_GECERSIZ | Video/alt süreç yanıtı/köken/boyut geçersiz. |
| HF_DNS | DNS çözümlemesi başarısız. |
| HF_BAGLANTI_REDDEDILDI | Uzak uç bağlantıyı reddetti. |
| HF_BAGLANTI_KESILDI | Okuma/yazma/protokol sırasında bağlantı kesildi. |
| HF_TLS | TLS kurulumu veya sertifika doğrulaması başarısız. |
| HF_BAGLANTI | Diğer taşıma/bağlantı hatası; kota sayılmaz. |
| HIGGSFIELD_… | İşi durdurmaz, yerel modele dönülür (`yedek.kod`) ve bağlantı testinde görünür: ANAHTAR_YOK, ANAHTAR_GECERSIZ, BAKIYE_YETERSIZ, MODEL_KAPALI, ISTEK_GECERSIZ, SINIR, SERVIS_HATASI, BAGLANTI, ZAMAN_ASIMI, YANIT_GECERSIZ, YUKLEME_HATASI, INDIRME_HATASI, ICERIK_REDDI, URETIM_HATASI, HATASI. |
| YEREL_BAGIMLILIK_YOK | Hafif imajda yerel mod istenmiş. |
| GPU_YOK | CUDA GPU bulunamadı. |
| YEREL_MODEL_YOK | Model cache'te hazır değil; indirme yapılmadı. |
| BELLEK_YETERSIZ | Yakalanan GPU/RAM OOM. |
| YEREL_URETIM_HATASI | Yerel yükleme/kernel/üretim hatası. |
| BEKLENMEYEN_HATA | Ayrıntıları sır sızdırmamak için dışarı verilmeyen hata. |

Üretim hataları HTTP 202'den sonra sorgulanan işin `hata.kod/mesaj` alanında döner.

## Testler ve lisans

```bash
docker build --target test -t b1-wan-test araclar/wan-uret
docker run --rm --network none --user 1000:1000 -v "$PWD/sozlesme:/app/sozlesme:ro" b1-wan-test
docker run --rm --network none --user 1000:1000 -v "$PWD/sozlesme:/app/sozlesme:ro" b1-wan-test python sozlesme/dogrula.py
docker compose -f docker-compose.yml exec -T wan-uret python - --missing-token < araclar/wan-uret/tests/smoke.py
docker compose -f docker-compose.yml exec -T wan-uret python - --missing-image < araclar/wan-uret/tests/smoke.py
docker compose -f docker-compose.yml down
```

Pytest ağsızdır. Yerel SDK taklitleri gerçek model/8 GB kabul testi sayılmaz.
Uzak normalizasyon testinde FFmpeg'in ürettiği sentetik test deseni kullanılır; gerçek yapay zekâ
videosu diye sunulmaz. Gerçek uzak ve yerel testler ayrıca açık bayrak ister.
[Gerçek sonuçlar/kabul matrisi](TEST-SONUCLARI.md), [araştırma ve resmî kaynaklar](../../docs/arastirma/wan-uret.md).

Wan/FastWan Apache-2.0; Gradio istemcisi Apache-2.0. FFmpeg/libx264 yapılandırmasının
GPL ve bağlı kütüphane koşulları korunur; son CPU imajında copyright metinleri
`/usr/share/licenses/wan-media/` altındadır. Modellerin ve Space LoRA'larının ayrı koşulları
araştırma raporundadır. Tek ücretli entegrasyon, kullanıcının kendi hesabıyla çalışan isteğe bağlı Higgsfield'dır.

## 2 Aralık 2026: gerçek ZeroGPU teşhisi

İlk 360 saniyelik hatanın nedeni Gradio Client 1.14.0 için `max_workers=1`
kullanılmasıydı. Dış tahmin, SSE bağlantısı, iptal izleyicisi ve olay ayrıştırıcısı
aynı executor üzerinde çalışır. Adaptör dört SDK thread'i kullanır; servis hâlâ
aynı anda **tek FIFO üretim işi** çalıştırır. İki thread de tam zincire yetmez.
300/360 saniye sınırları artırılmadı. Kurulu SDK'nin gerçek yardımcı zinciri
ağsız regresyonda 1/2/3 thread için tıkanır, 4 thread için tamamlanır.

Onarım sonrasında kimlik/API/submit/SSE çalıştı; Space
`No GPU was available after 60s` döndürdü. Bu hata artık `HF_GPU_MESGUL` olur.
Ücretsiz kota bitmemişti: önce/sonra 295,899288/300 saniye.
Gerçek uzak video henüz üretilemedi; kalite, tamamlandi ve gerçek ffprobe kabulü
bekliyor. Ödeme/öncelik satın alma veya otomatik retry yapılmaz.
Dört lider testi ayrıca beklemektedir.

GPU işi göndermeyen ön kontrol:

```bash
docker compose -f docker-compose.yml exec -T wan-uret python - < araclar/wan-uret/betikler/uzak_teshis.py
```

Bu betik whoami sonucundan yalnızca geçerlilik/PRO bayrağını, Space metadata,
config/API imzasını, SDK alt aşamalarını ve boş oturum SSE bağlantısını kaydeder.
Kimlik adı, token ve HTTP başlıklarını göstermez; submit/predict çağırmaz.
İstek başlatmadan önce quota, resmî HF
[ZeroGPU kota API'si](https://huggingface.co/docs/huggingface_hub/main/guides/manage-spaces)
ile sorgulanabilir. Mevcut token için endpoint erişimi bu çalışmada 200 idi;
yetki yoksa yeni token/hesap veya ödeme otomatik oluşturulmaz.

Güncel servis varsayılan `WAN_TANI=0` ile tanı dosyası veya `b1-kanit` oluşturmaz.
`WAN_TANI=1` yalnızca işin özel geçici dizinindeki `hf-tani.jsonl` dosyasına yazar;
başarı/hata sonrasında bu dizin silinir. İş başına en fazla 64 KiB, thread kilidi,
0600 dosya izni ve symlink reddi uygulanır. İzinli sayısal alanlar ve sınırlı durum,
sürüm, sınıf, hata kodları kaydedilir; ham hata, istem, HTTP başlığı ve kimlik yoktur.
Tanı yazma hatası üretim sonucunu değiştirmez. Kalıcı test kanıtını yalnızca açıkça
çalıştırılan `tests/smoke.py` ve teşhis betikleri oluşturur. Yeni kanıt dizini seçmek
için smoke'a `--kanit-klasoru /app/veri/b1-kanit/yeni` verilebilir; teşhis betiği
`WAN_KANIT_KLASORU` ortamını kabul eder ve kota/ücretsiz hesap/API uygunluğu arar.

GPU override yalnızca **kök Compose üzerine** uygulanır; `-f` yolları ilk dosyaya
görelidir. Aynı proje adını (`-p` kullanılıyorsa), `.env`, model birimi ve cache yolunu
hazırlama/üretim/orkestratör için koruyun. Araç Compose'u ile GPU override'ı tek başına
birleştirmeyin. PowerShell doğrulaması: `./araclar/wan-uret/betikler/compose_dogrula.ps1`.
Bu betik tam normalize modelde servis/ağ/build/UID/GID/volume assertionları yapar;
env_file sırlarını yazdırmaz. Docker Compose v5.8.1 ile doğrulanmıştır.

İlk teslim `2352465` commit'iyle push edildi. Bu denetim düzeltmeleri bağımsız inceleme
için çalışma ağacındadır; güncel sonuçlar [lider denetimi raporunda](LIDER-DENETIMI.md).

`calisiyor` veya SDK `LOG` durumu modelin çıkarıma başladığını kanıtlamaz.
GPU tahsisi yokken ilerleme yüzdesi model adımı olarak yorumlanmaz. Space'in
RUNNING olması da kapasite garantisi değildir. Dış kapasite hatasında yeni işi
ancak kapasite ve kota tekrar değerlendirildikten sonra elle başlatın.
[Deneme kimlikleri, gerçek çıktılar ve kabul matrisi](TEST-SONUCLARI.md).
