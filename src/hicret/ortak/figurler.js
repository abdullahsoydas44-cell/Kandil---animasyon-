// Low-poly figürler: yüzsüz insan (ayakta / oturan / atlı), deve (binicisiz), at, ip, meşale.
// KURAL: Bu figürler yalnızca sıradan insanlar (müşrikler) içindir; kutsal şahıslar asla figürle gösterilmez.
import * as THREE from 'three';
import { mat, shadowAll, clamp, ease } from './yardimci.js';

export const UP = new THREE.Vector3(0, 1, 0);
export function placeSeg(m, a, b) {
  const d = new THREE.Vector3().subVectors(b, a); const L = d.length();
  m.position.copy(a).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(UP, d.divideScalar(L || 1));
  m.scale.set(1, L || 0.001, 1);
}
export const seg = (rTop, rBot, m, sides = 6) => new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, 1, sides, 1), m);
export const blob = (sx, sy, sz, m, detail = 1) => { const o = new THREE.Mesh(new THREE.IcosahedronGeometry(1, detail), m); o.scale.set(sx, sy, sz); return o; };

// Yürüyüş ayak yolu: duruşta ayak yere sabit, salınımda kalkar
export const DUTY = 0.62;
export function footPath(p, S, lift) {
  p = ((p % 1) + 1) % 1;
  if (p < DUTY) return { z: S / 2 - S * (p / DUTY), y: 0 };
  const q = (p - DUTY) / (1 - DUTY);
  return { z: -S / 2 + S * ease(q), y: lift * Math.sin(Math.PI * q) };
}

// Baş ve başlık (sarık ya da örtü). Yüz YOK.
function addHead(parent, o, y) {
  const skin = mat(o.skin || '#9a6a4c');
  const headG = new THREE.Group(); headG.position.y = y; parent.add(headG);
  headG.add(blob(0.093, 0.112, 0.102, skin));
  if (o.wear === 'sarik') {
    const t = new THREE.Mesh(new THREE.TorusGeometry(0.093, 0.048, 6, 12), mat(o.cloth));
    t.rotation.x = Math.PI / 2; t.position.y = 0.065; headG.add(t);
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
  return headG;
}
function addArm(parent, s, o, y, len = 0.56) {
  const pivot = new THREE.Group(); pivot.position.set(s * 0.215, y, 0);
  const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.088, len, 8, 1), mat(o.robe, { side: THREE.DoubleSide }));
  sleeve.position.y = -len / 2; pivot.add(sleeve);
  const hand = blob(0.042, 0.05, 0.042, mat(o.skin || '#9a6a4c'), 0); hand.position.y = -len - 0.04; pivot.add(hand);
  pivot.rotation.z = s * 0.07;
  pivot.userData.hand = hand;
  parent.add(pivot);
  return pivot;
}

