// ═══════════════════════════════════════════════════════════════════════════
//  ALİ — Zamanın Beş Anahtarı ana karakteri (10–11 yaş, stilize)
//  Tek kaynak dosya: geometri, malzemeler, iskelet, yüz ifadeleri, pozlar, animasyonlar.
//  Kullanım:  import { createAli } from './characters/Ali.js';
//             const ali = createAli();  scene.add(ali.root);  ali.update(dt);
//  Birimler metredir. Karakter +Z yönüne bakar, ayakları y=0'dadır.
// ═══════════════════════════════════════════════════════════════════════════
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RigBuilder, instantiate, attachToBone } from '../core/rig.js';
import { Character, sym, side, merge } from '../core/Character.js';
import * as G from '../core/geometry.js';
import * as TX from '../core/textures.js';

const { v3, lerp, smooth } = G;

// ── Renk paleti (referans görsel) ─────────────────────────────────────────
export const ALI_COLORS = {
  skin: '#f3c3a0', blush: '#ee8f78', freckle: '#c27b55', ear: '#e9ad8c',
  hairRoot: '#2a160b', hairTip: '#6a3b1c',
  brow: '#4a2814', lash: '#24130a', lip: '#b5584a', mouth: '#5b1e1e', tongue: '#e0716d', teeth: '#fbf7f0',
  sclera: '#f8f4ee',
  hoodie: '#eaa21f', rib: '#d9921a', lining: '#cc3b2c', shirt: '#9ba1a9', cord: '#f2ead8',
  denim: '#2f4f86', denimCuff: '#7f9cc9',
  shoe: '#f5f3ef', sole: '#e3ded4', red: '#d8392d',
  bag: '#454d59', bagDark: '#30363f', zip: '#c8c8c8', watch: '#23262b', star: '#fffaf0',
};

// ── Ölçüler ───────────────────────────────────────────────────────────────
const HEAD_C = v3(0, 1.25, 0.0);
const HEAD_R = 0.158;
const ARM_DIR = v3(0.42, -1, 0).normalize();       // bağlama (A) pozunda sol kol yönü
const UPPER = 0.205, FORE = 0.185;                  // üst kol, ön kol uzunluğu
const TORSO_Z = 0.72;                               // gövde derinlik oranı
const TORSO_PROFILE = [ // (yarıçap, y) — sweatshirt gövdesi
  [0.150, 0.565], [0.157, 0.60], [0.159, 0.70], [0.162, 0.82], [0.165, 0.92], [0.152, 0.975], [0.118, 1.015], [0.078, 1.042], [0.050, 1.05],
];

const gauss = (x, m, s) => Math.exp(-(((x - m) / s) ** 2));

// ── Oran ayarı (referans görsel: büyük baş, kısa bacak) ──────────────────
// Parçalar aşağıdaki "tasarım koordinatlarında" kurulur, ağırlıklar hesaplandıktan sonra
// bölgelerine göre bu dönüşümlerle son oranlara taşınır.
const DY = -0.12;                       // gövde, kollar ve baş aşağı iner
const HEAD_SCALE = 1.17;                // baş büyütme oranı
const HEAD_PIVOT = v3(0, 0.915, 0);     // (kaydırılmış koordinatta) boyun tabanı
const HEAD_DROP = -0.03;                // baş boyuna biraz daha gömülür (kısa boyun)
const LEG_K = (0.535 - 0.12) / (0.655 - 0.12); // bacak boyu kısaltma (bilek altı aynı kalır)
const XF = {
  upper: (p) => { p.y += DY; return p; },
  head: (p) => { p.y += DY + HEAD_DROP; return p.sub(HEAD_PIVOT).multiplyScalar(HEAD_SCALE).add(HEAD_PIVOT); },
  leg: (p) => { if (p.y > 0.655) p.y += DY; else if (p.y > 0.12) p.y = 0.12 + (p.y - 0.12) * LEG_K; return p; },
};
/** RigBuilder'ı bölge dönüşümüyle saran ince katman. ORIG: tasarım koordinatındaki kemik konumları. */
const ORIG = {};
function regions(rb) {
  const wrap = (r) => ({
    add: (g, m, b, o = {}) => rb.add(g, m, b, { ...o, post: XF[r] }),
    bone: (n, par, pos) => { ORIG[n] = v3(...pos); return rb.bone(n, par, XF[r](v3(...pos)).toArray()); },
  });
  return { upper: wrap('upper'), head: wrap('head'), leg: wrap('leg') };
}

function torsoR(y) {
  const P = TORSO_PROFILE;
  if (y <= P[0][1]) return P[0][0];
  for (let i = 1; i < P.length; i++) if (y <= P[i][1]) return lerp(P[i - 1][0], P[i][0], (y - P[i - 1][1]) / (P[i][1] - P[i - 1][1]));
  return P[P.length - 1][0];
}
/** Gövde yüzeyinin önündeki z değeri (aksesuarları yüzeye oturtmak için). */
function torsoFrontZ(x, y, off = 0) {
  const r = torsoR(y);
  return TORSO_Z * Math.sqrt(Math.max(0, r * r - x * x)) + off;
}

/** y'ye göre kemik zinciri boyunca yumuşak ağırlık. keys: [[y,'kemik'], ...] artan y */
function chain(keys) {
  return (p) => {
    const y = p.y;
    if (y <= keys[0][0]) return [[keys[0][1], 1]];
    for (let i = 1; i < keys.length; i++) {
      if (y <= keys[i][0]) {
        const t = smooth(keys[i - 1][0], keys[i][0], y);
        return [[keys[i - 1][1], 1 - t], [keys[i][1], t]];
      }
    }
    return [[keys[keys.length - 1][1], 1]];
  };
}

// ── Baş şekli ─────────────────────────────────────────────────────────────
function headGeometry(ws = 64, hs = 48) {
  const g = new THREE.SphereGeometry(1, ws, hs);
  const p = g.attributes.position;
  const d = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    d.fromBufferAttribute(p, i).normalize();
    let x = d.x, y = d.y, z = d.z * 0.96;
    if (y < 0) { const t = -y; const n = 1 - 0.2 * t * t; x *= n; z *= 1 - 0.05 * t * t; y *= 0.88; }
    const cheek = gauss(d.y, -0.3, 0.3) * gauss(Math.abs(d.x), 0.6, 0.32) * Math.max(0, d.z);
    const chin = gauss(d.y, -0.88, 0.18) * Math.max(0, d.z);
    x += d.x * cheek * 0.06; y += d.y * cheek * 0.03; z += d.z * cheek * 0.05 + chin * 0.025;
    if (d.y > 0.2) z += 0.015 * d.y * Math.max(0, d.z); // alın
    p.setXYZ(i, HEAD_C.x + x * HEAD_R, HEAD_C.y + y * HEAD_R, HEAD_C.z + z * HEAD_R);
  }
  g.computeVertexNormals();
  return g;
}

/** Yüz yüzeyinin z değerini bulmak için ızgara (kaş, ağız, burun yerleşimi). */
let SURF = null;
function surfZ(x, y) {
  if (!SURF) {
    const mesh = new THREE.Mesh(headGeometry(40, 30), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    mesh.updateMatrixWorld();
    const rc = new THREE.Raycaster();
    const x0 = -0.15, x1 = 0.15, y0 = 1.08, y1 = 1.40, step = 0.005;
    const nx = Math.round((x1 - x0) / step) + 1, ny = Math.round((y1 - y0) / step) + 1;
    const data = new Float32Array(nx * ny);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      rc.set(v3(x0 + i * step, y0 + j * step, 1), v3(0, 0, -1));
      const hit = rc.intersectObject(mesh, false)[0];
      data[j * nx + i] = hit ? hit.point.z : 0;
    }
    SURF = { x0, y0, step, nx, ny, data };
  }
  const { x0, y0, step, nx, ny, data } = SURF;
  const fx = Math.min(nx - 1.001, Math.max(0, (x - x0) / step)), fy = Math.min(ny - 1.001, Math.max(0, (y - y0) / step));
  const i = Math.floor(fx), j = Math.floor(fy), tx = fx - i, ty = fy - j;
  const a = data[j * nx + i], b = data[j * nx + i + 1], c = data[(j + 1) * nx + i], d = data[(j + 1) * nx + i + 1];
  return lerp(lerp(a, b, tx), lerp(c, d, tx), ty);
}

