// Tarayıcıda canvas ile üretilen küçük dokular (harici görsel dosyası gerekmez).
import * as THREE from 'three';
import { rng } from './geometry.js';

const cache = new Map();

export function canvasTex(key, w, h, draw, { repeat = null, srgb = true } = {}) {
  if (cache.has(key)) return cache.get(key);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  draw(ctx, w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  cache.set(key, t);
  return t;
}

/** Ali'nin yüz dokusu: küre UV'sine göre yanak allığı ve çiller. Ön yüz u=0.25 sütunundadır. */
export function skinTexture({ base, blush, freckle }) {
  return canvasTex(`skin${base}${blush}`, 1024, 512, (ctx, w, h) => {
    ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
    const cheek = (u, v, rx, ry, col, a) => {
      const g = ctx.createRadialGradient(u * w, v * h, 0, u * w, v * h, rx * w);
      g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.save(); ctx.globalAlpha = a; ctx.translate(u * w, v * h); ctx.scale(1, (ry * h) / (rx * w)); ctx.translate(-u * w, -v * h);
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(u * w, v * h, rx * w, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    };
    cheek(0.25 + 0.088, 0.585, 0.05, 0.075, blush, 0.55);
    cheek(0.25 - 0.088, 0.585, 0.05, 0.075, blush, 0.55);
    const r = rng(7);
    ctx.fillStyle = freckle;
    for (const s of [1, -1]) {
      for (let i = 0; i < 9; i++) {
        const u = 0.25 + s * (0.035 + r() * 0.06);
        const v = 0.545 + r() * 0.04;
        ctx.globalAlpha = 0.35 + r() * 0.3;
        ctx.beginPath(); ctx.ellipse(u * w, v * h, 1.6 + r() * 1.4, 1.4 + r() * 1.2, 0, 0, Math.PI * 2); ctx.fill();
      }
    }
    for (let i = 0; i < 5; i++) { // burun köprüsü
      ctx.globalAlpha = 0.3 + r() * 0.25;
      ctx.beginPath(); ctx.ellipse((0.25 + (r() - 0.5) * 0.03) * w, (0.535 + r() * 0.02) * h, 1.4, 1.2, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  });
}

/** Bal rengi iris + gözbebeği (düzlemsel UV, merkez 0.5,0.5). */
export function irisTexture({ outer = '#5e3510', mid = '#b9782a', inner = '#e6b45c', pupil = 0.4, key = 'bal' } = {}) {
  return canvasTex(`iris_${key}`, 256, 256, (ctx, w, h) => {
    const cx = w / 2, cy = h / 2, R = w / 2;
    ctx.fillStyle = '#f6f1ea'; ctx.fillRect(0, 0, w, h);
    const g = ctx.createRadialGradient(cx, cy, R * pupil * 0.8, cx, cy, R);
    g.addColorStop(0, inner); g.addColorStop(0.45, mid); g.addColorStop(0.85, outer); g.addColorStop(1, '#2a1606');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();
    const r = rng(3);
    // kolaret halkası (gözbebeği çevresinde açık renkli tırtıklı halka)
    ctx.strokeStyle = 'rgba(255,214,140,0.35)'; ctx.lineWidth = 3;
    ctx.beginPath();
    for (let i = 0; i <= 64; i++) { const a = (i / 64) * Math.PI * 2, rr = R * (pupil + 0.16 + 0.03 * Math.sin(i * 1.7)); i ? ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr) : ctx.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); }
    ctx.stroke();
    for (let i = 0; i < 320; i++) {
      const a = r() * Math.PI * 2, r0 = R * (pupil + 0.02), r1 = R * (0.6 + r() * 0.35);
      ctx.strokeStyle = r() > 0.5 ? 'rgba(255,220,150,0.18)' : 'rgba(70,35,8,0.22)';
      ctx.lineWidth = 1 + r() * 1.5;
      ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); ctx.stroke();
    }
    // limbus: iris kenarında koyu, yumuşak halka
    const lg = ctx.createRadialGradient(cx, cy, R * 0.82, cx, cy, R);
    lg.addColorStop(0, 'rgba(30,15,5,0)'); lg.addColorStop(0.7, 'rgba(30,15,5,0.55)'); lg.addColorStop(1, 'rgba(20,10,4,0.9)');
    ctx.fillStyle = lg; ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#0b0705'; ctx.beginPath(); ctx.arc(cx, cy, R * pupil, 0, Math.PI * 2); ctx.fill();
  });
}

/** Kot kumaşı: çapraz dokuma çizgileri. */
export function denimTexture() {
  return canvasTex('denim', 256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#c9d3e6'; ctx.fillRect(0, 0, w, h);
    const r = rng(11);
    for (let i = -h; i < w; i += 3) {
      ctx.strokeStyle = `rgba(40,60,110,${0.25 + r() * 0.2})`; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + h, h); ctx.stroke();
    }
    for (let i = 0; i < 1400; i++) { ctx.fillStyle = `rgba(255,255,255,${r() * 0.12})`; ctx.fillRect(r() * w, r() * h, 1, 1); }
  }, { repeat: [3, 6] });
}

