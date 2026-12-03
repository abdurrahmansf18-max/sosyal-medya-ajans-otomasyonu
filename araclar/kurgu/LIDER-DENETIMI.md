# B3 — Lider denetimi düzeltmeleri (Issue #13)

3 Aralık 2026, Türkiye. Fastify/FIFO → özel snapshot/geçici dizin → FFmpeg →
ffprobe/atomik MP4/JSON mimarisi ve mevcut kodlama kalitesi korunmuştur.

## Sonuç ve ön kontrol

| Koşu | Sonuç | Ortam/süre |
|---|---|---|
| Değişiklik öncesi paket | **44/44**, çıkış 0 | Docker, ağsız, 2 CPU, 71,44 sn |
| İlk güncel tam paket | **60/60**, çıkış 0 | Docker, ağsız, 2 CPU, 99,30 sn |
| Güçlendirilmiş son tam paket | **60/60**, çıkış 0 | Docker, ağsız, 2 CPU, **98,08 sn** |
| Güncel main ile yeni denetim regresyonları | **16/16**, çıkış 0 | Ayrı main sözleşme kopyası, 2 CPU, 28,65 sn |
| Ortak doğrulama | **0** | Dal ve güncel main; main'in yeni n8n örnekleri dahil |
| Gerçek Compose/TCP/HTTP resmî üretim | **Geçti**, çıkış 0 | **2 CPU, 8,142 sn**, 43 gözlenen ilerleme değeri |
| Yeni videonun kulakla kontrolü | **Kullanıcı beyanıyla geçti** | Bu sohbette baştan sona dinlediğini, sorun duymadığını bildirdi |
| Lider Instagram kabulü | **Bekliyor** | Yayın/API çağrısı yapılmadı |

Önceki 44 test korunmuş, 16 yeni regresyon eklenmiştir. Tekrar koşular test
sayısına eklenmez. Başarısız test **0**; kalan dış kabul liderin Instagram testidir.

Dal `issue-13-kurgu`; başlangıç/son HEAD ve uzak issue dalı
`9308732f007bddb0ac462d65bd9ca55115cb56ad`. İlk commit/push zaten yapılmıştı.
`git fetch origin` sonrası origin/main
`d4c153cde05497d83d02c24f491eb4729bddd0c0`; yapılandırılmış upstream origin/main,
main'e göre 1 ileri/5 geri. Bu turda stage/commit/push/PR/merge/rebase yapılmadı.

Issue #13 ve dört yorumu, AGENTS/CLAUDE talimatları, güncel ortak sözleşme,
önceki 44 test, FFmpeg grafiği, metin/geçiş planı ve tarihsel gerçek medya kayıtları
incelendi. Kurgu istek/sonuç şemalarında main ile fark yok. Güncel main, ignored
arşiv kopyasında doğrulandı; ortak sözleşme çalışma dalında değiştirilmedi.
Main referansına sadece B3 Compose uygulandı; `.env`, güvenli `.env.example`
kopyasıdır. Diğer worktree'lere veya bileşenlere dokunulmadı.

## Lider bulguları

