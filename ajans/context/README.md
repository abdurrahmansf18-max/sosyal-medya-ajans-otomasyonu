# Ajans hafızası haritası

Bu klasör ajansın **kalıcı hafızasıdır**: kim olduğumuz, içerik kuralları ve kararlar. Orkestratör her çalıştırmanın başında bu haritayı ve aşağıdaki dosyaları okur. Bu klasör depodadır ve çalıştırma sırasında **değiştirilmez**; değişiklik ekip tarafından PR ile yapılır.

Çalıştırmalarla dolan kayıtlar `veri/hafiza/` altındadır (depoya girmez) ve her çalıştırmanın sonunda orkestratör tarafından güncellenir.

## Her çalıştırmada oku

| Dosya | İçerik |
|---|---|
| `context/ajans-ozeti.md` | Ajans kim, kime içerik üretir, hedef ve sınırlar |
| `context/icerik-kurallari.md` | Video, senaryo, seslendirme, açıklama ve etiket kuralları |
| `context/kararlar.md` | Ajansın çalışma kararları (modeller, araçlar, onay kuralı) |

## Çalıştırmalarla dolan hafıza (`veri/hafiza/`)

| Dosya | Kim yazar | Kim okur | İçerik |
|---|---|---|---|
| `veri/hafiza/konu-gecmisi.json` | Çalıştırıcı (çalıştırma başında eşitleme), n8n "Onaya sunma" ve "Yayın" akışları (konu ekleme, eşitleme) | Konu ajanı | İşlenen konular, alanları ve onay durumları (şema: `konu-gecmisi`) |
| `veri/hafiza/hoca-tercihleri.md` | Orkestratör | Konu ve senaryo ajanları | Onay listesindeki karar ve ret notlarından çıkarılan tercihler |
| `veri/onay-listesi.json` | n8n "Onaya sunma" akışı, panel, `instagram-yayinla` | Herkes | Onaya sunulan videolar ve hocanın kararları |
| `veri/analiz/<tarih>.json` | Analiz ajanı | Konu ajanı | Yayınlanan gönderilerin istatistik yorumu ve konu önerileri |

Dosya yoksa ilk çalıştırmadır: Konu geçmişi boş kabul edilir; `hoca-tercihleri.md` orkestratör tarafından oluşturulur.
