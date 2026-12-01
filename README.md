# Hicret Gecesi – Sevr Mağarası (Three.js animasyon)

30 sn, 1920x1080, 30 fps, stilize low-poly 3D animasyon. İnsan/peygamber/sahabe/melek tasviri yoktur.

- `src/scene.js` – sahne (gökyüzü, dağlar, mağara, örümcek ağı, güvercin yuvası, sis, kum, kamera yolu)
- `render.cjs` – headless Chromium ile kare kare (1/30 sn adım) render + ffmpeg ile H.264 MP4

```bash
npm install
node render.cjs                                   # -> output/hicret-gecesi-sevr.mp4
node render.cjs --frames=0,450,899 --scale=0.5 --out=preview   # önizleme kareleri
```
