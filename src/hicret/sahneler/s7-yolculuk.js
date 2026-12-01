// 7. Zorlu yolculuk: gün doğumundan kızgın öğle güneşine geçen çöl; sıcaktan titreyen hava;
// batıda kıyı şeridi ve deniz; kumda kuzeye uzanan deve izleri; çok uzakta binicisiz iki deve. İnsan YOK.
import * as THREE from 'three';
import { makeSky } from '../ortak/gokyuzu.js';
import { makeTerrain, dunes, farMountains } from '../ortak/arazi.js';
import { makeCamel, driveQuad } from '../ortak/figurler.js';
import { smoothstep, lerp, fbm2, makeRand } from '../ortak/yardimci.js';

export async function create({ W, H, dur }) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, W / H, 0.1, 8000);
  const rand = makeRand(7);
  const COAST = -95;
  const height = (x, z) => {
    const land = smoothstep(COAST - 40, COAST + 60, x);
    const d = dunes(x, z, { scale: 52, amp: 2.4 }) * 0.9 * smoothstep(COAST + 10, COAST + 120, x);
    return -3 + (3.6 + d) * land + farMountains(x, z, { r0: 500, r1: 1000, cz: -200, h: 0.6 }) * smoothstep(COAST + 100, COAST + 300, x);
  };
  const sand = [new THREE.Color('#e2b77c'), new THREE.Color('#d4a46a'), new THREE.Color('#ecc690')];
  const wet = new THREE.Color('#a8885e'), mtn = new THREE.Color('#9a6a4e');
  scene.add(makeTerrain({ height, size: 2400, segments: 320, density: 0.07, cz: -200,
    colorFn: (c, x, y, z, ny, r) => {
      const n = fbm2(x * 0.04, z * 0.04, 2, 3);
      c.copy(sand[0]).lerp(n > 0 ? sand[2] : sand[1], Math.min(1, Math.abs(n) * 1.6));
      c.lerp(wet, smoothstep(1.2, -0.5, y)).lerp(mtn, smoothstep(30, 90, y));
      c.multiplyScalar(0.95 + 0.1 * r());
    } }));
  // deniz
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000, 1, 1), new THREE.MeshStandardMaterial({ color: 0x2a7a96, roughness: 0.25, metalness: 0.1 }));
  sea.rotation.x = -Math.PI / 2; sea.position.y = -0.4; sea.receiveShadow = true; scene.add(sea);
  // köpük şeridi
  const foam = new THREE.Mesh(new THREE.PlaneGeometry(6, 6000), new THREE.MeshBasicMaterial({ color: 0xf2efe6, transparent: true, opacity: 0.5 }));
  foam.rotation.x = -Math.PI / 2; foam.position.set(COAST - 8, -0.35, 0); scene.add(foam);

  const sky = makeSky({ cloud: 0.05 });
  scene.add(sky.mesh);
  scene.fog = new THREE.FogExp2(new THREE.Color(0.8, 0.7, 0.6), 0.0009);
  const hemi = new THREE.HemisphereLight(0x9ab8e0, 0xc89a6a, 0.8);
  const sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 10, far: 900 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
  scene.add(hemi, sun, sun.target);

  // binicisiz iki deve, uzakta kuzeye yürür
  const camels = [
    makeCamel({ fur: '#c8956a', furDark: '#9a6c48', rug: '#8a2e2a', trim: '#d6a444', bag1: '#6a4a8a', bag2: '#c87a34' }),
    makeCamel({ fur: '#b88458', furDark: '#8a5e3e', rug: '#2e4a7a', trim: '#e0c070', bag1: '#a8402e', bag2: '#d8b080' }),
  ];
  for (const c of camels) scene.add(c.root);
  const pathX = (z) => 6 * Math.sin(z * 0.012) + 3 * Math.sin(z * 0.031 + 1);
  const CAM_Z0 = 30;
  const camelZ = (t, i) => -78 - i * 4.2 - 1.15 * t;

  // deve izleri (yuvarlak taban izleri, dört sıra)
  const geo = new THREE.CircleGeometry(1, 9); geo.rotateX(-Math.PI / 2);
  const prints = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: 0xa07850, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 }), 1600);
  const d = new THREE.Object3D();
  let n = 0;
  for (const [lane, ph] of [[-0.95, 0], [-0.45, 0.5], [0.45, 0.2], [0.95, 0.7]]) {
    for (let k = 0; k < 380 && n < 1600; k++) {
      const z = CAM_Z0 + 4 - (k + ph) * 0.85;
      if (z < -130) break;
      const x = pathX(z) + lane + rand.range(-0.04, 0.04);
      d.position.set(x, height(x, z) + 0.015, z); d.rotation.set(0, rand.range(-0.2, 0.2), 0); d.scale.set(0.11, 1, 0.13);
      d.updateMatrix(); prints.setMatrixAt(n++, d.matrix);
    }
  }
  prints.count = n; prints.receiveShadow = true; scene.add(prints);

  const zen0 = [0.06, 0.1, 0.3], zen1 = [0.08, 0.22, 0.55];
  const hor0 = [0.95, 0.55, 0.35], hor1 = [0.95, 0.9, 0.82];
  const v = (a, b, u) => [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)];

  return {
    update(t) {
      const u = smoothstep(-1, dur + 1, t);
      // güneş doğudan (+x) yükselir
      const el = lerp(0.07, 1.25, Math.pow(u, 0.85));
      const sd = new THREE.Vector3(Math.cos(el) * 0.8, Math.sin(el), -Math.cos(el) * 0.6).normalize();
      sun.position.copy(sd).multiplyScalar(300).add(camera.position); sun.target.position.copy(camera.position).add(new THREE.Vector3(0, 0, -15));
      const warm = 1 - smoothstep(0.05, 0.55, u);
      sun.color.setRGB(1, lerp(0.92, 0.6, warm), lerp(0.85, 0.35, warm));
      sun.intensity = lerp(3.4, 1.6, warm);
      hemi.intensity = lerp(1.0, 0.55, warm);
      sky.u.sunDir.value.copy(sd);
      sky.u.zen.value.set(...v(zen0, zen1, 1 - warm));
      sky.u.mid.value.set(...v([0.25, 0.25, 0.45], [0.35, 0.55, 0.85], 1 - warm));
      sky.u.hor.value.set(...v([0.55, 0.4, 0.45], hor1, 1 - warm));
      sky.u.horSun.value.set(...v(hor0, [1.0, 0.95, 0.88], 1 - warm));
      sky.u.sunColor.value.set(...v([18, 9, 4], [60, 56, 50], 1 - warm));
      sky.u.sunGlow.value.set(...v([1.2, 0.5, 0.2], [1.0, 0.9, 0.7], 1 - warm));
      sky.u.sunSize.value = lerp(0.9993, 0.9996, 1 - warm);
      scene.fog.color.setRGB(...v([0.75, 0.55, 0.45], [0.86, 0.82, 0.76], 1 - warm));
      for (let i = 0; i < 2; i++) {
        const z = camelZ(t, i), x = pathX(z) + (i ? 0.7 : -0.7);
        driveQuad(camels[i], height, x, z, Math.PI + 0.02, 1.15 * t + i * 1.3);
      }
      const cz = CAM_Z0 - 0.9 * t;
      const cx = pathX(cz) + 2.6;
      camera.position.set(cx, height(cx, cz) + 1.9, cz);
      const lz = cz - 60;
      camera.lookAt(pathX(lz) - 13, height(pathX(lz), lz) + 3.2, lz);
      camera.fov = 40; camera.updateProjectionMatrix();
      sky.update(camera, t);
      return { layers: [{ scene, camera, exposure: lerp(1.0, 0.82, 1 - warm), bloom: 0.35, bloomThreshold: 0.92, heat: smoothstep(5, 16, t) * 1.2 }] };
    },
  };
}
