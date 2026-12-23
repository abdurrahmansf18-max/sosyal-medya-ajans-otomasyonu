---
name: hafiza
description: Ajansın yaşayan hafızasını (veri/hafiza/) güncellemek veya denetlemek için. Çalıştırmada işlenmemiş karar, süresi dolan hedef, çelişki veya ekip talebi varsa; konuşmada kullanıcı bir şeyi kaydetmeni, değiştirmeni, kaldırmanı istediğinde ya da kayıt turunda "hafızayı güncelle" kipinde kullan; kullanıcı veya ekip "hafızayı denetle" ya da "kaynakları denetle" dediğinde ilgili kipi kullan.
---

# Hafıza becerisi

Bu beceri şefin yaşayan hafızayı (`veri/hafiza/`) güvenli biçimde güncellemesi ve denetlemesi içindir. Üç kipi vardır: **hafızayı güncelle**, **hafızayı denetle**, **kaynakları denetle**. Çalıştırmada yalnızca işlenecek bir şey varsa (işlenmemiş onay veya ret kararı, süresi dolan hedef, çelişki, ekip talebi) "hafızayı güncelle" kipini uygula.

**Yollar çalışma dizinine (`/app`) görelidir; bu becerinin klasörüne göre değil.** Ör. `veri/hafiza/kullanici-tercihleri.md` = `/app/veri/hafiza/kullanici-tercihleri.md`.

## Ortak ilkeler

- Önce `veri/hafiza/README.md` haritasını oku. Temel hafıza (`context/`) salt okunurdur; ona yazmaya çalışma.
- Dosyaları **Write** veya **Edit** aracıyla yaz; Bash ile dosya yazma.
- Yalnızca kesinleşmiş ve gelecekte yeniden kullanılacak bilgiyi işle. Çalıştırma ayrıntılarını, geçici bilgileri, reddedilmiş seçenekleri ve konuşmanın tamamını kopyalama.
- **Satır silme.** Değişen kaydın yalnızca `Durum` sütununu güncelle (ör. `değiştirildi (<tarih>: ...)`, `süresi doldu`, `kaldırıldı (<tarih>)`). Kapanmış ve 90 günden eski kayıtları çalıştırıcı `veri/hafiza/arsiv/`'e taşır; arşive sen yazma, eski bir karar sorulursa orada da ara.
- **Kalıcı mı geçici mi belirsizse:** Çalıştırmada soru sormazsın; kaydı `doğrulanmamış` durumuyla yaz. Kullanıcıyla konuşmada ise kullanıcıya sor ve cevaba göre yaz.
- **Çelişki fark edersen sessizce seçme:** Yeni kaydı ekle; yeni ve eski kaydın durumunu `çelişki (<tarih>: <diğer kayıt> ile; kullanıcıya sorulacak)` yap. Çelişkiyi tek satırla bildir: `Hafızada çelişki: <eski> ↔ <yeni>.`
- **Ana yapıyla ilgili istekler** (onaysız paylaşım, yeni ajan türü veya araç, kuralları, onay kuralını veya içerik kurallarını değiştirme, n8n akışları): Tercihlere veya hedeflere işleme; `veri/hafiza/ekip-talepleri.md`'ye `yeni` durumuyla yaz. Bir içerik alanının tanımı, ajanlarına ek talimat, yardımcı ajan veya kapatılan ajan hafızaya değil **alan kartına** gider (`ajans alan-taslak`, şefin talimatında "İçerik alanları").
- **İçerik alanı etiketi:** Bir hedef veya tercih yalnızca bir içerik alanı için geçerliyse (ör. yemek tariflerinde "hep tek püf noktası") `Hedef`/`Tercih` sütununu `[Alan: <kimlik>] ` ile başlat. Etiketsiz kayıt bütün alanlarda geçerlidir. Onay kararından gelen tercihte, istemdeki işlenmemiş kararlar listesi `[Alan: <kimlik>]` ile başlıyorsa ve not o alana özgüyse aynı etiketi kullan; her alana uyan bir not ("ilk sahne kısa olsun") etiketsiz yazılır, belirsizse etiketli ve `doğrulanmamış`.
- Gizli bilgi (parola, anahtar, token) ve gereksiz kişisel veri yazma.
- Hafızaya bir dosya ekler, taşır veya kaldırırsan `veri/hafiza/README.md` haritasını aynı işlemde güncelle.
- Bugünün tarihi için `date +%F` çalıştır.

