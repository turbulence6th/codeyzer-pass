import { encode } from 'uqr';

/** Test için QR'ın piksel görüntüsü (RGBA), bir ekran görüntüsündeki gibi: arka planın üstünde, kenar boşluklu. */
export interface QrResmiSecenekleri {
  /** Bir modülün piksel genişliği. */
  scale?: number;
  /** Görüntünün boyu; verilmezse QR'ın kendisi kadar (sessiz bölgeyle). */
  width?: number;
  height?: number;
  /** QR'ın sol üst köşesi. */
  x?: number;
  y?: number;
  /** Koyu zeminde açık renkli QR (koyu temalı siteler). */
  invert?: boolean;
  /** Arka plan: saydam (PNG'deki gibi alfa 0) ya da gri. */
  background?: 'transparent' | 'grey';
}

export function qrResmi(text: string, options: QrResmiSecenekleri = {}): { data: Uint8ClampedArray; width: number; height: number } {
  const scale = options.scale ?? 6;
  const { data: modules, size } = encode(text, { border: 4 });
  const side = size * scale;
  const width = options.width ?? side;
  const height = options.height ?? side;
  const x0 = options.x ?? 0;
  const y0 = options.y ?? 0;
  const pixels = new Uint8ClampedArray(width * height * 4);
  const dark = options.invert ? 240 : 20;
  const light = options.invert ? 20 : 250;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const inside = x >= x0 && x < x0 + side && y >= y0 && y < y0 + side;
      if (inside) {
        const on = modules[Math.floor((y - y0) / scale)][Math.floor((x - x0) / scale)];
        pixels.fill(on ? dark : light, i, i + 3);
        pixels[i + 3] = 255;
      } else if (options.background === 'grey') {
        pixels.fill(128, i, i + 3);
        pixels[i + 3] = 255;
      }
    }
  }
  return { data: pixels, width, height };
}
