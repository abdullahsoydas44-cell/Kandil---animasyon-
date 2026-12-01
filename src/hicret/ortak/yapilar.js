// Low-poly yapılar ve semboller: kerpiç ev, Kâbe (sade siyah küp), hurma ağacı, kandil, kumaş, güvercin sürüsü.
// Hiçbir yapıda yazı (Arapça ya da başka) yoktur.
import * as THREE from 'three';
import { mat, shadowAll, makeRand, faceColors } from './yardimci.js';
import { blob, seg } from './figurler.js';

const _c = new THREE.Color();
function jitterBox(w, h, d, base, rand, amt = 0.08) {
  const col = new THREE.Color(base);
  return faceColors(new THREE.BoxGeometry(w, h, d, Math.max(1, Math.round(w / 1.2)), Math.max(1, Math.round(h / 1.2)), Math.max(1, Math.round(d / 1.2))),
    (c) => { c.copy(col).multiplyScalar(1 - amt + 2 * amt * rand()); });
}
const VC = () => new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 });
let vcMat = null;

// Kerpiç ev: düz dam, korkuluk, çıkıntı yapan kirişler, koyu kapı, pencereler (isteğe bağlı yanan kandil ışığı)
export function makeHouse({ w = 5, d = 4, h = 3, color = '#c49a6c', seed = 1, door = true, windows = 2, lit = 0 } = {}) {
  vcMat = vcMat || VC();
  const rand = makeRand(seed);
  const g = new THREE.Group();
  const body = new THREE.Mesh(jitterBox(w, h, d, color, rand), vcMat); body.position.y = h / 2; g.add(body);
  const pc = new THREE.Color(color).multiplyScalar(0.92).getHexString();
  const parH = 0.35, t = 0.18;
  for (const [px, pz, pw, pd] of [[0, d / 2 - t / 2, w, t], [0, -d / 2 + t / 2, w, t], [w / 2 - t / 2, 0, t, d], [-w / 2 + t / 2, 0, t, d]]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(pw, parH, pd), mat('#' + pc)); p.position.set(px, h + parH / 2, pz); g.add(p);
  }
  const beamM = mat('#5a3e28');
  const nb = Math.max(2, Math.round(w / 1.1));
  for (let i = 0; i < nb; i++) {
    const b = seg(0.07, 0.07, beamM, 5); b.rotation.x = Math.PI / 2; b.scale.y = 0.5;
    b.position.set(-w / 2 + (i + 0.5) * w / nb, h - 0.25, d / 2 + 0.2); g.add(b);
  }
  const wins = [];
  if (door) {
    const dr = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.8, 0.08), mat('#4a3020')); dr.position.set(rand.range(-w / 4, w / 4), 0.9, d / 2 + 0.03); g.add(dr);
  }
  for (let i = 0; i < windows; i++) {
    const isLit = rand() < lit;
    const m = isLit ? new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.7, 0.6) }) : mat('#2a1e18');
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.55, 0.06), m);
    win.position.set(-w / 2 + (i + 0.5) * w / windows + rand.range(-0.3, 0.3), h * 0.62, d / 2 + 0.03);
    g.add(win); if (isLit) wins.push(win);
  }
  shadowAll(g);
  for (const wn of wins) { wn.castShadow = false; }
  return { group: g, litWindows: wins };
}

// Kâbe: sade siyah örtülü küp (yazısız, desensiz)
export function makeKaaba() {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(13.6, 0.5, 11.8), mat('#9a8a78')); base.position.y = 0.25; g.add(base);
  const cube = new THREE.Mesh(new THREE.BoxGeometry(12.8, 13.5, 11, 2, 2, 2), mat('#121012', { roughness: 0.7 })); cube.position.y = 0.5 + 13.5 / 2; g.add(cube);
  shadowAll(g);
  return g;
}