| Bulgu | Kök neden | Düzeltme | Regresyon testi | Gerçek sonuç | Kalan engel |
|---|---|---|---|---|---|
| Üretimde veri/b3-kanit büyüyor | compose.ts her işte plan, filtre, ffprobe, log ve hatalı video; app.ts süre dosyası yazıyordu | Bütün kalıcı servis kanıt yazımları kaldırıldı. İş dosyaları özel geçici dizinde temizlenir. Tanı varsayılan kapalı; yalnız açık test çağrısı bellekte sınırlı plan/metaveri alabilir | `audit.test.ts`: varsayılan tanı kapalı; `normal-http.mjs`: sıfırdan gerçek HTTP başarı ve hata | Başarı ve DOSYA_BULUNAMADI hatasından sonra **b3_kanit_var=false**. Kalıcı kanıtı testler yazıyor | Yok |
| Sabit 8 CPU taşınabilir değil | Compose cpus:8 ve README --cpus 8 | Varsayılanda CPU limiti kaldırıldı; README 2 CPU test komutları; isteğe bağlı kota ayrı override | `compose-dogrula.ps1`, `http-kabul.ps1`, gerçek --cpus 2 Vitest | Dal ve main Compose geçti; **NanoCpus=2000000000**, port **8105:8000**, gorsel-uret ile çakışma yok | Fiziksel host 16 çekirdek; 2 CPU testi gerçek kota sınırıdır |
| Sıfır/kısa kelime işi düşürüyor | bitis<=baslangic veya ceil kare sınırları aynı ise metin planı FFmpeg'den önce hata veriyordu | Ters zaman hatası korunur; sıfır/görünmeyen aralık atlanır. Örnekleme karesi olan kısa kelime yalnız o aralıkta görünür; başka zaman kaydırılmaz | 0/1/10/20 ms, tam 1/30 sn; ardışık kısa kelimeler, kare başındaki kısa kelime, normal sözcük; gerçek FFmpeg/son-video şeması | Hepsi geçti; 3 sn/90 kare test videoları uzamadı, Türkçe/sıra/grup sınırı korundu | Görünür kareye rastlamayan sözcük çizilmez; belgelendi |
| Video sonunu aşan ekran yazısı işi düşürüyor | Metin planı bitiş>video süresini doğrudan hata sayıyordu | Son kareye kırpma; tam sonda/dışarıda/boş olay atlama; ters zaman ve kaynak sınırı korunur | 2,5–5 sn; 3–4; 4–5; normal 0,5–1; sıfır 1–1. Gerçek FFmpeg/ffprobe ve beyaz yazı pikseli assertionı | Çıktılar **3,000 sn**, 90 kare; normal/kırpılan yazı görünür; boş filtre aralığı yok | Yok |
| Solmada klip başa sarıyor | Sonsuz -stream_loop -1, nominal parçanın üstüne eklenen 12 fade karesini de yeni döngüyle dolduruyordu | Yalnız nominal süreyi dolduran sonlu loop. Ek solma payında kalan gerçek kaynak kareleri, EOF sonrası yalnız son kare tutma; offset/PTS/toplam süre değişmedi | `fade_kanit.py` + iki gerçek hareketli kaynak: kaynak EOF=3 sn ve kaynak=4 sn. Ön/iç/son 8 çıktı karesi beklenen kaynak frame/blend ile karşılaştırılır | **90/90** ve **120/120** benzersiz kaynak kareleri; max RGB hataları **2,50 / 1,75 ≤6**, blend=true; normal kısa klip loop testi de geçti | Kaynak EOF'unda yalnız geçiş payında son kare tutulması seçilen davranıştır |
| Eski teslim/dokümantasyon | Commit öncesi ve kalıcı servis tanısı anlatımı güncel görünüyordu | 9308732/push, güncel/tarihsel ayrımı, normalizasyon/CPU/tanı/fade ve bu rapor | Belgeler gerçek çıktılarla karşılaştırıldı; eski kanıtlar ayrı kaldı | README/TEST-SONUCLARI güncel; eski başarısız deneyler silinmedi | Bağımsız inceleme ve lider Instagram kabulü |

## Zaman normalizasyonu

Kelime olayı `[ceil(başlangıç×30), ceil(bitiş×30))` karelerine karşılık gelir;
hesapta mevcut küçük sınır toleransı korunur. Bitiş başlangıçtan önceyse hata;
eşitse olay görünmez ve atlanır. Başlangıcı 0,101 sn olan 1/10/20 ms kelimeler
hiçbir örnekleme anı içermediği için atlanır. 0,100–0,101 sn kelime ise 3. karede
görünür. Tam bir kare süresi normal işlenir. Başka kelime zamanı, ses veya video
süresi değiştirilmez. Atlanan kelime görünür grubun kapasitesini tüketmez.

