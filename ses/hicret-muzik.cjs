// HİCRET ders videosu: özgün fon müziği + ortam sesleri (tamamen kodla sentez).
// Kullanım: node ses/hicret-muzik.cjs [çıktı.wav]
// Bölüm zamanları src/hicret/zaman-cizelgesi.json'dan okunur; sahne süresi değişirse bölüm içi
// zamanlar orantılı olarak uzar/kısalır. Müzik anlatıcıya yer bırakacak kadar alçak tutulur.
const path = require('path');
const fs = require('fs');
const S = require('./sesMotoru.cjs');

const ROOT = path.join(__dirname, '..');
const TL = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/hicret/zaman-cizelgesi.json'), 'utf8'));
const DEF = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/hicret/sahneler.json'), 'utf8'));
const out = process.argv[2] || path.join(ROOT, 'videolar/hicret-muzik.wav');
const D = TL.toplamSure;
const N = S.HICAZ_RE;

// sahne içi göreli zaman (nominal süreye göre) → mutlak zaman
const SC = Object.fromEntries(TL.sahneler.map((s) => [s.id, s]));
const NOM = Object.fromEntries(DEF.sahneler.map((s) => [s.id, s.sure]));
const at = (id, x) => SC[id].baslangic + x * (SC[id].sure / NOM[id]);
const st = (id) => SC[id].baslangic, en = (id) => SC[id].bitis;
// nota yardımcıları
const n = (id, name, x, dur, vel = 1) => ({ ...(N[name] || { m: name }), t: at(id, x), dur: dur * (SC[id].sure / NOM[id]), vel });
const ch = (id, x0, x1, notes) => ({ t: at(id, x0), dur: at(id, x1) - at(id, x0), notes });
const M = (name) => N[name].m;

const music = S.createBus(D), wet = S.createBus(D), sfx = S.createBus(D), sfxWet = S.createBus(D);

// ---------------------------------------------------------------- DRONE
{
  const b = S.createBus(D);
  S.drone(b, { notes: [M('D2'), M('A2')], gain: 0.05 });
  S.addWithEnv(music, b, S.envelope([
    [0, 0.7], [st('s2'), 0.8], [st('s4'), 1.1], [en('s4'), 1.0], [st('s5'), 0.6], [st('s6'), 0.55], [at('s6', 18), 0.8],
    [st('s7'), 0.8], [st('s8'), 0.6], [st('s9'), 0.75], [D, 0.6]]));
}
// ---------------------------------------------------------------- PAD (akorlar)
const Dm = [M('D3'), M('A3'), 62], Dmaj = [M('D3'), M('A3'), 62, 66], Gm = [M('G3'), M('Bb3'), 62], Cm = [60, 63, 67];
const DmajB = [50, 54, 57, 62], Gmaj = [55, 59, 62, 67];
S.pad(music, [
  ch('s1', 0, 15, Dm),
  ch('s2', 0, 6, Gm), ch('s2', 6, 11, Dmaj), ch('s2', 11, 15, Cm), ch('s2', 15, 20, Dmaj),
  ch('s3', 0, 5, Dmaj), ch('s3', 5, 10, Gm), ch('s3', 10, 15, Dmaj), ch('s3', 15, 20, Gm),
  ch('s5', 0, 20, [M('D3'), M('A3')]),
  ch('s6', 13, 18, [62, 69]), ch('s6', 18.5, 25, Dmaj),
  ch('s7', 0, 5, Dmaj), ch('s7', 5, 10, Gm), ch('s7', 10, 15, Dmaj), ch('s7', 15, 20, Gm),
  ch('s8', 0, 3, DmajB), ch('s8', 3, 6, Gmaj), ch('s8', 6, 9, DmajB), ch('s8', 9, 12, Gmaj), ch('s8', 12, 15.5, DmajB),
  ch('s8', 15.5, 18.5, Gmaj), ch('s8', 18.5, 25, DmajB),
  ch('s9', 0, 15, Dmaj),
], { gain: 0.042, cutoff: 900, attack: 2.4, release: 2.6 });
// gerilim kümesi (Re–Mi♭ yarım ses sürtüşmesi)
S.tensionCluster(music, st('s4') - 0.5, en('s4') + 0.8, [M('D2') + 12, M('D2') + 13, M('A2')], { gain: 0.03, trem: 5.5 });
S.tensionCluster(music, st('s6') + 1, at('s6', 18.5), [M('D2'), M('D2') + 13], { gain: 0.022, trem: 3.2, seed: 31 });

