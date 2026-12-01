// Karakter denemesi: gün batımında çöl, deve kervanı, yüzsüz low-poly insan figürleri ve bir dev.
// Figürler sıradan insanlardır; yüz, göz, ağız yoktur. Her kare sabit zaman adımıyla üretilir.

import * as THREE from 'three';
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const Z = await (await fetch('./src/karakter-zamanlama.json')).json();
const params = new URLSearchParams(location.search);
const W = parseInt(params.get('w') || '1920', 10);
const H = parseInt(params.get('h') || '1080', 10);
const FPS = 30;

// ---------------------------------------------------------------------------
// Yardımcılar
// ---------------------------------------------------------------------------
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(2024);
const rr = (a, b) => a + (b - a) * rand();
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const perlin = new ImprovedNoise();
const n3 = (x, y, z) => perlin.noise(x, y, z);
function fbm2(x, z, oct = 4, seed = 0) {
  let a = 1, f = 1, s = 0, nn = 0;
  for (let i = 0; i < oct; i++) { s += a * n3(x * f, seed + i * 7.31, z * f); nn += a; a *= 0.5; f *= 2.03; }
  return s / nn;
}
function ridged2(x, z, oct = 5, seed = 0) {
  let a = 1, f = 1, s = 0, nn = 0;
  for (let i = 0; i < oct; i++) {
    let v = clamp(1 - Math.abs(n3(x * f, seed + i * 3.17, z * f) * 1.6), 0, 1); v *= v;
    s += a * v; nn += a; a *= 0.5; f *= 2.07;
  }
  return s / nn;
}

// ---------------------------------------------------------------------------
// Arazi: kervanın yürüdüğü geniş kum sırtı (z≈0, +x yönünde), çevrede kumullar, uzakta dağlar
// ---------------------------------------------------------------------------
function crestY(x) { return 5.5 + 0.7 * Math.sin(x * 0.04) + 0.45 * Math.sin(x * 0.013 + 1); }
function dunes(x, z) {
  const warp = 9 * fbm2(x * 0.012, z * 0.012, 3, 4);
  const u = (x * 0.55 + z + warp) / 38;
  const s = u - Math.floor(u);
  const prof = s < 0.72 ? smoothstep(0, 0.72, s) : 1 - smoothstep(0.72, 1, s); // yumuşak rüzgâr yüzü, dik iç yüz
  const amp = 2.6 + 2.0 * fbm2(x * 0.006, z * 0.006, 2, 8);
  return prof * amp + 1.2 * fbm2(x * 0.02, z * 0.02, 3, 2);
}
function terrainHeight(x, z) {
  const w = Math.exp(-(z * z) / (17 * 17));
  let h = crestY(x) * w + dunes(x, z) * (1 - w * 0.92) * (1 - 0.6 * w);
  const r = Math.hypot(x, z + 150);
  const m = smoothstep(380, 760, r);
  if (m > 0) h += m * (40 + 170 * ridged2(x * 0.0032, z * 0.0032, 5, 11) + 40 * fbm2(x * 0.004, z * 0.004, 3, 2));
  return h;
}

// ---------------------------------------------------------------------------
// Işık / renk sabitleri
// ---------------------------------------------------------------------------
const SUN_DIR = new THREE.Vector3(0.12, 0.155, -1).normalize();
const HOR_SUN = [1.20, 0.50, 0.17];
const HOR_AWAY = [0.40, 0.19, 0.30];
const glsl3 = (a) => `vec3(${a.map((v) => v.toFixed(3)).join(',')})`;
const SUN_XZ = new THREE.Vector2(SUN_DIR.x, SUN_DIR.z).normalize();

// Sis: mesafe + yükseklik, rengi bakış yönüne göre güneş tarafında turuncu, karşı tarafta mor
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
  vec3 vd = normalize( vFogWorld - cameraPosition );
  float sa = pow( 0.5 + 0.5 * dot( normalize( vd.xz + 1e-5 ), vec2(${SUN_XZ.x.toFixed(4)}, ${SUN_XZ.y.toFixed(4)}) ), 2.5 );
  vec3 fc = mix( ${glsl3(HOR_AWAY)}, ${glsl3(HOR_SUN)}, sa ) * 0.92;
  float hgt = exp( - max( vFogWorld.y - 2.0, 0.0 ) / 60.0 );
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fc, clamp( distF * mix( 0.6, 1.1, hgt ), 0.0, 1.0 ) );
#endif`;

// ---------------------------------------------------------------------------
// Renderer / sahne
// ---------------------------------------------------------------------------
const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(W, H);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x885060, 0.0013);
const camera = new THREE.PerspectiveCamera(40, W / H, 0.1, 5000);

const hemi = new THREE.HemisphereLight(0x9a6ab8, 0xc27a4a, 1.0);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffa860, 3.2);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
sun.shadow.bias = -0.0003;
sun.shadow.normalBias = 0.03;
sun.shadow.radius = 3;
scene.add(sun, sun.target);
function aimShadow(cx, cz, ext) {
  const c = new THREE.Vector3(cx, terrainHeight(cx, cz), cz);
  sun.target.position.copy(c);
  sun.position.copy(c).addScaledVector(SUN_DIR, 150);
  const s = sun.shadow.camera;
  s.left = -ext; s.right = ext; s.top = ext; s.bottom = -ext; s.near = 10; s.far = 400;
  s.updateProjectionMatrix();
}
// kameraya bakan yüzler için sıcak kum yansıması (gölgesiz dolgu)
const fill = new THREE.DirectionalLight(0xffa07a, 1.15);
fill.position.set(-0.2, 0.35, 1);
scene.add(fill);

