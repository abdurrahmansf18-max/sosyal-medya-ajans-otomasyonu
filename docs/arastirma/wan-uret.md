# B1 Wan video üretimi araştırması

## 3 Aralık 2026: resmî sağlayıcı karşılaştırması

Kontrol tarihi bütün satırlar için **2026-12-03**. T2V: metinden video;
I2V: başlangıç görselinden video. USD fiyatları aşağıdaki belirli model/çözünürlük
içindir; vergi, tekrar deneme ve ek özellik maliyetleri hesaplara dahil değildir.
Ücretli sağlayıcı hesabı açılmadı, API çağrısı yapılmadı ve çalışma koduna eklenmedi.

| Sağlayıcı / kullanılabilen Wan | T2V / I2V | Fiyat ve birim | Örnek 5 sn | Ücretsiz kota ve koşul | Hesap/API gerekliliği ve resmî kaynak |
|---|---|---|---|---|---|
| WaveSpeed — Wan 2.2 T2V 480p ve I2V 480p A14B | Ayrı endpointlerle ikisi de var | 480p için 5 saniyelik birim 0,15 USD; süreyle orantılı | T2V ve I2V: 5/5 × 0,15 = **0,15 USD** | İncelenen güncel resmî belgelerde herkese garanti edilmiş ücretsiz Wan/API kotası doğrulanamadı; sıfır maliyet varsayılmaz | Hesap/organizasyon, çalıştırma yetkili API anahtarı ve yeterli kredi gerekir. Anahtarın etkinleşmesi için yükleme şart değil; faturalandırılan çağrı için bakiye gerekir. [T2V fiyat/parametreler](https://wavespeed.ai/docs/docs-api/wavespeed-ai/wan-2.2/t2v-480p), [I2V fiyat](https://wavespeed.ai/docs/docs-api/wavespeed-ai/wan-2.2/i2v-480p), [API başlangıç/koşullar](https://wavespeed.ai/docs/get-started-api). |
| SiliconFlow — Wan2.2-T2V-A14B / Wan2.2-I2V-A14B | İkisi de var; 480p/720p | Resmî model duyurusunda **0,29 USD/video**. Güncel fiyat sayfasının bu okumada Wan satırı görünmediğinden bu tutar yayımlanmış model fiyatıdır; anlık konsol fiyatı doğrulanmış sayılmaz | Duyuruda T2V klibi 5 sn: **0,29 USD**. I2V süresi aynı kaynakta belirtilmediği için I2V 5 sn hesabı yapılmadı | Güncel genel fiyat sayfası başlangıç için **1 USD kredi** bildiriyor; yenilenen günlük ücretsiz Wan kotası veya kart/kimlik koşulu doğrulanmadı | Hesap ve Bearer API anahtarı; `Wan-AI/Wan2.2-T2V-A14B` / I2V model seçimi. [Model, fiyat ve 5 sn desteği](https://www.siliconflow.com/blog/wan-2-2-series-now-available-on-siliconflow-generate-stable-realistic-and-cinematic-videos), [güncel genel fiyat ve başlangıç kredisi](https://www.siliconflow.com/pricing). |
| Alibaba Model Studio — wan2.2-t2v-plus / wan2.2-i2v-plus; ayrıca i2v-flash | Ayrı modellerle ikisi de var | Singapur / International: T2V-plus ve I2V-plus 480p **0,02 USD/sn**, 1080p **0,10 USD/sn**; I2V-flash 480p **0,015 USD/sn**, 720p **0,036 USD/sn** | Plus 480p: 5 × 0,02 = **0,10 USD**; plus 1080p **0,50 USD**; flash 480p **0,075 USD** | Güncel tabloda seçilen Wan2.2 satırları **None**; eski 50 sn promosyonu bu modellere uygulanmış gibi sunulmaz. Model/bölgeye göre başka satırların ücretsiz hakları farklıdır | Alibaba Cloud hesabı, Model Studio etkinleştirme, bölgeyle eşleşen API anahtarı/endpoint ve faturalama gerekir. [Güncel bölgesel fiyat/kota](https://www.alibabacloud.com/help/en/model-studio/model-pricing), [T2V model desteği](https://help.aliyun.com/en/model-studio/text-to-video-guide). |
| fal — Wan 2.2 A14B T2V / I2V | Ayrı endpointlerle ikisi de var | T2V: 480p **0,04 USD/video-sn**, 580p **0,06 USD/video-sn**, 720p **0,08 USD/video-sn**; faturalama saniyesi 16 kare üzerinden. Bu satırdaki fiyat I2V'ye genellenmez | T2V 480p **0,20 USD**; 580p **0,30 USD**; 720p **0,40 USD**. I2V için bu incelemede ayrıca kesin fiyat hesabı yapılmadı | Her kullanıcı için sabit ücretsiz Wan kotası doğrulanamadı. Ücretsiz kredi/kupon süresi tahsise göre 1 hafta–1 yıl; dashboard koşulu geçerli | fal hesabı, API anahtarı ve kullanılabilir kredi gerekir. [T2V fiyatı](https://fal.ai/models/fal-ai/wan/v2.2-a14b/text-to-video), [I2V desteği](https://fal.ai/models/fal-ai/wan/v2.2-a14b/image-to-video), [kredi koşulları](https://fal.ai/docs/documentation/model-apis/faq). Her iki model sayfası **4 Ocak 2027 kaldırma** bildiriyor; kalıcı entegrasyon adayı sayılmaz. |

Bu bilgiler satın alma teklifi değildir. Resmî kaynakta doğrulanamayan ücretsiz hak,
anlık konsol fiyatı, kart/kimlik koşulu ve I2V süreleri tahmin edilmedi.

## 3 Aralık güncel gerçek uzak durum

Yeni tek kontrollü iş `is-99b217f60378413093ac8456d2dfed0c`,
14:12:04–14:12:15 Türkiye saati, **HF_URETIM_HATASI** ile bitti; MP4 yok.
Tanı kapalıydı; alttaki istisna/sağlayıcı mesajı kaydedilmediğinden bu sonucun
GPU kapasite veya kota aşımı olduğu iddia edilmez. Ön kontrol token/API/SSE 200,
ücretsiz hesap, RUNNING ZeroGPU gösterdi. Ölçülen kalan kota
295,899288 → 290,946728 sn; fark **4,952560 GPU-sn**. Sıfır tüketim denmez;
bu fark tek başına başarılı model çıkarımı kanıtı değildir. Ücretli tüketim/otomatik
retry yoktur. U1/U2 açık, önceki `calisiyor` ve kapasite hata kayıtları korunur.
Kanıt: `veri/b1-kanit/lider-denetimi/`; ayrıntılar
[lider denetimi raporunda](../../araclar/wan-uret/LIDER-DENETIMI.md).

Servis artık `b1-kanit` oluşturmaz. Bu klasör yalnızca açık test/teşhis betiklerinin
kanıt hedefidir. Varsayılan kapalı `WAN_TANI`, açılırsa işin geçici dizininde sınırlı
kayıt tutar ve iş sonunda silinir. Aşağıdaki eski tanı kayıt yolları geçmişe aittir.

Güncel denetim: 3 Aralık 2026. Aşağıdaki 2 Aralık Space gözlemleri tarihsel kayıttır.
İlk uygulama `2352465` ile commit/push edildi; denetim düzeltmeleri henüz commit edilmedi.
Ağır modeller/GPU imajları indirilmedi veya çalıştırılmadı;
ücretli servis çağrısı yapılmadı. Kodun test sonuçları
[servis raporunda](../../araclar/wan-uret/TEST-SONUCLARI.md).

## Ücretsiz uzak yol ve gerçek Space incelemesi

[ZeroGPU resmî belgesi](https://huggingface.co/docs/hub/spaces-zerogpu) ücretsiz hesaba
günde 5 GPU-dakikası, kimliksiz kullanıma 2 dakika bildirir. Kota ilk GPU kullanımından
tam 24 saat sonra yenilenir. Donanım boyutu kota tüketimini etkileyebilir.
PRO/kurum hesaplarında ek kredili kullanım bulunur; bu görevde ücretsiz hesap ve
HF_TOKEN kullanılır, kredi/donanım satın alma veya Space çoğaltma çağrısı yoktur.

İki aday için Docker içinde yalnızca HF metadata ve canlı Gradio API şeması GET ile
okundu. İlk incelemede GPU çağrısı yapılmadı; sonraki kimlikli denemeler ve kota ölçümleri aşağıdaki teşhis bölümündedir.
Ham yanıtlar dışlanan `veri/b1-kanit/*-metadata.json`, `*-info.json` ve `*-ozet.json`
dosyalarındadır. RUNNING bilgisi tek başına gerçek üretim başarısı sayılmaz.

| Space | Sorguda durum / kod revizyonu | Doğrulanan yetenek |
|---|---|---|
| [KingNish/wan2-2-fast](https://huggingface.co/spaces/KingNish/wan2-2-fast) | RUNNING, `f70992d594d5db9f9e77930048f560d90b53283c` | T2V ve I2V; FastWan 5B, 24 fps; yükseklik/genişlik 256–1024, 32'nin katları. Varsayılan. |
| [zerogpu-aoti/wan2-2-fp8da-aoti-faster](https://huggingface.co/spaces/zerogpu-aoti/wan2-2-fp8da-aoti-faster) | RUNNING, `1ff7432a88d7827eb787ef10c15cbc5c85c841a2` | I2V-only; A14B + LoRA/FP8/AOTI; zorunlu başlangıç görseli, 16 fps. |

Canlı endpoint her ikisinde `/generate_video`:

```text
KingNish:
input_image, prompt, height, width, negative_prompt, duration_seconds,
guidance_scale, steps, seed, randomize_seed

zerogpu-aoti:
input_image, prompt, steps, negative_prompt, duration_seconds,
guidance_scale, guidance_scale_2, seed, randomize_seed
```

KingNish için kaynak: [Space sahibi app.py](https://huggingface.co/spaces/KingNish/wan2-2-fast/blob/f70992d594d5db9f9e77930048f560d90b53283c/app.py);
canlı [API şeması](https://kingnish-wan2-2-fast.hf.space/gradio_api/info).
Bu sürümde boş görsel T2V'yi seçer. Adaptör dört adım, CFG 0, randomize_seed=False,
576×1024 gönderir. Space'in üst boyut sınırı nedeniyle 704×1280 doğrudan gönderilmez.
Space'in görseli doğrudan resize etmesi öncesinde istemci görseli oranı koruyarak kırpar.

AOTI için kaynak: [Space sahibi app.py](https://huggingface.co/spaces/zerogpu-aoti/wan2-2-fp8da-aoti-faster/blob/1ff7432a88d7827eb787ef10c15cbc5c85c841a2/app.py);
canlı [API şeması](https://zerogpu-aoti-wan2-2-fp8da-aoti-faster.hf.space/gradio_api/info).
Adaptör dört adım, iki guidance alanına 1, sabit tohum ve istenen süreyi gönderir.
Yükseklik/genişlik alanı uydurulmaz. Görselsiz istek GPU submit öncesi açık hata alır.

Gradio istemcisinin kurulu 1.14.0 sürümünün gerçek constructor/view_api/submit imzaları
Docker içinde incelendi. [Resmî paket belgesi](https://pypi.org/project/gradio-client/1.14.0/)
HF token ile istemci kullanımını açıklar.
Çağrıdan önce canlı isim/sıra eşleşmesi aranır; başka imzalar adaptör güncellemesi gerektirir.
Space adı `HF_SPACE` ile kod değişmeden seçilir. İki profil için çağrı/hata testleri taklitle
yapılmıştır; HF_TOKEN daha sonra tanımlandı ve gerçek denemeler ZeroGPU GPU tahsis engeliyle bitti (aşağıda).

Uzak çıktı kalitesi/robot kol hareketi gözlemlenmedi; gerçek çözünürlük ve üretim süresi
ölçülmedi. Bunlara başarılı sonucu yazmak doğru olmaz.
Sentetik bir yatay test videosu üzerinde gerçek FFmpeg normalizasyonu sınandı:
H.264/yuv420p MP4, 704×1280 (oran 0,55), 24 fps, 2 saniyelik istek sınırı.
Gerçek Space çıktısı gelince aynı ölçümler yapılır; en az 2 sn ve istenen süre +0,2 sn
üst sınırı kodla kontrol edilir. Oran korunur, merkez kırpılır; uzak içerik uzatılmaz.

## Yerel modeller ve liderin ölçümleri

[Wan2.2-TI2V-5B-Diffusers](https://huggingface.co/Wan-AI/Wan2.2-TI2V-5B-Diffusers)
ve [FastWan2.2 FullAttn](https://huggingface.co/FastVideo/FastWan2.2-TI2V-5B-FullAttn-Diffusers)
Apache-2.0 lisanslıdır. Model/lisans/NOTICE dosyaları korunur.
FastVideo kartı üç adımlı özel DMD çıkarımını tarif eder; servis bunun birebir kopyası
olduğunu iddia etmez. Standart Diffusers sınıflarıyla KingNish'in doğrulanmış dört adım/UniPC
ayarını uygular; özel uzak Python model kodunu yüklemez. T9 kalite/bellek doğrulaması açıktır.

Depodaki lider betikleri ve `olcumler_5b.json` esas alınmıştır:
704×1280, 121 kare, 24 fps, Wan 30 adım üretimi **1334 sn**,
BF16 çözme **176,8 sn**, yalnızca **çözme tepe VRAM'i 4,18 GiB**.
T5/yükleme süresi ve üretim tepe VRAM'i kaydedilmemiştir.
İlk betikteki float32/CPU fallback başarısız olmuştur; başarılı sonuç ayrı BF16
kod çözme betiğinden gelir. Bu servisin aynı donanımda geçtiği iddia edilmez.
[Deneme girdileri](wan-yerel-deneme/README.md).

Uyarlama: T5'i CPU'da tek başına BF16 kodla ve bırak; transformer'ı BF16/tek blok group offload
ile yürüt; sonra transformer'ı bırakıp VAE'yi ayrı GPU aşamasında BF16 çöz.
Tiling 256/stride 192'dir. Tam videoyu CPU'ya almadan float32 kopyalama yapılmaz.
CPU'ya çözme geri dönüşü yoktur. Stream kapalıdır; ek pinned RAM baskısını azaltır,
liderin stream açık denemesinden daha yavaş olabilir.
[Diffusers group offload kaynağı](https://github.com/huggingface/diffusers/blob/v0.36.0/src/diffusers/hooks/group_offloading.py).

[Wan VAE kaynağında](https://github.com/huggingface/diffusers/blob/v0.36.0/src/diffusers/models/autoencoders/autoencoder_kl_wan.py)
tiling sırasında zaman latentleri causal cache ile parça parça çözülür.
Zamanı dışarıdan bağımsız parçalara kesmek sürekliliği bozabileceğinden uygulanmadı.
[Pipeline kaynağı](https://github.com/huggingface/diffusers/blob/v0.36.0/src/diffusers/pipelines/wan/pipeline_wan.py)
VAE yoksa spatial ölçek 8 kullanır; 5B ölçeği 16 olduğundan T2V denoise aşamasında da
VAE CPU'da tutulur. Bu inceleme yanlış/büyük latent üretimini önler.

Güncel disk dosyaları Wan'da yaklaşık 34,2 GB:
[transformer 20 GB](https://huggingface.co/Wan-AI/Wan2.2-TI2V-5B-Diffusers/tree/main/transformer),
[T5 11,4 GB](https://huggingface.co/Wan-AI/Wan2.2-TI2V-5B-Diffusers/tree/main/text_encoder),
[VAE 2,82 GB](https://huggingface.co/Wan-AI/Wan2.2-TI2V-5B-Diffusers/tree/main/vae).
[FastWan](https://huggingface.co/FastVideo/FastWan2.2-TI2V-5B-FullAttn-Diffusers/tree/main)
yaklaşık 24,2 GB, transformer 10 GB'dir.
Disk boyutu VRAM ihtiyacı olarak yorumlanmaz. BF16, aşamalı yükleme ve offload bellek
baskısını azaltmayı amaçlar; **8 GB VRAM/30 GB RAM uyumluluğu henüz doğrulanmadı**.

Liderin `wan-deneme-cache` Docker birimi aynı makinede yeniden kullanılabilir:
birimin adı ve iç HF hub dizini ortam değişkeniyle seçilir. İç yol betiklerde bulunmadığı için
önce salt okunur aranır. HF snapshot/blobs bağlantıları ve UID/GID izinleri korunmalıdır.
Servis `local_files_only=True` ile çalışır; yeni model indirmesi yalnızca liderin açık
`model_hazirla.py --indir` komutuyla yapılır.
[Tam kurulum ve model değiştirme yönergesi](../../araclar/wan-uret/README.md#liderin-bilgisayarında-yerel-çalıştırma).

## Lisans ve hizmet koşulları

Birincil KingNish Space'in kullandığı FastWan modeli Apache-2.0'dır.
Alternatif AOTI Space'in temel [Wan A14B modeli](https://huggingface.co/Wan-AI/Wan2.2-I2V-A14B-Diffusers)
Apache-2.0 olsa da ek [Kijai/Lightx2v ağırlık deposunda](https://huggingface.co/Kijai/WanVideo_comfy)
bütün ek ağırlıklar için tek açık lisans etiketi görülmedi.
Space metadata'larında da açık kod lisans alanı yoktu. Bu yüzden alternatifin bütün
ek bileşenlerine otomatik Apache-2.0 atfedilmez; yeniden dağıtım öncesi ek koşullar doğrulanmalıdır.
Bu görevde Space kodu/ağırlıkları kopyalanmadı ve alternatifte GPU üretimi yapılmadı.
HF ve Space koşulları, lisans etiketinden ayrı olarak geçerlidir.
Varsayılan eğitim yolu resmî Apache-2.0 modellerdir.

## 2 Aralık tarihsel alternatif incelemesi

| Seçenek | Resmî bulgu | Kullanım |
|---|---|---|
| [Higgsfield fiyat listesi](https://higgsfield.ai/pricing.md) | 2 Aralık 2026 ABD aylık Starter 19 USD/270 kredi; Plus 59 USD/1.200 kredi (yıllık ödemede 45 USD/ay). Web sınırsız/ücretsiz hakları API/MCP/CLI'ye taşınmaz. Bölge/vergi değişebilir. | Hesap açılmadı, çağrı/entegrasyon yazılmadı. Web fiyatı API fiyatı gibi sunulmaz. |
| [fal Wan 2.2 5B](https://fal.ai/models/fal-ai/wan/v2.2-5b/text-to-video) | 2 Aralık okuması: 720p/24fps/en çok 5 sn; 4 Ocak 2027 kaldırma bildirimi. O okumada dolar fiyatı doğrulanamadı. | Tarihsel kayıt; aşağıdaki 3 Aralık karşılaştırması farklı A14B endpointlerini kapsar. |

**22 Aralık 2026:** Higgsfield, sistemi kullanacak kişinin kendi API hesabını bağlayabilmesi için isteğe
bağlı mod olarak eklendi; varsayılan yerel modeldir ve proje ekibi hesap açmadı. Yukarıdaki web
abonelikleri API'yi kapsamaz; API ayrı USD bakiyesi ister. Kod güncel resmî belgelere göre yazıldı ve
taklit yanıtlarla sınandı; **gerçek Higgsfield hesabıyla denenmedi**. Ayrıntılar:
[servis belgesi](../../araclar/wan-uret/README.md). Gelecekte başka bir sağlayıcı eklenirse
ortak istek/sonuç şemaları korunmalı, API imzası resmî kaynaktan doğrulanmalıdır.

## Kimlikli gerçek test ve executor onarımı

2 Aralık 2026 akşamındaki kimlikli kontrollerde whoami HTTP 200 ve ücretsiz hesap,
Space Gradio 5.30.0 / sse_v3, kurulu gradio_client 1.14.0 doğrulandı.
Docker HTTP/DNS/TLS, metadata, API keşfi ve boş oturum SSE bağlantısı çalıştı.
WebSocket bu protokolde kullanılmadı. Token/kimlik yanıtı kaydedilmedi.

İlk 360 sn hatası istemci executor starvation kaynaklıydı: dış çağrı, SSE bağlantısı,
iptal izleyicisi ve parser aynı executor içindedir. Kurulu
[Gradio istemcisi kaynağı](https://github.com/gradio-app/gradio/tree/gradio_client%401.14.0/client/python/gradio_client)
ve gerçek SDK yardımcılarıyla ağsız tekrar, 1/2/3 thread'in yetersizliğini doğruladı.
Dört thread düzeltmesi sonrasında gerçek queue/join yaklaşık 0,61 sn sürdü,
SSE LOG olayı geldi ve sunucu yaklaşık 60 saniye sonra açıkça
`No GPU was available after 60s` bildirdi.
SDK kapanışı yaklaşık 1 sn sürdü. Timeout artırılmadı.

Bu sağlayıcı cevabı GPU kapasitesinin tahsis edilemediğini kanıtlar;
kuyruk/gpu tahsisi sonrası model çıkarımının başladığını kanıtlamaz.
Son canlı test 66,51 sn ve çıkış 1 ile bitti; video indirmeye geçilmedi.
Öncesindeki tam-thread denemesi de yaklaşık 65,90 sn'de AppError döndürdü.
Ayrıntı kaydı bu ilk AppError'da yoktu; ayrıntı yakalayan tek sonraki denemede
kapasite hatası doğrulandı. Kısmi iki-thread denemesi 305,83 sn'de zaman aşımına uğradı.
Her iş yalnızca bir submit yaptı. Kullanıcının ilk denemesi dışında üç submit yapıldı.

Resmî [kota API dokümantasyonu](https://huggingface.co/docs/huggingface_hub/main/guides/manage-spaces)
ve [uygulaması](https://github.com/huggingface/huggingface_hub/blob/main/src/huggingface_hub/hf_api.py)
incelendi. GET /api/spaces/zero-gpu/quota seçilmiş alanları:
base=300, current=295.899288, overquotaUsed=0.
Teşhis başı ve sonu farkı 0 sn; resetsAt son ölçümde 2026-12-03T18:47:05.811Z.
Kota dolu sayılmaz; PRO satın alma önerisi izlenmedi.
[Resmî ücretsiz kota belgesi](https://huggingface.co/docs/hub/spaces-zerogpu)
hesap kotasıyla kuyruk önceliğini ayrı tanımlar.

## İlave ücretsiz adayların salt okunur araştırması

HF katalog/metadata, Space sahibi kaynakları ve ulaşılabilen canlı API'ler okundu;
bu adaylara GPU işi gönderilmedi. Canlı üretim başarısı iddiası yoktur.

| Aday | Gerçek gözlem | Seçim |
|---|---|---|
| KingNish/wan2-2-fast | RUNNING/zero-a10g, T2V+I2V, FastWan Apache-2.0; gerçek submit GPU tahsis edilemedi yanıtı verdi. | Varsayılan korunur, başarılı üretim henüz yok. |
| zerogpu-aoti/wan2-2-fp8da-aoti-faster | Önceki canlı API/kaynak incelemesi I2V-only. | Resmî T2V isteğine alternatif yapılamaz; lisans ek bileşen uyarısı aşağıda. |
| [ysharma/wan2-1-fast](https://huggingface.co/spaces/ysharma/wan2-1-fast) | RUNNING/zero-a10g, /generate-video imzası input_image,prompt,height,width,negative_prompt,duration_seconds,guidance_scale,steps,seed,randomize_seed. [Kaynak](https://huggingface.co/spaces/ysharma/wan2-1-fast/blob/18146426e964a4cd009f596ec17da34793df48c3/app.py) boş görselde hata verir; Wan2.1-I2V-14B-480P. | I2V-only; T2V yerine kullanılmadı. |
| [Heartsync/WAN2-1-fast-T2V-FusioniX](https://huggingface.co/spaces/Heartsync/WAN2-1-fast-T2V-FusioniX) | PAUSED, API 503. | Çalışan alternatif değil. |
| [Heartsync/wan2-1-fast-security](https://huggingface.co/spaces/Heartsync/wan2-1-fast-security) | CONFIG_ERROR, ZeroGPU dışındaki auto replica ayarı. | Çalışan alternatif değil. |
| [Wan-AI/Wan2.1](https://huggingface.co/spaces/Wan-AI/Wan2.1) | RUNTIME_ERROR; kaynak çalışma günlüğünde tomli eksikliği. | Çalışan alternatif değil. |
| [OpenKing/wan2-video-generation](https://huggingface.co/spaces/OpenKing/wan2-video-generation) | RUNNING fakat donanım cpu-basic; API 200, T2V/I2V girdileri. [Kaynak](https://huggingface.co/spaces/OpenKing/wan2-video-generation/blob/e050b884266706022dd7b200d374f15baadc20a5/app.py) GPU dekoratörüne rağmen cihazı yükleme anında cuda/CPU seçer, 180 sn ayırır ve WanPipeline kullanır. API: prompt,image,width,height,num_frames,num_inference_steps,guidance_scale,seed. | Doğrulanmış çalışan ZeroGPU alternatifi değil; yeni adaptör/submit yapılmadı. |

OpenKing temel Wan2.2 modeli Apache-2.0 olsa da çalışan ücretsiz GPU çıktısı
doğrulanmadan desteklendiği iddia edilmez. Yeni adayların bütün ek ağırlık/kod
lisansları doğrulanmadığından yeniden dağıtım/entegrasyon yapılmadı.
Sadece aynı parametre adlarına sahip olmak yetenek eşdeğerliği sayılmaz.
Varsayılan model ailesi veya T2V isteği sessizce değiştirilmedi; HF_SPACE hâlâ
kod değiştirmeden seçilir, tanınmayan imza GPU submit öncesinde reddedilir.

Gerçek çıktı olmadığı için H.264/oran/süre, robot kolun dişli yerleştirmesi ve
görsel kalite ölçülmedi. Ücretsiz kapasite sağlanmadan daha fazla submit yapılmadı.
Ağır model/GPU paketi indirme ve ücretli tüketim sıfır; toplam küçük HTTP/SSE
trafiği bayt sayacıyla ölçülmedi.