// ---------------------------------------------------------------- NEY
const phrases = [
  // 1 açılış: sakin
  [n('s1', 'A4', 3.0, 2.0), n('s1', 'Bb4', 5.0, 0.6, 0.9), n('s1', 'A4', 5.6, 1.2), n('s1', 'G4', 6.8, 0.6, 0.9), n('s1', 'Fs4', 7.4, 1.6), n('s1', 'G4', 9.2, 0.5, 0.85), n('s1', 'A4', 9.7, 2.6)],
  // 2 hüzün
  [n('s2', 'D5', 1.0, 1.4, 0.9), n('s2', 'C5', 2.4, 0.6, 0.85), n('s2', 'Bb4', 3.0, 1.2), n('s2', 'A4', 4.2, 0.6, 0.9), n('s2', 'G4', 4.8, 1.6)],
  [n('s2', 'A4', 7.2, 0.8, 0.9), n('s2', 'Bb4', 8.0, 0.6), n('s2', 'A4', 8.6, 0.6, 0.9), n('s2', 'G4', 9.2, 0.6, 0.85), n('s2', 'Fs4', 9.8, 0.7), n('s2', 'Eb4', 10.5, 1.6)],
  [n('s2', 'Fs4', 13.0, 0.8, 0.85), n('s2', 'G4', 13.8, 0.6), n('s2', 'Fs4', 14.4, 0.6, 0.9), n('s2', 'Eb4', 15.0, 0.8), n('s2', 'D4', 15.8, 3.0)],
  // 3 yol
  [n('s3', 'A4', 3.0, 1.0), n('s3', 'Bb4', 4.0, 0.5), n('s3', 'C5', 4.5, 0.5), n('s3', 'D5', 5.0, 1.6), n('s3', 'C5', 6.8, 0.5, 0.9), n('s3', 'Bb4', 7.3, 0.5, 0.9), n('s3', 'A4', 7.8, 1.8)],
  [n('s3', 'G4', 11.0, 0.8, 0.9), n('s3', 'A4', 11.8, 0.6), n('s3', 'Bb4', 12.4, 0.6), n('s3', 'A4', 13.0, 0.6, 0.9), n('s3', 'G4', 13.6, 0.6, 0.9), n('s3', 'Fs4', 14.2, 1.0), n('s3', 'G4', 15.2, 0.6, 0.9), n('s3', 'A4', 15.8, 2.5)],
  // 4 gerilim: kısa, gergin motifler
  [n('s4', 'Eb5', 4.0, 0.4, 0.75), n('s4', 'D5', 4.4, 1.4, 0.8)],
  [n('s4', 'Fs4', 9.0, 0.3, 0.8), n('s4', 'G4', 9.3, 0.3, 0.8), n('s4', 'Fs4', 9.6, 0.3, 0.8), n('s4', 'Eb4', 9.9, 1.6, 0.85)],
  [n('s4', 'A4', 14.5, 0.4, 0.8), n('s4', 'Bb4', 14.9, 2.4, 0.85)],
  // 5 gece: seyrek
  [n('s5', 'D5', 2.5, 2.5, 0.7)],
  [n('s5', 'C5', 6.5, 0.6, 0.75), n('s5', 'Bb4', 7.1, 0.6, 0.75), n('s5', 'A4', 7.7, 2.6, 0.8)],
  [n('s5', 'A4', 13.0, 1.0, 0.75), n('s5', 'G4', 14.0, 0.6, 0.75), n('s5', 'Fs4', 14.6, 0.6, 0.8), n('s5', 'Eb4', 15.2, 0.6, 0.8), n('s5', 'D4', 15.8, 3.0, 0.8)],
  // 6 sessizlik: yalnızca takipçiler gittikten sonra rahatlama cümlesi
  [n('s6', 'A4', 19.5, 1.5, 0.7), n('s6', 'G4', 21.0, 0.6, 0.7), n('s6', 'Fs4', 21.6, 0.6, 0.75), n('s6', 'G4', 22.2, 2.5, 0.75)],
  // 7 zorlu yolculuk
  [n('s7', 'D4', 1.5, 1.0), n('s7', 'Eb4', 2.5, 0.5), n('s7', 'Fs4', 3.0, 0.5), n('s7', 'G4', 3.5, 1.0), n('s7', 'A4', 4.5, 1.5), n('s7', 'Bb4', 6.2, 0.5, 0.9), n('s7', 'A4', 6.7, 0.5, 0.9), n('s7', 'G4', 7.2, 0.5, 0.9), n('s7', 'Fs4', 7.7, 1.5)],
  [n('s7', 'A4', 10.0, 0.8), n('s7', 'C5', 10.8, 0.6), n('s7', 'Bb4', 11.4, 0.6, 0.9), n('s7', 'A4', 12.0, 0.6, 0.9), n('s7', 'G4', 12.6, 0.6, 0.9), n('s7', 'Fs4', 13.2, 0.6), n('s7', 'G4', 13.8, 0.6, 0.9), n('s7', 'A4', 14.4, 2.5)],
  [n('s7', 'D5', 17.5, 1.8, 0.85)],
  // 8 sevinç: yüksek ve hareketli
  [n('s8', 'D5', 1.0, 0.6), n('s8', 'Eb5', 1.6, 0.4), n('s8', 'D5', 2.0, 0.4), n('s8', 'C5', 2.4, 0.4), n('s8', 'D5', 2.8, 1.4), n('s8', 'A4', 4.5, 0.5), n('s8', 'Bb4', 5.0, 0.5), n('s8', 'C5', 5.5, 0.5), n('s8', 'D5', 6.0, 1.6)],
  [n('s8', 'D5', 8.5, 0.4), n('s8', 'Eb5', 8.9, 0.4), n('s8', 'Fs5', 9.3, 0.6), n('s8', 'G5', 9.9, 1.4), n('s8', 'Fs5', 11.5, 0.5), n('s8', 'Eb5', 12.0, 0.5), n('s8', 'D5', 12.5, 1.5)],
  [n('s8', 'A4', 15.0, 0.6), n('s8', 'D5', 15.6, 0.6), n('s8', 'Fs5', 16.2, 0.6), n('s8', 'G5', 16.8, 0.5), n('s8', 'Fs5', 17.3, 0.5), n('s8', 'Eb5', 17.8, 0.5), n('s8', 'D5', 18.3, 2.0)],
  [n('s8', 'A4', 21.0, 0.6), n('s8', 'Bb4', 21.6, 0.4), n('s8', 'A4', 22.0, 0.4), n('s8', 'D5', 22.4, 2.4)],
  // 9 kapanış: Re'ye iniş
  [n('s9', 'A4', 1.5, 1.6, 0.85), n('s9', 'Bb4', 3.1, 0.5, 0.8), n('s9', 'A4', 3.6, 0.8, 0.85), n('s9', 'G4', 4.4, 0.6, 0.8), n('s9', 'Fs4', 5.0, 1.2, 0.85), n('s9', 'G4', 6.5, 0.5, 0.8), n('s9', 'Fs4', 7.0, 0.5, 0.8), n('s9', 'Eb4', 7.5, 0.8, 0.85), n('s9', 'D4', 8.3, 3.8, 0.85)],
];
S.ney(music, phrases, { gain: 0.14, wet, wetSend: 0.85, breath: 0.22 });

