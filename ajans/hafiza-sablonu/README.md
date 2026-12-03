# Yaşayan hafıza haritası

Bu klasör (`veri/hafiza/`) ajansın yaşayan hafızasıdır: hocanın içerik ayrıntılarına dair kesinleşmiş bilgiler ve işlenen konuların kaydı. Depoya girmez. Şef okur ve günceller (`hafiza` becerisi); alt ajanlar yalnızca `context/gorev-haritasi.md`'de kendileri için yazılı dosyaları okur. Ana yapının hafızası `context/`'tedir ve salt okunurdur.

## Okuma düzeni

### Her çalıştırmada oku (şef)

- `veri/hafiza/hedefler.md`: Hocanın şu an geçerli hedefleri.
- `veri/hafiza/hoca-tercihleri.md`: Hocanın kararları ve tercihleri; çelişki olarak işaretlenmiş kayıtlar.
- `veri/hafiza/konu-gecmisi.json`: İşlenen konular, alanları ve onay durumları.
- `veri/onay-listesi.json`: Onaya sunulan videolar ve hocanın kararları (hafızanın girdisi; bu klasörün dışında).

### Göreve göre oku

- `veri/hafiza/ekip-talepleri.md`: Hoca ana yapıyla ilgili bir istekte bulunduğunda veya hocayla konuşurken.
- `veri/hafiza/kaynaklar/kaynak-indeksi.md`: Hocanın verdiği bir kaynak (örnek video, konu listesi, not) gerektiğinde veya yeni kaynak geldiğinde.

## Harita

| Dosya | İçerik | Kim yazar | Kim okur | Ne zaman |
|---|---|---|---|---|
| `README.md` | Bu harita | Şef (dosya eklenince, taşınınca veya kaldırılınca) | Şef | Her çalıştırmada |
| `hedefler.md` | Hocanın içerik hedefleri ve dönemsel yönlendirmeleri; geçerlilik ve durum | Şef | Şef, konu ajanı | Her çalıştırmada |
| `hoca-tercihleri.md` | Hocanın kararları ve tercihleri (video biçimi, anlatım, üslup, konu seçimi, paylaşım metni); onay ve ret notlarından ve konuşmalardan | Şef | Şef; konu, senaryo, video yönetmeni ve yayın ajanları | Her çalıştırmada |
| `konu-gecmisi.json` | İşlenen konular (şema `konu-gecmisi`) | Çalıştırıcı ve n8n akışları (`ajans` uçlarıyla) | Şef, konu ve analiz ajanları | Her çalıştırmada |
| `ekip-talepleri.md` | Hocanın ana yapıyla ilgili istekleri; şefte uygulanmaz, ekip ele alır | Şef (kayıt); ekip (durum) | Ekip, şef | Ana yapı isteğinde, konuşmada |
| `kaynaklar/kaynak-indeksi.md` | Hocanın verdiği kaynakların indeksi; dosyalar `kaynaklar/` altında | Şef (indeks); hoca veya ekip (dosyalar) | Şef, konu ajanı | Göreve göre |
| `eski/` | Biçimi değişen dosyaların taşıma öncesi kopyaları (çalıştırıcı oluşturur) | Çalıştırıcı | — | Yalnızca denetimde |

Dosyalar yoksa çalıştırıcı içerik çalıştırmasının başında `hafiza-sablonu/`'ndan oluşturur. Bir dosya eklenir, taşınır veya kaldırılırsa bu harita aynı işlemde güncellenir.
