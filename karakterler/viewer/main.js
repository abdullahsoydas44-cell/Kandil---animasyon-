import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { createRenderer, createStage, frame, VIEWS } from './stage.js';
import { CHARACTERS } from './registry.js';

const params = new URLSearchParams(location.search);
if (params.get('ui') === '0') document.body.classList.add('noui');

const canvas = document.getElementById('c');
const renderer = createRenderer(canvas);
const { scene } = createStage(renderer);
const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 50);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;

const VIEW_LABELS = { on: 'Ön', yan: 'Yan', ucdortte: '3/4', arka: 'Arka', ust: 'Üst' };
const state = {
  char: params.get('char') || 'ali',
  view: params.get('view') || 'ucdortte',
  pose: params.get('pose') || 'notr',
  expr: params.get('expr') || 'notr',
  anim: params.get('anim') || (params.get('ui') === '0' ? 'yok' : 'nefes'),
  focus: params.has('focus') ? Number(params.get('focus')) : null,
  dist: params.has('dist') ? Number(params.get('dist')) : null,
};
let ch = null, skel = null;

function load(name) {
  if (ch) scene.remove(ch.root);
  if (skel) scene.remove(skel);
  state.char = name;
  ch = CHARACTERS[name].create();
  scene.add(ch.root);
  skel = new THREE.SkeletonHelper(ch.root);
  skel.visible = document.getElementById('skel').checked;
  scene.add(skel);
  fill('pose', ch.poseNames, state.pose);
  fill('expr', ch.expressionNames, state.expr);
  fill('anim', ['yok', ...ch.clipNames], state.anim);
  apply();
  setView(state.view);
  buttons();
}

function fill(id, list, value) {
  const el = document.getElementById(id);
  el.innerHTML = list.map((n) => `<option value="${n}">${n.replace(/_/g, ' ')}</option>`).join('');
  el.value = list.includes(value) ? value : list[0];
}

function apply() {
  state.pose = document.getElementById('pose').value;
  state.expr = document.getElementById('expr').value;
  state.anim = document.getElementById('anim').value;
  ch.setPose(state.pose);
  // Geliştirme: &pj={"kemik":[x,y,z]} ile poz üzerine deneme açıları yazılabilir
  if (params.get('pj')) { const extra = JSON.parse(params.get('pj')); ch.setPose({ ...ch.poses[state.pose], ...extra }); }
  ch.setExpression(state.expr, 0.25);
  ch.stop({ fade: 0.2 });
  if (state.anim !== 'yok') ch.play(state.anim);
  ch.setAccessory('canta', document.getElementById('acc').checked);
  ch.setAccessory('saat', document.getElementById('acc').checked);
}

function setView(v) {
  state.view = v;
  const isClose = state.focus !== null;
  const t = frame(camera, v, { height: ch.height, focus: state.focus ?? 0.5, dist: state.dist ?? 2.25 });
  controls.target.copy(t);
  controls.update();
  buttons();
}

function buttons() {
  document.getElementById('chars').innerHTML = Object.entries(CHARACTERS).map(([k, c]) => `<button data-c="${k}" class="${k === state.char ? 'on' : ''}">${c.label}</button>`).join('');
  document.getElementById('views').innerHTML = Object.keys(VIEWS).map((k) => `<button data-v="${k}" class="${k === state.view ? 'on' : ''}">${VIEW_LABELS[k]}</button>`).join('');
}

document.getElementById('chars').addEventListener('click', (e) => { const c = e.target.dataset.c; if (c) load(c); });
document.getElementById('views').addEventListener('click', (e) => { const v = e.target.dataset.v; if (v) setView(v); });
for (const id of ['pose', 'expr', 'anim', 'acc']) document.getElementById(id).addEventListener('change', apply);
document.getElementById('skel').addEventListener('change', (e) => { skel.visible = e.target.checked; });
document.getElementById('glb').addEventListener('click', async () => {
  const buf = await exportGLB(state.char);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([buf], { type: 'model/gltf-binary' }));
  a.download = `${state.char}.glb`; a.click();
});

/** Karakteri iskelet ve animasyon klipleriyle birlikte GLB olarak dışa aktarır. */
async function exportGLB(name) {
  const c = CHARACTERS[name].create();
  c.setPose('bind'); c.setExpression('notr', 0); c.autoBlink = false; c.update(0);
  const clips = c.clipNames.map((n) => c.toAnimationClip(n));
  c.setPose('bind'); c.update(0);
  return new GLTFExporter().parseAsync(c.root, { binary: true, animations: clips });
}
window.exportGLB = async (name) => {
  const buf = await exportGLB(name);
  let s = ''; const b = new Uint8Array(buf);
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
  return btoa(s);
};

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();
load(state.char);

const clock = new THREE.Clock();
let frames = 0;
function tick() {
  const dt = Math.min(0.05, clock.getDelta());
  if (document.getElementById('spin').checked) ch.root.rotation.y += dt * 0.5;
  ch.update(dt);
  controls.update();
  renderer.render(scene, camera);
  if (++frames % 20 === 0) {
    const s = ch.stats();
    document.getElementById('stats').textContent = `Üçgen: ${s.triangles.toLocaleString('tr')}\nÇizim çağrısı: ${s.drawCalls}\nKemik: ${s.bones}\nKare/sn: ${(1 / Math.max(dt, 1e-3)).toFixed(0)}`;
  }
  requestAnimationFrame(tick);
}
tick();
window.__ready = true;
window.__char = () => ch;
