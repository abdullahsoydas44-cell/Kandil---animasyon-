// HİCRET videosunu baştan sona üretir:
//   1) zaman çizelgesi + SRT + TXT (araclar/zamanla.cjs)
//   2) müzik WAV (ses/hicret-muzik.cjs)
//   3) parçalı, paralel kare render (render.cjs) → output/hicret/parca-XX.mp4
//   4) parçaları birleştir, GitHub 100 MB sınırı için CRF 20 ile yeniden kodla + AAC ses → videolar/hicret.mp4
//   5) her sahneden bir ekran görüntüsü → output/hicret/kareler/
// Kullanım: node araclar/hicret-render.cjs [--isci=3] [--parca=s6]   (--parca: yalnızca o sahnenin parçalarını yeniden üret)
const fs = require('fs');
const path = require('path');
const { spawn, execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '..');
const args = Object.fromEntries(process.argv.slice(2).map((a) => { const s = a.replace(/^--/, ''); const i = s.indexOf('='); return i < 0 ? [s, true] : [s.slice(0, i), s.slice(i + 1)]; }));
const WORKERS = parseInt(args.isci || '3', 10);
const OUT = path.join(ROOT, 'output/hicret');
fs.mkdirSync(path.join(OUT, 'kareler'), { recursive: true });
const run = (cmd, a, opts = {}) => new Promise((ok, no) => {
  const p = spawn(cmd, a, { cwd: ROOT, stdio: opts.quiet ? ['ignore', 'pipe', 'pipe'] : 'inherit' });
  let log = '';
  if (opts.quiet) { p.stdout.on('data', (d) => { log += d; }); p.stderr.on('data', (d) => { log += d; }); }
  p.on('close', (c) => (c === 0 ? ok(log) : no(new Error(`${cmd} ${a.join(' ')} -> ${c}\n${log.slice(-2000)}`))));
});

(async () => {
  const t0 = Date.now();
  if (!args.parca) {
    await run('node', ['araclar/zamanla.cjs']);
    await run('node', ['--max-old-space-size=4096', 'ses/hicret-muzik.cjs', 'videolar/hicret-muzik.wav']);
  }
  const TL = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/hicret/zaman-cizelgesi.json'), 'utf8'));
  const fps = TL.fps, total = TL.toplamKare;
  // her sahneden temsilî kare (sahne içi saniye)
  const SHOT = { s1: 9, s2: 10, s3: 6, s4: 10, s5: 9, s6: 14, s7: 10, s8: 12.5, s9: 9 };
  const shots = TL.sahneler.map((s) => Math.round((s.baslangic + (SHOT[s.id] ?? s.sure / 2)) * fps));
  // parçalar: her sahne 2 parçaya bölünür
  const chunks = [];
  for (const s of TL.sahneler) {
    const a = Math.round(s.baslangic * fps), b = Math.round(s.bitis * fps), mid = Math.round((a + b) / 2);
    chunks.push([a, mid, s.id], [mid, b, s.id]);
  }
  const need = (f0, f1) => TL.sahneler.filter((s) => (s.baslangic - 1) * fps < f1 && (s.bitis + 1) * fps > f0).map((s) => s.id).join(',');
  const todo = chunks.map((c, i) => ({ i, f0: c[0], f1: c[1], id: c[2], file: path.join(OUT, `parca-${String(i).padStart(2, '0')}.mp4`) }))
    .filter((c) => !args.parca || args.parca.split(',').includes(c.id))
    .filter((c) => args.parca || !fs.existsSync(c.file + '.ok'));
  console.log(`${todo.length} parça render edilecek, ${WORKERS} işçi`);
  let next = 0, done = 0;
  async function worker(w) {
    while (next < todo.length) {
      const c = todo[next++];
      const keep = shots.filter((f) => f >= c.f0 && f < c.f1);
      const ts = Date.now();
      await run('node', ['render.cjs', '--page=hicret.html', `--query=sahne=${need(c.f0, c.f1)}`, `--from=${c.f0}`, `--to=${c.f1}`, '--format=jpeg',
        `--mp4=${path.relative(ROOT, c.file)}`, `--keep=${keep.length ? keep.join(',') : -1}`, '--shots=output/hicret/kareler'], { quiet: true });
      fs.writeFileSync(c.file + '.ok', '');
      done++;
      const el = (Date.now() - t0) / 1000;
      console.log(`[işçi ${w}] parça ${c.i} (${c.id}, kare ${c.f0}-${c.f1}) bitti ${((Date.now() - ts) / 1000).toFixed(0)} sn — ${done}/${todo.length}, geçen ${(el / 60).toFixed(1)} dk`);
    }
  }
  await Promise.all(Array.from({ length: WORKERS }, (_, w) => worker(w)));
  // birleştir
  const list = path.join(OUT, 'liste.txt');
  fs.writeFileSync(list, chunks.map((_, i) => `file 'parca-${String(i).padStart(2, '0')}.mp4'`).join('\n') + '\n');
  await run('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-i', 'videolar/hicret-muzik.wav',
    '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'libx264', '-preset', 'slow', '-crf', '20', '-tune', 'film', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', 'videolar/hicret.mp4']);
  const n = execFileSync('ffprobe', ['-v', 'error', '-count_packets', '-select_streams', 'v:0', '-show_entries', 'stream=nb_read_packets', '-of', 'csv=p=0', 'videolar/hicret.mp4']).toString().trim();
  console.log(`BITTI: videolar/hicret.mp4  (${n} kare, beklenen ${total})  toplam ${((Date.now() - t0) / 60000).toFixed(1)} dk`);
  console.log('Kareler:', shots.map((f) => `output/hicret/kareler/frame_${String(f).padStart(4, '0')}.png`).join(' '));
})().catch((e) => { console.error('HATA', e.message); process.exit(1); });
