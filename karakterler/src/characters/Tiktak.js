// ═══════════════════════════════════════════════════════════════════════════
//  TİKTAK — mekanik kuş (güvercin boyu, pirinç-bakır gövde)
//  Tek kaynak dosya: geometri, malzemeler, iskelet, yüz ifadeleri, pozlar, animasyonlar.
//  Kullanım:  import { createTiktak } from './characters/Tiktak.js';
//             const t = createTiktak();  scene.add(t.root);  t.update(dt);
//  Birimler metredir. Karakter +Z yönüne bakar, ayakları y=0'dadır.
// ═══════════════════════════════════════════════════════════════════════════
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RigBuilder, instantiate, attachToBone } from '../core/rig.js';
import { Character, sym, side, merge } from '../core/Character.js';
import * as G from '../core/geometry.js';
import * as TX from '../core/textures.js';

const { v3, lerp, smooth } = G;

export const TIKTAK_COLORS = {
  cream: '#f6efe2', blue: '#2c57cf', blueLight: '#5d8cf2', blueDark: '#1d3c99',
  orange: '#f3a43b', yellow: '#f8cd62',
  brass: '#d2a24c', copper: '#c0774a', beak: '#f5a623', beakTip: '#e98a1c',
  lid: '#efe5d3', claw: '#3a2a1c', clockHand: '#2b1d10',
};

// ── Ölçüler ───────────────────────────────────────────────────────────────
const BODY_C = v3(0, 0.15, 0), BODY = [0.086, 0.094, 0.082];
const HEAD_C = v3(0, 0.295, 0.012), HEAD_R = 0.082;
const LENS = { L: { R: 0.036, c: v3(0.037, 0.304, 0) }, R: { R: 0.027, c: v3(-0.036, 0.312, 0) } };
for (const k of ['L', 'R']) {
  const { c } = LENS[k];
  c.z = HEAD_C.z + Math.sqrt(HEAD_R ** 2 - c.x ** 2 - (c.y - HEAD_C.y) ** 2) + 0.004;
}
const bodyFrontZ = (y) => BODY_C.z + BODY[2] * Math.sqrt(Math.max(0, 1 - ((y - BODY_C.y) / BODY[1]) ** 2));

// ── Malzemeler ────────────────────────────────────────────────────────────
function makeMaterials() {
  const C = TIKTAK_COLORS;
  const phys = (name, o) => new THREE.MeshPhysicalMaterial({ name, ...o });
  const brushed = TX.brushedTexture();
  return {
    feather: phys('tuy', { vertexColors: true, map: TX.scallopTexture(), roughness: 0.75, sheen: 0.5, sheenColor: new THREE.Color('#ffffff'), sheenRoughness: 0.5 }),
    plume: phys('kanat_tuyu', { vertexColors: true, roughness: 0.6, sheen: 0.4, sheenColor: new THREE.Color('#cfe0ff'), sheenRoughness: 0.4 }),
    brass: phys('pirinc', { color: C.brass, metalness: 1, roughness: 0.32, roughnessMap: brushed, clearcoat: 0.3 }),
    copper: phys('bakir', { color: C.copper, metalness: 1, roughness: 0.36, roughnessMap: brushed }),
    tailMetal: phys('kuyruk_metali', { vertexColors: true, metalness: 0.85, roughness: 0.32, roughnessMap: brushed, clearcoat: 0.4 }),
    beak: phys('gaga', { color: C.beak, roughness: 0.45, clearcoat: 0.25, clearcoatRoughness: 0.35, envMapIntensity: 0.5 }),
    mouth: phys('agiz_ici', { color: '#5a1d1d', roughness: 0.6 }),
    tongue: phys('dil', { color: '#e0716d', roughness: 0.5 }),
    wood: phys('tahta_yama', { map: TX.woodTexture(), roughness: 0.8 }),
    claw: phys('pence', { color: C.claw, roughness: 0.5 }),
    sclera: phys('goz_aki', { color: '#fbf8f2', roughness: 0.25, clearcoat: 1 }),
    iris: phys('iris', { map: TX.irisTexture({ outer: '#140b05', mid: '#3a2414', inner: '#5c3b1e', pupil: 0.6, key: 'kus' }), roughness: 0.25, clearcoat: 1 }),
    lid: phys('goz_kapagi', { color: C.lid, roughness: 0.7, sheen: 0.4 }),
    glass: phys('cam', { color: '#ffffff', transparent: true, opacity: 0.14, roughness: 0.03, clearcoat: 1, clearcoatRoughness: 0, depthWrite: false, envMapIntensity: 1.5 }),
    clockFace: phys('kadran', { map: TX.clockFaceTexture(), roughness: 0.5 }),
    clockHand: phys('akrep_yelkovan', { color: C.clockHand, metalness: 0.4, roughness: 0.4 }),
    catch: new THREE.MeshBasicMaterial({ name: 'goz_isigi', color: '#ffffff', toneMapped: false }),
  };
}

