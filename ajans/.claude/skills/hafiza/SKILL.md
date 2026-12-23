---
name: hafiza
description: Ajansın yaşayan hafızasını (veri/hafiza/) güncellemek veya denetlemek için. Çalıştırmada işlenmemiş karar, süresi dolan hedef, çelişki veya ekip talebi varsa "hafızayı güncelle" kipinde kullan; kullanıcı veya ekip "hafızayı denetle" ya da "kaynakları denetle" dediğinde ilgili kipi kullan.
---

# Hafıza becerisi

Bu beceri şefin yaşayan hafızayı (`veri/hafiza/`) güvenli biçimde güncellemesi ve denetlemesi içindir. Üç kipi vardır: **hafızayı güncelle**, **hafızayı denetle**, **kaynakları denetle**. Çalıştırmada yalnızca işlenecek bir şey varsa (işlenmemiş onay veya ret kararı, süresi dolan hedef, çelişki, ekip talebi) "hafızayı güncelle" kipini uygula.

**Yollar çalışma dizinine (`/app`) görelidir; bu becerinin klasörüne göre değil.** Ör. `veri/hafiza/kullanici-tercihleri.md` = `/app/veri/hafiza/kullanici-tercihleri.md`.

## Ortak ilkeler

- Önce `veri/hafiza/README.md` haritasını oku. Temel hafıza (`context/`) salt okunurdur; ona yazmaya çalışma.
- Dosyaları **Write** veya **Edit** aracıyla yaz; Bash ile dosya yazma.
- Yalnızca kesinleşmiş ve gelecekte yeniden kullanılacak bilgiyi işle. Çalıştırma ayrıntılarını, geçici bilgileri, reddedilmiş seçenekleri ve konuşmanın tamamını kopyalama.
- **Satır silme.** Değişen kaydın yalnızca `Durum` sütununu güncelle (ör. `değiştirildi (<tarih>: ...)`, `süresi doldu`).
- **Kalıcı mı geçici mi belirsizse:** Çalıştırmada soru sormazsın; kaydı `doğrulanmamış` durumuyla yaz. Kullanıcıyla konuşmada ise kullanıcıya sor ve cevaba göre yaz.
- **Çelişki fark edersen sessizce seçme:** Yeni kaydı ekle; yeni ve eski kaydın durumunu `çelişki (<tarih>: <diğer kayıt> ile; kullanıcıya sorulacak)` yap. Çelişkiyi tek satırla bildir: `Hafızada çelişki: <eski> ↔ <yeni>.`
- **Ana yapıyla ilgili istekler** (onaysız paylaşım, ajan ekleme, kuralları, onay kuralını veya içerik kurallarını değiştirme, yeni araç, n8n akışları): Tercihlere veya hedeflere işleme; `veri/hafiza/ekip-talepleri.md`'ye `yeni` durumuyla yaz.
- Gizli bilgi (parola, anahtar, token) ve gereksiz kişisel veri yazma.
- Hafızaya bir dosya ekler, taşır veya kaldırırsan `veri/hafiza/README.md` haritasını aynı işlemde güncelle.
- Bugünün tarihi için `date +%F` çalıştır.

## Hafızayı güncelle

Çalıştırmada işlenecek bir şey olduğunda ve kullanıcı istediğinde uygulanır.

1. `veri/onay-listesi.json`'u ve `veri/hafiza/kullanici-tercihleri.md`'yi oku.
2. Onay listesinde `karar` alanı olan ve `video_id`'si tercihler dosyasının `Dayanak` sütununda henüz geçmeyen her karar için:
   - **Notlu karar:** Nottan kalıcı ve somut bir tercih çıkar (ilk sahne, konu seçimi, anlatım, süre, video biçimi, ekran yazısı, paylaşım metni). Tabloya bir satır ekle:
     `| <karar tarihi> | <somut tercih> | <onay|ret> · <video_id> · "<not>" | <durum> | <etkilediği alanlar> |`
     Durum: Tercih açıksa `aktif`; yalnızca o videoya özgü mü kalıcı mı belirsizse `doğrulanmamış`.
   - **Notsuz kararlar:** Tercih üretmez. Bu güncellemedeki notsuz onayları tek bir satırda topla: `| <tarih> | Onaylanan konular ve anlatım: <kısa özet> | onay · <video_id'ler> | aktif | konu seçimi |`. Notsuz ret için ayrı satır ekle: `| <tarih> | Reddedilen konu veya anlatım: <kısa özet> (neden belirtilmedi) | ret · <video_id> | doğrulanmamış | konu seçimi |`.
   - **Not ana yapıyla ilgiliyse** (ör. "bundan sonra onaysız paylaş"): tercih yazma; ekip taleplerine yaz. Dayanak sütununa yine `video_id` geçsin diye tercihler dosyasına `| <tarih> | — (ana yapı isteği; ekip taleplerine yazıldı) | <karar> · <video_id> · "<not>" | ekip talebi | — |` satırı ekle.
