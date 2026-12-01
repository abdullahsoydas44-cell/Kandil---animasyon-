// Ortak sahne kurulumu (ışık, ortam yansıması, zemin, kamera açıları).
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

let ENV = null;
export function envMap(renderer) {
  if (!ENV) {
    const pm = new THREE.PMREMGenerator(renderer);
    ENV = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
  }
  return ENV;
}

export function createRenderer(canvas, { dpr = Math.min(2, window.devicePixelRatio || 1), alpha = false } = {}) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true, alpha });
  r.setPixelRatio(dpr);
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.toneMapping = THREE.NeutralToneMapping;
  r.toneMappingExposure = 0.95;
  r.shadowMap.enabled = true;
  r.shadowMap.type = THREE.PCFSoftShadowMap;
  return r;
}

function skyTexture(top = '#8fc1f0', bottom = '#fbe7c6') {
  const c = document.createElement('canvas'); c.width = 4; c.height = 256;
  const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, top); gr.addColorStop(0.65, '#cfe3f4'); gr.addColorStop(1, bottom);
  g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Sinematik "stüdyo" sahnesi: sıcak ana ışık, mavi kontur ışığı, yumuşak dolgu, gölge yakalayan zemin. */
export function createStage(renderer, { size = 1.6, background = true, shadowSize = 2048 } = {}) {
  const scene = new THREE.Scene();
  scene.environment = envMap(renderer);
  scene.environmentIntensity = 0.55;
  if (background) scene.background = skyTexture();
  scene.add(new THREE.HemisphereLight('#dfeeff', '#a2876a', 0.9));
  const key = new THREE.DirectionalLight('#fff1dc', 2.6);
  key.position.set(1.6, 3.0, 2.4).multiplyScalar(size);
  key.castShadow = true;
  key.shadow.mapSize.set(shadowSize, shadowSize);
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  key.shadow.radius = 4;
  const sc = key.shadow.camera; sc.left = -size; sc.right = size; sc.top = size * 1.4; sc.bottom = -size * 0.3; sc.near = 0.1; sc.far = 12 * size;
  scene.add(key);
  const rim = new THREE.DirectionalLight('#9cc4ff', 1.6);
  rim.position.set(-2.2, 2.0, -2.4).multiplyScalar(size);
  scene.add(rim);
  const fill = new THREE.DirectionalLight('#ffe2c8', 0.55);
  fill.position.set(-2, 1, 2.5).multiplyScalar(size);
  scene.add(fill);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(2.2 * size, 64), new THREE.MeshStandardMaterial({ color: '#e9dfcf', roughness: 0.95 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
  return { scene, key, rim, fill, ground };
}

/** Görünüş adına göre kamerayı karaktere çevirir. */
export const VIEWS = {
  on: { az: 0, el: 4 },
  yan: { az: 90, el: 4 },
  ucdortte: { az: 35, el: 8 },
  arka: { az: 180, el: 6 },
  ust: { az: 25, el: 35 },
};
export function frame(camera, view, { height, focus = 0.5, dist = 2.2, target = null }) {
  const v = typeof view === 'string' ? VIEWS[view] : view;
  const az = THREE.MathUtils.degToRad(v.az), el = THREE.MathUtils.degToRad(v.el);
  const t = target || new THREE.Vector3(0, height * focus, 0);
  const d = height * dist;
  camera.position.set(t.x + Math.sin(az) * Math.cos(el) * d, t.y + Math.sin(el) * d, t.z + Math.cos(az) * Math.cos(el) * d);
  camera.lookAt(t);
  camera.updateProjectionMatrix();
  return t;
}