let TEMPLATE = null;
const CLOCK_ROT = Math.PI / 2; // silindir kapağının UV'sini kadranın XII'si yukarıda olacak şekilde çevirir

function buildTemplate() {
  const M = makeMaterials();
  const C = TIKTAK_COLORS;
  const rb = new RigBuilder();
  const col = (h) => new THREE.Color(h);

  // ── İskelet ──
  rb.bone('root', null, [0, 0, 0]);
  rb.bone('body', 'root', [0, 0.1, 0]);
  rb.bone('chest', 'body', [0, 0.17, 0]);
  rb.bone('neck', 'chest', [0, 0.215, 0.002]);
  rb.bone('head', 'neck', [0, 0.245, 0.006]);
  rb.bone('beakLower', 'head', [0, 0.274, 0.072]);
  rb.bone('crest', 'head', [0, 0.37, -0.002]);
  rb.bone('windKey', 'chest', [0, 0.17, -0.078]);
  rb.bone('tail', 'body', [0, 0.088, -0.068]);
  for (let i = 0; i < 7; i++) rb.bone(`tailBlade_${i}`, 'tail', [0, 0.088, -0.068]);

  const WING = {};
  for (const s of [1, -1]) {
    const S = s > 0 ? 'L' : 'R';
    const W0 = v3(0.074 * s, 0.208, 0.002);
    const d = v3(0.22 * s, -1, -0.38).normalize();
    const n0 = v3(1 * s, 0.15, 0.25).normalize();
    const n = n0.clone().addScaledVector(d, -n0.dot(d)).normalize();
    let b = d.clone().cross(n).normalize();
    if (b.z > 0) b.negate();
    WING[S] = { W0, d, n, b };
    rb.bone(`wing_${S}`, 'chest', W0.toArray());
    const mid = W0.clone().addScaledVector(d, 0.04);
    rb.bone(`wingMid_${S}`, `wing_${S}`, mid.toArray());
    for (let i = 0; i < 5; i++) rb.bone(`feather_${S}_${i}`, `wingMid_${S}`, W0.clone().addScaledVector(d, 0.04 + i * 0.009).toArray());
    rb.bone(`leg_${S}`, 'body', [0.034 * s, 0.08, 0.005]);
    rb.bone(`shin_${S}`, `leg_${S}`, [0.037 * s, 0.048, 0.018]);
    rb.bone(`foot_${S}`, `shin_${S}`, [0.038 * s, 0.014, 0.008]);
  }

  // ── Gövde: krem göğüs, mavi sırt ──
  const blue = col(C.blue), cream = col(C.cream);
  const body = G.ellipsoid(...BODY, 40, 28).translate(BODY_C.x, BODY_C.y, BODY_C.z);
  G.paintFn(body, (x, y, z) => { const d = v3(x - BODY_C.x, y - BODY_C.y, z - BODY_C.z).normalize(); return cream.clone().lerp(blue, smooth(-0.3, 0.25, -d.z + 0.15 * d.y)); });
  rb.add(body, M.feather, (p) => { const t = smooth(0.12, 0.2, p.y); return [['body', 1 - t], ['chest', t]]; });
  // baş: krem yüz, mavi tepe
  const head = new THREE.SphereGeometry(HEAD_R, 40, 30).translate(HEAD_C.x, HEAD_C.y, HEAD_C.z);
  G.paintFn(head, (x, y, z) => { const d = v3(x - HEAD_C.x, y - HEAD_C.y, z - HEAD_C.z).normalize(); return cream.clone().lerp(blue, smooth(0.12, 0.4, d.y * 0.9 - d.z * 0.55 + 0.1)); });
  rb.add(head, M.feather, (p) => { const t = smooth(0.225, 0.25, p.y); return [['neck', 1 - t], ['head', t]]; });
  // boyun tasması ve perçinler
  rb.add(G.place(new THREE.TorusGeometry(0.06, 0.0085, 10, 40), { pos: [0, 0.222, 0.004], rot: [90 - 8, 0, 0] }), M.brass, 'neck');
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    rb.add(new THREE.SphereGeometry(0.0032, 8, 6).translate(Math.sin(a) * 0.0675, 0.222 + Math.cos(a) * 0.009 * 0.2, 0.004 + Math.cos(a) * 0.0675), M.copper, 'neck');
  }
  // şakaklarda dişliler (gözlük kayışı yerine)
  for (const s of [1, -1]) {
    const gg = G.gear({ teeth: 10, r: 0.016, toothH: 0.0045, thickness: 0.005, hole: 0.3, spokes: 4 });
    G.place(gg, { pos: [0.079 * s, 0.302, 0.016], rot: [0, 90 * s, 0] });
    rb.add(gg, M.brass, 'head');
    rb.add(new THREE.SphereGeometry(0.0045, 10, 8).translate(0.083 * s, 0.302, 0.016), M.copper, 'head');
  }
  // gözlük köprüsü
  rb.add(G.tube([v3(LENS.R.c.x + LENS.R.R + 0.002, 0.318, LENS.R.c.z), v3(0, 0.325, Math.max(LENS.L.c.z, LENS.R.c.z) + 0.006), v3(LENS.L.c.x - LENS.L.R - 0.002, 0.316, LENS.L.c.z)], { radius: 0.004, radial: 8, segments: 10 }), M.brass, 'head');

  // ── Gaga ──
  rb.add(G.tube([v3(0, 0.285, 0.068), v3(0, 0.282, 0.1), v3(0, 0.27, 0.126), v3(0, 0.253, 0.142)], { radius: (t) => lerp(0.026, 0.003, Math.pow(t, 0.8)), flat: [0.8, 1.2], up: v3(0, 1, 0), radial: 14, segments: 14 }), M.beak, 'head');
  rb.add(G.place(G.ellipsoid(0.016, 0.008, 0.014, 16, 10), { pos: [0, 0.272, 0.077] }), M.mouth, 'head');
  rb.add(G.tube([v3(0, 0.268, 0.066), v3(0, 0.263, 0.094), v3(0, 0.256, 0.118)], { radius: (t) => lerp(0.02, 0.003, t), flat: [0.6, 1.15], up: v3(0, 1, 0), radial: 12, segments: 10 }), M.beak, 'beakLower');
  rb.add(G.place(G.ellipsoid(0.009, 0.003, 0.013, 12, 8), { pos: [0, 0.2735, 0.085] }), M.tongue, 'beakLower');

  // ── Tepe tüyleri ──
  const crestCol = (t) => col(C.blueDark).lerp(col(C.blueLight), t);
  [[-0.016, 0.055, -10, 0.6], [-0.006, 0.07, -4, 0.45], [0.005, 0.075, 3, 0.35], [0.015, 0.062, 9, 0.5], [0.0, 0.05, 0, 0.9]].forEach(([x, len, yaw, back]) => {
    const base = v3(x, 0.365, 0.004 - back * 0.01);
    const dir = v3(Math.sin(THREE.MathUtils.degToRad(yaw)) * 0.4, 1, -back).normalize();
    const p1 = base.clone().addScaledVector(dir, len * 0.5);
    const p2 = base.clone().addScaledVector(dir, len).add(v3(0, -0.008, -0.018));
    rb.add(G.tube([base, p1, p2], { radius: (t) => lerp(0.011, 0.002, Math.pow(t, 1.2)), flat: [0.4, 1], up: v3(1, 0, 0), radial: 8, segments: 10, colorFn: crestCol }), M.plume, 'crest');
  });

  // ── Göğüs saati ──
  const cy = 0.145, cz = bodyFrontZ(cy);
  rb.add(new THREE.CylinderGeometry(0.031, 0.031, 0.006, 40).rotateX(Math.PI / 2).rotateZ(CLOCK_ROT).translate(0, cy, cz + 0.001), M.clockFace, 'chest');
  rb.add(new THREE.TorusGeometry(0.032, 0.0052, 10, 44).translate(0, cy, cz + 0.004), M.brass, 'chest');
  rb.add(new THREE.SphereGeometry(0.0055, 10, 8).translate(0, cy + 0.039, cz + 0.002), M.brass, 'chest');
  rb.add(new THREE.TorusGeometry(0.006, 0.0018, 6, 16).translate(0, cy + 0.046, cz + 0.002), M.brass, 'chest');

  // ── Sırt plakası ve kurma anahtarı ──
  rb.add(G.place(G.ellipsoid(0.036, 0.042, 0.01, 24, 14), { pos: [0, 0.165, -0.074], rot: [-10, 0, 0] }), M.brass, 'chest');
  for (const [x, y] of [[0.026, 0.19], [-0.026, 0.19], [0.026, 0.14], [-0.026, 0.14]]) rb.add(new THREE.SphereGeometry(0.003, 8, 6).translate(x, y, -0.079), M.copper, 'chest');
  rb.add(new THREE.CylinderGeometry(0.011, 0.011, 0.006, 20).rotateX(Math.PI / 2).translate(0, 0.17, -0.083), M.copper, 'windKey');
  rb.add(new THREE.CylinderGeometry(0.0055, 0.0055, 0.034, 12).rotateX(Math.PI / 2).translate(0, 0.17, -0.1), M.brass, 'windKey');
  for (const s of [1, -1]) rb.add(G.place(new THREE.TorusGeometry(0.016, 0.0052, 10, 28), { pos: [0.019 * s, 0.17, -0.12], rot: [0, 0, 0] }).scale(1, 0.75, 1), M.brass, 'windKey');

  // ── Kanatlar ──
  for (const s of [1, -1]) {
    const S = s > 0 ? 'L' : 'R';
    const { W0, d, n, b } = WING[S];
    const at = (u, v = 0, w = 0) => W0.clone().addScaledVector(d, u).addScaledVector(b, v).addScaledVector(n, w);
    // mekanik kanat kemiği + omuz dişlisi
    rb.add(G.tube([at(-0.006), at(0.04), at(0.08)], { radius: 0.0055, radial: 10, segments: 8 }), M.brass, (p) => { const t = smooth(0.03, 0.05, p.clone().sub(W0).dot(d)); return [[`wing_${S}`, 1 - t], [`wingMid_${S}`, t]]; });
    const gear = G.gear({ teeth: 12, r: 0.019, toothH: 0.0045, thickness: 0.005, hole: 0.28, spokes: 5 });
    gear.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v3(0, 0, 1), n));
    const gp = at(0.004, 0, 0.006); gear.translate(gp.x, gp.y, gp.z);
    rb.add(gear, M.brass, `wing_${S}`);
    rb.add(new THREE.SphereGeometry(0.0055, 10, 8).translate(...at(0.004, 0, 0.01).toArray()), M.copper, `wing_${S}`);
    const g2 = G.gear({ teeth: 8, r: 0.009, toothH: 0.003, thickness: 0.004, hole: 0.3 });
    g2.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v3(0, 0, 1), n));
    const g2p = at(0.042, 0, 0.006); g2.translate(g2p.x, g2p.y, g2p.z);
    rb.add(g2, M.copper, `wingMid_${S}`);
    // birincil uçuş tüyleri (her biri kendi kemiğinde → yelpaze açılır)
    const primCol = (t) => (t < 0.55 ? col(C.orange).lerp(col(C.yellow), t / 0.55) : col(C.yellow).lerp(col(C.blue), smooth(0.55, 0.85, t)));
    for (let i = 0; i < 5; i++) {
      const base = at(0.04 + i * 0.009, -0.004 * i, -0.002 + 0.0015 * i);
      const ang = THREE.MathUtils.degToRad(8 + i * 17);
      const dir = d.clone().multiplyScalar(Math.cos(ang)).addScaledVector(b, Math.sin(ang)).normalize();
      const len = 0.125 - i * 0.009;
      const pts = [base, base.clone().addScaledVector(dir, len * 0.5).addScaledVector(n, 0.004), base.clone().addScaledVector(dir, len).addScaledVector(n, 0.002)];
      rb.add(G.tube(pts, { radius: (t) => 0.0175 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.95)), 0.55), flat: [0.24, 1], up: n, radial: 10, segments: 12, colorFn: primCol }), M.plume, `feather_${S}_${i}`);
    }
    // örtü tüyleri (mavi)
    const covCol = (t) => col(C.blueDark).lerp(col(C.blue), t);
    for (let i = 0; i < 5; i++) {
      const base = at(0.004 + i * 0.013, 0.006, 0.006 + 0.0012 * i);
      const dir = d.clone().multiplyScalar(0.55).addScaledVector(b, 0.85).normalize();
      const len = 0.074 - i * 0.004;
      const pts = [base, base.clone().addScaledVector(dir, len * 0.55).addScaledVector(n, 0.004), base.clone().addScaledVector(dir, len)];
      rb.add(G.tube(pts, { radius: (t) => 0.0195 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.1 + t * 0.95)), 0.5), flat: [0.3, 1], up: n, radial: 10, segments: 10, colorFn: covCol }), M.plume, i < 3 ? `wing_${S}` : `wingMid_${S}`);
    }
    // Sol kanatta perçinli tahta yama
    if (S === 'L') {
      const patch = G.plate(G.roundedRectShape(0.032, 0.022, 0.003), 0.004, 0.001);
      const basis = new THREE.Matrix4().makeBasis(b, d.clone().negate(), n);
      // makeBasis sağ elli olmalı: b × (-d) yönü n ile aynı değilse z'yi çevir
      if (b.clone().cross(d.clone().negate()).dot(n) < 0) basis.makeBasis(b.clone().negate(), d.clone().negate(), n);
      patch.applyMatrix4(basis);
      const pc = at(0.03, 0.03, 0.016);
      patch.translate(pc.x, pc.y, pc.z);
      rb.add(patch, M.wood, `wing_${S}`);
      for (const [u, v] of [[0.021, 0.019], [0.021, 0.041], [0.039, 0.019], [0.039, 0.041]]) {
        rb.add(new THREE.SphereGeometry(0.0024, 8, 6).translate(...at(u, v, 0.0185).toArray()), M.brass, `wing_${S}`);
      }
    }
  }

  // ── Yelpaze kuyruk ──
  {
    const T0 = v3(0, 0.088, -0.068);
    const tdir = v3(0, 0.38, -1).normalize();
    const fanN = v3(1, 0, 0).cross(tdir).normalize();
    for (let i = 0; i < 7; i++) {
      const a = THREE.MathUtils.degToRad((i - 3) * 12);
      const dir = tdir.clone().applyAxisAngle(fanN, a);
      const len = 0.115 - Math.abs(i - 3) * 0.007;
      const metal = i % 2 ? col(C.copper) : col(C.brass);
      const tipCol = (t) => metal.clone().lerp(col(C.blue), smooth(0.72, 0.85, t));
      const base = T0.clone().addScaledVector(fanN, 0.001 * (i - 3));
      rb.add(G.tube([base, base.clone().addScaledVector(dir, len * 0.5), base.clone().addScaledVector(dir, len)], { radius: (t) => lerp(0.0065, 0.0145, Math.min(1, t * 1.3)) * Math.pow(Math.sin(Math.PI * Math.min(1, 0.1 + t * 0.9)), 0.3), flat: [0.22, 1], up: fanN, radial: 10, segments: 10, colorFn: tipCol }), M.tailMetal, `tailBlade_${i}`);
      rb.add(new THREE.SphereGeometry(0.0022, 8, 6).translate(...base.clone().addScaledVector(dir, len * 0.45).addScaledVector(fanN, 0.0028).toArray()), M.brass, `tailBlade_${i}`);
    }
    rb.add(G.alignY(new THREE.CylinderGeometry(0.014, 0.014, 0.012, 20), fanN, T0.clone()), M.brass, 'tail');
    rb.add(G.alignY(new THREE.CylinderGeometry(0.005, 0.005, 0.016, 12), fanN, T0.clone()), M.copper, 'tail');
  }

  // ── Bacaklar ──
  for (const s of [1, -1]) {
    const S = s > 0 ? 'L' : 'R';
    const hip = v3(0.034 * s, 0.08, 0.005), knee = v3(0.037 * s, 0.048, 0.018), ank = v3(0.038 * s, 0.014, 0.008);
    rb.add(G.capsuleBetween(hip, knee, 0.0058), M.brass, `leg_${S}`);
    rb.add(new THREE.SphereGeometry(0.0088, 14, 10).translate(knee.x, knee.y, knee.z), M.copper, `shin_${S}`);
    rb.add(G.capsuleBetween(knee, ank, 0.005), M.brass, `shin_${S}`);
    rb.add(G.place(new THREE.TorusGeometry(0.0065, 0.0022, 6, 16), { pos: [ank.x, ank.y + 0.008, ank.z], rot: [90, 0, 0] }), M.copper, `shin_${S}`);
    rb.add(new THREE.SphereGeometry(0.0065, 12, 8).translate(ank.x, ank.y, ank.z), M.copper, `foot_${S}`);
    for (const [yaw, len] of [[-28, 0.032], [0, 0.036], [28, 0.032], [180, 0.018]]) {
      const a = THREE.MathUtils.degToRad(yaw + 4 * s);
      const dir = v3(Math.sin(a), 0, Math.cos(a));
      const p0 = ank.clone(), p1 = v3(ank.x + dir.x * len * 0.45, 0.006, ank.z + dir.z * len * 0.45), p2 = v3(ank.x + dir.x * len, 0.0045, ank.z + dir.z * len);
      rb.add(G.tube([p0, p1, p2], { radius: 0.0042, radial: 8, segments: 8 }), M.brass, `foot_${S}`);
      rb.add(G.alignY(new THREE.ConeGeometry(0.0036, 0.009, 8), dir, p2.clone().addScaledVector(dir, 0.004)), M.claw, `foot_${S}`);
    }
  }

  const tpl = rb.compile();
  tpl.materials = M;
  return tpl;
}