// ---------------------------------------------------------------------------
// Gökyüzü (turuncu–mor gün batımı, ince bulut şeritleri, güneş diski)
// ---------------------------------------------------------------------------
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { sunDir: { value: SUN_DIR }, time: { value: 0 } },
  vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: `
    uniform vec3 sunDir; uniform float time; varying vec3 vDir;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
    float vn(vec2 x){ vec2 i=floor(x), f=fract(x); f=f*f*(3.0-2.0*f);
      return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
    float fbm(vec2 p){ float s=0.0,a=0.5; for(int i=0;i<5;i++){ s+=a*vn(p); p*=2.03; a*=0.5;} return s; }
    void main(){
      vec3 d = normalize(vDir);
      float y = d.y;
      float sa = pow(0.5 + 0.5*dot(normalize(d.xz + 1e-5), normalize(sunDir.xz)), 2.5);
      vec3 hor = mix(${glsl3(HOR_AWAY)}, ${glsl3(HOR_SUN)}, sa);
      vec3 low = mix(vec3(0.55,0.22,0.30), vec3(1.05,0.36,0.16), sa);
      vec3 mid = mix(vec3(0.20,0.09,0.26), vec3(0.42,0.14,0.26), sa);
      vec3 zen = vec3(0.05,0.035,0.14);
      vec3 col = mix(hor, low, smoothstep(0.0, 0.08, y));
      col = mix(col, mid, smoothstep(0.06, 0.3, y));
      col = mix(col, zen, smoothstep(0.28, 0.9, y));
      float s = max(dot(d, sunDir), 0.0);
      col += vec3(1.3,0.55,0.18) * pow(s, 18.0) * 0.4;
      col += vec3(2.2,1.0,0.35) * pow(s, 90.0) * 0.9;
      // bulut şeritleri
      float az = atan(d.x, d.z);
      vec2 cu = vec2(az * 2.2 + time*0.004, y * 26.0);
      float cl = fbm(cu * vec2(1.0, 0.35) + vec2(0.0, 3.0)) * fbm(cu * vec2(2.3, 1.0) + 7.0);
      float band = smoothstep(0.03, 0.09, y) * (1.0 - smoothstep(0.16, 0.32, y));
      float cm = smoothstep(0.20, 0.42, cl) * band;
      vec3 cc = mix(vec3(0.45,0.16,0.30), vec3(1.6,0.62,0.30), pow(sa, 1.5)) * (0.75 + 0.6*pow(s, 6.0));
      col = mix(col, cc, cm * 0.85);
      // güneş diski
      float disc = smoothstep(0.99955, 0.99975, s);
      col = mix(col, vec3(7.0, 4.2, 2.0), disc * (1.0 - cm * 0.7));
      gl_FragColor = vec4(col, 1.0);
    }`,
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(3000, 64, 32), skyMat);
scene.add(sky);

// ---------------------------------------------------------------------------
// Arazi meshi
// ---------------------------------------------------------------------------
const C_SAND = new THREE.Color('#d9a066'), C_SAND2 = new THREE.Color('#c88a55'), C_SAND3 = new THREE.Color('#e7b47a');
const C_MTN = new THREE.Color('#8a5a4a'), C_MTN2 = new THREE.Color('#6a4440');
let terrain;
{
  const N = 360, L = 1800, A = 0.06;
  const map = (u) => L * (A * u + (1 - A) * u * Math.abs(u));
  const geo = new THREE.PlaneGeometry(1, 1, N, N);
  geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = map(p.getX(i) * 2) + 5, z = map(p.getZ(i) * 2);
    p.setXYZ(i, x, terrainHeight(x, z), z);
  }
  const g = geo.toNonIndexed();
  g.computeVertexNormals();
  const pa = g.attributes.position, na = g.attributes.normal;
  const col = new Float32Array(pa.count * 3);
  const c = new THREE.Color();
  for (let f = 0; f < pa.count; f += 3) {
    const cx = (pa.getX(f) + pa.getX(f + 1) + pa.getX(f + 2)) / 3, cy = (pa.getY(f) + pa.getY(f + 1) + pa.getY(f + 2)) / 3;
    const cz = (pa.getZ(f) + pa.getZ(f + 1) + pa.getZ(f + 2)) / 3;
    const nz = fbm2(cx * 0.05, cz * 0.05, 2, 21);
    c.copy(C_SAND).lerp(nz > 0 ? C_SAND3 : C_SAND2, Math.abs(nz) * 1.6);
    const mt = smoothstep(25, 70, cy);
    c.lerp(na.getY(f) > 0.75 ? C_MTN : C_MTN2, mt);
    c.multiplyScalar(0.94 + 0.12 * rand());
    for (let k = 0; k < 3; k++) col.set([c.r, c.g, c.b], (f + k) * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  terrain = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1, metalness: 0 }));
  terrain.receiveShadow = true; terrain.castShadow = true;
  scene.add(terrain);
}
// birkaç kuru çalı ve taş
{
  const dummy = new THREE.Object3D();
  const im = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: 0x6a5a3a, flatShading: true, roughness: 1 }), 160);
  let k = 0;
  for (let i = 0; i < 160; i++) {
    const x = rr(-80, 90), z = rr(-60, 60);
    if (Math.abs(z) < 3.2 || (z > 4 && z < 20 && x > -24 && x < 16)) continue;
    const s = rr(0.15, 0.45);
    dummy.position.set(x, terrainHeight(x, z) + s * 0.2, z);
    dummy.rotation.set(0, rand() * 6, 0); dummy.scale.set(s * 1.4, s * 0.7, s * 1.2);
    dummy.updateMatrix(); im.setMatrixAt(k++, dummy.matrix);
  }
  im.count = k; im.castShadow = true; im.receiveShadow = true;
  scene.add(im);
}

