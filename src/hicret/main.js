// HİCRET ders videosu – orkestratör.
// Zaman çizelgesini (zaman-cizelgesi.json) okur, her sahne modülünü yükler, katmanları render edip
// geçişleri (çapraz / kararma) uygular, altyazı ve başlıkları 2D katmanda çizer.
// Her kare yalnızca zamanın fonksiyonudur (sabit zaman adımı, deterministik).
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { installFog, smoothstep, clamp } from './ortak/yardimci.js';

const params = new URLSearchParams(location.search);
const W = parseInt(params.get('w') || '1920', 10);
const H = parseInt(params.get('h') || '1080', 10);
const ONLY = params.get('sahne') ? params.get('sahne').split(',') : null; // yalnızca bu sahneleri yükle (önizleme / parçalı render)
const K = H / 1080; // yazı ölçeği

const TL = await (await fetch('./src/hicret/zaman-cizelgesi.json')).json();
const FPS = TL.fps;
installFog();

const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(W, H);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;

// 2D çıktı tuvali (WebGL görüntüsü + yazılar)
const out = document.createElement('canvas');
out.width = W; out.height = H;
document.body.appendChild(out);
const g2 = out.getContext('2d');

await Promise.all(['800 120px Inter', '700 60px Inter', '600 46px Inter', '600 30px Inter', '500 34px Inter'].map((f) => document.fonts.load(f, 'İĞŞÇÖÜığşçöü')));