// ── Gözler (büyüteç camları) ve saat ibreleri: örnek başına ───────────────
const GEO = {};
function lensGeos(R) {
  const key = R.toFixed(4);
  if (GEO[key]) return GEO[key];
  const ER = R * 0.92;
  const iris = new THREE.SphereGeometry(ER * 1.004, 32, 10, 0, Math.PI * 2, 0, 0.78).rotateX(Math.PI / 2);
  const p = iris.attributes.position, uv = iris.attributes.uv, k = 1 / (2 * ER * Math.sin(0.78));
  for (let i = 0; i < p.count; i++) uv.setXY(i, 0.5 + p.getX(i) * k, 0.5 + p.getY(i) * k);
  GEO[key] = {
    ER,
    barrel: new THREE.CylinderGeometry(R + 0.005, R + 0.0065, 1, 36, 1, true).rotateX(Math.PI / 2).translate(0, 0, -0.5),
    ring: new THREE.TorusGeometry(R + 0.003, 0.0058, 12, 44),
    glass: new THREE.CircleGeometry(R + 0.003, 40),
    sclera: new THREE.SphereGeometry(ER, 32, 20),
    iris,
    lidU: new THREE.SphereGeometry(ER * 1.07, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    lidL: new THREE.SphereGeometry(ER * 1.06, 32, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
    lidEdge: new THREE.TorusGeometry(ER * 1.07, 0.0022, 6, 32, Math.PI).rotateX(Math.PI / 2),
    rivets: mergeGeometries([0, 1, 2, 3, 4, 5].map((i) => { const a = (i / 6) * Math.PI * 2 + 0.3; return new THREE.SphereGeometry(0.0024, 8, 6).translate(Math.cos(a) * (R + 0.003), Math.sin(a) * (R + 0.003), 0.0075); })),
    catch: new THREE.CircleGeometry(ER * 0.2, 16),
    catch2: new THREE.CircleGeometry(ER * 0.09, 12),
  };
  return GEO[key];
}

function buildFace(ch, tpl) {
  const M = tpl.materials;
  ch.faceRig = { eyes: [] };
  for (const S of ['L', 'R']) {
    const { R, c } = LENS[S];
    const E = lensGeos(R);
    const holder = new THREE.Group(); holder.position.copy(c);
    holder.lookAt(c.clone().add(v3(S === 'L' ? 0.12 : -0.12, 0.05, 1))); // hafif dışa ve yukarı bakan camlar
    attachToBone(holder, ch.bones.head, tpl);
    const barrel = new THREE.Mesh(E.barrel, M.brass); barrel.scale.z = 0.02; holder.add(barrel);
    const front = new THREE.Group(); holder.add(front); // yakınlaştırmada öne çıkan kısım
    const ring = new THREE.Mesh(E.ring, M.brass); ring.position.z = 0.002; front.add(ring);
    front.add(new THREE.Mesh(E.rivets, M.copper)); // 6 perçin tek çizim çağrısında
    const glass = new THREE.Mesh(E.glass, M.glass); glass.position.z = 0.003; glass.castShadow = false; glass.renderOrder = 2; front.add(glass);
    const eye = new THREE.Group(); eye.position.z = -E.ER + 0.0005; holder.add(eye);
    const gaze = new THREE.Group(); eye.add(gaze);
    gaze.add(new THREE.Mesh(E.sclera, M.sclera), new THREE.Mesh(E.iris, M.iris));
    const lidU = new THREE.Group(), lidL = new THREE.Group();
    lidU.add(new THREE.Mesh(E.lidU, M.lid), new THREE.Mesh(E.lidEdge, M.brass)); lidL.add(new THREE.Mesh(E.lidL, M.lid));
    eye.add(lidU, lidL);
    const cl = new THREE.Mesh(E.catch, M.catch), cl2 = new THREE.Mesh(E.catch2, M.catch);
    const d1 = v3(0.38, 0.45, 0.81).normalize(), d2 = v3(-0.32, -0.3, 0.9).normalize();
    cl.position.copy(d1).multiplyScalar(E.ER * 1.03); cl.lookAt(d1.clone().multiplyScalar(2));
    cl2.position.copy(d2).multiplyScalar(E.ER * 1.03); cl2.lookAt(d2.clone().multiplyScalar(2));
    eye.add(cl, cl2);
    for (const m of [cl, cl2]) m.castShadow = false;
    ch.faceRig.eyes.push({ S, holder, barrel, front, gaze, lidU, lidL, catches: [cl, cl2] });
  }
  // göğüs saatinin ibreleri (gerçek saate göre döner)
  const cy = 0.145, cz = bodyFrontZ(cy) + 0.0055;
  const hands = new THREE.Group(); hands.position.set(0, cy, cz); attachToBone(hands, ch.bones.chest, tpl);
  const hourG = new RoundedBoxGeometry(0.0042, 0.017, 0.0012, 1, 0.0008).translate(0, 0.0068, 0);
  const minG = new RoundedBoxGeometry(0.0028, 0.025, 0.0012, 1, 0.0006).translate(0, 0.0105, 0.0012);
  const hour = new THREE.Mesh(hourG, M.clockHand), minute = new THREE.Mesh(minG, M.clockHand);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.0028, 10, 8), M.brass); cap.position.z = 0.0015;
  const glass = new THREE.Mesh(new THREE.CircleGeometry(0.031, 40), M.glass); glass.position.z = 0.0035; glass.castShadow = false;
  hands.add(hour, minute, cap, glass);
  ch.faceRig.clock = { hour, minute };
}

