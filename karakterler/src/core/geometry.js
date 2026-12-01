// Ortak geometri yardımcıları — bütün karakterler bu fonksiyonlarla kurulur.
import * as THREE from 'three';

const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();

/** Tohumlu rastgele sayı üreteci: aynı tohum → her seferinde aynı karakter. */
export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp01 = (t) => Math.min(1, Math.max(0, t));
export const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** Geometriyi konum / dönüş (derece, Euler) / ölçek ile yerine koyar. Aynı geometriyi döndürür. */
export function place(geo, { pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1], order = 'XYZ', quat } = {}) {
  const m = new THREE.Matrix4();
  const q = quat || new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot.map(THREE.MathUtils.degToRad), order));
  m.compose(new THREE.Vector3(...(pos.isVector3 ? pos.toArray() : pos)), q, new THREE.Vector3(...(Array.isArray(scale) ? scale : [scale, scale, scale])));
  geo.applyMatrix4(m);
  return geo;
}

/** +Y yönündeki bir geometriyi `dir` yönüne çevirip `at` noktasına taşır. */
export function alignY(geo, dir, at) {
  _q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), _v.copy(dir).normalize());
  geo.applyQuaternion(_q);
  geo.translate(at.x, at.y, at.z);
  return geo;
}

/** a → b arasında silindir / kapsül. */
export function capsuleBetween(a, b, r, { radial = 10, cap = true } = {}) {
  const len = a.distanceTo(b);
  const g = cap ? new THREE.CapsuleGeometry(r, Math.max(1e-4, len), 4, radial) : new THREE.CylinderGeometry(r, r, len, radial, 1, true);
  return alignY(g, b.clone().sub(a), a.clone().add(b).multiplyScalar(0.5));
}

export function ellipsoid(rx, ry, rz, ws = 24, hs = 16) {
  return new THREE.SphereGeometry(1, ws, hs).scale(rx, ry, rz);
}

/**
 * Bir eğri boyunca inceltilebilen, kesiti elips olabilen tüp.
 * radius: sabit yarıçap veya t∈[0,1] → yarıçap fonksiyonu.
 * flat: [nx, bx] kesit oranları (N ve B eksenlerinde). up: N ekseninin yönlendirileceği vektör.
 * colorFn(t) → THREE.Color: köke/uca renk geçişi için.
 */
