// 8. Kuba ve Medine: sabah ışığı; hurma bahçeleri; hurma kütüklerinden sade, üstü açık mescit (Kuba).
// Ardından yeşil bahçeler arasında sade bir şehir: evlerde yanan kandiller, uçuşan güvercinler,
// rüzgârda dalgalanan renkli kumaşlar. Son olarak haritada yol Yesrib'e ulaşır ve ad "Medine" olur.
// İnsan figürü YOK.
import * as THREE from 'three';
import { makeSky } from '../ortak/gokyuzu.js';
import { makeTerrain, farMountains } from '../ortak/arazi.js';
import { makePalm, makeHouse, makeCloth, makeFlock } from '../ortak/yapilar.js';
import { makeMapScene } from './s3-goc.js';
import { makeRoute, ROTA_HICRET } from '../ortak/harita.js';
import { cameraTrack, smoothstep, fbm2, makeRand, bake, mat, lerp } from '../ortak/yardimci.js';

const GREEN = [new THREE.Color('#6f8a3e'), new THREE.Color('#5a7a34'), new THREE.Color('#8a9a4a')];
const SOIL = [new THREE.Color('#c9a878'), new THREE.Color('#b8946a')];
export function oasisHeight(x, z) {
  return 0.6 * fbm2(x * 0.02, z * 0.02, 3, 12) + farMountains(x, z, { r0: 380, r1: 900, cz: -100, h: 0.55 });
}
export function oasisTerrain(seed = 8) {
  return makeTerrain({ height: oasisHeight, size: 1800, segments: 280, density: 0.08, seed,
    colorFn: (c, x, y, z, ny, r) => {
      const g = fbm2(x * 0.025, z * 0.025, 3, 31);
      c.copy(SOIL[r() < 0.5 ? 0 : 1]);
      if (g > -0.05 && y < 6) c.lerp(GREEN[Math.floor(r() * 3)], smoothstep(-0.05, 0.2, g));
      c.lerp(new THREE.Color('#8a6a52'), smoothstep(15, 60, y));
      c.multiplyScalar(0.94 + 0.12 * r());
    } });
}
export function addPalms(scene, rand, { count, rx, rz, cx = 0, cz = 0, avoid = () => false, live = 0 }) {
  const staticG = new THREE.Group(); const lives = [];
  let n = 0, tries = 0;
  while (n < count && tries++ < count * 20) {
    const x = cx + rand.range(-rx, rx), z = cz + rand.range(-rz, rz);
    if (avoid(x, z)) continue;
    const p = makePalm({ h: rand.range(6, 10), seed: Math.floor(rand() * 1e6), lean: rand.range(0.05, 0.2) });
    p.group.position.set(x, oasisHeight(x, z) - 0.1, z);
    p.group.rotation.y = rand() * 6;
    if (n < live) { scene.add(p.group); lives.push(p); } else staticG.add(p.group);
    n++;
  }
  scene.add(bake(staticG));
  return lives;
}
// Sade şehir (Medine): evler, bahçeler, kumaşlar, güvercinler
export function buildCity(scene, { lit = 0.55, seed = 81 } = {}) {
  const rand = makeRand(seed);
  const town = new THREE.Group();
  const cols = ['#d8b88c', '#cfae80', '#e0c49c', '#c8a474', '#d2b386'];
  const houses = [];
  for (let gx = -6; gx <= 6; gx++) for (let gz = -6; gz <= 6; gz++) {
    const x = gx * 9 + rand.range(-1.5, 1.5), z = gz * 9 + rand.range(-1.5, 1.5);
    if (Math.hypot(x, z) > 58 || rand() < 0.3) continue;
    if (Math.abs(x) < 5 && Math.abs(z) < 5) continue; // küçük meydan
    const w = rand.range(4.5, 7), d = rand.range(4, 6.5), h = rand.range(2.8, 3.4) * (rand() < 0.25 ? 1.65 : 1);
    const hs = makeHouse({ w, d, h, color: cols[Math.floor(rand() * cols.length)], seed: Math.floor(rand() * 1e6), windows: 2, lit });
    hs.group.position.set(x, oasisHeight(x, z) - 0.15, z);
    hs.group.rotation.y = Math.floor(rand() * 4) * Math.PI / 2 + rand.range(-0.1, 0.1);
    town.add(hs.group);
    houses.push({ x, z, h, w, d, lit: hs.litWindows.length > 0 });
  }
  // yanan pencereler bake edilmez (parlak malzeme aynı kalsın diye bake birleştirir; sorun yok)
  scene.add(bake(town));
  const palms = addPalms(scene, rand, { count: 45, rx: 75, rz: 75, avoid: (x, z) => houses.some((h) => Math.abs(h.x - x) < h.w * 0.7 + 1 && Math.abs(h.z - z) < h.d * 0.7 + 1) || Math.hypot(x, z) < 6, live: 0 });
  // renkli kumaşlar (evler arasına gerili)
  const clothCols = ['#c0392b', '#e0b030', '#2e7d4f', '#2f5fa0', '#f2ead8', '#8e44ad', '#d35400'];
  const cloths = [];
  for (let i = 0; i < 16; i++) {
    const a = houses[Math.floor(rand() * houses.length)];
    const c = makeCloth({ w: rand.range(1.4, 2.6), h: rand.range(0.5, 0.9), color: clothCols[i % clothCols.length], seed: rand() * 10 });
    c.mesh.position.set(a.x + rand.range(-2, 2), oasisHeight(a.x, a.z) + a.h + 0.9, a.z + a.d / 2 + 0.6);
    c.mesh.rotation.y = rand.range(-0.6, 0.6);
    scene.add(c.mesh); cloths.push(c);
    // direkler
    for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.6, 5), mat('#5a3e28')); p.position.copy(c.mesh.position).add(new THREE.Vector3(Math.cos(c.mesh.rotation.y) * s * (c.mesh.geometry.parameters.width / 2), -0.2, -Math.sin(c.mesh.rotation.y) * s * (c.mesh.geometry.parameters.width / 2))); p.castShadow = true; scene.add(p); }
  }
  const flock = makeFlock({ count: 34, center: new THREE.Vector3(0, 0, 0), radius: 22, height: 13, seed });
  scene.add(flock.group);
  return { houses, cloths, flock, palms, update(t) { for (const c of cloths) c.update(t); flock.update(t); } };
}

