# Three.js sahne kodu sözleşmesi

Three.js ajanı (MD) sahne kodunu yazar; `threejs-render` aracı bu kodu videoya çevirir. İkisi arasındaki biçim budur.

## Dosya

- Tek bir ES modül dosyası: `<calistirma_klasoru>/sahneler/sahne-<n>.js`
- Dosya `import` **yapmaz**. Three.js, render aracı tarafından parametre olarak verilir (Three.js sürümü: `0.170.0`).
- Varsayılan dışa aktarım, aşağıdaki biçimde bir fonksiyondur:

```js
export default function olustur({ THREE, canvas, genislik, yukseklik, fps, sure }) {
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

## Kurallar

- **Deterministik:** Görüntü yalnızca `t`'ye bağlıdır. `Date.now`, `performance.now`, `THREE.Clock`, `requestAnimationFrame` ve tohumsuz `Math.random` kullanılmaz. Rastgelelik gerekiyorsa sabit tohumlu bir üreteç yazılır.
- **Boyut:** Tuval `genislik × yukseklik` (varsayılan 1080 × 1920, 9:16), kare hızı `fps` (varsayılan 30).
- **Dış kaynak yok:** Dosya ağdan doku, model veya font yüklemez.
- **Türkçe yazı yok:** Sahnede yazı gösterilmez; Türkçe yazılar kurgu aşamasında eklenir (`ekran_yazisi`). Three.js'in hazır fontlarında Türkçe harfler yoktur.
- **Süre:** `renderAt(t)` `0 ≤ t < sure` aralığında her `t` için çağrılabilmelidir; çağrı sırası garanti edilmez.

## Örnek

`ornekler/calistirma/2026-12-04-1/sahneler/sahne-2.js`: iki dişli, 4:1 oranında döner.