// ---------------------------------------------------------------- TELLİ (ud/kanun benzeri arpejler)
{
  const notes = [];
  const arp = (id, x0, x1, step, seq, vel = 0.7, oct = 0) => {
    let k = 0;
    for (let x = x0; x < x1; x += step, k++) notes.push({ t: at(id, x), m: seq[k % seq.length] + oct, vel: vel * (k % 4 === 0 ? 1 : 0.75), pan: ((k % 3) - 1) * 0.3 });
  };
  const DH = [62, 66, 69, 74, 69, 66], GH = [55, 62, 67, 70, 67, 62];
  arp('s3', 2, 5, 0.36, DH, 0.55); arp('s3', 5, 10, 0.36, GH, 0.55); arp('s3', 10, 15, 0.36, DH, 0.55); arp('s3', 15, 19.4, 0.36, GH, 0.5);
  arp('s7', 1, 5, 0.33, DH, 0.6); arp('s7', 5, 10, 0.33, GH, 0.6); arp('s7', 10, 15, 0.33, DH, 0.6); arp('s7', 15, 19.4, 0.33, GH, 0.55);
  const DB = [62, 66, 69, 74, 78, 74, 69, 66], GB = [55, 59, 62, 67, 71, 67, 62, 59];
  for (let i = 0; i < 8; i++) arp('s8', i * 3, i * 3 + 3, 0.19, i % 2 ? GB : DB, 0.5);
  notes.push({ t: at('s9', 8.3), m: 50, vel: 0.8 }, { t: at('s9', 8.35), m: 57, vel: 0.7 }, { t: at('s9', 8.4), m: 62, vel: 0.7 }, { t: at('s9', 8.45), m: 66, vel: 0.6 });
  S.pluck(music, notes, { gain: 0.07, bright: 0.45, wet, wetSend: 0.35 });
}
// ---------------------------------------------------------------- VURMALI
{
  const hits = [];
  const rhythm = (id, x0, x1, beat, pattern, vel) => {
    let k = 0;
    for (let x = x0; x < x1; x += beat, k++) { const p = pattern[k % pattern.length]; if (p) hits.push({ t: at(id, x), type: p === 'D' ? 'dum' : 'tek', vel: vel * (p === 'D' ? 1 : 0.6) }); }
  };
  rhythm('s3', 1.5, 19.3, 0.714, ['D', 0, 0, 'T', 'D', 0, 'T', 0], 0.55);
  // gerilim: kalp atışı
  for (let x = 1; x < 19.5; x += 0.95) { hits.push({ t: at('s4', x), type: 'dum', vel: 0.55 }, { t: at('s4', x + 0.24), type: 'dum', vel: 0.35 }); }
  for (let x = 2; x < 17; x += 1.25) { hits.push({ t: at('s6', x), type: 'dum', vel: 0.25 }, { t: at('s6', x + 0.26), type: 'dum', vel: 0.15 }); }
  rhythm('s7', 0.8, 19.3, 0.652, ['D', 0, 'T', 0, 'D', 'D', 'T', 0], 0.55);
  rhythm('s8', 0.5, 24.0, 0.6, ['D', 'T', 'T', 'D', 'T', 0, 'D', 'T'], 0.5);
  S.frameDrum(music, hits, { gain: 0.26, wet, wetSend: 0.25 });
}

