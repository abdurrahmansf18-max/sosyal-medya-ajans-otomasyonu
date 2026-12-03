# B3 — Test sonuçları ve teslim kanıtları

## Güncel lider denetimi — 3 Aralık 2026

**60/60 Vitest geçti, 0 başarısız; 2 CPU kotası, son koşu 98,08 sn, çıkış 0.**
Önceki paket değişiklik öncesi ayrıca **44/44**, 71,44 sn geçti.
Yeni 16 gerçek medya/zamanlama/HTTP regresyonu bu sayıya dahildir. Güncel main
sözleşmesiyle 16 denetim regresyonu ayrıca **16/16**, 28,65 sn geçti; tekrarlar
paket sayısına eklenmez. Tam ortak doğrulama çıkış **0**. İlk güncel koşu
99,30 sn idi; kaynak klipte her karenin benzersizliğini framemd5 ile de arayan
güçlendirilmiş son paket 98,08 sn geçti. İki koşunun kanıtları ayrı korunur.

| Kontrol | Güncel sonuç |
|---|---|
| Varsayılan kanıt yazımı | Kaldırıldı; sıfırdan gerçek HTTP başarı/hata işlerinde b3-kanit yok. Açık test tanısı yalnız bellekte |
| CPU/port | Sabit 8 CPU yok; gerçek NanoCpus=2000000000; kurgu 8105:8000; main Compose ile de geçti, gorsel-uret çakışması yok |
| Sıfır/kısa kelimeler | 0/1/10/20 ms ve tam kare, ardışık kısa kelimeler; örnekleme karesi olmayan olay atlanır, diğer zamanlar korunur; gerçek FFmpeg/son-video şeması geçti |
| Ekran yazısı | Sona kırpılır; tam sonda/dışarıda/boş olay atlanır; normal yazı görünür; 3 sn test çıktıları uzatılmadı |
| Solma sürekliliği | İki renk-rampalı klip; ön/iç/son kareler kaynak kareleriyle doğrulandı; max RGB hata 2,50 / 1,75, blend=true; normal loop testi de geçti |
| Resmî çıktı | 1080×1920, CFR30, 490 kare, 16,334 sn, H.264/yuv420p, AAC48000, 2.940.980 B |
| Resmî 2 CPU HTTP süresi | **8,142 sn**, 43 ilerleme değeri; HTTP/şema 0 |
| Faststart | moov 32 < mdat 19373 |
| Ses | 48 kHz PCM 783360/783360 örnek, 16,32/16,32 sn; korelasyon **0,999994283934**, doğrudan SNR **49,330836 dB**, kayma **0 ms** |
| Zoom | 11→15,5 sn turuncu bant 611→662 px, oran **1,08347** |
| Görsel kontrol | 2/7/11/15,5 sn, kelime paneli ve iki gerçek solma karesi incelendi; Türkçe/≤3 kelime/ayrı üst-alt bölgeler korundu |
| Yeni videonun kulakla kontrolü | Kullanıcı bu sohbette baştan sona dinlediğini ve sorun duymadığını bildirdi; **kullanıcı beyanıyla geçti**, MP4 SHA-256'sına bağlı kayıt ayrı |
| Lider Instagram kabulü | **BEKLİYOR** |

İlk teslim **9308732** ile commit/push edildi. Bu düzeltme turunda commit/push/PR
yapılmadı. Önceki kanıtlar korunur; yeni tur `veri/b3-kanit/lider-denetimi/`
altındadır. Yeni video `http/son-video.mp4`, JSON `http/son-video.json`.
Sayısal ölçüm JSON'larındaki `dinleme_yapildi:false` analizin insan kontrolü
yapmadığını belirtir; sonraki kullanıcı beyanı `insan-kontrolu.json` dosyasında
ayrıca kayıtlıdır. Önceki teslimin incelemesi yeni videonun onayı yerine kullanılmadı.
[Bulgu tablosu, komutlar, dosyalar, kanıt yolları ve PR taslağı](LIDER-DENETIMI.md).

## Tarihsel teslim ve entegrasyon kayıtları

