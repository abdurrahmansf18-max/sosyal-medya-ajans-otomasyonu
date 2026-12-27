// Örnek sahne: Yuvarlanan tekerleğin çemberindeki bir nokta sikloid çizer.
// Tekerlek kaymadan bir tam tur atar; işaretli nokta parlak bir iz bırakır. Kamera tekerleği izler,
// sonda geri çekilip kemerin tamamını gösterir ve orada durur.
// Gösterdiği teknikler: denklemden hesaplanan doğru hareket (x = r(θ − sin θ), y = r(1 − cos θ)),
// zamanla uzayan iz (TubeGeometry + setDrawRange), metal malzeme ve EK.RoomEnvironment yansıması,
// EK.RoundedBoxGeometry ray, EK.UnrealBloomPass ile parlayan iz, geniş hareketi dikey kadraja sığdıran kamera.

export default function olustur({ THREE, EK, donanim, canvas, genislik, yukseklik, sure = 6 }) {
  const gpu = donanim === 'gpu';
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(genislik, yukseklik, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const sahne = new THREE.Scene();
  sahne.background = new THREE.Color(0x080c16);
  sahne.fog = new THREE.FogExp2(0x080c16, 0.03);
  sahne.environment = new THREE.PMREMGenerator(renderer).fromScene(new EK.RoomEnvironment(), 0.04).texture;
  sahne.environmentIntensity = 0.55;
  const kamera = new THREE.PerspectiveCamera(42, genislik / yukseklik, 0.1, 100);

  const kenet = (x, a, b) => Math.min(b, Math.max(a, x));
  const yumusak = (x) => { const u = kenet(x, 0, 1); return u * u * (3 - 2 * u); };
  const karis = (a, b, k) => a + (b - a) * k;
  const k = sure / 6;

  sahne.add(new THREE.HemisphereLight(0xa8c8ff, 0x0a0f1a, 0.35));
  const ana = new THREE.DirectionalLight(0xffe2c0, 2.4);
  ana.position.set(2, 6, 5);
  sahne.add(ana);
  const kenar = new THREE.PointLight(0xff9a5a, 14, 0, 2);
  kenar.position.set(1, 3, -3);
  sahne.add(kenar);

  // --- Tekerlek ve yol ---
  const r = 0.55;
  const x0 = -Math.PI * r;                 // kemer x = 0 etrafında ortalanır
  const zemin = new THREE.Mesh(new THREE.PlaneGeometry(60, 60),
    new THREE.MeshLambertMaterial({ color: 0x0a1020 })); // parlamayan koyu zemin: yatayda gri bant yapmaz
  zemin.rotation.x = -Math.PI / 2;
  zemin.position.y = -0.12;
  sahne.add(zemin);
  const ray = new THREE.Mesh(new EK.RoundedBoxGeometry(2 * Math.PI * r + 2.4, 0.12, 0.5, 3, 0.03),
    new THREE.MeshStandardMaterial({ color: 0x1b2333, metalness: 0.85, roughness: 0.3 }));
  ray.position.set(0, -0.06, 0);
  sahne.add(ray);
  const raySerit = new THREE.Mesh(new THREE.BoxGeometry(2 * Math.PI * r + 2.4, 0.01, 0.015),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0x3fb8ff).multiplyScalar(1.6), toneMapped: false }));
  raySerit.position.set(0, 0.002, 0.26);
  sahne.add(raySerit);

  const tekerlek = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0xd6dde8, metalness: 0.9, roughness: 0.25 });
  const lastik = new THREE.MeshStandardMaterial({ color: 0x20242c, metalness: 0.1, roughness: 0.55 });
  tekerlek.add(new THREE.Mesh(new THREE.TorusGeometry(r - 0.045, 0.045, 16, 96), lastik));
  tekerlek.add(new THREE.Mesh(new THREE.TorusGeometry(r - 0.11, 0.022, 12, 96), metal));
  for (let i = 0; i < 6; i++) {
    const kol = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, r - 0.13, 8), metal);
    kol.position.set(Math.cos(i * Math.PI / 3) * (r - 0.13) / 2, Math.sin(i * Math.PI / 3) * (r - 0.13) / 2, 0);
    kol.rotation.z = i * Math.PI / 3 - Math.PI / 2;
    tekerlek.add(kol);
  }
  const gobek = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.09, 24), metal);
  gobek.rotation.x = Math.PI / 2;
  tekerlek.add(gobek);
  // İşaretli nokta: θ = 0'da yere değen noktadır (tekerleğin altında).
  const isaret = new THREE.Mesh(new THREE.SphereGeometry(0.05, 20, 14),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffb347).multiplyScalar(2.4), toneMapped: false }));
  isaret.position.set(0, -r, 0.05);
  tekerlek.add(isaret);
  sahne.add(tekerlek);

  // --- İz: sikloidin tamamı bir kez kurulur, renderAt yalnızca çizilen kısmı seçer ---
  const ADIM = 240, RADYAL = 8;
  const noktalar = [];
  for (let i = 0; i <= ADIM; i++) {
    const th = (i / ADIM) * Math.PI * 2;
    noktalar.push(new THREE.Vector3(x0 + r * (th - Math.sin(th)), r * (1 - Math.cos(th)), 0.05));
  }
  const iz = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(noktalar), ADIM, 0.018, RADYAL, false),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffb347).multiplyScalar(1.7), toneMapped: false }));
  iz.geometry.setDrawRange(0, 0);
  sahne.add(iz);

  let kompozit = null;
  if (gpu) {
    kompozit = new EK.EffectComposer(renderer, new THREE.WebGLRenderTarget(genislik, yukseklik, { type: THREE.HalfFloatType, samples: 4 }));
    kompozit.addPass(new EK.RenderPass(sahne, kamera));
    kompozit.addPass(new EK.UnrealBloomPass(new THREE.Vector2(genislik / 2, yukseklik / 2), 0.6, 0.35, 0.95));
    kompozit.addPass(new EK.OutputPass());
  }

  return {
    renderAt(t) {
      // Tekerlek kaymadan yuvarlanır: ilerleme = r·θ, dönüş = −θ.
      const u = yumusak((t - 0.3 * k) / (3.6 * k));
      const th = u * Math.PI * 2;
      tekerlek.position.set(x0 + r * th, r, 0);
      tekerlek.rotation.z = -th;
      iz.geometry.setDrawRange(0, Math.floor(u * ADIM) * RADYAL * 6);

      // Kamera önce tekerleği izler, sonra geri çekilip kemerin ve tekerleğin tamamını gösterir.
      // Geniş planın uzaklığı: dikey kadrajda görünen genişlik ≈ 0,43 × uzaklık (42° dikey açı, 9:16).
      const w = yumusak((t - 3.4 * k) / (1.6 * k));
      const hedefX = karis(tekerlek.position.x, 0, w);
      const uzak = karis(5.2, 10.5, w);
      kamera.position.set(hedefX + 0.6 * (1 - w), karis(1.3, 1.8, w), uzak);
      kamera.lookAt(hedefX, karis(0.55, 0.6, w), 0);

      if (kompozit) kompozit.render(1 / 30);
      else renderer.render(sahne, kamera);
    },
  };
}
