import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { expect } from 'vitest';

/**
 * Simge testlerinin PNG okuyucusu (sharp'sız: testler sitenin paketine bağlı olmasın). Menü çubuğu şablonu
 * (desktop/trayIcon.test.ts) ve Android'in bildirim simgesi (ui/notificationIcon.test.ts) kullanır.
 */
const paeth = (a: number, b: number, c: number) => {
  const p = a + b - c;
  const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
};
/** 8 bit RGBA, taramasız PNG'nin pikselleri (sharp'ın çıktısı; test sharp'sız çalışsın diye elle açılır). */
export function rgbaPixels(file: string): { width: number; height: number; data: Buffer } {
  const png = readFileSync(file);
  const [width, height] = [png.readUInt32BE(16), png.readUInt32BE(20)];
  expect({ depth: png[24], colorType: png[25], interlace: png[28] }).toEqual({ depth: 8, colorType: 6, interlace: 0 });
  const parts: Buffer[] = [];
  for (let at = 8; at < png.length; at += 12 + png.readUInt32BE(at)) {
    if (png.toString('latin1', at + 4, at + 8) === 'IDAT') parts.push(png.subarray(at + 8, at + 8 + png.readUInt32BE(at)));
  }
  const raw = inflateSync(Buffer.concat(parts));
  const stride = width * 4;
  const data = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const a = x >= 4 ? data[y * stride + x - 4] : 0;
      const b = y > 0 ? data[(y - 1) * stride + x] : 0;
      const c = x >= 4 && y > 0 ? data[(y - 1) * stride + x - 4] : 0;
      const predictor = [0, a, b, (a + b) >> 1, paeth(a, b, c)][filter];
      data[y * stride + x] = (raw[y * (stride + 1) + 1 + x] + predictor) & 0xff;
    }
  }
  return { width, height, data };
}
/** Bir satırın alfasındaki tepeler (eşit komşular tek sayılır): soldan sağa. */
export function peaks(row: number[]): number[] {
  const flat = row.filter((value, index) => index === 0 || value !== row[index - 1]);
  return flat.filter((value, index) => index > 0 && index < flat.length - 1 && value > flat[index - 1] && value > flat[index + 1]);
}