3 Aralık 2026, Türkiye. Worktree: sosyal-medya-ajans-otomasyonu-B3.
Dal issue-13-kurgu; başlangıç HEAD efec431.
Issue #13 ve dört yorumu, talimatlar, sözleşme/şemalar, resmî istek ve medya,
Fastify servisleri, B2'nin dosya güvenliği mimarisi ve PR şablonu okundu.
B1/B2/B4, sozlesme/, ajans/, kök ayarlar ve .env.example değiştirilmedi.
Bu tarihsel ölçüm sırasında commit/push henüz yapılmamıştı; sonradan `9308732`
ile yapıldı. Aşağıdaki 8 CPU komutları, servis tanısı ve eski ölçümler geçmişi
belgeler; güncel kullanım README ve lider raporundadır. Instagram yayını yapılmadı.

## Sonuç

**44 Vitest testi geçti, 0 başarısız; 61,87 sn.**
Son kodun gerçek Compose/TCP/HTTP kabulü de çıkış **0** verdi.

```text
Test Files  1 passed (1)
     Tests  44 passed (44)
  Duration  61.87s
```

Son resmî HTTP işi:
is-61bd0390-576a-4c62-b83b-fdfa20b80761,
baslangic 2026-12-02T22:49:57.143Z; tam bitiş zamanı da http-final.json içinde saklıdır.
Süre **6,141 sn**, tamamlandi, 33 farklı gözlenen ilerleme değeri.
Tam zaman damgaları için http-final.json esas alınır; tarih Türkiye'de 3 Aralık'tır.
Sağlık 200/mod=yok, POST 202, ara calisiyor, son tamamlandi;
422/404 ve bütün resmî doğrulamalar 0.

## Gerçek çıktı ve Instagram ölçümleri

```json
{
  "dosya": "son-video.mp4",
  "sure": 16.334,
  "genislik": 1080,
  "yukseklik": 1920,
  "fps": 30,
  "video_kodek": "h264",
  "ses_kodek": "aac",
  "boyut_bayt": 3062898
}
```

Metadata dosyası **son-video.json**; son-video.mp4.json üretilmez.

| Ölçüm | Gerçek değer | Kabul |
|---|---|---|
| Kapsayıcı / video | MP4 / H.264 | Geçti |
| Boyut / piksel | 1080×1920 / yuv420p | Geçti |
| FPS | 30/1 avg ve r_frame_rate | Geçti |
| Gerçek paket PTS'leri | 490 kare; 0, 1/30 … 16,3 sn | Sabit 30 FPS, geçti |
| Video akış süresi | 16,333333 sn | Anlatımı kapsıyor |
| MP4 süresi | 16,334 sn | 3–900 sn |
| AAC | Mono, 48000 Hz, 16,320000 sn, start_time=0 | Geçti |
| Dosya | 3.062.898 B | ≤314.572.800 B |
| MP4–anlatım farkı | 0,014 sn | ≤0,5 sn |
| Ses–anlatım farkı | 0 sn | ≤0,1 sn |
| Gerçek render HTTP süresi | 6,141 sn | ≤120 sn |

Faststart, dosyayı kutu kutu tarayarak doğrulandı:

| Kutu | Bayt konumu | Boyut |
|---|---:|---:|
| ftyp | 0 | 32 |
| moov | **32** | 19.349 |
| free | 19.381 | 8 |
| mdat | **19.389** | 3.043.509 |

moov, mdat'tan önce. Faststart olmayan remux dosyasını reddeden negatif test de geçti.
Gerçek PTS kontrolü yalnızca FPS etiketine bakmaz; sıralanmış bütün video paket
PTS'lerinin i/30 ile uyuştuğu otomatik assertion içerir.

Asıl çıktı veri/calistirmalar/2026-12-04-1/son-video.mp4 ve son-video.json'dur.
İncelenebilir kopyalar ignored veri/b3-kanit/son-video.mp4 ve son-video.json.
Kaynakların byte eşitliği kaynak-sha256.json ile; üretilen dosyanın resmî referansın
kopyası olmaması video-sha256.json ile gösterilir. Referans MP4 yalnızca ilk görsel
incelemede okundu; üretim kodu onu açmaz.

## Ses sürekliliği ve senkron

Gerçek decoded PCM karşılaştırması yapıldı; kulakla dinleme **yapılmadı**.