Varsayılan/resmî altyazı limiti **3** olarak kaldı; ortak şemadaki 1–6 seçimi ve
önceki dinamik limit testleri korunur. Sözcük sırası/Türkçe metin değiştirilmez;
sırasız/ters zaman/tek sözcük/kaynak sınırı ihlalleri hâlâ açık hata üretir.

Ekran yazısı gerçek `toplam_kare` ile kesiştirilir. 3 sn testte 2,5–5 sn yazı
`[75,90)` olur; 3–4 ve 4–5 sn yazılar atlanır. Normal 0,5–1 sn aralığı
`[15,30)` kalır. Yazı için toplam video/ses süresi büyütülmez.

Tanı varsayılan kapalıdır. `kurgu` fonksiyonunun yalnız kontrollü doğrudan test
çağrısındaki dördüncü `{tani:true}` parametresi plan/metin/grafik/metaveriyi
bellekte döndürür. HTTP şeması genişletilmedi ve üretim çağrısı bu seçeneği açmaz.
Kalıcı log veya hatalı çıktı kopyası servis tarafından tutulmaz; geçici dosyalar
iş sonunda başarı/hata durumunda temizlenir.

## Gerçek fade sürekliliği

Nominal sınırlar ve xfade offsetleri korunur: resmî örnekte **0/5/10 sn**;
solmalar **5–5,4** ve **10–10,4 sn**. Toplam **490 kare** ve anlatım PTS'si değişmez.
Kısa kaynağı nominal parçada doldurmak için gereken loop sayısı
`max(0, ceil((nominal_kare/30 - 1e-7)/kaynak_süresi)-1)`.
Solma için fazladan loop açılmaz. Kaynakta devam karesi varsa sırayla alınır;
EOF olursa `tpad=stop_mode=clone:stop=-1` son kareyi tutar, sonraki trim çıkışı
istenen karede sınırlar. Normal parça boyunca loop davranışı korunur; ayrı gerçek
kısa-video testi aynı fazı ve farklı faz hareketini yeniden doğruladı.

Sentetik kaynak A kırmızı, B mavi renk rampası ve her karede yer değiştiren beyaz
işaret içerir. Kaynakların her karesi framemd5 ile ayrı doğrulandı:

| Deney | Kaynak A / benzersiz | Kaynak B / benzersiz | En büyük RGB kanal hatası | Gerçek blend |
|---|---:|---:|---:|---|
| A, nominal sınırda EOF (3 sn) | 90 / 90 | 90 / 90 | **2,50** | Evet |
| A, fade boyunca devam ediyor (4 sn) | 120 / 120 | 90 / 90 | **1,75** | Evet |

Her deneyde çıktı kareleri **87,89,90,93,96,99,102,105** çıkarıldı. Blend katsayısı
`clamp((çıktı_kare-90)/12,0,1)`; beklenen RGB, gerçek decode edilmiş kaynak
karelerinin bu katsayıyla karışımıdır. H.264/renk dönüşümü için önceden belirlenen
tolerans **6/255**, eşik gevşetilmedi. 3,2 sn/96. karede:

- Kaynak 3 sn ise A **89. kare** + B **6. kare**, %50 karışım. A'nın 0/6. karesine
  geri dönüş kabul edilmez. Ölçülen merkez RGB `[67,0,25]`, beklenen `[69,0,26.5]`.
- Kaynak 4 sn ise A **96. kare** + B **6. kare**; kaynak zamanı ilerler. Ölçülen
  `[71,0,26]`, beklenen `[72.5,0,26.5]`.
- Fade sonunda 102. kare B'nin **12. karesi**, 105. kare **15. karesi** olarak
  devam eder; kaynak başlangıcına reset yoktur. Her iki çıktı **6,000 sn** kaldı.

Kaynak MP4/framemd5, kaynak/çıktı PNG'leri ve bütün sayısal assertion sonuçları
`final-test/b3-kanit/denetim/fade-{3,4}/` altında. Bu yalnız filtre metni kontrolü değildir.
Resmî videodaki iki ayrı blend karesi de gerçekten incelendi.

