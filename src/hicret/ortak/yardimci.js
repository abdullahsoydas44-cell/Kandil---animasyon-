// Ortak yardımcılar: deterministik rastgele sayı, gürültü, yumuşatma, kamera izleri, sis.
import * as THREE from 'three';
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js';

export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function makeRand(seed) {
  const r = mulberry32(seed);
  r.range = (a, b) => a + (b - a) * r();
  return r;
}
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const lerp = (a, b, t) => a + (b - a) * t;
export const ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
export const easeInOut = (x) => { x = clamp(x, 0, 1); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
// pencere içinde 0→1→0 (giriş/çıkış yumuşak)
export const window01 = (t, a, b, fi = 0.6, fo = 0.6) => smoothstep(a, a + fi, t) * (1 - smoothstep(b - fo, b, t));

const perlin = new ImprovedNoise();
export const n3 = (x, y, z) => perlin.noise(x, y, z);
export function fbm2(x, z, oct = 4, seed = 0) {
  let a = 1, f = 1, s = 0, nn = 0;
  for (let i = 0; i < oct; i++) { s += a * n3(x * f, seed + i * 7.31, z * f); nn += a; a *= 0.5; f *= 2.03; }
  return s / nn;
}
export function ridged2(x, z, oct = 5, seed = 0) {
  let a = 1, f = 1, s = 0, nn = 0;
  for (let i = 0; i < oct; i++) {
    let v = clamp(1 - Math.abs(n3(x * f, seed + i * 3.17, z * f) * 1.6), 0, 1); v *= v;
    s += a * v; nn += a; a *= 0.5; f *= 2.07;
  }
  return s / nn;
}

// Aşma yapmayan (monoton) kübik interpolasyon
export function monotoneTrack(keys, get) {
  const n = keys.length, ts = keys.map((k) => k.t), vs = keys.map(get);
  const d = [], m = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) d.push((vs[i + 1] - vs[i]) / (ts[i + 1] - ts[i]));
  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] <= 0) m[i] = 0;
    else {
      const w1 = 2 * (ts[i + 1] - ts[i]) + (ts[i] - ts[i - 1]), w2 = (ts[i + 1] - ts[i]) + 2 * (ts[i] - ts[i - 1]);
      m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
    }
  }
  return (t) => {
    if (t <= ts[0]) return vs[0];
    if (t >= ts[n - 1]) return vs[n - 1];
    let i = 0; while (t > ts[i + 1]) i++;
    const h = ts[i + 1] - ts[i], s = (t - ts[i]) / h;
    const h00 = 2 * s ** 3 - 3 * s ** 2 + 1, h10 = s ** 3 - 2 * s ** 2 + s, h01 = -2 * s ** 3 + 3 * s ** 2, h11 = s ** 3 - s ** 2;
    return h00 * vs[i] + h10 * h * m[i] + h01 * vs[i + 1] + h11 * h * m[i + 1];
  };
}
// Kamera izi: keys = [{t, p:[x,y,z], l:[x,y,z], fov}], t sahne süresine oranla (0..1) ya da saniye
export function cameraTrack(keys) {
  const tr = {};
  for (let i = 0; i < 3; i++) {
    tr['p' + i] = monotoneTrack(keys, (k) => k.p[i]);
    tr['l' + i] = monotoneTrack(keys, (k) => k.l[i]);
  }
  tr.fov = monotoneTrack(keys, (k) => k.fov ?? 45);
  return (camera, t) => {
    camera.position.set(tr.p0(t), tr.p1(t), tr.p2(t));
    camera.fov = tr.fov(t);
    camera.updateProjectionMatrix();
    camera.lookAt(tr.l0(t), tr.l1(t), tr.l2(t));
  };
}

// Mesafe + hafif yükseklik sisi (tüm sahneler için ortak). Yükseklik tabanı sahneye göre scene.userData.fogBase ile
// ayarlanamadığından küçük bir etkiyle sınırlı tutuldu.
let fogInstalled = false;
export function installFog() {
  if (fogInstalled) return; fogInstalled = true;
  THREE.ShaderChunk.fog_pars_vertex = `
#ifdef USE_FOG
  varying float vFogDepth; varying vec3 vFogWorld;
#endif`;
  THREE.ShaderChunk.fog_vertex = `
#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vFogWorld = ( inverse( viewMatrix ) * mvPosition ).xyz;
#endif`;
  THREE.ShaderChunk.fog_pars_fragment = `
#ifdef USE_FOG
  uniform vec3 fogColor; varying float vFogDepth; varying vec3 vFogWorld;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear; uniform float fogFar;
  #endif
#endif`;
  THREE.ShaderChunk.fog_fragment = `
#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fd = fogDensity * vFogDepth; float distF = 1.0 - exp( - fd * fd );
  #else
    float distF = smoothstep( fogNear, fogFar, vFogDepth );
  #endif
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, clamp( distF, 0.0, 1.0 ) );
#endif`;
}

// Basit malzeme önbelleği (low-poly, düz gölgeleme)
const matCache = new Map();
export function mat(hex, opts = {}) {
  const key = hex + JSON.stringify(opts);
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshStandardMaterial({ color: hex, flatShading: true, roughness: 0.92, metalness: 0, ...opts }));
  return matCache.get(key);
}
export function shadowAll(o, cast = true, receive = true) {
  o.traverse((c) => { if (c.isMesh) { c.castShadow = cast; c.receiveShadow = receive; } });
  return o;
}
// Yüz başına hafif renk oynaması olan geometri renkleri
export function faceColors(geo, colorFn) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.computeVertexNormals();
  const p = g.attributes.position, nrm = g.attributes.normal;
  const col = new Float32Array(p.count * 3);
  const c = new THREE.Color();
  for (let f = 0; f < p.count; f += 3) {
    const cx = (p.getX(f) + p.getX(f + 1) + p.getX(f + 2)) / 3, cy = (p.getY(f) + p.getY(f + 1) + p.getY(f + 2)) / 3, cz = (p.getZ(f) + p.getZ(f + 1) + p.getZ(f + 2)) / 3;
    colorFn(c, cx, cy, cz, nrm.getX(f), nrm.getY(f), nrm.getZ(f));
    for (let k = 0; k < 3; k++) col.set([c.r, c.g, c.b], (f + k) * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

// Statik bir grubu malzemeye göre tek mesh'lere birleştir (çizim çağrısı sayısını azaltır)
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
export function bake(group, { cast = true, receive = true } = {}) {
  group.updateMatrixWorld(true);
  const byMat = new Map();
  group.traverse((o) => {
    if (!o.isMesh || o.userData.noBake) return;
    let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    g.applyMatrix4(o.matrixWorld);
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals();
    const key = o.material.uuid + (g.attributes.color ? 'c' : '');
    if (!byMat.has(key)) byMat.set(key, { m: o.material, gs: [] });
    byMat.get(key).gs.push(g);
  });
  const out = new THREE.Group();
  for (const { m, gs } of byMat.values()) {
    const merged = mergeGeometries(gs, false);
    const mesh = new THREE.Mesh(merged, m);
    mesh.castShadow = cast; mesh.receiveShadow = receive;
    out.add(mesh);
  }
  return out;
}
