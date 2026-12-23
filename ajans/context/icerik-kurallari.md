# İçerik kuralları

## Konu

- Alanlar: **matematik**, **robotik**, **bilim** (fizik, astronomi, insan bedeni ve beyin, yer bilimi, bilgisayar bilimi gibi). Kimya gibi ekibin alanından uzak konular seçilmez.
- Alanlar dengeli dağılır: Son konularda en az işlenen alan önceliklidir. Kullanıcının `aktif` bir hedefi (`veri/hafiza/hedefler.md`) alan veya konu önceliği belirtiyorsa hedef geçerlidir.
- Konu daha önce işlenmiş bir konuyu tekrar etmez (aynı kavramın farklı başlığı da tekrardır).
- Konu tek bakışta gösterilebilen **tek bir kavramdır**.

## Video ve senaryo

- Toplam süre **5–25 sn** (hedef 12–18 sn). Sahne süreleri toplamı `toplam_sure`'ye eşittir. Sahne süreleri 0,1 sn'nin katıdır (30 kare/sn'de tam kare).
- **İlk sahne en fazla 5 sn** ve bir bakışta anlaşılan, dikkat çekici bir görseldir (pre-attentive: hareket, parlak renk, gerçek görüntü, şaşırtıcı ölçek). İlk 5 sn'de bir soru veya şaşırtıcı bilgi verilir. Sonraki sahneler açıklar (bilişsel).
- 2–4 sahne; 20 sn'yi aşan videoda en fazla 5. Sahne türleri:
  - `threejs`: kavramı gösteren animasyon (mekanizma, oran, geometri, grafik). Sahnede **yazı yoktur**; Türkçe yazılar kurguda eklenir.
  - `wan`: gerçekçi video. **Bir videoda en fazla bir wan sahnesi**, en fazla **5 sn**. Üretimi uzun sürer (yaklaşık 25 dk).
  - `gorsel`: yapay zekâ görseli; kurguda yakınlaştırma efektiyle hareket kazanır.
- Wan veya görsel sahnesi olan videolar Instagram'a yapay zekâ etiketiyle gönderilir (yayın aracı ekler).

## Seslendirme

- Türkçe, sade, konuşma dilinde.
- **Sayılar, formüller ve birimler kelimeyle yazılır**; seslendirme metninde rakam ve sembol bulunmaz (ör. "dört tur", "metrenin onda biri", "pi sayısı").
- Seslendirme videoya sığar: Bütün sahnelerin toplam kelime sayısı en fazla `toplam_sure × 2,5` ve hiçbir videoda 52'yi geçmez; hedef `toplam_sure × 2,1` (Türkçe ses saniyede yaklaşık iki kelime okur). Ses tek parça aktığı için sahne başına küçük taşmalar sorun değildir; her sahnenin metni kabaca kendi süresine denk gelmelidir.

## Fon müziği

- Müzik yalnızca projenin kendi parçalarından seçilir (`fon_muzigi`; liste video yönetmeninin talimatında). İnternetten müzik indirilmez, popüler şarkı kullanılmaz: Telif nedeniyle video kaldırılabilir.
- Kurgu müziği anlatımın altında tutar; açma, kapama ve seviye Ayarlar ekranındadır.

## Ekran yazısı, açıklama ve etiketler

- Ekran yazısı kısa (en fazla beş kelime) ve Türkçedir.
- Instagram açıklaması 1–3 kısa Türkçe cümledir; merak uyandıran bir soruyla başlayabilir, emoji kullanılabilir. Videoda olmayan bir iddia içermez.
- 3–8 etiket. Her etiket `#` ile başlar ve boşluk içermez.
