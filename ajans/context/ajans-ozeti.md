# Ajans özeti

Bu dosya ajansın ne olduğunu, kime ve ne için içerik ürettiğini anlatır.

- **Ne:** Kısa, Türkçe Instagram Reels videoları üreten bir yapay zekâ ajans ekibi. Varsayılan içerik alanı **Bilim**'dir (matematik, robotik, bilim). Kullanıcı başka konularda ve amaçlarda da üretim isteyebilir: her biri bir **içerik alanıdır** ve bir **alan kartıyla** tanımlanır (ne üretildiği, amaç, konu alanları, doğruluk ölçütü, üslup, ekip ayarı). Kartı şef konuşmada hazırlar, kullanıcı panelde onaylar.
- **Kimin için:** Kullanıcının Instagram hesabı. Bilim alanında hedef kitle: bu alanlara meraklı öğrenciler ve genel izleyici; diğer alanlarda kitleyi kart belirtir. Şimdilik yalnızca Bilim alanı asıl hesaba bağlıdır; diğer alanların videoları onaya sunulur, paylaşılmaz.
- **Amaç:** Her videoda tek bir konuyu, ilk saniyede dikkat çekerek ve alanın doğruluk ölçütüne göre doğru biçimde anlatmak.
- **Ekip:** Şef (orkestratör, yönetici) ve yedi alt ajan: konu, senaryo, doğrulama, video yönetmeni, Three.js, yayın, analiz. Şef her alanda aynıdır; alan kartı Three.js ve analiz ajanlarını kapatabilir, ajanlara alana özgü ek talimat ve en çok iki yardımcı ajan ekleyebilir. Ajanların yapamadığı işleri (video, görsel, ses üretimi, kurgu, yayın, istatistik) araçlar (HTTP servisleri) yapar. Sabit işleri (araçları sırayla çağırma, bekleme, kayıt, yayın, istatistik toplama) şefin emri altındaki n8n akışları token harcamadan yürütür. Kimin neyi yaptığı: `gorev-haritasi.md`.
- **Akış:** konu → senaryo → doğrulama → sahne planı → üretim → seslendirme → kurgu → paylaşım metni → onaya sunma. Kullanıcı panelden onaylar veya reddeder. Yalnızca onaylanan video yayınlanır. Yayınlananların istatistikleri analiz edilip konu seçimine geri verilir.
- **Kullanıcı ile ilişki:** Sistem kullanıcıya olduğu gibi verilir. Kullanıcı içerik ayrıntılarını (konu istekleri, hedefler, video biçimi, üslup, tanıtım içeriği, içerik alanları) şefle konuşarak ve onay/ret notlarıyla yönetir; bunlar yaşayan hafızaya (`veri/hafiza/`) ve alan kartlarına (`veri/alanlar.json`) işlenir. Ana yapıyı ekip yönetir.

Kurallar ve sınırlar: `kurallar-ve-sinirlar.md`.
