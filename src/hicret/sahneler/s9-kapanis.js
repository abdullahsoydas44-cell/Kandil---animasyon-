// 9. Kapanış: akşam, Medine üzerinde yıldızlar belirir; bir kandil yakından yanar; "622" ve
// "Hicri Takvimin Başlangıcı". Son 3 saniyede görüntü kararır, "Kandil Ders Atölyesi" yazısı belirir.
import * as THREE from 'three';
import { makeSky, makeStars } from '../ortak/gokyuzu.js';
import { makeKandil } from '../ortak/yapilar.js';
import { oasisTerrain, oasisHeight, buildCity } from './s8-kuba-medine.js';
import { cameraTrack, smoothstep, lerp, faceColors, makeRand } from '../ortak/yardimci.js';

export async function create({ W, H, dur }) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(44, W / H, 0.05, 6000);
  const sunDir = new THREE.Vector3(-0.85, 0.02, 0.4).normalize();
  const sky = makeSky({ zen: [0.02, 0.025, 0.08], mid: [0.09, 0.06, 0.16], hor: [0.18, 0.1, 0.18], horSun: [0.75, 0.32, 0.18], sunDir, sunGlow: [0.5, 0.2, 0.1], milky: 0.5 });
  const stars = makeStars({ scale: H / 1080, seed: 622 });
  scene.add(sky.mesh, stars.mesh);
  scene.fog = new THREE.FogExp2(new THREE.Color(0.12, 0.08, 0.13), 0.0035);
  scene.add(oasisTerrain(19));
  const city = buildCity(scene, { lit: 0.85, seed: 99 });
  const hemi = new THREE.HemisphereLight(0x5a4a8a, 0x3a2a20, 0.55);
  const dusk = new THREE.DirectionalLight(0xff9a6a, 0.9); dusk.position.copy(sunDir).multiplyScalar(200).add(new THREE.Vector3(0, 30, 0));
  scene.add(hemi, dusk);
  // şehre bakan alçak duvar ve üzerinde kandil
  const rand = makeRand(9);
  const KX = -60, KZ = 60, G = oasisHeight(KX, KZ);
  const ledge = new THREE.Mesh(faceColors(new THREE.BoxGeometry(3, 1.05, 0.6, 3, 1, 1), (c) => c.set('#b8946a').multiplyScalar(0.85 + 0.2 * rand())),
    new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 }));
  ledge.position.set(KX, G + 0.52, KZ); ledge.rotation.y = Math.PI / 4; ledge.receiveShadow = true; scene.add(ledge);
  const kandil = makeKandil({ intensity: 3.5, distance: 5, scale: 2.0 });
  kandil.group.position.set(KX, G + 1.05, KZ); kandil.group.rotation.y = -Math.PI / 4 + 0.5; scene.add(kandil.group);
  const track = cameraTrack([
    { t: -1, p: [-82, 24, 80], l: [0, 4, 0], fov: 46 },
    { t: 5.5, p: [-68, 8, 68], l: [-20, 3, 20], fov: 44 },
    { t: 10.5, p: [KX - 1.6, G + 1.6, KZ + 1.6], l: [KX + 0.6, G + 1.15, KZ - 0.6], fov: 40 },
    { t: dur + 1, p: [KX - 1.35, G + 1.5, KZ + 1.35], l: [KX + 0.6, G + 1.12, KZ - 0.6], fov: 38 },
  ]);

  return {
    update(t) {
      const u = smoothstep(0, 11, t);
      stars.u.amount.value = smoothstep(1, 9, t);
      sky.u.horSun.value.set(lerp(0.75, 0.25, u), lerp(0.32, 0.12, u), lerp(0.18, 0.16, u));
      sky.u.zen.value.set(lerp(0.02, 0.006, u), lerp(0.025, 0.01, u), lerp(0.08, 0.04, u));
      sky.u.mid.value.set(lerp(0.09, 0.02, u), lerp(0.06, 0.025, u), lerp(0.16, 0.08, u));
      dusk.intensity = lerp(0.9, 0.15, u); hemi.intensity = lerp(0.55, 0.35, u);
      track(camera, t);
      sky.update(camera, t); stars.update(camera, t);
      city.update(t); kandil.update(t);
      const fade = 1 - smoothstep(dur - 3.0, dur - 0.4, t);
      const ta = smoothstep(5.6, 6.8, t) * (1 - smoothstep(dur - 3.4, dur - 2.4, t));
      return {
        layers: [{ scene, camera, weight: fade, exposure: 1.15, bloom: 0.75, bloomThreshold: 0.8 }],
        overlays: [
          { kind: 'center', text: '622', size: 190, weight: 800, spacing: 10, y: 0.3, alpha: ta, color: '#ffe6b0' },
          { kind: 'center', text: 'Hicri Takvimin Başlangıcı', size: 58, weight: 600, spacing: 2, y: 0.43, alpha: smoothstep(6.4, 7.6, t) * (1 - smoothstep(dur - 3.4, dur - 2.4, t)), color: '#fff3d6' },
          { kind: 'center', text: 'Kandil Ders Atölyesi', size: 64, weight: 700, spacing: 4, y: 0.47, alpha: smoothstep(dur - 2.3, dur - 1.1, t), color: '#f0c878' },
        ],
      };
    },
  };
}
