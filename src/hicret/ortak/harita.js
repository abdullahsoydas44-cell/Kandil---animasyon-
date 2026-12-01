// Kabartmalı 3D harita (Hicaz bölgesi, stilize). Etiketler 2D katmanda çizilir (Latin harfli Türkçe adlar).
// Birim: 1 birim ≈ 10 km. Mekke güneyde, Yesrib/Medine kuzeyde, batıda Kızıldeniz kıyısı.
import * as THREE from 'three';
import { fbm2, ridged2, smoothstep, mat, makeRand, clamp } from './yardimci.js';

export const YER = {
  mekke: new THREE.Vector3(1.4, 0, 16.4),
  sevr: new THREE.Vector3(1.9, 0, 18.4),
  yesrib: new THREE.Vector3(-0.9, 0, -17.5),
  kuba: new THREE.Vector3(-0.6, 0, -16.6),
};
// Kıyı çizgisi (x, z): batı tarafı deniz
function coastX(z) { return -6.4 - (16.4 - z) * 0.32 + 1.2 * Math.sin(z * 0.35); }
export function mapHeight(x, z) {
  const c = coastX(z);
  const land = smoothstep(c - 0.6, c + 1.6, x);
  if (land <= 0) return -0.12;
  // kıyıya paralel Hicaz dağları + iç yayla
  const ridgeCenter = c + 6.5;
  const r = Math.exp(-Math.pow((x - ridgeCenter) / 4.5, 2));
  let h = 0.12 + 0.95 * r * (0.5 + ridged2(x * 0.18, z * 0.18, 4, 3)) + 0.25 * fbm2(x * 0.15, z * 0.15, 3, 5) + 0.08 * Math.max(0, x - ridgeCenter) * 0.1;
  // şehir çevreleri: vadiler / ova
  for (const p of [YER.mekke, YER.yesrib]) { const d = Math.hypot(x - p.x, z - p.z); h *= 0.55 + 0.45 * smoothstep(0.6, 3.5, d); }
  return -0.12 + (h + 0.12) * land;
}

export function makeMap(scene, { seed = 3 } = {}) {
  const rand = makeRand(seed);
  const g = new THREE.Group(); scene.add(g);
  const W = 46, D = 48, N = 150;
  const geo = new THREE.PlaneGeometry(W, D, N, N); geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, mapHeight(p.getX(i), p.getZ(i)));
  const t = geo.toNonIndexed(); t.computeVertexNormals();
  const pa = t.attributes.position, na = t.attributes.normal;
  const col = new Float32Array(pa.count * 3);
  const c = new THREE.Color();
  const sea = new THREE.Color('#2f6f86'), sand = new THREE.Color('#d8b483'), rock = new THREE.Color('#a8784e'), hi = new THREE.Color('#7e5a3e');
  for (let f = 0; f < pa.count; f += 3) {
    const y = (pa.getY(f) + pa.getY(f + 1) + pa.getY(f + 2)) / 3;
    const x = pa.getX(f), z = pa.getZ(f);
    if (y < -0.1) c.copy(sea).multiplyScalar(0.9 + 0.15 * fbm2(x * 0.3, z * 0.3, 2, 1));
    else {
      c.copy(sand).lerp(rock, smoothstep(0.25, 0.7, y)).lerp(hi, smoothstep(0.8, 1.3, y));
      if (na.getY(f) < 0.8) c.multiplyScalar(0.9);
    }
    c.multiplyScalar(0.95 + 0.1 * rand());
    for (let k = 0; k < 3; k++) col.set([c.r, c.g, c.b], (f + k) * 3);
  }
  t.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const top = new THREE.Mesh(t, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 }));
  top.receiveShadow = true; top.castShadow = true; g.add(top);
  // ahşap çerçeveli kaide
  const base = new THREE.Mesh(new THREE.BoxGeometry(W + 1.2, 1.6, D + 1.2), mat('#5a3a24')); base.position.y = -0.95; base.receiveShadow = true; g.add(base);
  const rim = new THREE.Mesh(new THREE.BoxGeometry(W + 1.6, 0.25, D + 1.6), mat('#7a4e30')); rim.position.y = -0.2; g.add(rim);
  // deniz yüzeyi (hafif parıltı)
  const seaMat = new THREE.MeshStandardMaterial({ color: 0x3a8aa6, roughness: 0.35, metalness: 0.1, transparent: true, opacity: 0.85, flatShading: true });
  const seaMesh = new THREE.Mesh(new THREE.PlaneGeometry(W, D, 20, 20), seaMat); seaMesh.rotation.x = -Math.PI / 2; seaMesh.position.y = -0.06; g.add(seaMesh);

  // şehir işaretleri
  const pins = {};
  for (const [k, pos] of Object.entries({ mekke: YER.mekke, yesrib: YER.yesrib })) {
    const y = mapHeight(pos.x, pos.z);
    const pin = new THREE.Group(); pin.position.set(pos.x, y, pos.z);
    const disk = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.6, 0.12, 16), mat('#f0e2c0')); disk.position.y = 0.06; pin.add(disk);
    const glow = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.16, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.5, 2.3, 0.9) })); glow.position.y = 0.1; pin.add(glow);
    g.add(pin);
    pins[k] = { pin, glow, pos: new THREE.Vector3(pos.x, y + 0.25, pos.z) };
  }
  return { group: g, pins, W, D };
}

