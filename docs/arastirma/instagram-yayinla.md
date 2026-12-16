# instagram-yayinla — araç raporu

Issue #8. Onaylı videoların Instagram'a Reels olarak paylaşılması. Deneme tarihi: 2026-12-02.

## Kullanılan ücretsiz yol

- **Hesap:** Ekibin test hesabı `@bilim.ajansi` (İçerik Üretici / Creator, herkese açık). Kişisel hesap değildir.
- **Meta uygulaması:** `Bilim Ajansi Yayin` (geliştirme modunda, yayınlanmamış), ücretsiz iş portföyü `Bilim Ajansı` içinde.
- **Erişim anahtarı:** Portföydeki **sistem kullanıcısının** anahtarı; süresi **"hiçbir zaman dolmaz"** seçildi. İzinleri: `instagram_basic`, `instagram_content_publish` (bu araç), `instagram_manage_insights` (`istatistik-al`). Aynı anahtar iki araçta kullanılır; yalnızca `.env` içinde durur.
- **Adres:** `https://graph.facebook.com/v27.0` (bu anahtar `graph.instagram.com`'da çalışmaz; ayrıntı ve issue metninden sapmanın nedeni: `docs/arastirma/istatistik-al.md` → "Issue metninden sapma"). Facebook sayfası gerekmedi.
- **Herkese açık video adresi:** **Cloudflare Quick Tunnel** (`trycloudflare.com`, hesap gerektirmez). `cloudflared` resmî Docker imajından (`cloudflare/cloudflared:2026.11.0`) aracın imajına kopyalanır; bilgisayara kurulmaz.

`GET /me/permissions` ile üç iznin `granted` olduğu ve `GET /{ig-user-id}/content_publishing_limit` ile kotanın okunduğu doğrulandı (`kanitlar`: izinler ve kota).

## T1 — App Review gerekti mi?

**Gerekmedi.** Uygulama geliştirme modunda ve yalnızca kendi iş portföyümüzdeki hesaba erişiyor (Meta'nın "yalnızca sahip olduğum işletme" senaryosu, Standart Erişim). `instagram_content_publish` izni App Review olmadan `granted` oldu ve Reels konteyneri oluşturma, işleme ve yayınlama çağrıları izin hatası vermedi (aşağıda "Deneme sonuçları"). Belgelerdeki çelişkili cümle (Gelişmiş Erişim için App Review) yalnızca **başka** işletmelerin hesaplarına erişen uygulamalar içindir.

## T2 — Instagram videoyu Quick Tunnel adresinden çekebildi mi?

**Evet.** Instagram, `https://<rastgele>.trycloudflare.com/<rastgele>/video.mp4` adresinden videoyu indirdi ve konteyner `status_code: FINISHED` ("Media has been uploaded and it is ready to be published") oldu. Ayrıntılar "Deneme sonuçları" bölümünde.

Denemede öğrenilen üç nokta (araçta çözüldü):

1. **Kök sertifikalar:** `node:*-slim` imajında sistem sertifika listesi yoktur; `cloudflared` Cloudflare'e bağlanamaz (`x509: certificate signed by unknown authority`). Liste paket kurmadan `cloudflared` imajından kopyalanır.
2. **Tünel adresi:** `cloudflared` çıktısında önce kayıt adresi `https://api.trycloudflare.com` geçer; tünel adresi değildir ve atlanır.
3. **DNS önbelleği:** Yeni tünel adı, Cloudflare kaydını tamamlamadan sorulursa yerel çözücü (modem, `systemd-resolved`) "bulunamadı" yanıtını önbelleğe alıp dakikalarca tekrarlayabiliyor (denemede 90 sn boyunca `ENOTFOUND`; aynı anda 1.1.1.1 ve 8.8.8.8 adı çözüyordu). Aracın erişim kontrolü bu yüzden adı genel DNS sunucularıyla çözer. Instagram adı kendi sunucularından çözdüğü için etkilenmez.

Yönlendirme (redirect) yapan barındırıcıların Meta tarafından reddedildiği iddiası denenmedi: Quick Tunnel yönlendirme yapmaz, video doğrudan `200 video/mp4` (aralık isteğinde `206`) döner.

## Güvenlik: tünelden yalnızca video

- Tünel, konteyner içinde yalnızca `127.0.0.1`'i dinleyen ve **yalnızca tek videoyu** rastgele 128 bitlik bir yolda sunan küçük sunucuya yönlenir. Aracın API'si (8000), `veri/`, ayarlar ve sözleşme dosyaları tünele bağlı değildir.
- Tünel yalnızca gerçek yayın sırasında açıktır; yayın bitince (başarılı veya hatalı) önce video sunucusu durur, sonra `cloudflared` sonlandırılır.
- Gerçek ağ denemesi (ana bilgisayardan, tünel adresine): video yolu `200/206 video/mp4`; `/saglik`, `/isler`, `/isler/is-1`, `/`, `/video.mp4`, `/veri/onay-listesi.json`, `/onay-listesi.json`, `/ayarlar.json`, `/sozlesme/README.md` ve `POST /isler` → `404`. Tünel kapandıktan sonra video adresi → `530` (Cloudflare: tünel yok).

## Erişim anahtarının süresi ve yenilenmesi

- Sistem kullanıcısı anahtarı **"hiçbir zaman dolmaz"** olarak üretildi. Şu durumlarda geçersizleşir: anahtar iptal edilirse, sistem kullanıcısı silinirse veya uygulamanın/Instagram hesabının sistem kullanıcısına verilen erişimi kaldırılırsa. Araç bu durumda `ANAHTAR_GECERSIZ` (Instagram kodu 190) döner.
- **Yenileme yolu:** Meta İş Ayarları → Kullanıcılar → **Sistem kullanıcıları** → ilgili kullanıcı → **Belirteç oluştur** → uygulama `Bilim Ajansi Yayin`, süre "Hiçbir zaman", izinler `instagram_basic`, `instagram_content_publish`, `instagram_manage_insights` → yeni değer `.env` → `INSTAGRAM_ACCESS_TOKEN`. Eski anahtar aynı ekrandan iptal edilir. Ekip lideri portföyde yönetici olduğunda yenilemeyi kendisi yapabilir.
- Kontrol: `GET https://graph.facebook.com/v27.0/me/permissions` (başlık `Authorization: Bearer …`) üç izni `granted` göstermelidir.

## Ekip liderinin erişimi

İş tek kişide kalmasın diye lider iş portföyüne **yönetici** olarak eklenir: Meta İş Ayarları → Kullanıcılar → **Kişiler** → Kişi ekle (liderin e-postası) → "Tam kontrol / Yönetici". Böylece lider uygulamayı (`Bilim Ajansi Yayin`), Instagram hesabını ve sistem kullanıcısını görür ve anahtarı kendisi yenileyebilir. `INSTAGRAM_USER_ID`, `INSTAGRAM_ACCESS_TOKEN` ve hesap giriş bilgileri lidere depo, issue ve PR dışında, güvenli bir kanaldan iletilir.

## Paylaşım sınırları

| Sınır | Değer | Kaynak |
|---|---|---|
| API ile yayın | **100 gönderi / 24 saat** (kayan pencere) | Hesabın kendi değeri: `content_publishing_limit` → `quota_total: 100`, `quota_duration: 86400`. Belgelerde bir yerde 50, bir yerde 100 yazıyor; hesabın döndürdüğü değer 100. Günde bir video için sınırdan çok uzak |
| Konteyner oluşturma | 400 / 24 saat | Meta belgesi (`ig-user/media`) |
| Açıklama | En fazla 2200 karakter, 30 etiket, 20 @ | Meta belgesi; aşılırsa Instagram hatası `INSTAGRAM_HATASI` olarak döner |
| Reels videosu | MP4/MOV, `moov` başta, H.264/HEVC, AAC (≤48 kHz), 23–60 fps, 3 sn–15 dk, ≤300 MB, önerilen 9:16 | Meta belgesi. Örnek `son-video.mp4` uygundur (1080×1920, 30 fps, H.264/AAC 48 kHz, 16,3 sn, `moov` başta) |
| Konteyner durumu sorgusu | Meta "dakikada bir, en fazla 5 dk" önerir | Araç 10 sn aralıkla en fazla 300 sn sorar (kısa videoda yayın daha erken biter; her yayında en fazla 30 sorgu) |

Bir konteyner 24 saat içinde yayınlanmazsa Instagram onu `EXPIRED` yapar; yayınlanmamış konteyner hesapta görünmez ve kotadan düşmez.

## Yapay zekâ etiketi

Meta belgesinde (`ig-user/media`, "AI Content") parametrenin adı **`is_ai_generated`** ("An optional parameter to provide a self-disclosure of AI usage in the post"). Araç, videonun `sahne-plani.json` dosyasında `wan-uret` veya `gorsel-uret` sahnesi varsa `is_ai_generated=true` gönderir; yoksa göndermez. `sahne-plani.json` okunamazsa güvenli taraf seçilir (etiket eklenir), çünkü yapay zekâ içeriğinin etiketsiz paylaşılması kurala aykırıdır.

## Deneme sonuçları

**Gerçek yayın (2026-12-02, test hesabı `@bilim.ajansi`):** Örnek `son-video.mp4`, test onay listesinde `v-2026-12-04-1` kaydı `onaylandi` (`karar_veren: "lider-test"`) yapılarak yayınlandı.

| Adım (Docker log zamanı) | Süre |
|---|---|
| İş başladı → onay kontrolü geçti | < 1 sn |
| Tünel açıldı (`cloudflared` adres aldı) | ~5 sn |
| Video tünelden erişilebilir oldu (genel DNS ile doğrulama) | ~25 sn |
| Reels konteyneri oluşturuldu → `FINISHED` (Instagram videoyu tünelden indirip işledi) | ~41 sn |
| `media_publish` → `permalink` → tünel kapandı | ~1 sn |
| **Toplam** | **~73 sn** |

- Sonuç: `medya_id: 18016780997984943`, `permalink: https://www.instagram.com/reel/DgcrKHFB0Sp/`, `yayin_modu: "gercek"`. Gönderi tarayıcıda açılıyor, video sesiyle oynuyor; açıklama onay kaydındaki `aciklama_metni` ve `etiketler`le aynı.
- Onay kaydı `yayinlandi` + `yayin` (`medya_id`, `permalink`, `zaman`); `yayin.json` yazıldı; diğer dört kayıt değişmedi; dosyalar şemaya uygun.
- Yayın sırasında tünel adresinde yalnızca video sunuldu (`200/206 video/mp4`, diğer yollar `404`); yayın bittikten 5 sn sonra video adresi `530`.
- Docker log'unda ve yanıtlarda anahtar değeri: **0** eşleşme.
- Aynı gün yarıda kesilen bir denemede servis, Instagram konteyneri `FINISHED` olduktan sonra ve `media_publish`'ten önce durduruldu; o konteyner yayınlanmadı (hesapta görünmez, Instagram 24 saatte `EXPIRED` yapar). Bu da T2'yi ayrıca doğruladı.

**Sahte mod ve onay kontrolü (internet erişimi olmayan konteyner, `--network none`):** Örnek istek + örnek liste (`bekliyor`), `reddedildi`, `yayinlandi` ve listede olmayan video → `ONAY_YOK`; liste SHA-256 özeti istek öncesi ve sonrası aynı, kilit klasörü ve `yayin.json` oluşmadı. Onaylı test listesiyle sahte yayın `tamamlandi` (`medya_id: "sahte-v-2026-12-04-1"`); ikinci gönderim `ONAY_YOK`; video dosyası yokken `VIDEO_BULUNAMADI` (kayıt `yayin_hatasi`); mod yokken sahte; `yayin_hatasi` kaydı yeniden yayınlandı ve `hata` kaldırıldı; kilit varken iş bekledi, kilit altında yeniden okudu (başka yazıcının değişikliği korundu), bayat kilit kaldırıldı.

**Birim testleri:** Vitest, 27 test (Graph API ve tünel taklit edilerek; hata eşlemesi, çift yayın engeli, yayın sonrası kayıt hatası, anahtarın hiçbir yanıtta ve kayıtta geçmemesi dahil).

## 2026-12-16: Doğrudan yüklemeye geçiş

- **Sorun:** Onaylanan iki video (`v-2026-12-16-1`, `v-2026-12-16-4`) altı denemede `TUNEL_ACILAMADI` (ENOTFOUND) ile yayınlanamadı.
- **Kök neden (ölçüm):** `cloudflared 2026.11.0` Cloudflare'e bağlanıyor (`Registered tunnel connection`, `fra10`, bağlantı ön kontrolleri geçti) ve `https://<rastgele>.trycloudflare.com` adresini veriyor; ancak bu ada 200 sn boyunca hiç DNS kaydı açılmadı: 1.1.1.1 ve 8.8.8.8 `NXDOMAIN`, Cloudflare DoH `Status 3`; DNS'siz, doğrudan Cloudflare kenar IP'sine SNI ile istek `530` / hata `1016`. Sorun Cloudflare tarafındadır, kodda veya yerel ağda değildir. (DoH, yerel ağın DNS'ini dışarıda bırakır.)
- **Çözüm:** Varsayılan yol doğrudan yükleme oldu (`INSTAGRAM_YUKLEME_YONTEMI=dogrudan`); tünel yolu `tunel` değeriyle yedek olarak kaldı. Yayınsız deneme (yalnızca konteyner + yükleme, `media_publish` yok): resumable konteyner `200 {id, uri}`, 6,26 MB yükleme `200 {"success":true}`, durum ilk sorguda `FINISHED`; `caption`, `share_to_feed` ve `is_ai_generated` resumable konteynerde kabul edildi.
- **Canlı doğrulama:** Panelden yeniden deneme ile `v-2026-12-16-1` (`2026-12-16-9`) ve `v-2026-12-16-4` (`2026-12-16-10`) gerçek modda ~40 sn içinde yayınlandı; onay listesi `yayinlandi`, `yayin.json` yazıldı.
- **Testler:** Vitest 32/32 (5 yeni doğrudan yükleme testi: varsayılan yöntem, `uri` yokken varsayılan adres, reddedilen yükleme → `INSTAGRAM_HATASI` + `yayin_hatasi`, `rupload.facebook.com` dışı adrese video ve anahtar gönderilmemesi, anahtarın kayıtlarda geçmemesi).

## Alternatifler ve ücretli seçenekler (yalnızca bilgi)

- **Doğrudan yükleme (resumable upload):** Unified/Facebook Login yolunda `upload_type=resumable` ile video `rupload.facebook.com` adresine baytlarıyla yüklenebilir; herkese açık adres ve tünel gerekmez. Issue Quick Tunnel istediği için başta kullanılmadı; 2026-12-16'dan beri varsayılan yoldur (yukarıdaki bölüm).
- **ngrok ücretsiz sabit adresi:** Hesap ve `NGROK_AUTHTOKEN` gerekir (yeni bir gizli değer); ücretsiz planda tek sabit alan adı ve bant genişliği sınırı vardır.
- **Cloudflare adlandırılmış tünel:** Ücretsizdir ama Cloudflare hesabı ve kendi alan adı gerekir.
- **Facebook Login for Business:** Instagram hesabının bir Facebook sayfasına bağlanmasını gerektirir; bu projede gerekmedi.
- **Ücretli:** Video için bulut depolama/CDN (S3, Cloudflare R2 ücretli kullanım), ngrok ücretli planları, Buffer/Later/Hootsuite gibi zamanlama servisleri. Proje kuralı gereği kullanılmadı.
