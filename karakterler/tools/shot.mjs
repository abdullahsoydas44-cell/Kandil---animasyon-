// Tek bir görüntü almak için yardımcı:  node tools/shot.mjs "<sayfa?parametreler>" cikti.png [genişlik] [yükseklik] [dpr]
import { createRequire } from 'node:module';
import { startServer } from './serve.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

export const GL_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

export async function shot(page, url, out, { wait = 600 } = {}) {
  const errors = [];
  page.removeAllListeners('console'); page.removeAllListeners('pageerror');
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`[${m.type()}] ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`[pageerror] ${e.message}`));
  await page.goto(url);
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 120000 });
  await page.waitForTimeout(wait);
  await page.screenshot({ path: out });
  return errors;
}

if (process.argv[1].endsWith('shot.mjs')) {
  const [, , path, out, w = '900', h = '900', dpr = '1'] = process.argv;
  const server = await startServer(0);
  const port = server.address().port;
  const browser = await chromium.launch({ args: GL_ARGS });
  const page = await browser.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: +dpr });
  const errs = await shot(page, `http://localhost:${port}/${path}`, out);
  if (errs.length) console.log(errs.join('\n'));
  console.log('ok', out);
  await browser.close(); server.close();
}