// ── Göz ölçüleri ──────────────────────────────────────────────────────────
const EYE_R = 0.044;
const EYE_IRIS = 0.62; // iris açısal yarıçapı (radyan)
function eyeCenter(s) { const x = 0.053 * s, y = 1.256; return v3(x, y, surfZ(x, y) - EYE_R * 0.6); }

// ── Malzemeler (bir kez oluşturulur, bütün örneklerde paylaşılır) ─────────
function makeMaterials() {
  const C = ALI_COLORS;
  const phys = (name, o) => new THREE.MeshPhysicalMaterial({ name, ...o });
  const std = (name, o) => new THREE.MeshStandardMaterial({ name, ...o });
  return {
    face: phys('yuz', { map: TX.skinTexture({ base: C.skin, blush: C.blush, freckle: C.freckle }), roughness: 0.55, sheen: 0.35, sheenColor: new THREE.Color('#ff9f80'), sheenRoughness: 0.5 }),
    skin: phys('cilt', { color: C.skin, roughness: 0.55, sheen: 0.35, sheenColor: new THREE.Color('#ff9f80'), sheenRoughness: 0.5 }),
    ear: phys('kulak_ici', { color: C.ear, roughness: 0.6 }),
    hair: phys('sac', { vertexColors: true, color: '#ffffff', roughness: 0.55, sheen: 0.3, sheenColor: new THREE.Color('#9a6238'), sheenRoughness: 0.4 }),
    brow: std('kas', { color: C.brow, roughness: 0.85 }),
    lash: std('kirpik', { color: C.lash, roughness: 0.7 }),
    sclera: phys('goz_aki', { color: C.sclera, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.05 }),
    iris: phys('iris', { map: TX.irisTexture({}), roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.03 }),
    cornea: phys('kornea', { color: '#ffffff', transparent: true, opacity: 0.08, roughness: 0.02, clearcoat: 1, clearcoatRoughness: 0, depthWrite: false }),
    catch: new THREE.MeshBasicMaterial({ name: 'goz_isigi', color: '#ffffff', toneMapped: false }),
    mouth: std('agiz_ici', { color: C.mouth, roughness: 0.6 }),
    tongue: std('dil', { color: C.tongue, roughness: 0.5 }),
    teeth: phys('dis', { color: C.teeth, roughness: 0.3, clearcoat: 0.5 }),
    lip: std('dudak_cizgisi', { color: C.lip, roughness: 0.6 }),
    hoodie: phys('sweatshirt', { color: C.hoodie, map: TX.knitTexture(), roughness: 0.85, sheen: 0.7, sheenColor: new THREE.Color('#ffd98a'), sheenRoughness: 0.7 }),
    rib: phys('ribana', { color: C.rib, map: TX.ribTexture(), roughness: 0.9, sheen: 0.5, sheenColor: new THREE.Color('#ffcf70'), sheenRoughness: 0.7 }),
    lining: phys('kapusonu_astar', { color: C.lining, roughness: 0.85, sheen: 0.4, sheenColor: new THREE.Color('#ff8a70') }),
    shirt: phys('tisort', { color: C.shirt, roughness: 0.9, sheen: 0.3 }),
    cord: std('kordon', { color: C.cord, roughness: 0.7 }),
    denim: phys('kot', { color: C.denim, map: TX.denimTexture(), roughness: 0.92, sheen: 0.3, sheenColor: new THREE.Color('#8fb0e8') }),
    denimCuff: phys('kot_paca', { color: C.denimCuff, map: TX.denimTexture(), roughness: 0.92 }),
    shoe: phys('ayakkabi', { color: C.shoe, roughness: 0.45, clearcoat: 0.3, clearcoatRoughness: 0.4 }),
    sole: std('taban', { color: C.sole, roughness: 0.8 }),
    red: phys('kirmizi_bagcik', { color: C.red, roughness: 0.6, sheen: 0.3 }),
    star: std('rozet', { color: C.star, roughness: 0.7 }),
    bag: phys('canta', { color: C.bag, roughness: 0.75, sheen: 0.4, sheenColor: new THREE.Color('#8a94a6') }),
    bagDark: phys('canta_koyu', { color: C.bagDark, roughness: 0.8 }),
    zip: std('fermuar', { color: C.zip, metalness: 0.8, roughness: 0.35 }),
    watch: phys('kol_saati', { color: C.watch, roughness: 0.4, clearcoat: 0.6 }),
    watchFace: std('kol_saati_ekran', { color: '#9fd3ff', emissive: '#2a5d86', emissiveIntensity: 0.6, roughness: 0.2 }),
  };
}

// ── Şablon: bütün geometri ve iskelet bir kez kurulur ─────────────────────
let TEMPLATE = null;