## Yeni resmî çıktı, ses ve görsel kabul

| Ölçüm | Gerçek sonuç |
|---|---|
| Video | **1080×1920, CFR 30/1, H.264/yuv420p** |
| Gerçek paket PTS'leri | **490**, 0…16,3 sn; her PTS i/30 |
| Süre | Video akışı **16,333333 sn**, MP4 **16,334 sn** |
| Ses | **AAC, 48000 Hz**, akış süresi **16,320000 sn** |
| Dosya boyutu | **2.940.980 B**, ≤314.572.800 B |
| Faststart | **moov=32**, **mdat=19373** bayt; moov önce |
| Video–anlatım süre farkı | **0,014 sn**, ≤0,5 sn |
| Gerçek 2 CPU HTTP üretimi | **8,142 sn**, ≤120 sn; 43 gözlenen ilerleme değeri |
| 48 kHz decoded PCM | Kaynak/çıktı **783360/783360 örnek**, **16,32/16,32 sn**, fark **0 sn** |
| Tam bant korelasyon | **0,9999942839338124** |
| Doğrudan SNR | **49,33083596498815 dB** |
| 8 kHz lag analizi | **0 ms** en iyi kayma; korelasyon **0,9999962179148286**, 1 sn blok minimumu **0,999984247089021** |
| Zoom, 11–15,5 sn | Turuncu bant **611→662 px**, oran **1,0834697** |

Gerçek HTTP işi `is-caa238d7-cab1-4ed6-ab3a-799f770b32ee`, UTC
11:49:42.771–11:49:50.913 (Türkiye **14:49:42–14:49:50**).
Sayısal ses analizi insan dinlemesi değildir; decoded PCM'nin tamamının süresi,
korelasyonu ve blokları kontrol edildi. Sesin kesilmemesi/≤100 ms kayma koşulları geçti.

Yeni kareler ve kelime paneli gerçekten incelendi:

- **2 sn:** robot sahnesi ve “Milimetrenin onda biri!”; üst ekran yazısı ile alt
  altyazı ayrı bölgelerde, çerçeve dolu.
- **7 sn:** dişliler ve “Oran: dörde bir”; üst/alt metin çakışmıyor.
- **11 sn:** ekran yazısı yok; 15,5 sn ile karşılaştırmada görsel zoom mevcut.
- **1,6 sn milimetrenin**, **7,5 sn dört**, **14,3 sn güçlü** doğru karelerde;
  Türkçe glifler ve en çok üç kelime kuralı korunur.
- **5,2 / 10,2 sn:** iki ayrı sahne çiftinin karışımı görüldü.

## Yeni video için insan kontrolü

Kullanıcı bu sohbette yeni videonun sesini baştan sona dinleme sorusuna
**“Dinledim, sorun duymadım”** yanıtını verdi. Bu nedenle insan sesli kontrolü
**kullanıcı beyanıyla geçti**. Önceki teslimin incelenmesi bu yeni kabulün yerine
kullanılmadı. Beyan, dosya ve SHA-256 `insan-kontrolu.json` ile ilişkilendirildi:

`0d20b1bbca8cf38e3bcab96858bba8cd298284ed5425ed9b3fac08e3a54a191d`

Sayısal ölçüm JSON'larındaki `dinleme_yapildi:false` değiştirilmedi; bu betiklerin
insan kontrolü yapmadığını belirtir. Sonraki kullanıcı beyanı ayrı kayıtlıdır.
İnceleme sonrası bu HTTP MP4 yeniden üretilmedi/değiştirilmedi; hash aynı kaldı.

Yeni final dosyanın tam yolu:

`C:\Users\ASUS\Desktop\projects\SosyalMedyaAjans\B3-Kurgu\veri\b3-kanit\lider-denetimi\http\son-video.mp4`

