// Pazarlama karesinin yerleşimi: başlık bandı, içerik kutusu, cihazların kutuya sığdırılması. Codeyzer Screen'in
// promokit/layout.py'sindeki kurallar (place, content_box) ve render.py'deki öne çıkan grafik penceresi (FG_SAFE_RATIO).
// Kare sayfası başlığı gerçek yazı tipiyle ölçer, bandı buradan kurar; bu dosya tarayıcıda da çalışır.
import { geometry, MODELS, screenDims } from './cihazlar.mjs';

/** Play: yazı görselin %20'sini geçmez (Screen'in kuralı, test_store_shots_keep_caption_band_small). */
export const MAX_TEXT_SHARE = 0.2;

/** Play'in kapağı (öne çıkan grafik) bazı yerlerde ortadaki 16:9 pencereye kırpılır: düzen o pencerenin içinde kalır. */
export const FG_SAFE_RATIO = 16 / 9;

/**
 * Karenin ölçüleri (piksel), kısa kenara (u) oranlı: başlık ve alt satırın yazı boyu, kenar payları, başlıkla cihaz
 * arası, başlığın en geniş satırı. Dikey karede başlık daha iri (telefonda tam ekran bakılır); yatay karede başlık çoğunlukla
 * tek satıra sığar, bant dar kalır ve cihaz büyür (Play'in yazı sınırı da yatay tablet karelerinde sıkışıyordu).
 */
export function frameMetrics(W, H) {
  const u = Math.min(W, H);
  const portrait = H > W;
  const title = u * (portrait ? 0.074 : 0.058);
  return {
    title,
    sub: title * 0.44,
    lineGap: title * 0.3,
    top: u * (portrait ? 0.08 : 0.06),
    side: W * (portrait ? 0.07 : 0.06),
    gap: u * (portrait ? 0.05 : 0.04),
    bottom: u * (portrait ? 0.055 : 0.05),
    maxText: W * 0.86,
  };
}

/** Cihazların sığdırıldığı kutu: başlık bandının (ölçülmüş yüksekliği `band`) altından alt paya kadar. */
export function contentBox(W, H, band) {
  const m = frameMetrics(W, H);
  const y = m.top + band + m.gap;
  return { x: m.side, y, width: W - 2 * m.side, height: H - m.bottom - y };
}

/** Başlık bandının karedeki payı (Play'in yazı sınırı için). */
export const textShare = (band, H) => band / H;

/**
 * Cihazları kutuya yerleştirir (promokit place): ekranlar köşegenleriyle gerçek oranında, yan yana ve gövdelerin altı aynı
 * çizgide; grup kutuya sığdırılır ve ortalanır (valign: 'center' ya da 'bottom'). devices: [{ model, aspect }] →
 * [{ model, screen: {x, y, width, height}, body: {x, y, width, height} }] (piksel).
 */
export function placeDevices(box, devices, { gap = 0.06, valign = 'center' } = {}) {
  let cursor = 0;
  const laid = devices.map(({ model, aspect }) => {
    if (!MODELS[model]) throw new Error(`bilinmeyen cihaz modeli: ${model}`);
    const { width, height } = screenDims(MODELS[model].diag * 100, aspect);
    const g = geometry(model, width, height);
    const left = cursor - g.left;
    const top = -g.bottom;
    cursor += g.right - g.left;
    return { model, width, height, g, left, top };
  });
  const gapPx = laid.length > 1 ? (laid[0].g.right - laid[0].g.left) * gap : 0;
  laid.forEach((device, index) => (device.left += gapPx * index));
  const x0 = Math.min(...laid.map((d) => d.left + d.g.left));
  const x1 = Math.max(...laid.map((d) => d.left + d.g.right));
  const y0 = Math.min(...laid.map((d) => d.top + d.g.top));
  const y1 = 0;
  const scale = Math.min(box.width / (x1 - x0), box.height / (y1 - y0));
  const ox = box.x + (box.width - (x1 - x0) * scale) / 2 - x0 * scale;
  const free = box.height - (y1 - y0) * scale;
  const oy = box.y + (valign === 'bottom' ? free : free / 2) - y0 * scale;
  return laid.map(({ model, width, height, g, left, top }) => ({
    model,
    screen: { x: ox + left * scale, y: oy + top * scale, width: width * scale, height: height * scale },
    body: { x: ox + (left + g.left) * scale, y: oy + (top + g.top) * scale, width: (g.right - g.left) * scale, height: (g.bottom - g.top) * scale },
  }));
}

/**
 * Öne çıkan grafiğin düzen penceresi (promokit render.feature_graphic): düzen tuvalin oranını koruyarak ortadaki 16:9
 * kırpımın genişliğine küçülür ve ortalanır (yalnız yanları daraltmak geniş yazıyı cihaza bindirirdi); zemin her yerdedir.
 */
export function safeWindow(W, H, ratio = FG_SAFE_RATIO) {
  const k = Math.min(1, (H * ratio) / W);
  return { x: (W - W * k) / 2, y: (H - H * k) / 2, width: W * k, height: H * k };
}