function buildTemplate() {
  const M = makeMaterials();
  const base = new RigBuilder();
  const R = regions(base);
  const rb = R.upper; // varsayılan bölge: üst gövde
  rb.pos = (n) => ORIG[n].clone();

  // İskelet (bağlama pozu = hafif A pozu)
  rb.bone('root', null, [0, 0, 0]);
  rb.bone('hips', 'root', [0, 0.655, 0]);
  rb.bone('spine', 'hips', [0, 0.76, 0]);
  rb.bone('chest', 'spine', [0, 0.88, 0]);
  rb.bone('neck', 'chest', [0, 1.03, -0.005]);
  R.head.bone('head', 'neck', [0, 1.10, -0.005]);
  const hand = {};
  for (const s of [1, -1]) {
    const S = s > 0 ? 'L' : 'R';
    const dir = v3(ARM_DIR.x * s, ARM_DIR.y, 0);
    const sh = v3(0.145 * s, 0.985, 0);
    const el = sh.clone().addScaledVector(dir, UPPER);
    const wr = el.clone().addScaledVector(dir, FORE);
    rb.bone(`shoulder_${S}`, 'chest', [0.045 * s, 0.985, 0]);
    rb.bone(`upperArm_${S}`, `shoulder_${S}`, sh.toArray());
    rb.bone(`foreArm_${S}`, `upperArm_${S}`, el.toArray());
    rb.bone(`hand_${S}`, `foreArm_${S}`, wr.toArray());
    // El çerçevesi: A = kol yönü, F = ileri (+z, başparmak tarafı), N = avuç içi (gövdeye bakar)
    const A = dir.clone(), F = v3(0, 0, 1), N = v3(-0.922 * s, -0.387, 0).normalize();
    hand[S] = { A, F, N, wr };
    const at = (u, v, w) => wr.clone().addScaledVector(A, u).addScaledVector(F, v).addScaledVector(N, w);
    const fingers = [['index', 0.0195, 1.0], ['middle', 0.0065, 1.08], ['ring', -0.0065, 1.0], ['pinky', -0.0185, 0.82]];
    for (const [f, v, k] of fingers) {
      const base = at(0.066, v, 0.002);
      const fd = A.clone().addScaledVector(F, v * 1.2).normalize();
      rb.bone(`${f}1_${S}`, `hand_${S}`, base.toArray());
      rb.bone(`${f}2_${S}`, `${f}1_${S}`, base.clone().addScaledVector(fd, 0.026 * k).toArray());
      hand[S][f] = { base, fd, k };
    }
    const tb = at(0.022, 0.024, 0.008);
    const td = A.clone().multiplyScalar(0.7).addScaledVector(F, 0.62).addScaledVector(N, 0.38).normalize();
    rb.bone(`thumb1_${S}`, `hand_${S}`, tb.toArray());
    rb.bone(`thumb2_${S}`, `thumb1_${S}`, tb.clone().addScaledVector(td, 0.024).toArray());
    hand[S].thumb = { base: tb, fd: td };

    R.leg.bone(`upperLeg_${S}`, 'hips', [0.075 * s, 0.64, 0]);
    R.leg.bone(`lowerLeg_${S}`, `upperLeg_${S}`, [0.078 * s, 0.36, 0.008]);
    R.leg.bone(`foot_${S}`, `lowerLeg_${S}`, [0.08 * s, 0.085, -0.008]);
    R.leg.bone(`toe_${S}`, `foot_${S}`, [0.08 * s, 0.03, 0.085]);
  }

  const torsoBind = chain([[0.70, 'hips'], [0.80, 'spine'], [0.90, 'chest'], [1.035, 'chest'], [1.07, 'neck']]);

  // ── Baş ──
  R.head.add(headGeometry(), M.face, chain([[1.11, 'neck'], [1.15, 'head']]));
  rb.add(G.capsuleBetween(v3(0, 0.99, -0.005), v3(0, 1.16, -0.008), 0.047, { radial: 16 }), M.skin, chain([[1.04, 'neck'], [1.13, 'head']]));
  const noseY = 1.212;
  R.head.add(G.place(G.ellipsoid(0.021, 0.017, 0.017, 20, 14), { pos: [0, noseY, surfZ(0, noseY) - 0.004] }), M.skin, 'head');
  for (const s of [1, -1]) {
    R.head.add(G.place(G.ellipsoid(0.022, 0.037, 0.03, 20, 14), { pos: [0.148 * s, 1.232, -0.005], rot: [0, 20 * s, -8 * s] }), M.skin, 'head');
    R.head.add(G.place(G.ellipsoid(0.012, 0.024, 0.017, 14, 10), { pos: [0.163 * s, 1.232, 0.0], rot: [0, 20 * s, -8 * s] }), M.ear, 'head');
  }

  // ── Saç: kafa kapağı + kıvırcık tutamlar ──
  buildHair(R.head, M);

  // ── Sweatshirt ──
  const torso = new THREE.LatheGeometry(TORSO_PROFILE.map(([r, y]) => new THREE.Vector2(r, y)), 48);
  torso.scale(1, 1, TORSO_Z);
  rb.add(torso, M.hoodie, torsoBind);
  rb.add(G.place(new THREE.TorusGeometry(0.153, 0.017, 10, 48), { rot: [90, 0, 0], scale: [1, 1, 1] }).scale(1, 1, TORSO_Z * 1.02).translate(0, 0.575, 0), M.rib, 'hips');
  // yaka, astar, tişört
  rb.add(G.place(new THREE.TorusGeometry(0.064, 0.017, 12, 36), { rot: [90 - 22, 0, 0], pos: [0, 1.04, 0.006] }).scale(1.05, 1, 0.92), M.hoodie, chain([[1.03, 'chest'], [1.07, 'neck']]));
  rb.add(G.place(new THREE.TorusGeometry(0.055, 0.011, 10, 36), { rot: [90 - 22, 0, 0], pos: [0, 1.05, 0.009] }).scale(1.05, 1, 0.92), M.lining, chain([[1.03, 'chest'], [1.07, 'neck']]));
  rb.add(G.place(new THREE.TorusGeometry(0.048, 0.008, 8, 32), { rot: [90 - 10, 0, 0], pos: [0, 1.052, 0.006] }), M.shirt, 'neck');
  // kapüşon (arkada toplanmış)
  rb.add(G.place(G.ellipsoid(0.125, 0.075, 0.07, 28, 18), { pos: [0, 1.035, -0.092], rot: [-18, 0, 0] }), M.hoodie, 'chest');
  rb.add(G.place(new THREE.TorusGeometry(0.085, 0.022, 10, 30, Math.PI), { pos: [0, 1.06, -0.07], rot: [-70, 0, 0] }), M.hoodie, 'chest');
  // kordonlar
  for (const s of [1, -1]) {
    const x = 0.024 * s;
    const top = v3(x, 1.03, torsoFrontZ(x, 1.0, 0.03));
    const pts = [top, v3(x * 1.05, 0.995, torsoFrontZ(x, 0.99, 0.008)), v3(x * 1.12, 0.95, torsoFrontZ(x, 0.95, 0.008)), v3(x * 1.15, 0.915, torsoFrontZ(x, 0.915, 0.009))];
    rb.add(G.tube(pts, { radius: 0.0042, radial: 6, segments: 10 }), M.cord, 'chest');
    rb.add(G.capsuleBetween(v3(x * 1.15, 0.918, torsoFrontZ(x, 0.915, 0.009)), v3(x * 1.16, 0.9, torsoFrontZ(x, 0.9, 0.009)), 0.0052, { radial: 8 }), M.cord, 'chest');
  }
  // kanguru cebi (gövde eğrisine göre bükülür)
  {
    const sh = new THREE.Shape();
    sh.moveTo(-0.1, 0); sh.lineTo(0.1, 0); sh.quadraticCurveTo(0.106, 0.004, 0.1, 0.012);
    sh.lineTo(0.072, 0.098); sh.quadraticCurveTo(0.068, 0.106, 0.06, 0.106);
    sh.lineTo(-0.06, 0.106); sh.quadraticCurveTo(-0.068, 0.106, -0.072, 0.098);
    sh.lineTo(-0.1, 0.012); sh.quadraticCurveTo(-0.106, 0.004, -0.1, 0);
    const pocket = G.plate(sh, 0.004, 0.0025);
    const p = pocket.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i) + 0.625;
      p.setXYZ(i, x, y, torsoFrontZ(x, y, 0.004) + p.getZ(i));
    }
    pocket.computeVertexNormals();
    rb.add(pocket, M.hoodie, torsoBind);
  }
  // göğüs rozeti: sekiz köşeli yıldız
  {
    const x = 0.062, y = 0.93, z = torsoFrontZ(x, y, 0.003);
    rb.add(G.place(G.plate(G.starShape(8, 0.0125, 0.0075), 0.0015, 0.0005), { pos: [x, y, z], rot: [0, THREE.MathUtils.radToDeg(Math.asin(x / torsoR(y))) * 0.9, 0] }), M.star, 'chest');
  }

  // ── Kollar ──
  for (const s of [1, -1]) {
    const S = s > 0 ? 'L' : 'R';
    const sh = rb.pos(`upperArm_${S}`), dir = v3(ARM_DIR.x * s, ARM_DIR.y, 0);
    const at = (d) => sh.clone().addScaledVector(dir, d);
    const sleeveBind = (p) => {
      const d = p.clone().sub(sh).dot(dir);
      const t = smooth(UPPER - 0.035, UPPER + 0.03, d);
      if (d < -0.005) return [[`upperArm_${S}`, 0.7], [`chest`, 0.3]];
      return [[`upperArm_${S}`, 1 - t], [`foreArm_${S}`, t]];
    };
    rb.add(G.tube([at(-0.03), at(0.06), at(0.15), at(0.25), at(0.36)], { radius: (t) => lerp(0.049, 0.046, t) + 0.004 * Math.sin(t * Math.PI), radial: 16, segments: 16 }), M.hoodie, sleeveBind);
    rb.add(G.place(G.ellipsoid(0.052, 0.052, 0.052, 20, 14), { pos: at(0.012).toArray() }), M.hoodie, (p) => [[`upperArm_${S}`, 0.8], ['chest', 0.2]]);
    rb.add(G.tube([at(0.348), at(0.376)], { radius: 0.0435, radial: 16, segments: 2 }), M.rib, `foreArm_${S}`);
    rb.add(G.capsuleBetween(at(0.36), at(UPPER + FORE + 0.012), 0.027, { radial: 12 }), M.skin, (p) => {
      const t = smooth(UPPER + FORE - 0.02, UPPER + FORE + 0.005, p.clone().sub(sh).dot(dir));
      return [[`foreArm_${S}`, 1 - t], [`hand_${S}`, t]];
    });
    buildHand(rb, M, S, hand[S]);
    if (S === 'L') { // kol saati
      const c = at(0.386);
      const torus = new THREE.TorusGeometry(0.03, 0.0065, 8, 28);
      torus.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v3(0, 0, 1), dir));
      torus.translate(c.x, c.y, c.z);
      rb.add(torus, M.watch, `foreArm_${S}`, { group: 'saat' });
      const back = hand[S].N.clone().negate();
      const face = G.alignY(new THREE.CylinderGeometry(0.0125, 0.0125, 0.007, 20), back, c.clone().addScaledVector(back, 0.031));
      rb.add(face, M.watch, `foreArm_${S}`, { group: 'saat' });
      rb.add(G.alignY(new THREE.CylinderGeometry(0.0095, 0.0095, 0.002, 20), back, c.clone().addScaledVector(back, 0.0348)), M.watchFace, `foreArm_${S}`, { group: 'saat' });
    }
  }

  // ── Bacaklar (kot) ──
  R.leg.add(new THREE.LatheGeometry([[0.0, 0.53], [0.06, 0.535], [0.11, 0.56], [0.136, 0.6], [0.142, 0.66], [0.14, 0.74]].map(([r, y]) => new THREE.Vector2(r, y)), 36).scale(1, 1, 0.74), M.denim, 'hips');
  for (const s of [1, -1]) {
    const S = s > 0 ? 'L' : 'R';
    const top = v3(0.075 * s, 0.70, 0), knee = rb.pos(`lowerLeg_${S}`), ank = v3(0.08 * s, 0.1, -0.006);
    const legBind = (p) => {
      if (p.y > 0.6) { const t = smooth(0.6, 0.68, p.y); return [[`upperLeg_${S}`, 1 - t], ['hips', t]]; }
      const t = smooth(0.33, 0.40, p.y);
      return [[`lowerLeg_${S}`, 1 - t], [`upperLeg_${S}`, t]];
    };
    R.leg.add(G.tube([top, v3(0.077 * s, 0.52, 0.004), knee, v3(0.079 * s, 0.22, 0.0), ank], { radius: (t) => lerp(0.072, 0.056, Math.min(1, t * 1.8)) + 0.002 * gauss(t, 0.5, 0.08), radial: 18, segments: 20 }), M.denim, legBind);
    R.leg.add(G.tube([v3(0.08 * s, 0.083, -0.006), v3(0.08 * s, 0.117, -0.006)], { radius: 0.0595, radial: 18, segments: 2 }), M.denimCuff, `lowerLeg_${S}`);
    buildShoe(R.leg, M, s, S);
  }

  // ── Sırt çantası (aksesuar) ──
  buildBackpack(rb, M);

  const tpl = base.compile();
  tpl.materials = M;
  return tpl;
}