| Ölçüm | 48 kHz tam bant sonucu |
|---|---:|
| Referans örnek sayısı | 783.360 |
| Çıktı örnek sayısı | 783.360 |
| İki decoded PCM süresi | 16,32 / 16,32 sn |
| Süre farkı | 0 sn |
| Korelasyon | 0,999994283934 |
| Doğrudan SNR | 49,330836 dB |
| Kazançla normalize SNR | 49,418740 dB |
| Hesaplanan kazanç katsayısı | 1,00048371436 |

Vitest'in bağımsız 8 kHz/mono karşılaştırmasında:
korelasyon 0,999996217915, SNR 51,212395 dB;
±100 ms aramada 1 ms çözünürlükle en iyi kayma **0 ms**;
en düşük bir saniyelik korelasyon 0,999984247089.
Bu ölçümler AAC'nin kayıplı olduğunu gizlemek için byte eşitliği diye sunulmaz.

Kanıtlar ses-karsilastirma.json, ses-48k-karsilastirma.json ve iki 48 kHz PCM WAV'dır.
İkinci script ayrıca gerçek dosyalar üzerinden assertion yaparak çıkış 0 verdi.
Klipte 1000 Hz ses, anlatımda 440 Hz olan sentetik testte yalnızca anlatım korundu;
çıktının 1000 Hz/440 Hz genlik oranı 0,01'den küçük ve anlatım korelasyonu >0,99.
Bu test, resmî sessiz kliplerin yanlış map edilmeyi gizlemesini önler.

## Görsel inceleme, zamanlama ve altyazı kanıtları

Tam PNG'ler kareler/ altında saklıdır ve gerçekten görüntülenerek incelendi:

| Kare | Görsel gözlem |
|---|---|
| 2.png (2,0 sn) | Robot kol tam çerçevede; üstte Milimetrenin onda biri!, altta bir dişliyi milimetrenin. Esnetme/siyah bant ve yazı çakışması yok. |
| 7.png (7,0 sn) | Mavi/turuncu dişliler; üstte Oran: dörde bir, altta küçük. Üst/alt yazı ayrı. |
| 11.png (11,0 sn) | Statik kaynak görselin zoom'lu hali; ekran yazısı yok. |
| 15-5.png | Aynı halkalar daha büyük; son kelimeler bitmiş, görüntü temiz. |
| gecis-1.png (5,2 sn) | Robot kol ve dişliler aynı karede görünür biçimde karışıyor. |
| gecis-2.png (10,2 sn) | Dişliler ve statik görsel halkaları aynı karede karışıyor. |
| milimetrenin.png (1,6 sn) | bir dişliyi milimetrenin; istenen kelime görünür, üç sözcük. |
| dort.png (7,5 sn) | küçük dişli dört; istenen kelime görünür, üç sözcük. |
| guclu.png (14,3 sn) | yavaş ve güçlü; istenen kelime görünür, üç sözcük. |

kelime-paneli.png, özgün karelerin alt yazı bölgesinden inceleme için kırpılmıştır.
Özgün tam kareler de korunur. dişliyi, hassaslıkla, yerleştiriyor, Sırrı, küçük,
dört ve güçlü kelimelerinin tamamı gerçek karelerden okunarak kontrol edildi.
turkce-ozel-karakter.png görüntüsünde ç,ğ,ı,İ,ö,ş,ü ve
{\\pos(0,0)}, %{pts}, tırnak/ters eğik çizgiler literal olarak görüldü;
komut/yerleşim olarak yorumlanmadı, tofu/kutucuk görülmedi.
Font glif maskelerinin boş/.notdef olmadığı ayrıca font-glifleri.json ile ölçüldü;
Liberation Fonts SIL OFL bildirimi font-lisansi.txt içindedir.

Resmî tüm 490 kare için planın en çok bir alt yazı olayı ve en çok 3 kelime
ürettiği test edilir; her kelimenin aktif olduğu karelerde o kelime aranır.
Aynı kapsam en_fazla_kelime=1…6 için ayrı testtir. Bu plan denetimi,
gerçek kare incelemesinin yerine geçirilmedi; yukarıdaki kareler ayrıca incelendi.