// ---------------------------------------------------------------------------
// Ortak model yardımcıları
// ---------------------------------------------------------------------------
const matCache = new Map();
const mat = (hex, opts = {}) => {
  const key = hex + JSON.stringify(opts);
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshStandardMaterial({ color: hex, flatShading: true, roughness: 0.92, metalness: 0, ...opts }));
  return matCache.get(key);
};
const UP = new THREE.Vector3(0, 1, 0);
function placeSeg(m, a, b) {
  const d = new THREE.Vector3().subVectors(b, a); const L = d.length();
  m.position.copy(a).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(UP, d.divideScalar(L));
  m.scale.set(1, L, 1);
}
const seg = (rTop, rBot, m, sides = 6) => new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, 1, sides, 1), m);
const blob = (sx, sy, sz, m, detail = 1) => { const o = new THREE.Mesh(new THREE.IcosahedronGeometry(1, detail), m); o.scale.set(sx, sy, sz); return o; };
function shadowAll(o) { o.traverse((c) => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } }); }

// Yürüyüş: duruş (stance) ve salınım (swing) fazlı ayak yolu; duruşta ayak yere sabit kalır
const DUTY = 0.62;
function footPath(p, S, lift) {
  p = ((p % 1) + 1) % 1;
  if (p < DUTY) return { z: S / 2 - S * (p / DUTY), y: 0 };
  const q = (p - DUTY) / (1 - DUTY);
  return { z: -S / 2 + S * ease(q), y: lift * Math.sin(Math.PI * q) };
}