/** Örgü kumaş (sweatshirt) için hafif doku. */
export function knitTexture() {
  return canvasTex('knit', 128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h);
    const r = rng(5);
    for (let i = 0; i < 2500; i++) { const v = 225 + r() * 30; ctx.fillStyle = `rgb(${v},${v},${v})`; ctx.fillRect(r() * w, r() * h, 1.5, 1.5); }
  }, { repeat: [6, 6] });
}

/** Ribanalı yaka / manşet çizgileri. */
export function ribTexture() {
  return canvasTex('rib', 64, 16, (ctx, w, h) => {
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 4) { ctx.fillStyle = 'rgba(0,0,0,0.13)'; ctx.fillRect(x, 0, 1.6, h); }
  }, { repeat: [8, 1] });
}

/** Ahşap yama dokusu. */
export function woodTexture() {
  return canvasTex('wood', 128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#9a6a3c'; ctx.fillRect(0, 0, w, h);
    const r = rng(21);
    for (let y = 0; y < h; y += 2) {
      ctx.strokeStyle = `rgba(${90 + r() * 40},${55 + r() * 20},${25},${0.35 + r() * 0.3})`; ctx.lineWidth = 1 + r() * 1.5;
      ctx.beginPath(); ctx.moveTo(0, y);
      for (let x = 0; x <= w; x += 8) ctx.lineTo(x, y + Math.sin(x * 0.05 + y * 0.3) * 2);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(60,30,10,0.5)'; ctx.beginPath(); ctx.ellipse(w * 0.65, h * 0.4, 7, 4, 0.2, 0, Math.PI * 2); ctx.fill();
  });
}

/** Tüy pulları (beyaz zemin üstüne hafif gölgeli yaylar, vertex rengiyle çarpılır). */
export function scallopTexture() {
  return canvasTex('scallop', 256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h);
    const s = 32;
    for (let row = 0; row < h / (s * 0.5) + 2; row++) {
      for (let col = -1; col < w / s + 2; col++) {
        const x = col * s + (row % 2 ? s / 2 : 0), y = row * s * 0.5;
        const g = ctx.createRadialGradient(x, y - s * 0.15, s * 0.1, x, y, s * 0.6);
        g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.8, 'rgba(0,0,0,0.04)'); g.addColorStop(1, 'rgba(0,0,0,0.16)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, s * 0.6, 0, Math.PI); ctx.fill();
      }
    }
  }, { repeat: [4, 3] });
}

