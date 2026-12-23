# Kullanıcının kaynakları

Kullanıcının verdiği örnek videolar, konu listeleri ve notlar. Dosyalar bu klasöre (`veri/hafiza/kaynaklar/`) konur; şef her kaynağı bu indekse kaydeder. Videoda kullanılacak **bilgi kaynakları** (metin, PDF, bağlantı) bu indekste değil, `kaynaklar.json`'dadır: kullanıcı panelden ekler veya şef `ajans kaynak-ekle` ile ekler. Kaynakların içeriği değiştirilmez. Şefin bir kaynaktan çıkardığı kalıcı sonuç kaynak olarak kaydedilmez; `hedefler.md` veya `kullanici-tercihleri.md`'ye dayanağıyla işlenir. Gizli bilgi ve gereksiz kişisel veri içeren kaynak kaydedilmez.

Tür değerleri: `video`, `belge`, `konu listesi`, `not`, `bağlantı`. Durum değerleri: `yeni`, `işlendi` (kalıcı sonucu hafızaya işlendi), `eski` (artık geçerli değil).

| Kaynak (dosya veya bağlantı) | Tür | Tarih | Veren | Ne için | Durum |
|---|---|---|---|---|---|
