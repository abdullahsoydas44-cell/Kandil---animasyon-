# Kandil – Ders Animasyonları (Three.js)

Stilize low-poly, sinematik 3D ders videoları. Kareler gerçek zamanlı değil, sabit zaman adımıyla
(1/30 sn) headless Chromium'da üretilir ve ffmpeg ile H.264 MP4'e çevrilir. Müzik tamamen kodla sentezlenir.

```bash
npm install
```

## HİCRET ders videosu (3 dk) – `videolar/hicret.mp4`

**Kural:** Peygamberimiz, Hz. Ebubekir, Hz. Ali, sahabe ve melekler hiçbir biçimde (figür, siluet, gölge) gösterilmez;
ışık, mekân, ayak izi, kapı ve kandil gibi sembollerle anlatılır. İnsan figürü yalnızca 4. ve 6. sahnedeki
Mekkeli müşrikler için kullanılır (yüzsüz, uzak/orta mesafe). Develer binicisizdir. Görüntüde Arapça yazı yoktur.

| Dosya | Görev |
|---|---|
| `src/hicret/sahneler.json` | **Düzenlenebilir** sahne tanımları: başlık, süre, geçiş, anlatım cümleleri, anlatım MP3 yolu |
| `araclar/zamanla.cjs` | Zaman çizelgesi (`src/hicret/zaman-cizelgesi.json`), `videolar/hicret.srt`, `videolar/hicret-anlatim.txt` üretir |
| `src/hicret/sahneler/s1…s9-*.js` | Her sahne ayrı modül (tek sahne düzeltilebilir) |
| `src/hicret/ortak/` | Ortak modüller: gökyüzü, arazi, figürler, yapılar, harita, Sevr ortamı |
| `src/hicret/main.js` | Katmanlar, geçişler (çapraz/kararma), altyazı bandı, sahne başlıkları |
| `ses/sesMotoru.cjs` | Tekrar kullanılabilir ses motoru (ney, pad, drone, telli, bendir, rüzgâr, kum, at nalı…) |
| `ses/hicret-muzik.cjs` | 3 dakikalık Hicaz havasında fon müziği + ortam sesleri |
| `araclar/hicret-render.cjs` | Hepsini çalıştırır: zamanlama → müzik → parçalı/paralel render → birleştirme |

```bash
node araclar/hicret-render.cjs            # tam video (parçalar output/hicret/ altında, kaldığı yerden devam eder)
node araclar/hicret-render.cjs --parca=s6 # yalnızca 6. sahneyi yeniden render edip yeniden birleştir
node render.cjs --page=hicret.html --query=sahne=s4 --frames=1800 --scale=0.5 --out=preview   # tek kare önizleme
```

### Anlatıcı sesi eklemek
1. Her sahnenin MP3'ünü örn. `ses/anlatim/s2.mp3` olarak koyun ve `src/hicret/sahneler.json` içinde ilgili sahnenin `"ses"` alanına yazın.
2. `node araclar/hicret-render.cjs` çalıştırın: sahne süreleri ses uzunluğuna göre (gerekirse) uzar, altyazı/SRT, müzik ve görüntü buna göre yeniden üretilir.
   (Ses dosyalarını videoya karıştırma adımı henüz yok; müzik anlatıma yer bırakacak seviyede, yaklaşık −25 LUFS.)

## Diğer videolar
- `index.html` + `src/scene.js` → Sevr Mağarası (30 sn): `node render.cjs`
- `karakter.html` + `src/karakter.js` → Karakter denemesi (20 sn): `node render.cjs --page=karakter.html --duration=20 --mp4=videolar/karakter-deneme.mp4 --audio=videolar/karakter-deneme-muzik.wav`
