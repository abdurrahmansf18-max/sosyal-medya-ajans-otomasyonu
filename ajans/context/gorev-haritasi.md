# Görev haritası

Bu dosya hangi işin kimde olduğunu gösterir: düşünme gerektiren işler alt ajanlarda, sabit işler n8n akışlarında, çalıştırmaların başlatılması ve hafızanın hazırlanması çalıştırıcıdadır. Şef işleri buna göre dağıtır ve alt ajanlara istemde yalnızca burada kendileri için yazılı girdileri verir. Bir ajan başka bir ajanın işine giren bir ihtiyaç görürse "Talepler" bölümündeki biçimle şefe bildirir. `<K>` = çalıştırma klasörü (`veri/calistirmalar/<calistirma_id>/`).

## Şef

Sıra, denetim ve karar: alt ajanları görevlendirir, çıktılarını doğrular, bitmiş videonun karelerine bakar, n8n akışlarını başlatır, adımların ve çalıştırmanın durumunu yazar, yaşayan hafızayı günceller (`hafiza` becerisi). İçerik üretmez, sabit iş yapmaz. Kullanıcıyla konuşmada (sohbet modu): durum sorularını `veri/` kayıtlarından cevaplar, içerik isteklerini hafızaya işler, ana yapı isteklerini ekip taleplerine yazar, kullanıcı isterse ayarları (`ajans ayar-degistir`) değiştirir, içerik alanı kartını taslak olarak hazırlar (`ajans alan-taslak`; kullanıcı panelde onaylar) ve `ajans calistir` ile, gerekirse o videoya özel ayarlarla, çalıştırma başlatır; video onaylamaz, yayın başlatmaz.

## Alt ajanlar

| Ajan | İş | Çalıştırma girdileri | Okuduğu hafıza | Çıktı (şema) | Model (Karma) |
|---|---|---|---|---|---|
| `konu` | Bir sonraki videonun konusunu seçer, bilgileri kaynaklarıyla toplar | Kullanıcının bu alana verdiği kaynaklar (talimatında listelenir) | `veri/hafiza/konu-gecmisi.json`, `veri/hafiza/hedefler.md`, `veri/hafiza/kullanici-tercihleri.md`, `veri/hafiza/kaynaklar/kaynak-indeksi.md`, kullanıcının kaynak metinleri (`veri/hafiza/kaynaklar/<alan>/`), `veri/onay-listesi.json`, `veri/analiz/` altındaki en yeni rapor, `context/icerik-kurallari.md` | `<K>/konu.json` (`konu`), `<K>/kaynak-notu.json` (`kaynak-notu`) | Sonnet |
| `senaryo` | Senaryoyu yazar (yalnızca kaynak notundaki bilgilerle); doğrulama gerekçeleriyle düzeltir | `<K>/konu.json`, `<K>/kaynak-notu.json`; son ret nedenleri (istemde); düzeltmede `<K>/dogrulama-<n>.json` | `veri/hafiza/kullanici-tercihleri.md`, `context/icerik-kurallari.md` | `<K>/senaryo.json` (`senaryo`) | Opus |
| `dogrulama` | Doğruluk (alan kartındaki ölçüt ve kaynak notu) ve içerik kuralları denetimi | `<K>/senaryo.json`, `<K>/konu.json`, `<K>/kaynak-notu.json`; ikinci ve üçüncü turda önceki `<K>/dogrulama-<n>.json`; aktif tercihler (istemde) | `context/icerik-kurallari.md` | `<K>/dogrulama-<n>.json` (`dogrulama`) | Opus |
| `video-yonetmeni` | Sahne planı ve araç istekleri | `<K>/senaryo.json`, ayarlar dosyasının yolu | `veri/hafiza/kullanici-tercihleri.md` | `<K>/sahne-plani.json`, `<K>/istekler/sahne-<n>.json`, `<K>/istekler/seslendirme.json`, `<K>/istekler/kurgu.json`, Three.js sahnesi varsa `<K>/ortak-gorunum.md` | Sonnet |
| `threejs` | Three.js sahne kodu (önizlemeye bakarak) | `<K>/senaryo.json`, sahnenin istek dosyası, `<K>/ortak-gorunum.md`; düzeltmede aracın hata mesajı | — | `<K>/sahneler/sahne-<n>.js` (`<K>/onizleme/sahne-<n>.jpg` önizlemesi) | Sonnet |
| `yayin` | Paylaşım metni (açıklama ve etiketler) | `<K>/senaryo.json`, `<K>/sahne-plani.json` | `veri/hafiza/kullanici-tercihleri.md`, `context/icerik-kurallari.md` | `<K>/paylasim-metni.json` (`paylasim-metni`) | Sonnet |
| `analiz` | İstatistik yorumu ve konu önerileri (yalnızca analiz çalıştırmasında; çalıştırıcı başlatır) | istatistik dosyası; en iyi ve en zayıf gönderilerin `<K>/senaryo.json`'u | `veri/onay-listesi.json`, `veri/hafiza/konu-gecmisi.json` | `veri/analiz/<tarih>.json` (`analiz-raporu`) | Sonnet |