Zoom: turuncu halkanın gerçek eşik maskesi yüksekliği 11 sn'de **611 px**,
15,5 sn'de **662 px**, oran **1,08347**. Sentetik beyaz daire testinde
yükseklik/genişlik oranı korunurken zoom boyunca çapın monoton arttığı;
çerçevenin dört köşesinin kırmızı olduğu, siyah bant olmadığı doğrulandı.
SAR=2 olan piksel oranı testi de görünür dairenin şeklini korudu.

## Zaman modeli

Nominal parça başlangıçları 0 / 5 / 10 sn'dir.
Soldurma çıkan parçanın 12 kare ek payından yapılır;
xfade bindirmesi toplam süreyi kısaltmaz. Geçişler 5,0–5,4 ve 10,0–10,4 sn aralıklarıdır.
490 toplam kare anlatım sonunu kapsar. Son parça 6,3'ten 6,333333 sn'ye uzar.
Ses PTS'si ve kelime/ekran yazısı zamanları bu geçişlerden ötürü kaydırılmaz.

Sentetik kırmızı→mavi testinde geçiş ortasındaki merkez piksel iki rengin de
90…170 arası katkısını taşır; öncesi kırmızı, sonrası mavidir.
gecis-piksel.json ölçümü, gerçek harmanlama yapıldığını kanıtlar.
Kesme seçeneğinde aynı sınırdan sonra mavi görünür; toplam süre değişmez.

Kısa hareketli klip üç saniyeye döngülendi; aynı fazdaki görüntü farkı küçük,
farklı fazlar belirgin farklı çıktı. Donmuş kare doldurması kullanılmadı.
Uzun klibin .5 sn'de kesilip yeşil parçanın .8 sn'de görünmesi ayrıca doğrulandı.
Görsel ve video efektleri, sıralama, optional yok değerleri ve tüm kurgu alanları
genel plan üzerinden uygulanır; resmî örnek sabitlenmez.

## Kararlılık ve güvenlik

Eksik/bozuk/desteklenmeyen medya, ses/görüntü tür uyuşmazlığı, hatalı zamanlama,
mutlak/traversal yolları, girdi/ebeveyn symlink'leri, playlist kılığındaki MP4,
FFmpeg binary hatası ve 1 ms native zaman sınırı test edildi.
Her hata serisinden sonra gerçek geçerli kurgu tamamlandı.
Timeout sonrası /proc taramasında yetim FFmpeg yok; son HTTP sonrası
yetim-surec-kontrol.json da boş PID listesi gösterir.

FIFO testinde ikinci iş bekliyor kaldı; render sürerken sağlık sorguları cevaplandı.
Ayar kopyası geçici bozularak reload denendi, eski içeriği geri yazıldı.
Yarım JSON ve .mp4.json üretilmedi; temp dosyalar başarı sonunda kalmadı.
Tekrar başlatmada bellek iş geçmişi kaybolur; çıktı/kanıtlar korunur.

## Gerçek komutlar

Bash eşdeğerleri; PowerShell stdin/ortam biçimi README'de.

```bash
docker run --rm --user 1000:1000 -e npm_config_cache=/tmp/npm-cache \
 -v "$PWD/araclar/kurgu:/w" -w /w node:22.23.5-bookworm-slim \
 npm install --package-lock-only --ignore-scripts --no-audit --no-fund
docker build -t b3-kurgu araclar/kurgu
docker run --rm --init --network none --user 1000:1000 --cpus 8 --memory 4g --pids-limit 256 \
 -v "$PWD/veri:/app/veri" -v "$PWD/sozlesme:/app/sozlesme:ro" b3-kurgu \
 /opt/kurgu/node_modules/.bin/vitest run --root /opt/kurgu --configLoader native --maxWorkers=1 --reporter=verbose
AYARLAR_DOSYASI=/app/veri/ayarlar.test.json docker compose -p b3-kurgu -f araclar/kurgu/compose.yml up -d --wait
docker compose -p b3-kurgu -f araclar/kurgu/compose.yml exec -T kurgu node --input-type=module - < araclar/kurgu/test/http-smoke.mjs
docker compose -p b3-kurgu -f araclar/kurgu/compose.yml exec -T kurgu python3 - \
 veri/calistirmalar/2026-12-04-1/ses/anlatim.mp3 veri/b3-kanit/son-video.mp4 < araclar/kurgu/test/ses_48k.py
git diff --check
```