function applyFace(ch, P) {
  const close = Math.max(P.lidU, P.blink);
  for (const e of ch.faceRig.eyes) {
    e.gaze.rotation.set(-P.gazeY * 0.35, P.gazeX * 0.45, 0);
    e.lidU.rotation.x = lerp(-0.98 - P.wide * 0.3, P.lidLine, close);
    e.lidL.rotation.x = lerp(1.0, P.lidLine + 0.03, Math.max(P.lidL, close * 0.5));
    const z = e.S === 'L' ? P.zoom : P.zoom * 0.25;
    e.front.position.z = z * 0.022;
    e.barrel.scale.z = 0.02 + z * 0.022;
    for (const c of e.catches) c.visible = close < 0.92;
  }
  ch.bones.beakLower.rotateX(THREE.MathUtils.degToRad(Math.max(0, P.beak) * 30));
  ch.bones.crest.rotateX(P.crest * 0.35);
}

function onUpdate(ch, dt, t) {
  // kurma anahtarı sürekli döner; göğüs saati gerçek zamanı gösterir
  ch.bones.windKey.rotateZ(t * (ch.keySpeed ?? 2.2));
  const now = new Date(ch.clockTime ?? Date.now());
  const h = now.getHours() % 12 + now.getMinutes() / 60, m = now.getMinutes() + now.getSeconds() / 60;
  ch.faceRig.clock.hour.rotation.z = -(h / 12) * Math.PI * 2;
  ch.faceRig.clock.minute.rotation.z = -(m / 60) * Math.PI * 2;
}

