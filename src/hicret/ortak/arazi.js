// Low-poly arazi meshi ve çöl kumulu yükseklik fonksiyonları.
import * as THREE from 'three';
import { fbm2, ridged2, smoothstep, makeRand } from './yardimci.js';

// Merkezde yoğun, kenarda seyrek ızgara (yakın detay + uzak dağlar)
export function makeTerrain({ height, colorFn, size = 1600, segments = 320, density = 0.1, cx = 0, cz = 0, seed = 7, castShadow = true }) {
  const rand = makeRand(seed);
  const map = (u) => size * (density * u + (1 - density) * u * Math.abs(u));
  const geo = new THREE.PlaneGeometry(1, 1, segments, segments);
  geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = map(p.getX(i) * 2) + cx, z = map(p.getZ(i) * 2) + cz;
    p.setXYZ(i, x, height(x, z), z);
  }
  const g = geo.toNonIndexed();
  g.computeVertexNormals();
  const pa = g.attributes.position, na = g.attributes.normal;
  const col = new Float32Array(pa.count * 3);
  const c = new THREE.Color();
  for (let f = 0; f < pa.count; f += 3) {
    const x = (pa.getX(f) + pa.getX(f + 1) + pa.getX(f + 2)) / 3, y = (pa.getY(f) + pa.getY(f + 1) + pa.getY(f + 2)) / 3, z = (pa.getZ(f) + pa.getZ(f + 1) + pa.getZ(f + 2)) / 3;
    colorFn(c, x, y, z, na.getY(f), rand);
    for (let k = 0; k < 3; k++) col.set([c.r, c.g, c.b], (f + k) * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1, metalness: 0 }));
  mesh.receiveShadow = true; mesh.castShadow = castShadow;
  return mesh;
}

// Rüzgâr yüzü yumuşak, iç yüzü dik kumullar (karakter denemesinden)
export function dunes(x, z, { scale = 38, amp = 2.6 } = {}) {
  const warp = 9 * fbm2(x * 0.012, z * 0.012, 3, 4);
  const u = (x * 0.55 + z + warp) / scale;
  const s = u - Math.floor(u);
  const prof = s < 0.72 ? smoothstep(0, 0.72, s) : 1 - smoothstep(0.72, 1, s);
  const a = amp + 2.0 * fbm2(x * 0.006, z * 0.006, 2, 8);
  return prof * a + 1.2 * fbm2(x * 0.02, z * 0.02, 3, 2);
}
// Uzak dağ halkası
export function farMountains(x, z, { r0 = 380, r1 = 760, cz = -150, h = 1 } = {}) {
  const r = Math.hypot(x, z - cz);
  const m = smoothstep(r0, r1, r);
  if (m <= 0) return 0;
  return h * m * (40 + 170 * ridged2(x * 0.0032, z * 0.0032, 5, 11) + 40 * fbm2(x * 0.004, z * 0.004, 3, 2));
}
const SAND = [new THREE.Color('#d9a066'), new THREE.Color('#c88a55'), new THREE.Color('#e7b47a')];
const MTN = [new THREE.Color('#8a5a4a'), new THREE.Color('#6a4440')];
export function desertColor(c, x, y, z, ny, rand, { sand = SAND, mtn = MTN, mtnStart = 25 } = {}) {
  const nz = fbm2(x * 0.05, z * 0.05, 2, 21);
  c.copy(sand[0]).lerp(nz > 0 ? sand[2] : sand[1], Math.min(1, Math.abs(nz) * 1.6));
  c.lerp(ny > 0.75 ? mtn[0] : mtn[1], smoothstep(mtnStart, mtnStart + 45, y));
  c.multiplyScalar(0.94 + 0.12 * rand());
}
