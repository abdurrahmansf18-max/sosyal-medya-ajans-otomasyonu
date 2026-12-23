# B4 görsel üretimi araştırması

Doğrulama tarihi: 3 Aralık 2026 (Cloudflare model kartı, fiyat, BFL şartları ve model lisansları). Bu rapor API seçimini ve liderin ölçmesi gereken bellek
riskini açıklar. Ücretli hesap/servis kullanılmadı; ağır model indirilmedi veya çalıştırılmadı.

## Cloudflare Workers AI — uygulanan uzak yol

Seçilen model `@cf/black-forest-labs/flux-1-schnell`. Resmî model belgesi base64 görsel
yanıtı, en çok 2048 karakter istem ve varsayılan dört/en çok sekiz adım tanımlar.
Genişlik/yükseklik parametreleri belgelenmiyor; doğal 9:16 üretim desteği doğrulanmış sayılmaz.
Servis merkez kırpması ve oranı koruyan ölçeklemeyle tam 1080×1920 PNG üretir.
Kenar içeriği kaybolabilir. Bu bulgu T4'ün çıktı boyutu kısmını çözer; gerçek kadraj/kalite
incelemesi 2 Aralık gerçek üretimiyle tamamlandı: 3,329 sn, 1080×1920 PNG,
1.700.136 bayt; mekanik eklem/dişli görünür, okunabilir yazı yok. 3 Aralıkta aynı dosyanın
SHA-256 ve metadata bütünlüğü yeniden doğrulandı; yeni API çağrısı yapılmadı.
[Resmî model/API sayfası](https://developers.cloudflare.com/workers-ai/models/flux-1-schnell/).

[Ücretsiz plan](https://developers.cloudflare.com/workers-ai/platform/pricing/) günlük
10.000 Neuron içerir; sınırlar 00:00 UTC'de yenilenir. FLUX.1-schnell fiyatlandırması
512×512 karo başına 4,80 ve adım başına 9,60 Neuron olarak listelenir.
1024²/dört adım varsayımıyla yaklaşık 57,6 Neuron, yani yaklaşık 173 görsel/gün hesaplanabilir;
bu ölçülmüş bir kota garantisi değildir, diğer hesap kullanımları da kotayı tüketir.
Servis dört adım kullanır. Workers Free hesabında kalın; ücretli planda kota aşımı ücretlidir.
Türkiye'de yenilenme 03:00'tır. Ücretsiz sınır Free ve Paid için günlük 10.000 Neuron;
Free sınırında sonraki istekler hata alır. Paid aşımı 1.000 Neuron için 0,011 USD.
FLUX fiyatı karo başına 0,0000528 USD + adım başına 0,0001056 USD;
yukarıdaki varsayım için 0,0006336 USD hesaplanır. Bunlar liste fiyatıdır;
eski gerçek isteğin doğal boyutu/Neuron tüketimi ve hesap kotası ölçülmedi.

[REST kimlik doğrulaması](https://developers.cloudflare.com/workers-ai/get-started/rest-api/)
Bearer token ve hesap kimliği kullanır. Hesaba sınırlı Workers AI token şablonu tercih edilir;
elle oluşturulan token için resmî belge Workers AI Read/Edit ister.
[Hata tablosu](https://developers.cloudflare.com/workers-ai/platform/errors/) günlük kotanın
3036/HTTP 429, kapasite sınırının 3040/HTTP 429 olduğunu belirtir. İkisi de araçta
`CLOUDFLARE_KOTA` olur; otomatik tekrar veya plan yükseltme yapılmaz.

SDXL ilk aday olarak incelendi; [resmî sayfasında](https://developers.cloudflare.com/workers-ai/models/stable-diffusion-xl-base-1.0/)
20 Kasım 2026 itibarıyla kullanım dışı olduğu görüldü. Bu nedenle varsayılan yapılmadı.
FLUX.1-schnell'in [resmî model kartı](https://huggingface.co/black-forest-labs/FLUX.1-schnell)
Apache-2.0 lisanslıdır; model kartı kişisel, bilimsel ve ticari kullanıma izin verir.
Modeli dağıtırken lisans/NOTICE yükümlülükleri korunur. Bu lisans, barındırılan hizmetin
koşullarını veya üçüncü kişilerin içerik haklarını ortadan kaldırmaz.

### Hizmet şartları ve BFL — 3 Aralık 2026

[Cloudflare model kartının](https://developers.cloudflare.com/workers-ai/models/flux-1-schnell/)
Terms and License bağlantısı [BFL Website and FLUX Terms of Service](https://bfl.ai/legal/terms-of-service)
sayfasına gider. BFL §1.2 içerik üzerinde mülkiyet iddia etmez, kullanımı şartlara ve
hukuka bağlar; gerekli hak/izinleri ve gerçek kişilerin rızasını kullanıcı sağlamalıdır.
§1.3(e) izin verilen Output kullanımını ticari istisna kapsamında tutar; bu, hizmeti sınırsız
yeniden satma izni değildir. §1.3(n) çıktıyla başka AI modellerini eğitme/distill/fine-tune
etmeyi, §1.3(p) korunan köken/işaret bilgisini izinsiz kaldırmayı yasaklar.

[BFL Usage Policy](https://bfl.ai/legal/usage-policy) (4 Ağustos 2026 revizyonu)
izinsiz mahrem içerik, çocuk istismarı, aldatıcı/dezenformasyon içeriği, siyasi kampanya,
taciz, hak ihlali, askerî/gözetim/kolluk kullanımı ve olumsuz hukuki sonuç doğuran tam
otomatik kararlar için kısıtlamalar getirir; C2PA/filigran/köken sinyallerine müdahaleyi de yasaklar.
Ticari kullanım, bu içerik ve hizmet kısıtlamalarına uymalıdır.

Eski Application Services bağlantısı yerine ilgili
[Cloudflare Developer Platform — Workers AI/AI Gateway şartları](https://www.cloudflare.com/service-specific-terms-developer-platform/#developer-platform-terms)
kontrol edildi (§1–3): girdi/çıktı Customer Content'tir, kullanıcı mevcut haklarını korur;
aksi kararlaştırılmadıkça generative AI eğitimi için kullanılmaz. Üçüncü taraf modelin
standart şartları ve kabul edilebilir kullanım politikaları ayrıca uygulanabilir;
ihlal hizmetin askıya alınmasına yol açabilir. BFL'nin kendi hizmetindeki veri işleme
hükümlerinden Cloudflare akışının aynı şekilde işlediği sonucu çıkarılmadı.
Model lisansı, barındırma sözleşmesi ve ücret tarifesi ayrı belgelerdir;
çıktının telif/uygunluk garantisi değildir. Eksik aktarılan lider cümlesine yeni kabul maddesi eklenmedi.

Model kartındaki bazı örneklerde seed bulunsa da girdi Parameters bölümü prompt/steps
tanımlar. Tarihsel gerçek HTTP 400 ve sonrasındaki başarılı düzeltme korunmuştur;
uygulama payload'ı yalnız prompt/steps, tohum yerel moda özgüdür.

## Z-Image-Turbo — uygulanan isteğe bağlı yerel yol

[Üreticinin model kartı](https://huggingface.co/Tongyi-MAI/Z-Image-Turbo) 6B parametre,
sekiz işlev değerlendirmesi ve Apache-2.0 lisans belirtir. Üretici 16 GB sınıfı VRAM'den
bahseder; RTX 4060 Laptop 8 GB için süre/bellek başarısı bu kaynaktan çıkarılamaz.
[Diffusers API](https://huggingface.co/docs/diffusers/api/pipelines/z_image) kullanılır.
Yerel kurulum checkpoint revizyonunu `8baca7f` ile sabitler; aynı model/paket/GPU ortamında
tekrarlanabilir tohum amaçlanır. Gerçek hash eşitliği lider tarafından doğrulanmalıdır.

2 Aralık dosya listesi kaydında [transformer](https://huggingface.co/Tongyi-MAI/Z-Image-Turbo/tree/main/transformer)
24,6 GB, [metin kodlayıcı](https://huggingface.co/Tongyi-MAI/Z-Image-Turbo/tree/main/text_encoder)
8,05 GB, [VAE](https://huggingface.co/Tongyi-MAI/Z-Image-Turbo/tree/main/vae) 168 MB'dir.
Bunlar indirme/depolama boyutlarıdır, doğrudan VRAM gereksinimi değildir.
Konfigürasyon ve tokenizer dosyalarıyla yaklaşık 32,8 GB model diski gerekir.

Bellek yaklaşımı BF16 + `low_cpu_mem_usage`, alt modül düzeyinde CPU offload,
VAE tiling/slicing, doğal çözünürlükte 576×1024 ve tek işçidir.
[Diffusers bellek rehberi](https://huggingface.co/docs/diffusers/optimization/memory)
alt modül offload'un bellek tasarrufu karşılığında yavaşladığını açıklar.
Mühendislik hedefi 8 GB VRAM/30 GB RAM sınırıdır; ölçülmüş kabul sonucu değildir.
İş bitince model bırakılır, önbellek temizlenir. Her iş yeniden yükler, süre artar.
Wan işlerinin aynı anda başlatılmaması orkestratör sorumluluğudur.

T10 açık kalır: lider modelin açılmasını, tepe VRAM/RAM'i, süreyi ve aynı tohumla iki
üretimin hash eşitliğini ölçmelidir. Kurulum, hata belirtileri ve komutlar
[servis README'sinde](../../araclar/gorsel-uret/README.md#liderin-bilgisayarında-yerel-çalıştırma).
İşletim sistemi süreci öldürürse uygulama OOM hatası kaydedemez; konteyner durumu incelenir.

### Olumsuz ifadeler ve beyaz şeritler — 23 Aralık 2026

Model `guidance_scale=0` ile çalışır; olumsuz istem yoktur. İstemdeki "no white background, no text"
ters etki yapıp kenarlara beyaz şerit koydurabiliyor. Şerit çıkmış altı görsel aynı istek ve tohumla,
olumsuz ifadeler çıkarılarak yeniden üretildi (RTX 4060 Laptop, görsel başına yaklaşık 85 sn):
altısında da şerit kalmadı. Bu yüzden `yerel.py` "no ..." parçalarını istemden çıkarır ve kadrajı
dolduran olumlu bir ifade ekler. Bilinen yan etki: takvim gibi yazılı nesnelerde anlamsız harf
çıkabilir; senaryo ajanı böyle nesneleri seçmez. Cloudflare yolu değiştirilmedi, bu etki orada ölçülmedi.

## Sahte yol

Resmî `sahne-3.png` yer tutucusu aynen kopyalanır; boyutları dosyadan okunur.
API/kuyruk/şema/dosya bütünlüğü bu yolla ağsız doğrulanır. Yapay zekâ kalite testi sayılmaz.
Çıktı SHA-256 değerinin resmî örnekle eşitliği Docker içinde ölçülür.

## Ücretli seçenekler — yalnızca bilgi

[Higgsfield'in güncel resmî fiyat listesi](https://higgsfield.ai/pricing.md)
2 Aralık 2026 tarihinde ABD aylık Starter planını 19 USD/270 kredi,
Plus planını 59 USD/1.200 kredi olarak listeler; Plus yıllık ödemede aylık 45 USD'dir.
Bölgesel fiyat/vergi ve kampanyalar değişebilir. Web planındaki ücretsiz/sınırsız üretimler
API/MCP/CLI için geçerli değildir. Web aboneliği API bütçesi olarak yorumlanmamalıdır.
Issue'daki API için en az 5 USD yükleme iddiası bu fiyat sayfasından bağımsız olarak doğrulanamadı;
güncel geliştirici fiyatı doğrulanmadan bir API maliyeti taahhüt edilmez.
Bu görevde Higgsfield entegrasyonu veya ücretli çağrı kodu yazılmadı.

İleride yeni sağlayıcı, `uret(istek, ilerle) -> (baytlar, uretici)` arayüzünü uygulayan tek
modülle eklenebilir; `UZAK_SAGLAYICI` Compose ortam değişkeniyle seçilir. Ortak şema değişmez.
Yeni ticari servis kullanımına geçilirse kullanıcının kararı, bütçe ve koşullar ayrıca değerlendirilir.
