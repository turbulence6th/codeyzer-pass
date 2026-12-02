// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { bodyMetrics, DEVICES, geometry, MODELS, screenDims, SYSTEM_BARS } from './cihazlar.mjs';
import { contentBox, FG_SAFE_RATIO, frameMetrics, MAX_TEXT_SHARE, placeDevices, safeWindow, textShare } from './yerlesim.mjs';

const inside = (inner, outer, eps = 1e-6) =>
  inner.x >= outer.x - eps && inner.y >= outer.y - eps && inner.x + inner.width <= outer.x + outer.width + eps && inner.y + inner.height <= outer.y + outer.height + eps;

describe('cihaz geometrisi (promokit devices.geometry)', () => {
  it('çerçeve ekranın kısa kenarına oranlı, gövde ekranı her yandan sarar', () => {
    const g = geometry('ipad', 1376, 1032);
    const b = 1032 * MODELS.ipad.bezel;
    expect(g).toEqual({ left: -b, top: -b, right: 1376 + b, bottom: 1032 + b });
  });

  it('telefonun yan tuşları dikeyde sağda, yatayda üstte çıkıntı yapar', () => {
    const k = 440 * MODELS.iphone.keys;
    const b = 440 * MODELS.iphone.bezel;
    expect(geometry('iphone', 440, 956)).toEqual({ left: -b, top: -b, right: 440 + b + k, bottom: 956 + b });
    expect(geometry('iphone', 956, 440)).toEqual({ left: -b, top: -b - k, right: 956 + b, bottom: 440 + b });
  });

  it('ekran köşesi gövdenin köşesinden çerçeve kadar içeride, en az kısa kenarın %2,2’si (promokit)', () => {
    const m = bodyMetrics('android-tablet-8', 1024, 640);
    expect(m.screenRadius).toBeCloseTo(Math.max(640 * 0.022, m.radius - m.bezel * 1.15));
    expect(bodyMetrics('iphone', 440, 956).screenRadius).toBeGreaterThan(40);
  });

  it('bilinmeyen model hatadır', () => {
    expect(() => geometry('telefon-x', 100, 200)).toThrow(/bilinmeyen/);
  });

  it('köşegenden ekran boyu (promokit layout.screen_dims)', () => {
    const { width, height } = screenDims(10, 4 / 3);
    expect(Math.hypot(width, height)).toBeCloseTo(10);
    expect(width / height).toBeCloseTo(4 / 3);
  });

  it('her çekim cihazının modeli ve sistem çubukları tanımlı; güvenli alan payı çubukları taşır', () => {
    for (const [name, device] of Object.entries(DEVICES)) {
      if (!device.model) continue;
      expect(MODELS[device.model], name).toBeDefined();
      expect(SYSTEM_BARS[name], name).toBeDefined();
      const bars = SYSTEM_BARS[name];
      if (bars.island) expect(bars.island.top + bars.island.height, name).toBeLessThan(device.view.insets.top);
      if (bars.hole) expect(bars.hole.top + bars.hole.size, name).toBeLessThan(device.view.insets.top);
      expect(bars.home.bottom + bars.home.height, name).toBeLessThan(device.view.insets.bottom);
    }
  });
});

describe('yerleşim (promokit layout)', () => {
  it('içerik kutusu başlık bandının altından başlar ve karenin içinde kalır', () => {
    const box = contentBox(1080, 1920, 300);
    const m = frameMetrics(1080, 1920);
    expect(box.y).toBeCloseTo(m.top + 300 + m.gap);
    expect(inside(box, { x: 0, y: 0, width: 1080, height: 1920 })).toBe(true);
  });

  it('cihaz kutuya sığar, ortalanır ve ekranın oranı korunur', () => {
    const box = { x: 100, y: 400, width: 880, height: 1400 };
    const [placed] = placeDevices(box, [{ model: 'android-telefon', aspect: 412 / 915 }]);
    expect(inside(placed.body, box)).toBe(true);
    expect(inside(placed.screen, placed.body)).toBe(true);
    expect(placed.screen.width / placed.screen.height).toBeCloseTo(412 / 915);
    // Bir eksende kutuyu doldurur
    expect(Math.max(placed.body.width / box.width, placed.body.height / box.height)).toBeCloseTo(1);
    expect(placed.body.x + placed.body.width / 2).toBeCloseTo(box.x + box.width / 2);
  });

  it('iki cihaz gerçek boy oranında, yan yana ve gövdelerinin altı aynı çizgide', () => {
    const box = { x: 0, y: 0, width: 2000, height: 800 };
    const [tablet, phone] = placeDevices(box, [
      { model: 'ipad', aspect: 1376 / 1032 },
      { model: 'iphone', aspect: 440 / 956 },
    ]);
    expect(tablet.body.y + tablet.body.height).toBeCloseTo(phone.body.y + phone.body.height);
    expect(phone.body.x).toBeGreaterThan(tablet.body.x + tablet.body.width);
    const diagonal = (r) => Math.hypot(r.width, r.height);
    expect(diagonal(tablet.screen) / diagonal(phone.screen)).toBeCloseTo(MODELS.ipad.diag / MODELS.iphone.diag);
  });

  it('cihaz alta yaslanabilir', () => {
    const box = { x: 0, y: 0, width: 300, height: 1000 };
    const [placed] = placeDevices(box, [{ model: 'iphone', aspect: 440 / 956 }], { valign: 'bottom' });
    expect(placed.body.y + placed.body.height).toBeCloseTo(1000);
  });

  it('öne çıkan grafiğin düzeni ortadaki 16:9 kırpımın içinde kalır: tuval oranını koruyarak küçülür (render.feature_graphic)', () => {
    const win = safeWindow(1024, 500);
    // Genişlik 16:9 kırpımın genişliği, oran tuvalinki, ortada
    expect(win.width).toBeCloseTo(500 * FG_SAFE_RATIO);
    expect(win.width / win.height).toBeCloseTo(1024 / 500);
    expect(win.x).toBeCloseTo((1024 - win.width) / 2);
    expect(win.y).toBeCloseTo((500 - win.height) / 2);
    // Zaten 16:9'dan dar tuval küçülmez
    expect(safeWindow(800, 500)).toEqual({ x: 0, y: 0, width: 800, height: 500 });
  });

  it('Play’in yazı sınırı: tek satırlık başlık ve alt satır yatay ve dikey karede %20’nin altında', () => {
    for (const [W, H] of [
      [2560, 1440],
      [1080, 1920],
    ]) {
      const m = frameMetrics(W, H);
      const oneLine = m.title * 1.08 + m.lineGap + m.sub * 1.3;
      expect(textShare(oneLine, H), `${W}×${H}`).toBeLessThan(MAX_TEXT_SHARE);
    }
  });
});