// ---------------------------------------------------------------------------
// Yüzsüz insan figürü (cüppe + sarık ya da örtü). Yerel +z = ileri.
// ---------------------------------------------------------------------------
function makeHuman(o) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const robe = mat(o.robe, { side: THREE.DoubleSide });
  const skin = mat(o.skin || '#9a6a4c');
  // etek (yürüdükçe bacaklarla birlikte dalgalanır)
  const skirtGeo = new THREE.CylinderGeometry(0.17, 0.29, 0.95, 12, 6, true);
  skirtGeo.translate(0, 0.545, 0);
  const skirtBase = skirtGeo.attributes.position.array.slice();
  const skirt = new THREE.Mesh(skirtGeo, robe);
  body.add(skirt);
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.172, 0.47, 12, 1), robe);
  torso.position.y = 1.245; body.add(torso);
  const sh = blob(0.215, 0.075, 0.15, robe); sh.position.y = 1.46; body.add(sh);
  const sash = new THREE.Mesh(new THREE.CylinderGeometry(0.182, 0.182, 0.075, 12, 1), mat(o.sash)); sash.position.y = 1.02; body.add(sash);
  if (o.vest) { // açık renk cüppe üstüne koyu yelek/aba
    const v = new THREE.Mesh(new THREE.CylinderGeometry(0.212, 0.19, 0.44, 12, 1, true, Math.PI * 0.62, Math.PI * 1.76), mat(o.vest, { side: THREE.DoubleSide }));
    v.position.y = 1.25; body.add(v);
  }
  const neck = seg(0.045, 0.05, skin); neck.position.y = 1.52; neck.scale.y = 0.1; body.add(neck);
  const headG = new THREE.Group(); headG.position.y = 1.6; body.add(headG);
  const head = blob(0.093, 0.112, 0.102, skin); headG.add(head); // yüz yok: düz, özelliksiz baş
  if (o.wear === 'sarik') {
    const t = new THREE.Mesh(new THREE.TorusGeometry(0.093, 0.048, 6, 12), mat(o.cloth));
    t.rotation.x = Math.PI / 2; t.position.y = 0.065; t.scale.set(1, 1.05, 1); headG.add(t);
    const t2 = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.04, 6, 10), mat(o.cloth));
    t2.rotation.x = Math.PI / 2 + 0.15; t2.position.set(0, 0.11, -0.005); headG.add(t2);
    const dome = blob(0.085, 0.06, 0.088, mat(o.cloth)); dome.position.y = 0.12; headG.add(dome);
  } else {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.122, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), mat(o.cloth, { side: THREE.DoubleSide }));
    cap.position.y = 0.012; headG.add(cap);
    const drape = new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.25, 0.36, 12, 1, true, Math.PI * 0.28, Math.PI * 1.44), mat(o.cloth, { side: THREE.DoubleSide }));
    drape.position.y = -0.1; headG.add(drape);
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.118, 0.016, 5, 14), mat(o.band || '#2a201c'));
    band.rotation.x = Math.PI / 2; band.position.y = 0.07; headG.add(band);
  }
  const arms = [];
  for (const s of [1, -1]) {
    const pivot = new THREE.Group(); pivot.position.set(s * 0.215, 1.43, 0);
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.088, 0.56, 8, 1), robe);
    sleeve.position.y = -0.28; pivot.add(sleeve);
    const hand = blob(0.042, 0.05, 0.042, skin, 0); hand.position.y = -0.6; pivot.add(hand);
    pivot.rotation.z = s * 0.07;
    body.add(pivot); arms.push(pivot);
  }
  const feet = [];
  for (const s of [1, -1]) {
    const f = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.055, 0.22), mat('#4a3324'));
    f.position.set(s * 0.09, 0.03, 0); root.add(f); feet.push(f);
  }
  shadowAll(root);
  return { root, body, skirt, skirtBase, arms, feet, headG, S: o.stride || 0.6, lift: 0.07 };
}
// Poz: ayak konumları (yerel), gövde salınımı, kol açıları
function poseHuman(h, { zL, yL, zR, yR, bob = 0, armL = 0, armR = 0, sway = 0, twist = 0, lean = 0 }) {
  h.feet[0].position.set(0.09, 0.03 + yL, zL); h.feet[1].position.set(-0.09, 0.03 + yR, zR);
  h.feet[0].rotation.x = -yL * 2.5; h.feet[1].rotation.x = -yR * 2.5;
  h.body.position.y = bob;
  h.body.rotation.set(lean, twist, sway);
  h.arms[0].rotation.x = armL; h.arms[1].rotation.x = armR;
  // etek deformasyonu
  const p = h.skirt.geometry.attributes.position, b = h.skirtBase;
  const gL = Math.min(yL, 0.4), gR = Math.min(yR, 0.4);
  for (let i = 0; i < p.count; i++) {
    const x = b[i * 3], y = b[i * 3 + 1], z = b[i * 3 + 2];
    const hh = clamp((1.02 - y) / 0.95, 0, 1);
    const w = clamp(0.5 + x / 0.36, 0, 1);
    const k = Math.pow(hh, 1.5) * 0.8;
    const fz = w * zL + (1 - w) * zR, fy = w * gL + (1 - w) * gR;
    const front = z > 0 ? 1 : 0.6;
    p.setXYZ(i, x * (1 + 0.08 * hh * Math.abs(zL - zR) / h.S), y + Math.pow(hh, 3) * fy * 0.6 - bob * hh, z + k * fz * front);
  }
  p.needsUpdate = true;
}
function walkHuman(h, phase) {
  const L = footPath(phase, h.S, h.lift), R = footPath(phase + 0.5, h.S, h.lift);
  const nL = L.z / (h.S / 2), nR = R.z / (h.S / 2);
  poseHuman(h, {
    zL: L.z, yL: L.y, zR: R.z, yR: R.y,
    bob: 0.022 * Math.cos(4 * Math.PI * phase) - 0.01,
    armL: -0.32 * nR, armR: -0.32 * nL,
    sway: 0.025 * Math.sin(2 * Math.PI * phase), twist: 0.06 * Math.sin(2 * Math.PI * phase), lean: 0.05,
  });
}

