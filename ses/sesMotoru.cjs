// Tekrar kullanılabilir, bağımlılıksız ses motoru (Node.js).
// Tamamen kodla sentez: pad/drone, ney benzeri nefesli ses, rüzgâr, kum hışırtısı,
// derin "gümm" darbesi, Freeverb tarzı reverb, fade, seviye ölçümü ve WAV yazımı.
//
// Kullanım (örnek):
//   const S = require('./sesMotoru.cjs');
//   const mix = S.createBus(20);              // 20 sn stereo
//   S.drone(mix, { notes: [38, 45], gain: 0.05 });
//   S.ney(mix, phrases, { gain: 0.2, reverbBus });
//   S.writeWav('out.wav', S.master(mix, {...}));

const fs = require('fs');

const SR = 48000;
const TAU = Math.PI * 2;

// ---------------------------------------------------------------------------
// Temel yardımcılar
// ---------------------------------------------------------------------------
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const dbToGain = (db) => Math.pow(10, db / 20);
const smooth = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };

function createBus(duration) {
  const n = Math.ceil(duration * SR);
  return { L: new Float32Array(n), R: new Float32Array(n), duration, n };
}

// Andrew Simper TPT durum-değişkenli filtre (lp / bp / hp)
class SVF {
  constructor() { this.ic1 = 0; this.ic2 = 0; }
  run(x, fc, Q) {
    fc = Math.min(Math.max(fc, 10), SR * 0.45);
    const g = Math.tan(Math.PI * fc / SR), k = 1 / Q;
    const a1 = 1 / (1 + g * (g + k)), a2 = g * a1, a3 = g * a2;
    const v3 = x - this.ic2;
    const v1 = a1 * this.ic1 + a2 * v3;
    const v2 = this.ic2 + a2 * this.ic1 + a3 * v3;
    this.ic1 = 2 * v1 - this.ic1; this.ic2 = 2 * v2 - this.ic2;
    this.lp = v2; this.bp = v1; this.hp = x - k * v1 - v2;
    return this;
  }
}

// Sıcak, yumuşak dalga tablosu (harmonikleri yuvarlanmış testere)
function makeTable(harm = 14, roll = 4.5, size = 4096) {
  const t = new Float32Array(size + 1);
  for (let i = 0; i <= size; i++) {
    let s = 0;
    for (let n = 1; n <= harm; n++) s += Math.sin(TAU * n * i / size) * (1 / n) * Math.exp(-(n - 1) / roll);
    t[i] = s;
  }
  let m = 0; for (const v of t) m = Math.max(m, Math.abs(v));
  for (let i = 0; i <= size; i++) t[i] /= m;
  return t;
}
function tableRead(t, ph) { // ph: 0..1
  const size = t.length - 1, x = ph * size, i = x | 0, f = x - i;
  return t[i] + (t[i + 1] - t[i]) * f;
}

