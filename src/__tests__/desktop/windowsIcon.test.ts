// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { BODY, OCCUPANCY, SCREEN_SCALE, WINDOWS_SIZES, smallPlacement, smallScale, tileIconSvg } from '../../../scripts/simge-turetme.mjs';

/**
 * Windows simgesi (MASAUSTU_WINDOWS.md 7.9; Codeyzer Screen'in Kasım 2026'da görev çubuğunda onaylanan yöntemi): görev
 * çubuğunun boyutlarında (%100 → 24, %150 → 36, %200 → 48 px) düz küçültülen karoda ince çizgiler iki soluk sütuna
 * bölünüyordu. Küçük boyutlar hedef boyutta çizilir; 16–48 px'te işaret tek parça büyür ve kilit gövdesinin kenarları piksel
 * sınırına oturur, 64–256 px ana çizimdir. Biri .ico'yu düz küçültmeyle yeniden üretirse ya da boyut eksilirse burada
 * kırmızı yanar.
 */
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const ICO = path.join(ROOT, 'desktop', 'windows', 'icon.ico');
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function readIco(file: string) {
  const ico = readFileSync(file);
  expect(ico.readUInt16LE(0)).toBe(0);
  expect(ico.readUInt16LE(2)).toBe(1);
  return Array.from({ length: ico.readUInt16LE(4) }, (_, index) => {
    const entry = 6 + 16 * index;
    const png = ico.subarray(ico.readUInt32LE(entry + 12), ico.readUInt32LE(entry + 12) + ico.readUInt32LE(entry + 8));
    return { size: ico.readUInt8(entry) || 256, bpp: ico.readUInt16LE(entry + 6), png };
  });
}

describe('Windows uygulama simgesi', () => {
  it('paket simgeyi bu .ico\'dan alır', () => {
    expect(JSON.parse(readFileSync(path.join(ROOT, 'desktop', 'package.json'), 'utf8')).build.win.icon).toBe('windows/icon.ico');
  });

  it('görev çubuğu, başlık çubuğu, bildirim alanı ve büyük kullanım boyutlarının hepsi var; 32 bitlik PNG, ölçüsü doğru', () => {
    const entries = readIco(ICO);
    expect(entries.map((entry) => entry.size)).toEqual([16, 20, 24, 30, 32, 36, 40, 48, 64, 96, 128, 256]);
    expect(WINDOWS_SIZES).toEqual(entries.map((entry) => entry.size));
    for (const { size, bpp, png } of entries) {
      expect(bpp, `${size} px`).toBe(32);
      expect(png.subarray(0, 8).equals(PNG_SIGNATURE), `${size} px PNG değil`).toBe(true);
      expect([png.readUInt32BE(16), png.readUInt32BE(20), png[25]], `${size} px`).toEqual([size, size, 6]);
    }
  });

  it('büyütme Screen\'in onaylanan çarpanıdır, Pass\'in işaretinin doluluğuna göre: 16 px\'te ×1,19, 48 px\'te ×1,02; 64 ve üstü ölçeksiz', () => {
    expect(OCCUPANCY).toBeCloseTo(0.884, 3);
    expect(smallScale(16)).toBeCloseTo(SCREEN_SCALE[16] * OCCUPANCY, 10);
    expect(smallScale(16)).toBeCloseTo(1.19, 2);
    expect(smallScale(48)).toBeCloseTo(1.02, 2);
    for (const size of [64, 96, 128, 256]) expect(smallPlacement(size)).toEqual({ a: 1, tx: 0, ty: 0 });
  });

  it('16–48 px: tek tip ölçek; gövdenin genişliği tam piksel, sol ve üst dış kenarı piksel sınırında; işaret karonun içinde en az 1 px pay bırakır', () => {
    for (const size of WINDOWS_SIZES.filter((size) => size <= 48)) {
      const unit = size / 64;
      const { a, tx, ty } = smallPlacement(size);
      expect(Math.abs(a / smallScale(size) - 1), `${size} px: ölçek çarpandan uzak`).toBeLessThan(0.08);
      const px = (value: number, shift: number) => (a * value + shift) * unit;
      const width = BODY.width * a * unit;
      expect(Math.abs(width - Math.round(width)), `${size} px genişlik`).toBeLessThan(1e-9);
      expect(Math.abs(px(BODY.left, tx) - Math.round(px(BODY.left, tx))), `${size} px sol`).toBeLessThan(1e-9);
      expect(Math.abs(px(BODY.top, ty) - Math.round(px(BODY.top, ty))), `${size} px üst`).toBeLessThan(1e-9);
      // İşaretin sınırı (çizgi dahil): x 15,4–48,6, y 10,9–53,6 (sitenin Logo.astro'su ile aynı)
      for (const [value, shift] of [[15.4, tx], [10.9, ty]]) expect(px(value, shift), `${size} px üst/sol pay`).toBeGreaterThanOrEqual(1);
      for (const [value, shift] of [[48.6, tx], [53.6, ty]]) expect(size - px(value, shift), `${size} px alt/sağ pay`).toBeGreaterThanOrEqual(1);
    }
  });

  it('çizim aynı işaret: yalnız matrix(a 0 0 a tx ty) eklenir, karo ve şekiller değişmez', () => {
    const svg = tileIconSvg(24);
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="24" height="24" viewBox="0 0 64 64">/);
    expect(svg).toContain('<rect width="64" height="64" rx="16" fill="#12151A"/>');
    expect(svg).toMatch(/<g transform="matrix\(([\d.]+) 0 0 \1 -?[\d.]+ -?[\d.]+\)">/);
    expect(tileIconSvg(64)).toContain('<g transform="matrix(1 0 0 1 0 0)">');
  });

  it('üretim betiği depoda ve .ico\'yu bu yöntemle yazar', () => {
    const generator = readFileSync(path.join(ROOT, 'scripts', 'uygulama-simgeleri.mjs'), 'utf8');
    expect(generator).toContain('WINDOWS_SIZES.map(async (size) => ({ size, png: await sharp(Buffer.from(tileIconSvg(size))).png().toBuffer() }))');
    expect(generator).toContain("writeFileSync(path.join(ROOT, 'desktop/windows/icon.ico'), icoContainer(windows));");
  });
});