// ---------------------------------------------------------------------------
// Deve (low-poly). Yerel +z = ileri. Yürüyüş: aynı taraftaki bacaklar birlikte (eşkin/rahvan).
// ---------------------------------------------------------------------------
function makeCamel(o) {
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const fur = mat(o.fur), furD = mat(o.furDark);
  const torso = blob(0.5, 0.52, 1.0, fur); torso.position.set(0, 1.74, 0); body.add(torso);
  const chest = blob(0.42, 0.48, 0.46, fur); chest.position.set(0, 1.66, 0.66); body.add(chest);
  const rump = blob(0.43, 0.46, 0.46, fur); rump.position.set(0, 1.7, -0.7); body.add(rump);
  const hump = blob(0.38, 0.44, 0.5, fur); hump.position.set(0, 2.15, -0.05); body.add(hump);
  // eğer örtüsü ve yükler
  const rug = mat(o.rug, { side: THREE.DoubleSide });
  const blanket = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.56, 0.8, 10, 1, true, -Math.PI * 0.62, Math.PI * 1.24), rug);
  blanket.rotation.x = Math.PI / 2; blanket.position.set(0, 1.86, -0.05); blanket.scale.set(1, 1, 1.05); body.add(blanket);
  const trim = new THREE.Mesh(new THREE.CylinderGeometry(0.565, 0.565, 0.06, 10, 1, true, -Math.PI * 0.62, Math.PI * 1.24), mat(o.trim, { side: THREE.DoubleSide }));
  trim.rotation.x = Math.PI / 2; trim.position.set(0, 1.86, 0.34); body.add(trim);
  for (const s of [1, -1]) {
    const bag = blob(0.17, 0.27, 0.3, mat(s > 0 ? o.bag1 : o.bag2)); bag.position.set(s * 0.66, 1.6, -0.12); body.add(bag);
    const strap = seg(0.015, 0.015, mat('#3a2a20')); placeSeg(strap, new THREE.Vector3(s * 0.55, 1.88, -0.12), new THREE.Vector3(s * 0.2, 2.45, -0.1)); body.add(strap);
  }
  // boyun ve baş
  const neckG = new THREE.Group(); neckG.position.set(0, 1.84, 0.9); body.add(neckG);
  const n1 = seg(0.14, 0.22, fur, 7), n2 = seg(0.11, 0.15, fur, 7);
  const j1 = blob(0.13, 0.13, 0.13, fur);
  const head = new THREE.Group();
  const skull = blob(0.12, 0.13, 0.24, fur); skull.position.set(0, 0, 0.06); head.add(skull);
  const muzzle = blob(0.095, 0.1, 0.17, furD); muzzle.position.set(0, -0.04, 0.27); head.add(muzzle);
  for (const s of [1, -1]) { const ear = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.08, 4), fur); ear.position.set(s * 0.08, 0.11, -0.08); ear.rotation.z = -s * 0.5; head.add(ear); }
  const halter = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.012, 4, 10), mat(o.trim)); halter.position.set(0, -0.03, 0.22); head.add(halter);
  neckG.add(n1, n2, j1, head);
  const tail = seg(0.02, 0.035, furD); placeSeg(tail, new THREE.Vector3(0, 1.88, -1.05), new THREE.Vector3(0, 1.3, -1.16)); body.add(tail);
  // bacaklar
  const legs = [];
  for (const [x, z, front] of [[0.24, 0.66, true], [-0.24, 0.66, true], [0.24, -0.72, false], [-0.24, -0.72, false]]) {
    const thigh = seg(0.085, front ? 0.15 : 0.18, fur, 6);
    const shin = seg(0.058, 0.08, fur, 6);
    const knee = blob(0.085, 0.085, 0.085, furD, 0);
    const pad = blob(0.12, 0.05, 0.14, furD, 0);
    root.add(thigh, shin, knee, pad);
    legs.push({ x, z, front, thigh, shin, knee, pad, side: x > 0 ? 0 : 1 });
  }
  shadowAll(root);
  return { root, body, neckG, n1, n2, j1, head, legs, S: o.stride || 0.85, L1: 0.7, L2: 0.72, hipY: 1.42 };
}
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
function walkCamel(c, phase, groundLocal) {
  const bob = 0.035 * Math.cos(4 * Math.PI * phase);
  const roll = 0.035 * Math.sin(2 * Math.PI * phase);
  c.body.position.y = bob; c.body.rotation.z = roll;
  for (const l of c.legs) {
    const ph = phase + (l.side ? 0.5 : 0) + (l.front ? 0.06 : 0);
    const f = footPath(ph, c.S, 0.16);
    const hip = _a.set(l.x * 1.0 + roll * 0.0, c.hipY + bob + (l.front ? 0 : 0.03), l.z);
    const gy = groundLocal(l.x, l.z + f.z);
    const foot = _b.set(l.x, gy + 0.05 + f.y, l.z + f.z);
    // iki kemikli IK (sagital düzlem)
    const dy = foot.y - hip.y, dz = foot.z - hip.z;
    let d = Math.hypot(dy, dz); d = Math.min(d, c.L1 + c.L2 - 0.002);
    const base = Math.atan2(dz, -dy);
    const alpha = Math.acos(clamp((c.L1 * c.L1 + d * d - c.L2 * c.L2) / (2 * c.L1 * d), -1, 1));
    const bend = l.front ? -1 : 1; // ön diz geriye, arka diz (topuk) geriye doğru katlanır
    const th = base + bend * alpha;
    const knee = _c.set(l.x, hip.y - Math.cos(th) * c.L1, hip.z + Math.sin(th) * c.L1);
    placeSeg(l.thigh, hip, knee); placeSeg(l.shin, knee, foot);
    l.knee.position.copy(knee); l.pad.position.set(l.x, foot.y - 0.02, foot.z + 0.03);
  }
  // boyun: öne-aşağı, sonra yukarı kıvrım; adımla hafif sallanır
  const nod = 0.05 * Math.sin(4 * Math.PI * phase + 0.6);
  const p0 = new THREE.Vector3(0, 0, 0), p1 = new THREE.Vector3(0, -0.32 + nod * 0.5, 0.52), p2 = new THREE.Vector3(0, 0.22 + nod, 0.82);
  placeSeg(c.n1, p0, p1); placeSeg(c.n2, p1, p2);
  c.j1.position.copy(p1);
  c.head.position.copy(p2).add(new THREE.Vector3(0, 0.04, 0.05));
  c.head.rotation.x = 0.35 - nod * 1.5;
}

// ---------------------------------------------------------------------------
// İp (sarkık, ince silindir parçaları)
// ---------------------------------------------------------------------------
function makeRope(n = 6) {
  const parts = [];
  for (let i = 0; i < n; i++) { const m = seg(0.011, 0.011, mat('#3b2a1c'), 4); m.castShadow = true; scene.add(m); parts.push(m); }
  return {
    update(a, b, sag) {
      const pts = [];
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        pts.push(new THREE.Vector3().lerpVectors(a, b, t).add(new THREE.Vector3(0, -sag * 4 * t * (1 - t), 0)));
      }
      for (let i = 0; i < n; i++) placeSeg(parts[i], pts[i], pts[i + 1]);
    },
  };
}

// ---------------------------------------------------------------------------
// Kervan
// ---------------------------------------------------------------------------
const V_CARAVAN = 1.1;          // m/s
const LEAD_X0 = -12;            // önderin t=0'daki x konumu
const leadX = (t) => LEAD_X0 + V_CARAVAN * t;