// ── İfadeler ──
const FACE_DEFAULTS = { lidU: 0, lidL: 0, lidLine: 0.04, wide: 0, gazeX: 0, gazeY: 0, beak: 0, crest: 0, zoom: 0 };
export const TIKTAK_EXPRESSIONS = {
  notr: {},
  mutlu: { lidL: 0.4, beak: 0.45, crest: 0.5 },
  kahkaha: { lidU: 1, lidL: 1, lidLine: -0.32, beak: 1, crest: 0.9 },
  saskin: { wide: 1, zoom: 1, beak: 0.7, crest: 1 },
  merakli: { zoom: 0.6, gazeX: 0.35, gazeY: 0.1, crest: 0.4, lidU: 0.08 },
  utangac: { lidU: 0.42, gazeX: -0.55, gazeY: -0.5, crest: -0.9, lidL: 0.2 },
  uykulu: { lidU: 0.68, lidL: 0.1, crest: -0.6, beak: 0.05 },
};

// ── Pozlar ──
const fan = (S, k) => Object.fromEntries([0, 1, 2, 3, 4].map((i) => [`feather_${S}_${i}`, S === 'L' ? [-(i - 1) * k, 0, 0] : [-(i - 1) * k, 0, 0]]));
const tailFan = (k) => Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((i) => [`tailBlade_${i}`, [0, (i - 3) * k, 0]]));
export const TIKTAK_POSES = {
  bind: {},
  notr: merge(sym({ wing: [0, 0, 4], leg: [0, 0, 0] }), { head: [-4, 0, 0], tail: [-8, 0, 0] }),
  kanat_acik: merge(sym({ wing: [-10, -80, 108, 'XZY'], wingMid: [0, 0, 14] }), fan('L', 9), fan('R', 9), tailFan(6), { head: [-12, 0, 0], chest: [-6, 0, 0], tail: [-18, 0, 0] }),
  selam: merge(side('R', { wing: [0, 0, 4] }), side('L', { wing: [-15, -75, 138, 'XZY'], wingMid: [0, 0, 22] }), fan('L', 8), { head: [-6, 0, -10], chest: [0, 0, -4], tail: [-10, 0, 0] }),
  dusunceli: merge(sym({ wing: [0, 0, 4] }), side('R', { wing: [-95, 30, 25, 'XZY'], wingMid: [0, 0, 30] }), { head: [8, 18, 14], neck: [0, 8, 0], tail: [-4, 0, 0] }),
  utangac: merge(sym({ wing: [-20, 0, 10] }), { head: [16, -14, -10], chest: [8, -6, 0], body: [4, 0, 0], crest: [10, 0, 0], tail: [6, 0, 0] }),
};

