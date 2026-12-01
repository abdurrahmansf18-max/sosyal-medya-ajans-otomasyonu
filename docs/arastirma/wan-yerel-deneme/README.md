# Wan yerel deneme (2026-12-01, ekip liderinin bilgisayarı)

Bilgisayar: RTX 4060 Laptop (8 GB ekran kartı belleği), 30 GB RAM, Docker (ekran kartı erişimli). Bu dosyalar `wan-uret` aracı (B1) için **bilgi ve girdidir**; aracın kendisi değildir.

| Model | Çıktı | Üretim (30 adım) | Kod çözme | En yüksek ekran kartı belleği |
|---|---|---|---|---|
| Wan2.2-TI2V-5B | 704×1280, 24 fps, 121 kare (5,04 sn) | 1334 sn (44,5 sn/adım) | 177 sn (bf16, parça parça) | 4,18 GB |
| Wan2.1-T2V-1.3B | 480×832, 16 fps, 81 kare (5,06 sn) | 691 sn (23 sn/adım) | 71 sn (float32, parça parça) | 4,21 GB |

Görülen bellek durumları:
- Metin kodlayıcı (T5) ekran kartına sığmadı → CPU'da çalıştırıldı.
- 5B video modeli tek parça sığmadı → blok blok ekran kartına taşındı (group offload).
- 5B kod çözme float32 ile ekran kartına sığmadı; CPU'ya düşünce RAM doldu ve işlem durduruldu → bf16 ve parça parça çözme başarılı.

Dosyalar: `deneme-betigi_5b.py`, `kod-cozme-betigi_5b.py`, `olcumler_5b.json`, `kareler_5b.png` (5B); `deneme-betigi_1.3b.py`, `olcumler_1.3b.json` (1.3B). 5B'nin çıktı videosu: `sozlesme/ornekler/calistirma/2026-12-04-1/sahneler/sahne-1.mp4`. 1.3B modeli liderin bilgisayarından kaldırıldı; 5B model dosyaları `wan-deneme-cache` Docker biriminde.
