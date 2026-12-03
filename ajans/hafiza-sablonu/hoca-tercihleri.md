# Hocanın kararları ve tercihleri

Hocanın video biçimi, anlatım, üslup, konu seçimi ve paylaşım metniyle ilgili kalıcı tercihleri. Şef, onay listesindeki onay ve ret notlarından ve hocayla konuşmalardan çıkarır; şef ile konu, senaryo, video yönetmeni ve yayın ajanları okur. Satır silinmez: Değişen tercihin durumu güncellenir.

Durum değerleri:
- `aktif`: Ajanlar uygular.
- `değiştirildi (<tarih>: <yeni tercih>)`: Yerini yenisi aldı; uygulanmaz.
- `çelişki (<tarih>: <diğer kayıt> ile; hocaya sorulacak)`: İki kayıt birbiriyle çelişiyor. İkisi de uygulanmaz; içerik kuralları geçerlidir. Hoca hangisinin geçerli olduğunu söyleyince biri `aktif`, diğeri `değiştirildi` olur.
- `doğrulanmamış`: Kalıcı mı tek seferlik mi belirsiz; ajanlar yalnızca bir öneri olarak dikkate alır, hocaya sorulacak.

| Tarih | Tercih | Dayanak | Durum | Etkilediği alanlar |
|---|---|---|---|---|