// Hurma ağacı: hafif eğik, boğumlu gövde + sarkık yapraklar
export function makePalm({ h = 8, seed = 1, lean = 0.12 } = {}) {
  const rand = makeRand(seed);
  const g = new THREE.Group();
  const trunkM = mat('#7a5a3a'), trunkD = mat('#5e4430');
  const n = Math.round(h / 0.6);
  const dir = new THREE.Vector3(rand.range(-1, 1), 0, rand.range(-1, 1)).normalize();
  let p = new THREE.Vector3(0, 0, 0);
  for (let i = 0; i < n; i++) {
    const t = i / n;
    const q = new THREE.Vector3(dir.x * lean * h * t * t, h * (i + 1) / n, dir.z * lean * h * t * t);
    const r = 0.26 - 0.08 * t;
    const s = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.92, r, 1, 7, 1), i % 2 ? trunkM : trunkD);
    s.position.copy(p).add(q).multiplyScalar(0.5);
    s.scale.y = p.distanceTo(q) * 1.04;
    s.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), q.clone().sub(p).normalize());
    g.add(s); p = q;
  }
  const top = p.clone();
  const crown = new THREE.Group(); crown.position.copy(top); g.add(crown);
  const leafM = [mat('#4f7a34', { side: THREE.DoubleSide }), mat('#3f6a2c', { side: THREE.DoubleSide }), mat('#5e8a3c', { side: THREE.DoubleSide })];
  const fronds = [];
  const nf = 11;
  for (let i = 0; i < nf; i++) {
    const L = rand.range(2.6, 3.6);
    const geo = new THREE.PlaneGeometry(0.9, L, 2, 8);
    const pa = geo.attributes.position;
    for (let k = 0; k < pa.count; k++) {
      let x = pa.getX(k), y = pa.getY(k) + L / 2; // 0..L
      const u = y / L;
      x *= (1 - u * 0.75) * (0.4 + 0.6 * Math.sin(Math.min(1, u * 3) * Math.PI / 2));
      const droop = -Math.pow(u, 2) * L * 0.55;
      pa.setXYZ(k, x, droop + Math.abs(x) * 0.25, y);
    }
    geo.computeVertexNormals();
    const f = new THREE.Mesh(geo, leafM[i % 3]);
    const piv = new THREE.Group();
    piv.rotation.y = (i / nf) * Math.PI * 2 + rand.range(-0.2, 0.2);
    piv.rotation.x = rand.range(-0.5, 0.1);
    piv.add(f); crown.add(piv); fronds.push(piv);
  }
  const dates = blob(0.25, 0.3, 0.25, mat('#8a4a20'), 0); dates.position.set(0.2, -0.35, 0.1); crown.add(dates);
  shadowAll(g);
  const ph = rand() * 10;
  return {
    group: g,
    update(t, wind = 1) {
      for (let i = 0; i < fronds.length; i++) fronds[i].rotation.z = 0.06 * wind * Math.sin(t * 1.3 + ph + i);
      crown.rotation.y = 0.03 * wind * Math.sin(t * 0.7 + ph);
    },
  };
}

// Kandil (toprak kandil + titreşen alev + ışık)
export function makeKandil({ light = true, intensity = 2.5, distance = 6, scale = 1 } = {}) {
  const g = new THREE.Group();
  const clay = mat('#9a5a34');
  const bowl = blob(0.11, 0.05, 0.08, clay, 1); bowl.position.y = 0.05; g.add(bowl);
  const spout = blob(0.05, 0.025, 0.035, clay, 0); spout.position.set(0.11, 0.07, 0); g.add(spout);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.008, 4, 8), clay); handle.position.set(-0.11, 0.08, 0); handle.rotation.y = Math.PI / 2; g.add(handle);
  const hole = blob(0.035, 0.008, 0.035, mat('#2a1a10'), 0); hole.position.set(0, 0.098, 0); g.add(hole);
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.09, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 2.6, 0.7), transparent: true, opacity: 0.95, depthWrite: false }));
  flame.position.set(0.13, 0.12, 0); g.add(flame);
  const core = new THREE.Mesh(new THREE.ConeGeometry(0.01, 0.04, 5), new THREE.MeshBasicMaterial({ color: new THREE.Color(8, 6, 2.5) }));
  core.position.set(0.13, 0.1, 0); g.add(core);
  let pl = null;
  if (light) { pl = new THREE.PointLight(0xffa050, intensity, distance, 1.7); pl.position.set(0.13, 0.2, 0); g.add(pl); }
  bowl.castShadow = true; spout.castShadow = true;
  g.scale.setScalar(scale);
  const seed = (g.id % 13) * 0.77;
  return {
    group: g, light: pl, flame,
    update(t) {
      const f = 0.88 + 0.12 * Math.sin(t * 11 + seed) * Math.sin(t * 4.3 + seed) + 0.05 * Math.sin(t * 23 + seed);
      flame.scale.set(1, f * 1.1, 1); flame.rotation.z = 0.15 * Math.sin(t * 3.1 + seed);
      if (pl) pl.intensity = intensity * f;
    },
  };
}

