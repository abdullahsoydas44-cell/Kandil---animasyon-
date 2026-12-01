// Model sayfası: aynı karakter dosyasından üretilen çok sayıda örnek, tek renderer ile (scissor) çizilir.
import * as THREE from 'three';
import { createRenderer, createStage, frame } from './stage.js';
import { CHARACTERS } from './registry.js';

const params = new URLSearchParams(location.search);
const charKey = params.get('char') || 'ali';
const animate = params.get('anim') === '1';
const FIXED_TIME = new Date(2026, 0, 1, 10, 9, 30).getTime(); // saat görselleri 10:09'u göstersin

const FULL = { focus: 0.5, dist: 2.35 };
const SHEETS = {
  ali: {
    title: 'Ali — Ana Karakter',
    head: { focus: 0.83, dist: 0.95 },
    rows: [
      ['Görünüşler', 'tall', [['Ön', { view: 'on' }], ['Yan', { view: 'yan' }], ['3/4', { view: 'ucdortte' }], ['Arka', { view: 'arka' }], ['İskelet', { view: 'ucdortte', skeleton: true, pose: 'bind' }]]],
      ['Yüz ifadeleri', 'sq', [['Mutlu', { expr: 'mutlu', head: true, view: { az: 18, el: 2 } }], ['Kahkaha', { expr: 'kahkaha', head: true, view: { az: 18, el: 2 } }], ['Düşünceli', { expr: 'dusunceli', head: true, view: { az: 22, el: 2 } }], ['Şaşkın', { expr: 'saskin', head: true, view: { az: 15, el: 2 } }], ['Üzgün', { expr: 'uzgun', head: true, view: { az: 15, el: 2 } }]]],
      ['Pozlar ve hareket', 'tall', [['Eller belde', { pose: 'eller_belde', expr: 'mutlu', view: { az: 25, el: 6 } }], ['El sallama', { pose: 'el_sallama', expr: 'mutlu', view: { az: 20, el: 6 } }], ['Düşünme', { pose: 'dusunme', expr: 'dusunceli', view: { az: 30, el: 6 } }], ['Sevinç', { pose: 'sevinc', expr: 'kahkaha', view: { az: 15, el: 6 } }], ['Yürüme (kare)', { pose: 'notr', expr: 'kararli', clip: ['yuru', 0.25], view: { az: 70, el: 6 } }]]],
    ],
  },
  tiktak: {
    title: 'Tiktak — Mekanik Kuş',
    head: { focus: 0.7, dist: 1.75 },
    rows: [
      ['Görünüşler', 'tall', [['Ön', { view: 'on' }], ['Yan', { view: 'yan' }], ['3/4', { view: 'ucdortte' }], ['Arka', { view: 'arka' }], ['İskelet', { view: 'ucdortte', skeleton: true, pose: 'bind' }]]],
      ['Yüz ifadeleri', 'sq', [['Mutlu', { expr: 'mutlu', head: true, view: { az: 20, el: 4 } }], ['Kahkaha', { expr: 'kahkaha', head: true, view: { az: 20, el: 4 } }], ['Şaşkın (dürbün göz)', { expr: 'saskin', head: true, view: { az: 15, el: 4 } }], ['Meraklı', { expr: 'merakli', head: true, view: { az: 30, el: 4 } }], ['Utangaç', { expr: 'utangac', head: true, view: { az: 20, el: 4 } }]]],
      ['Pozlar ve hareket', 'tall', [['Kanatlar açık', { pose: 'kanat_acik', expr: 'mutlu', view: { az: 20, el: 8 } }], ['Selam', { pose: 'selam', expr: 'mutlu', view: { az: 25, el: 8 } }], ['Düşünceli', { pose: 'dusunceli', expr: 'merakli', view: { az: 30, el: 8 } }], ['Utangaç', { pose: 'utangac', expr: 'utangac', view: { az: 25, el: 8 } }], ['Kanat çırpma (kare)', { pose: 'notr', expr: 'saskin', clip: ['kanat_cirp', 0.09], view: { az: 30, el: 8 } }]]],
    ],
  },
};

