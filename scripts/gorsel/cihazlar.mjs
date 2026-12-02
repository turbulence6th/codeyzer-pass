// Cihazlar: uygulamanın hangi görünümde, hangi boyda çekileceği (DEVICES) ve pazarlama karesindeki gövdelerin oranları
// (MODELS). Oranlar ve gövde geometrisi Codeyzer Screen'in promokit/devices.py'sinden (TABLET, PHONE, TABLET8: ekranın KISA
// kenarına oranlı çerçeve ve köşe); çizim burada değil kare sayfasında CSS'le yapılır (sayfa/kare.mjs). Hiçbiri bir markanın
// tasarımı değildir, logo yoktur. Bu dosya tarayıcıda da çalışır (kare sayfası /kod/cihazlar.mjs olarak yükler).

/**
 * Gövde modelleri. diag: ekran köşegeni (inç; birden çok cihazlı karede boylar gerçek oranında), bezel ve radius: çerçeve
 * ve dış köşe (ekranın kısa kenarına oranla), keys: yan tuşların çıkıntısı (telefonda; dikeyde sağda), camera: çerçevedeki
 * ön kameranın yarıçapı (tablette; yatayda uzun kenarın ortasında). Telefonların kamerası ekranın içindedir: iPhone'da ada,
 * Android'de delik; onları ekran görüntüsünün sistem çubukları çizer (SYSTEM_BARS).
 */
export const MODELS = {
  iphone: { kind: 'telefon', diag: 6.9, bezel: 0.034, radius: 0.15, keys: 0.008, finish: 'titanyum' },
  'android-telefon': { kind: 'telefon', diag: 6.3, bezel: 0.034, radius: 0.13, keys: 0.008, finish: 'grafit' },
  ipad: { kind: 'tablet', diag: 13, bezel: 0.034, radius: 0.062, camera: 0.0068, finish: 'titanyum' },
  'android-tablet': { kind: 'tablet', diag: 10.95, bezel: 0.034, radius: 0.062, camera: 0.0068, finish: 'grafit' },
  // Play'in 7 inç bölmesi: küçük tabletlerdeki gibi kalın çerçeve (promokit TABLET8)
  'android-tablet-8': { kind: 'tablet', diag: 8, bezel: 0.06, radius: 0.075, camera: 0.0068, finish: 'grafit' },
};

/**
 * Uygulamanın çekildiği cihazlar: görünüm (?arayuz=), görünüm alanı (nokta), ölçek ve güvenli alan payları
 * (env(safe-area-inset-*): telefonda saat ve ada ya da kamera deliği, altta ana ekran çubuğu; payın içini sistem çubukları
 * doldurur). Boylar gerçek cihazlarınkidir: iPhone 6,9 inç 440×956 (App Store'un 1320×2868'i), iPad 13 inç yatay 1376×1032
 * (2752×2064), Pixel 9 412×915, 10 inç tablet 1280×800, 7–8 inç tablet 1024×640. Mac penceresi 1440×900, iki kat ölçek
 * (sitenin görüntüleri).
 */
export const DEVICES = {
  mac: { look: 'macos', view: { width: 1440, height: 900, scale: 2, mobile: false } },
  iphone: { look: 'ios', model: 'iphone', view: { width: 440, height: 956, scale: 3, mobile: true, insets: { top: 62, bottom: 34 } } },
  // Sitenin iPhone'u: simülatörden alınan görüntülerle (kilit ekranı) aynı boy, 6,3 inç 402×874 nokta (1206×2622)
  'iphone-site': { look: 'ios', model: 'iphone', view: { width: 402, height: 874, scale: 3, mobile: true, insets: { top: 62, bottom: 34 } } },
  ipad: { look: 'ios', model: 'ipad', view: { width: 1376, height: 1032, scale: 2, mobile: true, insets: { top: 24, bottom: 20 } } },
  'android-telefon': { look: 'android', model: 'android-telefon', view: { width: 412, height: 915, scale: 3, mobile: true, insets: { top: 36, bottom: 24 } } },
  'android-tablet': { look: 'android', model: 'android-tablet', view: { width: 1280, height: 800, scale: 2, mobile: true, insets: { top: 32, bottom: 24 } } },
  // Kısa ekran (compact): kasada listenin ilk kaydı açık kalır; ayrıntısı açılan kaydın bağlı uygulamaları ekrana sığmıyor,
  // "Son değişiklik" satırı alttan kesiliyordu
  'android-tablet-8': { look: 'android', model: 'android-tablet-8', compact: true, view: { width: 1024, height: 640, scale: 2, mobile: true, insets: { top: 32, bottom: 24 } } },
};

/**
 * Ekran görüntüsünün üstüne çizilen sistem çubukları (nokta): saat, simgeler, iPhone'un adası, Android telefonun kamera
 * deliği, altta ana ekran çubuğu. Simülatördeki gibi saat 9:41 (Türkçe sistemde 09:41).
 */
const IPHONE_BARS = { system: 'ios', island: { width: 126, height: 37, top: 11 }, clock: { size: 17, inset: 54 }, home: { width: 144, height: 5, bottom: 8 } };

export const SYSTEM_BARS = {
  iphone: IPHONE_BARS,
  'iphone-site': IPHONE_BARS,
  ipad: { system: 'ios', clock: { size: 13, inset: 24 }, home: { width: 316, height: 5, bottom: 7 } },
  'android-telefon': { system: 'android', hole: { size: 22, top: 7 }, clock: { size: 14, inset: 24 }, home: { width: 108, height: 4, bottom: 10 } },
  'android-tablet': { system: 'android', clock: { size: 13, inset: 24 }, home: { width: 160, height: 4, bottom: 10 } },
  'android-tablet-8': { system: 'android', clock: { size: 13, inset: 20 }, home: { width: 140, height: 4, bottom: 10 } },
};

export const clockText = (lang) => (lang === 'tr' ? '09:41' : '9:41');

/** Ekran boyu (genişlik, yükseklik) köşegenden ve orandan (promokit layout.screen_dims). */
export function screenDims(diag, aspect) {
  const width = (diag * aspect) / Math.sqrt(1 + aspect * aspect);
  return { width, height: width / aspect };
}

/**
 * Gövdenin ekranın sol üstüne göre kutusu (promokit devices.geometry): çerçeve her yanda, telefonun yan tuşları dikeyde
 * sağda, yatayda üstte çıkıntı yapar. Dönen değerler piksel; left ve top negatiftir.
 */
export function geometry(name, sw, sh) {
  const model = MODELS[name];
  if (!model) throw new Error(`bilinmeyen cihaz modeli: ${name}`);
  const u = Math.min(sw, sh);
  const b = u * model.bezel;
  const keys = u * (model.keys ?? 0);
  if (sw >= sh) return { left: -b, top: -b - keys, right: sw + b, bottom: sh + b };
  return { left: -b, top: -b, right: sw + b + keys, bottom: sh + b };
}

/** Çizim ölçüleri (piksel): çerçeve, dış köşe, ekran köşesi (promokit: max(u·0,022, R − b·1,15)), metal kenar, tuşlar. */
export function bodyMetrics(name, sw, sh) {
  const model = MODELS[name];
  const u = Math.min(sw, sh);
  const bezel = u * model.bezel;
  const radius = u * model.radius;
  return {
    bezel,
    radius,
    screenRadius: Math.max(u * 0.022, radius - bezel * 1.15),
    rim: Math.max(1, u * 0.0055),
    keys: u * (model.keys ?? 0),
    camera: u * (model.camera ?? 0),
  };
}
