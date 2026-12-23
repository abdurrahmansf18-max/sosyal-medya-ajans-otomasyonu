# Yaşayan hafıza haritası

Bu klasör (`veri/hafiza/`) ajansın yaşayan hafızasıdır: kullanıcının içerik ayrıntılarına dair kesinleşmiş bilgiler ve işlenen konuların kaydı. Depoya girmez. Şef okur ve günceller (`hafiza` becerisi); alt ajanlar yalnızca `context/gorev-haritasi.md`'de kendileri için yazılı dosyaları okur. Ana yapının hafızası `context/`'tedir ve salt okunurdur.

## Okuma düzeni

### Her çalıştırmada oku (şef)

- `veri/hafiza/hedefler.md`: Kullanıcının şu an geçerli hedefleri.
- `veri/hafiza/kullanici-tercihleri.md`: Kullanıcının kararları ve tercihleri; çelişki olarak işaretlenmiş kayıtlar.
- `veri/hafiza/konu-gecmisi.json`: İşlenen konular, alanları ve onay durumları.
- `veri/onay-listesi.json`: Onaya sunulan videolar ve kullanıcının kararları (hafızanın girdisi; bu klasörün dışında).

### Göreve göre oku

- `veri/hafiza/ekip-talepleri.md`: Kullanıcı ana yapıyla ilgili bir istekte bulunduğunda veya kullanıcıyla konuşurken.
- `veri/hafiza/kaynaklar/kaynak-indeksi.md`: Kullanıcının verdiği bir kaynak (örnek video, konu listesi, not) gerektiğinde veya yeni kaynak geldiğinde.
- `veri/hafiza/kaynaklar/kaynaklar.json`: Kullanıcının içerik alanlarına verdiği bilgi kaynakları (metin, PDF metni, bağlantı); kullanıcı kaynaklarını sorduğunda (`ajans kaynaklar`).
- `veri/hafiza/arsiv/`: Kullanıcı eski bir kararı veya kaldırılmış bir tercihi sorduğunda.
- `veri/sohbetler/<sohbet_id>/sohbet.json` (`ozet`): Kullanıcı önceki bir konuşmayı sorduğunda.

## Harita

| Dosya | İçerik | Kim yazar | Kim okur | Ne zaman |
|---|---|---|---|---|
| `README.md` | Bu harita | Şef (dosya eklenince, taşınınca veya kaldırılınca) | Şef | Her çalıştırmada |
| `hedefler.md` | Kullanıcının içerik hedefleri ve dönemsel yönlendirmeleri; geçerlilik ve durum | Şef | Şef, konu ajanı | Her çalıştırmada |
| `kullanici-tercihleri.md` | Kullanıcının kararları ve tercihleri (video biçimi, anlatım, üslup, konu seçimi, paylaşım metni); onay ve ret notlarından ve konuşmalardan | Şef | Şef; konu, senaryo, video yönetmeni ve yayın ajanları | Her çalıştırmada |
| `konu-gecmisi.json` | İşlenen konular (şema `konu-gecmisi`) | Çalıştırıcı ve n8n akışları (`ajans` uçlarıyla) | Şef, konu ve analiz ajanları | Her çalıştırmada |
| `ekip-talepleri.md` | Kullanıcının ana yapıyla ilgili istekleri; şefte uygulanmaz, ekip ele alır | Şef (kayıt); ekip (durum) | Ekip, şef | Ana yapı isteğinde, konuşmada |
| `kaynaklar/kaynak-indeksi.md` | Kullanıcının verdiği kaynakların indeksi; dosyalar `kaynaklar/` altında | Şef (indeks); kullanıcı veya ekip (dosyalar) | Şef, konu ajanı | Göreve göre |
| `kaynaklar/kaynaklar.json` | Bilgi kaynakları (şema `kaynaklar`); metin ve PDF kaynaklarının metni `kaynaklar/<alan_id>/<kaynak_id>.md` | Çalıştırıcı (panelden veya şefin `ajans kaynak-ekle` komutuyla); şef elle yazmaz | Konu ajanı (talimatında listelenir), doğrulama ajanı; şef `ajans kaynaklar` ile | Her içerik çalıştırmasında |
| `eski/` | Biçimi değişen dosyaların taşıma öncesi kopyaları (çalıştırıcı oluşturur) | Çalıştırıcı | — | Yalnızca denetimde |
| `arsiv/` | Kapanmış (değiştirildi, kaldırıldı, süresi doldu, bilgi, ekip talebi, uygulandı, reddedildi) ve 90 günden eski kayıtlar; dosya adları aynı | Çalıştırıcı (taşır) | Şef (eski bir karar sorulunca); panelin Hafıza ekranı | Göreve göre |

Dosyalar yoksa çalıştırıcı açılışta ve içerik çalıştırmasının başında `hafiza-sablonu/`'ndan oluşturur. Bir dosya eklenir, taşınır veya kaldırılırsa bu harita aynı işlemde güncellenir.