// Ayakta yüzsüz insan (yerel +z ileri)
export function makeHuman(o) {
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const robe = mat(o.robe, { side: THREE.DoubleSide });
  const skirtGeo = new THREE.CylinderGeometry(0.17, 0.29, 0.95, 12, 6, true);
  skirtGeo.translate(0, 0.545, 0);
  const skirtBase = skirtGeo.attributes.position.array.slice();
  const skirt = new THREE.Mesh(skirtGeo, robe); body.add(skirt);
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.172, 0.47, 12, 1), robe); torso.position.y = 1.245; body.add(torso);
  const sh = blob(0.215, 0.075, 0.15, robe); sh.position.y = 1.46; body.add(sh);
  const sash = new THREE.Mesh(new THREE.CylinderGeometry(0.182, 0.182, 0.075, 12, 1), mat(o.sash || '#6a3a2a')); sash.position.y = 1.02; body.add(sash);
  if (o.vest) {
    const v = new THREE.Mesh(new THREE.CylinderGeometry(0.212, 0.19, 0.44, 12, 1, true, Math.PI * 0.62, Math.PI * 1.76), mat(o.vest, { side: THREE.DoubleSide }));
    v.position.y = 1.25; body.add(v);
  }
  const headG = addHead(body, o, 1.6);
  const arms = [addArm(body, 1, o, 1.43), addArm(body, -1, o, 1.43)];
  const feet = [];
  for (const s of [1, -1]) {
    const f = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.055, 0.22), mat('#4a3324'));
    f.position.set(s * 0.09, 0.03, 0); root.add(f); feet.push(f);
  }
  shadowAll(root);
  return { root, body, skirt, skirtBase, arms, feet, headG, S: o.stride || 0.6, lift: 0.07 };
}
export function poseHuman(h, { zL = 0, yL = 0, zR = 0, yR = 0, bob = 0, armL = 0, armR = 0, sway = 0, twist = 0, lean = 0 }) {
  h.feet[0].position.set(0.09, 0.03 + yL, zL); h.feet[1].position.set(-0.09, 0.03 + yR, zR);
  h.body.position.y = bob;
  h.body.rotation.set(lean, twist, sway);
  h.arms[0].rotation.x = armL; h.arms[1].rotation.x = armR;
  const p = h.skirt.geometry.attributes.position, b = h.skirtBase;
  for (let i = 0; i < p.count; i++) {
    const x = b[i * 3], y = b[i * 3 + 1], z = b[i * 3 + 2];
    const hh = clamp((1.02 - y) / 0.95, 0, 1);
    const w = clamp(0.5 + x / 0.36, 0, 1);
    const k = Math.pow(hh, 1.5) * 0.8;
    const fz = w * zL + (1 - w) * zR, fy = w * Math.min(yL, 0.4) + (1 - w) * Math.min(yR, 0.4);
    p.setXYZ(i, x, y + Math.pow(hh, 3) * fy * 0.6 - bob * hh, z + k * fz * (z > 0 ? 1 : 0.6));
  }
  p.needsUpdate = true;
}
export function walkHuman(h, phase) {
  const L = footPath(phase, h.S, h.lift), R = footPath(phase + 0.5, h.S, h.lift);
  poseHuman(h, {
    zL: L.z, yL: L.y, zR: R.z, yR: R.y,
    bob: 0.022 * Math.cos(4 * Math.PI * phase) - 0.01,
    armL: -0.32 * R.z / (h.S / 2), armR: -0.32 * L.z / (h.S / 2),
    sway: 0.025 * Math.sin(2 * Math.PI * phase), twist: 0.06 * Math.sin(2 * Math.PI * phase), lean: 0.05,
  });
}

// Bağdaş kurup oturan yüzsüz insan (meclis sahnesi)
export function makeSeated(o) {
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const robe = mat(o.robe, { side: THREE.DoubleSide });
  const lap = blob(0.4, 0.15, 0.34, robe); lap.position.set(0, 0.13, 0.08); body.add(lap);
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.25, 0.56, 12, 1), robe); torso.position.y = 0.5; body.add(torso);
  const sh = blob(0.215, 0.075, 0.15, robe); sh.position.y = 0.77; body.add(sh);
  const sash = new THREE.Mesh(new THREE.CylinderGeometry(0.235, 0.24, 0.07, 12, 1), mat(o.sash || '#5a2a22')); sash.position.y = 0.3; body.add(sash);
  if (o.cloak) { // omuzdan düşen aba
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.42, 0.72, 12, 1, true, Math.PI * 0.7, Math.PI * 1.6), mat(o.cloak, { side: THREE.DoubleSide }));
    c.position.y = 0.42; body.add(c);
  }
  const headG = addHead(body, o, 0.92);
  const arms = [addArm(body, 1, o, 0.74, 0.48), addArm(body, -1, o, 0.74, 0.48)];
  for (const a of arms) { a.rotation.x = -0.75; }
  shadowAll(root);
  return { root, body, headG, arms };
}