function buildHand(rb, M, S, H) {
  const { A, F, N, wr } = H;
  const at = (u, v, w) => wr.clone().addScaledVector(A, u).addScaledVector(F, v).addScaledVector(N, w);
  const palm = new RoundedBoxGeometry(0.024, 0.064, 0.056, 3, 0.011); // x=kalınlık(N), y=uzunluk(A), z=genişlik
  const basis = new THREE.Matrix4().makeBasis(N, A, N.clone().cross(A).normalize());
  palm.applyMatrix4(basis);
  const c = at(0.036, 0, 0.0);
  palm.translate(c.x, c.y, c.z);
  rb.add(palm, M.skin, `hand_${S}`);
  for (const f of ['index', 'middle', 'ring', 'pinky']) {
    const { base, fd, k } = H[f];
    const r = f === 'pinky' ? 0.0078 : 0.0088;
    const mid = base.clone().addScaledVector(fd, 0.026 * k), tip = mid.clone().addScaledVector(fd, 0.022 * k);
    rb.add(G.capsuleBetween(base.clone().addScaledVector(fd, -0.004), mid, r, { radial: 10 }), M.skin, `${f}1_${S}`);
    rb.add(G.capsuleBetween(mid, tip, r * 0.95, { radial: 10 }), M.skin, `${f}2_${S}`);
  }
  const { base, fd } = H.thumb;
  const mid = base.clone().addScaledVector(fd, 0.024), tip = mid.clone().addScaledVector(fd, 0.02);
  rb.add(G.capsuleBetween(base, mid, 0.0105, { radial: 10 }), M.skin, `thumb1_${S}`);
  rb.add(G.capsuleBetween(mid, tip, 0.0095, { radial: 10 }), M.skin, `thumb2_${S}`);
}

function buildShoe(rb, M, s, S) {
  const x = 0.08 * s;
  const bind = (p) => { const t = smooth(0.045, 0.085, p.z); return [[`foot_${S}`, 1 - t], [`toe_${S}`, t]]; };
  rb.add(new RoundedBoxGeometry(0.094, 0.03, 0.222, 3, 0.012).translate(x, 0.016, 0.032), M.sole, bind);
  rb.add(new RoundedBoxGeometry(0.097, 0.007, 0.214, 2, 0.003).translate(x, 0.032, 0.032), M.red, bind);
  rb.add(G.place(G.ellipsoid(0.046, 0.05, 0.072, 24, 16), { pos: [x, 0.062, -0.012] }), M.shoe, bind);
  rb.add(G.place(G.ellipsoid(0.045, 0.034, 0.074, 24, 16), { pos: [x, 0.044, 0.073] }), M.shoe, bind);
  rb.add(G.place(new THREE.TorusGeometry(0.037, 0.011, 10, 28), { pos: [x, 0.1, -0.025], rot: [90 + 10, 0, 0] }), M.shoe, `foot_${S}`);
  rb.add(G.tube([v3(x, 0.085, 0.04), v3(x, 0.108, 0.012), v3(x, 0.122, -0.006)], { radius: 0.014, flat: [0.35, 1], up: v3(0, 1, 0.4), radial: 10, segments: 6 }), M.shoe, `foot_${S}`);
  const topY = (z) => Math.max(0.062 + 0.05 * Math.sqrt(Math.max(0, 1 - ((z + 0.012) / 0.072) ** 2)), 0.044 + 0.034 * Math.sqrt(Math.max(0, 1 - ((z - 0.073) / 0.074) ** 2))) + 0.003;
  [0.066, 0.046, 0.026, 0.006].forEach((z, i) => {
    const d = i % 2 ? 1 : -1;
    rb.add(G.tube([v3(x - 0.019, topY(z + 0.006 * d), z + 0.006 * d), v3(x, topY(z) + 0.002, z), v3(x + 0.019, topY(z - 0.006 * d), z - 0.006 * d)], { radius: 0.0036, radial: 6, segments: 6 }), M.red, bind);
  });
  const by = topY(0.004) + 0.006;
  for (const k of [1, -1]) {
    rb.add(G.place(new THREE.TorusGeometry(0.0095, 0.0033, 6, 16), { pos: [x + 0.011 * k, by + 0.002, 0.002], rot: [70, 0, 30 * k] }), M.red, `foot_${S}`);
    rb.add(G.tube([v3(x, by, 0.004), v3(x + 0.008 * k, by - 0.01, 0.012), v3(x + 0.012 * k, by - 0.022, 0.016)], { radius: 0.0028, radial: 6, segments: 6 }), M.red, `foot_${S}`);
  }
  rb.add(new RoundedBoxGeometry(0.022, 0.034, 0.012, 2, 0.004).translate(x, 0.092, -0.086), M.red, `foot_${S}`);
}