// ---------------------------------------------------------------------------
// Drone: sürekli, nefes alan alt ses
// ---------------------------------------------------------------------------
function drone(bus, { notes = [38, 45], gain = 0.06, seed = 1 } = {}) {
  const table = makeTable(6, 2.0);
  const rnd = mulberry32(seed);
  for (const [vi, m] of notes.entries()) {
    const f = mtof(m);
    for (const [ch, det] of [['L', -0.0012], ['R', 0.0012]]) {
      let ph = rnd();
      const buf = bus[ch];
      const lfoR = 0.05 + rnd() * 0.05, lfoP = rnd() * TAU;
      const g = gain / Math.sqrt(notes.length) * (vi === 0 ? 1 : 0.7);
      for (let i = 0; i < bus.n; i++) {
        const t = i / SR;
        ph += f * (1 + det) / SR; if (ph >= 1) ph -= 1;
        const breathe = 0.8 + 0.2 * Math.sin(TAU * lfoR * t + lfoP);
        buf[i] += tableRead(table, ph) * g * breathe;
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Pad: akor zaman çizelgesi, yavaş geçişler, hafif filtre hareketi
// chords: [{ t, dur, notes:[midi...] }]
// ---------------------------------------------------------------------------
function pad(bus, chords, { gain = 0.05, attack = 2.2, release = 2.4, cutoff = 900, seed = 2 } = {}) {
  const table = makeTable(16, 5);
  const rnd = mulberry32(seed);
  const tmpL = new Float32Array(bus.n), tmpR = new Float32Array(bus.n);
  for (const c of chords) {
    const i0 = Math.max(0, Math.floor((c.t - 0.05) * SR));
    const i1 = Math.min(bus.n, Math.ceil((c.t + c.dur + release) * SR));
    const g = gain / Math.sqrt(c.notes.length);
    for (const m of c.notes) {
      const f = mtof(m);
      for (const det of [-0.004, 0, 0.0045]) {
        let phL = rnd(), phR = rnd();
        for (let i = i0; i < i1; i++) {
          const t = i / SR - c.t;
          let env = smooth(t / attack);
          if (t > c.dur) env *= 1 - smooth((t - c.dur) / release);
          phL += f * (1 + det) / SR; if (phL >= 1) phL -= 1;
          phR += f * (1 - det * 0.9) / SR; if (phR >= 1) phR -= 1;
          tmpL[i] += tableRead(table, phL) * env * g / 3;
          tmpR[i] += tableRead(table, phR) * env * g / 3;
        }
      }
    }
  }
  const fL = new SVF(), fR = new SVF();
  for (let i = 0; i < bus.n; i++) {
    const t = i / SR;
    const fc = cutoff * (0.75 + 0.25 * Math.sin(TAU * 0.07 * t) + 0.1 * Math.sin(TAU * 0.023 * t + 1));
    bus.L[i] += fL.run(tmpL[i], fc, 0.7).lp;
    bus.R[i] += fR.run(tmpR[i], fc * 1.03, 0.7).lp;
  }
}

// ---------------------------------------------------------------------------
// Ney benzeri nefesli ses.
// phrases: [[ {t, dur, m, cents?}, ... ], ...]  (bir cümle içindeki notalar legato bağlanır)
// ---------------------------------------------------------------------------
function ney(bus, phrases, { gain = 0.16, pan = 0.08, glide = 0.075, vibRate = 5.0, vibDepth = 0.0055,
  breath = 0.22, wet = null, wetSend = 0.5, seed = 3 } = {}) {
  const rnd = mulberry32(seed);
  const out = new Float32Array(bus.n);
  for (const ph of phrases) {
    const start = ph[0].t, end = ph[ph.length - 1].t + ph[ph.length - 1].dur;
    const attack = 0.28, release = 0.55;
    const i0 = Math.max(0, Math.floor(start * SR)), i1 = Math.min(bus.n, Math.ceil((end + release) * SR));
    let lf = Math.log(mtof(ph[0].m + (ph[0].cents || 0) / 100));
    let phase = 0;
    const bp1 = new SVF(), bp2 = new SVF(), hp = new SVF(), chiffF = new SVF();
    let ni = 0;
    const vibPh = rnd() * TAU;
    for (let i = i0; i < i1; i++) {
      const t = i / SR;
      while (ni < ph.length - 1 && t >= ph[ni + 1].t) ni++;
      const note = ph[ni];
      const target = Math.log(mtof(note.m + (note.cents || 0) / 100));
      lf += (target - lf) * (1 - Math.exp(-1 / (glide * SR)));
      const tn = t - note.t;
      // vibrato notanın ortasına doğru gelir
      const vib = vibDepth * smooth((tn - 0.25) / 0.6) * Math.sin(TAU * vibRate * t + vibPh + 0.6 * Math.sin(TAU * 0.3 * t));
      const f = Math.exp(lf) * (1 + vib);
      phase += f / SR; if (phase >= 1) phase -= 1;
      // genlik: cümle başı/sonu + her notada hafif şişme ve geçişte küçük nefes kırılması
      let env = smooth((t - start) / attack);
      if (t > end) env *= 1 - smooth((t - end) / release);
      const swell = 0.82 + 0.18 * smooth(tn / Math.max(0.3, note.dur * 0.6));
      const dip = ni > 0 ? 1 - 0.22 * Math.exp(-tn / 0.05) * smooth(tn / 0.012) : 1;
      const a = env * swell * dip * (note.vel || 1);
      // ton: güçlü temel + zayıf harmonikler (yumuşak, hafif boğuk)
      const p = TAU * phase;
      const tone = Math.sin(p) + 0.22 * Math.sin(2 * p + 0.3) + 0.09 * Math.sin(3 * p) + 0.035 * Math.sin(4 * p + 1);
      // nefes gürültüsü: temel ve 2. harmonik etrafında bant geçiren + geniş hava sesi
      const w = rnd() * 2 - 1;
      const nb = bp1.run(w, f, 9).bp * 1.0 + bp2.run(w, f * 2, 7).bp * 0.4 + hp.run(w, 3000, 0.6).hp * 0.025;
      // nota başında "üfleme" (chiff)
      const chiff = chiffF.run(w, 1500, 1.2).bp * Math.exp(-tn / 0.05) * 0.12;
      out[i] += (tone * 0.8 + nb * breath * 1.6 + chiff) * a * gain;
    }
  }
  const gl = Math.cos((pan + 1) * Math.PI / 4), gr = Math.sin((pan + 1) * Math.PI / 4);
  for (let i = 0; i < bus.n; i++) {
    bus.L[i] += out[i] * gl; bus.R[i] += out[i] * gr;
    if (wet) { wet.L[i] += out[i] * wetSend; wet.R[i] += out[i] * wetSend; }
  }
}

// ---------------------------------------------------------------------------
// Rüzgâr ve kum hışırtısı
// ---------------------------------------------------------------------------
function wind(bus, { gain = 0.05, seed = 4, low = 220, high = 950 } = {}) {
  for (const [ch, s] of [['L', seed], ['R', seed + 101]]) {
    const rnd = mulberry32(s);
    const f = new SVF(), f2 = new SVF();
    let brown = 0;
    const p1 = rnd() * TAU, p2 = rnd() * TAU, p3 = rnd() * TAU;
    const buf = bus[ch];
    for (let i = 0; i < bus.n; i++) {
      const t = i / SR;
      const w = rnd() * 2 - 1;
      brown = brown * 0.985 + w * 0.15;
      const gust = 0.55 + 0.25 * Math.sin(TAU * 0.11 * t + p1) + 0.15 * Math.sin(TAU * 0.047 * t + p2) + 0.08 * Math.sin(TAU * 0.29 * t + p3);
      const fc = low + (high - low) * Math.min(1, Math.max(0, gust));
      const y = f.run(brown + w * 0.2, fc, 0.9).bp;
      const y2 = f2.run(w, fc * 2.6, 3.5).bp * 0.15; // ıslık benzeri ince bileşen
      buf[i] += (y + y2) * gain * gust;
    }
  }
}
function sand(bus, { gain = 0.012, seed = 5 } = {}) {
  for (const [ch, s] of [['L', seed], ['R', seed + 77]]) {
    const rnd = mulberry32(s);
    const hp = new SVF(), grainF = new SVF();
    const p1 = rnd() * TAU;
    const buf = bus[ch];
    let grain = 0;
    for (let i = 0; i < bus.n; i++) {
      const t = i / SR;
      const w = rnd() * 2 - 1;
      const gust = Math.max(0, 0.5 + 0.35 * Math.sin(TAU * 0.11 * t + p1) + 0.2 * Math.sin(TAU * 0.37 * t));
      const hiss = hp.run(w, 5200, 0.6).hp * gust * gust;
      if (rnd() < 0.0009 * gust) grain = (rnd() * 0.8 + 0.2);
      grain *= 0.993;
      const g = grainF.run(w * grain, 3800, 1.5).bp;
      buf[i] += (hiss * 0.8 + g * 1.4) * gain;
    }
  }
}

// ---------------------------------------------------------------------------
// Derin ve yumuşak "gümm" (büyük ayak darbesi)
// ---------------------------------------------------------------------------
function thump(bus, t0, { gain = 0.5, wet = null, wetSend = 0.25, seed = 6 } = {}) {
  const rnd = mulberry32(seed);
  const lp = new SVF(), bp = new SVF();
  const i0 = Math.floor(t0 * SR), len = Math.floor(2.4 * SR);
  let ph = 0;
  for (let k = 0; k < len && i0 + k < bus.n; k++) {
    const t = k / SR;
    const f = 34 + 48 * Math.exp(-t * 7);
    ph += f / SR;
    const att = 1 - Math.exp(-t / 0.008);
    const body = Math.sin(TAU * ph) * att * Math.exp(-t / 0.5);
    const w = rnd() * 2 - 1;
    const rumble = lp.run(w, 160, 0.7).lp * Math.exp(-t / 0.22) * att * 1.6;
    const grit = bp.run(w, 1400, 1.2).bp * Math.exp(-Math.max(0, t - 0.03) / 0.35) * smooth((t - 0.02) / 0.03) * 0.12;
    const y = (body * 0.9 + rumble + grit) * gain;
    bus.L[i0 + k] += y; bus.R[i0 + k] += y;
    if (wet) { wet.L[i0 + k] += y * wetSend; wet.R[i0 + k] += y * wetSend; }
  }
}

// ---------------------------------------------------------------------------
// Freeverb tarzı reverb (stereo)
// ---------------------------------------------------------------------------
function reverb(input, { room = 0.86, damp = 0.35, width = 1 } = {}) {
  const scale = SR / 44100;
  const combs = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617];
  const aps = [556, 441, 341, 225];
  const out = { L: new Float32Array(input.n), R: new Float32Array(input.n), n: input.n };
  for (const [ch, spread] of [['L', 0], ['R', 23]]) {
    const cb = combs.map((c) => ({ b: new Float32Array(Math.round((c + spread) * scale)), i: 0, s: 0 }));
    const ab = aps.map((a) => ({ b: new Float32Array(Math.round((a + spread) * scale)), i: 0 }));
    const x = input[ch], y = out[ch];
    for (let n = 0; n < input.n; n++) {
      const inp = x[n] * 0.015;
      let acc = 0;
      for (const c of cb) {
        const o = c.b[c.i];
        c.s = o * (1 - damp) + c.s * damp;
        c.b[c.i] = inp + c.s * room;
        if (++c.i >= c.b.length) c.i = 0;
        acc += o;
      }
      for (const a of ab) {
        const bo = a.b[a.i];
        a.b[a.i] = acc + bo * 0.5;
        if (++a.i >= a.b.length) a.i = 0;
        acc = bo - acc;
      }
      y[n] = acc;
    }
  }
  if (width < 1) {
    for (let n = 0; n < out.n; n++) {
      const m = (out.L[n] + out.R[n]) / 2, s = (out.L[n] - out.R[n]) / 2 * width;
      out.L[n] = m + s; out.R[n] = m - s;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Miks yardımcıları
// ---------------------------------------------------------------------------
function addBus(dst, src, gain = 1) { for (let i = 0; i < dst.n; i++) { dst.L[i] += src.L[i] * gain; dst.R[i] += src.R[i] * gain; } }
function fade(bus, { fadeIn = 0, fadeOut = 0 } = {}) {
  const d = bus.n / SR;
  for (let i = 0; i < bus.n; i++) {
    const t = i / SR;
    let g = 1;
    if (fadeIn > 0) g *= smooth(t / fadeIn);
    if (fadeOut > 0) g *= smooth((d - t) / fadeOut);
    bus.L[i] *= g; bus.R[i] *= g;
  }
}
function highpass(bus, fc = 28) {
  const a = new SVF(), b = new SVF();
  for (let i = 0; i < bus.n; i++) { bus.L[i] = a.run(bus.L[i], fc, 0.7).hp; bus.R[i] = b.run(bus.R[i], fc, 0.7).hp; }
}
function measure(bus) {
  let sum = 0, peak = 0;
  for (let i = 0; i < bus.n; i++) {
    sum += bus.L[i] * bus.L[i] + bus.R[i] * bus.R[i];
    peak = Math.max(peak, Math.abs(bus.L[i]), Math.abs(bus.R[i]));
  }
  return { rmsDb: 10 * Math.log10(sum / (2 * bus.n) + 1e-20), peakDb: 20 * Math.log10(peak + 1e-20) };
}
// Hedef RMS'e ölçekle, sonra yumuşak tepe sınırlayıcı (anlatıcıya yer bırakmak için düşük seviye)
function master(bus, { targetRmsDb = -27, ceilingDb = -4 } = {}) {
  highpass(bus, 25);
  const m = measure(bus);
  const g = dbToGain(targetRmsDb - m.rmsDb);
  const ceil = dbToGain(ceilingDb);
  for (let i = 0; i < bus.n; i++) {
    for (const ch of ['L', 'R']) {
      let x = bus[ch][i] * g;
      const ax = Math.abs(x);
      if (ax > ceil * 0.7) { // yumuşak diz
        const k = ceil * 0.7, over = ax - k, room = ceil - k;
        x = Math.sign(x) * (k + room * Math.tanh(over / room));
      }
      bus[ch][i] = x;
    }
  }
  return bus;
}

function writeWav(path, bus) {
  const n = bus.n, data = Buffer.alloc(44 + n * 4);
  data.write('RIFF', 0); data.writeUInt32LE(36 + n * 4, 4); data.write('WAVE', 8);
  data.write('fmt ', 12); data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(2, 22);
  data.writeUInt32LE(SR, 24); data.writeUInt32LE(SR * 4, 28); data.writeUInt16LE(4, 32); data.writeUInt16LE(16, 34);
  data.write('data', 36); data.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) {
    data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, bus.L[i])) * 32767), 44 + i * 4);
    data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, bus.R[i])) * 32767), 46 + i * 4);
  }
  fs.writeFileSync(path, data);
}