function morningLights(scene, sunDir) {
  const hemi = new THREE.HemisphereLight(0xbcd4f0, 0xb89a6a, 0.95);
  const sun = new THREE.DirectionalLight(0xffe2b8, 3.0);
  sun.position.copy(sunDir).multiplyScalar(200); sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 10, far: 500 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
  scene.add(hemi, sun, sun.target);
  return { hemi, sun };
}

export async function create({ W, H, dur, project }) {
  const rand = makeRand(88);
  const sunDir = new THREE.Vector3(0.75, 0.38, -0.3).normalize();
  const skyOpts = { zen: [0.12, 0.28, 0.6], mid: [0.4, 0.58, 0.82], hor: [0.85, 0.82, 0.78], horSun: [1.0, 0.82, 0.6], sunDir, sunColor: [30, 24, 16], sunGlow: [0.8, 0.55, 0.3], sunSize: 0.9996, cloud: 0.15 };
  // ---------------- A: Kuba (hurmalık + hurma kütüğü mescit) ----------------
  const A = new THREE.Scene();
  const skyA = makeSky(skyOpts); A.add(skyA.mesh);
  A.fog = new THREE.FogExp2(new THREE.Color(0.85, 0.8, 0.72), 0.0016);
  A.add(oasisTerrain(8));
  morningLights(A, sunDir);
  const mosque = new THREE.Group();
  const trunk = mat('#7a5a3a'), trunk2 = mat('#6a4c30');
  const MW = 14, MD = 12, PH = 2.7;
  const post = (x, z, h = PH) => { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, h, 7), (Math.abs(x * 7 + z * 3) | 0) % 2 ? trunk : trunk2); p.position.set(x, h / 2, z); mosque.add(p); };
  for (let x = -MW / 2; x <= MW / 2 + 0.01; x += 0.42) { post(x, -MD / 2); if (Math.abs(x) > 1.2) post(x, MD / 2); }
  for (let z = -MD / 2 + 0.42; z < MD / 2; z += 0.42) { post(-MW / 2, z); post(MW / 2, z); }
  // kuzey tarafı gölgelik: kütük sütunlar + kiriş + hurma yaprağı örtü
  for (let x = -MW / 2 + 1.5; x < MW / 2; x += 2.3) post(x, -MD / 2 + 3.6, PH + 0.2);
  for (let x = -MW / 2; x <= MW / 2; x += 0.9) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 4.2), trunk); b.position.set(x, PH + 0.25, -MD / 2 + 2); mosque.add(b); }
  const thatch = new THREE.Mesh(new THREE.BoxGeometry(MW + 0.6, 0.22, 4.6, 12, 1, 4), mat('#8a8a4a')); thatch.position.set(0, PH + 0.42, -MD / 2 + 2); mosque.add(thatch);
  for (let i = 0; i < 26; i++) { const f = new THREE.Mesh(new THREE.BoxGeometry(rand.range(1.2, 2.2), 0.06, 0.35), mat(i % 2 ? '#6f7f3a' : '#9a8a4a')); f.position.set(rand.range(-MW / 2, MW / 2), PH + 0.56, -MD / 2 + rand.range(0.2, 4)); f.rotation.y = rand.range(-0.5, 0.5); mosque.add(f); }
  // zemin: düzlenmiş toprak avlu
  const yard = new THREE.Mesh(new THREE.BoxGeometry(MW, 0.08, MD), mat('#d2b48a')); yard.position.y = 0.02; mosque.add(yard);
  const bakedM = bake(mosque); A.add(bakedM);
  const livePalmsA = addPalms(A, rand, { count: 70, rx: 70, rz: 70, avoid: (x, z) => Math.abs(x) < MW / 2 + 4 && Math.abs(z) < MD / 2 + 4, live: 6 });
  const flockA = makeFlock({ count: 14, center: new THREE.Vector3(0, 0, 0), radius: 16, height: 11, seed: 3 }); A.add(flockA.group);
  const camA = new THREE.PerspectiveCamera(44, W / H, 0.1, 6000);
  const trA = cameraTrack([
    { t: -1, p: [26, 5.5, 22], l: [0, 1.2, 0], fov: 46 },
    { t: 9.5, p: [15, 4.2, 17], l: [0, 1.0, -1], fov: 44 },
  ]);

  // ---------------- B: Medine (şehir, bahçeler) ----------------
  const B = new THREE.Scene();
  const skyB = makeSky(skyOpts); B.add(skyB.mesh);
  B.fog = new THREE.FogExp2(new THREE.Color(0.85, 0.8, 0.72), 0.0016);
  B.add(oasisTerrain(9));
  morningLights(B, sunDir);
  const city = buildCity(B, { lit: 0.6 });
  const camB = new THREE.PerspectiveCamera(44, W / H, 0.1, 6000);
  const trB = cameraTrack([
    { t: 8, p: [-46, 16, 44], l: [0, 6, 0], fov: 44 },
    { t: 18, p: [-30, 11, 28], l: [4, 7, -4], fov: 46 },
  ]);

  // ---------------- C: harita (yol Yesrib'e ulaşır → Medine) ----------------
  const C = makeMapScene(W, H);
  const route = makeRoute(C.map.group, ROTA_HICRET, { color: [4.6, 3.0, 1.1] });
  const trC = cameraTrack([
    { t: 16.5, p: [-7, 50, 6], l: [-3, 0, -8], fov: 40 },
    { t: dur + 1, p: [-5, 40, 0], l: [-2, 0, -11], fov: 40 },
  ]);

  return {
    update(t) {
      const wB = smoothstep(8.3, 9.4, t) * (1 - smoothstep(16.8, 17.9, t));
      const wC = smoothstep(16.8, 17.9, t);
      const wA = 1 - smoothstep(8.3, 9.4, t);
      const layers = [], overlays = [];
      if (wA > 0) {
        trA(camA, t); skyA.update(camA, t); flockA.update(t);
        for (const p of livePalmsA) p.update(t);
        layers.push({ scene: A, camera: camA, weight: wA, exposure: 0.95, bloom: 0.3, bloomThreshold: 0.95 });
        overlays.push({ kind: 'label', text: 'Kuba Mescidi', ...pos2(project, new THREE.Vector3(0, 4.2, -2), camA), alpha: wA * smoothstep(2.0, 3.0, t) * (1 - smoothstep(7.4, 8.2, t)), size: 38, dy: 0 });
      }
      if (wB > 0) {
        trB(camB, t); skyB.update(camB, t); city.update(t);
        layers.push({ scene: B, camera: camB, weight: wB, exposure: 0.95, bloom: 0.4, bloomThreshold: 0.92 });
      }
      if (wC > 0) {
        trC(C.camera, t);
        route.set(lerp(0.7, 1, smoothstep(17.6, 21.5, t)), t);
        const ren = smoothstep(21.8, 23.0, t);
        const pY = project(C.map.pins.yesrib.pos, C.camera), pM = project(C.map.pins.mekke.pos, C.camera);
        overlays.push({ kind: 'label', text: 'Mekke', x: pM.x, y: pM.y, alpha: wC, size: 42 });
        overlays.push({ kind: 'label', text: 'Yesrib', x: pY.x, y: pY.y, alpha: wC * (1 - ren), size: 46 });
        overlays.push({ kind: 'label', text: 'Medine', x: pY.x, y: pY.y, alpha: wC * ren, size: 52, color: '#ffe08a' });
        C.map.pins.yesrib.glow.material.color.setRGB(3.5 + 4 * ren, 2.3 + 2.5 * ren, 0.9 + 0.8 * ren);
        layers.push({ scene: C.scene, camera: C.camera, weight: wC, exposure: 1.0, bloom: 0.5 });
      }
      return { layers, overlays };
    },
  };
}
function pos2(project, v, cam) { const p = project(v, cam); return { x: p.x, y: p.y }; }