// Deve (binicisiz, yüklü). Yerel +z ileri. Rahvan yürüyüş.
export function makeCamel(o) {
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const fur = mat(o.fur), furD = mat(o.furDark);
  const torso = blob(0.5, 0.52, 1.0, fur); torso.position.set(0, 1.74, 0); body.add(torso);
  const chest = blob(0.42, 0.48, 0.46, fur); chest.position.set(0, 1.66, 0.66); body.add(chest);
  const rump = blob(0.43, 0.46, 0.46, fur); rump.position.set(0, 1.7, -0.7); body.add(rump);
  const hump = blob(0.38, 0.44, 0.5, fur); hump.position.set(0, 2.15, -0.05); body.add(hump);
  if (o.rug) {
    const rug = mat(o.rug, { side: THREE.DoubleSide });
    const blanket = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.56, 0.8, 10, 1, true, -Math.PI * 0.62, Math.PI * 1.24), rug);
    blanket.rotation.x = Math.PI / 2; blanket.position.set(0, 1.86, -0.05); body.add(blanket);
    const trim = new THREE.Mesh(new THREE.CylinderGeometry(0.565, 0.565, 0.06, 10, 1, true, -Math.PI * 0.62, Math.PI * 1.24), mat(o.trim, { side: THREE.DoubleSide }));
    trim.rotation.x = Math.PI / 2; trim.position.set(0, 1.86, 0.34); body.add(trim);
  }
  if (o.bag1) for (const s of [1, -1]) {
    const bag = blob(0.17, 0.27, 0.3, mat(s > 0 ? o.bag1 : o.bag2)); bag.position.set(s * 0.66, 1.6, -0.12); body.add(bag);
  }
  const neckG = new THREE.Group(); neckG.position.set(0, 1.84, 0.9); body.add(neckG);
  const n1 = seg(0.14, 0.22, fur, 7), n2 = seg(0.11, 0.15, fur, 7);
  const j1 = blob(0.13, 0.13, 0.13, fur);
  const head = new THREE.Group();
  const skull = blob(0.12, 0.13, 0.24, fur); skull.position.set(0, 0, 0.06); head.add(skull);
  const muzzle = blob(0.095, 0.1, 0.17, furD); muzzle.position.set(0, -0.04, 0.27); head.add(muzzle);
  for (const s of [1, -1]) { const ear = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.08, 4), fur); ear.position.set(s * 0.08, 0.11, -0.08); ear.rotation.z = -s * 0.5; head.add(ear); }
  if (o.trim) { const halter = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.012, 4, 10), mat(o.trim)); halter.position.set(0, -0.03, 0.22); head.add(halter); }
  neckG.add(n1, n2, j1, head);
  const tail = seg(0.02, 0.035, furD); placeSeg(tail, new THREE.Vector3(0, 1.88, -1.05), new THREE.Vector3(0, 1.3, -1.16)); body.add(tail);
  const legs = [];
  for (const [x, z, front] of [[0.24, 0.66, true], [-0.24, 0.66, true], [0.24, -0.72, false], [-0.24, -0.72, false]]) {
    const thigh = seg(0.085, front ? 0.15 : 0.18, fur, 6), shin = seg(0.058, 0.08, fur, 6);
    const knee = blob(0.085, 0.085, 0.085, furD, 0), pad = blob(0.12, 0.05, 0.14, furD, 0);
    root.add(thigh, shin, knee, pad);
    legs.push({ x, z, front, thigh, shin, knee, pad, phase: x > 0 ? 0 : 0.5 });
  }
  shadowAll(root);
  return { root, body, n1, n2, j1, head, legs, S: o.stride || 0.85, L1: 0.7, L2: 0.72, hipY: 1.42, kind: 'camel' };
}