Tsc/build, 44-test paket, HTTP smoke, 48 kHz ses karşılaştırması çıkış 0.
Resmî validator konteynerde:
 /opt/validator/bin/python sozlesme/dogrula.py <sema> <dosya>.
Sağlık, başlatma, ara/son durum ve gerçek son-video dosyası ayrı ayrı 0;
argümansız bütün ortak sözleşme de 0. Kanıt: http-sema.json ve sema-dogrulama.json.

## Başarısız deneyler ve düzeltmeler

1. İlk gerçek çıktı 16,334 sn video fakat 15,68 sn ses verdi; doğru biçimde
   VIDEO_GECERSIZ ile reddedildi. Çıktıdaki -frames:v, video frame limitine
   ulaşınca AAC tamamlanmadan işlemi bitiriyordu. Sınır sadece video trim filtresine
   taşındı; bütün anlatım işlendi. Hatalı MP4 ve ffprobe-hata.json korundu.
2. İlk test hazırlığında 64 PID sınırında otomatik PNG encoder thread açılışı
   ff_frame_thread_encoder_init failed verdi; testler başlamadı.
   Çok girişli FFmpeg için de uygun olan 256 PID sınırı seçildi.
3. Sonraki tam paket 42 geçti/1 başarısızdı: /etc/passwd yolu uzantı denetiminden
   DESTEKLENMEYEN_MEDYA alıyordu; dosya açılmıyordu ama hata kodu beklenen değildi.
   Yol doğrulaması uzantıdan önceye alındı; sonra 43/43 geçti.
4. SAR=2 dahil gerçek piksel oranı normalizasyonu ve testi eklendi; 44/44 geçti.
5. İlk HTTP sorgusu tamamlandi durumunu cleanup bitmeden yakalayıp bitis'siz
   kaydetti (uretim_sn=null). Son durum artık cleanup ve zaman tamamlandıktan
   sonra tek güncellemeyle yayımlanır. Tüm helper'lar terminal durumda geçerli
   bitis arar; son tam 44/44 paket ve HTTP smoke bu düzeltmeyle tekrar geçti.

Hiçbiri başarılı diye sunulmadı. İlk loglar/yanlış medya ignored kanıtlarda korunur.

## Issue #13 kabul matrisi

| Madde | Durum | Kanıt |
|---|---|---|
| A1 — Compose/sağlık | GEÇTİ | Healthy, HTTP 200, mod yok, validator 0. |
| A2 — Resmî POST 202 | GEÇTİ | http-post.json, validator 0. |
| A3 — Ara/son durum ve sonuç şeması | GEÇTİ | calisiyor/tamamlandi, bitis var; tümü 0. |
| A4 — Metadata gerçek dosyayla aynı | GEÇTİ | son-video.json, son-ffprobe.json, dosya boyutu. |
| A5 — 422/404 ve eksik medya hatası | GEÇTİ | TCP/HTTP ve gerçek hata/kurtarma testleri. |
| M1 — Boyut/CFR/h264/yuv420p/AAC/≤48kHz | GEÇTİ | 490 paket PTS'si ve ffprobe. |
| M2 — ≤300MB, 3–900sn | GEÇTİ | 3.062.898 B, 16,334sn. |
| M3 — Faststart | GEÇTİ | moov32 < mdat19389; negatif test de var. |
| S1 — Video–ses ≤.5sn, ses kesilmez | GEÇTİ | Fark .014sn; decoded süre aynı. |
| S2 — Anlatım aynı içerik/±.1sn | GEÇTİ | 48kPCM .999994 korelasyon, 0ms kayma. Kulakla dinlenmedi. |
| G1 — t2 robot, bant/esnetme yok, üst yazı | GEÇTİ | 2.png gerçekten incelendi; daire/kenar testi. |
| G2 — t7 dişli ve Oran: dörde bir | GEÇTİ | 7.png gerçekten incelendi. |
| G3 — t11 ekran yazısı yok | GEÇTİ | 11.png ve aralık testi. |
| G4 — t11→15.5 zoom | GEÇTİ | Halka611→662px ve görüntüler. |
| G5 — İki soldurma gerçek karışım | GEÇTİ | gecis-1/2.png; renk karışımı ölçümü. |
| G6 — İstenen kelimeler, en çok3 | GEÇTİ | Kareler ve bütün karelerin plan denetimi. |
| G7 — Türkçe harfler | GEÇTİ | Kelime paneli, glif testi, gerçek özel karakter karesi. |
| G8 — Üst/alt yazı örtüşmez | GEÇTİ | t2/t7 görüntüleri ve ayrı bölge piksel testi. |
| P1 — Resmî kurgu ≤120sn | GEÇTİ | Gerçek HTTP 6,141sn. |
| T1 — Docker Vitest bütünü | GEÇTİ | 44/44; 61,87sn, çıkış0. |
| T2 — Tam ortak doğrulama, sözleşme değişmez | GEÇTİ | Çıkış0; korunan diff boş. |
| T3 — Depoda medya/sır/kişisel veri yok | GEÇTİ | Yalnızca izinli kaynaklar; veri ignored. |
| L1 — Gerçek Instagram kabulü | LİDER BEKLİYOR | Yayın yapılmadı; hesap/API çağrısı yok. |

