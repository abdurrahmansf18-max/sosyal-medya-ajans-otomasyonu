# seslendir — araç raporu

Issue #10. Türkçe seslendirme ve kelime zamanlamaları. Deneme tarihi: 2026-12-02.

## Kullanılan ücretsiz yol: edge-tts

- **Ne:** [edge-tts](https://github.com/rany2/edge-tts) 7.4.2. Microsoft Edge'in "Sesli oku" özelliğinin kullandığı çevrimiçi sinir ağı seslerini çağıran açık kaynaklı Python kütüphanesi.
- **Maliyet ve hesap:** Ücretsiz; hesap ve anahtar gerekmez. Yalnızca internet gerekir.
- **Sesler:** `en-US-EmmaMultilingualNeural` (kadın, `emma`), `en-US-AvaMultilingualNeural` (kadın, `ava`), `tr-TR-EmelNeural` (kadın, `emel`) ve `tr-TR-AhmetNeural` (erkek, `ahmet`). Hız `rate` parametresiyle (ör. `+20%`).
- **Risk:** Resmî bir Microsoft API'si değildir; servis haber vermeden değişebilir veya kapanabilir. Bu yüzden araçta sağlayıcı `ayarlar.json` → `seslendir.saglayici` ile değiştirilebilir ve `sahte` modu internetsiz çalışır.

## T5 — Türkçe ses kalitesi

Örnek metin (`sozlesme/ornekler/metin.txt`, 35 kelime) iki sesle ve iki hızla seslendirildi:

| Ses | Hız | Süre (sn) | Dosya boyutu |
|---|---|---|---|
| Emel | +0% | 16,32 | 97 920 bayt |
| Ahmet | +0% | 17,136 | 102 816 bayt |
| Emel | +20% | 13,608 | 81 648 bayt |

- Çıktı 24 kHz, 48 kbit/s, mono MP3'tür; Instagram Reels için yeterlidir (kurgu aracı sesi videoya ekler).
- Türkçe harfler ve teknik kelimeler (`dişliyi`, `hassaslıkla`, `milimetrenin onda biri`) metindeki gibi okunur. Senaryo kuralı gereği sayılar ve birimler metinde kelimeyle yazıldığı için rakam okuma sorunu yaşanmaz.
- **Dinleme sonucu (Asif, 2026-12-02):** Emel ve Ahmet sesleriyle üretilen örnek metin ve ek bir deneme metni dinlendi; ses **açık**, Türkçe telaffuz **doğru**. Ek deneme metni `ç ğ ı ş ö ü`, `I`/`İ` ayrımı (`Işık`, `İstanbul`), birden ona sayılar ve kesme işareti (`Türkiye'nin`) içeriyordu:
  > Merhaba, bugün hava çok güzel. Bir, iki, üç, dört, beş, altı, yedi, sekiz, dokuz, on. Çiçekler bahçede açıyor, kuşlar ağaçta şarkı söylüyor. Öğretmenimiz bize matematik ve robotik anlatıyor. Işık, saniyede yaklaşık üç yüz bin kilometre yol alır. İstanbul, Türkiye'nin en kalabalık şehridir.

  Bu metinde de kelime zamanlaması eksiksizdi (42/42 kelime; Emel 24,384 sn, Ahmet 26,088 sn).

## Kadın sesi seçimi (22 Aralık 2026; 23 Aralık'ta değişti, aşağıya bakın)

Kullanıcı Emel sesini beğenmediği için ücretsiz kadın sesleri aynı altı Türkçe metinle, videolarda kullanılan `+8%` hızda üretilip ölçüldü. Betik: `araclar/seslendir/betikler/ses_karsilastir.py`. Değerler altı metnin ortalamasıdır; hatalarda düşük, doğallık ve canlılıkta yüksek değer iyidir.

| Ses | Anlaşılma hatası | Telaffuz hatası | Doğallık (1–5) | Canlılık | Süre (sn) | Kelime zamanı |
|---|---|---|---|---|---|---|
| **Emma** (çok dilli) | **0,033** | **0,012** | 4,064 | **4,319** | 11,59 | tam |
| Ava (çok dilli) | 0,041 | 0,021 | 3,733 | 3,632 | 10,10 | tam |
| Emel (önceki varsayılan) | 0,082 | 0,028 | 3,705 | 4,121 | 12,24 | tam |
| Supertonic F1 | 0,042 | 0,015 | 4,131 | 3,174 | — | yok |
| Supertonic F2 | 0,075 | 0,023 | 4,105 | 4,312 | — | yok |
| Supertonic F3 | 0,037 | 0,022 | 4,160 | 3,676 | — | yok |
| Supertonic F4 | 0,085 | 0,028 | 3,937 | 2,277 | — | yok |
| Supertonic F5 | 0,037 | 0,019 | 4,034 | 2,664 | — | yok |

**Seçilen: Emma.** Seçim kuralı sonuçlardan önce yazıldı: kelime zamanı tam olmalı (altyazı buna bağlı), hatalar Emel'i en çok 0,03 aşabilir, kalanlarda doğallığı en yüksek olan seçilir. Supertonic sesleri kelime zamanı vermediği için elendi. Microsoft'un listesindeki çok dilli kadın sesleri bu tarihte yalnızca Emma ve Ava'dır.

Ölçünün sınırları:

- **Sesler bu ölçümde dinlenmedi**; sayılar yalnızca karşılaştırmadır, kulakla değerlendirmenin yerini tutmaz.
- Anlaşılma hatası Whisper'ın yazdığı metinle hesaplanır. "Yüzde iki" yerine "%2" yazması da hata sayılır; bu yüzden fark olduğundan büyük görünür. Telaffuz hatası bundan etkilenmez ve o da Emma'yı öne koyar.
- Doğallık (UTMOS22) Türkçe ile eğitilmemiş bir modelin tahminidir; yalnızca sıralama için kullanıldı.

## Aksan şikâyeti ve yerel ses (23 Aralık 2026)

İlk deneme videosunu (kâğıt katlama) izleyen kullanıcı, Emma'nın yer yer İngilizceye kaydığını söyledi. Videonun metninde rakam yoktu (ses `emma`, hız `+8%`); yani kayma rakam okumasından gelmiyor. Emma ve Ava İngilizce kökenli çok dilli seslerdir: dili metinden kendileri tahmin eder ve Türkçeyi İngilizce ses alışkanlıklarıyla okuyabilir.

**Emma'yı Türkçeye sabitleme denendi, olmadı.** edge-tts'in gönderdiği SSML dili hep `en-US` yazar. İki düzeltme denendi:

- `<speak xml:lang="tr-TR">`: Servis kabul etti, ama ölçülerin hiçbiri değişmedi (aşağıdaki `Emma+speak`).
- `<lang xml:lang="tr-TR">` (Microsoft'un çok dilli seslerde dil sabitlemek için önerdiği öğe): Edge'in ücretsiz servisi bağlantıyı kesiyor (`close code 1007`). Bu öğe yalnızca ücretli Azure Speech'te çalışıyor.

**Ölçüm.** Betiğe aksan için ayrı ölçüler eklendi ve aynı ölçüler 10 gerçek Türk okuyucunun kaydıyla (FLEURS, CC BY 4.0) karşılaştırıldı. Yedinci metin videonun metnidir. Değerler yedi metnin ortalamasıdır; bütün yapay sesler `+8%` değil kendi hızlarıyla ölçüldü (yalnızca Edge seslerine `+8%` uygulandı).

| Ses | Anlaşılma hatası | Telaffuz hatası | Zayıf kelime | Yabancı ses | Doğallık | Canlılık | Kelime zamanı |
|---|---|---|---|---|---|---|---|
| Emel | 0,075 | 0,031 | 0,020 | 0,000 | 3,674 | 4,511 | var |
| Emma | 0,061 | 0,018 | 0,016 | 0,003 | 4,068 | 4,240 | var |
| Emma+speak | 0,067 | 0,016 | 0,013 | 0,004 | 4,065 | 4,305 | var |
| Ava | 0,101 | 0,027 | 0,016 | 0,007 | 3,742 | 3,685 | var |
| **Yazgı 04** (seçilen) | 0,071 | 0,016 | 0,012 | 0,008 | 4,174 | 3,081 | hizalama |
| Yazgı 01 | 0,067 | 0,024 | 0,021 | 0,000 | 3,993 | 6,199 | hizalama |
| Yazgı 02 | 0,065 | 0,018 | 0,012 | 0,009 | 4,031 | 4,097 | hizalama |
| Yazgı 03 | 0,065 | 0,016 | 0,019 | 0,002 | 3,980 | 3,338 | hizalama |
| Supertonic F1 | 0,065 | 0,019 | 0,012 | 0,000 | 4,222 | 3,251 | hizalama |
| Supertonic F2 | 0,048 | 0,028 | 0,028 | 0,005 | 4,115 | 4,410 | hizalama |
| İnsan (10 kayıt) | 0,062 | 0,044 | 0,056 | 0,008 | 2,240 | 4,334 | — |

Supertonic F3–F5 ve Ava+speak bütün ölçülerde öndekilerin gerisinde kaldı (tamamı: betiğin `sonuc.json` çıktısı).

**Ölçü aksanı ayırt edemedi.** Bu, sonucun en önemli kısmıdır:

- Emma, kullanıcının duyduğu kaymaya rağmen bütün aksan ölçülerinden geçti. Gerçek Türk okuyucular ise telaffuz ve zayıf kelime ölçüsünde bütün yapay seslerden kötü çıktı. Yani bu ölçüler harflerin doğru söylenip söylenmediğini ölçüyor; kulağın yakaladığı vurgu ve tonlama farkını ölçmüyor.
- Whisper'ın dil olasılığı yapay seslerin hepsinde 0,998–0,999 çıktı, ayırt etmedi.
- "Zayıf kelime" listelerinde `kilometre` bütün seslerde başta, bu yüzden tek başına aksan işareti değildir.

**Seçim: Yazgı (`female-04`).** Betiğin önceden yazılmış kuralı Supertonic F1'i seçti; ama kural aksanı ayıklamak için aksan ölçülerine dayanıyordu ve bu ölçüler çalışmadı. Geriye kalan sıralama ölçüsü (UTMOS22) İngilizce kayıtlarla eğitildiği için İngilizceye yakın söyleyişi ödüllendirebilir. Bu yüzden karar ölçü yerine modelin yapısına göre verildi:

- Yazgı yalnızca Türkçe veriyle eğitilmiş, yalnızca Türkçe konuşan bir modeldir; İngilizce söyleyişe kayacak bir dil bilgisi yoktur. Supertonic, Emma gibi çok dilli bir modeldir.
- Dört Yazgı sesi içinde doğallığı en yüksek (F1'in 0,048 gerisinde), telaffuz hatası ve zayıf kelime oranı en düşük olan `female-04`'tür. Model kartı onu "genç, tiz, açık, rahat" diye tanımlar. `female-02` ve `female-03` altmışlı yaşlarda seslerdir.
- Lisans Apache-2.0'dır; Supertonic'in modeli OpenRAIL-M'dir.
- Zayıf yanı: canlılık (perde değişimi) Emma'dan düşük, yani daha düz okuyabilir. Kulakla dinlenip beğenilmezse Ayarlar → Varsayılan Ses'ten geri alınır.

**Altyazı.** Yazgı kelime zamanı vermediği için zamanlar Türkçe tanıyıcıyla hizalanarak bulunur. 960 kelimede edge-tts'in kendi zamanlarıyla fark ortanca 0,082 sn, %95'lik değer 0,124 sn çıktı (30 kare/sn videoda 2–4 kare).

**Hız ve bellek.** Yazgı, 8 çekirdekli işlemcide başka işler sürerken bir metni ortalama 12,2 sn'de üretti (ses ortalama 13,3 sn); en yüksek bellek 861 MB. Ekran kartı kullanmaz.

**Serviste gerçek deneme (ekip liderinin bilgisayarı, ayrı imaj).** İmaj 3 dakikada derlendi ve diskte 5,1 GB yer tuttu (önceki seslendir imajı 256 MB); imaj içinde 79 test geçti. Kâğıt metni (46 kelime, `hiz: "+8%"`) yerel sesle üretildi: `saglayici: "cevrimdisi"`, `yedek` yok, ses 19,4 sn. İlk tohumun harf hatası 0,062 ile eşiğin (0,06) hemen üstünde kaldı, ikinci tohum 0,042 ile kabul edildi. İş, modelin ilk yüklenmesi dahil 43,5 sn sürdü (aynı metin Emma ile 1,5 sn). Kelime zamanları: 46 kelimenin hepsi metindeki sırayla, başlangıçlar azalmıyor, son bitiş 19,27 sn ≤ ses süresi, en uzun kelime 0,78 sn. En yüksek bellek 881 MB; model yüklü kaldığı için iş bitince 515 MB.

## T12 — Kelime zamanlaması

**Sonuç: edge-tts Türkçe seslerde kelime zamanlaması veriyor; Azure yedeğine gerek kalmadı.**

- edge-tts, sesle birlikte her kelime için `WordBoundary` olayı gönderir: kelimenin metni, başlangıcı ve süresi (100 ns biriminde).
- **Dikkat:** edge-tts 7.x **varsayılan olarak cümle sınırı** (`SentenceBoundary`) verir. Kelime zamanı için `Communicate(..., boundary="WordBoundary")` açıkça istenmelidir; aksi hâlde kelime zamanı gelmez.
- Araç sonuçtaki kelimeleri metinden alır (noktalama atılır, Türkçe harfler korunur) ve servisin sınırlarıyla harf düzeyinde eşleştirir. Karşılaştırmada Türkçe küçük harf kuralı uygulanır (`I` → `ı`, `İ` → `i`); Python'un varsayılan `lower()` fonksiyonu bunu yanlış yapar.

Ölçüm (bağımsız kontrol betiği, `ffprobe` ile süre ölçümü):

| Kontrol | Emel +0% | Ahmet +0% | Emel +20% |
|---|---|---|---|
| Kelime sayısı (metin: 35) | 35 | 35 | 35 |
| Kelimeler metinle sırasıyla birebir aynı | ✔ | ✔ | ✔ |
| `sure` − ölçülen süre | 0,000 sn | 0,000 sn | 0,000 sn |
| Son kelimenin bitişi | 15,213 sn | 15,963 sn | 12,677 sn |
| `bitis ≥ baslangic`, `baslangic` azalmıyor | ✔ | ✔ | ✔ |

- İlk kelime yaklaşık 0,1 sn'de başlar; son kelimeden sonra yaklaşık 1 sn sessizlik vardır (`sure` bu sessizliği de içerir).
- `+20%` hız süreyi 16,32 sn'den 13,608 sn'ye indirir (yaklaşık %17 kısa).

## Azure for Students yedeğinin durumu

- **Hesap açılmadı.** Issue kuralı: Azure hesabı yalnızca edge-tts Türkçe seslerde çalışmazsa veya kelime zamanlaması vermezse açılır. İki koşul da gerçekleşmedi (T5, T12).
- Araçta `azure` sağlayıcısı seçilebilir: anahtar yoksa iş `AZURE_ANAHTAR_YOK` ile biter, servis çökmez. Azure çağrısı V1'de yazılmadı (anahtar varsa `AZURE_UYGULANMADI`). Gerekirse Azure Speech SDK'sının `synthesis_word_boundary` olayıyla aynı kelime eşleştirmesi kullanılabilir; aynı `tr-TR-EmelNeural` / `tr-TR-AhmetNeural` sesleri Azure'da da vardır.
- Azure for Students kredi kartı istemez; Speech hizmetinin ücretsiz **F0** katmanında sinir ağı seslerine aylık ücretsiz karakter kotası vardır (güncel sınır: [Azure Speech fiyatları](https://azure.microsoft.com/en-gb/pricing/details/speech/)).

## Çevrimdışı seçenekler

| Seçenek | Türkçe | Kelime zamanı | Not |
|---|---|---|---|
| Yazgı (yazgi-tts-1) | Yalnızca Türkçe | Yok; tanıyıcıyla hizalanır | **23 Aralık 2026'dan beri varsayılan** (yukarıda) |
| Chatterbox (Resemble AI) | Çok dilli sürümde var | Yok; ayrıca hizalama gerekir | Açık kaynak; ekran kartıyla hızlı |
| Piper | Türkçe sesler var | Yok; ayrıca hizalama gerekir | Hafif, işlemcide çalışır |
| XTTS-v2 (Coqui) | Var | Yok | Lisansı ticari olmayan kullanımla sınırlı |

Çevrimdışı modellerde kelime zamanı için ek bir "zorla hizalama" (forced alignment) adımı gerekir (ör. Whisper tabanlı hizalayıcılar). Bu, aracın `cevrimdisi` sağlayıcısının ileride nasıl eklenebileceğini gösterir.

## Ücretli seçenekler (yalnızca bilgi)

| Servis | Türkçe ses | Kelime zamanı |
|---|---|---|
| Azure Speech (ücretli S0 katmanı) | Emel, Ahmet ve diğerleri | Var (word boundary) |
| Google Cloud Text-to-Speech | Var | SSML işaretleriyle (timepoint) |
| Amazon Polly | Var | Var (speech marks) |
| ElevenLabs | Var (çok dilli) | Var (zaman damgalı uç nokta) |

Proje kuralı gereği bunlar kullanılmadı.

**22 Aralık 2026:** ElevenLabs, sistemi kullanacak kişinin kendi aboneliğini bağlayabilmesi için isteğe bağlı sağlayıcı olarak eklendi. Varsayılan edge-tts'tir ve proje ekibi ElevenLabs hesabı açmadı. Kod güncel resmî belgelere göre yazıldı ve taklit yanıtlarla sınandı; **gerçek ElevenLabs hesabıyla denenmedi**. Ayrıntılar: `araclar/seslendir/README.md` → "ElevenLabs".