const sin = Math.sin, TAU = Math.PI * 2;
export const TIKTAK_CLIPS = {
  nefes: { duration: 2.4, fn: (t) => { const a = sin((t / 2.4) * TAU); return { pose: { chest: [a * 2, 0, 0], head: [-a * 3, sin((t / 2.4) * TAU * 0.5) * 6, 0], tail: [a * 4, sin((t / 2.4) * TAU * 0.5) * 6, 0], $pos: { body: [0, a * 0.002, 0] } } }; } },
  kanat_cirp: {
    duration: 0.36,
    fn: (t) => {
      const a = sin((t / 0.36) * TAU);
      const pose = { ...sym({ wing: [-10, -65, 70 + a * 55, 'XZY'], wingMid: [0, 0, 10 + a * 12] }), ...fan('L', 7 + a * 3), ...fan('R', 7 + a * 3), ...tailFan(4), $pos: { body: [0, 0.012 + a * 0.006, 0] } };
      return { pose };
    },
    additive: false,
  },
  konus: { duration: 0.9, fn: (t) => { const k = t / 0.9; const b = Math.abs(sin(k * Math.PI * 3)) * 0.7 * (k < 0.85 ? 1 : 0); return { pose: { head: [0, sin(k * TAU) * 4, sin(k * TAU * 0.5) * 3] }, face: { beak: b } }; } },
  zipla: {
    duration: 0.7,
    fn: (t) => {
      const k = t / 0.7, up = Math.max(0, sin(k * Math.PI)) * 0.05;
      return { pose: { ...sym({ leg: [-up * 300, 0, 0], shin: [up * 500, 0, 0], foot: [-up * 300, 0, 0], wing: [0, 0, up * 600] }), tail: [-up * 300, 0, 0], $pos: { body: [0, up, 0] } } };
    },
  },
};

/**
 * Yeni bir Tiktak örneği oluşturur. Geometri ve malzemeler bütün örneklerde paylaşılır.
 * @param {{ pose?: string, expression?: string, clockTime?: number }} opts  clockTime: göğüs saatini sabitlemek için (ms)
 */
export function createTiktak(opts = {}) {
  TEMPLATE ??= buildTemplate();
  const inst = instantiate(TEMPLATE, 'Tiktak');
  const ch = new Character(inst, {
    name: 'Tiktak',
    height: 0.42,
    poses: TIKTAK_POSES,
    expressions: TIKTAK_EXPRESSIONS,
    clips: TIKTAK_CLIPS,
    face: { defaults: FACE_DEFAULTS, apply: applyFace },
    onUpdate,
    init: (c) => { c.clockTime = opts.clockTime; buildFace(c, TEMPLATE); },
  });
  if (opts.pose) ch.setPose(opts.pose);
  if (opts.expression) ch.setExpression(opts.expression, 0);
  ch.update(0);
  return ch;
}
