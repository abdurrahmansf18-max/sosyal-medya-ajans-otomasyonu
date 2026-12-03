# Görev haritası

Bu dosya hangi işin kimde olduğunu gösterir: düşünme gerektiren işler alt ajanlarda, sabit işler n8n akışlarında, çalıştırmaların başlatılması ve hafızanın hazırlanması çalıştırıcıdadır. Şef işleri buna göre dağıtır ve alt ajanlara istemde yalnızca burada kendileri için yazılı girdileri verir. `<K>` = çalıştırma klasörü (`veri/calistirmalar/<calistirma_id>/`).

## Şef

Sıra, denetim ve karar: alt ajanları görevlendirir, çıktılarını doğrular, n8n akışlarını başlatır, adımların ve çalıştırmanın durumunu yazar, yaşayan hafızayı günceller (`hafiza` becerisi). İçerik üretmez, sabit iş yapmaz.

## Alt ajanlar

| Ajan | İş | Çalıştırma girdileri | Okuduğu hafıza | Çıktı (şema) | Model |
|---|---|---|---|---|---|
| `konu` | Bir sonraki videonun konusunu seçer | — | `veri/hafiza/konu-gecmisi.json`, `veri/hafiza/hedefler.md`, `veri/hafiza/hoca-tercihleri.md`, `veri/onay-listesi.json`, `veri/analiz/` altındaki en yeni rapor, `context/icerik-kurallari.md` | `<K>/konu.json` (`konu`) | Sonnet |
| `senaryo` | Senaryoyu yazar; doğrulama gerekçeleriyle düzeltir | `<K>/konu.json`; düzeltmede `<K>/dogrulama-<n>.json` | `veri/hafiza/hoca-tercihleri.md`, `context/icerik-kurallari.md` | `<K>/senaryo.json` (`senaryo`) | Sonnet |
| `dogrulama` | Bilimsel doğruluk ve içerik kuralları denetimi | `<K>/senaryo.json`, `<K>/konu.json` | `context/icerik-kurallari.md` | `<K>/dogrulama-<n>.json` (`dogrulama`) | Opus |
| `video-yonetmeni` | Sahne planı ve araç istekleri | `<K>/senaryo.json`, ayarlar dosyasının yolu | `veri/hafiza/hoca-tercihleri.md` | `<K>/sahne-plani.json`, `<K>/istekler/sahne-<n>.json`, `<K>/istekler/seslendirme.json`, `<K>/istekler/kurgu.json` | Sonnet |
| `threejs` | Three.js sahne kodu | sahnenin istek dosyası | — | `<K>/sahneler/sahne-<n>.js` | Sonnet |
| `yayin` | Paylaşım metni (açıklama ve etiketler) | `<K>/senaryo.json`, `<K>/sahne-plani.json` | `veri/hafiza/hoca-tercihleri.md`, `context/icerik-kurallari.md` | `<K>/paylasim-metni.json` (`paylasim-metni`) | Sonnet |
| `analiz` | İstatistik yorumu ve konu önerileri (yalnızca analiz çalıştırmasında; çalıştırıcı başlatır) | istatistik dosyası | `veri/onay-listesi.json`, `veri/hafiza/konu-gecmisi.json` | `veri/analiz/<tarih>.json` (`analiz-raporu`) | Sonnet |

Alt ajanlar `veri/hafiza/`'ya yazmaz.

## n8n akışları (sabit işler)

| Akış | Kim başlatır | Ne yapar | Hafızaya etkisi |
|---|---|---|---|
| `uretim-ve-kurgu` | Şef (`ajans akis`) | Sahneleri sırayla üretir, seslendirir, altyazıyı aktarır, kurgular; `uretim`, `seslendirme`, `kurgu` adımlarını yazar | — |
| `onaya-sunma` | Şef (`ajans akis`) | Onay listesine `bekliyor` kaydı | Konuyu konu geçmişine ekler, eşitler |
| `yayin` | Çalıştırıcı (yayın çalıştırması) | Onaylı videoyu yayınlar | Konu geçmişini eşitler |
| `istatistik` | Çalıştırıcı (analiz çalıştırması) | İstatistikleri toplar | — |
| `zamanlama` | n8n (zamanı gelince) | İçerik ve analiz çalıştırmalarını çalıştırıcıdan başlatır | — |

## Çalıştırıcı

Çalıştırmaları sırayla başlatır. İçerik çalıştırmasının başında yaşayan hafızayı hazırlar (eksik başlangıç dosyalarını `hafiza-sablonu/`'ndan oluşturur, eski biçimdeki dosyaları kayıpsız taşır) ve konu geçmişini onay listesiyle eşitler.
