# 5. Üretim Planı, Teknik Altyapı ve Maliyet

## 5.1 Önce açık bir tespit: Bu çalışma ortamında neler yapılabilir?

Bu hazırlık dosyalarının yazıldığı ortam bir bulut konteyneridir: 4 CPU çekirdeği, 15 GB RAM, **GPU yok**, Blender veya Unreal kurulu değil, sadece `ffmpeg`, Python ve Node var.

| İş | Burada yapılabilir mi? | Not |
|---|---|---|
| Senaryo, sahne tasarımı, diyalog, dinî eşleştirme | ✅ Yapıldı | Bu klasördeki dosyalar |
| Çekim listesi (CSV), storyboard görsel tarifleri, yapay zekâ istem rehberi | ✅ Yapılabilir | Sonraki adım |
| **Zamanlı animatik iskeleti** (pano görselleri + altyazı + süre, ffmpeg ile MP4) | ✅ Yapılabilir | Süre ve diyalog yoğunluğunu ölçmek için ideal |
| Blender için kaba blokaj (kamera, yerleşim) Python betikleri | ✅ Yazılabilir | Çalıştırma ve render sizin bilgisayarınızda yapılır |
| Öğretmen kılavuzu, durdur-sor etkinlikleri | ✅ Yapılabilir | |
| **Sinema kalitesinde 3D render** | ❌ Mümkün değil | Aşağıdaki hesaba bakınız |
| Seslendirme, mocap çekimi, müzik kaydı | ❌ | İnsan sanatçı ve stüdyo gerekir |

**Neden render burada mümkün değil?**
3:52 × 24 fps = **5.568 kare**. GPU'suz 4 çekirdekte stilize bir 1080p Cycles karesi en iyimser tahminle 10–20 dakika sürer. Bu da 930–1.860 saat, yani **39–77 gün kesintisiz render** demektir ve tek bir hata düzeltmesi bile bu süreyi tekrar gerektirebilir. Aynı iş RTX sınıfı bir GPU ile Unreal Engine 5'te **bir günden kısa sürede** biter.

## 5.2 Önerilen üretim hattı (hibrit 3D)

```
Senaryo kilidi ─► Dinî doğrulama-1 ─► Konsept & model sheet ─► Storyboard ─► Animatik (geçici ses)
     │                                                                             │
     └──────────────► Final seslendirme kaydı ◄──── Dinî doğrulama-2 (abdest/namaz blokajı)
                              │
Modelleme & rig (Blender) ─► Namaz/abdest mocap (uzman gözetiminde) ─► Animasyon (Blender)
                              │
          Işık & render (Unreal Engine 5, Movie Render Queue) ─► Kompozit (DaVinci Resolve / Blender)
                              │
          Müzik + ses tasarımı + miks ─► Renk düzeltme ─► Dinî doğrulama-3 ─► Teslim
```

| Aşama | Önerilen araç | Neden |
|---|---|---|
| Modelleme, rig, animasyon | **Blender** (ücretsiz) | Tam kontrol, karakter tutarlılığı |
| Hareket yakalama | Video tabanlı mocap (ör. Rokoko Vision, Move.ai türü servisler) veya kiralık mocap stüdyosu | **Namaz ve abdest hareketleri gerçek bir performanstan alınmalı.** Bu, doğruluğun en güvenli yoludur. |
| Ortamlar | Blender + hazır varlık kütüphaneleri (Quixel/Fab vb.) | Zamandan büyük tasarruf |
| Işık ve render | **Unreal Engine 5** (Lumen, Movie Render Queue) | Gerçek zamanlı, hızlı revizyon |
| Yapay zekâ (yardımcı) | Konsept görseli, gökyüzü ve uzak arka planlar, storyboard taslağı | **Karakterlerde ve ibadet sahnelerinde kullanılmaz** |
| Kurgu, renk, ses | DaVinci Resolve (ücretsiz sürüm yeterli) | Tek yazılımda kurgu, renk ve Fairlight ses |
| Dudak senkronu | Rig üzerinde elle veya ses tabanlı otomatik + elle düzeltme | Türkçe fonemler için elle kontrol gerekir |

