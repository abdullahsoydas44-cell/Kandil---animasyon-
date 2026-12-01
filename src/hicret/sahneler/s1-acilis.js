// 1. Açılış: derin lacivert yıldızlı gece; kamera yavaşça aşağı inip çöl ufkunu gösterir; ortada başlık.
import * as THREE from 'three';
import { makeSky, makeStars, makeMoon } from '../ortak/gokyuzu.js';
import { makeTerrain, dunes, farMountains } from '../ortak/arazi.js';
import { cameraTrack, smoothstep, fbm2 } from '../ortak/yardimci.js';

export async function create({ W, H, dur }) {
  const scene = new THREE.Scene();
  const FOG = new THREE.Color(0x141d38);
  scene.fog = new THREE.FogExp2(FOG, 0.0011);
  const camera = new THREE.PerspectiveCamera(50, W / H, 0.1, 6000);
  const MOON = new THREE.Vector3(-0.35, 0.12, -1).normalize();
  const sky = makeSky({ zen: [0.003, 0.006, 0.026], mid: [0.01, 0.02, 0.07], hor: [0.0085, 0.0152, 0.0475], horSun: [0.07, 0.055, 0.06],
    sunDir: MOON, sunGlow: [0.22, 0.17, 0.12], milky: 1.1 });
  const stars = makeStars({ scale: H / 1080, seed: 33 });
  const moon = makeMoon({ dir: MOON, size: 260 });
  scene.add(sky.mesh, stars.mesh, moon.mesh);

  const height = (x, z) => dunes(x, z, { scale: 46, amp: 3.2 }) + farMountains(x, z, { r0: 420, r1: 900, cz: -300, h: 0.8 });
  const sandA = new THREE.Color('#b89a78'), sandB = new THREE.Color('#9c7f62'), mtn = new THREE.Color('#5a4a44');
  scene.add(makeTerrain({
    height, size: 1800, segments: 300, density: 0.08, cz: -100,
    colorFn: (c, x, y, z, ny, r) => {
      c.copy(sandA).lerp(sandB, 0.5 + 0.5 * fbm2(x * 0.03, z * 0.03, 2, 4)).lerp(mtn, smoothstep(20, 70, y));
      c.multiplyScalar(0.93 + 0.12 * r());
    },
  }));
  const hemi = new THREE.HemisphereLight(0x3a4f8a, 0x2a2018, 0.7);
  const moonL = new THREE.DirectionalLight(0xdfe4ff, 1.4);
  moonL.position.copy(MOON).multiplyScalar(300).add(new THREE.Vector3(0, 120, 0));
  scene.add(hemi, moonL);

  const track = cameraTrack([
    { t: 0, p: [0, 80, 130], l: [-50, 520, -260], fov: 52 },
    { t: 5.5, p: [0, 46, 100], l: [-80, 170, -480], fov: 50 },
    { t: 10.5, p: [0, 9, 70], l: [-60, 12, -500], fov: 46 },
    { t: dur + 1, p: [-3, 7.5, 58], l: [-62, 11, -500], fov: 45 },
  ]);

  return {
    update(t) {
      track(camera, t);
      sky.update(camera, t); stars.update(camera, t); moon.update(camera);
      const a = smoothstep(3.0, 4.6, t) * (1 - smoothstep(dur - 1.6, dur - 0.4, t));
      return {
        layers: [{ scene, camera, exposure: 1.1, bloom: 0.6 }],
        overlays: [
          { kind: 'center', text: 'HİCRET', size: 150, weight: 800, spacing: 18, y: 0.40, alpha: a, color: '#fff4dc' },
          { kind: 'center', text: 'Bir Yolculuk, Bir Başlangıç', size: 54, weight: 500, spacing: 2, y: 0.52, alpha: smoothstep(4.2, 5.8, t) * (1 - smoothstep(dur - 1.6, dur - 0.4, t)), color: '#f0d8a8' },
        ],
      };
    },
  };
}
