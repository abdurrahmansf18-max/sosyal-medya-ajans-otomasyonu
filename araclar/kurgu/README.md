# kurgu — B3

TypeScript/Node.js/Fastify ve FFmpeg ile video, görsel, anlatım, Türkçe altyazı ve
ekran yazılarını birleştirir. Gerçek kodlama yapar; resmî son video kopyalanmaz.
Remotion, Chromium, model veya ücretli hizmet kullanılmaz.

3 Aralık 2026 lider denetimi: önceki **44/44**, güncel **60/60** Vitest geçti;
gerçek testler 2 CPU kotasıyla yapıldı. İlk teslim **9308732** ile commit/push
edildi. Bu düzeltmeler bağımsız inceleme için çalışma ağacında; commit/push/PR
yapılmadı. [Güncel bulgular ve kanıtlar](LIDER-DENETIMI.md).

## Docker ile başlatma

Depo kökünde Bash/WSL:

```bash
mkdir -p veri
test -f veri/ayarlar.test.json || cp sozlesme/ornekler/ayarlar.json veri/ayarlar.test.json
export AYARLAR_DOSYASI=/app/veri/ayarlar.test.json
docker compose -p b3-kurgu -f araclar/kurgu/compose.yml up -d --build --wait
```

PowerShell: `$env:AYARLAR_DOSYASI='/app/veri/ayarlar.test.json'`.
stdin kullanan komutlarda `< dosya` yerine `Get-Content -Raw dosya | docker ...`.
Kök ayarlar ve resmî örnekler değiştirilmez. Konteyner /app dizininde 8000 portunu
kullanır; yerel erişim varsayılan `http://127.0.0.1:8105` (KURGU_PORT ile değişir).
Kök Compose include düzeninde `docker compose up kurgu` da kullanılabilir.
UID/GID ortak .env değişkenlerinden veya varsayılan 1000:1000'dan gelir.
Servis anahtar istemez ve .env.example değiştirilmez.

## API ve iş modeli

| Uç nokta | Davranış |
|---|---|
| GET /saglik | 200; durum=ok, arac=kurgu, mod=yok, surum=1.0.0. |
| POST /isler | kurgu-istegi şeması; 202/is_id/bekliyor. Geçersiz JSON/şema 422 GECERSIZ_ISTEK. |
| GET /isler/{is_id} | bekliyor → calisiyor → tamamlandi veya hata. Bilinmeyen kimlik 404 IS_BULUNAMADI. |

Şemalar salt okunur /app/sozlesme'den Draft 2020-12 ve biçim denetimiyle yüklenir.
AYARLAR_DOSYASI (varsayılan /app/ayarlar.json) her sağlık/iş kabulünde yeniden
okunur ve tüm ayarlar şemasıyla doğrulanır. Geçersiz ayar HTTP 503 verir. Çalıştırma
klasöründe ayarlar.json varsa (videoya özel ayar) o iş için onun değerleri geçerlidir.
Ağır model ayarları B3'ün modunu değiştirmez; sağlık daima yok'tur.

Tek FIFO işçisi, en çok 32 bekleyen iş vardır. Biten iş geçmişi bellekte yaklaşık
512 kayıtla sınırlanır; restart'ta kaybolur. FFmpeg/Python/ffprobe asenkron child
process olarak çalışır; HTTP event loop'unda kodlama yapılmaz.
İlerleme gerçek FFmpeg out_time_us değerinden güncellenir; son medya doğrulanıp
atomik yazımlar bitince 1 olur. Hata sonrası kuyruktaki sonraki işe devam edilir.

## Desteklenen istek alanları

- calistirma_klasoru: veri/calistirmalar altında çalıştırma.
- genislik/yukseklik/fps: ortak şemaya göre 1080/1920/30.
- parcalar: dizi sırası kurgu sırasıdır; sahne_no tanımlayıcıdır, sıralama anahtarı değildir.
  dosya, tur (video/gorsel), sure; efekt yok/yakinlastir (varsayılan yok),
  gecis yok/soldur (varsayılan yok). Son parçanın çıkış geçişi uygulanmaz; sonraki parça yoktur.