// Rüzgârda dalgalanan kumaş şerit (iki nokta arasında asılı ya da bayrak gibi)
export function makeCloth({ w = 1.2, h = 0.6, color = '#c0392b', seed = 1 } = {}) {
  const geo = new THREE.PlaneGeometry(w, h, 10, 3);
  const base = geo.attributes.position.array.slice();
  const m = new THREE.Mesh(geo, mat(color, { side: THREE.DoubleSide, roughness: 0.8 }));
  m.castShadow = true; m.receiveShadow = true;
  return {
    mesh: m,
    update(t) {
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = base[i * 3], y = base[i * 3 + 1];
        const u = (x + w / 2) / w;
        const sag = -Math.sin(u * Math.PI) * 0.12 * h;
        const wave = Math.sin(t * 3.2 + u * 7 + seed) * 0.09 * Math.sin(u * Math.PI) + Math.sin(t * 5.1 + u * 13 + seed) * 0.03;
        p.setXYZ(i, x, y + sag, wave * (0.6 + (0.5 - y / h)));
      }
      p.needsUpdate = true; geo.computeVertexNormals();
    },
  };
}

// Güvercin sürüsü: çember çizerek uçan, kanat çırpan küçük kuşlar
export function makeFlock({ count = 30, center = new THREE.Vector3(), radius = 12, height = 8, seed = 5 } = {}) {
  const rand = makeRand(seed);
  const g = new THREE.Group();
  const bodyM = mat('#e8e4de'), wingM = mat('#cfcac4', { side: THREE.DoubleSide });
  const birds = [];
  const wingGeo = new THREE.BufferGeometry();
  wingGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.06, 0, 0, -0.07, 0.3, 0, -0.02], 3));
  wingGeo.computeVertexNormals();
  for (let i = 0; i < count; i++) {
    const b = new THREE.Group();
    const body = blob(0.06, 0.05, 0.14, bodyM, 0); b.add(body);
    const head = blob(0.04, 0.04, 0.04, bodyM, 0); head.position.set(0, 0.03, 0.13); b.add(head);
    const wl = new THREE.Mesh(wingGeo, wingM), wr = new THREE.Mesh(wingGeo, wingM);
    wr.scale.x = -1;
    b.add(wl, wr);
    b.scale.setScalar(rand.range(1.6, 2.1));
    g.add(b);
    birds.push({ b, wl, wr, r: radius * rand.range(0.6, 1.2), h: height * rand.range(0.7, 1.3), sp: rand.range(0.35, 0.55) * (rand() < 0.5 ? 1 : 1), ph: rand() * Math.PI * 2, fl: rand.range(9, 13), bob: rand() * 6 });
  }
  shadowAll(g, true, false);
  return {
    group: g,
    update(t) {
      for (const o of birds) {
        const a = o.ph + t * o.sp;
        const x = center.x + Math.cos(a) * o.r, z = center.z + Math.sin(a) * o.r * 0.7;
        const y = center.y + o.h + Math.sin(t * 0.8 + o.bob) * 1.2;
        o.b.position.set(x, y, z);
        const dx = -Math.sin(a) * o.r, dz = Math.cos(a) * o.r * 0.7;
        o.b.rotation.set(0, Math.atan2(dx, dz), -0.25);
        const flap = Math.sin(t * o.fl + o.bob) * 0.9;
        o.wl.rotation.z = flap; o.wr.rotation.z = -flap;
      }
    },
  };
}