// At (yerel +z ileri). 4 vuruşlu yürüyüş.
export function makeHorse(o) {
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const coat = mat(o.coat), dark = mat(o.dark || '#2a1c16');
  const torso = blob(0.33, 0.36, 0.78, coat); torso.position.set(0, 1.38, 0); body.add(torso);
  const chest = blob(0.3, 0.36, 0.3, coat); chest.position.set(0, 1.4, 0.55); body.add(chest);
  const rump = blob(0.32, 0.35, 0.32, coat); rump.position.set(0, 1.42, -0.55); body.add(rump);
  if (o.saddle) { const s = blob(0.36, 0.08, 0.3, mat(o.saddle)); s.position.set(0, 1.72, 0.02); body.add(s); }
  const neckG = new THREE.Group(); neckG.position.set(0, 1.55, 0.7); body.add(neckG);
  const n1 = seg(0.12, 0.2, coat, 7); placeSeg(n1, new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0.5, 0.35)); neckG.add(n1);
  const mane = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.12, 0.62), dark); mane.position.set(0, 0.32, 0.12); mane.rotation.x = -0.95; neckG.add(mane);
  const head = new THREE.Group(); head.position.set(0, 0.55, 0.42); neckG.add(head);
  const skull = blob(0.1, 0.12, 0.2, coat); skull.position.set(0, 0, 0); head.add(skull);
  const muzzle = blob(0.08, 0.09, 0.18, coat); muzzle.position.set(0, -0.12, 0.2); head.add(muzzle);
  head.rotation.x = 0.9;
  for (const s of [1, -1]) { const ear = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.1, 4), coat); ear.position.set(s * 0.06, 0.12, -0.08); head.add(ear); }
  const tail = seg(0.03, 0.07, dark); placeSeg(tail, new THREE.Vector3(0, 1.55, -0.85), new THREE.Vector3(0, 0.95, -1.0)); body.add(tail);
  const legs = [];
  // 4 vuruşlu yürüyüş: sol arka 0, sol ön 0.25, sağ arka 0.5, sağ ön 0.75
  for (const [x, z, front, ph] of [[0.17, 0.55, true, 0.25], [-0.17, 0.55, true, 0.75], [0.17, -0.58, false, 0], [-0.17, -0.58, false, 0.5]]) {
    const thigh = seg(0.06, front ? 0.11 : 0.14, coat, 6), shin = seg(0.035, 0.05, coat, 6);
    const knee = blob(0.055, 0.06, 0.055, coat, 0), pad = blob(0.06, 0.04, 0.075, dark, 0);
    root.add(thigh, shin, knee, pad);
    legs.push({ x, z, front, thigh, shin, knee, pad, phase: ph });
  }
  shadowAll(root);
  return { root, body, neckG, head, legs, S: o.stride || 0.95, L1: 0.55, L2: 0.6, hipY: 1.18, kind: 'horse' };
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
// Dört ayaklı yürüyüş (IK). groundLocal(lx, lz) -> yerel zemin yüksekliği
export function walkQuad(c, phase, groundLocal, moving = 1) {
  const bob = 0.03 * Math.cos(4 * Math.PI * phase) * moving;
  const roll = (c.kind === 'camel' ? 0.035 : 0.015) * Math.sin(2 * Math.PI * phase) * moving;
  c.body.position.y = bob; c.body.rotation.z = roll;
  for (const l of c.legs) {
    const ph = phase + l.phase + (c.kind === 'camel' && l.front ? 0.06 : 0);
    const f = moving > 0 ? footPath(ph, c.S, c.kind === 'camel' ? 0.16 : 0.12) : { z: 0, y: 0 };
    const hip = _a.set(l.x, c.hipY + bob + (l.front ? 0 : 0.03), l.z);
    const gy = groundLocal(l.x, l.z + f.z);
    const foot = _b.set(l.x, gy + 0.05 + f.y, l.z + f.z);
    const dy = foot.y - hip.y, dz = foot.z - hip.z;
    let d = Math.hypot(dy, dz); d = Math.min(d, c.L1 + c.L2 - 0.002);
    const base = Math.atan2(dz, -dy);
    const alpha = Math.acos(clamp((c.L1 * c.L1 + d * d - c.L2 * c.L2) / (2 * c.L1 * d), -1, 1));
    const th = base + (l.front ? -1 : 1) * alpha;
    const knee = _c.set(l.x, hip.y - Math.cos(th) * c.L1, hip.z + Math.sin(th) * c.L1);
    placeSeg(l.thigh, hip, knee); placeSeg(l.shin, knee, foot);
    l.knee.position.copy(knee); l.pad.position.set(l.x, foot.y - 0.02, foot.z + 0.03);
  }
  if (c.kind === 'camel') {
    const nod = 0.05 * Math.sin(4 * Math.PI * phase + 0.6) * moving;
    const p0 = new THREE.Vector3(0, 0, 0), p1 = new THREE.Vector3(0, -0.32 + nod * 0.5, 0.52), p2 = new THREE.Vector3(0, 0.22 + nod, 0.82);
    placeSeg(c.n1, p0, p1); placeSeg(c.n2, p1, p2);
    c.j1.position.copy(p1);
    c.head.position.copy(p2).add(new THREE.Vector3(0, 0.04, 0.05));
    c.head.rotation.x = 0.35 - nod * 1.5;
  } else {
    c.neckG.rotation.x = 0.06 * Math.sin(4 * Math.PI * phase) * moving;
  }
}