JSON aynı dizinde `son-video.json`. Asıl yeni çalışma çıktısı ayrıca
`veri/calistirmalar/2026-12-03-93/son-video.mp4` ve `son-video.json`.
Liderin gerçek **Instagram kabulü açık**; yayın/hesap çağrısı yapılmadı.

## Gerçek komutlar ve çıktılar

Komutlar B3 depo kökünde PowerShell'de, Node/FFmpeg/Python Docker içinde çalıştı.

```powershell
# Değişiklik öncesi, eski imaj ve ayrı veri bind'ı
docker run --rm --init --network none --cpus 2 --memory 4g --pids-limit 256 --user 1000:1000 -e HOME=/tmp -v "${PWD}/veri/b3-kanit/lider-denetimi/baslangic:/app/veri" -v "${PWD}/sozlesme:/app/sozlesme:ro" b3-kurgu /opt/kurgu/node_modules/.bin/vitest run --root /opt/kurgu --configLoader native --maxWorkers=1 --reporter=verbose
# 44 passed (44); Duration 71.44s; çıkış 0

docker build -t b3-kurgu araclar/kurgu
# tsc/build 0; npm/apt/pip katmanları CACHED
docker run --rm --init --network none --cpus 2 --memory 4g --pids-limit 256 --user 1000:1000 -e HOME=/tmp -v "${PWD}/veri/b3-kanit/lider-denetimi/final-test:/app/veri" -v "${PWD}/sozlesme:/app/sozlesme:ro" b3-kurgu /opt/kurgu/node_modules/.bin/vitest run --root /opt/kurgu --configLoader native --maxWorkers=1 --reporter=verbose
# Test Files 2 passed (2); Tests 60 passed (60); Duration 98.08s; çıkış 0

./araclar/kurgu/test/compose-dogrula.ps1
# GEÇTİ: sabit CPU limiti yok; kurgu 8105:8000, /app, ortak ağ;
# gorsel-uret port çakışması yok.
./araclar/kurgu/test/http-kabul.ps1
# Healthy; NanoCpus 2000000000; 8.142 sn, 43 ilerleme, sema_exit 0
# Kare/zoom + 8 kHz lag + 48 kHz tam bant PCM ölçümleri 0
```

HTTP test betiği bu tur için yalnız çalıştırma/kanıt hedefini değiştirir; resmî
medya/efekt/metin/süre alanları aynıdır. `B3_CALISTIRMA_KLASORU` ve
`B3_KANIT_KLASORU` **test betiğinin** seçenekleridir. Üretim servisi kanıt yazmaz.
Sadece testin oluşturduğu `compose-2cpu.yml` kota ekler; üretim varsayılanı sabit
CPU limiti istemez. Yeni test ayar kopyası ayrı; kök ayarlar değişmedi.

Main uyumu için aynı imajın `test/audit.test.ts` dosyası, salt okunur
`main-reference/sozlesme` ile ve ayrı `main-uyum` veri bind'ıyla çalıştırıldı:
**16 passed**, çıkış 0. İlgili kurgu şemalarında main farkı yok. Ana Compose da
referans kopyanın kökünde B3 Compose uygulanarak doğrulandı. Tam doğrulama:

```powershell
docker run --rm --network none --user 1000:1000 -v "${PWD}/veri/b3-kanit/lider-denetimi/main-reference/sozlesme:/app/sozlesme:ro" b3-kurgu /opt/validator/bin/python sozlesme/dogrula.py
# SONUÇ: geçerli; çıkış 0
```

Gerçek medya regresyonları `ffprobe -show_streams -show_format`, bütün PTS'ler,
MP4 kutu taraması, `ffmpeg -f framemd5`, frame `select` ve decoded PCM üzerinde
çalışır. Ağır paket/model/GPU imajı veya ücretli hizmet kullanılmadı.

## Değişen dosyalar ve Git kapsamı

Yalnız `araclar/kurgu/` altında **16 dosya**, 10 tracked değişiklik ve 6 yeni
untracked dosya; staged boş:

