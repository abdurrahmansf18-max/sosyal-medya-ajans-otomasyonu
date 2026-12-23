# Ajans hafızası haritası

Bu dosya ajans hafızasının ana haritasıdır: Hangi bilginin nerede olduğunu ve ne zaman okunacağını gösterir. Bilgiyi tekrar etmez.

## İki katman

| Katman | Yer | İçerik | Kim yönetir | Şef |
|---|---|---|---|---|
| **Temel hafıza** (ana yapı) | `context/` (bu klasör, depoda) | Ajans kim, kurallar ve sınırlar, görev haritası, içerik kuralları, sistem kararları | Ekip; değişiklik PR ile yapılır | Salt okur, değiştiremez |
| **Yaşayan hafıza** (içerik ayrıntıları) | `veri/hafiza/` (depoya girmez; haritası `veri/hafiza/README.md`) | Kullanıcının hedefleri, tercihleri ve kararları, konu geçmişi, kullanıcının verdiği kaynaklar, ekip talepleri | Şef; kullanıcıyla konuşmalar ve çalıştırmalarla dolar | Okur ve günceller |

Kullanıcının ana yapıyla ilgili istekleri (yeni ajan türü, kuralları veya onay kuralını değiştirmek, yeni araç, n8n akışlarının yapısı) şefte uygulanmaz: `veri/hafiza/ekip-talepleri.md`'ye yazılır ve ekip tarafından ele alınır.

## Okuma düzeni

### Her çalıştırmada oku (şef)

- `context/kurallar-ve-sinirlar.md`: Değişmez kuralları, yazma yetkilerini ve katmanların sınırını uygulamak için.
- Yaşayan hafızanın "Her çalıştırmada oku" dosyaları: Çalıştırıcının istemdeki **Hazır Bağlam Özeti** bunların yerine geçer; özet yetmezse ilgili dosya açılır.

### Göreve göre oku

- `context/gorev-haritasi.md`: Bir işin hangi ajanda veya akışta olduğu belirsizse, bir talep değerlendirilirken veya talep biçimi gerektiğinde (alt ajanların girdileri ayrıca `CLAUDE.md`'dedir).
- `context/ajans-ozeti.md`: Kullanıcıyla konuşurken veya ajansın kime ve ne için içerik ürettiği gerektiğinde.
- `context/icerik-kurallari.md`: İçerik üreten veya denetleyen işlerde (şefin içerik denetimi; konu, senaryo, doğrulama ve yayın ajanları).
- `context/kararlar.md`: Bir kuralın gerekçesi gerektiğinde, iki bilgi çelişir göründüğünde veya kullanıcının bir isteğinin ana yapıya dokunup dokunmadığına karar verirken.

Alt ajanlar yalnızca `context/gorev-haritasi.md`'de kendileri için yazılı dosyaları okur.

## Harita

| Dosya | İçerik | Kim okur | Ne zaman |
|---|---|---|---|
| `ajans-ozeti.md` | Ajans kim, kime içerik üretir, amaç, ekip ve akış | Şef | Göreve göre |
| `kurallar-ve-sinirlar.md` | Değişmez kurallar, yazma yetkileri, katmanların sınırı | Şef | Her çalıştırmada |
| `gorev-haritasi.md` | Alt ajanların, n8n akışlarının ve çalıştırıcının işleri; girdiler, çıktılar ve okunan hafıza dosyaları; ajanlar arası talep biçimi | Şef; alt ajanlar talep biçimi için | Göreve göre |
| `icerik-kurallari.md` | Konu, video, senaryo, seslendirme, ekran yazısı, açıklama ve etiket kuralları | Şef; konu, senaryo, doğrulama ve yayın ajanları | İçerik işlerinde |
| `kararlar.md` | Sistem kararları: tarih, karar, gerekçe, durum, etkilediği alanlar | Şef | Gerekçe veya çelişki durumunda |

## Bu klasörü değiştirme (ekip için)

- Değişiklik yalnızca PR ile yapılır. Dosya eklenir, taşınır, yeniden adlandırılır, amacı değişir veya silinirse bu harita aynı PR'da güncellenir. Yalnızca içerik değiştiyse harita değişmez.
- Her dosyanın başında amacı yazılır ve her dosya bu haritadan ulaşılabilir olur.
- Yalnızca kesinleşmiş ve kalıcı bilgi yazılır. Çalıştırma kayıtları ve kullanıcının içerik tercihleri buraya değil, `veri/hafiza/`'ya girer.
- Kararlar `kararlar.md`'ye tarih, gerekçe ve durumla eklenir; eski karar silinmez, durumu değiştirilir.
- Gizli bilgi (parola, anahtar, token) ve kişisel veri yazılmaz.