Toplam **22 geçti, 0 başarısız, 1 lider bekliyor**.
Kulakla dinleme yapılmaması ve kare ızgarasının 1/30 sn çözünürlüğü açık sınırlardır.
İki atomik dosya tek transaction değildir; restart iş geçmişini saklamaz.
Bunlar başarılı test gibi gizlenmez; README'de çalışma sınırlarıyla açıklanır.

## Ağ, depolama ve Git

Node 22.23.5 tabanı mevcut önbellekten, npm tarball'ları BuildKit cache'ten kullanıldı.
B3 bağımsızdır; başka bileşenin imajına runtime/build bağımlılığı yoktur.
İlk salt okunur medya incelemesi mevcut CPU FFmpeg aracıyla yapıldı.
Yeni kurulum: apt logunda **9.424 kB indeks +154 MB arşiv**; küçük pip/registry/
belge/metadata trafiği ayrıca vardır. Toplam internet baytı sayaçla ölçülmedi.
Chromium/ağır model/CUDA/PyTorch indirmesi **0**, ücretli çağrı **0**.
Sonraki buildlerde apt/pip/npm katmanları CACHED kaldı.

Son ölçüm snapshot'ı olcumler-son.json:
mantıksal imaj 1.246.273.281 B (yaklaşık 1,16 GiB);
kanıtlar 1.394 dosya /26.686.217 B.
Son ek loglar/raporla artabilir; mantıksal katman boyutu fiziksel disk tüketimi
diye sunulmaz. Cache veya diğer bileşen dosyaları temizlenmedi.

23 dosya: mevcut compose.yml ve 22 yeni kaynak/yapılandırma/test/doküman:
Dockerfile, .dockerignore, package.json/package-lock.json, tsconfig.json,
vitest.config.mjs, src/{app,compose,core,files,index,media,process,timeline}.ts,
betikler/metin_yerlesimi.py, test/{service.test.ts,resmi-smoke.mjs,http-smoke.mjs,
kanit.py,ses_48k.py}, README.md ve TEST-SONUCLARI.md.
git diff --stat HEAD: 1 file changed, 30 insertions(+), 3 deletions(-); yalnızca tracked Compose değişikliğidir;
untracked yeni dosyalar stage edilmediği için ayrıca git status'ta listelenir.
git diff --check 0. Korunan yolların diff'i boş; veri/b3-kanit ignored.
Ana daldan önceki panel farkı bu görev değişikliği sayılmaz.
Servis Healthy bırakıldı; commit/push/PR öncesinde duruldu.


## 3 Aralik: entegrasyon kontrolu

B3 ve B4 varsayilan host portu cakismasi giderildi: KURGU_PORT varsayilani 8105. Konteyner portu 8000 degismedi. origin/main caf5bb4 tabanli ayri entegrasyon worktree'sinde B1/B4 sahte, B2 gercek render ve B3 gercek kurgu ile dort servis tamamlandi. B3: 6.396 sn, 1080x1920, 30 FPS, H.264/AAC 48 kHz, 16.334 sn, 3104622 bayt; tam sozlesme ve son-video dogrulamasi cikis 0. Kok Compose varsayilan port kontrolunde cakisma 0. Seslendirme resmi ornekten; Instagram yayini yapilmadi.
