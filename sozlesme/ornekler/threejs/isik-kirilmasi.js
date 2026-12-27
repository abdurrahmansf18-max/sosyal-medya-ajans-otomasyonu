// Örnek sahne: Işık havadan suya girerken kırılır (Snell yasası, n = 1,33).
// Işın soldan gelir, su yüzeyinde normale doğru bükülür, bardağın dibinde parlak bir nokta yapar;
// sonra ışının bükülmeseydi gideceği yol soluk kesikli çizgiyle belirir.
// Gösterdiği teknikler: EK.RoomEnvironment ile stüdyo yansıması, EK.RoundedBoxGeometry kaide,
// cam ve su için transmission (yalnızca donanim === 'gpu'; yazılım çiziminde yarı saydam yedek),
// EK.UnrealBloomPass ile ışın parlaması, t'ye bağlı yumuşak kamera, 9:16 güvenli kadraj.

export default function olustur({ THREE, EK, donanim, canvas, genislik, yukseklik, sure = 5 }) {
  const gpu = donanim === 'gpu';
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(genislik, yukseklik, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;

  const sahne = new THREE.Scene();
  sahne.background = new THREE.Color(0x070b14);
  sahne.fog = new THREE.FogExp2(0x070b14, 0.03);
  // Stüdyo ortamı: metal, cam ve su çevredeki ışık panellerini yansıtır. Bir kez kurulur.
  const pmrem = new THREE.PMREMGenerator(renderer);
  sahne.environment = pmrem.fromScene(new EK.RoomEnvironment(), 0.04).texture;
  sahne.environmentIntensity = 0.5;

  const kamera = new THREE.PerspectiveCamera(42, genislik / yukseklik, 0.1, 100);

  // --- Yardımcılar ---
  const kenet = (x, a, b) => Math.min(b, Math.max(a, x));
  const yumusak = (x) => { const u = kenet(x, 0, 1); return u * u * (3 - 2 * u); };
  const karis = (a, b, k) => a + (b - a) * k;
  const k = sure / 5; // zaman çizelgesi sahne süresine göre ölçeklenir

  // --- Işıklar: sıcak ana ışık, mavi kenar ışığı, yumuşak dolgu ---
  sahne.add(new THREE.HemisphereLight(0x9ec9ff, 0x0a0f1a, 0.35));
  const ana = new THREE.DirectionalLight(0xffe2c0, 2.2);
  ana.position.set(3, 5, 4);
  sahne.add(ana);
  const kenar = new THREE.PointLight(0x5fb8ff, 40, 0, 2);
  kenar.position.set(-3, 2.5, -3);
  sahne.add(kenar);

  // --- Zemin ve kaide (kaidenin üstü y = 0) ---
  const zemin = new THREE.Mesh(new THREE.PlaneGeometry(60, 60),
    new THREE.MeshLambertMaterial({ color: 0x0a1020 })); // parlamayan koyu zemin: yatayda gri bant yapmaz
  zemin.rotation.x = -Math.PI / 2;
  zemin.position.y = -0.3;
  sahne.add(zemin);
  const kaide = new THREE.Mesh(new EK.RoundedBoxGeometry(2.0, 0.3, 2.0, 4, 0.06),
    new THREE.MeshStandardMaterial({ color: 0x1a2233, metalness: 0.8, roughness: 0.32 }));
  kaide.position.y = -0.15;
  sahne.add(kaide);
  const serit = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.012, 8, 96),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0x3fb8ff).multiplyScalar(2.2), toneMapped: false }));
  serit.rotation.x = -Math.PI / 2;
  serit.position.y = 0.002;
  sahne.add(serit);

  // --- Bardak (LatheGeometry profili: dış duvar, ağız, iç duvar, iç taban) ---
  const profil = [[0, 0], [0.6, 0], [0.62, 0.02], [0.7, 1.85], [0.685, 1.87], [0.66, 1.85], [0.58, 0.14], [0, 0.14]]
    .map(([x, y]) => new THREE.Vector2(x, y));
  const camMalzeme = gpu
    ? new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0, roughness: 0.04, transmission: 1,
        thickness: 0.12, ior: 1.5, specularIntensity: 1 })
    : new THREE.MeshPhysicalMaterial({ color: 0xcfe8ff, metalness: 0, roughness: 0.05, clearcoat: 1,
        transparent: true, opacity: 0.22, depthWrite: false });
  const bardak = new THREE.Mesh(new THREE.LatheGeometry(profil, 96), camMalzeme);
  sahne.add(bardak);

  // --- Su: yüzey y = 1.35, taban y = 0.14 ---
  const SU_UST = 1.35, SU_ALT = 0.14, N_SU = 1.33;
  const suMalzeme = gpu
    ? new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0, roughness: 0.02, transmission: 1,
        thickness: 1.1, ior: N_SU, attenuationColor: new THREE.Color(0x3d9be0), attenuationDistance: 1.2 })
    : new THREE.MeshPhysicalMaterial({ color: 0x2a7fc0, metalness: 0, roughness: 0.05,
        transparent: true, opacity: 0.4, depthWrite: false });
  const su = new THREE.Mesh(new THREE.CylinderGeometry(0.632, 0.578, SU_UST - SU_ALT, 96), suMalzeme);
  su.position.y = (SU_UST + SU_ALT) / 2;
  sahne.add(su);
  // Su yüzeyinin çizgisi: kırılmanın olduğu sınır görünür olsun.
  const yuzey = new THREE.Mesh(new THREE.TorusGeometry(0.632, 0.006, 6, 96),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0x7fd4ff).multiplyScalar(1.3), toneMapped: false }));
  yuzey.rotation.x = -Math.PI / 2;
  yuzey.position.y = SU_UST;
  sahne.add(yuzey);

  // --- Işın yolu: Snell yasasıyla hesaplanır (sabit değer yazılmaz) ---
  const t1 = THREE.MathUtils.degToRad(38);            // gelme açısı (normalle)
  const t2 = Math.asin(Math.sin(t1) / N_SU);          // kırılma açısı
  const P = new THREE.Vector3(-0.1, SU_UST, 0);        // ışının suya girdiği nokta
  const yonHava = new THREE.Vector3(Math.sin(t1), -Math.cos(t1), 0);
  const yonSu = new THREE.Vector3(Math.sin(t2), -Math.cos(t2), 0);
  const S = P.clone().addScaledVector(yonHava, -1.8);  // kadrajın sol üstünden gelir
  const boySu = (SU_UST - SU_ALT) / Math.cos(t2);
  const E = P.clone().addScaledVector(yonSu, boySu);   // bardağın dibindeki nokta

  // Işın: tabanı başlangıçta olan birim silindir; ilerlemeyi scale.y verir.
  // toneMapped:false ve 1'den büyük renk parlamanın (bloom) yalnızca ışını tutmasını sağlar.
  const isinGeo = new THREE.CylinderGeometry(0.018, 0.018, 1, 12, 1, true).translate(0, 0.5, 0);
  const isinMalz = (renk, guc) => new THREE.MeshBasicMaterial({ color: new THREE.Color(renk).multiplyScalar(guc), toneMapped: false });
  function isin(bas, yon, boy, renk, guc) {
    const m = new THREE.Mesh(isinGeo, isinMalz(renk, guc));
    m.position.copy(bas);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), yon);
    m.userData.boy = boy;
    m.scale.set(1, 1e-4, 1);
    sahne.add(m);
    return m;
  }
  const gelen = isin(S, yonHava, 1.8, 0xfff3e0, 1.8);
  const kirilan = isin(P, yonSu, boySu, 0xeaf6ff, 1.6);

  // Bükülmeseydi gideceği yol: soluk kesikli çizgi (renderAt'te yalnızca opaklığı değişir).
  const hayaliMalz = new THREE.LineDashedMaterial({ color: 0xffffff, dashSize: 0.06, gapSize: 0.05,
    transparent: true, opacity: 0, depthTest: false });
  const hayali = new THREE.Line(new THREE.BufferGeometry().setFromPoints([P, P.clone().addScaledVector(yonHava, 1.0)]), hayaliMalz);
  hayali.computeLineDistances();
  hayali.renderOrder = 5;
  sahne.add(hayali);
  // Yüzeyin normali: açılar buna göre ölçülür.
  const normal = new THREE.Line(new THREE.BufferGeometry().setFromPoints([P.clone().setY(SU_UST + 0.45), P.clone().setY(SU_UST - 0.45)]), hayaliMalz);
  normal.computeLineDistances();
  normal.renderOrder = 5;
  sahne.add(normal);

  // Giriş noktasında ve dipte parlayan noktalar
  const parlak = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffffff).multiplyScalar(2.2), toneMapped: false });
  const giris = new THREE.Mesh(new THREE.SphereGeometry(0.035, 16, 12), parlak);
  giris.position.copy(P);
  sahne.add(giris);
  const dip = new THREE.Mesh(new THREE.CircleGeometry(0.07, 32), parlak);
  dip.rotation.x = -Math.PI / 2;
  dip.position.copy(E).setY(SU_ALT + 0.003);
  sahne.add(dip);

  // --- Son işlem: parlama (yalnızca ekran kartında; yazılım çiziminde doğrudan çizim) ---
  let kompozit = null;
  if (gpu) {
    const hedef = new THREE.WebGLRenderTarget(genislik, yukseklik, { type: THREE.HalfFloatType, samples: 4 });
    kompozit = new EK.EffectComposer(renderer, hedef);
    kompozit.addPass(new EK.RenderPass(sahne, kamera));
    kompozit.addPass(new EK.UnrealBloomPass(new THREE.Vector2(genislik / 2, yukseklik / 2), 0.55, 0.35, 0.95));
    kompozit.addPass(new EK.OutputPass());
  }

  return {
    renderAt(t) {
      // Işın önce havada ilerler, sonra suda; dipte nokta yanar, en sonda hayali yol belirir.
      const a = yumusak((t - 0.4 * k) / (1.0 * k));
      const b = yumusak((t - 1.4 * k) / (0.9 * k));
      gelen.scale.y = Math.max(1e-4, a * gelen.userData.boy);
      kirilan.scale.y = Math.max(1e-4, b * kirilan.userData.boy);
      giris.scale.setScalar(a >= 1 ? 1 : 1e-4);
      dip.scale.setScalar(Math.max(1e-4, yumusak((t - 2.2 * k) / (0.4 * k))));
      hayaliMalz.opacity = 0.45 * yumusak((t - 2.7 * k) / (0.6 * k));

      // Kamera: hafif yay ve yakınlaşma, sahnenin sonunda durur.
      const c = yumusak(t / sure);
      const aci = karis(-0.28, 0.0, c);
      const uzak = karis(6.0, 5.4, c);
      kamera.position.set(Math.sin(aci) * uzak, karis(1.55, 1.2, c), Math.cos(aci) * uzak);
      kamera.lookAt(0.05, 0.95, 0);

      if (kompozit) kompozit.render(1 / 30);
      else renderer.render(sahne, kamera);
    },
  };
}
