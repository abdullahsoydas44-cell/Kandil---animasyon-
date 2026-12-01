// "Karakter denemesi" videosunun fon müziği ve efektleri.
// Kullanım: node ses/karakter-deneme-muzik.cjs [çıktı.wav]
// Zamanlamalar sahneyle ortak dosyadan okunur: src/karakter-zamanlama.json
const path = require('path');
const S = require('./sesMotoru.cjs');
const Z = require('../src/karakter-zamanlama.json');

const out = process.argv[2] || path.join(__dirname, '..', 'videolar', 'karakter-deneme-muzik.wav');
const D = Z.sure;
const N = S.HICAZ_RE;
const n = (name, t, dur, vel = 1) => ({ ...N[name], t, dur, vel });

// --- Müzik ---------------------------------------------------------------
const music = S.createBus(D);
const wet = S.createBus(D);

// Alt drone: Re ve La (karar ve beşli)
S.drone(music, { notes: [N.D2.m, N.A2.m], gain: 0.05 });

// Pad: Hicaz rengi için Re (majör üçlü Fa#) ve Sol minör arasında yavaş gidip gelme
S.pad(music, [
  { t: 0.0, dur: 7.2, notes: [N.D3.m, N.A3.m, 62, 66] },
  { t: 7.0, dur: 4.2, notes: [N.G3.m, N.Bb3.m, 62] },
  { t: 11.0, dur: 3.2, notes: [N.D3.m, N.A3.m, 66] },
  { t: 14.0, dur: 3.6, notes: [N.G2.m, N.G3.m, N.Bb3.m, 62] },
  { t: Z.devAdimInis - 0.1, dur: D - Z.devAdimInis, notes: [N.D3.m, N.A3.m, 62, 66] },
], { gain: 0.045, cutoff: 850 });

// Ney melodisi (Hicaz): La'dan Re'ye inen hüzünlü cümleler, son cümlede yükseliş
const phrases = [
  [n('A4', 2.2, 1.6), n('Bb4', 3.8, 0.5, 0.95), n('A4', 4.3, 1.1), n('G4', 5.4, 0.45, 0.9), n('Fs4', 5.85, 1.3)],
  [n('G4', 7.8, 0.7, 0.9), n('Fs4', 8.5, 0.5), n('Eb4', 9.0, 1.2), n('Fs4', 10.2, 0.45, 0.85), n('Eb4', 10.65, 0.45, 0.9), n('D4', 11.1, 2.1)],
  [n('D4', 14.2, 0.9, 0.85), n('Eb4', 15.1, 0.6, 0.9), n('Fs4', 15.7, 0.7), n('G4', 16.4, 0.8), n('A4', 17.2, 1.4, 1.05),
   n('Bb4', 18.6, 0.5, 0.95), n('A4', 19.1, 0.9, 0.9)],
];
S.ney(music, phrases, { gain: 0.15, wet, wetSend: 0.9, breath: 0.24 });

// reverb (geniş, sıcak bir mekân)
const padWet = S.createBus(D); S.addBus(padWet, music, 0.25); S.addBus(padWet, wet, 1);
const rev = S.reverb(padWet, { room: 0.88, damp: 0.4 });
S.addBus(music, rev, 1.0);
S.fade(music, { fadeIn: 4.0, fadeOut: 3.5 });

// --- Efektler -----------------------------------------------------------
const sfx = S.createBus(D);
const sfxWet = S.createBus(D);
S.wind(sfx, { gain: 0.07 });
S.sand(sfx, { gain: 0.010 });
S.thump(sfx, Z.devAdimInis, { gain: 0.55, wet: sfxWet, wetSend: 0.6 });
S.addBus(sfx, S.reverb(sfxWet, { room: 0.8, damp: 0.5 }), 1);
S.fade(sfx, { fadeIn: 1.5, fadeOut: 2.0 });

// --- Miks: müzik ön planda ama alçak; anlatıcıya yer kalacak seviye --------------
const mix = S.createBus(D);
S.addBus(mix, music, 1.0);
S.addBus(mix, sfx, 0.55);
S.master(mix, { targetRmsDb: -27, ceilingDb: -6 });
const m = S.measure(mix);
S.writeWav(out, mix);
console.log(`WAV: ${out}  RMS ${m.rmsDb.toFixed(1)} dBFS, tepe ${m.peakDb.toFixed(1)} dBFS`);
