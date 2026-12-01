// Ortak karakter sınıfı: poz, yüz ifadesi, animasyon katmanı, aksesuar ve dışa aktarım.
// Her karakter dosyası (Ali.js, Tiktak.js) bu sınıfa kendi pozlarını, ifadelerini ve
// animasyonlarını tanımlayarak verir.
import * as THREE from 'three';

const D2R = Math.PI / 180;
const _e = new THREE.Euler();
const _q = new THREE.Quaternion();
const _ax = new THREE.Vector3();

/** Poz değerini aynalar: [x,y,z] → [x,-y,-z]; { axis, angle } → eksen aynalanır. */
const mirror = (v) => (Array.isArray(v) ? [v[0], -v[1], -v[2], ...v.slice(3)] : { axis: [v.axis[0], -v.axis[1], -v.axis[2]], angle: v.angle });

/** Sol/sağ simetrik poz yazımı: { upperArm: [x,y,z] } → upperArm_L: [x,y,z], upperArm_R: [x,-y,-z]
 *  Değer { axis:[x,y,z], angle } da olabilir (dirsek gibi eğik menteşeler için). */
export function sym(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    out[`${k}_L`] = v;
    out[`${k}_R`] = mirror(v);
  }
  return out;
}
export const side = (s, obj) => Object.fromEntries(Object.entries(obj).map(([k, v]) => [`${k}_${s}`, s === 'R' ? mirror(v) : v]));

/** Pozları birleştirir (sonraki öncekinin üzerine yazar). $pos alanları da birleşir. */
export function merge(...poses) {
  const out = {};
  for (const p of poses) {
    if (!p) continue;
    for (const [k, v] of Object.entries(p)) {
      if (k === '$pos') out.$pos = { ...(out.$pos || {}), ...v };
      else out[k] = v;
    }
  }
  return out;
}

export class Character {
  /**
   * @param inst  instantiate() çıktısı { root, bones, skeleton, meshes }
   * @param def   { name, height, poses, expressions, clips, face: { defaults, apply(char, params) }, onUpdate(char, dt, t) }
   */
  constructor(inst, def) {
    Object.assign(this, inst);
    this.def = def;
    this.name = def.name;
    this.height = def.height;
    this.poses = def.poses;
    this.expressions = def.expressions;
    this.clips = def.clips;
    this.basePose = {};
    this.time = 0;
    this.layers = []; // { name, t, weight, target, speed }
    this.face = { ...def.face.defaults };
    this.faceFrom = { ...this.face };
    this.faceTo = { ...this.face };
    this.faceT = 1; this.faceDur = 0;
    this.expression = 'notr';
    this.autoBlink = true;
    this.blink = 0;
    this._nextBlink = 1.5;
    this.extras = []; // kemiklere bağlı ek nesneler (aksesuar grupları için)
    if (def.init) def.init(this);
    this.setExpression('notr', 0);
    this.setPose('notr');
    this.update(0);
  }

  get poseNames() { return Object.keys(this.poses); }
  get expressionNames() { return Object.keys(this.expressions); }
  get clipNames() { return Object.keys(this.clips); }

  setPose(p) {
    this.basePose = typeof p === 'string' ? this.poses[p] || {} : p || {};
    this.poseName = typeof p === 'string' ? p : 'ozel';
    return this;
  }

  setExpression(name, duration = 0.25) {
    const target = typeof name === 'string' ? this.expressions[name] : name;
    if (!target) return this;
    this.expression = typeof name === 'string' ? name : 'ozel';
    this.faceFrom = { ...this.face };
    this.faceTo = { ...this.def.face.defaults, ...target };
    this.faceDur = duration;
    this.faceT = duration > 0 ? 0 : 1;
    if (duration <= 0) this.face = { ...this.faceTo };
    return this;
  }

  /** Animasyon başlatır. Eklemeli (additive) klipler pozun üstüne biner. */
  play(name, { fade = 0.25, speed = 1 } = {}) {
    if (!this.clips[name]) return this;
    for (const l of this.layers) l.target = 0;
    this.layers.push({ name, t: 0, weight: fade > 0 ? 0 : 1, target: 1, fade, speed });
    return this;
  }

  stop({ fade = 0.25 } = {}) {
    for (const l of this.layers) { l.target = 0; l.fade = fade; }
    return this;
  }

  setAccessory(group, visible) {
    for (const m of this.meshes) if (m.userData.group === group) m.visible = visible;
    for (const o of this.extras) if (o.userData.group === group) o.visible = visible;
    return this;
  }

  _applyPose(pose, weight = 1, additive = false) {
    for (const [k, v] of Object.entries(pose)) {
      if (k === '$pos') {
        for (const [bn, off] of Object.entries(v)) {
          const b = this.bones[bn];
          if (b) b.position.x += off[0] * weight, b.position.y += off[1] * weight, b.position.z += off[2] * weight;
        }
        continue;
      }
      const b = this.bones[k];
      if (!b) continue;
      if (Array.isArray(v)) { _e.set(v[0] * D2R, v[1] * D2R, v[2] * D2R, v[3] || 'XYZ'); _q.setFromEuler(_e); }
      else _q.setFromAxisAngle(_ax.set(...v.axis).normalize(), v.angle * D2R); // { axis, angle }: menteşe bükmesi
      if (additive) {
        if (weight < 1) _q.slerpQuaternions(new THREE.Quaternion(), _q, weight);
        b.quaternion.multiply(_q);
      } else if (weight >= 1) b.quaternion.copy(_q);
      else b.quaternion.slerp(_q, weight);
    }
  }

