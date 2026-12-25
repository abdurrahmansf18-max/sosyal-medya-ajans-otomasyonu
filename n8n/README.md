# n8n — sabit işlerin akışları

n8n, ajansın **sabit işlerini** (her seferinde aynı biçimde yapılan, düşünme gerektirmeyen işler: araçları sırayla çağırmak, bitmelerini beklemek, kayıt tutmak, yayın, istatistik, zamanlama) **token harcamadan** yürüten akış aracıdır. Akışlar editörde kutular hâlinde görünür ve kod bilmeden değiştirilebilir.

n8n ana orkestratör değildir. Ekibi şef (orkestratör, Claude Code) yönetir; n8n şefin emri altındaki bir araçtır. Düşünme gerektiren işler (konu, senaryo, doğrulama, sahne planı, Three.js kodu, paylaşım metni, analiz yorumu) şefte ve alt ajanlarda kalır.

- Sürüm: **n8n Community 3.4.2** (ücretsiz; kendi bilgisayarımızda Docker'da çalışır; lisansı iç kullanıma izin verir).
- n8n içinde **yapay zekâ kutucuğu ve Anthropic/OpenAI kimlik bilgisi kullanılmaz.** Claude aboneliği yalnızca Claude Code'da kullanılır; abonelik anahtarı n8n'e verilmez.
- Kullanım verisi dışarıya gönderilmez (telemetri, sürüm bildirimi ve şablon galerisi kapalı). Saat dilimi `Europe/Istanbul`.
- Çalıştırma geçmişi otomatik budanır (`EXECUTIONS_DATA_PRUNE=true`, 14 gün / en fazla 2000 kayıt), defter/sonuç HTTP düğümleri geçici ağ hatalarında en fazla 3 kez yeniden dener ve her akışta çalışma süresi tavanı (`executionTimeout`) tanımlıdır.
- Konteyner, kalıptaki root olmayan `node` kullanıcısıyla çalışır.

## Başlatma

```bash
docker compose up -d n8n
curl -s http://127.0.0.1:5678/healthz      # {"status":"ok"}
```

- Editör ve API yalnızca bu bilgisayardan açılır: **http://127.0.0.1:5678** (port yalnızca `127.0.0.1`'e bağlıdır; başka bir bilgisayardan erişilemez). Portu değiştirmek için `.env` içine `N8N_PORT=<port>` yazın.
- Diğer servisler n8n'e Docker ağından `http://n8n:5678` adresiyle ulaşır; n8n de araçlara ve çalıştırıcıya Docker ağındaki adlarıyla (`http://orkestrator:8000`, `http://seslendir:8000` …) ulaşır.
- n8n'in verisi (akışlar, çalışma geçmişi, sahip hesabı, şifreleme anahtarı) `n8n-verisi` Docker biriminde tutulur. Konteyner silinip yeniden kurulsa da korunur; yalnızca `docker compose down -v` birimi siler.

## İlk açılış: sahip hesabı

İlk açılışta editör bir **sahip hesabı** (e-posta, ad, parola) oluşturmanızı ister. Hesap yalnızca bu bilgisayardaki n8n'de tutulur; bilgileri depoya, issue'ya veya `.env.example`'a yazılmaz. Parolayı unutursanız: `docker compose exec n8n n8n user-management:reset` (akışlar silinmez, hesap yeniden oluşturulur).

## Akışlar depoda

Akış tanımları `n8n/akislar/*.json` dosyalarında tutulur; **asıl kaynak depodaki dosyalardır.**

| Komut (depo kökünden, n8n çalışırken) | Ne yapar |
|---|---|
| `sh n8n/akis.sh ice-aktar` | `n8n/akislar/*.json` dosyalarını n8n'e yükler (aynı kimlikli akışın üzerine yazar). Dosyasında `"active": true` olan akışlar yayınlanır (etkinleşir); n8n bunu birkaç saniyede uygular, komut 15 sn bekler |
| `sh n8n/akis.sh disa-aktar` | n8n'deki bütün akışları `n8n/akislar/` altına yazar. Tarih, sürüm ve paylaşım bilgisi gibi her seferinde değişen alanlar atılır; dosya adı akış kimliğinden gelir (`SaglikKontrolu` → `saglik-kontrolu.json`) |
| `sh n8n/akis.sh yedekle` | n8n verisinin tamamını `n8n/yedek/<zaman>/` altına kopyalar (n8n birkaç saniye durur) |

Editörde yapılan bir değişikliği depoya kaydetmek için: editörde **Save**, gerekiyorsa **Publish**; sonra `sh n8n/akis.sh disa-aktar`, `git diff n8n/akislar/` ile kontrol, commit ve PR.

Yeni kurulan bir bilgisayarda: `docker compose up -d n8n`, sahip hesabını oluşturun, sonra `sh n8n/akis.sh ice-aktar`.

## Akışlar

Akışları şef (içerik çalıştırmasında `ajans akis`) ve çalıştırıcı (yayın ve analiz çalıştırmalarında) webhook ile başlatır. Akışlar ilerlemelerini ve sonuçlarını çalıştırıcıya bildirir; panelin olay akışında `n8n` kaynağıyla görünürler. Sözleşme: `sozlesme/README.md` → "Orkestratör ↔ n8n".

| Akış | Dosya | Ne yapar | Nasıl başlar |
|---|---|---|---|
| Üretim ve kurgu | `uretim-ve-kurgu.json` | Önce seslendirir ve anlatımın videoya sığdığını denetler. Sonra sahne planındaki sahneleri **sırayla** üretir (Wan, Three.js, görsel); sıra yüzünden yerel modda Wan ve görsel işleri hiçbir zaman aynı anda çalışmaz. Akış yeniden başlatılırsa değişmeyen sahneler yeniden üretilmez. Altyazıyı aktarır, kurgular. `seslendirme`, `uretim`, `kurgu` adımlarını yazar | Şef: `ajans akis uretim-ve-kurgu <id>` |
| Onaya sunma | `onaya-sunma.json` | Son videoyu paylaşım metniyle onay listesine `bekliyor` olarak ekler (kilitle), konu geçmişine yazar, hafızayı eşitler | Şef: `ajans akis onaya-sunma <id>` |
| Yayın | `yayin.json` | Yalnızca `onaylandi` / `yayin_hatasi` videoyu `instagram-yayinla` ile yayınlar. Onaysız videoda `ONAY_YOK` verir ve onay listesine dokunmaz | Çalıştırıcı (`yayin` çalıştırması; Claude çalışmaz) |
| İstatistik | `istatistik.json` | Yayınlanmış gönderilerin istatistiklerini `istatistik-al` ile toplar. Uygun gönderi yoksa `analiz` adımı `atlandi` olur | Çalıştırıcı (`analiz` çalıştırması; ardından yalnızca analiz ajanı) |
| Zamanlama | `zamanlama.json` | Her dakika çalıştırıcıya sorar; panelde veya şefe söylenerek seçilen saatlerde içerik ve analiz çalıştırmalarını başlatır (varsayılan: her gün `09:00`, `14:30`, `20:00`; analiz iki günde bir `09:30`). Aynı saat iki kez başlatılmaz. "Sohbetleri kaydet" kutusu 30 dakikadır sessiz kalan şef konuşmasının hafıza kaydını başlatır (konuşma başına bir kez) | n8n zamanlayıcısı (her dakika) |
| Yayın takvimi | `yayin-takvimi.json` | Her dakika çalıştırıcıya vakti gelen paylaşım olup olmadığını sorar. Panelde seçilen gün ve saatlerde onaylı videoları paylaşır, geçici hatayla başarısız olan paylaşımı yeniden dener. Kararı çalıştırıcı verir (`sozlesme/README.md` → "Yayın takvimi") | n8n zamanlayıcısı |
| Araç işi (yardımcı) | `arac-isi.json` | Bir araç işini başlatır, bitene kadar sorar. Hata olursa ayarlı sayıda yeniden dener (Three.js sahne kodunun hataları hariç: aynı kodla geçmez) | Diğer akışlar çağırır |
| Akış hatası (yardımcı) | `akis-hatasi.json` | Diğer akışlardan birinin kutusu çökerse çalıştırıcıya bildirir. Çalıştırma `N8N_AKIS_HATASI` ile biter | n8n (hata akışı) |
| Sağlık kontrolü | `saglik-kontrolu.json` | Araçların ve çalıştırıcının `/saglik` uçlarını sorgular | Editörde elle (**Execute**) veya `GET http://n8n:5678/webhook/saglik-kontrolu` |

n8n'e ulaşılamazsa sabit iş başka bir yoldan yapılmaz; çalıştırma `N8N_ULASILAMIYOR` ile biter. Akışın kendisi yüklü veya etkin değilse `N8N_AKIS_YOK` alınır (`sh n8n/akis.sh ice-aktar`). Editördeki görünüşleri `n8n/ekran/` klasöründedir (ör. `uretim-ve-kurgu.png`; gerçek bir çalıştırmanın yürütmesi: `yurutme-uretim-ve-kurgu.png`).

## Akışları görme ve değiştirme (kullanıcı için rehber)

1. Tarayıcıda **http://127.0.0.1:5678** adresini açın ve giriş yapın. **Overview** sayfasında akışlar listelenir. "Published" yazanlar etkin olanlardır.
2. Bir akışa tıklayınca kutular soldan sağa çalışma sırasıyla görünür. Her akışın başındaki sarı not, akışın ne yaptığını, nelerin değiştirilebileceğini ve nelere dokunulmaması gerektiğini yazar. Notun başlıktan sonraki ilk satırı panelin "Akışlar" ekranında akışın açıklaması olarak görünür.
4. Panelde **Akışlar** sekmesi bütün akışları, etkin olup olmadıklarını, zamanlamayı ve son çalışmalarını gösterir; "n8n'de aç" bağlantısı akışı burada açar (panelin n8n'i okuyabilmesi için `.env` içinde `N8N_API_KEY`, bkz. `panel/README.md`).
3. Bir çalıştırmada ne olduğunu görmek için akışın üstündeki **Executions** sekmesini açın. Geçen yollar yeşil, hata veren kutu kırmızı görünür. Panelin olay akışında da aynı adımlar `n8n` kaynağıyla yazılıdır.

**Değiştirilebilir ayarlar** (her akışta tek bir yerde):

| Akış → kutu | Ayar | Ne işe yarar |
|---|---|---|
| Zamanlama → sağ üstteki **Publish / Unpublish** | açık / kapalı | Otomatik üretimi ve analizi açar veya kapatır |
| Araç işi → "Ayarlar" | `bekleme_sn` (2) | Bir araca "bitti mi?" diye kaç saniyede bir sorulacağı (10 sn iken iş bittikten sonra ortalama 5 sn boşa bekleniyordu; video başına ~25–30 sn) |
| Araç işi → "Ayarlar" | `yeniden_deneme` (1) | Araç hata verirse kaç kez yeniden deneneceği (Yayın'da bilerek 0: yayını yeniden denemeyi Yayın takvimi akışı yapar) |
| Araç işi → "Ayarlar" | `en_uzun_dk` (60) | Bir araç işinin en uzun süresi; aşılırsa hata |

Üretim ve paylaşım saatleri n8n'de değil, panelde seçilir (Ayarlar → Üretim Zamanlaması, Paylaşım Zamanlaması) ya da şefe söylenir. Zamanlama ve Yayın takvimi akışlarının başarılı çalışmaları kaydedilmez; bu yüzden **Executions** sekmesi boş görünür.

**Dokunmayın:** webhook yolları ve "Webhook" kutuları, "Girdi" kutuları, çalıştırıcıya giden adresler (`/n8n/...`), kutular arasındaki bağlantılar, Akış hatası akışı, HTTP kutularının **Options → Response → Response Format: JSON** ayarı. Bu ayar "Autodetect" olursa n8n yanıtın kodlamasını tahmin eder ve Türkçe harfleri bozar (ör. "dişli" yerine "di艧li"); `sh n8n/akis.sh ice-aktar` ve `disa-aktar` bunu denetler. Bunlar çalıştırıcı ve araçlarla sözleşmeye göre konuşur. Değişirse şef veya panel akışı başlatamaz ya da sonucunu alamaz.

**Değişikliği kaydetme:**
1. Editörde **Save**, sonra **Publish** (yayınlanmayan değişiklik çalışmaz).
2. Değişikliğin kalıcı olması ve başka bilgisayara taşınabilmesi için depoya yazın: `sh n8n/akis.sh disa-aktar`. Ardından `git diff n8n/akislar/` ile neyin değiştiğini görün; ekip lideri commit ve PR ile depoya alır.
3. Bir değişikliği geri almak için: `sh n8n/akis.sh ice-aktar` depodaki son hâli yeniden yükler.

Yeni bir akış veya ajan eklemek gibi yapısal değişiklikler bu rehberin dışındadır; ekip lideri yapar.

**Deneme için:** Sahte araçlarla hata denemesi yapılırken `veri/sahte-hata.json` dosyasına `{"arac": "kurgu", "kalan": 1}` yazılırsa, o aracın sonraki bir işi hata verir ve akışın yeniden denediği görülür. Ayrıntı: `orkestrator/test/sahte-araclar.mjs`.

## Yedekleme

- Yedek: `sh n8n/akis.sh yedekle` → `n8n/yedek/<zaman>/` (`database.sqlite` ve şifreleme anahtarını içeren `config`). Klasör depoya girmez (`n8n/.gitignore`); **gizli bilgi içerir, paylaşmayın.**
- Geri yükleme:
  ```bash
  docker compose stop n8n
  docker compose cp -a n8n/yedek/<zaman>/. n8n:/home/node/.n8n/
  docker compose start n8n
  ```
- Yalnızca akışlar gerekiyorsa yedeğe gerek yoktur: Depodaki dosyalar `sh n8n/akis.sh ice-aktar` ile yeniden yüklenir.

## Sürüm

Sürüm `n8n/compose.yml` içinde sabittir (`n8nio/n8n:3.4.2`). Yükseltme: önce `sh n8n/akis.sh yedekle`, sonra `compose.yml`'deki sürümü değiştirip `docker compose up -d n8n`; akışların çalıştığını Sağlık kontrolü ve sahte araçlı bir çalıştırmayla doğrulayın, sonra PR açın. Sürüm notları: https://github.com/n8n-io/n8n/releases
