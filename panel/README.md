# panel — yönetim ve onay paneli

Kullanıcının ve ekibin sistemi tek ekrandan yönettiği web paneli: çalıştırma başlatma, ajanları canlı izleme, videoyu izleyip **onaylama / reddetme**, geçmiş ve ayarlar. Next.js 16 (App Router) + Tailwind CSS 4 + TypeScript; testler Vitest. Arayüz Türkçedir (fontlar: Inter, Space Grotesk ve Sora. Üçü de OFL-1.1 lisanslıdır ve Türkçe harfleri içerir).

Panel giriş sistemi içermez; bu yüzden portu yalnızca yerel bilgisayara açıktır: **http://127.0.0.1:3000**. Önüne bir tünel veya geçici paylaşım linki konursa panel bunu adresin adından anlar (`src/lib/yerel.ts`): Claude hesabı o linkten değiştirilemez, yalnızca bu bilgisayarda çalışan bağlantılar (n8n editörü) gizlenir, canlı akışlar SSE yerine uzun yoklamayla gelir. Böyle bir linki bilen herkes paneli parolasız kullanır; videoları onaylayıp paylaşabilir.

## Başlatma

Depo kökünden (`veri/` kurulumda oluşturulur: `mkdir -p veri`):

```bash
docker compose up -d --build panel        # http://127.0.0.1:3000
```

Çalıştırıcının adresi `ayarlar.json` → `servisler.orkestrator`'dır (gerçek sistemde `http://orkestrator:8000`).

## Test (sahte çalıştırıcıyla)

```bash
# 1) Test verisini kur (var olan veri/calistirmalar, veri/onay-listesi.json silinmez, veri/yedek/<zaman>/ altına taşınır)
docker compose run --rm --no-deps panel node /opt/panel/betikler/test-verisi-kur.mjs

# 2) Paneli test ayar kopyasıyla ve sahte çalıştırıcıyla başlat (kökteki ayarlar.json değişmez)
AYARLAR_DOSYASI=/app/veri/ayarlar.test.json docker compose --profile test up -d --build panel sahte-calistirici

# 3) Otomatik testler (Vitest, Docker içinde)
docker compose run --rm --no-deps -w /opt/panel panel npm test
```

Test verisi (`betikler/test-verisi-kur.mjs`):

| Kaynak | Hedef |
|---|---|
| `sozlesme/ornekler/onay-listesi.json` | `veri/onay-listesi.json` (beş video: `bekliyor`, `onaylandi`, `reddedildi`, `yayinlandi`, `yayin_hatasi`) |
| `sozlesme/ornekler/calistirma/2026-12-04-1/` | `veri/calistirmalar/2026-12-04-1/` (`onay_bekliyor`, sekiz adım, `son-video.mp4`) |
| `panel/ornek-veri/calistirmalar/` | `2026-12-04-3` (`calisiyor`), `2026-12-03-1` (`hata`), `2026-11-28-2` (yayın), `2026-11-30-2` (analiz) |
| `sozlesme/ornekler/ayarlar.json` + `servisler.orkestrator: http://sahte-calistirici:8000` | `veri/ayarlar.test.json` |

Örnek onay listesindeki `2026-11-27-1` … `2026-11-30-1` çalıştırmalarının klasörleri yoktur; panel çökmez, "Video bulunamadı" uyarısı gösterir.

Ayarlar ekranı test için olan `sahte` değerini ve seslendirme aracının desteklemediği `cevrimdisi` değerini listelemez (`src/lib/ayarlar.ts`). Araçları sahte modda denemek için değer test ayar dosyasına yazılır; dosyada kayıtlıysa panelden başka bir ayar kaydedilince korunur.

### Sahte çalıştırıcı (yalnızca test)

`sahte-calistirici/sunucu.ts` — gerçek orkestratör çalıştırıcısının **yerine geçmez**. Compose'da `test` profilindedir (normal `docker compose up` ile başlamaz); servis adı `sahte-calistirici` (sözleşme: `orkestrator` olamaz), Docker ağında `http://sahte-calistirici:8000`, ana bilgisayarda `127.0.0.1:8190`.

- `sozlesme/README.md` → "Panel ↔ orkestratör çalıştırıcısı"ndaki uç noktalar: `POST /calistir` (gövde `calistir-istegi` şemasıyla doğrulanır; uymazsa 422 `GECERSIZ_ISTEK`; yanıt 202 `calistir-yaniti`, `sira` ile), `GET /calistirmalar`, `GET /calistirmalar/{id}` (yoksa 404 `CALISTIRMA_BULUNAMADI`), `GET /calistirmalar/{id}/olaylar` (SSE: `data: <olay>`, geçmiş olaylar baştan, `tur: bitis` sonrası kapanır), `POST /calistirmalar/{id}/iptal`, `GET /kuyruk`.
- Gerçek çalıştırıcı gibi sıra tutar: üretim (içerik + analiz) ve yayın şeritlerinde aynı anda tek iş yürür, sonrakiler `sirada` bekler. Sıra yalnızca bu sürecin başlattığı işleri kapsar; test verisindeki hazır `calisiyor` kayıtları sıraya girmez.
- Aldığı her `POST /calistir` gövdesini **`veri/sahte-calistirici/istekler.jsonl`** dosyasına yazar (testte doğrulamak için).
- Yeni çalıştırma için `veri/calistirmalar/<YYYY-AA-GG-n>/` açar ve adımları `SAHTE_OLAY_SN` (varsayılan 1 sn) aralıklarla ilerleterek olay yazar; onay listesine video eklemez.
- Salt okunur `GET /alanlar` (kısa Bilim kartı + varsa `veri/alanlar.json`) ve `GET /kaynaklar` (varsa `veri/hafiza/kaynaklar/kaynaklar.json`); taslak kararı, kaynak ekleme ve kaldırma yoktur.
- `SAHTE_CLAUDE_SINIRI_DK=N` verilirse ilk içerik çalıştırması ilk adımında Claude kullanım sınırına takılır (`CLAUDE_SINIRI`): üretim sırası N dakika bekler ve iş bir kez yeniden deneme olarak sıranın başına girer (gerçek çalıştırıcı gibi; panelin bu görünümlerini denemek için).
- `GET /claude-kota`, varsa `veri/claude-kota.json`'ı döner (yoksa boş). Gerçek çalıştırıcı bu dosyayı Claude'un akışından yazar; "Claude kullanımı" kartını denemek için dosya elle konur.

## Ekranlar

