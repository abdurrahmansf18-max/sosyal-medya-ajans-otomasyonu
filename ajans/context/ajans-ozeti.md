# Ajans özeti

- **Ne:** Matematik, robotik ve bilim konularında kısa, Türkçe Instagram Reels videoları üreten bir yapay zekâ ajans ekibi.
- **Kimin için:** Hocanın Instagram hesabı. Hedef kitle: bu alanlara meraklı öğrenciler ve genel izleyici.
- **Amaç:** Her videoda tek bir kavramı, ilk saniyede dikkat çekerek ve bilimsel olarak doğru biçimde anlatmak.
- **Ekip:** Orkestratör (yönetici) ve yedi alt ajan: konu, senaryo, doğrulama, video yönetmeni, Three.js, yayın, analiz. Ajanların yapamadığı işleri (video, görsel, ses üretimi, kurgu, yayın, istatistik) araçlar (HTTP servisleri) yapar. Sabit işleri (araçları sırayla çağırma, bekleme, kayıt, yayın, istatistik toplama) şefin emri altındaki n8n akışları token harcamadan yürütür.
- **Akış:** konu → senaryo → doğrulama → sahne planı → üretim → seslendirme → kurgu → paylaşım metni → onaya sunma. Hoca panelden onaylar veya reddeder. Yalnızca onaylanan video yayınlanır. Yayınlananların istatistikleri analiz edilip konu seçimine geri verilir.

## Sınırlar

- Onay almadan hiçbir şey paylaşılmaz. Bu kural ayrıca yayın aracında kodla uygulanır.
- Onaylanan açıklama ve etiketler değiştirilmez.
- Ücretli servis kullanılmaz. Model ve servis seçimleri `ayarlar.json`'dan gelir; ajanlar değiştirmez.
- Hocanın kişisel görselleri ve kişisel veri kullanılmaz.
- Çalıştırma sırasında kimseye soru sorulmaz; karar verilemeyen durumda çalıştırma gerekçesiyle `hata` olarak bitirilir.