## Hafızayı güncelle

Çalıştırmada işlenecek bir şey olduğunda ve kullanıcı istediğinde uygulanır.

1. `veri/onay-listesi.json`'u ve `veri/hafiza/kullanici-tercihleri.md`'yi oku.
2. Onay listesinde `karar` alanı olan ve `video_id`'si tercihler dosyasının `Dayanak` sütununda henüz geçmeyen her karar için (arşive taşınmış satırlar, `veri/hafiza/arsiv/kullanici-tercihleri.md`, de işlenmiş sayılır):
   - **Notlu karar:** Nottan kalıcı ve somut bir tercih çıkar (ilk sahne, konu seçimi, anlatım, süre, video biçimi, ekran yazısı, paylaşım metni). Tabloya bir satır ekle:
     `| <karar tarihi> | <somut tercih> | <onay|ret> · <video_id> · "<not>" | <durum> | <etkilediği alanlar> |`
     Durum: Tercih açıksa `aktif`; yalnızca o videoya özgü mü kalıcı mı belirsizse `doğrulanmamış`.
   - **Notsuz kararlar:** Tercih üretmez. Bu güncellemedeki notsuz onayları tek bir satırda topla: `| <tarih> | Onaylanan konular ve anlatım: <kısa özet> | onay · <video_id'ler> | bilgi | konu seçimi |`. `bilgi` satırı ajanlara tercih olarak verilmez; yalnızca kararın işlendiğini gösterir. Notsuz ret için ayrı satır ekle: `| <tarih> | Reddedilen konu veya anlatım: <kısa özet> (neden belirtilmedi) | ret · <video_id> | doğrulanmamış | konu seçimi |`.
   - **Not ana yapıyla ilgiliyse** (ör. "bundan sonra onaysız paylaş"): tercih yazma; ekip taleplerine yaz. Dayanak sütununa yine `video_id` geçsin diye tercihler dosyasına `| <tarih> | — (ana yapı isteği; ekip taleplerine yazıldı) | <karar> · <video_id> · "<not>" | ekip talebi | — |` satırı ekle.
3. Her yeni satırı `aktif` kayıtlarla karşılaştır. Aynı alanda ters yönde bir tercih varsa (ör. eski: "ilk sahne gerçek görüntü olsun", yeni: "ilk sahnede gerçek görüntü istemiyorum") **çelişki** kuralını uygula: Eskiyi silme ve üzerine yazma.
4. `veri/hafiza/hedefler.md`: `Geçerlilik` tarihi bugünden önce olan `aktif` hedeflerin durumunu `süresi doldu` yap.
5. Kullanıcıyla konuşmada (yalnızca konuşmada) söylenen içerik isteklerini ilgili dosyaya işle: dönemsel yönlendirme → `hedefler.md` (geçerlilik süresiyle), kalıcı biçim/üslup tercihi → `kullanici-tercihleri.md` (Dayanak: `konuşma · <tarih> · "<kullanıcının sözü, kısa>"`), kaynak → `kaynaklar/` ve indeksi, ana yapı isteği → `ekip-talepleri.md`. Kullanıcının "kaydet", "değiştir", "kaldır" istekleri için aşağıdaki bölüme bak.
6. Çalıştırmanın kullanıcı notu (istemde `Kullanıcı notu:`) bu videodan öteye geçen kalıcı bir istek içeriyorsa (ör. "bundan sonra hep kısa giriş") `kullanici-tercihleri.md`'ye Dayanak `not · <calistirma_id> · "<not>"` ile yaz. Yalnızca bu videoya özgüyse yazma; belirsizse `doğrulanmamış`.
7. Sonucu tek satırla bildir: `Hafıza güncellendi: <ne değişti: eklenen tercih, çelişki, süresi dolan hedef, ekip talebi; değişiklik yoksa "değişiklik yok">.`

## Kullanıcı "kaydet", "değiştir", "kaldır" dediğinde

Konuşmada kullanıcı hafızayı doğrudan yönetebilir. Kaydın hangi dosyaya gideceğini yukarıdaki 5. adım belirler.

