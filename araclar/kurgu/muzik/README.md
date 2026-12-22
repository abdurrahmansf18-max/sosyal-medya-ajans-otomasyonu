# Fon müzikleri ve ses efektleri

Parçalar bu proje için yazıldı: notaları `uret/bestele.py` içindedir. Hazır kayıt, örnek müzik veya yapay zekâ müzik modeli kullanılmadı; bu yüzden telif izni veya kaynak gösterme gerekmez.

| `fon_muzigi` | Hava | Tempo |
|---|---|---|
| `merak` | Merak uyandıran, hafif (marimba, çelesta) | 100 |
| `enerjik` | Hareketli, neşeli (davul, gitar, piyano) | 120 |
| `sakin` | Yumuşak, düşündüren (elektrikli piyano) | 80 |
| `teknoloji` | Elektronik, ritmik (sentez, derin bas) | 112 |
| `ilham` | Büyüyen, etkileyici (piyano, yaylılar) | 92 |
| `oyunbaz` | Şakacı, zıplayan (pizzicato, ksilofon) | 116 |

`efekt-gecis.ogg` sahne soldurmasında, `efekt-yazi.ogg` ekran yazısı görünürken çalar; ikisi de doğrudan hesaplanan seslerdir.

## Lisans

- Besteler ve efektler: projenin kendi üretimi, deponun parçasıdır.
- Çalgı sesleri: [MuseScore_General ses bankası](https://packages.debian.org/bookworm/musescore-general-soundfont) (MIT; bazı örnekler CC0 veya kamu malı; © Frank Wen, Michael Cowgill, S. Christian Collins ve diğerleri). Ses bankasının kendisi depoda yoktur.
- FluidSynth (LGPL-2.1) yalnızca üretim sırasında çalışır.

## Yeniden üretme veya yeni parça

`bestele.py` içindeki `BESTELER`'e bir besteci ekleyin, sonra depo kökünde:

```bash
docker build -t kurgu-muzik araclar/kurgu/muzik/uret
docker run --rm --user "$(id -u):$(id -g)" -v "$PWD/araclar/kurgu/muzik:/cikti" kurgu-muzik
```

Yeni adı `sozlesme/semalar/kurgu-istegi.schema.json` ve `son-video.schema.json` içindeki `fon_muzigi` listesine, `src/ses.ts` → `MUZIKLER`'e ve video yönetmeninin talimatına ekleyin. Dışarıdan parça eklenecekse lisansı burada yazılmalı ve düzeyi -20 LUFS olmalıdır (testler denetler).
