// Tripo AI ile referans çizimlerden dokulu 3D model üretir.
//   NODE_USE_ENV_PROXY=1 node tools/tripo.mjs ali        (veya: tiktak)
// Adımlar: görselleri yükle → çok açılı (multiview) model görevi → bekle → GLB indir
//          (Ali için ek olarak otomatik iskelet: animate_rig).
// API anahtarı ortamın ağ vekili tarafından eklenir; TRIPO_API_KEY değişkeni yerel kullanım içindir.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const API = 'https://api.tripo3d.ai/v2/openapi';
const KEY = process.env.TRIPO_API_KEY || 'proxy-injected';
const H = { Authorization: `Bearer ${KEY}` };
const name = process.argv[2] || 'ali';
const OUT = path.join(ROOT, 'tripo', 'cikti');
fs.mkdirSync(OUT, { recursive: true });
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

async function api(method, p, body) {
  const r = await fetch(API + p, { method, headers: { ...H, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (j.code !== 0) throw new Error(`${method} ${p} → HTTP ${r.status}: ${JSON.stringify(j)}`);
  return j.data;
}

async function upload(file) {
  const fd = new FormData();
  fd.append('file', new Blob([fs.readFileSync(file)], { type: 'image/png' }), path.basename(file));
  const r = await fetch(`${API}/upload`, { method: 'POST', headers: H, body: fd });
  const j = await r.json();
  if (j.code !== 0) throw new Error(`yükleme: ${JSON.stringify(j)}`);
  return j.data.image_token;
}

async function wait(id) {
  for (;;) {
    const d = await api('GET', `/task/${id}`);
    log(`görev ${id.slice(0, 8)} · ${d.status} · %${d.progress ?? 0}`);
    if (d.status === 'success') return d;
    if (['failed', 'cancelled', 'unknown', 'banned', 'expired'].includes(d.status)) throw new Error(`görev başarısız: ${JSON.stringify(d)}`);
    await new Promise((r) => setTimeout(r, 8000));
  }
}

async function download(url, file) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`indirme ${r.status} ${url}`);
  fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()));
  log('indirildi', path.relative(ROOT, file), `${(fs.statSync(file).size / 1e6).toFixed(1)} MB`);
}

const bal = await api('GET', '/user/balance');
log('bakiye:', bal.balance);
if (bal.balance <= 0) { console.error('Tripo API bakiyesi 0. platform.tripo3d.ai → API kredisi yükleyin.'); process.exit(2); }

// Tripo çok açılı sırası: [ön, sol, arka, sağ]. Yan görünüş karakterin sol tarafını gösteriyor; sağ yok.
const views = ['on', 'yan', 'arka'].map((v) => path.join(ROOT, 'tripo', 'girdi', `${name}-${v}.png`));
const tokens = [];
for (const f of views) { tokens.push(await upload(f)); log('yüklendi', path.basename(f)); }
const files = [tokens[0], tokens[1], tokens[2], null].map((t) => (t ? { type: 'png', file_token: t } : {}));

const task = await api('POST', '/task', { type: 'multiview_to_model', files, texture: true, pbr: true, texture_quality: 'detailed', face_limit: name === 'ali' ? 60000 : 40000 });
log('model görevi:', task.task_id);
const res = await wait(task.task_id);
fs.writeFileSync(path.join(OUT, `${name}-gorev.json`), JSON.stringify(res, null, 2));
const out = res.output || {};
const url = out.pbr_model || out.model || out.base_model;
if (!url) throw new Error('çıktıda model adresi yok: ' + JSON.stringify(out));
await download(url, path.join(OUT, `${name}.glb`));
if (out.rendered_image) await download(out.rendered_image, path.join(OUT, `${name}-onizleme.webp`)).catch((e) => log('önizleme indirilemedi:', e.message));

if (name === 'ali') { // insan karakteri: otomatik iskelet
  const chk = await api('POST', '/task', { type: 'animate_prerigcheck', original_model_task_id: task.task_id });
  const pre = await wait(chk.task_id);
  log('iskelet uygunluğu:', JSON.stringify(pre.output));
  const rig = await api('POST', '/task', { type: 'animate_rig', original_model_task_id: task.task_id, out_format: 'glb' });
  const rr = await wait(rig.task_id);
  const rurl = rr.output?.model;
  if (rurl) await download(rurl, path.join(OUT, `${name}-iskeletli.glb`));
}
log('bitti');
