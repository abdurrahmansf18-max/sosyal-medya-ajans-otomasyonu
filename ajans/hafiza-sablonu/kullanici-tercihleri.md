# Kullanıcının kararları ve tercihleri

Kullanıcının video biçimi, anlatım, üslup, konu seçimi ve paylaşım metniyle ilgili kalıcı tercihleri. Şef, onay listesindeki onay ve ret notlarından ve kullanıcıyla konuşmalardan çıkarır; şef ile konu, senaryo, video yönetmeni ve yayın ajanları okur. Satır silinmez: Değişen tercihin durumu güncellenir.

Durum değerleri:
- `aktif`: Ajanlar uygular.
- `değiştirildi (<tarih>: <yeni tercih>)`: Yerini yenisi aldı; uygulanmaz.
- `çelişki (<tarih>: <diğer kayıt> ile; kullanıcıya sorulacak)`: İki kayıt birbiriyle çelişiyor. İkisi de uygulanmaz; içerik kuralları geçerlidir. Kullanıcı hangisinin geçerli olduğunu söyleyince biri `aktif`, diğeri `değiştirildi` olur.
- `doğrulanmamış`: Kalıcı mı tek seferlik mi belirsiz; ajanlar yalnızca bir öneri olarak dikkate alır, kullanıcıya sorulacak.
- `kaldırıldı (<tarih>)`: Kullanıcı kaldırılmasını istedi; uygulanmaz, geçmişte görünür.
- `bilgi`: Notsuz onaylardan çıkan bilgi (ör. onaylanan konular); tercih değildir, ajanlar uygulamaz.
- `ekip talebi`: Ana yapıyla ilgili istek; `ekip-talepleri.md`'ye yazıldı, burada uygulanmaz.

| Tarih | Tercih | Dayanak | Durum | Etkilediği alanlar |
|---|---|---|---|---|
