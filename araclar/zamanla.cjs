// Sahne tanımlarından (src/hicret/sahneler.json) zaman çizelgesi, altyazı (SRT) ve anlatım metni üretir.
//
//   node araclar/zamanla.cjs
//
// Bir sahnenin "ses" alanına anlatım MP3'ü yazılmışsa (ör. "ses/anlatim/s2.mp3"), ffprobe ile süresi okunur ve
// sahne süresi = max(tanımlı süre, ses süresi + sesPayi) yapılır; altyazılar sesin içine orantılı yerleştirilir.
// Çıktılar:
//   src/hicret/zaman-cizelgesi.json   (render ve müzik bunu okur)
//   videolar/hicret.srt
//   videolar/hicret-anlatim.txt
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const def = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/hicret/sahneler.json'), 'utf8'));

function audioDuration(p) {
  const out = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', path.resolve(ROOT, p)]);
  return parseFloat(String(out).trim());
}

let t = 0;
const scenes = [];
for (const s of def.sahneler) {
  let dur = s.sure;
  let speech = null; // [başlangıç, bitiş] sahne içi
  if (s.ses) {
    const d = audioDuration(s.ses);
    const lead = def.altyaziGiris;
    dur = Math.max(dur, d + lead + def.sesPayi);
    speech = [lead, lead + d];
  }
  // altyazı: cümleler, karakter sayısına (+ duraklama payı) göre orantılı süre alır
  const [a, b] = speech || [def.altyaziGiris, dur - def.altyaziCikis];
  const w = s.anlatim.map((c) => c.length + 14);
  const tot = w.reduce((x, y) => x + y, 0);
  const gap = 0.18;
  let c = a;
  const cues = s.anlatim.map((text, i) => {
    const len = (b - a) * (w[i] / tot);
    const cue = { text, start: +(c).toFixed(3), end: +(c + len - gap).toFixed(3), cps: +(text.length / (len - gap)).toFixed(1) };
    c += len;
    return cue;
  });
  scenes.push({ ...s, sure: +dur.toFixed(3), baslangic: +t.toFixed(3), bitis: +(t + dur).toFixed(3), altyazi: cues });
  t += dur;
}
const out = {
  fps: def.fps, genislik: def.genislik, yukseklik: def.yukseklik, gecisSuresi: def.gecisSuresi,
  toplamSure: +t.toFixed(3), toplamKare: Math.round(t * def.fps), sahneler: scenes,
};
fs.writeFileSync(path.join(ROOT, 'src/hicret/zaman-cizelgesi.json'), JSON.stringify(out, null, 2));

// SRT
const ts = (x) => {
  const ms = Math.round(x * 1000), h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, s = Math.floor(ms / 1000) % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`;
};
let n = 1, srt = '';
for (const s of scenes) for (const cue of s.altyazi) srt += `${n++}\n${ts(s.baslangic + cue.start)} --> ${ts(s.baslangic + cue.end)}\n${cue.text}\n\n`;
fs.mkdirSync(path.join(ROOT, 'videolar'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'videolar/hicret.srt'), srt);

// Düz metin
const mmss = (x) => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, '0')}`;
let txt = 'HİCRET: Bir Yolculuk, Bir Başlangıç\nOrtaokul Din Kültürü – ders videosu anlatım metni\n\n';
scenes.forEach((s, i) => {
  txt += `${i + 1}. ${s.baslik}  (${mmss(s.baslangic)}–${mmss(s.bitis)})\n${s.anlatim.join(' ')}\n\n`;
});
fs.writeFileSync(path.join(ROOT, 'videolar/hicret-anlatim.txt'), txt);

console.log(`Toplam ${out.toplamSure} sn, ${out.toplamKare} kare`);
for (const s of scenes) console.log(`${s.id} ${mmss(s.baslangic)}-${mmss(s.bitis)} ${s.baslik}  max cps ${Math.max(...s.altyazi.map((c) => c.cps))}`);
