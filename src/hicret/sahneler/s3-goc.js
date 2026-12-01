// 3. Göç başlıyor: kabartmalı harita (Mekke → Yesrib, parlayan yol), ardından gece kum tepelerinde
// binicisiz, yüklü küçük deve kervanları uzaktan kuzeye ilerler. İnsan figürü YOK.
import * as THREE from 'three';
import { makeMap, makeRoute, ROTA_GOC } from '../ortak/harita.js';
import { makeSky, makeStars, makeMoon } from '../ortak/gokyuzu.js';
import { makeTerrain, dunes, farMountains } from '../ortak/arazi.js';
import { makeCamel, driveQuad } from '../ortak/figurler.js';
import { cameraTrack, smoothstep, fbm2, makeRand } from '../ortak/yardimci.js';

export function makeMapScene(W, H) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x120c08);
  const camera = new THREE.PerspectiveCamera(38, W / H, 0.5, 500);
  const map = makeMap(scene);
  const hemi = new THREE.HemisphereLight(0xffe8c8, 0x2a1a10, 0.8);
  const key = new THREE.DirectionalLight(0xffd8a8, 2.4);
  key.position.set(-30, 40, 25); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -35, right: 35, top: 35, bottom: -35, near: 1, far: 150 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.bias = -0.0005;
  scene.add(hemi, key);
  // masa
  const table = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: 0x2a1a10, roughness: 0.9 }));
  table.rotation.x = -Math.PI / 2; table.position.y = -1.75; table.receiveShadow = true; scene.add(table);
  return { scene, camera, map };
}

export async function create({ W, H, dur, project }) {
  // --- A: harita ---
  const A = makeMapScene(W, H);
  const route = makeRoute(A.map.group, ROTA_GOC);
  const camA = cameraTrack([
    { t: -1, p: [5, 64, 50], l: [-1, 0, 5], fov: 40 },
    { t: 10.5, p: [-3, 58, 42], l: [-1.5, 0, 3], fov: 40 },
  ]);

  // --- B: gece, kum tepeleri, kervanlar ---
  const B = new THREE.Scene();
  B.fog = new THREE.FogExp2(new THREE.Color(0x141d38), 0.0016);
  const camB = new THREE.PerspectiveCamera(30, W / H, 0.1, 6000);
  const MOON = new THREE.Vector3(0.5, 0.2, -1).normalize();
  const sky = makeSky({ zen: [0.003, 0.006, 0.026], mid: [0.01, 0.02, 0.07], hor: [0.0085, 0.0152, 0.0475], horSun: [0.07, 0.055, 0.06], sunDir: MOON, sunGlow: [0.08, 0.065, 0.05], milky: 1 });
  const stars = makeStars({ scale: H / 1080, seed: 7 });
  const moon = makeMoon({ dir: MOON, size: 170 });
  moon.u.amount.value = 0.7;
  B.add(sky.mesh, stars.mesh, moon.mesh);
  const height = (x, z) => dunes(x, z, { scale: 40, amp: 3 }) * 1.3 + farMountains(x, z, { r0: 380, r1: 800, cz: -350, h: 0.7 });
  const sA = new THREE.Color('#b89a78'), sB = new THREE.Color('#9c7f62'), mt = new THREE.Color('#5a4a44');
  B.add(makeTerrain({ height, size: 1600, segments: 280, density: 0.1, cz: -120,
    colorFn: (c, x, y, z, ny, r) => { c.copy(sA).lerp(sB, 0.5 + 0.5 * fbm2(x * 0.03, z * 0.03, 2, 4)).lerp(mt, smoothstep(20, 70, y)); c.multiplyScalar(0.93 + 0.12 * r()); } }));
  const moonL = new THREE.DirectionalLight(0xe6e2ff, 1.6);
  moonL.position.set(160, 120, -260); moonL.castShadow = true;
  moonL.shadow.mapSize.set(2048, 2048);
  Object.assign(moonL.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60, near: 10, far: 900 });
  moonL.shadow.camera.updateProjectionMatrix();
  moonL.target.position.set(0, 0, -60);
  B.add(moonL, moonL.target, new THREE.HemisphereLight(0x3a4f8a, 0x2a2018, 0.75));
  // küçük kervan grupları (binicisiz, yüklü develer)
  const rand = makeRand(11);
  const furs = [['#c8956a', '#9a6c48'], ['#b88458', '#8a5e3e'], ['#d2a273', '#a27450']];
  const rugs = ['#8a2e2a', '#2e4a7a', '#6a3a6a', '#3a6a5a'];
  const heading = Math.atan2(0.45, -0.89); // kuzeye (−z), hafif doğuya
  const dir = new THREE.Vector3(Math.sin(heading), 0, Math.cos(heading));
  const groups = [];
  for (const [gx, gz, n, delay] of [[-26, -40, 3, 0], [6, -72, 2, 2.5], [-58, -95, 3, 1.2]]) {
    for (let i = 0; i < n; i++) {
      const f = furs[i % 3];
      const c = makeCamel({ fur: f[0], furDark: f[1], rug: rugs[(i + groups.length) % 4], trim: '#d6a444', bag1: '#6a4a8a', bag2: '#c87a34' });
      B.add(c.root);
      groups.push({ c, x0: gx - dir.x * i * 3.9, z0: gz - dir.z * i * 3.9, ph: rand() * 3, delay });
    }
  }
  const camBT = cameraTrack([
    { t: 9, p: [-62, 8, -2], l: [-18, 5, -72], fov: 32 },
    { t: dur + 1, p: [-56, 7.5, -8], l: [-10, 5, -78], fov: 30 },
  ]);

  return {
    update(t) {
      const wB = smoothstep(9.3, 10.7, t), wA = 1 - wB;
      const layers = [], overlays = [];
      if (wA > 0) {
        camA(A.camera, t);
        route.set(smoothstep(1.8, 8.6, t), t);
        const lab = (k, text, a) => { const pr = project(A.map.pins[k].pos, A.camera); overlays.push({ kind: 'label', text, x: pr.x, y: pr.y, alpha: a * wA, size: 42 }); };
        lab('mekke', 'Mekke', smoothstep(0.8, 1.6, t));
        lab('yesrib', 'Yesrib', smoothstep(1.4, 2.2, t));
        overlays.push({ kind: 'center', text: 'KUZEY ↑', size: 30, weight: 700, spacing: 4, x: 0.08, y: 0.14, alpha: smoothstep(1, 2, t) * wA, color: '#f0d8a8' });
        layers.push({ scene: A.scene, camera: A.camera, weight: wA, exposure: 1.0, bloom: 0.45 });
      }
      if (wB > 0) {
        for (const g of groups) {
          const d = 1.15 * Math.max(0, t - 9 + g.delay);
          driveQuad(g.c, height, g.x0 + dir.x * d, g.z0 + dir.z * d, heading, d + g.ph);
        }
        camBT(camB, t);
        sky.update(camB, t); stars.update(camB, t); moon.update(camB);
        layers.push({ scene: B, camera: camB, weight: wB, exposure: 1.15, bloom: 0.55 });
      }
      return { layers, overlays };
    },
  };
}
