// Bütün görsel testleri üretir:  npm run screenshots
//  • ekran-goruntuleri/<karakter>-model-sayfasi.png  (ön, yan, 3/4, arka, iskelet, ifadeler, pozlar)
//  • ekran-goruntuleri/<karakter>-goruntuleyici.png  (canlı görüntüleyici arayüzü)
//  • disa-aktarim/<karakter>.glb                      (iskelet + animasyon klipleriyle)
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './serve.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = path.join(ROOT, 'ekran-goruntuleri');
const EXPORTS = path.join(ROOT, 'disa-aktarim');
fs.mkdirSync(SHOTS, { recursive: true });
fs.mkdirSync(EXPORTS, { recursive: true });

const server = await startServer(0);
const base = `http://localhost:${server.address().port}`;
// GPU olmayan ortamlarda yazılımsal WebGL (SwiftShader)
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const problems = [];

async function open(url, viewport, dpr) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: dpr });
  page.on('pageerror', (e) => problems.push(`${url}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`${url}: ${m.text()}`); });
  await page.goto(base + url);
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 240000 });
  await page.waitForTimeout(800);
  return page;
}

for (const ch of ['ali', 'tiktak']) {
  let page = await open(`/viewer/sheet.html?char=${ch}`, { width: 1600, height: 900 }, 2);
  await page.screenshot({ path: path.join(SHOTS, `${ch}-model-sayfasi.png`), fullPage: true });
  await page.close();
  console.log('✓', `${ch}-model-sayfasi.png`);

  page = await open(`/viewer/index.html?char=${ch}&view=ucdortte&anim=nefes`, { width: 1280, height: 800 }, 2);
  await page.screenshot({ path: path.join(SHOTS, `${ch}-goruntuleyici.png`) });
  const b64 = await page.evaluate((c) => window.exportGLB(c), ch);
  fs.writeFileSync(path.join(EXPORTS, `${ch}.glb`), Buffer.from(b64, 'base64'));
  await page.close();
  console.log('✓', `${ch}-goruntuleyici.png`, `·  ${ch}.glb (${(fs.statSync(path.join(EXPORTS, `${ch}.glb`)).size / 1e6).toFixed(1)} MB)`);
}

await browser.close();
server.close();
if (problems.length) { console.log('\nSorunlar:\n' + problems.join('\n')); process.exitCode = 1; }
else console.log('\nKonsol hatası yok.');