| Ekran | Yol | İçerik |
|---|---|---|
| Özet | `/` | Süren üretim (halka, adımlar) ve altında **Sıradaki işler** (ilk üçü, **Sırayı gör**); üretim sürerken de **Sıraya video ekle** ile yeni video sıraya alınır. Videolar (önce onay bekleyenler; Gözlemevi'nde ortadaki kapaklar, Sahne'de büyük görüntü ve altında film şeridi), analiz ajanının sıradaki konu önerisi ve **Bu konuyla üret** (bir iş sürüyorsa **Bu konuyu sıraya ekle**), bugünün üretimleri (sıradakiler "Sırada"), **Claude kullanımı**: aboneliğin 5 saatlik ve haftalık penceresinde kalan pay, kullanılan pay ve yenilenme saati, en son ne zaman okunduğu (Gözlemevi'nde sağ sütunda, Sahne'de en altta iki çubuk yan yana; `ekran/claude-kullanimi.png`, `ekran/claude-kullanimi-sahne.png`, `ekran/claude-kullanimi-telefon.png`, bütün paletlerde `ekran/claude-kullanimi-paletler.png`). Bilgi Claude çalışırken gelir; 15 dakikadan eskiyse "Eski bilgi" yazar ve değerler "en çok … kaldı / en az … kullanıldı" diye soluk gösterilir, yenilenme saati geçen pencere "Yenilendi", dolu pencere "Doldu, HH:MM'de açılır" olur (`ekran/claude-kullanimi-durumlar.png`). Hesap bilgisi gösterilmez. Çalışmayan servis varsa üstte tek satırlık uyarı çıkar. Onay burada verilmez; **İncele ve onayla** Onay ekranını açar. |
| Canlı Akış | `/canli` | Üç gösterim, üstteki seçiciyle: **Sistem** (ajanlar ve araçlar Şef'in çevresinde bir yörüngede; işi veren düğümden çalışan düğüme hareketli ışın gider), **n8n** (çalışan akışın gerçek kutuları ve bağları) ve **Model** (sahneyi üreten modelin parçaları). Sırada iş varsa durum satırının yanında **Sırada N iş** etiketi çıkar (dokununca sırayı açar); Canlı Akış yalnızca gerçekten yürüyen işi izler. Ayrıntısı aşağıda. |
| Onay | `/onay` | Yalnızca `bekliyor` videolar: 9:16 video oynatıcı, isteğe bağlı "Instagram'da nasıl görünür?" rehberi, başlık, Instagram açıklaması, etiketler, karar veren (`kullanici`, `lider-test`, diğer) ve isteğe bağlı not ile "Onayla" / "Reddet". Onaylanan video otomatik olarak yayına alınır; paylaşım zamanlaması açıksa sırasına girer. **Bilgilerin kaynağı**: videodaki bilgilerin nereden geldiği (konu ajanının kaynak notu; sizin verdiğiniz kaynak, site bağlantısı veya genel bilgi). **Kalite kontrolü**: otomatik denetimin sonucu (görüntüde şerit, boş kare veya sıçrama var mı; anlaşılan kelime oranı) ve şefin sahne sahne incelemesinin notu; yalnızca kontrolden geçen video bu ekrana gelir, kalite kontrolünden önce üretilmiş videoda bunu belirten bir satır görünür (`sozlesme/README.md` → "Kalite denetimi"). Bilim dışındaki içerik alanının videosunda alanın adı görünür; alan bir hesaba bağlı değilse onaylanır ama paylaşılmaz (`ekran/onay-icerik-alani.png`). 8 sn'de bir otomatik yenilenir (yazarken duraklar). |
| Üretim Zamanlaması | `/ayarlar` (Paylaşım Zamanlaması'nın üstündeki kart) | Otomatik üretimi açma/kapama, her günün video saatleri, bir güne (bugün, yarın, tarih, haftanın günü) özel saatler, otomatik analizin sıklığı ve saati; bugünün videoları (başlatılan, başlatılamayan, sırada) ve sıradaki saat. Şefe söylenen saate özel ses veya model saatin yanında yazar. Ayarlar formundan ayrı kaydedilir. |
| Paylaşım Zamanlaması | `/ayarlar` (en alttaki kart) | Otomatik paylaşımı açma/kapama, haftanın günleri ve saatleri, sıradaki paylaşımlar. Ayarlar formundan ayrı kaydedilir. |
| Videolar | `/gecmis` | Kapaklı video kartları (kapağa dokununca 9:16 izleme penceresi açılır), yalnızca videosu olan durumların süzgeçleri, 12'den çok videoda arama, sayfalama (`12`/sayfa); karar veren, ret notu, Instagram bağlantısı, yayın hatası. Başlığın yanındaki kalemle başlık kartın üstünde değiştirilir (Enter kaydeder, Esc vazgeçer; en çok 120 karakter; her durumdaki videoda). Başlık yalnızca panelde ve şefin geçmiş özetinde görünür; Instagram'a giden açıklama ve etiketler değişmez (`ekran/baslik-degistir.png`, `ekran/baslik-degistir-telefon.png`). `onaylandi` için **Paylaş**, `yayin_hatasi` için **Yeniden dene**, `bekliyor` için **İncele ve onayla**. Bağlı hesabı olmayan içerik alanının videosunda Paylaş yerine "bağlı hesap yok, paylaşılmaz" yazar. |
| Analiz | `/analiz` | Toplam izlenme, erişilen kişi ve etkileşim; sıradaki video önerileri; paylaşılan videolar ve sayıları; analiz ajanının yorumu; birden çok alan varsa alanlara göre ortalama izlenme. **İzlenmeleri güncelle** analizi başlatır; video üretimi sürüyorsa analiz sıraya girer ve ekranda "Güncelleme sırada" yazar. Ajanların okuduğu `veri/analiz/` ve `veri/istatistik/` dosyalarından okunur. |
| Çalıştırmalar | `/calistirmalar` | Başlatma (Video üretimi / İzlenme analizi; video için isteğe bağlı not; bir iş sürüyorsa düğme **Sıraya ekle** olur ve başlatınca "önünde N iş var, tahmini başlama" yazar), **Üretim sırası** kartı (şu an üretilen iş ilerlemesi ve tahmini bitişiyle, altında numaralı sıradaki işler: eklenme saati, tahmini başlama, özel ayar, **Sıradan çıkar** onaylı; yayınlar için ayrı **Paylaşım sırası**; sıra boşsa yalnızca süren iş kartı; `ekran/calisma-sirasi.png`, telefonda `ekran/calisma-sirasi-telefon.png`, bütün paletlerde `ekran/calisma-sirasi-paletler.png`). Claude kullanım sınırı dolduysa sıranın başında "Claude kullanım sınırı doldu, HH:MM'de açılıyor; bir şey yapmanız gerekmez" satırı, kendiliğinden yeniden denenen işte **Yeniden deneme** etiketi ve "Başlama HH:MM (sınır açılınca)" görünür; o sırada başlatılan iş de bunu söyler (`ekran/claude-siniri.png`, `ekran/claude-siniri-telefon.png`, `ekran/claude-siniri-paletler.png`), menüde sıradaki iş sayısı, gerektiğinde tür ve "Hatalı" süzgeci, günlere göre katlanan liste (ilk üç gün açık, eskileri **Daha eski günleri göster** ile). Her satırda simge, videonun başlığı, saat, süre ve durum. Kullanıcının sıradan çıkardığı iş **İptal edildi**, yarıda durdurduğu iş **Durduruldu** görünür (gri); ikisi de arıza değildir, "Hatalı" sayısına girmez (`ekran/iptal-edildi.png`, `ekran/iptal-edildi-ayrinti.png`). Canlı Akış, seçilmedikçe hiç başlamamış işi (sırada veya sıradan çıkarılmış) açmaz; gerçekten yürümüş son işi açar. |
| Çalıştırma ayrıntısı | `/calistirmalar/{id}` | Başlık videonun adıdır; durum, tarih, süre ve ilerleme (sırada beklemişse ne kadar beklediği). İş sıradaysa sıraya alınma saati, sıradaki yeri, tahmini başlama, **Sırayı gör** ve **Sıradan çıkar** (`ekran/ayrinti-sirada.png`). Claude kullanım sınırına takılan işte nedeni sade yazar ve kendiliğinden yeniden denemeye bağlantı verir; yeniden denemede öncekine bağlantı (`ekran/claude-siniri-ayrinti.png`); Kalite kontrolünden geçmeyen işte (`KALITE_KONTROLU`) nedeni, onaya gitmemiş videonun kendisi ve **Kalite kontrolü** kartında bulunan sorunlar görünür (`ekran/kalite-kontrolu-ayrinti.png`); **Neler yapıldı?** (canlıdaki Son hareketler ile aynı), video ve metni. Adımlar, dosyalar ve ham olaylar kapalı **Teknik kayıt** bölümündedir; olaylar canlı akar (SSE) ve kaynağa ya da metne göre süzülür. |
| n8n Akışları | `/akislar` | Yönetim ekranı: özet kartları (n8n çalışıyor mu, açık akış, son 24 saatteki çalışma ve hata, şu an çalışan; çalışan varsa **Canlı izle** Canlı Akış'ın n8n gösterimini açar), **Üretim**, **Paylaşım**, **Analiz** grupları ve kapalı **Arka plan** grubu (Araç işi, Akış hatası, Sağlık kontrolü; hata varsa açık gelir). Her akış kartında sade açıklama, açık/kapalı, son beş çalışma renkli noktalarla. Karta dokununca: kim başlatır, zamanlama, son çalışmalar ve seçilen çalışmanın adımları (süresi, kaç kez çalıştığı), hata varsa sade cümleyle (teknik metni kapalı **Teknik ayrıntı**da), **n8n'de aç**. 5 sn'de bir yenilenir; süren çalışmanın adımları 3 sn'de bir. |
| Sohbet | `/sohbet` | Şefle yalın konuşma arayüzü: konuşmalar listesi, hazır örnek sorular, canlı mesaj akışı ve kalıcı oturum (`?id=<sohbet_id>`). Menüden açılınca son konuşma açılır; yenisi için "Yeni konuşma". Şefin yanıtındaki **kalın**, *eğik*, liste ve bağlantı biçimli gösterilir (`src/lib/yaziBicimi.ts`; yanıttaki HTML hiçbir zaman çalışmaz, yazı olarak görünür). Şefin yaptığı iş (değişen ayar, başlatılan video, kaydedilen öneri, hafızaya kaydedilen) yeşil satırla gösterilir; bu satırı şef değil çalıştırıcı yazar. **Mikrofon:** düğmeye bir kez basınca dinler, söylenenler canlı olarak mesaj kutusuna yazılır; yeniden basınca yazı netleşir ve imlecin olduğu yere eklenir, gönderilmeden önce düzeltilebilir. Dinlerken Esc vazgeçer, Enter bitirir. Ayrıntısı aşağıda. |
| Hafıza | `/hafiza` | Şefin hafızasının okunur hâli (salt okunur; değiştirmek için şefe söylenir: "bunu kaydet", "artık şöyle olsun", "bunu kaldır"). **Sana sorulacaklar** (doğrulanmamış veya çelişkili kayıtlar, "Sohbette cevapla"), **Geçerli hedefler** ve **Geçerli tercihler**, **Son konuşmalar** (kayıt turunda şefin yazdığı özetler), **Ekibe iletilenler**, **İşlenen konular** (alanlara göre sayı, son konular), kapalı **Not yazmadan onayladıkların** (notsuz onay satırları; tercih değildir, eski kurala göre `aktif` yazılmış olsalar da buraya ayrılır) ve kapalı **Geçmiş** (değiştirilen, kaldırılan, süresi dolan, arşivdeki kayıtlar). Her kaydın tarihi ve nereden geldiği görünür; dosya adı gösterilmez. Veri: `GET /api/hafiza` (`src/lib/hafiza.ts`, `veri/hafiza/` ve konuşma özetleri). |
| İçerik alanları | `/ayarlar` (Şefin önerileri'nin altında) | Ajansın hangi konuda ürettiği (`sozlesme/README.md` → "İçerik alanları"). Şefin konuşmada hazırladığı **kart taslakları** en üstte: mevcut karttan farkı (çıkan üstü çizili, eklenen `+`), kullanıcının isteği, **Onayla** / **Reddet**. Altında alanlar: açıklama, konu alanları, paylaşılıp paylaşılmadığı (bağlı hesap), ekip ayarı (kapalı ajan, ek talimat, yardımcı ajan), kapalı **Kartın tamamı** (bilgilerin kaynağı dahil); **Kaynaklar (N)**: kullanıcının bu alana verdiği metin, PDF ve bağlantılar (kaç videoda kullanıldığı, kaldırma) ve **Kaynak ekle** (Metin / PDF / Bağlantı, başlık, not; PDF'in yalnızca metni alınır, dosya saklanmaz); kart "yalnızca kullanıcının kaynakları" diyorsa ve kaynak yoksa uyarı; **Bu alanda üret** (ayarlardaki `icerik_alani`), **Önceki sürüme dön**, **Kapat** / **Aç**. Bilim kartını ekip yönetir; kapatılamaz. Görünüş: `ekran/icerik-alanlari.png`, `ekran/icerik-alanlari-telefon.png`, `ekran/kaynaklar.png`, `ekran/kaynaklar-telefon.png`. |
| Şefin önerileri | `/ayarlar` (en üstte; bekleyen öneri varsa görünür) | Şefin kendi ayar önerileri: eski ve yeni değer, gerekçe, **Onayla** / **Reddet**. Onaylanan öneri hemen uygulanır. Bekleyen sayısı menüde Ayarlar'ın yanında görünür. |
| Ayarlar | `/ayarlar` | **Görünüm** (tasarım, renk paleti, mod, ışıltı); **Görüntü** (video türü: `otomatik` ajan günde 2 insanlı gerçek + 1 animasyon seçer, `gercek` veya `animasyon`; video ve görsel modeli) ve **Ses** (seslendirme, anlatıcı, fon müziği, ses efektleri); **Disk temizliği** (eski sahne klipleri: `sakla` varsayılan, `sil` seçilirse paylaşılan veya reddedilen videoların sahne klipleri karardan 30 gün sonra silinir; şu an silinebilecek boyut gösterilir; yalnızca buradan değişir); **Hesap Bağlantıları**: ajanların **Claude** aboneliği (kullanılan anahtarın kaynağı; **Hesabı değiştir** ile anahtarı alma adımları, kopyalanabilir komut ve anahtar alanı; anahtar önce denenir, çalışmazsa kaydedilmez; bu bilgisayar dışından (tünel, paylaşım linki) değiştirilemez; `ekran/claude-hesabi.png`) ve isteğe bağlı ElevenLabs ve Higgsfield hesabı (anahtar girişi, bağlantı testi, ses/model seçimi); **Ajan Modelleri** (Karma / Tam Opus, Opus ve Sonnet effort'u, ajan ajan elle ayar); **Bildirimler** (video hazır olunca ses, masaüstü bildirimi, hatalarda da haber verme; bu tarayıcının seçimi, Kaydet gerekmez; aşağıda "Bildirimler"). Docker servis adresleri ekranda gösterilmez, `ayarlar.json`'dadır. |

### Görünüm ve mod

İki tasarım vardır; ikisinde de dört renk paleti, koyu ve aydınlık mod bulunur. Hepsi Ayarlar → **Görünüm**'den seçilir, seçerken önizlemesi görünür:

| Tasarım | Düzen | Paletler |
|---|---|---|
| **Gözlemevi** (varsayılan) | Üstte menü, ortada kapaklar, yıldızlı zemin | Nebula (varsayılan), Kutup Işığı, Güneş, Neptün |
| **Sahne** | Solda menü, sinema gibi büyük görüntü ve film şeridi, cam kartlar | Magma (varsayılan), Elektrik, Zümrüt, Altın |

- **Mod:** Koyu, Aydınlık veya Otomatik (cihazın ayarına uyar). Menüdeki güneş/ay düğmesi koyu ile aydınlık arasında geçer.
- **Işıltı:** Kapalı, Hafif veya Güçlü; düğme ve kartların çevresindeki renkli parlamanın gücü.
- Her tasarım kendi paletini hatırlar. Seçim tarayıcı çerezlerinde tutulur (`bilim-ajansi-gorunum`, `bilim-ajansi-palet-gozlemevi`, `bilim-ajansi-palet-sahne`, `bilim-ajansi-tema`, `bilim-ajansi-isilti`): `ayarlar.json`'a yazılmaz, her cihaz kendi seçimini görür ve sayfa sunucuda doğru renklerle basılır. Eski "Klasik" seçimi Gözlemevi'ne döner.

Renkler `src/app/paletler.css`'te her palet ve mod için 13 temel renktir (`--z` zemin, `--y` yüzey, `--m` metin, `--ana`, `--ana-2`, `--ikinci`, `--canli`, `--tamam`, `--vurgu`, `--isik-1..3`, `--murekkep`); kalan tonlar `globals.css`'teki `.palet` sınıfında bunlardan türetilir. Yeni palet eklemek için `paletler.css`'e iki blok (koyu ve aydınlık) ve `src/lib/gorunum.ts`'e bir satır yeter. `test/ozet-ve-gorunum.test.ts` her palette yazıların okunurluğunu (WCAG kontrastı) denetler.

Yeni ekranlarda doğrudan renk yerine anlamlı sınıflar kullanılır: `bg-yuzey`, `text-metin`, `text-metin-ikincil`, `border-cizgi`, `bg-ana`, `bg-one-cikan`, `bg-canli`, `bg-tamam`, `bg-sirada`, `text-vurgu`; kart için `kart`, parlayan düğme için `parlak`, renkli parlama için `hale`. Yalnızca Sahne'de geçerli bir stil `sahne:` önekiyle yazılır. Bilgi gösteren her satırda simge kullanılır (`Bilgi`, `KartBasligi`, `DurumRozeti`: `src/bilesenler/ortak.tsx`).

Görünüşleri: `panel/ekran/paletler.png` (sekiz palet, iki mod), `ozet-koyu.png`, `ozet-aydinlik.png`, `sahne-koyu.png`, `sahne-aydinlik.png`, `ayarlar-gorunum.png`.

### Telefon ve tablet

Bütün ekranlar 360 piksel genişlikten itibaren yana taşmadan çalışır. Menü altta sabit çubuktur; ilk dört ekran çubukta, kalanlar ve koyu/aydınlık düğmesi **Diğer**'dedir (`src/bilesenler/menu.ts`). Dokunmatik ekranda düğme ve alanlar en az 44 piksel, yazılar en az 12 pikseldir. Bu kurallar `globals.css`'tedir; yeni ekranda ayrıca:

- Düğme gibi görünen bağlantıya `dokun` sınıfı verilir (düğme ve form alanlarına gerekmez).
- Yan yana sığmayan süzgeçler `serit` sınıfıyla tek satırda yana kayar.
- `kisa:` öneki yan tutulan telefon içindir (yükseklik en çok 500 piksel).

### Mikrofonla yazma

Sohbet ekranındaki mikrofon, konuşmayı `yaziya-dok` servisiyle yazıya döker (Whisper large-v3, işlemcide; ekran kartını kullanmaz). Nasıl doğru yazdığı, ölçümler ve hata kodları: `araclar/yaziya-dok/README.md`.

- Tarayıcı sesi kaydeder (`src/bilesenler/dikte/kayit.ts`, gürültü bastırma kapalı), 16 kHz WAV'a çevirir ve `POST /api/dikte`'ye gönderir. Konuşurken birkaç saniyede bir **taslak** istenir, uzun konuşma duraklama yerlerinden parçalara bölünüp parça parça **kesin** yazıya dökülür (`src/bilesenler/dikte/oturum.ts`); bitirince yalnızca son parça beklenir.
- Ses diske yazılmaz ve bilgisayarın dışına gönderilmez. Kayıt en çok 5 dakika sürer, sonra kendiliğinden biter.
- Mikrofonu tarayıcı yalnızca güvenli adreste açar: bilgisayarda `http://127.0.0.1:3000` veya `http://localhost:3000`, telefonda yalnızca `https://` ile açılan bir paylaşım linki. Başka bir adreste düğme bunu açıklayan bir uyarı gösterir.
- Model ilk kullanımdan önce indirilir (yaklaşık 3,1 GB); bu sırada düğme "model indiriliyor %…" yazar. Servis kapalıysa yazarak mesaj göndermek etkilenmez.
- Görünüş: `panel/ekran/sohbet-mikrofon.png` (masaüstü), `panel/ekran/sohbet-mikrofon-telefon.png`.

### Bildirimler

Bir video onaya gelince (üretimi bitip kalite kontrolünden geçince) panel kısa bir çan sesi çalar, sağ altta **Video hazır** kutusu gösterir (**İncele ve onayla** Onay ekranını açar) ve izin verildiyse masaüstü bildirimi gönderir; bildirime tıklayınca panel öne gelir ve Onay açılır. Video üretilemezse (kalite kontrolü, ekran kartı belleği, son Claude sınırı…) veya paylaşılamazsa farklı, kısa bir sesle **Video üretilemedi** / **Video paylaşılamadı** gelir. Kullanıcının durdurduğu iş ve Claude sınırından sonra kendiliğinden yeniden denenecek iş bildirilmez.

- **Nerede çalışır:** Panel bu bilgisayarda bir sekmede açıkken; sekme arka planda olabilir. Sekme açıldığında zaten var olan videolar bildirilmez, yalnızca sekme açıkken ortaya çıkanlar. Panel birden çok sekmede açıksa ses ve masaüstü bildirimi bir kez çıkar (tarayıcının ortak kaydı ve kilidiyle), kutu her sekmede görünür.
- **Veri:** Menünün zaten 12 sn'de bir okuduğu `GET /api/sistem` → `bildirim` (`hazir`: onay bekleyen videolar, `duran`: son 24 saatte duran üretimler; `src/lib/bildirim.ts`). Uzun süre arka planda kalan sekmede tarayıcı sayacı yavaşlatır, bildirim bir dakikaya kadar gecikebilir. Chrome'un Bellek Tasarrufu uyuttuğu sekmede bildirim gelmez (Ayarlar → Bildirimler bunu ve çaresini yazar).
- **Ses:** Dosya veya dış ses kullanılmaz; çan sesi tarayıcıda üretilir (`bildirimSesi`, 16 bit WAV), telif sorunu yoktur. Tarayıcı, sayfaya hiç tıklanmamışsa ses çalmaya izin vermez; o zaman masaüstü bildirimi işletim sisteminin kendi sesiyle çıkar.
- **Seçim:** Ayarlar → **Bildirimler**: Ses çal (**Sesi dinle**), Masaüstü bildirimi (ilk açılışta tarayıcı izin ister; engellenmişse nasıl açılacağı yazar), Hata olunca da haber ver, **Örnek bildirim göster**. Seçim tarayıcıda saklanır (`localStorage` → `bilim-ajansi-bildirim`); `ayarlar.json`'a yazılmaz, çünkü ses ve bildirim panelin açık olduğu cihazda çıkar.
- Telefona bildirim (Instagram mesajı, Telegram vb.) yoktur; kullanıcı istemedi. Instagram'ın mesaj API'si otomatik bildirime uygun değildir: konuşmayı karşı taraf başlatır, hesap yalnızca 24 saat içinde cevap verebilir.
- Görünüş: `ekran/bildirim-kutusu.png` (Sahne, aydınlık: hazır ve hata kutusu), `ekran/ayarlar-bildirimler.png`, `ekran/ayarlar-bildirimler-telefon.png`, `ekran/bildirim-telefon.png`.

### Canlı gösterim

- **Büyüt:** Tam ekran; o anda ne yapıldığı büyük yazıyla okunur (sergi ekranı için). Tarayıcı tam ekrana izin vermezse sayfayı kaplar. `Esc` veya **Küçült** ile çıkılır. Telefonda üç sekmeyle gezilir: seçili gösterim (Sistem, n8n veya Model), **Görüntü** ve **Bilgi**.
- **Yakınlaştırma:** `−` / `+`, telefonda iki parmak, büyük ekranda fare tekerleği (sayfa içinde `Ctrl` + tekerlek); yakınken sürüklenir, **Sığdır** ilk haline döner.
- **Son hareketler:** Olay kaydının tamamı değil, izleyene anlamlı gelen kısmı: adımlar, şefin kararları, uyarılar ve hatalar (`src/lib/hareketler.ts`). Dosya yazma, komut ve ham sonuçlar çalıştırma ayrıntısındadır.
- **Zaman çubuğu:** Süren işte geri sarılır (**Canlıya dön** son ana getirir), biten iş baştan oynatılır (1×, 2×, 4×), adıma tıklanınca o ana gidilir.
- **Pencereler:** Hareketler, Metin, Kayıtlar; açık olanlar tarayıcıda hatırlanır. Yeni pencere eklemek için `src/bilesenler/canli/pencereler.tsx` içindeki `PENCERELER` listesine bir satır eklenir.
- **Kayıtlar → Örnek akış:** Çalışan sistem olmadan bir videonun nasıl hazırlandığını gösterir.
- **Gösterimler:** Sistem, n8n, Model. Seçim kendiliğinden değişmez; o anda çalışan gösterimin sekmesinde nabız işareti yanar. Üçü aynı zaman çubuğunu, Son hareketleri ve sahne önizlemesini kullanır; geri sarınca üçü de o âna döner. Adresle açılabilir: `/canli?gorunum=n8n`.
  - **n8n:** Çalışan akışın (Üretim ve kurgu, Onaya sunma, Yayın, İstatistik) kutuları n8n'deki yerleriyle çizilir; geçilen yol yeşil, çalışan kutu parlar, sahne üretilirken kutuda "Sahne 2/3" yazar. Kutular çalıştırmanın olaylarından bulunur (`src/lib/n8nCanli.ts` → `olayKutusu`); n8n'de ayrıca ilerleme kaydı açmak gerekmez. Çizim n8n'in API'sinden gelir (`GET /api/akislar/cizim?akis=`); anahtar yoksa veya n8n kapalıysa depodaki kopya (`src/lib/n8n-akislari.json`) kullanılır ve ekranda "Depodaki kopya" yazar. Akış JSON'u değişince kopya `node betikler/n8n-kopyasi.ts` ile yenilenir; `test/canli-gorunumler.test.ts` ikisinin aynı olduğunu denetler. **Takip et** kamerayı çalışan kutuya götürür; elle kaydırınca takip durur. Eski biçim kayıtta (olaylar akış adı taşımaz) kutular izlenemez, ekranda söylenir.
  - **Model:** ComfyUI benzeri: istem, model dosyaları, metin kodlayıcı, gürültü, difüzyon modeli, zamanlayıcı, VAE çözücü, çıktı. Çalışan parça parlar; zamanlayıcıda "Adım 2/4" ilerler. Model ayarlara göre seçilir (FastWan 4 adım, Wan 30 adım, LTX 8 adım; Higgsfield ve bulut yedeği uzak model olarak; görsel üretiminde Z-Image veya FLUX; Three.js'te kod, tarayıcı, kareler, kodlayıcı); bitmiş sahnede aracın yazdığı üretici esas alınır. İlerleme aracın `GET /isler/{is_id}` yanıtından okunur (`GET /api/model/ilerleme`, 2 sn'de bir; yalnızca durum, ilerleme ve üretici döner). Sistem gösteriminde Sahne üretimi düğmesinden **Modelin içini izle** ile geçilir.

Olaylar ve adımlar `src/lib/canli.ts`'te karelere çevrilir; canlı izleme, geri sarma ve oynatma aynı kareleri kullanır.

Görünüşleri: `panel/ekran/canli-koyu.png` (Gözlemevi), `canli-aydinlik.png` (Sahne), `canli-buyuk.png`, `telefon.png` (telefonda Özet, Canlı, Onay, Videolar, Ayarlar), `sef-ayar-sohbet.png` (şefe söylenen ayar ve öneri), `sef-onerileri-telefon.png`, `sef-takvim-sohbet.png` (şefe söylenen üretim ve paylaşım saatleri), `uretim-zamanlamasi.png`.

## n8n bağlantısı ("Akışlar" ekranı)

Panel, akışları ve son çalışmalarını n8n'in API'sinden okur (yalnızca okuma). Gerekenler (`panel/compose.yml`, değerler kökteki `.env`'den):

| Değişken | Varsayılan | Açıklama |
|---|---|---|
| `N8N_API_KEY` | — | n8n editörü → **Settings → n8n API → Create an API key**; okuma yetkisi yeterli. Yalnızca `.env`'de tutulur, depoya girmez |
| `N8N_ADRESI` | `http://n8n:5678` | Panel sunucusunun n8n'e ulaştığı Docker ağı adresi |
| `N8N_EDITOR_ADRESI` | `http://127.0.0.1:<N8N_PORT>` | Tarayıcıda açılan editör adresi (bağlantılar) |

Görünüşleri: `panel/ekran/akislar.png`, `akislar-telefon.png` (açılmış akış kartı), `canli-n8n.png`, `canli-model.png`, `ayrinti-icerik.png` (çalıştırma ayrıntısı), `ayrinti-teknik-kayit.png` (adımları ve olayları kimin yaptığı), `n8n-kapali-akislar.png`.

Anahtar tanımlı değilse veya n8n kapalıysa "Akışlar" ekranı anlaşılır bir uyarı gösterir. Bu durumda çalıştırmalar `N8N_ULASILAMIYOR` ile biter; panelin diğer ekranları çalışır.

## Panelin yazdığı dosyalar ve kurallar

- **`veri/onay-listesi.json`** (şema `onay-listesi`): Karar yalnızca `bekliyor` durumundaki videoya verilir; verilmiş karar değiştirilemez (`KARAR_VERILMIS`). Sözleşmenin kilit kuralı: `veri/onay-listesi.kilit` klasörüyle kilit (varsa beklenir, 30 sn'den eskisi bayat sayılıp kaldırılır), dosya kilit altında **yeniden okunur**, yalnızca ilgili kaydın `durum` ve `karar` (`karar_veren`, `zaman` UTC ISO 8601, varsa `not`) alanları değişir, şemayla doğrulanır, **atomik** yazılır (geçici dosya + yeniden adlandırma), kilit silinir.
- **`ayarlar.json`** (şema `ayarlar`): Tek dosya olarak bağlandığı için atomik yazılamaz; yeni içerik şemayla (biçim denetimli: servis adresi `uri`) doğrulandıktan sonra dosyanın üzerine **tek seferde** yazılır. Geçersiz içerik yazılmaz, ekranda nedeni gösterilir. Aynı dosyayı çalıştırıcı da yazar (kullanıcının şeften istediği değişiklik); ikisi `veri/ayarlar.kilit` kilidini alır ve panel yalnızca ekranda değiştirilen alanları yazar.
- **`veri/uretim-takvimi.json`** (şema `uretim-takvimi`): Üretim ve analiz saatleri. Panel ve çalıştırıcı (şefe söylenen değişiklik) `veri/uretim-takvimi.kilit` kilidiyle atomik yazar; panel ekranın yüklendiği andaki takvimi (`temel`) gönderir, o sırada şefin değiştirdiği kısımlar korunur. Geçmiş tarihler kayıtta atılır. Kurallar: `sozlesme/README.md` → "Üretim takvimi".
- **`veri/yayin-takvimi.json`** (şema `yayin-takvimi`): Paylaşım gün ve saatleri; panel ve çalıştırıcı `veri/yayin-takvimi.kilit` kilidiyle atomik yazar (`temel` ile şefin değişikliği korunur). Saatler sıralanır ve tekilleştirilir; saatsiz takvim açılamaz (`GECERSIZ_TAKVIM`). Kurallar: `sozlesme/README.md` → "Yayın takvimi".
- **Paylaşım uyarısı:** Paylaşılamayan video ve çalışmayan zamanlayıcı her sayfanın üstünde gösterilir (30 sn'de bir yenilenir). Otomatik yeniden denenecekse zamanı, denenmeyecekse nedeni yazar; "Şimdi dene" yayını hemen başlatır. Panel açıkken yeni çıkan hata için Ayarlar → Bildirimler'deki seçime göre ses ve masaüstü bildirimi de gelir.
- **Yayın isteği:** Panel `{"tur": "yayin", "video_id": ...}` isteğini yalnızca `onaylandi` ve `yayin_hatasi` durumundaki ve bağlı hesaba giden (`sozlesme/README.md` → "Hesap kuralı") video için gönderir; sunucu tarafında da kontrol edilir (`YAYINLANAMAZ`, `HESAP_YOK`).
- **İçerik alanı seçimi:** "Bu alanda üret" `ayarlar.json` → `icerik_alani`'nı diğer ayarlar gibi kilitle yazar; yalnızca açık alan seçilir. Kartları ve taslakları panel yazmaz, kararları çalıştırıcıya iletir.
- **`gizli/.env`** (`gizli/README.md`): "Hesap Bağlantıları"nda girilen ElevenLabs / Higgsfield anahtarları; atomik ve `0600` izniyle yazılır. Kaydedilen anahtar tarayıcıya geri gönderilmez, yalnızca son dört karakteri gösterilir. Anahtarı değiştiren istekler başka sitelerden kabul edilmez (`KOKEN_REDDEDILDI`). Görünüş: `panel/ekran/hesap-baglantilari.png` (taklit yanıtlarla).

## Yapılandırma

| Ad | Varsayılan | Açıklama |
|---|---|---|
| `AYARLAR_DOSYASI` | `/app/ayarlar.json` | Ayar dosyası (panel için yazılabilir bağlanır). Test: `/app/veri/ayarlar.test.json`. `compose.yml`'da sabit yazılmaz. |
| Veri klasörü | `/app/veri` | Kökteki `veri/` (çalışma dizini `/app`; `veri/...` yolları buna görelidir). `CALISMA_DIZINI` ile değiştirilebilir. |
| `GIZLI_DOSYASI` | `/app/gizli/.env` | Panelden girilen hesap anahtarları (`gizli/` yazılabilir bağlanır). |
| `YAZIYA_DOK_ADRESI` | `http://yaziya-dok:8000` | Mikrofonla yazma servisi (Docker ağı). |
| Çalıştırıcı adresi | `ayarlar.json` → `servisler.orkestrator` | Her istekte yeniden okunur. |
| `SOZLESME_KLASORU` | `/app/sozlesme` | Şemalar (salt okunur bağlanır). |
| `CALISTIRICI_ZAMAN_ASIMI_MS` | `2500` | Çalıştırıcıya istek zaman aşımı. |
| `PANEL_PORT` | `3000` | Ana bilgisayarda yalnızca `127.0.0.1`. |
| `SAHTE_CALISTIRICI_PORT`, `SAHTE_OLAY_SN` | `8190`, `1` | Yalnızca sahte çalıştırıcı (test). |
| `UID`, `GID` | `1000` | Konteyner kullanıcısı (kökteki `.env`). |

## Panel API'si (tarayıcı ↔ panel sunucusu)

| Uç nokta | Açıklama |
|---|---|
| `GET /api/sistem` | Servis `/saglik` yoklamaları, ayar özeti (gizli bilgi yok), video/çalıştırma sayıları ve `veri/hafiza/` özeti |
| `GET /api/analiz` | Paylaşılan Instagram Reels istatistikleri, alan bazlı performans, en güncel analiz ajanı raporu, konu önerileri ve geçmiş raporlar |
| `GET /api/calistirmalar` | `{liste, calistirici: {erisilebilir, adres, hata?}, kuyruk}` (çalıştırıcı, yoksa veri klasörü; `kuyruk` aşağıdaki gibi) |
| `GET /api/kuyruk` | Çalıştırıcının `GET /kuyruk` yanıtı; çalıştırıcıya ulaşılamazsa veya eski sürümse kayıtlardan çıkarılır (`dosyadan: true`, tahmin yok) |
| `GET /api/claude-kota` | Çalıştırıcının `GET /claude-kota` yanıtı (`claude-kota`); çalıştırıcıya ulaşılamazsa veya eski sürümse `veri/claude-kota.json`, o da yoksa `{"pencereler": {}}` |
| `GET /api/calistirmalar/{id}` | `durum.json` (veri klasöründen) |
| `GET /api/calistirmalar/{id}/olaylar` | SSE (çalıştırıcıdan aktarılır; yoksa `olaylar.jsonl`). `?bicim=liste&atla=<n>` ile JSON: `n` olaydan sonrası `{olaylar, bitti}`, yeni olay yoksa en çok 20 sn bekler. panel bu bilgisayar dışından (tünel, paylaşım linki) açıldığında bunu kullanır (`src/lib/akis.ts`); sohbet akışında da vardır |
| `GET /api/calistirmalar/{id}/urun` | Çalıştırmanın o ana kadar ürettikleri: başlık, sahneler (görüntüsü hazır olanın adresi), bitmiş videonun adresi, kalite raporunun özeti (`kalite`) |
| `GET /api/calistirmalar/{id}/video` | Onaya gitmeden hata ile biten çalıştırmanın `son-video.mp4` dosyası (Range destekli; ör. kalite kontrolünden geçmeyen video). Onay listesindeki video bu uçtan sunulmaz; yoksa `VIDEO_DOSYASI_YOK` (404) |
| `GET /api/calistirmalar/{id}/sahne/{no}` | Sahne planındaki sahnenin görüntüsü (Range destekli). Yalnızca çalıştırma klasöründeki görüntü ve video dosyaları sunulur; yoksa `SAHNE_BULUNAMADI` (404) |
| `POST /api/calistir` | `{tur, not?}` (`tur`: `icerik` veya `analiz`) → çalıştırıcı `POST /calistir`; yanıttaki `sira` önündeki iş sayısıdır |
| `POST /api/calistirmalar/{id}/iptal` | Çalışan veya sıradaki çalıştırmayı durdurur (`POST /calistirmalar/{id}/iptal`) |
| `GET`/`PUT /api/uretim-takvimi` | `{takvim, plan, plan_hatasi?}` (plan: çalıştırıcının `GET /uretim-plani` yanıtı) / takvimi `{takvim: {etkin, gunluk, gunler, analiz?}, temel}` ile kaydeder |
| `GET`/`PUT /api/yayin-takvimi` | `{takvim, plan, plan_hatasi?}` (plan: çalıştırıcının `GET /yayin-plani` yanıtı) / takvimi `{etkin, gunler}` ile kaydeder. Takvim açıkken `POST /api/onay` yayın başlatmaz, `takvimde: {zaman?}` döner |
| `POST /api/yayinla` | `{video_id}` → yalnızca `onaylandi`/`yayin_hatasi` için `POST /calistir {tur: "yayin", video_id}` |
| `GET /api/onay-listesi` | Videolar + `video_var`, `alan_adi` (içerik alanının adı), `paylasilabilir` (bağlı hesaba gider mi), `kaynaklar` (çalıştırmanın `kaynak-notu.json` dosyasından `[{baslik, tur, url?}]`; not yoksa yok), `kalite` (çalıştırmanın `kalite-raporu.json` dosyasından `{sonuc, sef?, ses, bulgular}`; rapor yoksa yok) |
| `PUT /api/video/{video_id}/baslik` | `{baslik}` → kaydın yalnızca `baslik` alanını kilit altında değiştirir, güncel kaydı döner. Satır sonu ve fazla boşluk tek boşluk olur; boşsa veya 120 karakterden uzunsa `GECERSIZ_ISTEK` (422), video yoksa `VIDEO_BULUNAMADI` (404). Her durumda değişir; `aciklama_metni` ve `etiketler`e dokunmaz |
| `POST /api/onay` | `{video_id, karar, karar_veren, not?}` (`karar`: `onaylandi` veya `reddedildi`; `onaylandi` durumunda yayını otomatik başlatır; bağlı hesabı olmayan alanda başlatmaz, `hesap_yok: true` döner) |
| `GET`/`PUT /api/ayarlar` | Ayarlar + şemadaki seçenekler + ajanların geçerli modeli ve effort'u (`ajan_modelleri`) / `{ayarlar, temel}`: `temel`e (ekranın yüklendiği andaki ayarlar) göre değişen alanları doğrulayıp kaydet |
| `GET /api/alanlar` | İçerik alanları: çalıştırıcının `GET /alanlar` yanıtı + `secili` (ayarlardaki `icerik_alani`; kapalıysa `bilim`) |
| `POST /api/alanlar/taslaklar/{taslak_id}` | `{karar: "onay" \| "ret"}` (çalıştırıcıya iletilir) |
| `POST /api/alanlar/{alan_id}/durum`, `POST /api/alanlar/{alan_id}/geri-al` | `{durum: "acik" \| "kapali"}` / önceki sürüme dön (çalıştırıcıya iletilir) |
| `POST /api/alanlar/secili` | `{alan_id}` → ayarlara `icerik_alani`; `ALAN_BULUNAMADI` (404), `ALAN_KAPALI` (409) |
| `GET /api/kaynaklar?alan=` | Kullanıcının kaynakları (çalıştırıcının `GET /kaynaklar` yanıtı; her birinde `kullanim: {sayi, son?}`) |
| `POST /api/kaynaklar` | JSON `{alan_id, baslik, not?, metin \| url}` veya PDF için çok parçalı form (`alan_id`, `baslik?`, `not?`, `dosya`; en çok 20 MB). PDF'in metni panelde çıkarılır (`unpdf`), sayfalar boş satırla birleşir, 100.000 karakterden uzunsa baş kısmı gider (`kirpildi`); dosyanın kendisi saklanmaz. Çalıştırıcı `POST /kaynaklar`; kodları aynen döner (`ALAN_BULUNAMADI` 404, `KAYNAK_SINIRI` / `KAYNAK_VAR` 409, `GECERSIZ_BAGLANTI` 422). PDF değilse veya okunamazsa `GECERSIZ_PDF` (422), büyükse `DOSYA_BUYUK` (413); başka siteden gelen istek `KOKEN_REDDEDILDI` (403) |
| `DELETE /api/kaynaklar/{kaynak_id}` | Kaynağı ve metnini siler (çalıştırıcı `DELETE /kaynaklar/{id}`); `KAYNAK_BULUNAMADI` (404), başka siteden `KOKEN_REDDEDILDI` (403) |
| `GET /api/oneriler`, `POST /api/oneriler/{id}` | Şefin karar bekleyen önerileri / `{karar: "onay" \| "ret"}` (çalıştırıcıya iletilir) |
| `GET /api/baglantilar` | ElevenLabs ve Higgsfield bağlantı durumu (servislerin `GET /baglanti` yanıtı; servis kapalıysa `hata`) |
| `PUT`/`DELETE /api/baglantilar/{elevenlabs\|higgsfield}` | Anahtarı kaydeder / kaldırır; yanıtta anahtar yoktur |
| `POST /api/baglantilar/{…}/test` | Servisin `POST /baglanti/test` sonucu |
| `GET`/`POST /api/sohbetler`, `GET /api/sohbetler/{id}`, `POST /api/sohbetler/{id}/mesajlar`, `GET /api/sohbetler/{id}/akis?sira=` | Çalıştırıcının konuşma uçlarına aracılık (SSE dahil); `SOHBET_BULUNAMADI` (404), `SOHBET_MESGUL` (409) |
| `POST /api/dikte` | Çok parçalı form (`ses`, `asama`: `taslak`/`kesin`, `onceki?`) → yaziya-dok `POST /cozumle`, yanıt `yazi-sonucu`. Ses yoksa `GECERSIZ_ISTEK` (422); servisin `MESGUL` (409), `MODEL_HAZIR_DEGIL` (503) kodları aynen döner; servis kapalıysa `SERVIS_ULASILAMIYOR` (503); başka siteden gelen istek `KOKEN_REDDEDILDI` (403) |
| `POST /api/dikte/hazirla` | Mikrofon açılırken modeli belleğe aldırır (hiç inmemişse indirmeyi başlatır) → `{model, ilerleme?, mesaj?}` |
| `GET /api/akislar` | n8n akışları ve her birinin son beş çalışması; n8n'e ulaşılamazsa da 200 (`n8n.erisilebilir: false`) |
| `GET /api/akislar/calisma?id=` | Bir çalışmanın adımları (ad, süre, kaç kez, sonuç) ve sade hata; adımların çıktı verisi gelmez. n8n'den alınamazsa `N8N_ERISILEMEDI` (502) |
| `GET /api/akislar/cizim?akis=` | Canlı Akış'ın n8n gösterimi: webhook yolu `akis` olan akışın kutuları ve bağları (`kaynak`: `n8n` veya `kopya`) |
| `GET /api/model/ilerleme?arac=&is_id=` | Canlı Akış'ın Model gösterimi: sahne aracının işinden yalnızca `durum`, `ilerleme`, `uretici`; araca ulaşılamazsa `erisilemedi: true` |
| `GET /api/video/{video_id}` | Onay listesindeki kaydın videosu (`video/mp4`, Range destekli) |

Hata yanıtları `{kod, mesaj}`: `CALISTIRICI_ERISILEMIYOR` (502), `GECERSIZ_ISTEK` (422), `GECERSIZ_AYAR` (422), `GECERSIZ_ANAHTAR` / `GECERSIZ_SAGLAYICI` (422), `KOKEN_REDDEDILDI` / `YALNIZCA_YEREL` (403), `SERVIS_ULASILAMIYOR` (503), `KARAR_VERILMIS` (409), `YAYINLANAMAZ` (409), `HESAP_YOK` (409), `GECERSIZ_PDF` (422), `DOSYA_BUYUK` (413), `KAYNAK_SINIRI` / `KAYNAK_VAR` (409), `KAYNAK_BULUNAMADI`, `VIDEO_BULUNAMADI` / `VIDEO_DOSYASI_YOK` / `CALISTIRMA_BULUNAMADI` (404), `KILIT_ALINAMADI` (503).