- ses_dosyasi: anlatım; parça sesleri kullanılmaz.
- fon_muzigi: isteğe bağlı müzik adı ([liste](muzik/README.md)). Verilmezse çalıştırma
  klasörünün adından seçilir: aynı çalıştırma hep aynı parçayı alır.
- altyazi.kelimeler: sıralı kelime, baslangic, bitis verileri; yeniden seslendirme yok.
  en_fazla_kelime 1–6, verilmezse 3.
- ekran_yazilari: metin ve tam başlangıç/bitiş aralığı; verilmezse yazı yok.
- cikti_dosyasi: MP4 hedefi. Metadata, uzantı değiştirilerek yazılır:
  son-video.mp4 → **son-video.json**; son-video.mp4.json kullanılmaz.
  Aynı klasöre **kontrol-kareleri.jpg** da yazılır: ilk kareden son kareye eşit aralıklı
  12 kare (4×3, 1080×1440). Şefe genel bakış verir.

## Kalite denetimi

Kurgu bittikten sonra araç, bitmiş videoyu Claude ve ekran kartı kullanmadan denetler
ve sonucu çıktı klasörüne **kalite-raporu.json** olarak yazar
([şema](../../sozlesme/semalar/kalite-raporu.schema.json)). Bulgular işi başarısız yapmaz;
iş yine `tamamlandi` olur. Karar çalıştırıcınındır: otomatik denetimde `hata` seviyesinde
bulgu olan ya da şefin geçirmediği video onaya sunulamaz (sozlesme/README.md → "Kalite denetimi").