const sheet = SHEETS[charKey];
const C = CHARACTERS[charKey];
document.title = `${sheet.title} — Model Sayfası`;
document.getElementById('title').textContent = sheet.title;
const grid = document.getElementById('grid');
const panels = [];
for (const [label, size, items] of sheet.rows) {
  const s = document.createElement('div'); s.className = 'sec'; s.textContent = label; grid.appendChild(s);
  for (const [name, cfg] of items) {
    const el = document.createElement('div'); el.className = `panel ${size}`;
    el.innerHTML = `<span>${name}</span>`;
    grid.appendChild(el);
    panels.push({ el, cfg });
  }
}

const canvas = document.getElementById('c');
const renderer = createRenderer(canvas, { dpr: Math.min(2, window.devicePixelRatio || 1) });
renderer.setClearColor('#f3efe7', 1); // sayfa zemini
renderer.setScissorTest(true);

for (const p of panels) {
  const { cfg } = p;
  const st = createStage(renderer, { shadowSize: 1024 });
  const ch = C.create({ clockTime: FIXED_TIME });
  ch.autoBlink = false;
  ch.setPose(cfg.pose || 'notr');
  ch.setExpression(cfg.expr || 'notr', 0);
  if (cfg.clip) { ch.play(cfg.clip[0], { fade: 0 }); ch.layers[0].t = cfg.clip[1]; }
  else if (animate) ch.play('nefes');
  ch.update(0);
  st.scene.add(ch.root);
  if (cfg.skeleton) {
    ch.root.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.transparent = true; o.material.opacity = 0.22; o.material.depthWrite = false; o.castShadow = false; } });
    const helper = new THREE.SkeletonHelper(ch.root);
    helper.material.depthTest = false; helper.material.linewidth = 2;
    st.scene.add(helper);
    const jm = new THREE.MeshBasicMaterial({ color: '#e0461f', depthTest: false });
    const jg = new THREE.SphereGeometry(ch.height * 0.0085, 10, 8);
    for (const b of ch.skeleton.bones) { const j = new THREE.Mesh(jg, jm); b.getWorldPosition(j.position); j.renderOrder = 10; st.scene.add(j); }
  }
  const cam = new THREE.PerspectiveCamera(cfg.head ? 26 : 28, 1, 0.01, 50);
  p.st = st; p.ch = ch; p.cam = cam;
}

const info = panels[0].ch.stats();
for (const p of panels) if (p.cfg.skeleton) p.el.querySelector('span').textContent = `İskelet (${info.bones} kemik)`;
document.getElementById('meta').textContent = `tek dosya: src/characters/${C.label}.js · ${info.triangles.toLocaleString('tr')} üçgen · ${info.drawCalls} çizim çağrısı · ${info.bones} kemik · ${panels.length} örnek aynı geometriyi paylaşıyor`;

function layout() {
  const W = document.documentElement.scrollWidth, H = document.documentElement.scrollHeight;
  renderer.setSize(W, H, false);
  canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
  for (const p of panels) {
    const r = p.el.getBoundingClientRect();
    p.rect = { x: r.left + window.scrollX, y: r.top + window.scrollY, w: r.width, h: r.height };
    p.cam.aspect = r.width / r.height;
    const f = p.cfg.head ? sheet.head : FULL;
    frame(p.cam, p.cfg.view || 'on', { height: p.ch.height, focus: f.focus, dist: f.dist * (p.cam.aspect < 0.8 ? 1 : 0.85) });
  }
  return H;
}

function render(dt = 0) {
  const H = renderer.domElement.height / renderer.getPixelRatio();
  const W = renderer.domElement.width / renderer.getPixelRatio();
  renderer.setScissor(0, 0, W, H); renderer.setViewport(0, 0, W, H); renderer.clear(); // eski kareleri sil
  for (const p of panels) {
    if (dt) p.ch.update(dt);
    const { x, y, w, h } = p.rect;
    const yy = H - y - h;
    renderer.setViewport(x, yy, w, h);
    renderer.setScissor(x, yy, w, h);
    renderer.render(p.st.scene, p.cam);
  }
}

await document.fonts.ready;
layout();
render();
window.addEventListener('resize', () => { layout(); render(); });
window.__ready = true;
if (animate) { const clock = new THREE.Clock(); const loop = () => { render(Math.min(0.05, clock.getDelta())); requestAnimationFrame(loop); }; loop(); }
