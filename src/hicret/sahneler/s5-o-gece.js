// 5. O gece: sade bir evin penceresinde titreyen kandil ışığı; dışarıda duvar dibine düşen uzun gölgeler
// (gölgeyi düşüren figürler görünmez — yalnızca gölge). Kapı yavaşça aralanır, içeriden sıcak ışık sızar;
// hiç kimse görünmez. Ardından ay ışığında kumda güneye doğru uzaklaşan iki çift ayak izi.
import * as THREE from 'three';
import { makeSky, makeStars, makeMoon } from '../ortak/gokyuzu.js';
import { makeTerrain, dunes, farMountains } from '../ortak/arazi.js';
import { makeHuman, poseHuman } from '../ortak/figurler.js';
import { makeKandil } from '../ortak/yapilar.js';
import { cameraTrack, smoothstep, ease, faceColors, makeRand, mat, fbm2 } from '../ortak/yardimci.js';

export async function create({ W, H, dur }) {
  const rand = makeRand(5);
  // ---------------- A: ev ----------------
  const A = new THREE.Scene();
  A.fog = new THREE.FogExp2(new THREE.Color(0x0c1226), 0.02);
  A.background = new THREE.Color(0x0c1226);
  const camA = new THREE.PerspectiveCamera(42, W / H, 0.1, 3000);
  const MOON = new THREE.Vector3(0.35, 0.33, 1).normalize(); // kameranın arkasından, alçak
  const sky = makeSky({ zen: [0.004, 0.008, 0.03], mid: [0.01, 0.02, 0.065], hor: [0.02, 0.03, 0.08], horSun: [0.04, 0.05, 0.09], sunDir: MOON, milky: 0.6 });
  const stars = makeStars({ scale: H / 1080, seed: 55 });
  A.add(sky.mesh, stars.mesh);
  const mud = new THREE.Color('#a8865e'), mud2 = new THREE.Color('#957452');
  const wallMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 });
  const box = (w, h, d, x, y, z) => {
    const g = faceColors(new THREE.BoxGeometry(w, h, d, Math.ceil(w), Math.ceil(h), Math.ceil(d)), (c, x, y, z) => c.copy(mud).lerp(mud2, 0.5 + 0.5 * fbm2(x * 0.7 + z * 0.3, y * 0.9, 2, 3)).multiplyScalar(0.97 + 0.04 * rand()));
    const m = new THREE.Mesh(g, wallMat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; A.add(m); return m;
  };
  // ön cephe: kapı ve pencere boşluklu duvar parçaları (iç taraf karanlık oda)
  const HW = 3.4, DZ = 0;
  box(3.2, HW, 0.5, -2.6, HW / 2, DZ);      // kapının solu
  box(1.2, HW, 0.5, 1.7, HW / 2, DZ);       // kapı ile pencere arası
  box(4.0, HW, 0.5, 5.2, HW / 2, DZ);       // pencerenin sağı
  box(1.0, 1.1, 0.5, 0.0, HW - 0.55, DZ);   // kapı üstü (kapı 1.0 x 2.3)
  box(1.2, 1.3, 0.5, 2.9, 0.65, DZ);        // pencere altı
  box(1.2, 1.3, 0.5, 2.9, HW - 0.65, DZ);   // pencere üstü
  box(11.5, 0.4, 5.5, 1.3, HW + 0.2, -2.5); // dam
  box(11.5, HW, 0.5, 1.3, HW / 2, -5.2);    // arka duvar
  box(0.5, HW, 5.4, -4.4, HW / 2, -2.6); box(0.5, HW, 5.4, 7.0, HW / 2, -2.6);
  // kiriş uçları
  for (let i = 0; i < 9; i++) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.4, 5), mat('#4a3020')); b.rotation.x = Math.PI / 2; b.position.set(-3.8 + i * 1.3, HW - 0.15, 0.4); A.add(b); }
  // zemin (sokak)
  const groundGeo = faceColors(new THREE.PlaneGeometry(80, 60, 40, 30).rotateX(-Math.PI / 2), (c, x, y, z) => c.copy(mud2).multiplyScalar(0.7 + 0.15 * rand()));
  const ground = new THREE.Mesh(groundGeo, wallMat); ground.receiveShadow = true; A.add(ground);
  // karşı taraftaki alçak duvar (kadraj dışı kalır)
  // iç oda: sıcak ışıklı iç duvar
  const inner = new THREE.Mesh(new THREE.PlaneGeometry(11, HW), new THREE.MeshStandardMaterial({ color: 0x6a4a30, roughness: 1 }));
  inner.position.set(1.3, HW / 2, -4.9); inner.receiveShadow = true; A.add(inner);
  const innerFloor = new THREE.Mesh(new THREE.PlaneGeometry(11, 5), mat('#5a3e28')); innerFloor.rotation.x = -Math.PI / 2; innerFloor.position.set(1.3, 0.01, -2.6); A.add(innerFloor);
  // kapı kanadı (menteşe solda)
  const doorPivot = new THREE.Group(); doorPivot.position.set(-0.5, 0, DZ + 0.05); A.add(doorPivot);
  const doorLeaf = new THREE.Mesh(new THREE.BoxGeometry(1.0, 2.3, 0.1, 1, 1, 1), mat('#4a3020')); doorLeaf.position.set(0.5, 1.15, 0); doorLeaf.castShadow = true; doorLeaf.receiveShadow = true; doorPivot.add(doorLeaf);
  for (let i = 0; i < 3; i++) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.06, 0.03), mat('#2e1e12')); p.position.set(0.5, 0.4 + i * 0.75, 0.065); doorPivot.add(p); }
  // pencerede kandil
  const kandil = makeKandil({ intensity: 2.2, distance: 6, scale: 1.6 });
  kandil.group.position.set(2.75, 1.32, DZ - 0.05); kandil.group.rotation.y = -0.4; A.add(kandil.group);
  const roomLight = new THREE.PointLight(0xffa050, 4, 9, 1.6); roomLight.position.set(1.8, 1.9, -2.2); A.add(roomLight);
  // kapıdan dışarı sızan sıcak ışık (gölgeli spot)
  const spill = new THREE.SpotLight(0xffb060, 0, 14, 0.9, 0.6, 1.4);
  spill.position.set(0.1, 1.6, -3.2); spill.target.position.set(0.2, 0, 5); spill.castShadow = true;
  spill.shadow.mapSize.set(1024, 1024); spill.shadow.bias = -0.001;
  A.add(spill, spill.target);
  // ay ışığı (alçak, kameranın arkasından): duvara uzun gölgeler
  const moonL = new THREE.DirectionalLight(0xbfcaff, 1.25);
  moonL.position.copy(MOON).multiplyScalar(60).add(new THREE.Vector3(0, 0, 4)); moonL.target.position.set(0, 0, 0);
  moonL.castShadow = true; moonL.shadow.mapSize.set(2048, 2048);
  Object.assign(moonL.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 140 }); moonL.shadow.camera.updateProjectionMatrix();
  moonL.shadow.bias = -0.0006; moonL.shadow.radius = 3;
  A.add(moonL, moonL.target, new THREE.HemisphereLight(0x2a3a6a, 0x1a1410, 0.45));
  // Gölgeyi düşüren ama görünmeyen bekleyenler (yalnızca gölgeleri görünür)
  const ghost = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  const waiters = [];
  for (let i = 0; i < 5; i++) {
    const h = makeHuman({ robe: '#000', sash: '#000', wear: i % 2 ? 'sarik' : 'ortu', cloth: '#000' });
    h.root.traverse((o) => { if (o.isMesh) { o.material = ghost; o.castShadow = true; o.receiveShadow = false; } });
    h.root.position.set(-4.2 + i * 2.3 + rand.range(-0.4, 0.4), 0, 6.2 + rand.range(-0.6, 0.6));
    h.root.rotation.y = Math.PI + rand.range(-0.4, 0.4);
    h.root.scale.setScalar(1.05);
    A.add(h.root); waiters.push({ h, s: rand() * 6 });
  }
  const camAT = cameraTrack([
    { t: -1, p: [3.4, 1.75, 11.5], l: [0.8, 1.4, 0], fov: 44 },
    { t: 13, p: [1.4, 1.55, 8.4], l: [0.3, 1.2, 0], fov: 42 },
  ]);

  // ---------------- B: ayak izleri ----------------
  const B = new THREE.Scene();
  B.fog = new THREE.FogExp2(new THREE.Color(0x141d38), 0.004);
  const camB = new THREE.PerspectiveCamera(46, W / H, 0.05, 6000);
  const MB = new THREE.Vector3(-0.45, 0.16, -0.88).normalize();
  const skyB = makeSky({ zen: [0.003, 0.006, 0.026], mid: [0.01, 0.02, 0.07], hor: [0.0085, 0.0152, 0.0475], horSun: [0.07, 0.055, 0.06], sunDir: MB, sunGlow: [0.12, 0.1, 0.08], milky: 1 });
  const starsB = makeStars({ scale: H / 1080, seed: 9 });
  const moonB = makeMoon({ dir: MB, size: 200 });
  B.add(skyB.mesh, starsB.mesh, moonB.mesh);
  const hB = (x, z) => 0.35 * dunes(x * 1.6, z * 1.6, { scale: 40, amp: 1.2 }) + 0.08 * fbm2(x * 0.3, z * 0.3, 2, 3) + farMountains(x, z, { r0: 650, r1: 1200, cz: -50, h: 0.8 }) + 110 * Math.exp(-(((x + 60) / 130) ** 2 + ((z + 700) / 90) ** 2));
  const sA = new THREE.Color('#b8a284'), sB = new THREE.Color('#a08a6c'), mt = new THREE.Color('#4a3e3a');
  B.add(makeTerrain({ height: hB, size: 1500, segments: 300, density: 0.04, cz: -100,
    colorFn: (c, x, y, z, ny, r) => { c.copy(sA).lerp(sB, 0.5 + 0.5 * fbm2(x * 0.1, z * 0.1, 2, 4)).lerp(mt, smoothstep(10, 60, y)); c.multiplyScalar(0.94 + 0.1 * r()); } }));
  const mL = new THREE.DirectionalLight(0xdfe4ff, 1.5); mL.position.copy(MB).multiplyScalar(100);
  B.add(mL, new THREE.HemisphereLight(0x4a5f9a, 0x2a2018, 0.95));
  // iki çift ayak izi: iki kişinin yan yana yürüyüş izi, uzaklara (güneye) doğru
  const printGeo = new THREE.CircleGeometry(1, 10); printGeo.rotateX(-Math.PI / 2);
  const dark = new THREE.InstancedMesh(printGeo, new THREE.MeshStandardMaterial({ color: 0x3e3226, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 }), 400);
  const rim = new THREE.InstancedMesh(printGeo, new THREE.MeshStandardMaterial({ color: 0x3e3226, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 }), 400);
  const dmy = new THREE.Object3D();
  let n = 0;
  const pathX = (z) => 1.2 * Math.sin(z * 0.03) + 0.4 * Math.sin(z * 0.11);
  for (const [off, ph] of [[-0.42, 0], [0.42, 0.37]]) {
    for (let k = 0; k < 190; k++) {
      const z = 2 - (k * 0.72 + ph * 0.72);
      const side = k % 2 ? 1 : -1;
      const x = pathX(z) + off + side * 0.12 + rand.range(-0.02, 0.02);
      const y = hB(x, z);
      // ön ayak (uzak yönde, −z) + topuk
      dmy.rotation.set(0, rand.range(-0.08, 0.08) + side * 0.06, 0);
      dmy.position.set(x, y + 0.01, z - 0.06); dmy.scale.set(0.075, 1, 0.115); dmy.updateMatrix(); dark.setMatrixAt(n, dmy.matrix);
      dmy.position.set(x, y + 0.01, z + 0.1); dmy.scale.set(0.055, 1, 0.07); dmy.updateMatrix(); rim.setMatrixAt(n, dmy.matrix);
      n++;
    }
  }
  dark.count = n; rim.count = n; dark.receiveShadow = true;
  B.add(rim, dark);
  const camBT = (t) => {
    const u = (t - 11.5);
    const z = 4.2 - u * 0.9;
    const x = pathX(z) + 0.9;
    camB.position.set(x, hB(x, z) + 1.5, z);
    const lz = z - 22;
    camB.lookAt(pathX(lz), hB(pathX(lz), lz) + 0.9, lz);
    camB.fov = 46; camB.updateProjectionMatrix();
  };

  return {
    update(t) {
      const wB = smoothstep(11.8, 13.2, t), wA = 1 - wB;
      const layers = [];
      if (wA > 0) {
        camAT(camA, t);
        sky.update(camA, t); stars.update(camA, t);
        kandil.update(t);
        const k = 0.9 + 0.1 * Math.sin(t * 9.1) * Math.sin(t * 3.7);
        roomLight.intensity = 4 * k;
        const open = ease(smoothstep(5.5, 10.5, t));
        doorPivot.rotation.y = 1.25 * open;
        spill.intensity = 38 * open * k;
        for (const { h, s } of waiters) {
          poseHuman(h, { bob: 0.01 * Math.sin(t * 0.8 + s), sway: 0.02 * Math.sin(t * 0.5 + s), armL: -0.1, armR: 0.05 * Math.sin(t * 0.3 + s) });
          h.headG.rotation.y = 0.3 * Math.sin(t * 0.35 + s);
        }
        layers.push({ scene: A, camera: camA, weight: wA, exposure: 1.1, bloom: 0.5, bloomThreshold: 0.9 });
      }
      if (wB > 0) {
        camBT(t);
        skyB.update(camB, t); starsB.update(camB, t); moonB.update(camB);
        layers.push({ scene: B, camera: camB, weight: wB, exposure: 1.2, bloom: 0.5 });
      }
      return { layers };
    },
  };
}