// Parlayan yol: tüp geometri + ilerleme (0..1). Başta parlak bir "ışık başı".
export function makeRoute(group, points, { radius = 0.13, color = [4.2, 2.6, 0.9], lift = 0.22 } = {}) {
  const pts = points.map((p) => new THREE.Vector3(p[0], 0, p[1]));
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  // yüzeyi takip edecek şekilde örnekle
  const samples = curve.getSpacedPoints(400).map((v) => new THREE.Vector3(v.x, Math.max(mapHeight(v.x, v.z), -0.05) + lift, v.z));
  const c2 = new THREE.CatmullRomCurve3(samples);
  const geo = new THREE.TubeGeometry(c2, 600, radius, 6, false);
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { progress: { value: 0 }, col: { value: new THREE.Vector3(...color) }, time: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `
      uniform float progress; uniform vec3 col; uniform float time; varying vec2 vUv;
      void main(){
        float u = vUv.x;
        if (u > progress) discard;
        float head = exp(-pow((progress - u) * 40.0, 2.0));
        float pulse = 0.75 + 0.25 * sin(u * 60.0 - time * 4.0);
        gl_FragColor = vec4(col * (0.55 * pulse + 1.6 * head), 1.0);
      }`,
  });
  const tube = new THREE.Mesh(geo, m);
  tube.renderOrder = 4;
  group.add(tube);
  const headDot = new THREE.Mesh(new THREE.SphereGeometry(radius * 2.6, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(...color).multiplyScalar(1.5) }));
  group.add(headDot);
  return {
    curve: c2,
    set(progress, t) {
      m.uniforms.progress.value = progress; m.uniforms.time.value = t;
      headDot.visible = progress > 0.002 && progress < 0.999;
      headDot.position.copy(c2.getPointAt(clamp(progress, 0, 1)));
    },
  };
}
// Tarihî güzergâhlar (stilize)
export const ROTA_GOC = [[1.4, 16.4], [1.0, 9], [0.6, 2], [-0.4, -6], [-1.0, -12], [-0.9, -17.5]];
export const ROTA_HICRET = [[1.4, 16.4], [1.9, 18.4], [-2.5, 17.2], [-6.6, 13.5], [-7.6, 6], [-11.2, -2], [-13.6, -9], [-10, -14.5], [-4.5, -16.4], [-0.6, -16.6], [-0.9, -17.5]];