// Ata binmiş yüzsüz binici (müşrik takipçi), elinde meşale
export function makeRider(o) {
  const g = new THREE.Group();
  const robe = mat(o.robe, { side: THREE.DoubleSide });
  const drapeL = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.42, 0.62, 12, 1, true), robe);
  drapeL.position.y = 0.0; g.add(drapeL);
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.19, 0.5, 12, 1), robe); torso.position.y = 0.52; g.add(torso);
  const sh = blob(0.215, 0.075, 0.15, robe); sh.position.y = 0.75; g.add(sh);
  addHead(g, o, 0.9);
  const armL = addArm(g, 1, o, 0.72, 0.5); armL.rotation.x = -0.5;
  const armR = addArm(g, -1, o, 0.72, 0.5); armR.rotation.x = -1.9; armR.rotation.z = -0.3;
  shadowAll(g);
  return { group: g, torchArm: armR };
}

// Meşale: sap + titreşen alev (bloom için parlak) ve isteğe bağlı nokta ışık
export function makeTorch({ light = true, intensity = 6, distance = 14, scale = 1 } = {}) {
  const g = new THREE.Group();
  const stick = seg(0.022, 0.03, mat('#3a2414'), 5); stick.scale.y = 0.6; stick.position.y = 0.3; g.add(stick);
  const wrap = blob(0.05, 0.07, 0.05, mat('#2a1a10'), 0); wrap.position.y = 0.6; g.add(wrap);
  const flameMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(5.0, 1.9, 0.45), transparent: true, opacity: 0.95, depthWrite: false });
  const coreMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(7.0, 4.5, 1.6) });
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.26, 6, 1), flameMat); flame.position.y = 0.76; g.add(flame);
  const core = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.13, 5, 1), coreMat); core.position.y = 0.7; g.add(core);
  let pl = null;
  if (light) { pl = new THREE.PointLight(0xff8a3a, intensity, distance, 1.6); pl.position.y = 0.85; g.add(pl); }
  g.scale.setScalar(scale);
  const seed = Math.random() * 0 + (g.id % 17) * 1.37;
  return {
    group: g, light: pl,
    update(t) {
      const f = 0.85 + 0.15 * Math.sin(t * 17 + seed) * Math.sin(t * 7.3 + seed * 2) + 0.06 * Math.sin(t * 31 + seed * 3);
      flame.scale.set(1 + 0.12 * Math.sin(t * 13 + seed), f * (1 + 0.2 * Math.sin(t * 9 + seed)), 1);
      flame.rotation.z = 0.12 * Math.sin(t * 5 + seed);
      if (pl) pl.intensity = intensity * f;
    },
  };
}

// Sarkık ip
export function makeRope(scene, n = 6, color = '#3b2a1c') {
  const parts = [];
  for (let i = 0; i < n; i++) { const m = seg(0.011, 0.011, mat(color), 4); m.castShadow = true; scene.add(m); parts.push(m); }
  return {
    update(a, b, sag) {
      for (let i = 0; i < n; i++) {
        const t0 = i / n, t1 = (i + 1) / n;
        const p0 = new THREE.Vector3().lerpVectors(a, b, t0); p0.y -= sag * 4 * t0 * (1 - t0);
        const p1 = new THREE.Vector3().lerpVectors(a, b, t1); p1.y -= sag * 4 * t1 * (1 - t1);
        placeSeg(parts[i], p0, p1);
      }
    },
  };
}

// Kök nesnenin yerel (x, z) noktasındaki zemin yüksekliği (kök yüksekliğine göre, yerel ölçekte)
const _g = new THREE.Vector3();
export function groundFor(root, height) {
  return (lx, lz) => {
    _g.set(lx, 0, lz).multiply(root.scale).applyQuaternion(root.quaternion).add(root.position);
    return (height(_g.x, _g.z) - root.position.y) / root.scale.y;
  };
}
// Bir dörtayaklıyı yol üzerinde yürüt: pos (x,z), yön açısı (rad), kat edilen mesafe
export function driveQuad(q, height, x, z, heading, dist, moving = 1) {
  q.root.position.set(x, height(x, z), z);
  q.root.rotation.y = heading;
  walkQuad(q, dist / (q.S / DUTY), groundFor(q.root, height), moving);
}