function buildBackpack(rb, M) {
  const g = { group: 'canta' };
  const bodyBind = chain([[0.8, 'spine'], [0.9, 'chest']]);
  rb.add(new RoundedBoxGeometry(0.235, 0.29, 0.11, 4, 0.04).translate(0, 0.86, -0.175), M.bag, bodyBind, g);
  rb.add(new RoundedBoxGeometry(0.175, 0.13, 0.045, 3, 0.018).translate(0, 0.8, -0.235), M.bagDark, bodyBind, g);
  rb.add(G.tube([v3(-0.078, 0.858, -0.258), v3(0, 0.866, -0.259), v3(0.078, 0.858, -0.258)], { radius: 0.0025, radial: 6, segments: 8 }), M.zip, bodyBind, g);
  rb.add(G.tube([v3(-0.035, 1.0, -0.18), v3(0, 1.035, -0.18), v3(0.035, 1.0, -0.18)], { radius: 0.007, radial: 8, segments: 10 }), M.bagDark, 'chest', g);
  for (const s of [1, -1]) {
    const x = 0.088 * s;
    const pts = [
      v3(x * 0.85, 0.99, -0.125), v3(x, 1.036, -0.06), v3(x, 1.03, 0.02), v3(x * 1.02, 0.99, torsoFrontZ(x, 0.99, 0.012)),
      v3(x * 1.05, 0.9, torsoFrontZ(x * 1.05, 0.9, 0.012)), v3(x * 1.15, 0.8, torsoFrontZ(x * 1.15, 0.8, 0.012)),
      v3(x * 1.55, 0.745, 0.04), v3(x * 1.45, 0.73, -0.09), v3(x * 1.1, 0.75, -0.14),
    ];
    rb.add(G.tube(pts, { radius: 0.0115, radial: 8, segments: 40, flat: [1, 0.45] }), M.bagDark, chain([[0.82, 'spine'], [0.9, 'chest']]), g);
  }
}

// ── Saç ──
function buildHair(rb, M) {
  const r = G.rng(1234);
  const C0 = new THREE.Color(ALI_COLORS.hairRoot), C1 = new THREE.Color(ALI_COLORS.hairTip);
  const col = (t) => C0.clone().lerp(C1, Math.pow(t, 0.8));
  // kapak: kafanın biraz büyütülmüş hali; saç çizgisinin altındaki verteksler içeri itilir
  const cap = headGeometry(48, 36);
  {
    const p = cap.attributes.position, d = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      d.fromBufferAttribute(p, i).sub(HEAD_C);
      const n = d.clone().normalize();
      const line = lerp(-0.35, 0.5, (n.z + 1) / 2) + 0.12 * gauss(n.z, 0.15, 0.35) - 0.05 * gauss(n.z, 0.6, 0.15) * (Math.abs(n.x) > 0.3 ? 1 : 0);
      const k = n.y > line ? 1.035 : 0.94;
      d.multiplyScalar(k);
      p.setXYZ(i, HEAD_C.x + d.x, HEAD_C.y + d.y, HEAD_C.z + d.z);
    }
    cap.computeVertexNormals();
    G.paint(cap, C0.clone().lerp(C1, 0.45));
  }
  rb.add(cap, M.hair, 'head');

  const crown = v3(0.0, 0.8, -0.6).normalize();
  const roots = [];
  const total = 150; // Fibonacci küresi ile tutam kökleri
  for (let i = 0; i < total; i++) {
    const y = 1 - ((i + 0.5) / total) * 2;
    const rr = Math.sqrt(1 - y * y), a = i * 2.39996;
    const n = v3(Math.cos(a) * rr, y, Math.sin(a) * rr);
    const line = lerp(-0.3, 0.64, (n.z + 1) / 2) + 0.1 * gauss(n.z, 0.15, 0.35);
    if (n.y < line + 0.02) continue;
    roots.push(n);
  }
  /** Tek kıvırcık tutam: kökten dışarı kalkar, akış yönünde ilerler, ucu geri kıvrılır. */
  const addLock = (n, opts = {}) => {
    const lift = opts.lift ?? 1.0;
    const root = HEAD_C.clone().addScaledVector(n, HEAD_R * lift);
    const flow = opts.flow ? opts.flow.clone() : n.clone().sub(crown);
    if (flow.lengthSq() < 0.02) flow.set(r() - 0.5, 0, r() - 0.5);
    flow.addScaledVector(n, -flow.dot(n)).normalize();
    const sv = n.clone().cross(flow).normalize();
    flow.addScaledVector(sv, (r() - 0.5) * 0.8).addScaledVector(v3(0, -1, 0), 0.2).addScaledVector(n, -flow.dot(n)).normalize();
    const frontK = smooth(0.15, 0.75, n.z) * (opts.flow ? 0 : 1);
    if (frontK > 0) { flow.lerp(v3(n.x > 0 ? 0.8 : -0.8, 0.25, 0.2), frontK * 0.7).addScaledVector(n, -flow.dot(n)).normalize(); }
    const L = (opts.len ?? 0.06 + r() * 0.035) * (1 - 0.35 * frontK);
    const R0 = opts.r ?? 0.023 + r() * 0.01;
    const H = opts.h ?? 0.03 + r() * 0.012; // dışa kalkma (hacim)
    const c = (r() > 0.5 ? 1 : -1) * (0.7 + r() * 0.5);
    const P = (f, h, sd) => root.clone().addScaledVector(flow, L * f).addScaledVector(n, h).addScaledVector(sv, sd * c);
    const pts = [P(0, -0.012, 0), P(0.28, H * 0.8, 0.002), P(0.62, H, 0.008), P(0.92, H * 0.6, 0.018), P(0.98, H * 0.15, 0.03), P(0.8, H * 0.05, 0.036), P(0.66, H * 0.25, 0.03)];
    rb.add(G.tube(pts, { radius: (t) => R0 * Math.max(0.18, Math.pow(1 - t, 0.6)) * (0.8 + 0.35 * Math.sin(t * Math.PI * 0.9)), radial: 8, segments: 15, colorFn: col }), M.hair, 'head');
  };
  for (const n of roots) addLock(n);
  // ense ve arka: tepeden aşağı akan ek tutamlar (arka görünüşte boşluk kalmasın)
  for (const [x, y] of [[0, 0.55], [-0.2, 0.5], [0.2, 0.5], [0, 0.3], [-0.25, 0.25], [0.25, 0.25], [-0.12, 0.05], [0.12, 0.05], [0, 0.72], [-0.15, 0.68], [0.15, 0.68]]) {
    const n = v3(x, y, -Math.sqrt(Math.max(0.05, 1 - x * x - y * y))).normalize();
    addLock(n, { flow: v3(x * 0.4, -1, -0.2), len: 0.06 + r() * 0.02, r: 0.026, h: 0.032, lift: 1.04 });
  }
  // tepe girdabı: akışın belirsiz olduğu tepe noktasını örten tutamlar
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const n = crown.clone().add(v3(Math.cos(a) * 0.16, Math.sin(a) * 0.1, Math.sin(a) * 0.12)).normalize();
    addLock(n, { flow: v3(-Math.sin(a), 0, Math.cos(a)), len: 0.05, r: 0.024, h: 0.03, lift: 1.03 });
  }
  // İkinci katman: tepede hacim
  for (const n of roots) if (n.y > 0.45 && r() > 0.35) addLock(n, { lift: 1.07, len: 0.055 + r() * 0.03, r: 0.022 + r() * 0.008, h: 0.026 });
  // Alnın üstüne düşen kâküller (referanstaki gibi bir yana savrulmuş)
  const front = [[-0.08, 0.76, 0.64, 0.055], [0.14, 0.74, 0.65, 0.05], [0.33, 0.7, 0.63, 0.045], [-0.3, 0.72, 0.62, 0.05], [0.03, 0.86, 0.5, 0.06]];
  for (const [x, y, z, len] of front) addLock(v3(x, y, z).normalize(), { flow: v3(0.5 - x * 0.5, -0.35, 0.7), len, r: 0.025, h: 0.03, lift: 1.05 });
  // saç çizgisini örten kısa perçemler
  for (const [x, y] of [[-0.42, 0.6], [-0.2, 0.66], [0.0, 0.68], [0.2, 0.66], [0.4, 0.6], [0.56, 0.5], [-0.58, 0.5]]) {
    const n = v3(x, y, Math.sqrt(Math.max(0.05, 1 - x * x - y * y))).normalize();
    addLock(n, { flow: v3(-x * 0.6 + 0.15, -0.8, 0.3), len: 0.038 + r() * 0.012, r: 0.02, h: 0.02, lift: 1.02 });
  }
}