Model sütunu varsayılan **Karma** mimarisidir; şef de Opus ile çalışır. Geçerli model ve effort panelin Ayarlar ekranından veya konuşmada şefe söylenerek seçilir (Karma, Tam Opus veya ajan ajan elle ayar) ve çalıştırmanın başında olay akışına yazılır.

Alt ajanlar `veri/hafiza/`'ya yazmaz.

**İçerik alanı:** Çalıştırıcı, çalıştırmanın alan kartını her alt ajanın talimatının sonuna ekler ("İçerik alanı" bölümü: kartın o ajanı ilgilendiren kısmı ve ajana özel ek talimat). Kart `threejs` ve `analiz` ajanlarını kapatabilir; kapalı ajan o alanın çalıştırmasında yüklenmez ve çağrılamaz. Kart en çok iki **yardımcı ajan** (`yardimci-...`) ekleyebilir: şef çağırır, araçları yalnızca Read, Glob, Grep ve Write'tır (`veri/` altına), web ve araç kullanamaz, modeli konu ajanınınkidir.

## n8n akışları (sabit işler)

| Akış | Kim başlatır | Ne yapar | Hafızaya etkisi |
|---|---|---|---|
| `uretim-ve-kurgu` | Şef (`ajans akis`) | Seslendirir ve süreyi denetler, sahneleri sırayla üretir (değişmeyen sahneyi yeniden üretmez), altyazıyı aktarır, kurgular; kurgu aracı bitmiş videoyu otomatik denetler (görüntü ve ses; `kalite-raporu.json`) ve şefin sahne karelerini çıkarır; `seslendirme`, `uretim`, `kurgu` adımlarını yazar | — |
| `onaya-sunma` | Şef (`ajans akis`) | Onay listesine `bekliyor` kaydı | Konuyu konu geçmişine ekler, eşitler |
| `yayin` | Çalıştırıcı (yayın çalıştırması) | Onaylı videoyu yayınlar | Konu geçmişini eşitler |
| `istatistik` | Çalıştırıcı (analiz çalıştırması) | İstatistikleri toplar | — |
| `zamanlama` | n8n (zamanı gelince) | İçerik ve analiz çalıştırmalarını çalıştırıcıdan başlatır | — |

## Çalıştırıcı

Çalıştırmaları sırayla başlatır. İçerik çalıştırmasının başında alanı belirler (`icerik_alani` ayarı; kart `durum.json`'a ve olay akışına yazılır), yaşayan hafızayı hazırlar (eksik başlangıç dosyalarını `hafiza-sablonu/`'ndan oluşturur, eski biçimdeki dosyaları kayıpsız taşır) ve konu geçmişini onay listesiyle eşitler. Kullanıcının konuşmada istediği ayar değişikliklerini, şefin önerilerini ve alan kartı taslaklarını yazar; isteğin gerçekten kullanıcıdan geldiğini denetler. Bağlı hesabı olmayan alanın videosunu yayına göndermez.

## Talepler

Alt ajanlar birbirini çağıramaz; her iş şeften geçer. Bir ajan işini yaparken **başka bir ajanın veya akışın görevine giren** bir sorun ya da ihtiyaç görürse onu kendisi yapmaz, başkasının dosyasını değiştirmez; yanıtının sonuna aşağıdaki bloğu ekler. Kararı şef verir ve `ajans karar` ile olay akışına yazar (`talep-kabul`, `talep-red` veya `bitir`).

```text
TALEP
kimden: <talep eden ajan>
kime: <işin sahibi ajan veya akış; hiçbiri değilse "ekip">
ne: <istenen iş, tek cümle>
neden: <gerekçe: hangi girdi sorunu veya hangi kural>
engel: evet | hayır
```

- `engel: evet`: Talep karşılanmadan ajan kendi işini doğru yapamaz; çıktısını **yazmaz**.
- `engel: hayır`: Ajan işini yaptı; talep bir öneridir.
- `kime: ekip`: Hiçbir ajanın veya akışın işi değil (yeni araç, yeni ajan türü, kural değişikliği). Şef uygulamaz; `veri/hafiza/ekip-talepleri.md`'ye yazar.

Örnekler:

| Talep eden | Kime | Ne zaman |
|---|---|---|
| `senaryo` | `konu` | Konu 5–25 saniyede tek bir görselle gösterilemiyor |
| `video-yonetmeni` | `senaryo` | Bir sahnenin türü uygun değil (ör. Three.js yerine gerçek görüntü gerekiyor) |
| `dogrulama` | `konu` | Sorun senaryoda değil konunun kendisinde (alan kartının doğruluk ölçütüne göre tartışmalı) |
| `threejs` | `video-yonetmeni` | Sahne isteği Three.js ile çizilemiyor |
| `yayin` | `senaryo` | Açıklama için gereken bilgi senaryoda yok veya senaryodaki iddia videoda yok |
| `konu` | `ekip` | Alan kartının konu alanlarında uygun konu kalmadı |