const humanA = makeHuman({ robe: '#ddd2bc', vest: '#5a3a2c', sash: '#9a3428', wear: 'sarik', cloth: '#f2ead8', stride: 0.62 });
const humanB = makeHuman({ robe: '#3d4a78', sash: '#c8963c', wear: 'ortu', cloth: '#b8823e', band: '#3a2418', stride: 0.62 });
humanB.root.scale.setScalar(0.96);
const camels = [
  makeCamel({ fur: '#c8956a', furDark: '#9a6c48', rug: '#8a2e2a', trim: '#d6a444', bag1: '#6a4a8a', bag2: '#c87a34' }),
  makeCamel({ fur: '#b88458', furDark: '#8a5e3e', rug: '#2e4a7a', trim: '#e0c070', bag1: '#a8402e', bag2: '#d8b080' }),
  makeCamel({ fur: '#d2a273', furDark: '#a27450', rug: '#6a3a6a', trim: '#d89a3a', bag1: '#3a6a5a', bag2: '#b05a30' }),
];
for (const o of [humanA, humanB, ...camels]) { o.root.rotation.y = Math.PI / 2; scene.add(o.root); }
const ropes = [makeRope(7), makeRope(7), makeRope(7)];
const CAMEL_OFF = [2.75, 6.65, 10.55];

function groundFor(root) {
  // nesnenin yerel (x, z) noktasındaki zemin yüksekliği, kök yüksekliğine göre
  return (lx, lz) => {
    _c.set(lx, 0, lz).applyQuaternion(root.quaternion).multiply(root.scale).add(root.position);
    return (terrainHeight(_c.x, _c.z) - root.position.y) / root.scale.y;
  };
}
function placeOnGround(root, x, z) { root.position.set(x, terrainHeight(x, z), z); }

function updateCaravan(t) {
  const lx = leadX(t);
  // önder (sarıklı) – sağ eliyle yular ipini tutar
  placeOnGround(humanA.root, lx, 0.55);
  walkHuman(humanA, (lx - LEAD_X0) / (humanA.S / DUTY) + 0.1);
  humanA.arms[1].rotation.x = -0.75 + 0.05 * Math.sin(t * 2);
  humanA.arms[1].rotation.z = -0.25;
  humanA.headG.rotation.y = 0.15 * Math.sin(t * 0.4);
  for (let i = 0; i < 3; i++) {
    const c = camels[i];
    const x = lx - CAMEL_OFF[i];
    placeOnGround(c.root, x, 0.0);
    walkCamel(c, (x - LEAD_X0) / (c.S / DUTY) + i * 0.27, groundFor(c.root));
  }
  // yanında yürüyen ikinci kişi (örtülü), ikinci devenin yanında
  const bx = lx - CAMEL_OFF[1] + 0.4;
  placeOnGround(humanB.root, bx, 1.35);
  walkHuman(humanB, (bx - LEAD_X0) / (humanB.S * 0.96 / DUTY) + 0.37);
  humanB.headG.rotation.y = -0.25 + 0.2 * Math.sin(t * 0.33 + 1);
  // ipler
  scene.updateMatrixWorld(true);
  const hand = humanA.arms[1].children[1].getWorldPosition(new THREE.Vector3());
  const nose = (c) => c.head.localToWorld(new THREE.Vector3(0, -0.03, 0.3));
  const tailPt = (c) => c.body.localToWorld(new THREE.Vector3(0, 1.95, -0.85));
  ropes[0].update(hand, nose(camels[0]), 0.22);
  ropes[1].update(tailPt(camels[0]), nose(camels[1]), 0.28);
  ropes[2].update(tailPt(camels[1]), nose(camels[2]), 0.28);
}

// ---------------------------------------------------------------------------
// Dev: aynı stilde, 4 kat büyük; yavaş ve ağır tek adım
// ---------------------------------------------------------------------------
const GIANT_POS = new THREE.Vector3(12.5, 0, 3.6);
const giant = makeHuman({ robe: '#86566a', vest: '#4e3440', sash: '#c88a3a', wear: 'ortu', cloth: '#b08a66', band: '#2a1c18', skin: '#8a5e44', stride: 0.55 });
giant.root.scale.setScalar(4);
giant.root.rotation.y = -0.42; // kameraya doğru
scene.add(giant.root);
const giantStart = GIANT_POS.clone();
const giantFwd = new THREE.Vector3(Math.sin(-0.42), 0, Math.cos(-0.42));
function updateGiant(t) {
  const t0 = Z.devAdimBaslangic, t1 = Z.devAdimInis;
  const S = giant.S;
  const u = clamp((t - t0) / (t1 - t0), 0, 1);       // sağ ayağın ileri gidişi
  const ub = ease((t - t0 - 0.4) / (t1 - t0 + 0.5));  // gövde ağırlık aktarımı
  const fwd = S * 0.5 * ub;                            // kök ileri kayma (yerel birim)
  const pos = giantStart.clone().addScaledVector(giantFwd, fwd * 4);
  placeOnGround(giant.root, pos.x, pos.z);
  const zR = -S * 0.12 + (S * 0.62) * ease(u) - fwd;
  const yR = 0.11 * Math.sin(Math.PI * clamp(u * 1.05, 0, 1)) * (u < 1 ? 1 : 0);
  const zL = S * 0.12 - fwd;
  const breath = 0.006 * Math.sin(t * 1.3);
  const land = t > t1 ? Math.exp(-(t - t1) / 0.35) * Math.sin((t - t1) * 9) * 0.012 : 0;
  poseHuman(giant, {
    zL, yL: 0, zR, yR,
    bob: breath - 0.012 * Math.sin(Math.PI * u) - land - 0.008,
    armL: -0.22 * Math.sin(Math.PI * u) - 0.04, armR: 0.18 * Math.sin(Math.PI * u) + 0.03,
    sway: -0.03 * Math.sin(Math.PI * u), twist: 0.05 * Math.sin(Math.PI * u), lean: 0.04 + 0.03 * Math.sin(Math.PI * u),
  });
  giant.headG.rotation.x = 0.12 + 0.03 * Math.sin(t * 0.5);
  giant.headG.rotation.y = -0.1 + 0.08 * smoothstep(14, 19, t);
}