| Bulgu | Seviye | Nasıl bulunur |
|---|---|---|
| beyaz_serit | hata | Karenin bir kenarında boydan boya, saf beyaz (her kanal ≥246), düz kenarlı bir şerit (kenarın %2,5'inden geniş). Beyaz stüdyo zemini veya kâğıt gibi düz kenarı olmayan beyazlar sayılmaz. |
| bos_kare | hata | En az 0,5 sn tamamen beyaz ya da 1 sn tamamen siyah görüntü (altyazı bandı hariç). Sahne geçişindeki soldurma sayılmaz. |
| ani_sicrama | hata | Bir sahnenin içinde, komşu karelerden çok büyük tek kare farkı: kesinti veya animasyonun başa sarması. Sahne sınırları, geçişler ve ekran yazısının girip çıktığı kareler hariç tutulur. |
| anlasilmayan_ses | hata | Videonun sesi `yaziya-dok` servisinde (faster-whisper large-v3, işlemcide) yazıya dökülür ve altyazı kelimeleriyle hizalanır. Art arda 5 kelimeden en az 4'ü duyulmuyorsa o aralık ve cümle bildirilir. Sayılar, `%` ve ondalıklar okunuşa çevrilerek karşılaştırılır. |
| net_olmayan_ses | uyarı | Cümle duyuluyor ama yazıya bozuk dökülüyor: art arda 5 kelimeden en az 4'ü aynen değil, yalnızca yaklaşık eşleşiyor (ör. “Her katta kalınlık ikiye katlanır” → “herkata kılınlık iki katlanir”). Mesajda beklenen ve duyulan yan yana yazılır; şef özel ad yazımı mı yoksa bozuk okuma mı olduğuna bakar, bozuk okumayı kusur sayar. Net okunan Türkçe anlatım Whisper'da aynen yazılır (beş gerçek videoda aynen yazılmayan kelime: 0; bozuk cümlede 5'te 5). `kâğıt/kağıt`, `Ay'ı/ayı`, `ivmeölçer/ivme ölçer` gibi farklar aynen sayılır. |
| dusuk_anlasilirlik | uyarı / hata | Tek bölge yoksa ama kelimelerin %85'inden azı duyuluyorsa uyarı, %70'inden azıysa hata. |
| ses_denetlenemedi | uyarı | `yaziya-dok` kapalı, yanıt vermiyor ya da süre aşıldı. Video yine şefin incelemesine gider. |
| goruntu_denetlenemedi | hata | Görüntü denetimi çöktü. Şef işi bir kez yeniden dener. |

Ses sahte modda (`YAZIYA_DOK_MODU=sahte`) yazıya dökülmez; rapor `ses.denetlendi: false` yazar
ve bulgu eklemez. Ses denetimini kapatmak için `YAZIYA_DOK_ADRESI=kapali`; bekleme süresi
`KALITE_SES_ZAMAN_ASIMI_MS` (varsayılan 300000).

Araç ayrıca ilk 12 sahne için **kontrol/sahne-<n>.jpg** yazar: sahnenin başından, ortasından ve
sonundan üç büyük kare (yan yana, 1096×640). Şef her sahneyi bu karelerle tek tek inceler; otomatik
denetimin göremediği kusurlar (yazının ana nesneyi kapatması, cevabın erken görünmesi, bozuk el,
yapay görünüm) burada yakalanır. Raporun `video_ozeti` alanı videonun SHA-256 özetidir; video
değişirse eski rapor geçersiz sayılır.

Video MP4/MOV/MKV/WebM, görsel PNG/JPEG/WebP, ses MP3/WAV/M4A/AAC/OGG/FLAC
uzantıları desteklenir. İçerik ffprobe ile doğrulanır; dosya uzantısı tek başına
yeterli değildir. Playlist, dış kaynak ve medya türü uyuşmazlığı reddedilir.

## Zaman modeli ve gerçek soldurma

Bütün görüntü 30 FPS kare ızgarasında işlenir. Parça sınırları, kümülatif istenen
sürenin en yakın kareye yuvarlanmasıyla hesaplanır; yuvarlama hataları birikmez.
Her parça en az bir kare sürmelidir. Videonun toplamı anlatımdan kısa olamaz:
son parça gerektiğinde anlatım sonunu kapsayacak şekilde uzar; ses asla kesilmez.
Video daha uzunsa tüm istenen sahneler korunur; ses yapay sessizlikle uzatılmaz.

Soldurma, sonraki parçanın **nominal başlangıcında** başlar.
Çıkan parçaya ek görüntü payı verilir; bu pay toplam zaman çizelgesinden düşülmez.
Geçiş en çok 12 kare/0,4 sn, komşu parçaların yarısından uzun olamaz.
İki karenin altında anlamlı harmanlama yapılamayacağından çok kısa komşular için
açık GECERSIZ_ZAMANLAMA hatası verilir.

Resmî örnek:
- Sahne başlangıçları 0 / 5 / 10 sn.
- Soldurmalar 5,0–5,4 ve 10,0–10,4 sn aralıklarında.
- İşlenen kareler 162 / 162 / 190; iki 12 karelik bindirme sonrası **490 kare**.
- Görüntü 490/30=16,333333 sn; MP4 kapsayıcı 16,334 sn; anlatım 16,32 sn.
- Anlatım PTS'si sıfırdan başlar; geçişler ses veya altyazı zamanlarını kaydırmaz.

Görüntü kare sayısı filtrede trim ile sınırlandırılır.
Çıktıda -frames:v veya -shortest kullanılarak sesin erken sonlanmasına izin verilmez.
Kısa videolar nominal parçayı dolduracak kadar gerçekten döngülenir; uzun
videolar istenen kareye kesilir. Döngü sayısı, nominal kare süresi/kaynak süresi
üzerinden sonlu hesaplanır. **Solma için yeni bir döngü başlatılmaz**: kalan
kaynak kareleri sırayla kullanılır; kaynak bu ek payda biterse yalnız son karesi
`tpad=stop_mode=clone` ile geçişin sonuna kadar tutulur. Böylece solmada klip
başına dönülmez. Son parça anlatım sonuna kadar uzadığında da yeni döngü açılmaz, son kare tutulur.
Nominal parça içinde gereken normal döngü davranışı korunur.
Statik görsel image2 üzerinden döngülenir.

Kaynak SAR önce kare piksele çevrilir; sonra oranı koruyan scale/crop ile çerçeve
tam doldurulur. Siyah bant veya esnetme eklenmez; gerektiğinde kenarlar kırpılır.
yakinlastir, 2× ara raster üzerinden merkezde 1,00→1,12 zoom uygular.
on kare sayacına bağlı sürekli zoom, hem video hem görselde geçerlidir.

## Kelime zamanlaması ve mobil yazı yerleşimi

Kelime başlangıcı/bitişi, ilgili gerçek 30 FPS karesine tavanla eşlenir:
aktif aralık [ceil(baslangic×30), ceil(bitis×30)).
Sıfır süreli kelime veya bu yarı açık aralıkta hiçbir örnekleme karesine denk
gelmeyen kısa kelime **atlanır**, iş hata olmaz. 1/10/20 ms'lik kelime bir kare
başlangıcına denk geliyorsa o karede görünür; denk gelmiyorsa görünmez. Tam bir
kare süreli kelime normal işlenir. Sözcüklerin sırası/metni korunur; atlanan
kelime grup kapasitesini tüketmez, diğer kelime zamanları değiştirilmez.
Ses veya video bu yüzden uzatılmaz. Ters zaman, sırasız kelime, tek sözcük
kuralı ve kaynak sınırı ihlalleri açık hata olmaya devam eder.
Kare ızgarasında mümkün olan hassasiyet 1/30 sn'dir; cümle zamanı tahmin edilmez.

Sözcükler en_fazla_kelime boyutunda gruplara ayrılır; 350 ms üzerindeki susma yeni
grup başlatır. Grup kelimeleri söylendikçe eklenir; henüz başlamayan kelime
gösterilmez. Aynı karede zorunlu aktif kelimelerin tamamı korunur; kalan yer
grubun önceki kelimeleriyle doldurulur. Sınırı aşan zorunlu eşzamanlılık açık hatadır.
En çok dört karelik kısa boşluklarda son grup korunur; küçük fonetik aralarda
titreşim olmaz. Uzun susmada altyazı temizlenir.

Ekran yazısı sadece kendi [başlangıç, bitiş) aralığındaki karelerde görünür.
Yazı son video zaman çizelgesine kırpılır; sonu videoyu aşıyorsa son karede biter.
Tam video sonunda başlayan, tamamen dışarıda veya örnekleme aralığı boş olan
yazı atlanır; negatif/boş filtre aralığı üretilmez. Yazı video/ses süresini uzatmaz.
Yazılar üstte y=220'den, altyazı altta y=1520'den başlar. Örtüşen ekran yazıları
240 piksel aralıklı en çok dört şeride yerleşir.
Ekran yazısı 6 karede hafifçe yukarı kayarak belirir, son 4 karede söner; %72 opak koyu kutu
üzerinde beyazdır. Altyazıda söylenen kelime sarı, diğerleri beyaz ve koyu konturludur.
Pillow gerçek font metrikleriyle 900 piksele sarar; ekran yazısı 60, altyazı 66
pikselden başlar, gerekirse en az 36'ya küçülür, en çok üç satır kullanır.
drawtext y değerini kelimenin en üst noktasına koyduğu için her kelimenin y'si satır çizgisine
göre düzeltilir; "su" ile "İki" aynı hizada durur.
Böylece en uzun kabul edilen üst yazı ve alt yazı bölgeleri kesişmez.

Font **Montserrat ExtraBold**, SIL Open Font License 1.1: `yazi-tipi/Montserrat-ExtraBold.ttf`,
lisansı `yazi-tipi/OFL.txt`. Kaynak: npm `@expo-google-fonts/montserrat` 0.4.2. Font depodadır;
imajın işletim sistemi değişse de yazı aynı görünür.
ç, ğ, ı, İ, ö, ş, ü glifleri ve gerçek render kareleri kontrol edilmiştir.

Metin FFmpeg filtre ifadesine veya shell'e yerleştirilmez; benzersiz özel dizindeki
UTF-8 textfile'dan okunur. drawtext expansion=none ile %{...}, ters eğik çizgi,
tırnak, iki nokta, noktalı virgül, köşeli/parantezli ASS benzeri komutlar **düz metindir**.
ASS yorumlayıcısı kullanılmaz; ASS kaçışına güvenerek kullanıcı komutu çalıştırılmaz.
NUL ve diğer desteklenmeyen kontrol karakterleri reddedilir.

## Ses ve Instagram çıktısı

Sahne kliplerinin sesleri atılır. Anlatımın temposu ve zamanı değişmez; altyazı kaymaz.
Ses üç adımda hazırlanır (`src/ses.ts`), sonra görüntüyle birleştirilir:

1. **Ses seviyesi (her zaman):** Anlatım ölçülür ve karışım **-14 LUFS**'a getirilir; tepeler
   -1,5 dBFS'te sınırlanır. Sessiz kayıt yükseltilmez. Instagram resmî bir düzey
   yayımlamaz; -14 yaygın kullanılan hedeftir. Ölçülen değer sonuçta `ses_seviyesi`'dir.
2. **Fon müziği:** Konuşma başlayınca kendiliğinden kısılır (sidechain), 2,5 kHz çevresinde
   anlatıma yer açar, videonun son saniyesinde söner. Video parçadan uzunsa başa döner.
3. **Efektler:** Soldurmanın ortasında geçiş sesi, ekran yazısı görünürken kısa bir "pıt".

Seçim `ayarlar.json` → `kurgu` bölümündedir (panelde Ayarlar → Fon Müziği, Ses Efektleri):

| Alan | Değerler | Varsayılan |
|---|---|---|
| `fon_muzigi` | `kapali`, `az`, `orta`, `cok`: konuşma sürerken anlatımdan yaklaşık 24 / 20 / 16 dB kısık | `orta` |
| `ses_efektleri` | `acik`, `kapali` | `acik` |

20 dB fark, WCAG 1.4.7'nin konuşma altındaki fon sesi için istediği değerdir. Bölüm hiç yoksa
varsayılanlar geçerlidir. Müzik ve efekt açıkken ses videonun sonuna kadar sürer; ikisi de
kapalıysa anlatım bitince biter.

AAC 192 kbps, 48 kHz, iki kanal kodlanır.
Müzik ve efekt kapalıyken resmî örnekte decoded PCM süresi iki tarafta da 16,32 sn, kayma 0 ms ve korelasyon
yaklaşık 0,999996'dır. Bu kayıplı AAC olduğu için örneklerin bayt eşitliği beklenmez.
**Kulakla dinleme yapılmadı**; doğrulama çözülmüş ses, korelasyon/SNR ve gecikme ölçümüdür.

Yayınlanmadan önce gerçek dosya denetlenir:
1080×1920, H.264/yuv420p, 30/1 avg/r frame rate, bütün paket PTS'leri 1/30 aralıklı;
AAC ≤48 kHz, 3–900 sn, ≤314572800 B, istenen kare sayısı ve beklenen ses süresi ±0,1 sn.
MP4 kutuları taranıp moov'un mdat'tan önce olduğu kontrol edilir.
Başarısız medya doğrulanmış gibi JSON'a yazılmaz.
Gerçek Instagram yükleme/hesap testi yapılmaz; ekip liderinin kabulü bekler.

## Dosya güvenliği ve kaynak sınırları

veri/ ile başlayan yollar /app'e, diğerleri çalıştırma klasörüne görelidir.
Mutlak yol, sürücü adı, ters eğik çizgi, NUL, boş bileşen, . ve .. reddedilir.
Linux açık dizin FD'leri/O_NOFOLLOW girdi ve çıktı ebeveynlerini symlink izlemeden açar.
Girdiler özel /tmp snapshot'ına akışla kopyalanır; FFmpeg kullanıcı yolunu yeniden açmaz.
Zorunlu demuxer ve file/pipe protokol listesi kullanılır; MOV dış data referansları kapalıdır.

MP4 ve JSON ayrı ayrı aynı hedef dizindeki benzersiz geçici dosyaya yazılır,
fsync ve atomik rename ile yayınlanır. İkisi tek transaction değildir;
ikinci yazım başarısızsa önceki başarı veya JSON'suz MP4 kalabilir. Tüketici iş
durumunu esas almalıdır. Sonuç JSON'u tüm ölçümleri gerçek son dosyadan alır.

En çok 32 parça, 4000 kelime, 100 ekran yazısı; tek girdi 512 MiB, toplam 1 GiB,
kaynak görüntü en çok 16 MP; SAR 1/8–8 ve gösterim alanı da 16 MP ile sınırlıdır.
Kelime tek sözcük/en çok 100 karakter, ekran metni en çok 500 karakterdir;
mobil fontla sığmayan yazı METIN_SINIRI alır.
Compose varsayılanı sabit CPU sınırı dayatmaz; düşük işlemcili host'ta 8 CPU
talep edilmez. İsteğe bağlı sınır ayrı kullanıcı/test override'ında verilir.
`test/http-kabul.ps1` yalnız test için 2 CPU override'ı üretir ve gerçek
NanoCpus=2000000000 kotasını doğrular. Diğer sınırlar 4 GiB RAM, 256 PID ve /tmp 2 GiB'dir.
Konteyner root filesystem'i salt okunur, yetenekler düşürülmüş ve no-new-privileges açıktır.

Varsayılan toplam kurgu/FFmpeg zaman sınırı 300 sn; KURGU_TIMEOUT_MS ile
1–1800 sn arası ayarlanabilir. ffprobe 20 sn, metin ölçümü 5 sn ile sınırlıdır.
Servis başarı veya hata sırasında hiçbir kalıcı `b3-kanit` dosyası oluşturmaz.
Filtre ve yazı dosyaları yalnız işin özel geçici dizinindedir ve iş sonunda silinir.
Tanı varsayılan kapalıdır; yalnız doğrudan kontrollü test çağrısındaki
`kurgu(..., {tani:true})` seçenek parametresi sınırlı plan/metaveriyi bellekte
döndürür. HTTP isteğine/sözleşme yanıtına tanı alanı eklenmedi. Kalıcı kanıtı
yalnız test betikleri kaydeder; başarısız çıktı kopyası ve ham hata logu serviste tutulmaz.
Zaman aşımında native süreç grubu SIGKILL ile kapatılır; hata sonrası işçi devam eder.
Üretim işlerine paralel birden fazla Node instance başlatmayın.

## Hata kodları

| Kod | Anlam |
|---|---|
| GECERSIZ_ISTEK | HTTP 422; JSON/ortak şema geçersiz, iş oluşturulmaz. |
| IS_BULUNAMADI | HTTP 404; iş yok. |
| AYARLAR_GECERSIZ | HTTP 503; ayar okunamadı/geçersiz. |
| KUYRUK_DOLU | HTTP 503; bekleyen iş sınırı. |
| SUNUCU_HATASI | Beklenmeyen HTTP hatası. |
| GECERSIZ_YOL | Yol veya symlink güvenli değil. |
| DOSYA_BULUNAMADI | Girdi yok. |
| GIRDI_SINIRI | Dosya türü/boyutu/toplam snapshot sınırı. |
| DOSYA_YAZILAMADI | Atomik çıktı yazılamadı. |
| DESTEKLENMEYEN_MEDYA | Uzantı bu medya türünde desteklenmiyor. |
| MEDYA_GECERSIZ | ffprobe/medya içeriği geçersiz. |
| MEDYA_TURU | Gerekli ses/görüntü akışı yok. |
| MEDYA_SINIRI | Piksel/SAR/ses veya araç yanıtı sınırı. |
| KURGU_SINIRI | Parça sayısı, çıktı uzantısı veya toplam süre sınırı. |
| GECERSIZ_ZAMANLAMA | Parça/geçiş kare planı mümkün değil. |
| ALTYAZI_ZAMANI | Sözcük aralığı, sırası veya aktif kelime sınırı geçersiz. |
| EKRAN_YAZISI_ZAMANI | Ekran metni aralığı/uzunluğu geçersiz. |
| METIN_GECERSIZ | Desteklenmeyen kontrol karakteri. |
| METIN_SINIRI | Mobil yerleşime sığmadı veya font ölçümü başarısız. |
| FFMPEG_HATASI | Encoder/FFmpeg çalıştırılamadı veya başarısız. |
| KURGU_ZAMAN_ASIMI | Alt süreç/toplam süre sınırı. |
| VIDEO_GECERSIZ | Gerçek dosya medya/CFR/faststart/ses koşulunu sağlamadı. |
| SEMA_HATASI | Sonuç ortak şemaya uymadı. |
| BEKLENMEYEN_HATA | Diğer iş hatası; ham native hata API'ye verilmez. |

## Test ve gerçek HTTP kanıtı

```bash
docker build -t b3-kurgu araclar/kurgu
docker run --rm --init --network none --user 1000:1000 --cpus 2 --memory 4g --pids-limit 256 \
 -v "$PWD/veri:/app/veri" -v "$PWD/sozlesme:/app/sozlesme:ro" b3-kurgu \
 /opt/kurgu/node_modules/.bin/vitest run --root /opt/kurgu --configLoader native --maxWorkers=1 --reporter=verbose
docker compose -p b3-kurgu -f araclar/kurgu/compose.yml exec -T kurgu node --input-type=module - < araclar/kurgu/test/http-smoke.mjs
```

configLoader=native, Vite'ın salt okunur uygulama dizinine geçici config yazmasını önler.
Vitest gerçek FFmpeg ile ağsızdır; ayar yenileme testi yalnızca test kopyasını değiştirip
geri yükler. Aynı veri klasöründe servis işiyle testi eşzamanlı çalıştırmayın.

HTTP betiği resmî isteğin medya/efekt/zaman/metin alanlarını korur; bu turun
çalıştırma klasörü `B3_CALISTIRMA_KLASORU`, kanıt hedefi `B3_KANIT_KLASORU` ile
ayrılabilir. Girdileri bayt eşit hazırlar, kaynak hash'lerini kaydeder. Yeni kanıtlar
`veri/b3-kanit/lider-denetimi/` altında; önceki kanıtlar üzerine yazılmadı.
PowerShell kabulü: `./araclar/kurgu/test/http-kabul.ps1`; Compose assertionı:
`./araclar/kurgu/test/compose-dogrula.ps1`. Varsayılan port **8105:8000** korunur.

Yeni resmî video 2 CPU ile **8,142 sn**'de üretildi: 1080×1920, CFR30,
490 kare/16,334 sn, H.264/yuv420p, AAC48k, faststart, 2.940.980 B.
48 kHz PCM korelasyonu **0,999994283934**, decoded süre farkı **0 sn**,
ölçülen en iyi kayma **0 ms**. Bunlar sayısal ses ölçümüdür. Yeni videonun
kulakla insan kontrolü ayrıca **kullanıcı beyanıyla geçti**: kullanıcı bu sohbette
baştan sona dinlediğini ve sorun duymadığını bildirdi. Beyan bu MP4'ün SHA-256'sıyla
`veri/b3-kanit/lider-denetimi/insan-kontrolu.json` içinde ilişkilendirildi.
Liderin Instagram kabulü ayrıca açıktır.

Yeni inceleme kopyası: `veri/b3-kanit/lider-denetimi/http/son-video.mp4` ve
`son-video.json`; asıl yeni çalışma çıktısı
`veri/calistirmalar/2026-12-03-93/son-video.mp4` ve `son-video.json`.
[Gerçek test sonuçları ve kabul matrisi](TEST-SONUCLARI.md).

## Lisanslar ve birincil kaynaklar

Node.js, Fastify, Ajv/ajv-formats ve Vitest MIT; TypeScript Apache-2.0.
FFmpeg/libx264 Debian yapılandırmasının GPL ve bağlı kütüphane koşulları;
Pillow'un HPND lisansı ve Montserrat SIL OFL 1.1 bildirimleri imajda korunur.
Python, resmî sözleşme doğrulayıcısı ve font metrikleri için kullanılır;
kurgu ve filtre planı TypeScript'tir. Başka bileşenin koduna/imajına çalışma zamanı
bağımlılığı yoktur. Node tabanı/npm önbelleği yeniden kullanılır; Chromium/CUDA/model indirilmez.

[FFmpeg xfade](https://ffmpeg.org/ffmpeg-filters.html#xfade),
[zoompan](https://ffmpeg.org/ffmpeg-filters.html#zoompan),
[drawtext](https://ffmpeg.org/ffmpeg-filters.html#drawtext),
[MP4 faststart](https://ffmpeg.org/ffmpeg-formats.html#mov_002c-mp4_002c-ismv),
[Montserrat](https://github.com/JulietaUla/Montserrat).
Ağ/disk ölçümleri, ilk başarısız deneyler ve sınırlamalar test raporundadır.
