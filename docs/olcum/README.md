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
