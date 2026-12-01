// 4. Dârünnedve'de karar: gece, meşalelerle aydınlanan taş toplantı salonu; çember hâlinde oturan
// yüzsüz, cüppeli müşrik figürleri (orta mesafe); ortadaki ateşin titreyen gölgeleri; kamera yavaşça döner.
import * as THREE from 'three';
import { makeSeated, makeTorch, blob, seg } from '../ortak/figurler.js';
import { faceColors, makeRand, mat, smoothstep, bake } from '../ortak/yardimci.js';

export async function create({ W, H, dur }) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x050302);
  scene.fog = new THREE.FogExp2(new THREE.Color(0x0e0806), 0.035);
  const camera = new THREE.PerspectiveCamera(42, W / H, 0.1, 200);
  const rand = makeRand(4);
  const R = 7.5, HW = 4.4;

  // taş duvar (sıra sıra bloklar), zemin, ahşap tavan kirişleri
  const stone = [new THREE.Color('#6a5444'), new THREE.Color('#5a4638'), new THREE.Color('#77604c')];
  const room = new THREE.Group();
  const wallGeo = faceColors(new THREE.CylinderGeometry(R, R, HW, 36, 8, true), (c, x, y, z) => {
    c.copy(stone[Math.floor(rand() * 3)]).multiplyScalar(0.8 + 0.3 * rand());
  });
  const wall = new THREE.Mesh(wallGeo, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95, side: THREE.BackSide }));
  wall.position.y = HW / 2; room.add(wall);
  const floorGeo = faceColors(new THREE.CircleGeometry(R, 36, 0, Math.PI * 2).rotateX(-Math.PI / 2), (c) => { c.copy(stone[Math.floor(rand() * 3)]).multiplyScalar(0.55 + 0.2 * rand()); });
  room.add(new THREE.Mesh(floorGeo, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1 })));
  const ceil = new THREE.Mesh(new THREE.CircleGeometry(R, 36).rotateX(Math.PI / 2), mat('#1a120c')); ceil.position.y = HW; room.add(ceil);
  for (let i = 0; i < 9; i++) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(R * 2, 0.28, 0.3), mat('#3a2616'));
    b.position.set(0, HW - 0.2, -R + (i + 0.5) * (2 * R / 9)); room.add(b);
  }
  // sütunlar
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, HW, 8), mat('#5e4a3a'));
    col.position.set(Math.cos(a) * 6.8, HW / 2, Math.sin(a) * 6.8); room.add(col);
  }
  // kapı boşluğu (karanlık)
  const door = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 2.6), new THREE.MeshBasicMaterial({ color: 0x020101 }));
  door.position.set(0, 1.3, R - 0.05); door.rotation.y = Math.PI; room.add(door);
  const baked = bake(room);
  scene.add(baked);
  baked.traverse((o) => { if (o.isMesh) { o.receiveShadow = true; o.castShadow = false; } });

  // halılar ve oturan figürler (müşrik meclisi)
  const rugCols = ['#6a2a24', '#2e3a5a', '#5a3a1e', '#4a2a3e', '#3a4a2e'];
  const robes = ['#3a2a26', '#4a3a30', '#2e3440', '#5a3a2a', '#3e3428', '#463036'];
  const cloaks = ['#2a1e1a', '#3a2c22', '#1e2228', '#4a2e22'];
  const cloths = ['#d8ccb4', '#8a6a4a', '#5a4a3a', '#b8a080', '#3a3028'];
  const figures = [];
  const N = 11;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    const r = 3.1;
    const rug = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.04, 0.8), mat(rugCols[i % rugCols.length]));
    rug.position.set(Math.cos(a) * r, 0.02, Math.sin(a) * r); rug.rotation.y = -a; rug.receiveShadow = true; scene.add(rug);
    const f = makeSeated({ robe: robes[i % robes.length], cloak: rand() < 0.6 ? cloaks[i % cloaks.length] : null, wear: rand() < 0.55 ? 'sarik' : 'ortu', cloth: cloths[i % cloths.length], sash: '#5a2a22', skin: '#8a5e44' });
    f.root.position.set(Math.cos(a) * r, 0.04, Math.sin(a) * r);
    f.root.rotation.y = Math.atan2(-Math.cos(a), -Math.sin(a));
    f.root.scale.setScalar(1.05);
    scene.add(f.root);
    figures.push({ f, seed: rand() * 10, talk: rand() < 0.35 });
  }

  // ortada mangal ateşi (gölge düşüren ana ışık)
  const brazier = new THREE.Group();
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.25, 0.25, 10, 1), mat('#3a2a1e', { metalness: 0.3, roughness: 0.6 })); bowl.position.y = 0.62; brazier.add(bowl);
  for (let i = 0; i < 3; i++) { const leg = seg(0.025, 0.03, mat('#2a1e16'), 5); const a = i * 2.1; leg.position.set(Math.cos(a) * 0.22, 0.3, Math.sin(a) * 0.22); leg.scale.y = 0.62; leg.rotation.set(Math.sin(a) * 0.25, 0, -Math.cos(a) * 0.25); brazier.add(leg); }
  const embers = blob(0.33, 0.06, 0.33, new THREE.MeshBasicMaterial({ color: new THREE.Color(3.5, 0.9, 0.2) }), 1); embers.position.y = 0.74; brazier.add(embers);
  const flames = [];
  for (let i = 0; i < 7; i++) {
    const fm = new THREE.Mesh(new THREE.ConeGeometry(0.1 + rand() * 0.06, 0.5 + rand() * 0.3, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(4.5, 1.6, 0.35), transparent: true, opacity: 0.85, depthWrite: false }));
    const a = rand() * Math.PI * 2, r = rand() * 0.2;
    fm.position.set(Math.cos(a) * r, 0.95, Math.sin(a) * r); brazier.add(fm); flames.push({ fm, s: rand() * 9 });
  }
  scene.add(brazier);
  const fire = new THREE.PointLight(0xff8a3a, 22, 18, 1.5);
  fire.position.set(0, 1.2, 0); fire.castShadow = true;
  fire.shadow.mapSize.set(1024, 1024); fire.shadow.bias = -0.002; fire.shadow.radius = 4;
  scene.add(fire);
  // duvar meşaleleri
  const torches = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.82;
    const tr = makeTorch({ intensity: 3.2, distance: 8 });
    tr.group.position.set(Math.cos(a) * (R - 0.25), 1.75, Math.sin(a) * (R - 0.25));
    tr.group.rotation.z = Math.cos(a) * 0.35; tr.group.rotation.x = -Math.sin(a) * 0.35;
    scene.add(tr.group); torches.push(tr);
  }
  scene.add(new THREE.HemisphereLight(0x302030, 0x100806, 0.25));

  return {
    update(t) {
      // ateş titremesi
      const fl = 0.82 + 0.1 * Math.sin(t * 13.1) * Math.sin(t * 5.7) + 0.08 * Math.sin(t * 23.3 + 1);
      fire.intensity = 22 * fl;
      fire.position.set(0.06 * Math.sin(t * 7.3), 1.2 + 0.05 * Math.sin(t * 11), 0.06 * Math.cos(t * 6.1));
      for (const { fm, s } of flames) { fm.scale.set(1, 0.8 + 0.4 * Math.abs(Math.sin(t * 9 + s)), 1); fm.rotation.z = 0.2 * Math.sin(t * 5 + s); }
      for (const tr of torches) tr.update(t);
      // figürlerin küçük hareketleri: baş çevirme, konuşan el hareketi
      for (const { f, seed, talk } of figures) {
        f.headG.rotation.y = 0.25 * Math.sin(t * 0.4 + seed) + 0.15 * Math.sin(t * 0.13 + seed * 2);
        f.body.rotation.x = 0.05 + 0.03 * Math.sin(t * 0.5 + seed);
        if (talk) f.arms[1].rotation.x = -0.75 - 0.45 * Math.max(0, Math.sin(t * 0.9 + seed)) ;
      }
      const a = 0.35 + (t / dur) * 0.8;
      const r = 5.9 - 0.7 * smoothstep(0, dur, t);
      camera.position.set(Math.cos(a) * r, 2.3 - 0.3 * (t / dur), Math.sin(a) * r);
      camera.lookAt(0, 0.95, 0);
      camera.fov = 44; camera.updateProjectionMatrix();
      return { layers: [{ scene, camera, exposure: 1.1, bloom: 0.55, bloomThreshold: 0.9 }] };
    },
  };
}
