// Hicret Gecesi – Sevr Mağarası
// Stilize (low-poly) 3D sahne. Her kare sabit zaman adımıyla (1/30 sn) üretilir.
// İnsan / peygamber / sahabe / melek tasviri YOKTUR.

import * as THREE from 'three';
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const params = new URLSearchParams(location.search);
const W = parseInt(params.get('w') || '1920', 10);
const H = parseInt(params.get('h') || '1080', 10);
const FPS = 30;
const DURATION = 30;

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
const rand = mulberry32(1622); // Hicret yılı :)
const rr = (a, b) => a + (b - a) * rand();
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

const perlin = new ImprovedNoise();
const n3 = (x, y, z) => perlin.noise(x, y, z);
function fbm2(x, z, oct = 5, seed = 0) {
  let a = 1, f = 1, s = 0, nn = 0;
  for (let i = 0; i < oct; i++) { s += a * n3(x * f, seed + i * 7.31, z * f); nn += a; a *= 0.5; f *= 2.03; }
  return s / nn;
}
function ridged2(x, z, oct = 5, seed = 0) {
  let a = 1, f = 1, s = 0, nn = 0;
  for (let i = 0; i < oct; i++) {
    let v = 1 - Math.abs(n3(x * f, seed + i * 3.17, z * f) * 1.6);
    v = clamp(v, 0, 1); v *= v;
    s += a * v; nn += a; a *= 0.5; f *= 2.07;
  }
  return s / nn;
}

// ---------------------------------------------------------------------------
// Arazi yükseklik fonksiyonu (birim ≈ metre). Mağara ağzı x=0, z=0 civarında.
// ---------------------------------------------------------------------------
const PEAKS = [
  // x, z, yükseklik, yarıçap
  [-170, -70, 95, 70], [175, -40, 85, 65], [-95, -270, 150, 110], [130, -310, 170, 120],
  [-330, -160, 125, 110], [300, -210, 140, 120], [10, -520, 230, 200], [-480, -420, 200, 180],
  [500, -450, 210, 190], [-130, 130, 45, 60], [140, 170, 55, 70], [-260, 60, 70, 90],
  [270, 80, 65, 90], [-60, -150, 70, 60], [80, -170, 75, 65],
];
function rawHeight(x, z) {
  let h = 0;
  // Sevr Dağı (ana kütle)
  const dx = (x - 5) / 85, dz = (z + 80) / 75;
  h += 128 * Math.exp(-(dx * dx + dz * dz));
  for (const p of PEAKS) {
    const ex = (x - p[0]) / p[3], ez = (z - p[1]) / p[3];
    h += p[2] * Math.exp(-(ex * ex + ez * ez));
  }
  const r = Math.hypot(x, z);
  const amp = 5 + 0.22 * h + 70 * smoothstep(250, 1000, r);
  h += amp * (ridged2(x * 0.0065, z * 0.0065, 5, 11) - 0.45);
  h += 2.2 * fbm2(x * 0.045, z * 0.045, 3, 5);
  // vadilerde düz kumluk
  const floor = 1.5 + 1.2 * fbm2(x * 0.01, z * 0.01, 2, 3);
  const k = 6;
  h = Math.log(Math.exp(k * h / 10) + Math.exp(k * floor / 10)) * 10 / k; // yumuşak max
  return h;
}
const HC = rawHeight(0, 0); // mağara tabanı
function terrainHeight(x, z) {
  let h = rawHeight(x, z);
  // mağaranın önünde düz bir sekü (yamaçta sahanlık)
  const zz = Math.max(0, z - 5);
  const target = HC - 0.25 - 0.22 * zz - 0.012 * zz * zz - 0.04 * x * x * smoothstep(3, 20, z) + 0.15 * fbm2(x * 0.6, z * 0.6, 2, 9);
  const d = Math.hypot(x / 1.0, (z - 4) / 2.2);
  const w = (1 - smoothstep(6, 30, d)) * smoothstep(-6, -1, z);
  h = lerp(h, Math.max(h, target) * 0.5 + target * 0.5, w);
  // mağara arkasındaki yamaç kayaların altında kalsın
  const wb = (1 - smoothstep(5, 9, Math.hypot(x / 1.2, z + 2))) * (1 - smoothstep(-6, -1, z));
  h = lerp(h, Math.max(h, HC + 1.5), wb);
  return h;
}

// ---------------------------------------------------------------------------
// Sis: mesafe + yükseklik tabanlı (tüm standart materyaller için)
// ---------------------------------------------------------------------------
THREE.ShaderChunk.fog_pars_vertex = `
#ifdef USE_FOG
  varying float vFogDepth;
  varying vec3 vFogWorld;
#endif`;
THREE.ShaderChunk.fog_vertex = `
#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vFogWorld = ( inverse( viewMatrix ) * mvPosition ).xyz;
#endif`;
THREE.ShaderChunk.fog_pars_fragment = `
#ifdef USE_FOG
  uniform vec3 fogColor;
  varying float vFogDepth;
  varying vec3 vFogWorld;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
#endif`;
THREE.ShaderChunk.fog_fragment = `
#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fd = fogDensity * vFogDepth;
    float distF = 1.0 - exp( - fd * fd );
  #else
    float distF = smoothstep( fogNear, fogFar, vFogDepth );
  #endif
  float hgt = exp( - max( vFogWorld.y - ${(HC - 30).toFixed(2)}, 0.0 ) / 55.0 );
  float fogF = clamp( distF * mix( 0.55, 1.15, hgt ), 0.0, 1.0 );
  vec3 fc = fogColor * mix( 1.0, 1.35, hgt );
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fc, fogF );
#endif`;

// ---------------------------------------------------------------------------
// Renderer / sahne
// ---------------------------------------------------------------------------
const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(1);
renderer.setSize(W, H);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const FOG_COLOR = new THREE.Color(0x16203c);
scene.fog = new THREE.FogExp2(FOG_COLOR, 0.0012);
scene.background = FOG_COLOR.clone();

const camera = new THREE.PerspectiveCamera(46, W / H, 0.05, 4800);

// Ay (görünür disk) ve anahtar ışık yönü
const MOON_DIR = new THREE.Vector3(-0.58, 0.13, -0.80).normalize();
const KEY_DIR = new THREE.Vector3(-0.62, 0.55, 0.42).normalize();

