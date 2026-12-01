// 6. Sevr Mağarası: mevcut Sevr sahnesi (gece, kayalık dağ, mağara ağzı, örümcek ağı, güvercin yuvası).
// Meşaleli, atlı ve yaya yüzsüz takipçiler (müşrikler) yokuşu tırmanır, mağaranın önünde durur,
// sonra geri döner. Mağaranın içi ve içindekiler ASLA gösterilmez; kamera hep dışarıdadır.
import * as THREE from 'three';
import { buildSevr, terrainHeight, HC } from '../ortak/sevr.js';
import { makeHorse, makeRider, makeHuman, walkHuman, makeTorch, driveQuad, DUTY } from '../ortak/figurler.js';
import { cameraTrack, smoothstep, ease, lerp, makeRand } from '../ortak/yardimci.js';

export async function create({ W, H, dur }) {
  const scene = new THREE.Scene();
  const env = buildSevr(scene, { W, H });
  const camera = new THREE.PerspectiveCamera(42, W / H, 0.05, 6000);
  const rand = makeRand(6);

  const T_ARRIVE = 13.0, T_LEAVE = 17.2;
  const pursuers = [];
  const torches = [];
  const robes = ['#3a2a26', '#2e3440', '#4a3a30', '#463036', '#3e3428'];
  // atlılar
  const riderDefs = [[-1.6, 38, -1.0, 9.6], [1.4, 41, 1.6, 9.0], [-3.4, 44, -3.2, 11.0]];
  riderDefs.forEach(([x0, z0, x1, z1], i) => {
    const horse = makeHorse({ coat: ['#5a3a26', '#2e2420', '#7a5a3e'][i], dark: '#1a1210', saddle: '#6a2a20' });
    const rider = makeRider({ robe: robes[i], wear: i === 1 ? 'ortu' : 'sarik', cloth: ['#c8b898', '#6a5a4a', '#a89070'][i], skin: '#8a5e44' });
    rider.group.position.set(0, 1.62, -0.02);
    horse.body.add(rider.group);
    const tr = makeTorch({ intensity: 5, distance: 16 });
    tr.group.position.set(0, -0.52, 0); tr.group.rotation.x = 1.9;
    rider.torchArm.add(tr.group);
    scene.add(horse.root);
    torches.push(tr);
    pursuers.push({ kind: 'horse', o: horse, x0, z0, x1, z1, speed: 0, ph: rand() * 2 });
  });
  // yaya meşaleciler
  const walkDefs = [[2.8, 36, 3.3, 11.8], [-5.2, 40, -4.8, 12.6]];
  walkDefs.forEach(([x0, z0, x1, z1], i) => {
    const h = makeHuman({ robe: robes[3 + i], wear: i ? 'ortu' : 'sarik', cloth: '#8a7a62', skin: '#8a5e44', sash: '#4a2a22', stride: 0.7 });
    const tr = makeTorch({ intensity: 4, distance: 14 });
    tr.group.position.set(0, -0.6, 0); tr.group.rotation.x = 1.6;
    h.arms[1].add(tr.group);
    scene.add(h.root); torches.push(tr);
    pursuers.push({ kind: 'walker', o: h, x0, z0, x1, z1, ph: rand() });
  });

  function updatePursuers(t) {
    for (const p of pursuers) {
      const dx = p.x1 - p.x0, dz = p.z1 - p.z0, L = Math.hypot(dx, dz);
      const hIn = Math.atan2(dx, dz);
      // yaklaşma: [0, T_ARRIVE] yavaşlayarak dur; bekle; dön; geri git
      const ua = clamp01(t / T_ARRIVE);
      const dIn = L * (1 - Math.pow(1 - ua, 1.6));
      const turn = ease((t - T_LEAVE) / 1.6);
      const dOut = 1.9 * Math.max(0, t - T_LEAVE - 1.2) + 0.25 * Math.max(0, t - T_LEAVE - 1.2) ** 2;
      let x, z, heading, dist, moving;
      if (t < T_LEAVE) {
        x = p.x0 + dx / L * dIn; z = p.z0 + dz / L * dIn; heading = hIn; dist = dIn; moving = ua < 0.995 ? 1 : 0;
      } else {
        x = p.x1 - dx / L * dOut; z = p.z1 - dz / L * dOut; heading = hIn + Math.PI * turn; dist = L + dOut; moving = dOut > 0.01 ? 1 : 0;
      }
      if (p.kind === 'horse') {
        driveQuad(p.o, terrainHeight, x, z, heading, dist + p.ph, moving);
        p.o.head.rotation.x = 0.9 + 0.1 * Math.sin(t * 0.7 + p.ph);
      } else {
        p.o.root.position.set(x, terrainHeight(x, z), z);
        p.o.root.rotation.y = heading;
        walkHuman(p.o, (dist + p.ph) / (p.o.S / DUTY));
        if (!moving) { p.o.body.position.y = 0; }
        p.o.arms[1].rotation.x = -1.6; p.o.headG.rotation.y = 0.3 * Math.sin(t * 0.6 + p.ph);
      }
    }
    for (const tr of torches) tr.update(t);
  }
  const clamp01 = (x) => Math.min(1, Math.max(0, x));

  // çekimler (sahne içi yumuşak geçişlerle)
  const V = (x, y, z) => [x, HC + y, z];
  const above = (x, z, up) => [x, terrainHeight(x, z) + up, z];
  const shot1 = cameraTrack([
    { t: -1, p: above(-7, -9, 9), l: V(1, -5, 34), fov: 46 },
    { t: 10, p: above(-5.5, -7, 7.5), l: V(0, -3.5, 26), fov: 44 },
  ]);
  const shot2 = cameraTrack([
    { t: 8, p: V(3.6, 1.2, 1.9), l: V(-3.0, 1.0, 6.4), fov: 50 },
    { t: 17.5, p: V(3.3, 1.15, 2.3), l: V(-3.2, 1.05, 7.2), fov: 48 },
  ]);
  const shot3 = cameraTrack([
    { t: 15.5, p: V(1.7, 1.25, 4.6), l: V(0.1, 0.95, 0.6), fov: 42 },
    { t: dur + 1, p: V(0.35, 1.0, 2.2), l: V(0.15, 0.95, 0.6), fov: 40 },
  ]);
  const cam2 = camera.clone(), cam3 = camera.clone();

  return {
    update(t) {
      updatePursuers(t);
      const w2 = smoothstep(8.0, 9.2, t) * (1 - smoothstep(15.6, 16.8, t));
      const w3 = smoothstep(15.6, 16.8, t);
      const w1 = 1 - smoothstep(8.0, 9.2, t);
      const layers = [];
      const webBoost = 0.9 + 0.5 * smoothstep(17, 22, t);
      if (w1 > 0) { shot1(camera, t); env.update(t, camera, { webBoost }); layers.push({ scene, camera, weight: w1, exposure: 1.1, bloom: 0.55, bloomThreshold: 0.82 }); }
      if (w2 > 0) { shot2(cam2, t); env.update(t, cam2, { webBoost }); layers.push({ scene, camera: cam2, weight: w2, exposure: 1.1, bloom: 0.6, bloomThreshold: 0.82 }); }
      if (w3 > 0) { shot3(cam3, t); env.update(t, cam3, { webBoost }); layers.push({ scene, camera: cam3, weight: w3, exposure: 1.1, bloom: 0.7, bloomThreshold: 0.8 }); }
      // not: env.update gökyüzünü son kameraya göre konumlar; gökyüzü küresi büyük olduğundan diğer çekimlerde de doğru görünür
      const qa = smoothstep(12.6, 13.6, t) * (1 - smoothstep(18.6, 19.6, t));
      return {
        layers,
        overlays: [
          { kind: 'center', text: '“Üzülme, Allah bizimle beraberdir.”', size: 66, weight: 700, y: 0.2, alpha: qa, color: '#fff3d6' },
          { kind: 'center', text: '(Tevbe Suresi, 40. ayet)', size: 36, weight: 500, y: 0.285, alpha: qa, color: '#f0d8a8' },
        ],
      };
    },
  };
}