- **Kaydet** ("bunu kaydet", "unutma", "bundan sonra hep"): Yeni `aktif` satır ekle. Aynı şey zaten `aktif` kayıtlıysa yeniden yazma; kayıtlı olduğunu söyle. Süreli ise hedeflere geçerlilikle yaz; kalıcı mı tek seferlik mi belirsizse önce sor.
- **Değiştir** ("artık şöyle olsun", "onun yerine"): Eski satırın durumunu `değiştirildi (<bugün>: <yeni kayıt>)` yap ve yenisini `aktif` olarak ekle.
- **Kaldır** ("bunu kaldır", "unut", "artık geçerli değil"): Satırı silme; durumunu `kaldırıldı (<bugün>)` yap. Kayıt geçmişte görünmeye devam eder.
- Kullanıcının kastettiği kayıt birden fazla satıra uyuyorsa hangisi olduğunu sor; tahminle değiştirme. Hiçbirine uymuyorsa kayıt bulunmadığını söyle.
- **"Ne hatırlıyorsun?", "hafızanda ne var?":** Geçerli hedefleri, tercihleri ve sana sorulacak (doğrulanmamış, çelişkili) kayıtları kısa liste olarak söyle; tamamının panelde **Hafıza** ekranında okunabildiğini belirt.
- **Bu yolla değişmeyenler:** Video onayı ve yayın kuralı, içerik kuralları, şefin ve ajanların talimatları. Bunlar için ekip talebi yaz; bir içerik alanına özgü ajan talimatı ise alan kartı taslağıyla değişir. Panelin Ayarlar ekranındaki seçimler (ses, model, saatler) hafızaya değil `ajans ayar-degistir` ile değişir.
- Yazdıktan sonra neyi kaydettiğini, değiştirdiğini ya da kaldırdığını tek cümleyle, gündelik dille söyle ("Tercihlerinden kaldırdım: fon müziği olmasın."); dosya adını, yolu ve Dayanak'taki kimliği kullanıcıya yazma. Çalıştırıcı değişikliği konuşmaya ayrıca "Hafızaya kaydedildi: …" satırıyla yazar; dosyaya yazmadığın bir şeyi "kaydettim" deme.

## Kayıt turu

İstem `Kayıt turu: sohbet_id=...` ile başlarsa konuşma bir süredir sessizdir ve konuşmanın bir kopyasındasın. Kullanıcı yoktur; soru sorma, ayar değiştirme, çalıştırma başlatma. Konuşmada istenip hafızaya işlenmemiş kalan şeyleri "hafızayı güncelle" kipiyle işle; kastı belirsiz kalanları `doğrulanmamış` yaz. Son yanıtın yalnızca konuşmanın kısa özeti olsun (en çok 600 karakter); çalıştırıcı onu saklar ve yeni konuşmalara bağlam olarak verir.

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

Kullanıcı yeni kaynak verdiğinde veya istendiğinde uygulanır. Videoda kullanılacak **bilgi kaynakları** (bir bağlantı, yapıştırılan metin, "bu tariflerden video yap") bu kipe girmez: onları `ajans kaynak-ekle` ile eklersin (şefin talimatı → "Kullanıcının kaynakları"); kayıtlarını (`kaynaklar/kaynaklar.json` ve alan klasörleri) elle değiştirmezsin. Bu kip konu listesi, örnek video ve not gibi yönlendirici kaynaklar içindir.

1. `veri/hafiza/kaynaklar/` altındaki dosyaları (Glob) `veri/hafiza/kaynaklar/kaynak-indeksi.md` ile karşılaştır.
2. İndekste olmayan dosya için `yeni` durumlu bir satır ekle; `Ne için` belirsizse "belirsiz; kullanıcıya sorulacak" yaz.
3. İndekste olup dosyası bulunmayan satırları raporla; satırı silme.
4. Kaynakların içeriğini değiştirme. Bir kaynaktan çıkardığın kalıcı sonucu kaynak olarak kaydetme; `hedefler.md` veya `kullanici-tercihleri.md`'ye dayanağıyla (`kaynak · <dosya>`) işle ve kaynağın durumunu `işlendi` yap.
5. Sonucu bildir: eklenen, eksik ve işlenen kaynaklar.