- `src/app.ts`, `src/compose.ts`, `src/timeline.ts`; `compose.yml`.
- `test/service.test.ts`, `test/http-smoke.mjs`, `test/kanit.py`, `test/ses_48k.py`.
- Yeni `test/audit.test.ts`, `test/fade_kanit.py`, `test/normal-http.mjs`,
  `test/compose-dogrula.ps1`, `test/http-kabul.ps1`.
- `README.md`, `TEST-SONUCLARI.md`; yeni `LIDER-DENETIMI.md`.

Ortak sözleşme/resmî örnekler, diğer bileşenler, kök Compose/ayarlar/.env.example
değiştirilmedi. Yeni medya/kanıtlar ignored veri altındadır; önceki teslim kanıtları
silinmedi/üzerine yazılmadı. Git staged/unstaged/untracked kapsamı ve gerçek sır
tarama sonuçları `git-denetimi.json` içindedir: **16 dosya, staged 0, kapsam
dışı 0, korunan yollar diff'i boş, kaynak/kanıt gerçek sır eşleşmesi 0/0,
git diff --check 0**. `.env` tracked değil; kanıt dizini ignored.
Son sağlık **HTTP 200/mod=yok**; servis **NanoCpus=2000000000,
ReadonlyRootfs=true, User=1000:1000** ile çalışıyor. Commit/push/PR yapılmadı.

## PR'a eklenecek gerçek kanıtlar

Yollar B3 depo köküne göredir. `veri/` Git'e alınmaz; arşiv main-reference/ZIP
yalnız uyum kontrolü içindir, PR'a eklenmesi gerekmez.

| Kanıt | Yol |
|---|---|
| Eski 44 test | `veri/b3-kanit/lider-denetimi/baslangic-vitest.txt` |
| Son 60 test | `veri/b3-kanit/lider-denetimi/vitest-final.txt` |
| İlk güncel 60 test | `veri/b3-kanit/lider-denetimi/vitest.txt` |
| Main uyumu / tam sözleşme | `veri/b3-kanit/lider-denetimi/main-uyum-vitest.txt`, `main-sozlesme.txt`, `compose-main.txt` |
| Yeni final MP4 / JSON | `veri/b3-kanit/lider-denetimi/http/son-video.mp4`, `http/son-video.json` |
| Asıl yeni çalışma çıktısı | `veri/calistirmalar/2026-12-03-93/son-video.mp4`, `son-video.json` |
| Resmî kareler | `veri/b3-kanit/lider-denetimi/http/kareler/2.png`, `7.png`, `11.png`, `15-5.png`, `gecis-1.png`, `gecis-2.png` |
| Türkçe ve kelime kabulü | Aynı kareler dizininde `kelime-paneli.png`, `milimetrenin.png`, `dort.png`, `guclu.png`, `disliyi.png`, `hassaslikla.png`, `yerlestiriyor.png`, `Sirri.png`, `kucuk.png` |
| Ses ölçümleri / PCM | `http/ses-48k-karsilastirma.json`, `ses-referans-48k.wav`, `ses-cikti-48k.wav`, `ses-karsilastirma.json`, `yakinlastirma.json` (hepsi lider-denetimi/http altında) |
| İnsan beyanı / hash | `veri/b3-kanit/lider-denetimi/insan-kontrolu.json` |
| API/ffprobe/CFR/faststart | `veri/b3-kanit/lider-denetimi/http/http-*.json`, `ffprobe.json`, `cfr.json`, `faststart.json`, `zaman-plani.json`, `metin-plani.json` |
| Kaynak zaman sürekliliği | `veri/b3-kanit/lider-denetimi/final-test/b3-kanit/denetim/fade-3/` ve `fade-4/`: kaynak MP4/framemd5, kaynak/çıktı PNG ve `sureklilik.json` |
| Kısa kelime / ekran / tanı kapalı | Aynı `denetim/` dizininde `kelime-*.mp4/json`, `ardisik-kisa.mp4/json`, `ekran-*.mp4/json`, `tani-kapali.json` |
| Varsayılan gerçek HTTP kanıt yazmaz | Aynı `denetim/normal-http.json` |
| Compose/kota/build/Git | `veri/b3-kanit/lider-denetimi/compose.txt`, `cpu-2.json`, `build-final.txt`, `git-denetimi.json` |

