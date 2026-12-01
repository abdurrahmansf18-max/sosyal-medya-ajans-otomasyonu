// Sahne 2: Küçük dişli 4 tur dönerken büyük dişli 1 tur döner (oran 4:1).
export default function olustur({ THREE, canvas, genislik, yukseklik }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(genislik, yukseklik, false);
  renderer.setClearColor(0x0f172a);

  const sahne = new THREE.Scene();
  const kamera = new THREE.PerspectiveCamera(45, genislik / yukseklik, 0.1, 100);
  kamera.position.set(0, 0, 14);

  sahne.add(new THREE.AmbientLight(0xffffff, 0.6));
  const isik = new THREE.DirectionalLight(0xffffff, 1.2);
  isik.position.set(4, 6, 10);
  sahne.add(isik);

  function disli(yaricap, disSayisi, renk) {
    const grup = new THREE.Group();
    const malzeme = new THREE.MeshStandardMaterial({ color: renk, metalness: 0.6, roughness: 0.35 });
    grup.add(new THREE.Mesh(new THREE.CylinderGeometry(yaricap, yaricap, 0.6, 64).rotateX(Math.PI / 2), malzeme));
    const disGeo = new THREE.BoxGeometry(0.35, 0.5, 0.6);
    for (let i = 0; i < disSayisi; i++) {
      const a = (i / disSayisi) * Math.PI * 2;
      const dis = new THREE.Mesh(disGeo, malzeme);
      dis.position.set(Math.cos(a) * (yaricap + 0.2), Math.sin(a) * (yaricap + 0.2), 0);
      dis.rotation.z = a;
      grup.add(dis);
    }
    const isaret = new THREE.Mesh(new THREE.BoxGeometry(0.18, yaricap * 0.9, 0.62), new THREE.MeshStandardMaterial({ color: 0xf8fafc }));
    isaret.position.y = yaricap * 0.45;
    grup.add(isaret);
    return grup;
  }

  const buyuk = disli(2.4, 32, 0xf59e0b);
  const kucuk = disli(0.6, 8, 0x38bdf8);
  buyuk.position.set(0, -1.2, 0);
  kucuk.position.set(0, -1.2 + 2.4 + 0.6 + 0.4, 0);
  sahne.add(buyuk, kucuk);

  const sure = 5;
  return {
    renderAt(t) {
      const ilerleme = t / sure;                    // 0 → 1
      kucuk.rotation.z = -ilerleme * 4 * Math.PI * 2; // 4 tur
      buyuk.rotation.z = ilerleme * 1 * Math.PI * 2;  // 1 tur (ters yön)
      renderer.render(sahne, kamera);
    },
  };
}
