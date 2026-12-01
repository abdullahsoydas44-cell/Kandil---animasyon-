// Parametrik gökyüzü: gece (yıldız, Samanyolu, ay) ve gündüz/gün batımı (güneş, bulut) tek shader ile.
import * as THREE from 'three';
import { makeRand } from './yardimci.js';

const v3 = (a) => new THREE.Vector3(...a);
export function makeSky(opts = {}) {
  const u = {
    zen: { value: v3(opts.zen || [0.004, 0.008, 0.03]) },
    mid: { value: v3(opts.mid || [0.012, 0.024, 0.075]) },
    hor: { value: v3(opts.hor || [0.09, 0.12, 0.23]) },
    horSun: { value: v3(opts.horSun || opts.hor || [0.09, 0.12, 0.23]) },
    sunDir: { value: (opts.sunDir || new THREE.Vector3(0, 0.3, -1)).clone().normalize() },
    sunColor: { value: v3(opts.sunColor || [0, 0, 0]) },
    sunGlow: { value: v3(opts.sunGlow || [0, 0, 0]) },
    sunSize: { value: opts.sunSize ?? 0.9997 },
    cloud: { value: opts.cloud ?? 0 },
    cloudLit: { value: v3(opts.cloudLit || [1, 0.9, 0.8]) },
    cloudDark: { value: v3(opts.cloudDark || [0.5, 0.5, 0.55]) },
    milky: { value: opts.milky ?? 0 },
    time: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: u,
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `
      uniform vec3 zen, mid, hor, horSun, sunDir, sunColor, sunGlow, cloudLit, cloudDark;
      uniform float sunSize, cloud, milky, time;
      varying vec3 vDir;
      float hash(vec3 p){ p = fract(p*0.3183099+.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
      float vnoise(vec3 x){ vec3 i=floor(x); vec3 f=fract(x); f=f*f*(3.0-2.0*f);
        return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
                   mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z); }
      float fbm(vec3 p){ float s=0.0,a=0.5; for(int i=0;i<5;i++){ s+=a*vnoise(p); p*=2.02; a*=0.5;} return s; }
      void main(){
        vec3 d = normalize(vDir);
        float y = d.y;
        float sa = pow(0.5 + 0.5*dot(normalize(d.xz + 1e-5), normalize(sunDir.xz + 1e-5)), 2.5);
        vec3 h = mix(hor, horSun, sa);
        vec3 col = mix(h, mid, smoothstep(-0.02, 0.25, y));
        col = mix(col, zen, smoothstep(0.25, 0.9, y));
        float s = max(dot(d, sunDir), 0.0);
        col += sunGlow * (pow(s, 12.0) * 0.6 + pow(s, 90.0));
        // Samanyolu
        if (milky > 0.0) {
          vec3 gN = normalize(vec3(0.35, 0.55, 0.75));
          float band = exp(-pow(dot(d, gN) / 0.17, 2.0));
          float mw = fbm(d * 6.0) * fbm(d * 13.0 + 3.0);
          col += vec3(0.030, 0.034, 0.055) * band * smoothstep(0.15, 0.55, mw) * 2.2 * smoothstep(0.0, 0.3, y) * milky;
        }
        // güneş / ay diski
        float disc = smoothstep(sunSize, sunSize + 0.00015, s);
        col += sunColor * disc;
        // bulutlar (yatay şeritli, kapanma oranına göre)
        if (cloud > 0.0) {
          vec2 cu = vec2(atan(d.x, d.z) * 2.0 + time * 0.01, y * 9.0);
          vec3 cp = vec3(d.xz / max(y + 0.15, 0.08) * 0.8, 0.0) + vec3(time * 0.02, 0.0, 0.0);
          float cl = fbm(cp * 1.3 + 2.0);
          float cm = smoothstep(0.62 - cloud * 0.45, 0.85 - cloud * 0.35, cl) * smoothstep(0.0, 0.12, y);
          vec3 cc = mix(cloudDark, cloudLit, clamp(0.35 + 0.8 * pow(s, 3.0) + 0.3 * (cl - 0.5), 0.0, 1.0));
          col = mix(col, cc, cm * 0.92);
        }
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(4000, 64, 32), mat);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  return { mesh, u, update(camera, t) { mesh.position.copy(camera.position); u.time.value = t; } };
}

// Yıldızlar (titreşen nokta bulutu). amount uniform'u ile görünürlük ayarlanır.
export function makeStars({ count = 5200, seed = 1622, radius = 3500, scale = 1 } = {}) {
  const rand = makeRand(seed);
  const pos = new Float32Array(count * 3), size = new Float32Array(count), ph = new Float32Array(count), tint = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    let v;
    do { v = new THREE.Vector3(rand.range(-1, 1), rand.range(-0.15, 1), rand.range(-1, 1)); } while (v.lengthSq() > 1 || v.lengthSq() < 0.05);
    v.normalize().multiplyScalar(radius);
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
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    uniforms: { time: { value: 0 }, scale: { value: scale }, amount: { value: 1 } },
    vertexShader: `
      attribute float size; attribute float phase; attribute vec3 tint;
      uniform float time; uniform float scale; uniform float amount;
      varying vec3 vC;
      void main(){
        vec4 mv = modelViewMatrix * vec4(position,1.0);
        gl_Position = projectionMatrix * mv;
        float tw = 0.72 + 0.28 * sin(time * (1.3 + fract(phase) * 2.5) + phase);
        vec3 wd = normalize(position);
        vC = tint * tw * smoothstep(-0.02, 0.18, wd.y) * amount;
        gl_PointSize = size * scale * 1.6;
      }`,
    fragmentShader: `
      varying vec3 vC;
      void main(){ vec2 p = gl_PointCoord*2.0-1.0; float a = exp(-dot(p,p)*4.5); if(a<0.01) discard; gl_FragColor = vec4(vC*a, 1.0); }`,
  });
  const pts = new THREE.Points(g, m);
  pts.renderOrder = -9;
  pts.frustumCulled = false;
  return { mesh: pts, u: m.uniforms, update(camera, t) { pts.position.copy(camera.position); m.uniforms.time.value = t; } };
}

// Ay diski (hale ile)
export function makeMoon({ dir, size = 300, dist = 3200, color = [2.6, 2.35, 1.95] } = {}) {
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
    uniforms: { amount: { value: 1 }, col: { value: v3(color) } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv*2.0-1.0; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `
      uniform float amount; uniform vec3 col; varying vec2 vUv;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      float vn(vec2 x){ vec2 i=floor(x), f=fract(x); f=f*f*(3.0-2.0*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
      void main(){
        float r = length(vUv) / 0.22;
        vec3 c;
        if (r < 1.0) {
          float m = vn(vUv*14.0)*0.6 + vn(vUv*31.0)*0.4;
          c = col * (1.0 - 0.22*smoothstep(0.45, 0.75, m)) * (0.82 + 0.18*sqrt(1.0 - r*r)) * smoothstep(1.0, 0.96, r);
        } else {
          c = vec3(1.0, 0.86, 0.66) * (exp(-(r-1.0)*2.6) * 0.35 + exp(-(r-1.0)*0.7)*0.08);
        }
        gl_FragColor = vec4(c * amount, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m);
  mesh.scale.setScalar(size);
  mesh.renderOrder = -8;
  mesh.frustumCulled = false;
  const d = dir.clone().normalize();
  return { mesh, u: m.uniforms, update(camera) { mesh.position.copy(camera.position).addScaledVector(d, dist); mesh.lookAt(camera.position); } };
}