export function tube(points, { radius = 0.01, radial = 8, segments = 16, flat = [1, 1], up = null, colorFn = null, caps = true } = {}) {
  const curve = points instanceof THREE.Curve ? points : new THREE.CatmullRomCurve3(points, false, 'centripetal');
  const rf = typeof radius === 'function' ? radius : () => radius;
  const frames = up ? null : curve.computeFrenetFrames(segments, false);
  const pos = [], nor = [], uv = [], col = [], idx = [];
  const T = new THREE.Vector3(), N = new THREE.Vector3(), B = new THREE.Vector3(), P = new THREE.Vector3();
  const [fx, fy] = flat;
  const ringStart = [];
  const frameAt = (i, t) => {
    curve.getPointAt(t, P);
    curve.getTangentAt(t, T).normalize();
    if (up) {
      N.copy(up).addScaledVector(T, -up.dot(T));
      if (N.lengthSq() < 1e-8) N.set(1, 0, 0).addScaledVector(T, -T.x);
      N.normalize();
      B.crossVectors(T, N).normalize();
    } else { N.copy(frames.normals[i]); B.copy(frames.binormals[i]); }
  };
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    frameAt(i, t);
    const r = rf(t);
    const c = colorFn ? colorFn(t) : null;
    ringStart.push(pos.length / 3);
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      pos.push(P.x + (N.x * ca * fx + B.x * sa * fy) * r, P.y + (N.y * ca * fx + B.y * sa * fy) * r, P.z + (N.z * ca * fx + B.z * sa * fy) * r);
      _v.set(N.x * ca * fy + B.x * sa * fx, N.y * ca * fy + B.y * sa * fx, N.z * ca * fy + B.z * sa * fx).normalize();
      nor.push(_v.x, _v.y, _v.z);
      uv.push(j / radial, t);
      if (c) col.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < radial; j++) {
      const a = ringStart[i] + j, b = ringStart[i + 1] + j;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  if (caps) {
    for (const end of [0, 1]) {
      const i = end ? segments : 0;
      frameAt(i, end);
      const sign = end ? 1 : -1;
      const r = rf(end);
      const c = colorFn ? colorFn(end) : null;
      const center = pos.length / 3;
      pos.push(P.x, P.y, P.z); nor.push(T.x * sign, T.y * sign, T.z * sign); uv.push(0.5, end);
      if (c) col.push(c.r, c.g, c.b);
      const s = pos.length / 3;
      for (let j = 0; j <= radial; j++) {
        const a = (j / radial) * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a);
        pos.push(P.x + (N.x * ca * fx + B.x * sa * fy) * r, P.y + (N.y * ca * fx + B.y * sa * fy) * r, P.z + (N.z * ca * fx + B.z * sa * fy) * r);
        nor.push(T.x * sign, T.y * sign, T.z * sign); uv.push(0.5 + ca * 0.5, 0.5 + sa * 0.5);
        if (c) col.push(c.r, c.g, c.b);
      }
      for (let j = 0; j < radial; j++) end ? idx.push(center, s + j, s + j + 1) : idx.push(center, s + j + 1, s + j);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (colorFn) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

/** Dişli çark (Z ekseni boyunca kalınlık). */
export function gear({ teeth = 10, r = 0.02, depth = 0.004, toothH = 0.004, hole = 0.35, thickness = 0.004, spokes = 0 } = {}) {
  const s = new THREE.Shape();
  const steps = teeth * 4;
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const k = i % 4;
    const rr = k === 1 || k === 2 ? r + toothH : r;
    const ao = a + (k === 1 ? 0.15 : k === 2 ? -0.15 : 0) * (Math.PI * 2 / teeth) * 0.25;
    const x = Math.cos(ao) * rr, y = Math.sin(ao) * rr;
    i === 0 ? s.moveTo(x, y) : s.lineTo(x, y);
  }
  if (hole > 0) {
    const h = new THREE.Path();
    h.absarc(0, 0, r * hole, 0, Math.PI * 2, true);
    s.holes.push(h);
  }
  if (spokes > 0) {
    for (let i = 0; i < spokes; i++) {
      const a0 = (i / spokes) * Math.PI * 2 + 0.35, a1 = a0 + (Math.PI * 2) / spokes - 0.7;
      const h = new THREE.Path();
      h.absarc(0, 0, r * 0.78, a0, a1, false);
      h.absarc(0, 0, r * (hole + 0.12), a1, a0, true);
      s.holes.push(h);
    }
  }
  const g = new THREE.ExtrudeGeometry(s, { depth: thickness, bevelEnabled: true, bevelThickness: depth * 0.15, bevelSize: depth * 0.15, bevelSegments: 1, curveSegments: 6 });
  g.translate(0, 0, -thickness / 2);
  return g;
}

/** Düzlemsel şekil → ince kabartma (rozet, yama vb.). */
export function plate(shape, thickness = 0.003, bevel = 0.001) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 10 });
  g.translate(0, 0, -thickness / 2);
  return g;
}

export function roundedRectShape(w, h, r) {
  const s = new THREE.Shape();
  const x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

export function starShape(points = 8, rOut = 0.01, rIn = 0.006) {
  const s = new THREE.Shape();
  for (let i = 0; i <= points * 2; i++) {
    const a = (i / (points * 2)) * Math.PI * 2 + Math.PI / 2;
    const r = i % 2 ? rIn : rOut;
    i === 0 ? s.moveTo(Math.cos(a) * r, Math.sin(a) * r) : s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  return s;
}

/** Bütün vertekslere tek renk yazar (vertexColors kullanan malzemelerde birleştirme için). */
export function paint(geo, color) {
  const c = new THREE.Color(color);
  const n = geo.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return geo;
}

/** Vertekslere konuma bağlı renk yazar: fn(x,y,z) → THREE.Color */
export function paintFn(geo, fn) {
  const p = geo.attributes.position;
  const a = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const c = fn(p.getX(i), p.getY(i), p.getZ(i));
    a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return geo;
}

/** Birleştirme öncesi ortak öznitelik seti: index + position + normal + uv (+ color). */
export function normalizeGeometry(geo, withColor, keepMorph = false) {
  let g = geo;
  if (!g.index) {
    const n = g.attributes.position.count;
    const idx = new (n > 65535 ? Uint32Array : Uint16Array)(n);
    for (let i = 0; i < n; i++) idx[i] = i;
    g.setIndex(new THREE.BufferAttribute(idx, 1));
  }
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  if (withColor && !g.attributes.color) paint(g, 0xffffff);
  for (const k of Object.keys(g.attributes)) {
    if (!['position', 'normal', 'uv', ...(withColor ? ['color'] : [])].includes(k)) g.deleteAttribute(k);
  }
  if (!keepMorph) g.morphAttributes = {};
  g.clearGroups();
  return g;
}
