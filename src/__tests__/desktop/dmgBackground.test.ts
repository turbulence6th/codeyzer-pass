// @vitest-environment node
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Mac kurulum DMG'sinin arka planı (MASAUSTU_UYGULAMASI.md 7.7): desktop/mac/dmg-arka-plan.svg'den çizilen 660x420 ve
 * 1320x840 (Retina) görsel, desktop/package.json › build.dmg'deki pencere ve simge yerleriyle aynı düzen. Oklar
 * uygulama simgesinden (160,230) Uygulamalar kısayoluna (500,230) uzanır; biri değişirse öbürü de değişmeli.
 */
const DESKTOP = path.resolve(__dirname, '../../../desktop');
const dmg = JSON.parse(readFileSync(path.join(DESKTOP, 'package.json'), 'utf8')).build.dmg;
const svg = readFileSync(path.join(DESKTOP, 'mac', 'dmg-arka-plan.svg'), 'utf8');

/** PNG'nin ölçüsü (IHDR). */
function pngSize(file: string) {
  const bytes = readFileSync(file);
  expect(bytes.subarray(1, 4).toString('latin1')).toBe('PNG');
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

describe('Mac DMG arka planı', () => {
  it('görsel ve Retina eşi var; pencere görselin ölçüsünde', () => {
    const base = path.join(DESKTOP, dmg.background);
    const retina = base.replace(/\.png$/, '@2x.png');
    expect(existsSync(base) && existsSync(retina)).toBe(true);
    expect(pngSize(base)).toEqual({ width: 660, height: 420 });
    expect(pngSize(retina)).toEqual({ width: 1320, height: 840 });
    expect(dmg.window).toEqual({ width: 660, height: 420 });
    expect(svg).toMatch(/viewBox="0 0 660 420"/);
  });

  it('uygulama solda, Uygulamalar kısayolu sağda, okların iki ucunda', () => {
    expect(dmg.iconSize).toBe(100);
    expect(dmg.contents).toEqual([
      { x: 160, y: 230, type: 'file' },
      { x: 500, y: 230, type: 'link', path: '/Applications' },
    ]);
    const xs = [...svg.matchAll(/<path d="M([\d.]+) [\d.]+ L([\d.]+) 230 L/g)].flatMap((m) => [Number(m[1]), Number(m[2])]);
    expect(xs.length).toBeGreaterThan(0);
    expect(Math.min(...xs)).toBeGreaterThan(160 + 100 / 2);
    expect(Math.max(...xs)).toBeLessThan(500 - 100 / 2);
  });

  it('dil metni yok: tek yazı marka adı (macOS arka planı kullanıcının diline göre değiştiremez)', () => {
    const body = svg.replace(/<!--[\s\S]*?-->/g, '');
    const texts = [...body.matchAll(/<text[\s\S]*?<\/text>/g)].map((m) => m[0].replace(/<[^>]+>/g, '').trim());
    expect(texts).toEqual(['CodeyzerPass']);
  });
});