// ── Yüz: gözler, kapaklar, kaşlar, ağız (örnek başına, kafaya bağlı) ─────
const GEO = {}; // örnekler arasında paylaşılan küçük geometriler
function eyeGeos() {
  if (GEO.eye) return GEO.eye;
  const iris = new THREE.SphereGeometry(EYE_R * 1.004, 32, 10, 0, Math.PI * 2, 0, EYE_IRIS);
  iris.rotateX(Math.PI / 2);
  const p = iris.attributes.position, uv = iris.attributes.uv, k = 1 / (2 * EYE_R * Math.sin(EYE_IRIS));
  for (let i = 0; i < p.count; i++) uv.setXY(i, 0.5 + p.getX(i) * k, 0.5 + p.getY(i) * k);
  const cornea = new THREE.SphereGeometry(EYE_R * 1.02, 32, 12, 0, Math.PI * 2, 0, 0.9).rotateX(Math.PI / 2);
  const lidU = new THREE.SphereGeometry(EYE_R * 1.085, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2);
  const lidL = new THREE.SphereGeometry(EYE_R * 1.07, 32, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
  const lash = new THREE.TorusGeometry(EYE_R * 1.085, 0.0026, 6, 32, Math.PI).rotateX(Math.PI / 2);
  // kirpik çizgisini dış köşede hafifçe kalınlaştıran küçük kuyruk
  GEO.eye = { sclera: new THREE.SphereGeometry(EYE_R, 32, 24), iris, cornea, lidU, lidL, lash, catch: new THREE.CircleGeometry(0.0062, 16), catch2: new THREE.CircleGeometry(0.0028, 12) };
  return GEO.eye;
}

function buildFace(ch, tpl) {
  const M = tpl.materials;
  const head = ch.bones.head;
  const E = eyeGeos();
  ch.faceRig = { eyes: [], brows: [] };
  // Yüz parçaları tasarım koordinatlarında kurulur; faceRoot bunları baş bölgesinin
  // oran dönüşümüyle (XF.head) aynı şekilde kafa kemiğine taşır.
  const headDef = tpl.boneDefs.find((d) => d.name === 'head').pos;
  const faceRoot = new THREE.Group();
  faceRoot.name = 'yuz';
  faceRoot.position.set(0, (DY + HEAD_DROP) * HEAD_SCALE, 0).addScaledVector(HEAD_PIVOT, 1 - HEAD_SCALE).sub(headDef);
  faceRoot.scale.setScalar(HEAD_SCALE);
  head.add(faceRoot);
  for (const s of [1, -1]) {
    const c = eyeCenter(s);
    const holder = new THREE.Group(); holder.position.copy(c); faceRoot.add(holder);
    const gaze = new THREE.Group(); holder.add(gaze);
    gaze.add(new THREE.Mesh(E.sclera, M.sclera), new THREE.Mesh(E.iris, M.iris));
    const cornea = new THREE.Mesh(E.cornea, M.cornea); cornea.castShadow = false; gaze.add(cornea);
    const lidU = new THREE.Group(), lidL = new THREE.Group();
    lidU.add(new THREE.Mesh(E.lidU, M.skin), new THREE.Mesh(E.lash, M.lash));
    lidL.add(new THREE.Mesh(E.lidL, M.skin));
    holder.add(lidU, lidL);
    // ışık yansıması kafaya göre sabit kalır (sinema gözü)
    const cdir = v3(0.42, 0.5, 0.76).normalize();
    const cl = new THREE.Mesh(E.catch, M.catch); cl.position.copy(cdir).multiplyScalar(EYE_R * 1.03); cl.lookAt(cdir.clone().multiplyScalar(2)); holder.add(cl);
    const cdir2 = v3(-0.3, -0.25, 0.92).normalize();
    const cl2 = new THREE.Mesh(E.catch2, M.catch); cl2.position.copy(cdir2).multiplyScalar(EYE_R * 1.03); cl2.lookAt(cdir2.clone().multiplyScalar(2)); holder.add(cl2);
    for (const m of [cl, cl2]) m.castShadow = false;
    ch.faceRig.eyes.push({ s, holder, gaze, lidU, lidL, catches: [cl, cl2] });

    // kaş
    const bx = 0.058 * s, by = 1.308;
    const pivot = new THREE.Group(); pivot.position.set(bx, by, surfZ(bx, by) + 0.004); faceRoot.add(pivot);
    const pts = [[0.024, 1.299], [0.04, 1.307], [0.06, 1.311], [0.08, 1.307], [0.095, 1.297]].map(([x, y]) => v3(x * s - bx, y - by, surfZ(x * s, y) + 0.006 - pivot.position.z - 0));
    // pivot.position artık kemiğe göre; yüzey z'si karakter uzayında hesaplandı → farkı koru
    const pz = surfZ(bx, by) + 0.004;
    pts.forEach((p, i) => { const x = [0.024, 0.04, 0.06, 0.08, 0.095][i] * s, y = [1.299, 1.307, 1.311, 1.307, 1.297][i]; p.z = surfZ(x, y) + 0.006 - pz; });
    const brow = new THREE.Mesh(G.tube(pts, { radius: (t) => lerp(0.0092, 0.005, t) * (t < 0.08 ? 0.75 + t * 3 : 1), flat: [0.42, 1], up: v3(0, 0, 1), radial: 10, segments: 14 }), M.brow);
    pivot.add(brow);
    ch.faceRig.brows.push({ s, pivot, base: pivot.position.clone() });
  }
  // ağız
  const mouth = new THREE.Group(); faceRoot.add(mouth);
  ch.faceRig.mouth = { group: mouth, key: '', meshes: { inside: new THREE.Mesh(undefined, M.mouth), teeth: new THREE.Mesh(undefined, M.teeth), tongue: new THREE.Mesh(undefined, M.tongue), line: new THREE.Mesh(undefined, M.lip) } };
  for (const m of Object.values(ch.faceRig.mouth.meshes)) { m.castShadow = false; mouth.add(m); }
  faceRoot.traverse((o) => { if (o.isMesh) { o.receiveShadow = true; o.castShadow = o.material !== M.catch && o.material !== M.cornea && o.parent !== mouth; } });
  ch.faceRig.headPos = tpl.boneDefs.find((d) => d.name === 'head').pos.clone();
}

/** Parametrik ağız geometrisi (karakter uzayında, sonra kafa kemiğine göre kaydırılır). */
function mouthGeometry(P, headPos) {
  const N = 24;
  const W = 0.052 * P.mouthWidth * (1 - 0.42 * P.mouthRound);
  const cx = P.mouthShift * 0.012, cy = 1.163;
  const s = P.mouthSmile, o = Math.max(0, P.mouthOpen), rnd = P.mouthRound;
  const base = (t) => cy + s * 0.011 * (t * t) - s * 0.0035 + P.mouthTilt * 0.006 * t;
  const hU = o * (0.004 + 0.012 * rnd);
  const hL = o * (0.024 + 0.006 * rnd) * (1 + 0.2 * Math.max(0, s));
  const up = (t) => base(t) + hU * Math.sqrt(Math.max(0, 1 - t * t));
  const lo = (t) => base(t) - hL * Math.pow(Math.max(0, 1 - t * t), 0.7 - 0.2 * rnd);
  const X = (t) => cx + t * W / 2;
  const Z = (x, y, off) => surfZ(x, y) + off;
  const shift = (g) => g; // ağız grubu kafa kemiğine göre zaten kaydırılmış durumda
  const strip = (topF, botF, off, tRange = 1) => {
    const pos = [], idx = [];
    for (let i = 0; i <= N; i++) {
      const t = (-1 + 2 * i / N) * tRange, x = X(t);
      const yt = topF(t), yb = Math.min(yt, botF(t));
      pos.push(x, yt, Z(x, yt, off), x, yb, Z(x, yb, off));
      if (i < N) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    return shift(g);
  };
  const out = {};
  if (o > 0.02) {
    out.inside = strip(up, lo, 0.0012);
    const teethH = 0.0075 + 0.003 * Math.max(0, s);
    out.teeth = strip((t) => up(t) - 0.0006, (t) => Math.max(lo(t), up(t) - teethH), 0.0019, 0.78);
    out.tongue = strip((t) => Math.min(up(t) - teethH - 0.001, lo(t) + (up(t) - lo(t)) * 0.42 * (1 - t * t)), lo, 0.0018, 0.7);
    const loop = [];
    for (let i = 0; i <= N; i++) { const t = -1 + 2 * i / N; loop.push(v3(X(t), up(t), Z(X(t), up(t), 0.0016))); }
    for (let i = N - 1; i >= 1; i--) { const t = -1 + 2 * i / N; loop.push(v3(X(t), lo(t), Z(X(t), lo(t), 0.0016))); }
    loop.push(loop[0].clone());
    out.line = shift(G.tube(new THREE.CatmullRomCurve3(loop, true), { radius: 0.0018, radial: 6, segments: 64, caps: false }));
  } else {
    const pts = [];
    for (let i = 0; i <= 12; i++) { const t = -1 + 2 * i / 12; pts.push(v3(X(t), base(t), Z(X(t), base(t), 0.0018))); }
    out.line = shift(G.tube(pts, { radius: (t) => 0.0026 * Math.pow(Math.sin(Math.PI * (0.06 + 0.88 * t)), 0.5), radial: 6, segments: 24 }));
  }
  return out;
}

function applyFace(ch, P) {
  const F = ch.faceRig;
  const close = Math.max(P.lidU, P.blink);
  for (const e of F.eyes) {
    e.gaze.rotation.set(-P.gazeY * 0.32, P.gazeX * 0.42, 0);
    const openU = -0.72 - P.wide * 0.3;
    const line = P.lidLine;
    e.lidU.rotation.x = lerp(openU, line, close);
    e.lidL.rotation.x = lerp(0.78 + P.wide * 0.1, line + 0.03, Math.max(P.lidL, close * 0.5));
    const vis = close < 0.92;
    for (const c of e.catches) c.visible = vis;
  }
  for (const b of F.brows) {
    const raise = b.s > 0 ? P.browL : P.browR;
    const inner = b.s > 0 ? P.browInL : P.browInR;
    b.pivot.position.set(b.base.x, b.base.y + raise * 0.011, b.base.z);
    b.pivot.rotation.z = -b.s * inner * 0.28;
  }
  const keys = ['mouthOpen', 'mouthSmile', 'mouthWidth', 'mouthRound', 'mouthShift', 'mouthTilt'];
  const key = keys.map((k) => P[k].toFixed(3)).join('|');
  if (key !== F.mouth.key) {
    F.mouth.key = key;
    const g = mouthGeometry(P, F.headPos);
    for (const [name, mesh] of Object.entries(F.mouth.meshes)) {
      if (mesh.geometry && mesh.geometry !== EMPTY) mesh.geometry.dispose();
      mesh.geometry = g[name] || EMPTY;
      mesh.visible = !!g[name];
    }
  }
}
const EMPTY = new THREE.BufferGeometry();

// ── Yüz ifadeleri ──────────────────────────────────────────────────────────
const FACE_DEFAULTS = { lidU: 0, lidL: 0, lidLine: 0.04, wide: 0, browL: 0, browR: 0, browInL: 0, browInR: 0, mouthOpen: 0, mouthSmile: 0.35, mouthWidth: 1, mouthRound: 0, mouthShift: 0, mouthTilt: 0, gazeX: 0, gazeY: 0 };
export const ALI_EXPRESSIONS = {
  notr: {},
  mutlu: { mouthOpen: 0.75, mouthSmile: 1, mouthWidth: 1.12, lidL: 0.32, browL: 0.25, browR: 0.25, browInL: 0.1, browInR: 0.1 },
  kahkaha: { mouthOpen: 1, mouthSmile: 1, mouthWidth: 1.15, lidU: 1, lidL: 1, lidLine: -0.32, browL: 0.45, browR: 0.45, browInL: 0.3, browInR: 0.3 },
  dusunceli: { mouthSmile: -0.1, mouthWidth: 0.75, mouthShift: 0.6, mouthTilt: 0.5, browL: 0.7, browR: -0.15, browInL: -0.2, browInR: -0.3, gazeX: 0.45, gazeY: 0.5, lidU: 0.12 },
  saskin: { mouthOpen: 0.75, mouthRound: 1, mouthSmile: 0, mouthWidth: 0.95, wide: 1, browL: 1, browR: 1, browInL: 0.4, browInR: 0.4 },
  uzgun: { mouthSmile: -0.7, mouthWidth: 0.85, browInL: 0.9, browInR: 0.9, browL: 0.1, browR: 0.1, lidU: 0.25, gazeY: -0.35 },
  uykulu: { lidU: 0.62, lidL: 0.15, mouthSmile: 0, mouthWidth: 0.9, browL: -0.15, browR: -0.15, gazeY: -0.15 },
  kararli: { mouthSmile: 0.15, mouthWidth: 0.95, browL: -0.35, browR: -0.35, browInL: -0.45, browInR: -0.45, lidU: 0.15, lidL: 0.2 },
};

// ── Pozlar ─────────────────────────────────────────────────────────────────
const relaxedFingers = (k = 1) => merge(
  sym({ index1: [0, 0, -12 * k], index2: [0, 0, -16 * k], middle1: [0, 0, -16 * k], middle2: [0, 0, -18 * k], ring1: [0, 0, -20 * k], ring2: [0, 0, -20 * k], pinky1: [0, 0, -24 * k], pinky2: [0, 0, -22 * k], thumb1: [0, -10 * k, 0], thumb2: [0, -8 * k, 0] }),
);
const fist = (S) => side(S, { index1: [0, 0, -80], index2: [0, 0, -95], middle1: [0, 0, -85], middle2: [0, 0, -95], ring1: [0, 0, -88], ring2: [0, 0, -95], pinky1: [0, 0, -90], pinky2: [0, 0, -95], thumb1: [0, -45, 0], thumb2: [0, -40, 0] });
const openHand = (S) => side(S, { index1: [0, 0, 6], index2: [0, 0, 0], middle1: [0, 0, 0], middle2: [0, 0, 0], ring1: [0, 0, -4], ring2: [0, 0, 0], pinky1: [0, 0, -8], pinky2: [0, 0, 0], thumb1: [0, 18, 0], thumb2: [0, 6, 0] });

/** Dirsek bükmesi: kolun A-pozundaki eğik menteşe ekseni etrafında (sol kol için; sym/side sağa aynalar). */
const elbow = (deg) => ({ axis: [-0.922, -0.387, 0], angle: deg });

export const ALI_POSES = {
  bind: {},
  notr: merge(relaxedFingers(), sym({ shoulder: [0, 0, -4], upperArm: [4, 0, -11], foreArm: elbow(14), hand: [0, -8, 4], upperLeg: [0, 0, 1], foot: [0, 0, -1] })),
  eller_belde: merge(
    sym({ shoulder: [0, 0, 4], upperArm: [-12, 22, 30, 'YXZ'], foreArm: [-25, 0, -85, 'XZY'], hand: [-10, -60, 20], upperLeg: [0, 0, 4], foot: [0, 0, -4] }),
    sym({ index1: [0, 0, -18], index2: [0, 0, -10], middle1: [0, 0, -18], middle2: [0, 0, -10], ring1: [0, 0, -20], ring2: [0, 0, -12], pinky1: [0, 0, -22], pinky2: [0, 0, -12], thumb1: [0, 20, 0], thumb2: [0, 10, 0] }),
    { chest: [-4, 0, 0], head: [-3, 0, 2] },
  ),
  el_sallama: merge(relaxedFingers(), sym({ upperArm: [4, 0, -11], foreArm: elbow(14), upperLeg: [0, 0, 1] }),
    side('L', { shoulder: [0, 0, 10], upperArm: [-10, -15, 88, 'YXZ'], foreArm: [0, 0, 62], hand: [0, -75, 8] }), openHand('L'),
    { chest: [0, 0, -4], head: [0, 0, -6], neck: [0, 0, -2] }),
  dusunme: merge(relaxedFingers(), sym({ upperLeg: [0, 0, 1] }),
    side('R', { upperArm: [-58, 0, -24], foreArm: elbow(148), hand: [25, 0, 10] }),
    side('R', { index1: [0, 0, -5], index2: [0, 0, -10], middle1: [0, 0, -85], middle2: [0, 0, -95], ring1: [0, 0, -88], ring2: [0, 0, -95], pinky1: [0, 0, -90], pinky2: [0, 0, -95], thumb1: [0, -20, 0], thumb2: [0, -10, 0] }),
    side('L', { upperArm: [-20, -55, -20], foreArm: elbow(95) }),
    { head: [8, -10, 8], neck: [0, -4, 0], chest: [2, -6, 0] }),
  sevinc: merge(sym({ shoulder: [0, 0, 18], upperArm: [0, -15, 120, 'YXZ'], foreArm: [-10, 0, 20], hand: [0, -40, 0], upperLeg: [0, 0, 5] }), openHand('L'), openHand('R'),
    { chest: [-8, 0, 0], head: [-10, 0, 0], spine: [-4, 0, 0] }),
};

// ── Animasyonlar (eklemeli katmanlar; temel pozun üstüne biner) ───────────
const sin = Math.sin, TAU = Math.PI * 2;
export const ALI_CLIPS = {
  nefes: { duration: 4, fn: (t) => { const a = sin((t / 4) * TAU); return { pose: { chest: [a * 1.6, 0, 0], spine: [a * 0.6, 0, 0], head: [-a * 1.5, sin((t / 4) * TAU * 0.5) * 2, 0], ...sym({ shoulder: [0, 0, a * 1.2] }) } }; } },
  el_salla: { duration: 1.2, fn: (t) => { const a = sin((t / 1.2) * TAU * 2); return { pose: { ...side('L', { foreArm: [0, 0, a * 22] }), ...side('L', { hand: [0, a * 10, 0] }) }, face: { mouthSmile: 0.2 } }; } },
  yuru: {
    duration: 1.0,
    fn: (t) => {
      const p = (t / 1.0) * TAU, a = sin(p), c = Math.cos(p);
      return {
        pose: {
          ...side('L', { upperLeg: [-a * 26, 0, 0], lowerLeg: [Math.max(0, -c) * 38 + 6, 0, 0], foot: [a * 8, 0, 0], upperArm: [a * 22, 0, 0], foreArm: [-12, 0, 0] }),
          ...side('R', { upperLeg: [a * 26, 0, 0], lowerLeg: [Math.max(0, c) * 38 + 6, 0, 0], foot: [-a * 8, 0, 0], upperArm: [-a * 22, 0, 0], foreArm: [-12, 0, 0] }),
          spine: [4, a * 5, 0], chest: [0, -a * 6, 0], head: [0, a * 3, 0],
          $pos: { hips: [0, Math.abs(sin(p)) * 0.018 - 0.01, 0] },
        },
      };
    },
  },
  zipla: {
    duration: 1.1,
    fn: (t) => {
      const k = t / 1.1;
      const up = k < 0.25 ? -smooth(0, 0.25, k) * 0.05 : k < 0.75 ? Math.sin(((k - 0.25) / 0.5) * Math.PI) * 0.16 : -Math.sin(((k - 0.75) / 0.25) * Math.PI) * 0.04;
      const crouch = k < 0.25 ? smooth(0, 0.25, k) : k > 0.75 ? Math.sin(((k - 0.75) / 0.25) * Math.PI) : 0;
      return { pose: { ...sym({ upperLeg: [-crouch * 35, 0, 0], lowerLeg: [crouch * 60, 0, 0], foot: [-crouch * 25, 0, 0], upperArm: [0, 0, up * 300] }), spine: [crouch * 12, 0, 0], $pos: { hips: [0, up - crouch * 0.05, 0] } } };
    },
  },
};

// ── Fabrika ───────────────────────────────────────────────────────────────
/**
 * Yeni bir Ali örneği oluşturur. Geometri ve malzemeler bütün örneklerde paylaşılır.
 * @param {{ backpack?: boolean, watch?: boolean, pose?: string, expression?: string }} opts
 */
export function createAli(opts = {}) {
  TEMPLATE ??= buildTemplate();
  const inst = instantiate(TEMPLATE, 'Ali');
  const ch = new Character(inst, {
    name: 'Ali',
    height: 1.36,
    poses: ALI_POSES,
    expressions: ALI_EXPRESSIONS,
    clips: ALI_CLIPS,
    face: { defaults: FACE_DEFAULTS, apply: applyFace },
    init: (c) => buildFace(c, TEMPLATE),
  });
  ch.setAccessory('canta', opts.backpack ?? true);
  ch.setAccessory('saat', opts.watch ?? true);
  if (opts.pose) ch.setPose(opts.pose);
  if (opts.expression) ch.setExpression(opts.expression, 0);
  ch.update(0);
  return ch;
}