3. Her yeni satırı `aktif` kayıtlarla karşılaştır. Aynı alanda ters yönde bir tercih varsa (ör. eski: "ilk sahne gerçek görüntü olsun", yeni: "ilk sahnede gerçek görüntü istemiyorum") **çelişki** kuralını uygula: Eskiyi silme ve üzerine yazma.
4. `veri/hafiza/hedefler.md`: `Geçerlilik` tarihi bugünden önce olan `aktif` hedeflerin durumunu `süresi doldu` yap.
5. Kullanıcıyla konuşmada (yalnızca konuşmada) söylenen içerik isteklerini ilgili dosyaya işle: dönemsel yönlendirme → `hedefler.md` (geçerlilik süresiyle), kalıcı biçim/üslup tercihi → `kullanici-tercihleri.md` (Dayanak: `konuşma · <tarih>`), kaynak → `kaynaklar/` ve indeksi, ana yapı isteği → `ekip-talepleri.md`.
6. Sonucu tek satırla bildir: `Hafıza güncellendi: <ne değişti: eklenen tercih, çelişki, süresi dolan hedef, ekip talebi; değişiklik yoksa "değişiklik yok">.`

## Hafızayı denetle

Kullanıcı veya ekip istediğinde uygulanır. Yalnızca güvenli düzeltmeleri yap; anlam değiştiren veya silme gerektiren durumları raporla.

1. `veri/hafiza/README.md` haritasındaki dosyalarla klasördeki gerçek dosyaları karşılaştır (Glob). Haritada olmayan veya artık bulunmayan dosyaları belirle; amacı açıksa haritayı düzelt.
2. Tabloların başlıklarını ve durum değerlerini denetle; tanımsız durum değerlerini raporla.
3. Süresi geçmiş `aktif` hedefleri `süresi doldu` yap.
4. `çelişki` ve `doğrulanmamış` kayıtları listele: Bunlar kullanıcıya sorulacaklardır.
5. `ekip-talepleri.md`'deki `yeni` talepleri listele: Bunlar ekibe bildirilecektir.
6. `python3 sozlesme/dogrula.py konu-gecmisi veri/hafiza/konu-gecmisi.json` ile konu geçmişini doğrula.
7. Sonucu üç başlıkla bildir: **Düzeltildi**, **Kullanıcıya sorulacak**, **Ekibe bildirilecek**.

## Kaynakları denetle

Kullanıcı yeni kaynak verdiğinde veya istendiğinde uygulanır.

1. `veri/hafiza/kaynaklar/` altındaki dosyaları (Glob) `veri/hafiza/kaynaklar/kaynak-indeksi.md` ile karşılaştır.
2. İndekste olmayan dosya için `yeni` durumlu bir satır ekle; `Ne için` belirsizse "belirsiz; kullanıcıya sorulacak" yaz.
3. İndekste olup dosyası bulunmayan satırları raporla; satırı silme.
4. Kaynakların içeriğini değiştirme. Bir kaynaktan çıkardığın kalıcı sonucu kaynak olarak kaydetme; `hedefler.md` veya `kullanici-tercihleri.md`'ye dayanağıyla (`kaynak · <dosya>`) işle ve kaynağın durumunu `işlendi` yap.
5. Sonucu bildir: eklenen, eksik ve işlenen kaynaklar.