// ---------------------------------------------------------------------------
// Işıklar
// ---------------------------------------------------------------------------
const hemi = new THREE.HemisphereLight(0x4a62a8, 0x2a2220, 0.75);
scene.add(hemi);
const key = new THREE.DirectionalLight(0xffe2bf, 1.75);
const CAVE = new THREE.Vector3(0, HC, 0);
key.position.copy(CAVE).addScaledVector(KEY_DIR, 220);
key.target.position.copy(CAVE);
key.castShadow = true;
key.shadow.mapSize.set(4096, 4096);
const sc = key.shadow.camera;
sc.left = -70; sc.right = 70; sc.top = 70; sc.bottom = -70; sc.near = 20; sc.far = 480;
key.shadow.bias = -0.0004;
key.shadow.normalBias = 0.04;
key.shadow.radius = 4;
scene.add(key, key.target);
// mağara ağzına hafif sıcak dolgu (ay ışığının kayalardan sekmesi)
const bounce = new THREE.PointLight(0xffc58a, 0.6, 9, 2);
bounce.position.set(0.4, HC + 2.6, 3.2);
scene.add(bounce);

// ---------------------------------------------------------------------------
// Gökyüzü
// ---------------------------------------------------------------------------
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { moonDir: { value: MOON_DIR }, time: { value: 0 }, fogColor: { value: FOG_COLOR } },
  vertexShader: `
    varying vec3 vDir;
    void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `
    uniform vec3 moonDir; uniform float time; uniform vec3 fogColor;
    varying vec3 vDir;
    float hash(vec3 p){ p = fract(p*0.3183099+.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
    float vnoise(vec3 x){ vec3 i=floor(x); vec3 f=fract(x); f=f*f*(3.0-2.0*f);
      return mix(mix(mix(hash(i+vec3(0,0,0)),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
                 mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z); }
    float fbm(vec3 p){ float s=0.0,a=0.5; for(int i=0;i<5;i++){ s+=a*vnoise(p); p*=2.02; a*=0.5;} return s; }
    void main(){
      vec3 d = normalize(vDir);
      float y = d.y;
      vec3 zen = vec3(0.004,0.008,0.030);
      vec3 mid = vec3(0.012,0.024,0.075);
      vec3 hor = fogColor * 1.05;
      vec3 col = mix(hor, mid, smoothstep(-0.02, 0.22, y));
      col = mix(col, zen, smoothstep(0.22, 0.85, y));
      // Samanyolu bandı
      vec3 gN = normalize(vec3(0.35, 0.55, 0.75));
      float band = exp(-pow(dot(d, gN) / 0.17, 2.0));
      float mw = fbm(d * 6.0) * fbm(d * 13.0 + 3.0);
      col += vec3(0.030, 0.034, 0.055) * band * smoothstep(0.15, 0.55, mw) * 2.2 * smoothstep(0.0, 0.3, y);
      // ay halesi ve ufukta sıcak ay ışığı
      float md = max(dot(d, moonDir), 0.0);
      col += vec3(0.55, 0.45, 0.32) * pow(md, 220.0) * 0.9;
      col += vec3(0.20, 0.16, 0.12) * pow(md, 24.0) * 0.8;
      col += vec3(0.10, 0.08, 0.07) * pow(md, 4.0) * (1.0 - smoothstep(0.0, 0.45, y)) * 0.9;
      vec2 hz = normalize(vec2(moonDir.x, moonDir.z));
      float az = max(dot(normalize(vec2(d.x, d.z) + 1e-5), hz), 0.0);
      col += vec3(0.085, 0.060, 0.040) * pow(az, 3.0) * exp(-max(y, 0.0) * 9.0);
      gl_FragColor = vec4(col, 1.0);
    }`,
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(2200, 64, 32), skyMat);
sky.renderOrder = -10;
scene.add(sky);

// Yıldızlar
{
  const N = 5200;
  const pos = new Float32Array(N * 3), size = new Float32Array(N), ph = new Float32Array(N), tint = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    let v;
    do { v = new THREE.Vector3(rr(-1, 1), rr(-0.15, 1), rr(-1, 1)); } while (v.lengthSq() > 1 || v.lengthSq() < 0.05);
    v.normalize().multiplyScalar(2000);
    pos.set([v.x, v.y, v.z], i * 3);
    const b = Math.pow(rand(), 6);
    size[i] = 1.2 + b * 3.6;
    ph[i] = rand() * 100;
    const t = rand();
    const c = t < 0.2 ? [1.0, 0.85, 0.7] : t < 0.45 ? [0.78, 0.86, 1.0] : [1, 1, 1];
    const br = 0.35 + 1.9 * b + 0.25 * rand();
    tint.set([c[0] * br, c[1] * br, c[2] * br], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('size', new THREE.BufferAttribute(size, 1));
  g.setAttribute('phase', new THREE.BufferAttribute(ph, 1));
  g.setAttribute('tint', new THREE.BufferAttribute(tint, 3));
  var starMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    uniforms: { time: { value: 0 }, scale: { value: H / 1080 } },
    vertexShader: `
      attribute float size; attribute float phase; attribute vec3 tint;
      uniform float time; uniform float scale;
      varying vec3 vC;
      void main(){
        vec4 mv = modelViewMatrix * vec4(position,1.0);
        gl_Position = projectionMatrix * mv;
        float tw = 0.72 + 0.28 * sin(time * (1.3 + fract(phase) * 2.5) + phase);
        vec3 wd = normalize(position);
        float horizon = smoothstep(-0.02, 0.18, wd.y);
        vC = tint * tw * horizon;
        gl_PointSize = size * scale * 1.6;
      }`,
    fragmentShader: `
      varying vec3 vC;
      void main(){ vec2 p = gl_PointCoord*2.0-1.0; float r2 = dot(p,p); float a = exp(-r2*4.5); if(a<0.01) discard; gl_FragColor = vec4(vC*a, 1.0); }`,
  });
  var stars = new THREE.Points(g, starMat);
  stars.renderOrder = -9;
  stars.frustumCulled = false;
  scene.add(stars);
}

// Ay diski
const moonMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
  uniforms: {},
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv*2.0-1.0; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: `
    varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
    float vn(vec2 x){ vec2 i=floor(x), f=fract(x); f=f*f*(3.0-2.0*f);
      return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
    void main(){
      float r = length(vUv) / 0.22;
      vec3 col = vec3(0.0); float a = 0.0;
      if (r < 1.0) {
        float m = vn(vUv*14.0)*0.6 + vn(vUv*31.0)*0.4;
        float maria = smoothstep(0.45, 0.75, m);
        float limb = 0.82 + 0.18 * sqrt(1.0 - r*r);
        col = vec3(2.6, 2.35, 1.95) * (1.0 - 0.22*maria) * limb;
        a = smoothstep(1.0, 0.96, r);
      }
      float halo = exp(-max(r-1.0,0.0)*2.6) * 0.35 + exp(-max(r-1.0,0.0)*0.7)*0.08;
      if (r >= 1.0) { col = vec3(1.0, 0.86, 0.66) * halo; a = 1.0; }
      gl_FragColor = vec4(col * a, 1.0);
    }`,
});
const moon = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), moonMat);
moon.scale.setScalar(300);
moon.renderOrder = -8;
moon.frustumCulled = false;
scene.add(moon);

// ---------------------------------------------------------------------------
// Arazi
// ---------------------------------------------------------------------------
const C_SAND = new THREE.Color('#a08a6c');
const C_SAND2 = new THREE.Color('#8c7356');
const C_ROCK = new THREE.Color('#62503f');
const C_ROCK2 = new THREE.Color('#4d3e33');
const C_ROCKR = new THREE.Color('#6e4a36');
const C_DARK = new THREE.Color('#3d2e25');
{
  const N = 340, L = 1500, A = 0.14;
  const map = (u) => L * (A * u + (1 - A) * u * Math.abs(u));
  const geo = new THREE.PlaneGeometry(1, 1, N, N);
  geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const ux = p.getX(i) * 2, uz = p.getZ(i) * 2;
    const x = map(ux), z = map(uz);
    p.setXYZ(i, x, terrainHeight(x, z), z);
  }
  const g = geo.toNonIndexed();
  g.computeVertexNormals();
  const pa = g.attributes.position, na = g.attributes.normal;
  const col = new Float32Array(pa.count * 3);
  const c = new THREE.Color();
  for (let f = 0; f < pa.count; f += 3) {
    const ny = na.getY(f);
    const cx = (pa.getX(f) + pa.getX(f + 1) + pa.getX(f + 2)) / 3;
    const cy = (pa.getY(f) + pa.getY(f + 1) + pa.getY(f + 2)) / 3;
    const cz = (pa.getZ(f) + pa.getZ(f + 1) + pa.getZ(f + 2)) / 3;
    const slope = 1 - ny;
    const nz = fbm2(cx * 0.03, cz * 0.03, 3, 21);
    c.copy(C_SAND).lerp(C_SAND2, smoothstep(-0.3, 0.4, nz));
    const rockW = smoothstep(0.10, 0.32, slope + 0.08 * nz) * 0.85 + smoothstep(8, 40, cy) * 0.35;
    const rock = C_ROCK.clone().lerp(nz > 0.1 ? C_ROCKR : C_ROCK2, Math.abs(nz) * 1.5);
    c.lerp(rock, clamp(rockW, 0, 1));
    if (slope > 0.55) c.lerp(C_DARK, 0.4);
    const j = 0.9 + 0.2 * rand();
    c.multiplyScalar(j);
    for (let k = 0; k < 3; k++) col.set([c.r, c.g, c.b], (f + k) * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95, metalness: 0 });
  var terrain = new THREE.Mesh(g, mat);
  terrain.receiveShadow = true;
  terrain.castShadow = true;
  scene.add(terrain);
}

// ---------------------------------------------------------------------------
// Kayalar
// ---------------------------------------------------------------------------
const ROCK_COLS = ['#6e5646', '#5f4a3c', '#77604c', '#56463a', '#7d6652'].map((h) => new THREE.Color(h));
function rockGeometry(seed, detail = 2, rough = 0.28, flatBottom = true) {
  let g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const d = 1 + rough * (n3(v.x * 1.1 + seed, v.y * 1.1, v.z * 1.1) * 0.9 + n3(v.x * 2.7, v.y * 2.7 + seed, v.z * 2.7) * 0.35);
    v.multiplyScalar(d);
    if (flatBottom && v.y < -0.35) v.y = -0.35 + (v.y + 0.35) * 0.45;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  const col = new Float32Array(p.count * 3);
  const r2 = mulberry32(seed * 1000 + 7);
  const base = ROCK_COLS[Math.floor(r2() * ROCK_COLS.length)];
  const c = new THREE.Color();
  for (let f = 0; f < p.count; f += 3) {
    c.copy(base).multiplyScalar(0.85 + 0.3 * r2());
    if (r2() < 0.15) c.lerp(C_ROCKR, 0.4);
    for (let k = 0; k < 3; k++) col.set([c.r, c.g, c.b], (f + k) * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
const rockMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.92, metalness: 0 });
const caveRocks = [];
function addRock(x, y, z, sx, sy, sz, ry = 0, seed = 1, detail = 2, rough = 0.28) {
  const m = new THREE.Mesh(rockGeometry(seed, detail, rough), rockMat);
  m.position.set(x, HC + y, z);
  m.scale.set(sx, sy, sz);
  m.rotation.set(rr(-0.08, 0.08), ry, rr(-0.08, 0.08));
  m.castShadow = true; m.receiveShadow = true;
  scene.add(m);
  caveRocks.push(m);
  return m;
}

// Mağara ağzını oluşturan büyük kaya blokları (ağız merkezi ≈ (0, 0.85, 0.45))
addRock(-1.78, 0.85, 0.25, 0.98, 1.25, 1.45, 0.3, 3, 3, 0.18);   // sol söve
addRock(1.85, 0.75, 0.30, 1.02, 1.12, 1.35, -0.4, 5, 3, 0.18);   // sağ söve
addRock(0.05, 2.32, 0.05, 2.15, 0.82, 1.55, 0.1, 7, 3, 0.2);     // üst lento
addRock(0.0, -0.12, 0.62, 1.35, 0.32, 0.62, 0.0, 9, 2, 0.15);    // eşik
// iç kısım duvarları
addRock(-1.65, 0.9, -1.7, 1.05, 1.35, 1.3, 0.5, 11, 2);
addRock(1.7, 0.85, -1.75, 1.1, 1.3, 1.35, -0.2, 13, 2);
addRock(0.0, 2.55, -2.0, 2.0, 0.95, 1.8, 0.4, 15, 2);
addRock(0.0, 1.6, -4.1, 2.4, 2.4, 1.6, 0.0, 17, 2);
// arka ve üst kütle
addRock(0.2, 4.2, -3.2, 3.6, 2.1, 3.0, 0.6, 19, 2);
addRock(-3.6, 1.9, -1.4, 2.4, 2.4, 2.7, 0.2, 21, 2);
addRock(3.8, 1.7, -1.1, 2.3, 2.2, 2.6, -0.5, 23, 2);
addRock(-2.2, 4.6, -1.8, 2.6, 1.7, 2.3, 1.1, 25, 2);
addRock(2.6, 4.9, -2.6, 2.9, 1.9, 2.5, 0.3, 27, 2);
addRock(-0.5, 7.0, -5.0, 4.2, 2.6, 3.4, 0.9, 29, 2);
addRock(-6.0, 1.2, 0.2, 1.7, 1.5, 1.7, 0.7, 31, 2);
addRock(6.2, 1.0, 0.0, 1.8, 1.4, 1.6, 1.3, 33, 2);
addRock(-5.5, 3.8, -3.6, 2.6, 2.3, 2.6, 0.4, 35, 2);
addRock(5.8, 3.5, -3.8, 2.8, 2.2, 2.7, 1.9, 37, 2);
addRock(-8.5, 2.5, -4.5, 3.2, 2.8, 3.0, 0.1, 39, 2);
addRock(8.8, 2.2, -4.0, 3.0, 2.6, 3.0, 0.8, 41, 2);
addRock(3.4, 7.6, -6.5, 3.8, 2.6, 3.2, 0.2, 43, 2);
addRock(-4.8, 6.8, -6.8, 3.6, 2.8, 3.1, 2.2, 45, 2);
// ağız önünde küçük taşlar ve yuva çıkıntısı
addRock(-1.05, 0.05, 1.35, 0.32, 0.22, 0.28, 0.4, 47, 1);
addRock(0.75, 0.0, 1.9, 0.22, 0.15, 0.2, 1.4, 49, 1);
addRock(-2.6, 0.1, 1.9, 0.5, 0.35, 0.45, 0.7, 51, 1);
addRock(2.7, 0.1, 1.6, 0.55, 0.4, 0.5, 2.1, 53, 1);
const nestLedge = addRock(1.32, 1.38, 0.95, 0.45, 0.14, 0.38, 0.2, 55, 2, 0.12);

// Mağara içi (karanlık)
{
  const inner = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2),
    new THREE.MeshStandardMaterial({ color: 0x0f0a07, roughness: 1, side: THREE.BackSide, flatShading: true }));
  inner.position.set(0, HC + 0.95, -1.7);
  inner.scale.set(1.35, 1.25, 2.1);
  inner.receiveShadow = true;
  scene.add(inner);
}

// Etrafa dağılmış taşlar ve kuru çalılar
{
  const geos = [rockGeometry(101, 1, 0.35), rockGeometry(102, 1, 0.3), rockGeometry(103, 1, 0.4)];
  const dummy = new THREE.Object3D();
  for (let gi = 0; gi < geos.length; gi++) {
    const count = 420;
    const im = new THREE.InstancedMesh(geos[gi], rockMat, count);
    let n = 0;
    for (let i = 0; i < count; i++) {
      const rad = 4 + Math.pow(rand(), 2.6) * 380;
      const a = rand() * Math.PI * 2;
      const x = Math.cos(a) * rad, z = Math.sin(a) * rad * 0.9 - 10;
      if (Math.abs(x) < 3.2 && z > -1 && z < 14) continue; // ağız önünü temiz tut
      const s = (0.12 + Math.pow(rand(), 3.5) * 1.4) * (1 + rad / 90);
      dummy.position.set(x, terrainHeight(x, z) - 0.25 * s, z);
      dummy.rotation.set(rand() * 6, rand() * 6, rand() * 6);
      dummy.scale.set(s * rr(0.8, 1.3), s * rr(0.5, 0.9), s * rr(0.8, 1.3));
      dummy.updateMatrix();
      im.setMatrixAt(n++, dummy.matrix);
    }
    im.count = n;
    im.castShadow = true; im.receiveShadow = true;
    scene.add(im);
  }
  // kuru çalılar
  const bushGeo = new THREE.IcosahedronGeometry(1, 0);
  const bushMat = new THREE.MeshStandardMaterial({ color: 0x4a4228, flatShading: true, roughness: 1 });
  const bc = 140;
  const bim = new THREE.InstancedMesh(bushGeo, bushMat, bc);
  let bn = 0;
  for (let i = 0; i < bc; i++) {
    const rad = 6 + Math.pow(rand(), 1.6) * 160;
    const a = rand() * Math.PI * 2;
    const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
    if (Math.abs(x) < 3.5 && z > -1 && z < 16) continue;
    const s = rr(0.25, 0.7);
    dummy.position.set(x, terrainHeight(x, z) + s * 0.3, z);
    dummy.rotation.set(0, rand() * 6, 0);
    dummy.scale.set(s * 1.3, s * 0.7, s * 1.2);
    dummy.updateMatrix();
    bim.setMatrixAt(bn++, dummy.matrix);
  }
  bim.count = bn;
  bim.castShadow = true; bim.receiveShadow = true;
  scene.add(bim);
}

// ---------------------------------------------------------------------------
// Güvercin yuvası ve güvercin
// ---------------------------------------------------------------------------
const NEST_POS = new THREE.Vector3(1.32, HC + 1.52, 0.98);
let dove, doveHead;
{
  const nest = new THREE.Group();
  nest.position.copy(NEST_POS);
  const twigMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1 });
  const twig = new THREE.CylinderGeometry(0.0045, 0.0045, 1, 4, 1);
  const tc = 260;
  const tim = new THREE.InstancedMesh(twig, twigMat, tc);
  const d = new THREE.Object3D();
  const cc = new THREE.Color();
  const twigCols = ['#6b4a2c', '#82603a', '#5a3d25', '#9a7a4e'].map((h) => new THREE.Color(h));
  for (let i = 0; i < tc; i++) {
    const a = rand() * Math.PI * 2;
    const rad = 0.09 + rr(-0.02, 0.035);
    const y = rr(-0.01, 0.055) * (rad > 0.1 ? 1 : 0.6);
    d.position.set(Math.cos(a) * rad, y, Math.sin(a) * rad);
    d.rotation.set(0, -a, 0);
    d.rotateZ(Math.PI / 2 + rr(-0.5, 0.5));
    d.rotateX(rr(-0.5, 0.5));
    d.scale.set(1, rr(0.1, 0.2), 1);
    d.updateMatrix();
    tim.setMatrixAt(i, d.matrix);
    cc.copy(twigCols[i % 4]).multiplyScalar(rr(0.8, 1.15));
    tim.setColorAt(i, cc);
  }
  tim.castShadow = true; tim.receiveShadow = true;
  nest.add(tim);
  const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x3e2a1a, flatShading: true, roughness: 1, side: THREE.DoubleSide }));
  bowl.scale.set(1, 0.45, 1);
  bowl.position.y = 0.035;
  nest.add(bowl);
  scene.add(nest);

  // Güvercin (stilize, low-poly)
  dove = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: 0xe6e2dc, flatShading: true, roughness: 0.85 });
  const grey = new THREE.MeshStandardMaterial({ color: 0xb9b6b2, flatShading: true, roughness: 0.85 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2a2624, flatShading: true, roughness: 0.6 });
  const beakM = new THREE.MeshStandardMaterial({ color: 0x9a7f72, flatShading: true, roughness: 0.6 });
  const ico = (detail) => new THREE.IcosahedronGeometry(1, detail);
  const body = new THREE.Mesh(ico(1), white);
  body.scale.set(0.135, 0.092, 0.088); body.position.set(0, 0.1, 0); body.rotation.z = 0.18;
  const breast = new THREE.Mesh(ico(1), white);
  breast.scale.set(0.075, 0.075, 0.072); breast.position.set(0.075, 0.115, 0);
  const tail = new THREE.Mesh(ico(0), grey);
  tail.scale.set(0.12, 0.022, 0.05); tail.position.set(-0.16, 0.085, 0); tail.rotation.z = 0.25;
  const wingGeo = ico(1);
  const wingL = new THREE.Mesh(wingGeo, grey);
  wingL.scale.set(0.13, 0.055, 0.025); wingL.position.set(-0.025, 0.125, 0.07); wingL.rotation.set(0.15, 0.1, 0.12);
  const wingR = wingL.clone(); wingR.position.z = -0.07; wingR.rotation.set(-0.15, -0.1, 0.12);
  doveHead = new THREE.Group();
  doveHead.position.set(0.11, 0.17, 0);
  const head = new THREE.Mesh(ico(1), white);
  head.scale.set(0.05, 0.048, 0.044); head.position.set(0.015, 0.03, 0);
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.009, 0.034, 5), beakM);
  beak.rotation.z = -Math.PI / 2; beak.position.set(0.075, 0.026, 0);
  const eyeG = new THREE.SphereGeometry(0.0075, 6, 4);
  const eyeL = new THREE.Mesh(eyeG, dark); eyeL.position.set(0.04, 0.04, 0.034);
  const eyeR = new THREE.Mesh(eyeG, dark); eyeR.position.set(0.04, 0.04, -0.034);
  doveHead.add(head, beak, eyeL, eyeR);
  dove.add(body, breast, tail, wingL, wingR, doveHead);
  dove.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  dove.position.copy(NEST_POS).add(new THREE.Vector3(0, 0.0, 0));
  dove.rotation.y = 0.55; // ağız yönüne bakar
  dove.scale.setScalar(1.05);
  scene.add(dove);
}

// ---------------------------------------------------------------------------
// Örümcek ağı
// ---------------------------------------------------------------------------
const WEB_C = new THREE.Vector3(0.0, HC + 0.86, 0.62);
let webMat, dewMat;
{
  scene.updateMatrixWorld(true);
  const ray = new THREE.Raycaster();
  const NR = 23;
  const anchors = [];
  for (let i = 0; i < NR; i++) {
    const a = (i / NR) * Math.PI * 2 + rr(-0.08, 0.08);
    const dir = new THREE.Vector3(Math.cos(a), Math.sin(a), 0);
    ray.set(WEB_C, dir); ray.far = 3;
    const hits = ray.intersectObjects([...caveRocks, terrain], false);
    const hd = hits.length ? hits[0].distance + 0.02 : 3;
    anchors.push({ a, dir, dist: Math.min(hd, 0.88 + 0.06 * Math.sin(i * 2.1)), hit: hd });
  }
  const segs = []; // [ax,ay,az, bx,by,bz, width, kind]
  const P = (i, r) => {
    const an = anchors[(i + NR) % NR];
    return new THREE.Vector3().copy(WEB_C).addScaledVector(an.dir, r);
  };
  const addLine = (pts, width, kind) => {
    for (let i = 0; i < pts.length - 1; i++) segs.push([pts[i], pts[i + 1], width, kind]);
  };
  // radyal iplikler
  for (let i = 0; i < NR; i++) {
    const pts = [];
    for (let k = 0; k <= 6; k++) pts.push(P(i, 0.02 + (anchors[i].dist - 0.02) * (k / 6)));
    addLine(pts, 0.0028, 0);
  }
  // spiral (yakalama sarmalı)
  const turns = 17;
  const total = turns * NR;
  let prev = null;
  for (let s = 0; s <= total; s++) {
    const i = s % NR;
    const f = 0.16 + 0.78 * (s / total);
    const cur = P(i, anchors[i].dist * f + 0.004 * Math.sin(s * 1.7));
    if (prev && rand() > 0.035) {
      const mid = prev.clone().add(cur).multiplyScalar(0.5);
      const inward = WEB_C.clone().sub(mid).setZ(0).normalize();
      mid.addScaledVector(inward, prev.distanceTo(cur) * 0.06);
      addLine([prev, mid, cur], 0.0017, 1);
    }
    prev = cur;
  }
  // göbek bölgesi
  for (let ring = 0; ring < 5; ring++) {
    const pts = [];
    for (let i = 0; i <= NR; i++) pts.push(P(i, 0.03 + ring * 0.018 + rr(-0.004, 0.004)));
    addLine(pts, 0.0024, 2);
  }
  // havada kalan radyallerin uçlarını kayaya bağlayan gergin iplikler
  for (let i = 0; i < NR; i++) {
    const an = anchors[i];
    if (an.hit > an.dist + 0.05 && an.hit < 2.8) {
      const end = P(i, an.hit).add(new THREE.Vector3(0, 0, -0.05));
      addLine([P(i, an.dist), end], 0.0024, 3);
    } else if (an.hit >= 2.8) {
      // en yakın kayaya çapraz bağla
      for (const da of [0.35, -0.35]) {
        const dir = an.dir.clone().applyAxisAngle(new THREE.Vector3(0, 0, 1), da);
        ray.set(P(i, an.dist), dir); ray.far = 2;
        const h2 = ray.intersectObjects([...caveRocks, terrain], false);
        if (h2.length) { addLine([P(i, an.dist), h2[0].point.clone()], 0.0022, 3); break; }
      }
    }
  }
  // çerçeve iplikleri (ankraj noktaları arası)
  for (let i = 0; i < NR; i++) {
    if (rand() < 0.5) addLine([P(i, anchors[i].dist), P(i + 1, anchors[(i + 1) % NR].dist)], 0.003, 3);
  }
  // birkaç serbest / kopuk iplik
  for (let i = 0; i < 9; i++) {
    const a = P(Math.floor(rand() * NR), rr(0.3, 0.9));
    const b = a.clone().add(new THREE.Vector3(rr(-0.3, 0.3), rr(-0.35, -0.05), rr(-0.02, 0.02)));
    addLine([a, a.clone().lerp(b, 0.5).add(new THREE.Vector3(0, -0.02, 0)), b], 0.0018, 4);
  }

  const n = segs.length;
  const pA = new Float32Array(n * 4 * 3), pB = new Float32Array(n * 4 * 3);
  const side = new Float32Array(n * 4), endT = new Float32Array(n * 4), width = new Float32Array(n * 4), seed = new Float32Array(n * 4);
  const idx = new Uint32Array(n * 6);
  for (let s = 0; s < n; s++) {
    const [a, b, w] = segs[s];
    const sd = rand();
    for (let k = 0; k < 4; k++) {
      const vi = s * 4 + k;
      pA.set([a.x, a.y, a.z], vi * 3); pB.set([b.x, b.y, b.z], vi * 3);
      side[vi] = k % 2 === 0 ? -1 : 1;
      endT[vi] = k < 2 ? 0 : 1;
      width[vi] = w; seed[vi] = sd;
    }
    idx.set([s * 4, s * 4 + 1, s * 4 + 2, s * 4 + 2, s * 4 + 1, s * 4 + 3], s * 6);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pA.slice(), 3));
  g.setAttribute('pA', new THREE.BufferAttribute(pA, 3));
  g.setAttribute('pB', new THREE.BufferAttribute(pB, 3));
  g.setAttribute('side', new THREE.BufferAttribute(side, 1));
  g.setAttribute('endT', new THREE.BufferAttribute(endT, 1));
  g.setAttribute('width', new THREE.BufferAttribute(width, 1));
  g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  g.setIndex(new THREE.BufferAttribute(idx, 1));

  const swayGLSL = `
    uniform float time; uniform vec3 webC;
    vec3 sway(vec3 p){
      vec3 d = p - webC; float r = length(d.xy);
      float w = sin(time*1.1 + d.x*2.3)*0.6 + sin(time*0.7 + d.y*3.1 + 1.3)*0.4;
      p.z += w * 0.018 * r * r * 2.0 + 0.012 * r;
      p.x += sin(time*0.9 + d.y*4.0) * 0.002 * r;
      return p;
    }`;
  webMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide,
    uniforms: { time: { value: 0 }, webC: { value: WEB_C }, res: { value: new THREE.Vector2(W, H) },
      lightDir: { value: KEY_DIR }, intensity: { value: 1 } },
    vertexShader: `
      attribute vec3 pA; attribute vec3 pB; attribute float side; attribute float endT; attribute float width; attribute float seed;
      uniform vec2 res;
      varying float vSide; varying float vAlpha; varying vec3 vWorld; varying vec3 vTan; varying float vSeed;
      ${swayGLSL}
      void main(){
        vec3 a = sway(pA), b = sway(pB);
        mat4 vp = projectionMatrix * viewMatrix;
        vec4 ca = vp * vec4(a,1.0), cb = vp * vec4(b,1.0);
        vec4 c = mix(ca, cb, endT);
        vec2 sa = ca.xy/ca.w * res, sb = cb.xy/cb.w * res;
        vec2 dir = normalize(sb - sa + 1e-6);
        vec2 nrm = vec2(-dir.y, dir.x);
        float wpx = width * res.y * 0.5 * projectionMatrix[1][1] / c.w;
        float drawPx = max(wpx, 1.4) + 1.0;
        vAlpha = min(wpx / 1.4, 1.0);
        c.xy += nrm * side * drawPx / res * c.w;
        vSide = side; vWorld = mix(a, b, endT); vTan = normalize(b - a); vSeed = seed;
        gl_Position = c;
      }`,
    fragmentShader: `
      uniform vec3 lightDir; uniform float intensity; uniform float time;
      varying float vSide; varying float vAlpha; varying vec3 vWorld; varying vec3 vTan; varying float vSeed;
      void main(){
        float prof = 1.0 - smoothstep(0.35, 1.0, abs(vSide));
        vec3 V = normalize(cameraPosition - vWorld);
        vec3 Hh = normalize(lightDir + V);
        float th = abs(dot(vTan, Hh));
        float glint = pow(1.0 - th, 26.0);
        float glint2 = pow(1.0 - th, 5.0);
        vec3 silk = vec3(0.78, 0.84, 1.0);
        vec3 irid = 0.5 + 0.5*cos(6.2831*(th*3.0 + vec3(0.0,0.33,0.67)));
        float base = 0.16 + 0.08 * sin(vSeed*40.0 + time*0.8);
        vec3 col = silk * base + mix(vec3(1.0,0.93,0.8), irid, 0.25) * (glint * 2.2 + glint2 * 0.3);
        gl_FragColor = vec4(col * intensity, prof * vAlpha);
      }`,
  });
  const web = new THREE.Mesh(g, webMat);
  web.frustumCulled = false;
  web.renderOrder = 5;
  scene.add(web);

  // çiy damlaları
  const nd = 520;
  const dp = new Float32Array(nd * 3), ds = new Float32Array(nd), dz = new Float32Array(nd);
  for (let i = 0; i < nd; i++) {
    const s = segs[Math.floor(rand() * n)];
    const t = rand();
    const p = s[0].clone().lerp(s[1], t);
    dp.set([p.x, p.y, p.z], i * 3);
    ds[i] = rr(0.0025, 0.0065);
    dz[i] = rand();
  }
  const dg = new THREE.BufferGeometry();
  dg.setAttribute('position', new THREE.BufferAttribute(dp, 3));
  dg.setAttribute('dsize', new THREE.BufferAttribute(ds, 1));
  dg.setAttribute('seed', new THREE.BufferAttribute(dz, 1));
  dewMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    uniforms: { time: { value: 0 }, webC: { value: WEB_C }, res: { value: new THREE.Vector2(W, H) }, lightDir: { value: KEY_DIR }, intensity: { value: 1 } },
    vertexShader: `
      attribute float dsize; attribute float seed;
      uniform vec2 res; uniform vec3 lightDir;
      varying float vB; varying float vA;
      ${swayGLSL}
      void main(){
        vec3 p = sway(position);
        vec4 mv = viewMatrix * vec4(p,1.0);
        gl_Position = projectionMatrix * mv;
        float px = dsize * res.y * 0.5 * projectionMatrix[1][1] / -mv.z;
        gl_PointSize = max(px, 1.5) * 2.2;
        vA = min(px / 1.5, 1.0);
        vec3 V = normalize(cameraPosition - p);
        vec3 nrm = normalize(vec3(sin(seed*91.0), cos(seed*53.0), 1.4));
        float sp = pow(max(dot(reflect(-lightDir, nrm), V), 0.0), 18.0);
        float tw = pow(0.5 + 0.5*sin(time*(1.5+seed*2.0) + seed*60.0), 6.0);
        vB = 0.35 + sp * 4.0 + tw * 0.9;
      }`,
    fragmentShader: `
      varying float vB; varying float vA;
      void main(){ vec2 q = gl_PointCoord*2.0-1.0; float r2 = dot(q,q);
        float a = exp(-r2*5.0); if (a < 0.01) discard;
        gl_FragColor = vec4(vec3(1.0,0.95,0.85) * vB * a * vA, 1.0); }`,
  });
  const dew = new THREE.Points(dg, dewMat);
  dew.frustumCulled = false;
  dew.renderOrder = 6;
  scene.add(dew);
  window.webInfo = { segments: n, anchors: anchors.map((a) => a.dist.toFixed(2)) };
}

// küçük örümcek (ağın göbeğinde)
{
  const sp = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color: 0x1c1512, flatShading: true, roughness: 0.6 });
  const abd = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), m);
  abd.scale.set(0.011, 0.014, 0.009); abd.position.y = -0.012;
  const ceph = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), m);
  ceph.scale.set(0.0075, 0.008, 0.006); ceph.position.y = 0.006;
  sp.add(abd, ceph);
  const legG = new THREE.CylinderGeometry(0.0009, 0.0009, 1, 3);
  for (let i = 0; i < 8; i++) {
    const sgn = i < 4 ? 1 : -1; const k = i % 4;
    const ang = (k - 1.5) * 0.45;
    const l1 = new THREE.Mesh(legG, m);
    const dirx = sgn * Math.cos(ang), diry = Math.sin(ang);
    l1.scale.y = 0.02;
    l1.position.set(dirx * 0.01, 0.005 + diry * 0.01, 0);
    l1.rotation.z = Math.atan2(diry, dirx) - Math.PI / 2;
    const l2 = new THREE.Mesh(legG, m);
    l2.scale.y = 0.022;
    l2.position.set(dirx * 0.024, 0.005 + diry * 0.02 - 0.004 * (k < 2 ? -1 : 1), 0);
    l2.rotation.z = Math.atan2(diry * 1.6, dirx) - Math.PI / 2;
    sp.add(l1, l2);
  }
  sp.position.copy(WEB_C).add(new THREE.Vector3(0, 0, 0.012));
  scene.add(sp);
}

// ---------------------------------------------------------------------------
// Kum parçacıkları (rüzgârla savrulan)
// ---------------------------------------------------------------------------
function makeSand(count, center, size, wsize, bright) {
  const p = new Float32Array(count * 3), s = new Float32Array(count), sd = new Float32Array(count);
  for (let i = 0; i < count; i++) { p.set([rand(), rand(), rand()], i * 3); s[i] = rr(0.6, 1.4); sd[i] = rand(); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  g.setAttribute('psize', new THREE.BufferAttribute(s, 1));
  g.setAttribute('seed', new THREE.BufferAttribute(sd, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
    uniforms: { time: { value: 0 }, boxMin: { value: center.clone().sub(size.clone().multiplyScalar(0.5)) }, boxSize: { value: size },
      res: { value: new THREE.Vector2(W, H) }, wsize: { value: wsize }, bright: { value: bright }, lightDir: { value: KEY_DIR } },
    vertexShader: `
      attribute float psize; attribute float seed;
      uniform float time; uniform vec3 boxMin; uniform vec3 boxSize; uniform vec2 res; uniform float wsize; uniform vec3 lightDir;
      varying float vA; varying float vG;
      void main(){
        vec3 p = position * boxSize;
        vec3 wind = vec3(1.6, 0.0, 0.45) * (0.7 + 0.6*seed);
        p += wind * time;
        p.y += sin(time*1.3 + seed*30.0) * 0.25 + sin(time*0.37 + seed*11.0)*0.4;
        p.z += cos(time*0.9 + seed*17.0) * 0.2;
        p = mod(p, boxSize) + boxMin;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float d = -mv.z;
        float px = wsize * psize * res.y * 0.5 * projectionMatrix[1][1] / max(d, 0.01);
        gl_PointSize = clamp(px, 1.0, 7.0) * 1.6;
        vA = min(px, 1.0) * smoothstep(0.25, 0.8, d) * (1.0 - smoothstep(boxSize.x*0.35, boxSize.x*0.5, d));
        vec3 edge = min(p - boxMin, boxMin + boxSize - p) / boxSize;
        vA *= smoothstep(0.0, 0.08, min(edge.x, min(edge.y, edge.z)));
        vG = 0.5 + 1.5*pow(0.5 + 0.5*sin(time*3.0 + seed*80.0), 8.0);
      }`,
    fragmentShader: `
      uniform float bright;
      varying float vA; varying float vG;
      void main(){ vec2 q = gl_PointCoord*2.0-1.0; float a = exp(-dot(q,q)*3.5); if (a<0.02) discard;
        gl_FragColor = vec4(vec3(1.0, 0.82, 0.6) * bright * vG * a * vA, 1.0); }`,
  });
  const pts = new THREE.Points(g, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 4;
  scene.add(pts);
  return mat;
}
const sandMats = [
  makeSand(9000, new THREE.Vector3(0, HC + 4, 22), new THREE.Vector3(46, 10, 56), 0.012, 0.32),
  makeSand(1800, new THREE.Vector3(0, HC + 1.3, 2.8), new THREE.Vector3(5, 2.4, 5), 0.0035, 0.45),
  makeSand(4000, new THREE.Vector3(0, HC + 25, 110), new THREE.Vector3(160, 50, 160), 0.05, 0.22),
];

// ---------------------------------------------------------------------------
// Sis bulutları (billboard)
// ---------------------------------------------------------------------------
const mistMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, fog: false,
  uniforms: { time: { value: 0 }, col: { value: new THREE.Color(0x2a3a62) }, moonCol: { value: new THREE.Color(0x6a5a50) } },
  vertexShader: `
    attribute vec4 inst; // x,y,z offset handled by instanceMatrix; inst = seed, opacity
    varying vec2 vUv; varying float vSeed; varying float vOp;
    void main(){
      vUv = uv; vSeed = inst.x; vOp = inst.y;
      vec4 wp = instanceMatrix * vec4(0.0,0.0,0.0,1.0);
      float s = length(instanceMatrix[0].xyz);
      vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
      vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
      vec3 p = wp.xyz + (right * position.x + up * position.y * 0.45) * s;
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    }`,
  fragmentShader: `
    uniform float time; uniform vec3 col;
    varying vec2 vUv; varying float vSeed; varying float vOp;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
    float vn(vec2 x){ vec2 i=floor(x), f=fract(x); f=f*f*(3.0-2.0*f);
      return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
    float fbm(vec2 p){ float s=0.0,a=0.5; for(int i=0;i<4;i++){ s+=a*vn(p); p*=2.1; a*=0.5;} return s; }
    void main(){
      vec2 q = vUv*2.0-1.0;
      float r = length(q);
      float n = fbm(vUv*3.0 + vec2(time*0.03 + vSeed*10.0, vSeed*7.0));
      float a = smoothstep(1.0, 0.2, r) * smoothstep(0.25, 0.75, n);
      a *= smoothstep(-1.0, -0.2, q.y);
      gl_FragColor = vec4(col * (0.8 + 0.4*n), a * vOp);
    }`,
});
{
  const count = 70;
  const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2), mistMat, count);
  const inst = new Float32Array(count * 4);
  const d = new THREE.Object3D();
  let k = 0;
  for (let i = 0; i < count; i++) {
    let x, z;
    if (i < 45) { x = rr(-320, 320); z = rr(40, 520); }
    else { x = rr(-260, 260); z = rr(-420, -60); }
    const s = rr(35, 90);
    d.position.set(x, terrainHeight(x, z) + s * 0.12, z);
    d.scale.setScalar(s);
    d.updateMatrix();
    im.setMatrixAt(k, d.matrix);
    inst.set([rand(), rr(0.18, 0.38), 0, 0], k * 4);
    k++;
  }
  im.geometry.setAttribute('inst', new THREE.InstancedBufferAttribute(inst, 4));
  im.frustumCulled = false;
  im.renderOrder = 3;
  scene.add(im);
  // mağara önünde yere yakın ince sis
  const im2 = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2), mistMat, 14);
  const inst2 = new Float32Array(14 * 4);
  for (let i = 0; i < 14; i++) {
    const x = rr(-14, 14), z = rr(6, 40);
    const s = rr(4, 9);
    d.position.set(x, terrainHeight(x, z) + s * 0.08, z);
    d.scale.setScalar(s); d.updateMatrix();
    im2.setMatrixAt(i, d.matrix);
    inst2.set([rand(), rr(0.08, 0.16), 0, 0], i * 4);
  }
  im2.geometry.setAttribute('inst', new THREE.InstancedBufferAttribute(inst2, 4));
  im2.frustumCulled = false; im2.renderOrder = 3;
  scene.add(im2);
}

// ---------------------------------------------------------------------------
// Kamera yolu (monoton kübik interpolasyon, aşma yok)
// ---------------------------------------------------------------------------
const V = (x, y, z) => new THREE.Vector3(x, HC + y, z);
const CAM_KEYS = [
  { t: 0, p: V(-40, 175, 265), l: V(-260, 470, -700), fov: 50 },
  { t: 4.5, p: V(-28, 128, 235), l: V(-120, 160, -600), fov: 49 },
  { t: 10, p: V(-4, 56, 162), l: V(0, 22, -60), fov: 46 },
  { t: 16, p: V(1.5, 14, 46), l: V(0, 1.6, 0), fov: 44 },
  { t: 22, p: V(0.25, 1.75, 6.6), l: V(0.05, 1.0, 0.5), fov: 42 },
  { t: 26, p: V(0.08, 0.98, 2.35), l: V(0.0, 0.88, 0.6), fov: 40 },
  { t: 30, p: V(0.05, 0.94, 2.12), l: V(0.0, 0.87, 0.6), fov: 40 },
];
function monotoneTrack(keys, get) {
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
const tracks = {};
for (const c of ['x', 'y', 'z']) {
  tracks['p' + c] = monotoneTrack(CAM_KEYS, (k) => k.p[c]);
  tracks['l' + c] = monotoneTrack(CAM_KEYS, (k) => k.l[c]);
}
tracks.fov = monotoneTrack(CAM_KEYS, (k) => k.fov);
const camLook = new THREE.Vector3();
function placeCamera(t) {
  camera.position.set(tracks.px(t), tracks.py(t), tracks.pz(t));
  camLook.set(tracks.lx(t), tracks.ly(t), tracks.lz(t));
  // çok hafif el kamerası nefesi (deterministik)
  const amp = 0.004 * Math.min(1, camera.position.distanceTo(camLook) / 3);
  camLook.x += Math.sin(t * 0.7) * amp; camLook.y += Math.sin(t * 0.53 + 1) * amp;
  camera.fov = tracks.fov(t);
  camera.updateProjectionMatrix();
  camera.lookAt(camLook);
}

// ---------------------------------------------------------------------------
// Post-processing: bloom + ACES (OutputPass) + vinyet / kararma
// ---------------------------------------------------------------------------
const rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, rt);
composer.setPixelRatio(1);
composer.setSize(W, H);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(W, H), 0.55, 0.55, 0.82);
composer.addPass(bloom);
composer.addPass(new OutputPass());
const finalPass = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, fade: { value: 1 }, aspect: { value: W / H } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float fade; uniform float aspect; varying vec2 vUv;
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      vec2 q = (vUv - 0.5) * vec2(aspect, 1.0);
      float vig = 1.0 - smoothstep(0.45, 1.15, length(q)) * 0.55;
      gl_FragColor = vec4(c.rgb * vig * fade, 1.0);
    }`,
});
composer.addPass(finalPass);

// ---------------------------------------------------------------------------
// Kare üretimi
// ---------------------------------------------------------------------------
function update(t) {
  placeCamera(t);
  sky.position.copy(camera.position);
  stars.position.copy(camera.position);
  moon.position.copy(camera.position).addScaledVector(MOON_DIR, 1900);
  moon.lookAt(camera.position);
  skyMat.uniforms.time.value = t;
  starMat.uniforms.time.value = t;
  mistMat.uniforms.time.value = t;
  webMat.uniforms.time.value = t;
  dewMat.uniforms.time.value = t;
  for (const m of sandMats) m.uniforms.time.value = t;
  // ağ: yaklaştıkça parlaklaşır, sonda biraz daha "ışıldar"
  const webBoost = 0.85 + 0.5 * smoothstep(20, 26, t);
  webMat.uniforms.intensity.value = webBoost;
  dewMat.uniforms.intensity.value = webBoost;
  bloom.strength = 0.5 + 0.25 * smoothstep(21, 26, t);
  // güvercin: hafif nefes ve baş hareketi
  dove.scale.setScalar(1.05 * (1 + 0.012 * Math.sin(t * 2.2)));
  doveHead.rotation.y = 0.25 * Math.sin(t * 0.45) + 0.15 * Math.sign(Math.sin(t * 0.21 + 1)) * smoothstep(0.6, 1, Math.abs(Math.sin(t * 0.21 + 1)));
  doveHead.rotation.z = 0.06 * Math.sin(t * 0.8);
  // kararma (son 4.5 sn)
  const f = 1 - smoothstep(25.5, 30.0, t);
  finalPass.uniforms.fade.value = Math.pow(f, 1.3);
}

window.renderFrame = (frame) => {
  const t = frame / FPS;
  update(t);
  composer.render();
  return renderer.domElement.toDataURL('image/png');
};

// kamera–arazi mesafe kontrolü
{
  let minC = Infinity, at = 0;
  for (let f = 0; f < FPS * DURATION; f++) {
    const t = f / FPS;
    placeCamera(t);
    const c = camera.position.y - terrainHeight(camera.position.x, camera.position.z);
    if (c < minC) { minC = c; at = t; }
  }
  window.debugInfo = { HC, minClearance: minC, at, web: window.webInfo };
}
window.sceneReady = true;
