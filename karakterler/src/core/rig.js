// İskelet kurucu: Parçaları bağlama pozunda (bind pose) kurar, malzemeye göre birleştirir,
// her verteks için kemik ağırlıklarını yazar ve paylaşılan bir "şablon" üretir.
// Aynı şablondan istenen sayıda karakter örneği (instance) çıkarılabilir:
// geometri ve malzemeler paylaşılır, her örneğin kendi iskeleti olur.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { normalizeGeometry } from './geometry.js';

export class RigBuilder {
  constructor() {
    this.boneDefs = [];   // { name, parent, pos: Vector3 (karakter uzayı) }
    this.boneMap = new Map();
    this.parts = [];
  }

  /** Kemik ekler. pos: bağlama pozundaki karakter-uzayı konumu. Bağlama pozunda bütün kemik dönüşleri sıfırdır. */
  bone(name, parent, pos) {
    const def = { name, parent, pos: new THREE.Vector3(...pos) };
    this.boneDefs.push(def);
    this.boneMap.set(name, def);
    return def;
  }

  pos(name) { return this.boneMap.get(name).pos.clone(); }

  /**
   * Parça ekler.
   * bind: 'kemikAdi'  → bütün verteksler tek kemiğe (rijit)
   *       (p: Vector3) => [['kemik', ağırlık], ...]  → verteks başına yumuşak ağırlık
   * group: aksesuar grupları ayrı mesh olur, böylece aç/kapa yapılabilir.
   */
  add(geo, material, bind, { group = 'govde', post = null, morphScale = 1 } = {}) {
    this.parts.push({ geo, material, bind, group, post, morphScale });
  }

  compile() {
    const index = new Map(this.boneDefs.map((b, i) => [b.name, i]));
    const buckets = new Map();
    const p = new THREE.Vector3();
    for (const part of this.parts) {
      const hasMorph = !!part.geo.morphAttributes?.position?.length;
      const g = normalizeGeometry(part.geo, part.material.vertexColors, hasMorph);
      const n = g.attributes.position.count;
      const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) {
        let inf;
        if (typeof part.bind === 'string') inf = [[part.bind, 1]];
        else { p.fromBufferAttribute(g.attributes.position, i); inf = part.bind(p); }
        inf = inf.filter(([, w]) => w > 1e-4).sort((a, b) => b[1] - a[1]).slice(0, 4);
        const tot = inf.reduce((s, [, w]) => s + w, 0) || 1;
        inf.forEach(([name, w], k) => {
          if (!index.has(name)) throw new Error(`Bilinmeyen kemik: ${name}`);
          si[i * 4 + k] = index.get(name); sw[i * 4 + k] = w / tot;
        });
      }
      if (part.post) { // ağırlıklar hesaplandıktan sonra uygulanan şekil dönüşümü (oran ayarı)
        const pa = g.attributes.position;
        for (let i = 0; i < n; i++) { p.fromBufferAttribute(pa, i); part.post(p); pa.setXYZ(i, p.x, p.y, p.z); }
        pa.needsUpdate = true;
        if (hasMorph && part.morphScale !== 1) { // göreli morph farkları da aynı ölçekle büyür
          for (const a of g.morphAttributes.position) for (let i = 0; i < a.count; i++) a.setXYZ(i, a.getX(i) * part.morphScale, a.getY(i) * part.morphScale, a.getZ(i) * part.morphScale);
        }
      }
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
      g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
      const key = `${part.group}|${part.material.uuid}`;
      if (!buckets.has(key)) buckets.set(key, { group: part.group, material: part.material, geos: [] });
      buckets.get(key).geos.push(g);
    }
    const meshes = [...buckets.values()].map(({ group, material, geos }) => {
      const geometry = mergeGeometries(geos, false);
      geometry.computeBoundingSphere();
      return { group, material, geometry };
    });
    return { boneDefs: this.boneDefs, meshes };
  }
}

/** Şablondan yeni bir örnek üretir: kendi kemikleri + paylaşılan geometri/malzemelerle SkinnedMesh'ler. */
export function instantiate(template, name) {
  const root = new THREE.Group();
  root.name = name;
  const bones = {};
  const list = [];
  for (const d of template.boneDefs) {
    const b = new THREE.Bone();
    b.name = d.name;
    if (d.parent) {
      const parent = template.boneDefs.find((x) => x.name === d.parent);
      b.position.copy(d.pos).sub(parent.pos);
      bones[d.parent].add(b);
    } else {
      b.position.copy(d.pos);
      root.add(b);
    }
    b.userData.bindPosition = b.position.clone();
    bones[d.name] = b;
    list.push(b);
  }
  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(list);
  const meshes = template.meshes.map(({ group, material, geometry }) => {
    const m = new THREE.SkinnedMesh(geometry, material);
    m.name = `${name}_${group}_${material.name || 'mat'}`;
    m.userData.group = group;
    m.castShadow = true;
    m.receiveShadow = true;
    m.frustumCulled = false; // pozlanınca sınır küresi değişir
    root.add(m);
    m.bind(skeleton, new THREE.Matrix4());
    return m;
  });
  return { root, bones, skeleton, meshes };
}

/** Bir nesneyi karakter-uzayındaki konumunu koruyarak kemiğe bağlar (bağlama pozunda). */
export function attachToBone(object, bone, template) {
  const def = template.boneDefs.find((d) => d.name === bone.name);
  object.position.sub(def.pos);
  bone.add(object);
  object.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return object;
}
