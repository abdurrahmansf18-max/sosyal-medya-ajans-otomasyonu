# Kullanıcının kararları ve tercihleri (örnek)

Örnek: `veri/hafiza/kullanici-tercihleri.md` (`sozlesme/ornekler/onay-listesi.json`'daki kararlardan). Boş hâli: `ajans/hafiza-sablonu/kullanici-tercihleri.md`.

Kullanıcının video biçimi, anlatım, üslup, konu seçimi ve paylaşım metniyle ilgili kalıcı tercihleri. Şef, onay listesindeki onay ve ret notlarından ve kullanıcıyla konuşmalardan çıkarır; şef ile konu, senaryo, video yönetmeni ve yayın ajanları okur. Satır silinmez: Değişen tercihin durumu güncellenir.

Durum değerleri:
- `aktif`: Ajanlar uygular.
- `değiştirildi (<tarih>: <yeni tercih>)`: Yerini yenisi aldı; uygulanmaz.
- `çelişki (<tarih>: <diğer kayıt> ile; kullanıcıya sorulacak)`: İki kayıt birbiriyle çelişiyor. İkisi de uygulanmaz; içerik kuralları geçerlidir. Kullanıcı hangisinin geçerli olduğunu söyleyince biri `aktif`, diğeri `değiştirildi` olur.
- `doğrulanmamış`: Kalıcı mı tek seferlik mi belirsiz; ajanlar yalnızca bir öneri olarak dikkate alır, kullanıcıya sorulacak.

| Tarih | Tercih | Dayanak | Durum | Etkilediği alanlar |
|---|---|---|---|---|
| 2026-11-27 | Onaylanan konular ve anlatım: matematik ve robotik, kısa ve tek kavramlı anlatım | onay · v-2026-11-27-1, v-2026-11-28-1 | aktif | konu seçimi |
| 2026-11-29 | İlk sahne gerçek görüntülü ve hareketli olmalı; ilk 5 sn'de soru veya şaşırtıcı bilgi verilmeli | ret · v-2026-11-29-1 · "Giriş çok yavaş, ilk saniyeler dikkat çekmiyor." | aktif | ilk sahne, anlatım |
| 2026-11-30 | Onaylanan konular ve anlatım: robotik, ilk sahnede hareketli gerçek görüntü | onay · v-2026-11-30-1 | aktif | konu seçimi, ilk sahne |