// Hicaz (Re karar) dizisi: Re, Mi♭(+), Fa#(−), Sol, La, Si♭, Do, Re
// Türk müziği icrasındaki koma farklarına yakın küçük sent düzeltmeleri
const HICAZ_RE = {
  D4: { m: 62 }, Eb4: { m: 63, cents: 18 }, Fs4: { m: 66, cents: -14 }, G4: { m: 67 },
  A4: { m: 69 }, Bb4: { m: 70, cents: 8 }, C5: { m: 72 }, D5: { m: 74 }, Eb5: { m: 75, cents: 18 }, Fs5: { m: 78, cents: -14 }, G5: { m: 79 }, A5: { m: 81 },
  A3n: { m: 57 }, C4: { m: 60 }, Bb3n: { m: 58 },
  D3: { m: 50 }, A3: { m: 57 }, D2: { m: 38 }, A2: { m: 45 }, G3: { m: 55 }, Bb3: { m: 58 }, G2: { m: 43 }, Fs3: { m: 54 },
};

module.exports = { SR, createBus, drone, pad, ney, wind, sand, thump, reverb, addBus, fade, measure, master, writeWav, mtof, HICAZ_RE };

// ---------------------------------------------------------------------------
// Ek sentezler (hicret videosu için eklendi; tekrar kullanılabilir)
// ---------------------------------------------------------------------------
// Zarf: [[t, değer], ...] noktaları arasında yumuşak geçiş
function envelope(points) {
  return (t) => {
    if (t <= points[0][0]) return points[0][1];
    for (let i = 0; i < points.length - 1; i++) {
      const [t0, v0] = points[i], [t1, v1] = points[i + 1];
      if (t <= t1) return v0 + (v1 - v0) * smooth((t - t0) / (t1 - t0 || 1));
    }
    return points[points.length - 1][1];
  };
}
// Bir bus'ı zarfla çarparak hedefe ekle
function addWithEnv(dst, src, env, gain = 1) {
  for (let i = 0; i < dst.n; i++) { const g = env(i / SR) * gain; dst.L[i] += src.L[i] * g; dst.R[i] += src.R[i] * g; }
}
// Telli (ud/kanun benzeri) Karplus-Strong. notes: [{t, m, cents?, vel?, pan?}]
function pluck(bus, notes, { gain = 0.12, decay = 0.996, bright = 0.5, wet = null, wetSend = 0.4, seed = 21 } = {}) {
  const rnd = mulberry32(seed);
  for (const nt of notes) {
    const f = mtof(nt.m + (nt.cents || 0) / 100);
    const N = Math.max(2, Math.round(SR / f));
    const buf = new Float32Array(N);
    for (let i = 0; i < N; i++) buf[i] = (rnd() * 2 - 1);
    // ilk yumuşatma (parlaklık)
    for (let k = 0; k < 2; k++) for (let i = 1; i < N; i++) buf[i] = buf[i] * bright + buf[i - 1] * (1 - bright);
    const i0 = Math.floor(nt.t * SR), len = Math.min(bus.n - i0, Math.floor(3.5 * SR));
    const pan = nt.pan ?? 0, gl = Math.cos((pan + 1) * Math.PI / 4), gr = Math.sin((pan + 1) * Math.PI / 4);
    const g = gain * (nt.vel ?? 1);
    let idx = 0, prev = 0;
    for (let k = 0; k < len; k++) {
      const cur = buf[idx];
      const nxt = buf[(idx + 1) % N];
      buf[idx] = decay * 0.5 * (cur + nxt);
      idx = (idx + 1) % N;
      const y = (cur * 0.8 + prev * 0.2) * g * Math.min(1, k / 30);
      prev = cur;
      bus.L[i0 + k] += y * gl; bus.R[i0 + k] += y * gr;
      if (wet) { wet.L[i0 + k] += y * wetSend; wet.R[i0 + k] += y * wetSend; }
    }
  }
}
// Bendir/def benzeri vurmalı: hits [{t, type:'dum'|'tek', vel}]
function frameDrum(bus, hits, { gain = 0.3, wet = null, wetSend = 0.2, seed = 22 } = {}) {
  const rnd = mulberry32(seed);
  for (const h of hits) {
    const i0 = Math.floor(h.t * SR), len = Math.min(bus.n - i0, Math.floor(1.2 * SR));
    if (len <= 0) continue;
    const bp = new SVF(); let ph = 0;
    const dum = h.type !== 'tek';
    for (let k = 0; k < len; k++) {
      const t = k / SR;
      const f = dum ? 62 + 60 * Math.exp(-t * 30) : 190 + 120 * Math.exp(-t * 40);
      ph += f / SR;
      const body = Math.sin(TAU * ph) * Math.exp(-t / (dum ? 0.32 : 0.09));
      const w = rnd() * 2 - 1;
      const skin = bp.run(w, dum ? 900 : 2400, 1.0).bp * Math.exp(-t / (dum ? 0.03 : 0.04)) * (dum ? 0.5 : 0.9);
      const y = (body * (dum ? 1 : 0.4) + skin) * gain * (h.vel ?? 1) * Math.min(1, k / 20);
      bus.L[i0 + k] += y; bus.R[i0 + k] += y * 0.92;
      if (wet) { wet.L[i0 + k] += y * wetSend; wet.R[i0 + k] += y * wetSend; }
    }
  }
}
// At nalı (taş zeminde yürüyüş, 4 vuruş). loud(t): 0..1 uzaklık/ses zarfı. Uzaktayken alçak geçiren daha kapalı.
function hooves(bus, t0, t1, loud, { gain = 0.25, rate = 1.7, horses = 3, seed = 23 } = {}) {
  const rnd = mulberry32(seed);
  for (let hz = 0; hz < horses; hz++) {
    const off = rnd() * 0.6, r = rate * (0.92 + 0.16 * rnd());
    const pan = (rnd() * 2 - 1) * 0.5;
    for (let beat = 0; ; beat++) {
      const t = t0 + off + beat / (r * 4) + (beat % 2 ? 0.03 : 0) + rnd() * 0.012;
      if (t > t1) break;
      const L = loud(t); if (L < 0.01) continue;
      const i0 = Math.floor(t * SR), len = Math.min(bus.n - i0, Math.floor(0.25 * SR));
      const bp = new SVF(), lp = new SVF(); let ph = 0;
      const tone = 900 + 700 * rnd(), cutoff = 600 + 4000 * L;
      for (let k = 0; k < len; k++) {
        const tt = k / SR;
        ph += (140 + 60 * Math.exp(-tt * 50)) / SR;
        const w = rnd() * 2 - 1;
        let y = bp.run(w, tone, 3).bp * Math.exp(-tt / 0.018) * 1.4 + Math.sin(TAU * ph) * Math.exp(-tt / 0.04) * 0.5;
        y = lp.run(y, cutoff, 0.7).lp * gain * L * (beat % 4 === 0 ? 1 : 0.8);
        bus.L[i0 + k] += y * Math.cos((pan + 1) * Math.PI / 4); bus.R[i0 + k] += y * Math.sin((pan + 1) * Math.PI / 4);
      }
    }
  }
}
// Ateş/meşale çıtırtısı
function crackle(bus, t0, t1, { gain = 0.05, density = 18, seed = 24 } = {}) {
  const rnd = mulberry32(seed);
  const lp = new SVF();
  const i0 = Math.floor(t0 * SR), i1 = Math.min(bus.n, Math.floor(t1 * SR));
  let pop = 0;
  for (let i = i0; i < i1; i++) {
    const w = rnd() * 2 - 1;
    if (rnd() < density / SR) pop = 0.4 + 0.6 * rnd();
    pop *= 0.985;
    const roar = lp.run(w, 300, 0.7).lp * 0.35;
    const y = (w * pop * 0.8 + roar) * gain;
    bus.L[i] += y; bus.R[i] += y * (0.8 + 0.2 * rnd());
  }
}
// Cırcır böceği (gece ambiyansı)
function crickets(bus, t0, t1, { gain = 0.012, seed = 25 } = {}) {
  const rnd = mulberry32(seed);
  for (let c = 0; c < 3; c++) {
    const f = 4200 + rnd() * 1200, pan = rnd() * 2 - 1, period = 0.9 + rnd() * 0.7, ph0 = rnd();
    for (let i = Math.floor(t0 * SR); i < Math.min(bus.n, t1 * SR); i++) {
      const t = i / SR;
      const cyc = ((t / period + ph0) % 1);
      const chirp = cyc < 0.25 ? Math.max(0, Math.sin(TAU * 32 * t)) : 0;
      const y = Math.sin(TAU * f * t) * chirp * gain * (0.6 + 0.4 * Math.sin(t * 0.3 + c));
      bus.L[i] += y * (1 - pan) * 0.5; bus.R[i] += y * (1 + pan) * 0.5;
    }
  }
}
// Kapı gıcırtısı (yumuşak, kısa)
function creak(bus, t0, dur = 1.6, { gain = 0.04, seed = 26 } = {}) {
  const rnd = mulberry32(seed);
  const bp = new SVF(); let ph = 0;
  for (let k = 0; k < dur * SR; k++) {
    const i = Math.floor(t0 * SR) + k; if (i >= bus.n) break;
    const t = k / SR;
    const f = 180 + 120 * Math.sin(t * 2.1) + 30 * Math.sin(t * 13);
    ph += f / SR;
    const saw = 2 * (ph % 1) - 1;
    const jit = rnd() < 0.002 ? 1 : 0;
    const y = bp.run(saw + jit, 1200 + 600 * Math.sin(t * 3), 4).bp * smooth(t / 0.2) * smooth((dur - t) / 0.4) * gain;
    bus.L[i] += y; bus.R[i] += y;
  }
}
// Tremololu, gergin alçak ses kümesi (gerilim)
function tensionCluster(bus, t0, t1, notes, { gain = 0.04, trem = 6, seed = 27 } = {}) {
  const table = makeTable(10, 3);
  const rnd = mulberry32(seed);
  for (const m of notes) {
    const f = mtof(m); let pL = rnd(), pR = rnd();
    for (let i = Math.floor(t0 * SR); i < Math.min(bus.n, t1 * SR); i++) {
      const t = i / SR;
      pL += f * 1.002 / SR; pL %= 1; pR += f * 0.998 / SR; pR %= 1;
      const env = smooth((t - t0) / 2) * smooth((t1 - t) / 2);
      const tr = 0.65 + 0.35 * Math.sin(TAU * trem * t + m);
      bus.L[i] += tableRead(table, pL) * gain * env * tr; bus.R[i] += tableRead(table, pR) * gain * env * tr;
    }
  }
}
module.exports.envelope = envelope;
module.exports.addWithEnv = addWithEnv;
module.exports.pluck = pluck;
module.exports.frameDrum = frameDrum;
module.exports.hooves = hooves;
module.exports.crackle = crackle;
module.exports.crickets = crickets;
module.exports.creak = creak;
module.exports.tensionCluster = tensionCluster;
