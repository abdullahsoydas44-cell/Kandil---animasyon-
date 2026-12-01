// Kare kare render: headless Chromium (Playwright) + ffmpeg (H.264, isteğe bağlı AAC ses)
// Her kare sabit zaman adımıyla (1/fps sn) üretilir; kareler diske yazılmaz, doğrudan ffmpeg'e akar.
//
// Örnekler:
//   node render.cjs                                    -> index.html, 30 sn -> output/hicret-gecesi-sevr.mp4
//   node render.cjs --page=karakter.html --duration=20 --mp4=videolar/karakter-deneme.mp4 \
//        --audio=videolar/karakter-deneme-muzik.wav --keep=0,300,599 --shots=output/karakter
//   node render.cjs --page=karakter.html --frames=0,300,599 --scale=0.5 --out=preview   -> sadece PNG önizleme
//   --from=F --to=F    yalnızca [F, F) kare aralığını render et (parçalı render)
//   --query=a=b&c=d    sayfaya ek URL parametreleri
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { chromium } = require('playwright');

const args = Object.fromEntries(process.argv.slice(2).map((a) => { const s = a.replace(/^--/, ''); const i = s.indexOf('='); return i < 0 ? [s, true] : [s.slice(0, i), s.slice(i + 1)]; }));
const ROOT = __dirname;
const FPS = parseInt(args.fps || '30', 10);
const DURATION = parseFloat(args.duration || '30');
const TOTAL = Math.round(FPS * DURATION);
const PAGE = args.page || 'index.html';
const scale = parseFloat(args.scale || '1');
const W = Math.round(1920 * scale), H = Math.round(1080 * scale);
const MP4 = path.resolve(ROOT, args.mp4 || 'output/hicret-gecesi-sevr.mp4');
const SHOTS = path.resolve(ROOT, args.shots || args.out || 'output');
const AUDIO = args.audio ? path.resolve(ROOT, args.audio) : null;

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});
const run = (cmd, a) => new Promise((ok, no) => spawn(cmd, a, { stdio: 'inherit' }).on('close', (c) => (c === 0 ? ok() : no(new Error(cmd + ' ' + c)))));

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const browser = await chromium.launch({
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'],
  });
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  page.on('console', (m) => { if (!/GL Driver/.test(m.text())) console.log('[page]', m.text()); });
  page.on('pageerror', (e) => { console.error('[pageerror]', e); process.exit(1); });
  await page.goto(`http://127.0.0.1:${port}/${PAGE}?w=${W}&h=${H}${args.query ? '&' + args.query : ''}`);
  await page.waitForFunction('window.sceneReady === true', null, { timeout: 0 });
  console.log('debug:', JSON.stringify(await page.evaluate(() => window.debugInfo)));

  fs.mkdirSync(SHOTS, { recursive: true });
  const save = (f, buf) => fs.writeFileSync(path.join(SHOTS, `frame_${String(f).padStart(4, '0')}.png`), buf);
  // --format=jpeg: sayfa destekliyorsa kareleri yüksek kaliteli JPEG olarak aktar (PNG kodlamasından çok daha hızlı)
  const FMT = args.format === 'jpeg' && (await page.evaluate(() => !!window.supportsJpeg)) ? 'jpeg' : 'png';
  const grab = async (f) => Buffer.from((await page.evaluate(([f, fmt]) => window.renderFrame(f, fmt), [f, FMT])).split(',')[1], 'base64');

  if (args.frames) {
    for (const f of String(args.frames).split(',').map(Number)) {
      const t0 = Date.now();
      save(f, await grab(f));
      console.log(`frame ${f} ${Date.now() - t0} ms`);
    }
  } else {
    fs.mkdirSync(path.dirname(MP4), { recursive: true });
    const videoOnly = AUDIO ? path.join(os.tmpdir(), `video-${process.pid}.mp4`) : MP4;
    const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', FMT === 'jpeg' ? 'mjpeg' : 'png', '-i', '-',
      '-c:v', 'libx264', '-preset', 'slow', '-crf', '15', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-tune', 'film',
      '-r', String(FPS), '-movflags', '+faststart', videoOnly], { stdio: ['pipe', 'inherit', 'inherit'] });
    const keep = new Set(String(args.keep || `0,${Math.floor(TOTAL / 2)},${TOTAL - 1}`).split(',').map(Number));
    const start = Date.now();
    const F0 = parseInt(args.from || '0', 10), F1 = parseInt(args.to || String(TOTAL), 10); // [F0, F1)
    for (let f = F0; f < F1; f++) {
      const buf = await grab(f);
      if (keep.has(f)) save(f, FMT === 'jpeg' ? Buffer.from((await page.evaluate((f) => window.renderFrame(f, 'png'), f)).split(',')[1], 'base64') : buf);
      if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
      if (f % 30 === 0) {
        const el = (Date.now() - start) / 1000;
        console.log(`frame ${f}/${F1}  ${el.toFixed(0)}s  eta ${((el / (f - F0 + 1)) * (F1 - f - 1)).toFixed(0)}s`);
      }
    }
    ff.stdin.end();
    await new Promise((r) => ff.on('close', r));
    if (AUDIO) {
      await run('ffmpeg', ['-y', '-loglevel', 'error', '-i', videoOnly, '-i', AUDIO, '-map', '0:v:0', '-map', '1:a:0',
        '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', MP4]);
      fs.unlinkSync(videoOnly);
    }
    console.log('MP4:', MP4);
  }
  await browser.close();
  server.close();
})();
