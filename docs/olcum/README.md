# Üretim süresi ölçümü

`sure-analizi.mjs`, eski içerik çalıştırmalarının kayıtlarından (`veri/calistirmalar/<id>/olaylar.jsonl`, sahne sonuçları, sahne planı) videonun nerede zaman harcadığını çıkarır. Yalnızca okur; Claude veya ekran kartı kullanmaz.

```sh
docker compose exec -T orkestrator node --input-type=module - /app/veri/calistirmalar 15 < docs/olcum/sure-analizi.mjs
```

Çıktı: son 15 başarılı çalıştırmanın toplam süresi; şefin kendi süresi (alt ajan ve n8n akışı dışında kalan); alt ajanların, n8n akışlarının ve araç işlerinin süreleri; sahne türleri; Three.js'te kare başına çizim süresi; en son çalıştırmanın zaman çizelgesi.

## Ekran kartı denemeleri

Üretim yokken, servisleri durdurmadan kendi konteynerlerinde ayrı süreç olarak çalışır; çıktı tek satır JSON'dur.

- `gorsel_deneme.py`: görsel üretiminde (Z-Image-Turbo) bellek boşaltma yöntemleri; süre, tepe ekran kartı/RAM ve çıktının bugünkü yöntemle aynı olup olmadığı.
- `wan_cozme_deneme.py`: Wan videosunun çözme adımında parça boyutu ve `cudnn.benchmark`; süre, tepe ekran kartı ve bugünkü ayara göre fark (PSNR).
- `wan_cozme_deneme.py tam`: üretimin tam yolu tek süreçte (metin kodlama, transformer, çözme); transformer `use_stream` ve çözme parçası birlikte.

### Sonuçlar (RTX 4060 Laptop 8 GB, i7-13700HX, 30 GB RAM; 2026-12-25)

| Deneme | Süre | Tepe ekran kartı | Çıktı |
|---|---|---|---|
| Görsel, sıralı alt modül offload (eski) | yükleme 10 + üretim 45 = 56 sn | 1,37 GB | referans |
| Görsel, blok offload | 78 sn | 1,40 GB | birebir aynı |
| Görsel, akışlı blok offload (**seçildi**) | yükleme 8 + üretim 29 = 37 sn | 1,40 GB (RAM 22 GB) | birebir aynı |
| Görsel, akışlı yaprak offload | 43 sn | 1,37 GB | birebir aynı |
| Wan tam yol, akışsız + çözme 256/192 (eski) | 15 + 110 + 241 = 370 sn | 5,7 / 4,5 GB (RAM 19,9 GB) | referans |
| Wan tam yol, akışlı + çözme 384/320 (**seçildi**) | 16 + 93 + 181 = 298 sn | 6,0 / 7,1 GB (nvidia-smi 7,8/8 GB; RAM 11,4 GB) | gizli video aynı; PSNR 48,6 dB (en düşük 47,4), 16'dan büyük fark piksellerin %0,012'si |
| Wan çözme 256/192 + cudnn.benchmark | 240 sn | 4,5 GB | PSNR 57,3 dB, kazanç yok |
| Wan çözme 512/448, parçasız | — | bellek yetmedi | — |

Wan çözmede ekran kartı yetmezse aynı işte 256/192'ye düşülür (`araclar/wan-uret/app/providers/yerel.py`).
