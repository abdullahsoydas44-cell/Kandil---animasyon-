// 2. Mekke'de zor günler: gündüz, kayalık dağlarla çevrili vadi, sade kerpiç evler, uzakta sade siyah küp (Kâbe).
// Zamanla gölgeler uzar, gökyüzü bulutlanır, ışık kararır. İnsan figürü YOK.
import * as THREE from 'three';
import { makeSky } from '../ortak/gokyuzu.js';
import { makeTerrain } from '../ortak/arazi.js';
import { makeHouse, makeKaaba } from '../ortak/yapilar.js';
import { cameraTrack, smoothstep, lerp, fbm2, ridged2, makeRand, bake } from '../ortak/yardimci.js';

export function mekkeHeight(x, z) {
  const r = Math.hypot(x * 0.85, z);
  const ring = smoothstep(115, 260, r);
  let h = ring * (55 + 120 * ridged2(x * 0.006, z * 0.006, 5, 21) + 35 * fbm2(x * 0.01, z * 0.01, 3, 2));
  h += 1.2 * fbm2(x * 0.03, z * 0.03, 2, 7);
  // Ebu Kubeys benzeri yakın tepe (doğu)
  h += 70 * Math.exp(-(((x - 170) / 70) ** 2 + ((z + 20) / 90) ** 2));
  return h;
}

export async function create({ W, H, dur }) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, W / H, 0.5, 8000);
  const sunDir = new THREE.Vector3(-0.7, 0.75, 0.35).normalize();
  const sky = makeSky({ zen: [0.12, 0.25, 0.55], mid: [0.35, 0.5, 0.75], hor: [0.75, 0.72, 0.68], horSun: [0.95, 0.8, 0.6],
    sunDir, sunColor: [30, 26, 20], sunGlow: [0.6, 0.45, 0.3], sunSize: 0.99965, cloud: 0.1, cloudLit: [1.0, 0.92, 0.82], cloudDark: [0.45, 0.45, 0.5] });
  scene.add(sky.mesh);
  scene.fog = new THREE.FogExp2(new THREE.Color(0.68, 0.64, 0.6), 0.0011);

  const sand = new THREE.Color('#d6b48a'), rock = new THREE.Color('#9a6e52'), rock2 = new THREE.Color('#7e5642'), dark = new THREE.Color('#5e4234');
  scene.add(makeTerrain({
    height: mekkeHeight, size: 2200, segments: 300, density: 0.12,
    colorFn: (c, x, y, z, ny, r) => {
      c.copy(sand).lerp(fbm2(x * 0.02, z * 0.02, 2, 3) > 0 ? rock : rock2, smoothstep(3, 22, y) * 0.9 + (1 - ny) * 0.5);
      if (ny < 0.6) c.lerp(dark, 0.35);
      c.multiplyScalar(0.92 + 0.14 * r());
    },
  }));

  // Kâbe ve çevresindeki açık alan; evler
  const kaaba = makeKaaba(); scene.add(kaaba);
  const rand = makeRand(622);
  const town = new THREE.Group();
  const cols = ['#dcb98c', '#cfa97a', '#e2c49a', '#c49e72', '#d6b285'];
  const cell = 9;
  for (let gx = -16; gx <= 16; gx++) for (let gz = -16; gz <= 16; gz++) {
    const x = gx * cell + rand.range(-2, 2), z = gz * cell + rand.range(-2, 2);
    const r = Math.hypot(x * 0.85, z);
    if (r < 30 || r > 150 || mekkeHeight(x, z) > 6) continue;
    if (rand() < 0.42 + smoothstep(80, 150, r) * 0.45) continue;
    const w = rand.range(4.5, 8), d = rand.range(4, 7.5), h = rand.range(2.6, 3.4) * (rand() < 0.25 ? 1.7 : 1);
    const hs = makeHouse({ w, d, h, color: cols[Math.floor(rand() * cols.length)], seed: Math.floor(rand() * 1e6), windows: 1 + Math.floor(rand() * 2), lit: 0 });
    hs.group.position.set(x, mekkeHeight(x, z) - 0.2, z);
    hs.group.rotation.y = Math.atan2(-x, -z) + rand.range(-0.25, 0.25); // Kâbe'ye doğru
    town.add(hs.group);
  }
  scene.add(bake(town));

  const hemi = new THREE.HemisphereLight(0x9ab4dc, 0xb08a64, 0.9);
  const sun = new THREE.DirectionalLight(0xfff0d8, 3.0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  const sc = sun.shadow.camera; sc.left = -170; sc.right = 170; sc.top = 170; sc.bottom = -170; sc.near = 10; sc.far = 900;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05;
  scene.add(hemi, sun, sun.target);

  const camAt = (x, z, up) => [x, mekkeHeight(x, z) + up, z];
  const track = cameraTrack([
    { t: -1, p: camAt(-150, 125, 30), l: [10, 42, -40], fov: 46 },
    { t: dur + 1, p: camAt(-116, 96, 22), l: [20, 34, -30], fov: 44 },
  ]);
  const skyZen0 = new THREE.Vector3(0.12, 0.25, 0.55), skyZen1 = new THREE.Vector3(0.16, 0.18, 0.26);
  const skyMid0 = new THREE.Vector3(0.35, 0.5, 0.75), skyMid1 = new THREE.Vector3(0.3, 0.3, 0.36);

  return {
    update(t) {
      const u = smoothstep(0, dur, t);
      // güneş alçalır, gölgeler uzar; bulutlar toplanır
      const el = lerp(0.95, 0.28, u);
      const az = lerp(-0.5, -0.3, u);
      const d = new THREE.Vector3(-Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * -Math.cos(el) * -1).normalize();
      sun.position.copy(d).multiplyScalar(400); sun.target.position.set(0, 0, 0);
      sky.u.sunDir.value.copy(d);
      const cl = lerp(0.08, 0.85, smoothstep(0.15, 1, u));
      sky.u.cloud.value = cl;
      sky.u.zen.value.lerpVectors(skyZen0, skyZen1, smoothstep(0.2, 1, u));
      sky.u.mid.value.lerpVectors(skyMid0, skyMid1, smoothstep(0.2, 1, u));
      sky.u.sunColor.value.setScalar(30 * (1 - smoothstep(0.5, 0.9, u) * 0.85));
      sun.intensity = lerp(3.0, 1.2, smoothstep(0.3, 1, u));
      sun.color.setRGB(1, lerp(0.94, 0.8, u), lerp(0.85, 0.65, u));
      hemi.intensity = lerp(0.9, 0.7, u);
      track(camera, t);
      sky.update(camera, t);
      return { layers: [{ scene, camera, exposure: lerp(0.85, 0.95, u), bloom: 0.3, bloomThreshold: 0.95 }] };
    },
  };
}