> **Lisans notu:** Unreal Engine film ve doğrusal içerik için, yıllık geliri belirli bir eşiğin altındaki kişi ve kurumlara ücretsizdir. Karar vermeden önce Epic'in güncel lisans koşulları kontrol edilmelidir. Kullanılan her yapay zekâ aracının ticari kullanım koşulları da ayrıca kontrol edilmelidir. **Çocuk seslerinin yapay zekâyla klonlanması önerilmez.**

## 5.3 Takvim (önerilen senaryo B: 16 hafta)

| Hafta | İş |
|---|---|
| 1–3 | Senaryo kilidi, **dinî doğrulama-1**, konsept tasarım, model sheet, storyboard |
| 3–5 | Animatik (geçici sesle), süre kilidi, **dinî doğrulama-2** (abdest ve namaz blokajı) |
| 4–9 | Karakter modelleme, rig, ortamlar |
| 5 | Final seslendirme kaydı (animasyondan önce, dudak senkronu için) |
| 6 | Namaz ve abdest mocap çekimi (uzman gözetiminde) |
| 8–13 | Karakter animasyonu |
| 11–15 | Işık, render, kompozit |
| 12–15 | Özgün müzik, ses tasarımı |
| 15–16 | Renk, miks, **dinî doğrulama-3**, teslim |

## 5.4 Maliyet: üç senaryo

> Rakamlar **USD cinsinden kaba piyasa aralıklarıdır** (Türkiye ve Doğu Avrupa serbest çalışan ve küçük stüdyo fiyatları esas alınmıştır). TL karşılığı güncel kurla hesaplanmalı, bağlayıcı teklif için en az 3 stüdyodan fiyat alınmalıdır. Araç abonelik fiyatları sık değişir.

### A) Anahtar teslim stüdyo — "sinema kalitesi"
- **Toplam: ~90.000 – 200.000 $** · Süre: 4–6 ay
- Bütün süreç tek bir stüdyoda yürür. Kalite garantisi ve revizyon hakkı sözleşmeye bağlanır.
- Uygun olduğu durum: Kurumsal sponsor, TV veya platform yayını.

### B) Hibrit küçük ekip — **önerilen**
Ekip: yönetmen/yapımcı + 2–3 3D sanatçısı + 1–2 animatör + serbest çalışan ses ve müzik ekibi + dinî danışman.

| Kalem | Düşük | Yüksek |
|---|---|---|
| Ön yapım (konsept, storyboard, animatik) | 3.000 | 6.000 |
| Karakterler (Ali, Zemberek, Elif, anne, 4 kalabalık modeli: modelleme, doku, rig) | 9.000 | 15.500 |
| Ortamlar (7 mekân) | 8.000 | 16.000 |
| Mocap (namaz, abdest, temel hareketler) + temizleme | 1.000 | 3.000 |
| Karakter animasyonu (~180 sn karakterli çekim) | 11.000 | 22.000 |
| Işık, render, kompozit | 5.000 | 10.000 |
| Seslendirme (4–5 ses, stüdyo, çocuk sanatçı izinleri) | 1.500 | 3.500 |
| Özgün müzik (~4 dk) | 2.000 | 5.000 |
| Ses tasarımı ve miks | 1.500 | 3.500 |
| Dinî danışmanlık ve doğrulama (3 tur) | 500 | 1.500 |
| Proje yönetimi ve beklenmeyen giderler (%10) | 4.250 | 8.600 |
| **Toplam** | **~46.750 $** | **~94.600 $** |

- Süre: ~16 hafta.
- Donanım: En az 1 adet RTX 4080/4090 sınıfı GPU'lu iş istasyonu. Ekipte yoksa kiralama bütçesine yaklaşık 1.500–3.000 $ eklenir.
- Kalite: Sinema kalitesine yakın, yüksek nitelikli stilize 3D.

### C) Yapay zekâ destekli düşük bütçe
Ekip: 1 yönetmen + 1 3D genelci + serbest çalışan ses ve müzik.