/** Tiktak'ın göğsündeki saat kadranı. */
export function clockFaceTexture() {
  return canvasTex('clockface', 256, 256, (ctx, w, h) => {
    const cx = w / 2, cy = h / 2, R = w / 2;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R);
    g.addColorStop(0, '#fbf5e6'); g.addColorStop(0.85, '#efe2c2'); g.addColorStop(1, '#c9a865');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#3a2a18'; ctx.fillStyle = '#3a2a18';
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * Math.PI * 2, big = i % 5 === 0;
      const r0 = R * (big ? 0.74 : 0.8), r1 = R * 0.86;
      ctx.lineWidth = big ? 4 : 1.5;
      ctx.beginPath(); ctx.moveTo(cx + Math.sin(a) * r0, cy - Math.cos(a) * r0); ctx.lineTo(cx + Math.sin(a) * r1, cy - Math.cos(a) * r1); ctx.stroke();
    }
    ctx.font = 'bold 30px Georgia, serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const nums = { 0: 'XII', 3: 'III', 6: 'VI', 9: 'IX' };
    for (const [k, t] of Object.entries(nums)) {
      const a = (k / 12) * Math.PI * 2;
      ctx.fillText(t, cx + Math.sin(a) * R * 0.56, cy - Math.cos(a) * R * 0.56);
    }
    ctx.strokeStyle = 'rgba(160,120,50,0.6)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cx, cy, R * 0.3, 0, Math.PI * 2); ctx.stroke();
  });
}

/** Fırçalanmış metal için ince çizgi dokusu (pürüzlülük haritası). */
export function brushedTexture() {
  return canvasTex('brushed', 128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, w, h);
    const r = rng(9);
    for (let y = 0; y < h; y++) { const v = 110 + r() * 50; ctx.fillStyle = `rgb(${v},${v},${v})`; ctx.fillRect(0, y, w, 1); }
  }, { repeat: [2, 2], srgb: false });
}

/** Saç tutamı dokusu: tutam boyunca uzanan ince tel çizgileri (tüp UV'sinde v = uzunluk). */
export function hairStrandTexture() {
  return canvasTex('hairstrand', 256, 64, (ctx, w, h) => {
    ctx.fillStyle = '#e6e6e6'; ctx.fillRect(0, 0, w, h);
    const r = rng(17);
    for (let i = 0; i < 260; i++) {
      const x = r() * w, v = 205 + r() * 50;
      ctx.strokeStyle = `rgb(${v},${v},${v})`; ctx.lineWidth = 0.6 + r() * 1.4;
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.bezierCurveTo(x + (r() - 0.5) * 6, h * 0.33, x + (r() - 0.5) * 6, h * 0.66, x + (r() - 0.5) * 4, h); ctx.stroke();
    }
  }, { repeat: [3, 1], srgb: false });
}

/** Göz akı: önde temiz beyaz, yanlara doğru hafif pembe ve ince damarlar (küre UV'si, ön u=0.25). */
export function scleraTexture() {
  return canvasTex('sclera', 512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#f2d9d2'; ctx.fillRect(0, 0, w, h);
    const g = ctx.createRadialGradient(w * 0.25, h * 0.5, 0, w * 0.25, h * 0.5, w * 0.2);
    g.addColorStop(0, '#fbf8f4'); g.addColorStop(0.6, '#f8f2ec'); g.addColorStop(1, 'rgba(248,240,232,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    const r = rng(23);
    for (let i = 0; i < 26; i++) {
      const side = r() > 0.5 ? 1 : -1;
      let x = w * (0.25 + side * (0.2 + r() * 0.05)), y = h * (0.35 + r() * 0.3);
      ctx.strokeStyle = `rgba(200,80,80,${0.05 + r() * 0.07})`; ctx.lineWidth = 0.6 + r() * 0.8;
      ctx.beginPath(); ctx.moveTo(x, y);
      for (let k = 0; k < 6; k++) { x -= side * (4 + r() * 6); y += (r() - 0.5) * 8; ctx.lineTo(x, y); }
      ctx.stroke();
    }
  });
}