## Kalan sınırlamalar

Liderin Instagram kabulü açık. İnsan dinlemesi bu yeni MP4 için kullanıcı
beyanıyla tamamlandı; otomatik analiz insan dinlemesi yerine kullanılmadı.
Kare ızgarası 1/30 sn olduğundan görünür örnekleme anı olmayan kısa kelime
çizilmez. Kaynak EOF'unda solma payında son kare tutulur; hareket uydurulmaz.
İki çıktı dosyasının atomik yazımı tek transaction değildir. İş geçmişi bellektedir;
restart'ta kaybolur. Önceki başarısız deneyler tarihsel raporda korunmuştur.

## PR açıklaması taslağı — gönderilmedi

### İlgili issue

Closes #13

### Ne yapıldı

Kurgu servisi artık kalıcı b3-kanit dosyası yazmıyor; açık test tanısı yalnız
bellekte. Sabit 8 CPU zorunluluğu kaldırıldı, port 8105 korundu. Sıfır/kısa
kelimeler kare ızgarasında görünürlüklerine göre işleniyor; ekran yazıları video
sonuna kırpılıyor. Solmada kaynak başına dönmeye neden olan sonsuz döngü yerine
nominal süreyi dolduran sonlu loop ve EOF'ta son kare tutma uygulanıyor.

### Kabul ölçütleri

- [x] Önceki 44 ve yeni 16 test: Docker 2 CPU, 60/60; eski 44/44 ayrıca geçti.
- [x] Gerçek HTTP başarı/hata sonrasında varsayılan servis b3-kanit oluşturmaz.
- [x] Sıfır/1/10/20 ms, tam kare ve ardışık kısa kelimeler; normal zaman/sıra/Türkçe/üç kelime kuralı korunur.
- [x] Ekran yazısı kırpma/dışarıda atlama; çıktı süresi uzamaz.
- [x] Gerçek hareketli sentetik kaynaklarda her kare benzersiz; fade ön/iç/son kaynak sırası ve blend assertionları geçti.
- [x] Normal loop, iki resmî fade, zoom, istenen sahne/metin/kareler ve üst-alt bölge kabulü.
- [x] 1080×1920/CFR30/H.264/yuv420p/AAC48k/faststart/490 kare/16,334 sn/2.940.980 B.
- [x] 2 CPU üretim 8,142 sn; decoded PCM süre farkı 0 sn, korelasyon 0,999994, ölçülen kayma 0 ms.
- [x] Yeni final videonun baştan sona sesli insan kontrolü: kullanıcı “Dinledim, sorun duymadım” dedi; dosya SHA-256'sına bağlı kayıt mevcut.
- [x] Ortak doğrulama 0 ve güncel main sözleşme/Compose uyumu.
- [ ] Lider Instagram kabulü: liderin instagram-yayinla testini bekliyor.

### Kanıtlar

- Çıktı dosyaları: yukarıdaki yeni MP4/JSON, kareler, kaynak/çıktı fade kanıtları ve PCM ölçümleri.
- Çalıştırılan test komutu: yukarıdaki Docker/Vitest/Compose komutları; tüm testler 2 CPU.
- Test sonucu: 44/44 başlangıç, 60/60 güncel; main denetim tekrarı 16/16;
  sözleşme 0. İnsan kontrolü kullanıcı beyanıyla tamamlandı; Instagram açık.

### Kontrol listesi

- [x] Gizli bilgi veya kişisel veri eklenmedi.
- [x] Ücretli araç kullanılmadı.
- [x] Çıktılar sozlesme/ şemalarına uyuyor; ortak sözleşme ve resmî örnekler değiştirilmedi.

Bağımsız inceleme taslağıdır. Bu turda commit/push/PR yapılmadı.