  /** Kemikleri o anki poz + animasyon + yüz durumuna göre günceller. */
  update(dt) {
    this.time += dt;
    // 1) Bağlama pozuna dön
    for (const b of Object.values(this.bones)) { b.quaternion.identity(); b.position.copy(b.userData.bindPosition); }
    // 2) Temel poz
    this._applyPose(this.basePose, 1, false);
    // 3) Animasyon katmanları
    let faceAdd = {};
    for (const l of this.layers) {
      const clip = this.clips[l.name];
      l.t += dt * l.speed;
      const rate = l.fade > 0 ? dt / l.fade : 1;
      l.weight += Math.sign(l.target - l.weight) * Math.min(Math.abs(l.target - l.weight), rate);
      const tt = clip.loop === false ? Math.min(l.t, clip.duration) : l.t % clip.duration;
      const out = clip.fn(tt, this);
      if (out.pose) this._applyPose(out.pose, l.weight, clip.additive !== false);
      if (out.face) for (const [k, v] of Object.entries(out.face)) faceAdd[k] = (faceAdd[k] || 0) + v * l.weight;
    }
    this.layers = this.layers.filter((l) => l.target > 0 || l.weight > 0);
    // 4) Yüz ifadesi geçişi
    if (this.faceT < 1) {
      this.faceT = Math.min(1, this.faceT + dt / this.faceDur);
      const k = this.faceT * this.faceT * (3 - 2 * this.faceT);
      for (const key of Object.keys(this.faceTo)) this.face[key] = this.faceFrom[key] + (this.faceTo[key] - this.faceFrom[key]) * k;
    }
    // 5) Otomatik göz kırpma
    if (this.autoBlink && dt > 0) {
      this._nextBlink -= dt;
      if (this._nextBlink <= 0) { this._blinkT = 0; this._nextBlink = 2 + Math.random() * 3; }
      if (this._blinkT !== undefined) {
        this._blinkT += dt;
        const p = this._blinkT / 0.16;
        this.blink = p < 1 ? Math.sin(p * Math.PI) : 0;
        if (p >= 1) this._blinkT = undefined;
      }
    } else this.blink = 0;
    const params = { ...this.face };
    for (const [k, v] of Object.entries(faceAdd)) params[k] = (params[k] || 0) + v;
    params.blink = this.blink;
    this.def.face.apply(this, params);
    if (this.def.onUpdate) this.def.onUpdate(this, dt, this.time);
    this.root.updateMatrixWorld(true);
  }

  /** Bir klibi standart THREE.AnimationClip'e çevirir (GLB dışa aktarımı ve dış motorlar için). */
  toAnimationClip(name, fps = 30) {
    const clip = this.clips[name];
    const saved = { layers: this.layers, time: this.time, blink: this.autoBlink };
    this.autoBlink = false;
    const frames = Math.max(2, Math.round(clip.duration * fps) + 1);
    const times = [];
    const q = {}, p = {};
    const boneList = Object.values(this.bones);
    for (const b of boneList) { q[b.name] = []; p[b.name] = []; }
    for (let f = 0; f < frames; f++) {
      const t = (f / (frames - 1)) * clip.duration;
      times.push(t);
      this.layers = [{ name, t, weight: 1, target: 1, fade: 0, speed: 0 }];
      this.update(0);
      for (const b of boneList) { q[b.name].push(...b.quaternion.toArray()); p[b.name].push(...b.position.toArray()); }
    }
    const tracks = [];
    for (const b of boneList) {
      const qs = q[b.name];
      const moving = qs.some((v, i) => Math.abs(v - qs[i % 4]) > 1e-5) || Math.abs(qs[3] - 1) > 1e-5;
      if (moving) tracks.push(new THREE.QuaternionKeyframeTrack(`${b.name}.quaternion`, times, qs));
      const ps = p[b.name];
      if (ps.some((v, i) => Math.abs(v - ps[i % 3]) > 1e-6)) tracks.push(new THREE.VectorKeyframeTrack(`${b.name}.position`, times, ps));
    }
    Object.assign(this, { layers: saved.layers, time: saved.time, autoBlink: saved.blink });
    this.update(0);
    return new THREE.AnimationClip(`${this.name}_${name}`, clip.duration, tracks);
  }

  /** Performans bilgisi */
  stats() {
    let tris = 0, draws = 0;
    this.root.traverse((o) => {
      if (o.isMesh && o.visible) {
        draws += 1;
        const g = o.geometry;
        tris += (g.index ? g.index.count : g.attributes.position.count) / 3;
      }
    });
    return { triangles: Math.round(tris), drawCalls: draws, bones: this.skeleton.bones.length };
  }
}