// Devin ayak inişinde kum bulutu
const dustMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, fog: false,
  uniforms: { t: { value: -1 }, res: { value: new THREE.Vector2(W, H) } },
  vertexShader: `
    attribute vec3 vel; attribute float seed;
    uniform float t; uniform vec2 res;
    varying float vA;
    void main(){
      float tt = max(t, 0.0);
      float k = 2.2;
      vec3 p = position + vel * (1.0 - exp(-k*tt)) / k + vec3(0.0, -0.25*tt*tt*(0.3+seed*0.4) , 0.0);
      vec4 mv = viewMatrix * vec4(p,1.0);
      gl_Position = projectionMatrix * mv;
      float size = (0.18 + seed*0.35) * (1.0 + tt*1.2);
      gl_PointSize = clamp(size * res.y * 0.5 * projectionMatrix[1][1] / -mv.z, 1.0, 180.0);
      vA = (t < 0.0 ? 0.0 : 1.0) * smoothstep(0.0, 0.08, tt) * exp(-tt / 0.9) * 0.32;
    }`,
  fragmentShader: `
    varying float vA;
    void main(){ vec2 q = gl_PointCoord*2.0-1.0; float a = exp(-dot(q,q)*2.5); if (a*vA < 0.003) discard;
      gl_FragColor = vec4(vec3(0.95,0.62,0.40)*0.75, a*vA); }`,
});
let dustPoints;
function makeDust(center) {
  const N = 260;
  const p = new Float32Array(N * 3), v = new Float32Array(N * 3), s = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const a = rand() * Math.PI * 2, r = rr(0.2, 0.9);
    p.set([center.x + Math.cos(a) * r, center.y + rr(0, 0.15), center.z + Math.sin(a) * r], i * 3);
    const sp = rr(1.2, 4.2);
    v.set([Math.cos(a) * sp, rr(0.3, 1.6), Math.sin(a) * sp], i * 3);
    s[i] = rand();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  g.setAttribute('vel', new THREE.BufferAttribute(v, 3));
  g.setAttribute('seed', new THREE.BufferAttribute(s, 1));
  dustPoints = new THREE.Points(g, dustMat);
  dustPoints.frustumCulled = false; dustPoints.renderOrder = 5;
  scene.add(dustPoints);
}
{
  // sağ ayağın ineceği nokta
  updateGiant(Z.devAdimInis + 0.01);
  scene.updateMatrixWorld(true);
  const fp = giant.feet[1].getWorldPosition(new THREE.Vector3());
  fp.y = terrainHeight(fp.x, fp.z);
  makeDust(fp);
}

// ---------------------------------------------------------------------------
// Rüzgârla savrulan ince kum
// ---------------------------------------------------------------------------
function makeSand(count, center, size, wsize, bright) {
  const p = new Float32Array(count * 3), s = new Float32Array(count), sd = new Float32Array(count);
  for (let i = 0; i < count; i++) { p.set([rand(), rand() * rand(), rand()], i * 3); s[i] = rr(0.6, 1.4); sd[i] = rand(); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  g.setAttribute('psize', new THREE.BufferAttribute(s, 1));
  g.setAttribute('seed', new THREE.BufferAttribute(sd, 1));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
    uniforms: { time: { value: 0 }, boxMin: { value: center.clone().sub(size.clone().multiplyScalar(0.5)) }, boxSize: { value: size },
      res: { value: new THREE.Vector2(W, H) }, wsize: { value: wsize }, bright: { value: bright } },
    vertexShader: `
      attribute float psize; attribute float seed;
      uniform float time; uniform vec3 boxMin; uniform vec3 boxSize; uniform vec2 res; uniform float wsize;
      varying float vA;
      void main(){
        vec3 p = position * boxSize;
        p += vec3(2.4, 0.0, 0.8) * (0.6 + 0.8*seed) * time;
        p.y += sin(time*1.7 + seed*30.0) * 0.12;
        p = mod(p, boxSize) + boxMin;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float d = -mv.z;
        float px = wsize * psize * res.y * 0.5 * projectionMatrix[1][1] / max(d, 0.01);
        gl_PointSize = clamp(px, 1.0, 5.0) * 1.5;
        vA = min(px, 1.0) * smoothstep(0.4, 1.2, d);
        vec3 e = min(p - boxMin, boxMin + boxSize - p) / boxSize;
        vA *= smoothstep(0.0, 0.06, min(e.x, e.z));
      }`,
    fragmentShader: `
      uniform float bright; varying float vA;
      void main(){ vec2 q = gl_PointCoord*2.0-1.0; float a = exp(-dot(q,q)*3.5); if (a<0.02) discard;
        gl_FragColor = vec4(vec3(1.0,0.72,0.45) * bright * a * vA, 1.0); }`,
  });
  const pts = new THREE.Points(g, m);
  pts.frustumCulled = false;
  scene.add(pts);
  return { m, pts, center };
}
const sandLayers = [
  makeSand(7000, new THREE.Vector3(-4, 6.0, 4), new THREE.Vector3(60, 1.0, 26), 0.012, 0.14),
];
// sand box y aralığını zeminle ilişkilendirmek yerine sırt seviyesinde tutuyoruz