// ---------------------------------------------------------------------------
// Katman render hattı: sahne → MSAA RT → bloom → ACES/sRGB (OutputPass) → doku
// ---------------------------------------------------------------------------
function makeLayerPipe() {
  const rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, rt);
  composer.setPixelRatio(1); composer.setSize(W, H);
  composer.renderToScreen = false;
  const rp = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera());
  const bloom = new UnrealBloomPass(new THREE.Vector2(W, H), 0.5, 0.55, 0.85);
  const op = new OutputPass();
  composer.addPass(rp); composer.addPass(bloom); composer.addPass(op);
  return {
    render(layer) {
      rp.scene = layer.scene; rp.camera = layer.camera;
      bloom.strength = layer.bloom ?? 0.5;
      bloom.threshold = layer.bloomThreshold ?? 0.85;
      bloom.radius = layer.bloomRadius ?? 0.55;
      renderer.toneMappingExposure = layer.exposure ?? 1;
      composer.render();
      return composer.readBuffer.texture;
    },
  };
}
const pipes = [makeLayerPipe(), makeLayerPipe(), makeLayerPipe()];
const blackTex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); blackTex.needsUpdate = true;
const blend = new FullScreenQuad(new THREE.ShaderMaterial({
  uniforms: {
    t0: { value: blackTex }, t1: { value: blackTex }, t2: { value: blackTex },
    w: { value: new THREE.Vector3() }, heat: { value: new THREE.Vector3() }, time: { value: 0 },
    aspect: { value: W / H }, master: { value: 1 },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
  fragmentShader: `
    uniform sampler2D t0, t1, t2; uniform vec3 w, heat; uniform float time, aspect, master;
    varying vec2 vUv;
    vec2 haze(vec2 uv, float h){
      if (h <= 0.0) return uv;
      float band = smoothstep(0.75, 0.25, uv.y); // ufuk ve altında daha güçlü
      float o = sin(uv.y * 160.0 + time * 6.0) * 0.6 + sin(uv.y * 77.0 - time * 4.3 + uv.x * 20.0) * 0.4;
      return uv + vec2(o * 0.0016, o * 0.0008) * h * band;
    }
    void main(){
      vec3 c = texture2D(t0, haze(vUv, heat.x)).rgb * w.x + texture2D(t1, haze(vUv, heat.y)).rgb * w.y + texture2D(t2, haze(vUv, heat.z)).rgb * w.z;
      vec2 q = (vUv - 0.5) * vec2(aspect, 1.0);
      float vig = 1.0 - smoothstep(0.5, 1.2, length(q)) * 0.5;
      gl_FragColor = vec4(c * vig * master, 1.0);
    }`,
  depthTest: false, depthWrite: false,
}));

// ---------------------------------------------------------------------------
// Sahneleri yükle
// ---------------------------------------------------------------------------
const tmpV = new THREE.Vector3();
function project(pos, camera) {
  camera.updateMatrixWorld();
  tmpV.copy(pos).project(camera);
  return { x: (tmpV.x * 0.5 + 0.5) * W, y: (-tmpV.y * 0.5 + 0.5) * H, visible: tmpV.z < 1 && tmpV.z > -1 };
}
const scenes = [];
for (const s of TL.sahneler) {
  if (ONLY && !ONLY.includes(s.id)) { scenes.push({ s, inst: null }); continue; }
  const mod = await import(`./sahneler/${s.modul}`);
  const inst = await mod.create({ W, H, dur: s.sure, info: s, renderer, project });
  scenes.push({ s, inst });
}

// ---------------------------------------------------------------------------
// Geçiş ağırlıkları
// ---------------------------------------------------------------------------
const HALF = TL.gecisSuresi / 2;
function sceneWeight(i, t) {
  const s = TL.sahneler[i], next = TL.sahneler[i + 1];
  let w = 1;
  // giriş
  if (i === 0) w *= smoothstep(0, 1.0, t);
  else if (s.gecis === 'capraz') w *= smoothstep(s.baslangic - HALF, s.baslangic + HALF, t);
  else w *= smoothstep(s.baslangic, s.baslangic + HALF * 1.2, t);
  // çıkış
  if (next) {
    if (next.gecis === 'capraz') w *= 1 - smoothstep(s.bitis - HALF, s.bitis + HALF, t);
    else w *= 1 - smoothstep(s.bitis - HALF * 1.2, s.bitis, t);
  }
  return w;
}

// ---------------------------------------------------------------------------
// 2D yazılar
// ---------------------------------------------------------------------------
function roundRect(x, y, w, h, r) {
  g2.beginPath(); g2.moveTo(x + r, y); g2.arcTo(x + w, y, x + w, y + h, r); g2.arcTo(x + w, y + h, x, y + h, r);
  g2.arcTo(x, y + h, x, y, r); g2.arcTo(x, y, x + w, y, r); g2.closePath();
}
function wrap(text, maxW) {
  const words = text.split(' '); const lines = []; let cur = '';
  for (const w of words) {
    const tryL = cur ? cur + ' ' + w : w;
    if (g2.measureText(tryL).width > maxW && cur) { lines.push(cur); cur = w; } else cur = tryL;
  }
  if (cur) lines.push(cur);
  // iki satırı dengele
  if (lines.length === 2) {
    const all = text.split(' ');
    let best = null;
    for (let k = 1; k < all.length; k++) {
      const a = all.slice(0, k).join(' '), b = all.slice(k).join(' ');
      const m = Math.max(g2.measureText(a).width, g2.measureText(b).width);
      if (m <= maxW && (!best || m < best.m)) best = { m, l: [a, b] };
    }
    if (best) return best.l;
  }
  return lines;
}
function drawSubtitle(text, alpha) {
  if (alpha <= 0.001) return;
  const fs = Math.round(46 * K), lh = Math.round(fs * 1.32);
  g2.font = `600 ${fs}px Inter, "DejaVu Sans", sans-serif`;
  const lines = wrap(text, 1560 * K);
  const tw = Math.max(...lines.map((l) => g2.measureText(l).width));
  const padX = 34 * K, padY = 18 * K;
  const bh = lines.length * lh + padY * 2, bw = tw + padX * 2;
  const bx = (W - bw) / 2, by = H - 54 * K - bh;
  g2.save();
  g2.globalAlpha = alpha;
  g2.fillStyle = 'rgba(8, 8, 14, 0.62)';
  roundRect(bx, by, bw, bh, 16 * K); g2.fill();
  g2.fillStyle = '#ffffff';
  g2.textAlign = 'center'; g2.textBaseline = 'middle';
  g2.shadowColor = 'rgba(0,0,0,0.6)'; g2.shadowBlur = 4 * K;
  lines.forEach((l, i) => g2.fillText(l, W / 2, by + padY + lh * (i + 0.5) + 2 * K));
  g2.restore();
}
function drawTopTitle(num, text, alpha) {
  if (alpha <= 0.001) return;
  const fs = Math.round(34 * K);
  g2.save();
  g2.globalAlpha = alpha;
  g2.font = `600 ${fs}px Inter, sans-serif`;
  g2.letterSpacing = `${3 * K}px`;
  const label = text.toLocaleUpperCase('tr');
  const tw = g2.measureText(label).width;
  const nfs = Math.round(24 * K);
  const padX = 28 * K, h = 64 * K, numW = 56 * K;
  const bw = tw + padX * 2 + numW, bx = (W - bw) / 2, by = 40 * K;
  g2.fillStyle = 'rgba(8, 8, 14, 0.5)';
  roundRect(bx, by, bw, h, h / 2); g2.fill();
  g2.fillStyle = 'rgba(240, 190, 110, 0.95)';
  g2.beginPath(); g2.arc(bx + h / 2 + 4 * K, by + h / 2, 20 * K, 0, Math.PI * 2); g2.fill();
  g2.fillStyle = '#1a1410'; g2.font = `700 ${nfs}px Inter, sans-serif`; g2.letterSpacing = '0px';
  g2.textAlign = 'center'; g2.textBaseline = 'middle';
  g2.fillText(String(num), bx + h / 2 + 4 * K, by + h / 2 + 1 * K);
  g2.fillStyle = '#ffffff'; g2.font = `600 ${fs}px Inter, sans-serif`; g2.letterSpacing = `${3 * K}px`;
  g2.textAlign = 'left';
  g2.fillText(label, bx + numW + padX * 0.9, by + h / 2 + 1 * K);
  g2.restore();
}
// Sahnelerin istediği yazılar: {kind:'center'|'label', text, alpha, size, weight, y, x, color, sub}
function drawOverlay(o, a) {
  const alpha = (o.alpha ?? 1) * a;
  if (alpha <= 0.001) return;
  g2.save();
  g2.globalAlpha = alpha;
  g2.textAlign = 'center'; g2.textBaseline = 'middle';
  if (o.kind === 'label') {
    const fs = Math.round((o.size || 40) * K);
    g2.font = `700 ${fs}px Inter, sans-serif`;
    const tw = g2.measureText(o.text).width;
    const y = o.y - (o.dy ?? 46) * K;
    g2.fillStyle = 'rgba(10, 8, 6, 0.55)';
    roundRect(o.x - tw / 2 - 18 * K, y - fs * 0.75, tw + 36 * K, fs * 1.5, 12 * K); g2.fill();
    g2.fillStyle = o.color || '#fff3d6';
    g2.fillText(o.text, o.x, y + 2 * K);
  } else {
    const fs = Math.round((o.size || 100) * K);
    g2.font = `${o.weight || 800} ${fs}px Inter, sans-serif`;
    g2.letterSpacing = `${(o.spacing || 0) * K}px`;
    g2.shadowColor = 'rgba(0,0,0,0.75)'; g2.shadowBlur = 28 * K; g2.shadowOffsetY = 3 * K;
    g2.fillStyle = o.color || '#ffffff';
    const lines = String(o.text).split('\n');
    const lh = fs * 1.18;
    const y0 = (o.y ?? 0.45) * H - (lines.length - 1) * lh / 2;
    lines.forEach((l, i) => g2.fillText(l, (o.x ?? 0.5) * W, y0 + i * lh));
  }
  g2.restore();
}

// ---------------------------------------------------------------------------
// Kare üretimi
// ---------------------------------------------------------------------------
function renderAt(t) {
  const layers = [], overlays = [];
  for (let i = 0; i < scenes.length; i++) {
    const { s, inst } = scenes[i];
    if (!inst) continue;
    const w = sceneWeight(i, t);
    if (w <= 0.0005) continue;
    const r = inst.update(t - s.baslangic);
    for (const L of r.layers) if ((L.weight ?? 1) * w > 0.0005) layers.push({ ...L, weight: (L.weight ?? 1) * w });
    for (const o of r.overlays || []) overlays.push({ o, a: w });
    // altyazı
    const lt = t - s.baslangic;
    for (const cue of s.altyazi) {
      if (lt > cue.start - 0.25 && lt < cue.end + 0.25) {
        const a = smoothstep(cue.start - 0.25, cue.start + 0.1, lt) * (1 - smoothstep(cue.end - 0.1, cue.end + 0.25, lt));
        overlays.push({ sub: cue.text, a: a * Math.min(1, w * 1.5) });
      }
    }
    // sahne başlığı (üstte kısa süre)
    const ta = smoothstep(0.5, 1.1, lt) * (1 - smoothstep(4.3, 5.0, lt));
    if (ta > 0) overlays.push({ top: s.baslik, num: i + 1, a: ta * w });
  }
  layers.sort((a, b) => b.weight - a.weight);
  const use = layers.slice(0, 3);
  const u = blend.material.uniforms;
  const ws = [0, 0, 0], hs = [0, 0, 0];
  use.forEach((L, k) => {
    u['t' + k].value = pipes[k].render(L);
    ws[k] = L.weight; hs[k] = L.heat || 0;
  });
  for (let k = use.length; k < 3; k++) u['t' + k].value = blackTex;
  u.w.value.set(...ws); u.heat.value.set(...hs); u.time.value = t;
  renderer.setRenderTarget(null);
  blend.render(renderer);

  g2.globalAlpha = 1;
  g2.drawImage(renderer.domElement, 0, 0, W, H);
  for (const it of overlays) {
    if (it.sub) drawSubtitle(it.sub, it.a);
    else if (it.top) drawTopTitle(it.num, it.top, it.a);
    else drawOverlay(it.o, it.a);
  }
}

window.renderFrame = (frame, fmt = 'png') => {
  renderAt(frame / FPS);
  return fmt === 'jpeg' ? out.toDataURL('image/jpeg', 0.96) : out.toDataURL('image/png');
};
window.supportsJpeg = true;
window.renderTime = (t) => { renderAt(t); return out.toDataURL('image/png'); };
window.timeline = TL;
window.debugInfo = { toplamKare: TL.toplamKare, sahneler: TL.sahneler.map((s) => `${s.id}:${s.baslangic}-${s.bitis}`) };
window.sceneReady = true;