// ---------------------------------------------------------------- REVERB + müzik fade
{
  const send = S.createBus(D); S.addBus(send, music, 0.18); S.addBus(send, wet, 1);
  const rev = S.reverb(send, { room: 0.88, damp: 0.4 });
  S.addBus(music, rev, 1.0);
  S.fade(music, { fadeIn: 3.0, fadeOut: 4.0 });
}

// ---------------------------------------------------------------- ORTAM SESLERİ
{
  const w = S.createBus(D); S.wind(w, { gain: 0.07 });
  S.addWithEnv(sfx, w, S.envelope([[0, 0.45], [st('s2'), 0.55], [st('s3') + 9, 0.55], [st('s4'), 0.06], [en('s4'), 0.06], [st('s5'), 0.3], [at('s5', 12), 0.6], [st('s6'), 0.65],
    [st('s7'), 0.9], [st('s8'), 0.35], [st('s9'), 0.3], [D, 0.25]]));
  const sd = S.createBus(D); S.sand(sd, { gain: 0.012 });
  S.addWithEnv(sfx, sd, S.envelope([[0, 0.2], [st('s3'), 0.5], [st('s4'), 0.0], [en('s4'), 0.0], [at('s5', 12), 0.5], [st('s6'), 0.35], [st('s7'), 1.1], [st('s8'), 0.2], [D, 0.15]]));
  S.crickets(sfx, 0, en('s1') + 0.5, { gain: 0.006 });
  S.crickets(sfx, st('s5'), en('s6'), { gain: 0.007, seed: 41 });
  S.crickets(sfx, st('s9') + 3, D, { gain: 0.006, seed: 42 });
  S.crackle(sfx, st('s4') - 0.5, en('s4') + 0.8, { gain: 0.05 });
  S.crackle(sfx, st('s6') + 3, at('s6', 21), { gain: 0.018, density: 9, seed: 43 });
  S.creak(sfx, at('s5', 5.7), 1.8, { gain: 0.035 });
  // at nalı: yaklaşır, durur, uzaklaşır
  const loud = S.envelope([[st('s6'), 0.12], [at('s6', 12.8), 1.0], [at('s6', 13.0), 0], [at('s6', 18.3), 0], [at('s6', 18.5), 0.9], [en('s6'), 0.05]]);
  S.hooves(sfx, st('s6'), at('s6', 13.0), loud, { gain: 0.16, rate: 1.6 });
  S.hooves(sfx, at('s6', 18.4), en('s6') + 0.5, loud, { gain: 0.16, rate: 1.75, seed: 44 });
  // atların durduğu sessiz anda hafif kum/taş kıpırtısı yok; yalnızca rüzgâr
  S.addBus(sfx, S.reverb(sfxWet, { room: 0.7, damp: 0.5 }), 1);
  S.fade(sfx, { fadeIn: 1.5, fadeOut: 3.0 });
}

// ---------------------------------------------------------------- MİKS
const mix = S.createBus(D);
S.addBus(mix, music, 1.0);
S.addBus(mix, sfx, 0.6);
S.master(mix, { targetRmsDb: -27, ceilingDb: -6 });
const m = S.measure(mix);
S.writeWav(out, mix);
console.log(`WAV: ${out}  ${D} sn  RMS ${m.rmsDb.toFixed(1)} dBFS, tepe ${m.peakDb.toFixed(1)} dBFS`);