// ---------------------------------------------------------------------------
// Kamera çekimleri (sert kesmeler: 7 sn ve 14 sn)
// ---------------------------------------------------------------------------
const caravanCenter = (t) => leadX(t) - 5.6;
let shakeT = 0;
function placeCamera(t) {
  let pos, look, fov;
  if (t < Z.kesme1) {
    // 1. çekim: uzaktan, alçak açı; kervan sırtta, güneşin önünde siluet
    const u = t / Z.kesme1;
    const cx = lerp(-20, -16, u);
    pos = new THREE.Vector3(cx, 0, 34);
    pos.y = Math.max(terrainHeight(pos.x, pos.z) + 1.7, 3.2);
    const lx = caravanCenter(t) + 1.5;
    look = new THREE.Vector3(lx, crestY(lx) + 1.9, 0);
    fov = 22;
  } else if (t < Z.kesme2) {
    // 2. çekim: kervanın yanından yavaşça geçen kamera (orta mesafe)
    const u = (t - Z.kesme1) / (Z.kesme2 - Z.kesme1);
    const cx = lerp(caravanCenter(Z.kesme1) - 6.5, leadX(Z.kesme2) - 0.5, u);
    pos = new THREE.Vector3(cx, 0, 8.6);
    pos.y = terrainHeight(cx, 8.6) + 1.55;
    look = new THREE.Vector3(cx + 2.2, crestY(cx + 2.2) + 1.15, 0);
    fov = 40;
  } else {
    // 3. çekim: aşağıdan yukarı – devin ayaklarından başına
    const u = ease((t - Z.kesme2) / (Z.sure - Z.kesme2));
    const g = terrainHeight(GIANT_POS.x, GIANT_POS.z);
    pos = new THREE.Vector3(lerp(9.4, 8.4, u), 0, lerp(10.6, 12.8, u));
    pos.y = terrainHeight(pos.x, pos.z) + lerp(0.35, 0.9, u);
    look = new THREE.Vector3(lerp(11.9, 12.2, u), g + lerp(0.5, 6.0, u), lerp(5.0, 4.1, u));
    fov = lerp(52, 58, u);
    // iniş anında hafif sarsıntı
    const dt = t - Z.devAdimInis;
    if (dt > 0) { const k = Math.exp(-dt / 0.25) * 0.05; pos.y += Math.sin(dt * 55) * k; look.y += Math.sin(dt * 47 + 1) * k * 0.6; }
  }
  camera.position.copy(pos);
  camera.fov = fov; camera.updateProjectionMatrix();
  camera.lookAt(look);
}
let shadowShot = -1;
function shadowFor(t) {
  const shot = t < Z.kesme1 ? 0 : t < Z.kesme2 ? 1 : 2;
  if (shot === shadowShot) return;
  shadowShot = shot;
  if (shot === 0) aimShadow(-12, 2, 22);
  else if (shot === 1) aimShadow(-6, 3, 16);
  else aimShadow(10, 6, 20);
}

// ---------------------------------------------------------------------------
// Post-processing
// ---------------------------------------------------------------------------
const rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, rt);
composer.setPixelRatio(1); composer.setSize(W, H);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(W, H), 0.32, 0.5, 0.9);
composer.addPass(bloom);
composer.addPass(new OutputPass());
const finalPass = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, aspect: { value: W / H } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float aspect; varying vec2 vUv;
    void main(){ vec4 c = texture2D(tDiffuse, vUv); vec2 q = (vUv-0.5)*vec2(aspect,1.0);
      float vig = 1.0 - smoothstep(0.5, 1.2, length(q))*0.5; gl_FragColor = vec4(c.rgb*vig, 1.0); }`,
});
composer.addPass(finalPass);

// ---------------------------------------------------------------------------
// Kare üretimi
// ---------------------------------------------------------------------------
function update(t) {
  updateCaravan(t);
  updateGiant(t);
  shadowFor(t);
  placeCamera(t);
  sky.position.copy(camera.position);
  skyMat.uniforms.time.value = t;
  dustMat.uniforms.t.value = t - Z.devAdimInis;
  for (const s of sandLayers) s.m.uniforms.time.value = t;
}
window.renderFrame = (frame) => {
  update(frame / FPS);
  composer.render();
  return renderer.domElement.toDataURL('image/png');
};
window.debugInfo = { crest0: crestY(0), giantGround: terrainHeight(GIANT_POS.x, GIANT_POS.z) };
window.sceneReady = true;
