# Three.js sahne kodu sözleşmesi

Three.js ajanı (MD) sahne kodunu yazar; `threejs-render` aracı bu kodu videoya çevirir. İkisi arasındaki biçim budur.

## Dosya

- Tek bir ES modül dosyası: `<calistirma_klasoru>/sahneler/sahne-<n>.js`
- Dosya `import` **yapmaz**. Three.js ve izinli eklentiler render aracı tarafından parametre olarak verilir (Three.js sürümü: `0.170.0`).
- Varsayılan dışa aktarım, aşağıdaki biçimde bir fonksiyondur:

```js
export default function olustur({ THREE, EK, donanim, canvas, genislik, yukseklik, fps, sure }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(genislik, yukseklik, false);
  const sahne = new THREE.Scene();
  const kamera = new THREE.PerspectiveCamera(50, genislik / yukseklik, 0.1, 100);
  // ... nesneler
  return {
    renderAt(t) {          // t: saniye cinsinden zaman (0 ≤ t < sure)
      // nesneleri yalnızca t'ye göre konumlandır
      renderer.render(sahne, kamera);
    },
  };
}
```

## Parametreler

| Ad | Ne |
|---|---|
| `THREE` | Three.js çekirdeği (`three.module.js`, 0.170.0) |
| `EK` | Dondurulmuş nesne; `three/examples/jsm` 0.170.0'dan yalnızca şunlar: `EffectComposer`, `RenderPass`, `UnrealBloomPass`, `OutputPass`, `ShaderPass`, `RoomEnvironment`, `RoundedBoxGeometry` |
| `donanim` | `"gpu"` (ekran kartı) veya `"software"` (yazılım çizimi). Ağır etkiler buna göre seçilir (aşağıda) |
| `canvas`, `genislik`, `yukseklik`, `fps`, `sure` | Tuval ve isteğin değerleri |

## Kurallar

- **Deterministik:** Görüntü yalnızca `t`'ye bağlıdır. `Date.now`, `performance.now`, `THREE.Clock`, `requestAnimationFrame` ve tohumsuz `Math.random` kullanılmaz. Rastgelelik gerekiyorsa sabit tohumlu bir üreteç yazılır.
- **Boyut:** Tuval `genislik × yukseklik` (varsayılan 1080 × 1920, 9:16), kare hızı `fps` (varsayılan 30).
- **Dış kaynak yok:** Dosya ağdan doku, model veya font yüklemez.
- **Türkçe yazı yok:** Sahnede yazı gösterilmez; Türkçe yazılar kurgu aşamasında eklenir (`ekran_yazisi`). Three.js'in hazır fontlarında Türkçe harfler yoktur.
- **Süre:** `renderAt(t)` `0 ≤ t < sure` aralığında her `t` için çağrılabilmelidir; çağrı sırası garanti edilmez.
- **Donanıma göre etki:** `MeshPhysicalMaterial` `transmission` (gerçek cam ve su) ve `EffectComposer` ile son işlem (parlama) yalnızca `donanim === "gpu"` iken kurulur; yazılım çiziminde yarı saydam malzeme (`transparent`, `opacity`) ve doğrudan `renderer.render` kullanılır. Yazılım çizimi yedek yoldur; sahne iki yolda da çalışmalıdır.
- **Son işlem:** `EffectComposer` kullanılıyorsa ona `new THREE.WebGLRenderTarget(genislik, yukseklik, { type: THREE.HalfFloatType, samples: 4 })` verilir (yoksa kenarlar tırtıklı olur), son geçiş `OutputPass`'tır ve `renderAt` içinde `renderer.render` yerine `kompozit.render(1 / fps)` çağrılır.

## Önizleme

Three.js ajanı yazdığı sahneyi üretimden önce görebilir: `ajans onizleme <calistirma_id> <sahne_no>` sahnenin isteğiyle (aynı boyut ve donanım) başını, iki ara anını (sürenin %35'i ve %70'i) ve son karesini çizer ve yan yana tek görüntü olarak `<K>/onizleme/sahne-<n>.jpg`'ye yazar. Üst ve alt %22'lik yazı bantları sarı çizgiyle işaretlidir. Önizleme video üretmez; sahne hatası kodu ve kod satırıyla döner (`SAHNE_...`). Araç tarafı: `threejs-render` `POST /onizleme` (render isteği, `.jpg` çıktı ve 1–6 `zamanlar`).

## Örnekler

- `ornekler/threejs/isik-kirilmasi.js`: ışık havadan suya girerken kırılır (Snell yasası). Cam ve su (`transmission`, yazılımda yarı saydam yedek), parlayan ışın (`UnrealBloomPass`), `RoomEnvironment` yansıması, `RoundedBoxGeometry` kaide, yardımcı kesikli çizgiler.
- `ornekler/threejs/sikloid.js`: yuvarlanan tekerlekteki nokta sikloid çizer. Denklemden hesaplanan hareket, zamanla uzayan iz (`TubeGeometry` + `setDrawRange`), metal malzeme, tekerleği izleyip sonda geri çekilen kamera.
- `ornekler/calistirma/2026-12-04-1/sahneler/sahne-2.js`: iki dişli, 4:1 oranında döner (en sade sözleşme örneği; araç testleri bunu kullanır).
