# seslendir — araç raporu

Issue #10. Türkçe seslendirme ve kelime zamanlamaları. Deneme tarihi: 2026-12-02.

## Kullanılan ücretsiz yol: edge-tts

- **Ne:** [edge-tts](https://github.com/rany2/edge-tts) 7.4.2. Microsoft Edge'in "Sesli oku" özelliğinin kullandığı çevrimiçi sinir ağı seslerini çağıran açık kaynaklı Python kütüphanesi.
- **Maliyet ve hesap:** Ücretsiz; hesap ve anahtar gerekmez. Yalnızca internet gerekir.
- **Sesler:** `en-US-EmmaMultilingualNeural` (kadın, `emma`, varsayılan), `en-US-AvaMultilingualNeural` (kadın, `ava`), `tr-TR-EmelNeural` (kadın, `emel`) ve `tr-TR-AhmetNeural` (erkek, `ahmet`). Hız `rate` parametresiyle (ör. `+20%`).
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

## Kadın sesi seçimi (22 Aralık 2026)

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

## Çevrimdışı seçenekler (bilgi; denenmedi, V1 kapsamı dışında)

| Seçenek | Türkçe | Kelime zamanı | Not |
|---|---|---|---|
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
