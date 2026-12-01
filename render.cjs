// Kare kare render: headless Chromium (Playwright) + ffmpeg (H.264)
// Kullanım:
//   node render.cjs                         -> tam video (1920x1080, 900 kare) -> output/hicret-gecesi-sevr.mp4
//   node render.cjs --frames=0,300,600 --scale=0.5 --out=preview   -> sadece PNG önizleme
const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { chromium } = require('playwright');

const args = Object.fromEntries(process.argv.slice(2).map((a) => { const [k, v] = a.replace(/^--/, '').split('='); return [k, v ?? true]; }));
const ROOT = __dirname;
const FPS = 30, DURATION = 30, TOTAL = FPS * DURATION;
const scale = parseFloat(args.scale || '1');
const W = Math.round(1920 * scale), H = Math.round(1080 * scale);
const outDir = path.join(ROOT, args.out || 'output');
fs.mkdirSync(outDir, { recursive: true });

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const browser = await chromium.launch({
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'],
  });
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  page.on('console', (m) => console.log('[page]', m.text()));
  page.on('pageerror', (e) => { console.error('[pageerror]', e); process.exit(1); });
  await page.goto(`http://127.0.0.1:${port}/index.html?w=${W}&h=${H}`);
  await page.waitForFunction('window.sceneReady === true', null, { timeout: 0 });
  console.log('debug:', JSON.stringify(await page.evaluate(() => window.debugInfo)));

  const save = (f, buf) => fs.writeFileSync(path.join(outDir, `frame_${String(f).padStart(4, '0')}.png`), buf);
  const grab = async (f) => Buffer.from((await page.evaluate((f) => window.renderFrame(f), f)).split(',')[1], 'base64');

  if (args.frames) {
    for (const f of String(args.frames).split(',').map(Number)) {
      const t0 = Date.now();
      save(f, await grab(f));
      console.log(`frame ${f} ${Date.now() - t0} ms`);
    }
  } else {
    const mp4 = path.join(outDir, 'hicret-gecesi-sevr.mp4');
    const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'png', '-i', '-',
      '-c:v', 'libx264', '-preset', 'slow', '-crf', '15', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-tune', 'film',
      '-r', String(FPS), '-movflags', '+faststart', mp4], { stdio: ['pipe', 'inherit', 'inherit'] });
    const keep = new Set([0, Math.floor(TOTAL / 2), TOTAL - 1, 780]);
    const start = Date.now();
    for (let f = 0; f < TOTAL; f++) {
      const buf = await grab(f);
      if (keep.has(f)) save(f, buf);
      if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
      if (f % 30 === 0) {
        const el = (Date.now() - start) / 1000;
        console.log(`frame ${f}/${TOTAL}  ${el.toFixed(0)}s  eta ${((el / (f + 1)) * (TOTAL - f - 1)).toFixed(0)}s`);
      }
    }
    ff.stdin.end();
    await new Promise((r) => ff.on('close', r));
    console.log('MP4:', mp4);
  }
  await browser.close();
  server.close();
})();
