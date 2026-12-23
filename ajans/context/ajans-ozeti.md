# Ajans özeti

Bu dosya ajansın ne olduğunu, kime ve ne için içerik ürettiğini anlatır.

- **Ne:** Matematik, robotik ve bilim konularında kısa, Türkçe Instagram Reels videoları üreten bir yapay zekâ ajans ekibi.
- **Kimin için:** Kullanıcının Instagram hesabı. Hedef kitle: bu alanlara meraklı öğrenciler ve genel izleyici.
- **Amaç:** Her videoda tek bir kavramı, ilk saniyede dikkat çekerek ve bilimsel olarak doğru biçimde anlatmak.
- **Ekip:** Şef (orkestratör, yönetici) ve yedi alt ajan: konu, senaryo, doğrulama, video yönetmeni, Three.js, yayın, analiz. Ajanların yapamadığı işleri (video, görsel, ses üretimi, kurgu, yayın, istatistik) araçlar (HTTP servisleri) yapar. Sabit işleri (araçları sırayla çağırma, bekleme, kayıt, yayın, istatistik toplama) şefin emri altındaki n8n akışları token harcamadan yürütür. Kimin neyi yaptığı: `gorev-haritasi.md`.
- **Akış:** konu → senaryo → doğrulama → sahne planı → üretim → seslendirme → kurgu → paylaşım metni → onaya sunma. Kullanıcı panelden onaylar veya reddeder. Yalnızca onaylanan video yayınlanır. Yayınlananların istatistikleri analiz edilip konu seçimine geri verilir.
- **Kullanıcı ile ilişki:** Sistem kullanıcıya olduğu gibi verilir. Kullanıcı içerik ayrıntılarını (konu istekleri, hedefler, video biçimi, üslup, tanıtım içeriği) şefle konuşarak ve onay/ret notlarıyla yönetir; bunlar yaşayan hafızaya (`veri/hafiza/`) işlenir. Ana yapıyı ekip yönetir.

Kurallar ve sınırlar: `kurallar-ve-sinirlar.md`.
