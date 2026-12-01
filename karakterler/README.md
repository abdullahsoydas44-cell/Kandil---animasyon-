# Aşama 1 — Ali ve Tiktak 3D Karakter Modelleri (Three.js)

*Zamanın Beş Anahtarı* için iki ana karakterin gerçek zamanlı, hareket ettirilebilir 3D modelleri.
Bütün geometri kodla üretilir; dışarıdan model veya doku dosyası kullanılmaz.

![Ali model sayfası](ekran-goruntuleri/ali-model-sayfasi.png)
![Tiktak model sayfası](ekran-goruntuleri/tiktak-model-sayfasi.png)

## Çalıştırma

```bash
cd karakterler
npm install          # yalnızca three@0.170.0
npm start            # http://localhost:5173/viewer/  ve  /viewer/sheet.html?char=ali | tiktak
npm run screenshots  # ekran görüntülerini ve GLB dosyalarını yeniden üretir
```

`npm run screenshots` için Playwright ve Chromium gerekir. GPU olmayan makinelerde yazılımsal WebGL (SwiftShader) kullanılır.

## Dosyalar

| Dosya | İçerik |
|---|---|
| `src/characters/Ali.js` | **Ali'nin tek kaynak dosyası:** geometri, malzemeler, 42 kemik, yüz düzeneği, 8 ifade, 6 poz, 4 animasyon |
| `src/characters/Tiktak.js` | **Tiktak'ın tek kaynak dosyası:** geometri, malzemeler, 36 kemik, göz/gaga/tepe düzeneği, 7 ifade, 6 poz, 4 animasyon |
| `src/core/Character.js` | Ortak karakter sınıfı: poz, ifade geçişi, eklemeli animasyon katmanları, göz kırpma, GLB'ye klip dönüştürme |
| `src/core/rig.js` | İskelet kurucu: verteks ağırlıkları, malzemeye göre birleştirme, paylaşılan şablondan örnek üretme |
| `src/core/geometry.js` | Tüp, dişli, plaka gibi geometri yardımcıları |
| `src/core/textures.js` | Canvas ile üretilen dokular (yüz, iris, kot, örgü, tüy pulu, ahşap, saat kadranı) |
| `viewer/index.html` | Canlı görüntüleyici: karakter, görünüş, poz, ifade, animasyon, iskelet, aksesuar, GLB indirme |
| `viewer/sheet.html` | Model sayfası: 15 örnek tek renderer ile çizilir |
| `viewer/registry.js` | Bütün sahnelerin karakterleri çağırdığı tek kayıt |
| `tools/serve.mjs`, `tools/screenshots.mjs`, `tools/shot.mjs` | Statik sunucu ve görsel test betikleri |
| `ekran-goruntuleri/` | Model sayfaları, görüntüleyici ekran görüntüleri ve `ali-yuz-once-sonra.png` (yüz yenilemesinin karşılaştırması) |
| `disa-aktarim/ali.glb`, `tiktak.glb` | İskelet ve animasyon klipleriyle glTF 2.0 dışa aktarımı (Blender / Unreal'a aktarılabilir) |

## Kullanım (sonraki sahneler için)

```js
import { createAli } from '../src/characters/Ali.js';
import { createTiktak } from '../src/characters/Tiktak.js';

const ali = createAli({ backpack: true, watch: true });
scene.add(ali.root);
ali.setPose('eller_belde');            // notr, eller_belde, el_sallama, dusunme, sevinc, bind
ali.setExpression('mutlu', 0.3);       // 0,3 sn'de geçiş
ali.play('yuru');                      // nefes, el_salla, yuru, zipla
ali.bones.head.rotateY(0.2);           // kemiklere doğrudan erişim (update'ten sonra)
// her karede:
ali.update(dt);
```

- Aynı dosyadan istenen sayıda örnek oluşturulabilir. Geometri ve malzemeler paylaşılır, her örneğin kendi iskeleti olur.
- **Ali'nin yüzü:**
  - Heykel fırçalarıyla şekillendirilmiş kafa: göz çukuru, kaş kemeri, kafaya kaynaşmış burun (köprü, uç, kanatlar, delikler), ağız çevresi, çene ve yanaklar.
  - Kafa ağında 5 yüz kası biçim hedefi (morph target): `gulumseme`, `cene`, `somurtma`, `buzme`, `yanak`.
  - Gözlerde kapak kenarı ve kıvrımı, kirpikler, gözün iç köşesi ve damarlı göz akı var. Kaşlar tel tel; dudaklar parametrik.
  - Ciltte gözenek ve renk geçişleri (allık, burun ucu, çil) var.
  - Ayrıntılar `ALI_EXPRESSIONS` ve `sculpt()` içinde.
- **Tiktak'ın yüzü:** göz kapakları, bakış, gaga açıklığı, tepe tüyü ve sol gözün "dürbün" yakınlaştırması. Ayrıca kanat tüyleri ile kuyruk bıçakları yelpaze gibi tek tek açılır, kurma anahtarı sürekli döner ve göğüs saati gerçek saati gösterir.
- Poz değerleri derece cinsinden Euler açılarıdır (`[x, y, z]`). Dirsek gibi eğik menteşeler için `{ axis, angle }` kullanılır. `sym()` ve `side()` yardımcıları sağ tarafı otomatik olarak aynalar.

## Ölçümler

| | Ali | Tiktak |
|---|---|---|
| Üçgen | 121.118 | 42.012 |
| Çizim çağrısı | 51 | 37 |
| Kemik | 42 (beş parmağın her biri 2 kemik) | 36 (5+5 kanat tüyü, 7 kuyruk bıçağı) |
| Boy | ≈ 1,36 m | ≈ 0,42 m (tepe tüyü dahil) |

Ölçümlerin yöntemi:
- **Otomatik test:** Bütün poz × ifade kombinasyonları ve her animasyonun 2 saniyesi çalıştırıldı. NaN ya da konsol hatası çıkmadı.
- **GLB doğrulaması:** Her iki dosya da glTF 2.0 olarak doğrulandı ve iskelet ile 4 animasyonu içeriyor.

## Bilinen eksikler ve kararlar

- **Görsel düzey:** Modeller prosedürel olarak, ilkel şekillerden kurulmuştur. Referans görseldeki sinematik render seviyesinde değildir. Saç tüp tutamlardan oluşur, ciltte yüzey altı saçılması (SSS) yoktur. Sinema kalitesi için bu modeller Blender'da heykelleme ve doku için başlangıç (blokaj) olarak kullanılabilir.
- **Ayakkabı:** Metindeki tarif uygulandı: kırmızı bağcıklı beyaz spor ayakkabı. Referans görselde ayakkabılar kırmızıydı. Kırmızı topuk ve taban şeridi bu tasarıma bir göndermedir.
- **Referanstan eklenenler:** Referanstaki sırt çantası ve kol saati, kapatılabilir aksesuar olarak eklendi (`canta`, `saat`).
- **Namaz pozları bilinçli olarak eklenmedi.** Hareketlerin doğruluğu bir uzmanın gözetiminde, gerçek referansla doğrulanmalıdır (bkz. `../04-dini-icerik-ve-dogrulama.md`).
- **Henüz olmayanlar:** dudak senkronu için hece/fonem ağız şekilleri, IK (ayak kilitleme), kumaş simülasyonu.
- **İsim tutarsızlığı:** Ön hazırlık belgelerinde (`01`–`05`) kuşun adı hâlâ "Zemberek", şehrin adı "Saatkent". Mevcut dosyalara dokunulmadı.
- **Performans:** Bu ortamda GPU olmadığı için kare hızı gerçek bir ekran kartında ölçülmelidir.