| Kalem | Düşük | Yüksek |
|---|---|---|
| 3D genelci (2–3 ay, basit rig ve sınırlı animasyon) | 6.000 | 15.000 |
| Yapay zekâ araç abonelikleri (konsept, arka plan, video yardımcıları) | 500 | 2.000 |
| Seslendirme (yine gerçek sanatçılarla) | 1.500 | 3.000 |
| Müzik (lisanslı kütüphane veya küçük beste) | 500 | 2.000 |
| Dinî doğrulama | 500 | 1.000 |
| **Toplam** | **~9.000 $** | **~23.000 $** |

- Kalite: İyi bir YouTube/eğitim içeriği düzeyi. **"Sinema kalitesi" vaat edilemez.**
- Kritik risk: Yapay zekâ video araçları uzun sahnelerde **karakter tutarlılığını** (yüz, kıyafet, bağcık rengi) ve **namaz hareketlerinin doğruluğunu** (el konumu, sıra, kıble) güvenilir biçimde koruyamaz. Bu senaryoda bile Ali, Zemberek ve bütün namaz/abdest çekimleri 3D olarak üretilmelidir. Yapay zekâ sadece arka plan ve ara geçişlerde kullanılmalıdır.

### İsteğe bağlı ek: "Adım Adım Namaz" klibi (60–90 sn)
Aynı karakter ve mekânları kullanarak iki rekâtlık bir namazın bütün aşamalarını (okunan dualar dahil) yavaşça gösteren ayrı bir klip. Ana filmin hızını korur, sınıfta ayrıca kullanılır.
- Ek maliyet: B senaryosunda **~4.000–9.000 $** (varlıklar hazır olduğu için düşüktür).

## 5.5 Teslim özellikleri

| Öge | Değer |
|---|---|
| Ana dosya | MP4 · H.264 High · 1920×1080 · 16:9 · 24 fps · 12–16 Mbps |
| Ses | AAC 48 kHz, 320 kbps, stereo · Çevrim içi için −14 LUFS, TV için EBU R128 −23 LUFS |
| Master | ProRes 422 HQ (arşiv ve ileride yapılacak düzenlemeler için) |
| Altyazı | Türkçe SRT (işitme engelli izleyiciler için ses efektleri dahil) |
| Ek | Bölüm işaretleri (sahne başlangıçları), küçük resim, öğretmen kılavuzu PDF |

## 5.6 Riskler ve önlemler

| Risk | Etki | Önlem |
|---|---|---|
| Namaz hareketlerinde hata | Çok yüksek | Uzman gözetiminde mocap. Blokaj ve final aşamalarında ayrı onay. Yapay zekâyla üretilmemesi. |
| Tahiyyat metninin ders kitabıyla uyuşmaması | Yüksek | Doğrulama listesi madde 2, seslendirmeden **önce** |
| Karakter tutarsızlığı | Yüksek | Tek rig ve model sürümü, model sheet, tek kayıt seansı |
| M5'teki diyalog yoğunluğu | Orta | Animatikte gerçek sesle ölçüm, yedek kısa replik |
| Ezan veya müzik lisansı | Orta | Lisans belgeleri teslim paketine eklenir |
| Bütçe aşımı | Orta | Kalabalığın 4 modelle sınırlanması, arkadaşın sadece ses olması, hazır ortam varlıkları |
| Çocuk sanatçı çalışma koşulları | Orta | Veli izni, kısa seanslar, yasal düzenlemelere uyum |

## 5.7 Sıradaki adımlar (önerilen)

1. **Bu klasördeki senaryoyu okuyun ve dinî doğrulama listesini (04 · 4.8) bir DKAB öğretmeni veya ilahiyatçıyla tamamlayın.**
2. Bütçe senaryosunu seçin (A / B / C).
3. Burada hazırlanabilecekler: çekim listesi CSV'si, storyboard görsel tarifleri ve **zamanlı animatik iskeleti** (diyalog sürelerini gerçekçi biçimde test etmek için).
4. Stüdyo veya serbest çalışanlardan teklif almak için bu klasör doğrudan "brief" olarak kullanılabilir.
