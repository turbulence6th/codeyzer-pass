// @vitest-environment node
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { peaks, rgbaPixels } from '../png';
import { trayIcon } from '../../../desktop/src/trayIcon';
import { MARK, TILE } from '../../../scripts/simge-isareti.mjs';
import { BODY, MARK_EXTENT, TRAY_POINTS, monochromePixels, trayPlacement, traySvg } from '../../../scripts/simge-turetme.mjs';

/**
 * Menü çubuğu ve bildirim alanı simgesi (MASAUSTU_WINDOWS.md 7.9; 30 Kasım 2026, kullanıcının onayı): Windows'ta uygulamanın
 * `.ico`'su. Önceden eklentinin `logo32.png`'siydi, Windows onu bildirim alanının boyutuna (%100'de 16, %125'te 20, %150'de
 * 24 px) küçültüyordu. Electron `.ico` yolundan yüklenen görselde sistemin küçük simge ölçüsüne uyan girdiyi dosyadan alır:
 * dosya o boyutların hepsini küçük boyut yöntemiyle taşır. Seçimin kendisi Windows'ta, gerçek bildirim alanında görülür.
 * Mac'in menü çubuğunda işaretin kendisi (MASAUSTU_UYGULAMASI.md 7.4): karosuz, şablon görsel, üretici betiğin çıktısı.
 */
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

const PLACES = {
  packaged: false,
  resourcesPath: path.join('/paket', 'resources'),
  rendererDir: path.join('/depo', 'dist'),
  assetsDir: path.join('/depo', 'desktop', 'assets'),
  desktopDir: path.join('/depo', 'desktop'),
};

describe('bildirim alanı ve menü çubuğu simgesi', () => {
  it('Windows: paketli uygulamada kaynaklardaki .ico, geliştirmede depodaki', () => {
    expect(trayIcon({ ...PLACES, platform: 'win32', packaged: true })).toEqual({ file: path.join('/paket', 'resources', 'icon.ico'), template: false });
    expect(trayIcon({ ...PLACES, platform: 'win32' })).toEqual({ file: path.join('/depo', 'desktop', 'windows', 'icon.ico'), template: false });
  });

  it('macOS şablon görseli (sistem boyar), Linux eklentinin karolu logo32\'si: değişmedi', () => {
    expect(trayIcon({ ...PLACES, platform: 'darwin', packaged: true })).toEqual({ file: path.join('/depo', 'desktop', 'assets', 'trayTemplate.png'), template: true });
    expect(trayIcon({ ...PLACES, platform: 'linux', packaged: true })).toEqual({ file: path.join('/depo', 'dist', 'logo32.png'), template: false });
  });

  it('paket .ico\'yu kaynaklara "icon.ico" adıyla koyar; geliştirmenin yolu var', () => {
    const win = JSON.parse(readFileSync(path.join(ROOT, 'desktop', 'package.json'), 'utf8')).build.win as { icon: string; extraResources: { from: string; to: string }[] };
    expect(win.extraResources).toContainEqual({ from: 'windows/icon.ico', to: 'icon.ico' });
    expect(win.icon).toBe('windows/icon.ico');
    expect(existsSync(path.join(ROOT, 'desktop', 'windows', 'icon.ico'))).toBe(true);
  });

  it('.ico bildirim alanının bütün ölçeklerini taşır: %100 16, %125 20, %150 24, %200 32 px', () => {
    const ico = readFileSync(path.join(ROOT, 'desktop', 'windows', 'icon.ico'));
    const sizes = Array.from({ length: ico.readUInt16LE(4) }, (_, index) => ico.readUInt8(6 + 16 * index) || 256);
    expect(sizes).toEqual(expect.arrayContaining([16, 20, 24, 32]));
  });

  it('kablo: ana süreç simgeyi bu seçimden ve dosyanın yolundan yükler (Electron .ico\'da boyutu dosyadan seçer)', () => {
    const main = readFileSync(path.join(ROOT, 'desktop', 'src', 'main.ts'), 'utf8');
    const create = main.slice(main.indexOf('function createTray'), main.indexOf('tray.setToolTip'));
    expect(create).toContain('const { file, template } = trayIcon({');
    expect(create).toContain('const icon = nativeImage.createFromPath(file);');
    expect(create).toContain('if (template) icon.setTemplateImage(true);');
    expect(create).not.toContain("path.join(RENDERER_DIR, 'logo32.png')");
  });
});

describe('Mac menü çubuğu simgesi: işaretin kendisi, şablon görsel', () => {
  const ASSETS = path.join(ROOT, 'desktop', 'assets');
  const tipRow = (scale: number) => {
    const { width, data } = rgbaPixels(path.join(ASSETS, scale === 1 ? 'trayTemplate.png' : 'trayTemplate@2x.png'));
    const { k, ty } = trayPlacement(scale);
    const y = Math.floor(40 * k + ty); // üç şevronun ucu 64'lük karede y = 40'ta
    return Array.from({ length: width }, (_, x) => data[(y * width + x) * 4 + 3] / 255);
  };

  it('üretici betiğin çıktısı: 16 noktalık tuval, 1x 16 ve 2x 32 px, ikisi aynı çizimden', () => {
    expect(TRAY_POINTS).toBe(16);
    expect(rgbaPixels(path.join(ASSETS, 'trayTemplate.png'))).toMatchObject({ width: 16, height: 16 });
    expect(rgbaPixels(path.join(ASSETS, 'trayTemplate@2x.png'))).toMatchObject({ width: 32, height: 32 });
    const script = readFileSync(path.join(ROOT, 'scripts', 'uygulama-simgeleri.mjs'), 'utf8');
    expect(script).toContain("for (const [scale, name] of [[1, 'trayTemplate.png'], [2, 'trayTemplate@2x.png']]) {");
    expect(script).toContain('const colored = await sharp(Buffer.from(traySvg(scale))).ensureAlpha().raw().toBuffer();');
    expect(script).toContain('await sharp(monochromePixels(colored, 0), { raw: { width: size, height: size, channels: 4 } }).png().toBuffer()');
  });

  it('çizim: Logo.tsx\'in işareti aynen, karosuz; zemin karonun rengi (alfa ondan türer, dosyaya girmez)', () => {
    expect(traySvg(1)).toContain(MARK);
    expect(traySvg(2)).toContain(`<rect width="32" height="32" fill="${TILE}"/>`);
    expect(MARK).toContain('M24 28V20.5a8 8 0 0 1 16 0V28'); // kemerin tepesi 12,5, çizgi 2,8
    expect(MARK_EXTENT.top).toBeCloseTo(20.5 - 8 - 2.8 / 2, 9);
    expect(MARK_EXTENT.bottom).toBeCloseTo(BODY.top + BODY.height, 9);
  });

  it('yerleşim küçük boyut yöntemiyle: gövde 1x\'te 12, 2x\'te 24 px, sol ve üst kenarı piksel sınırında, işaret ortada ve tuvalin içinde', () => {
    for (const scale of [1, 2]) {
      const { k, tx, ty } = trayPlacement(scale);
      const size = TRAY_POINTS * scale;
      const left = BODY.left * k + tx;
      const top = BODY.top * k + ty;
      expect(BODY.width * k).toBeCloseTo(12 * scale, 9);
      expect(left).toBeCloseTo(Math.round(left), 9);
      expect(top).toBeCloseTo(Math.round(top), 9);
      expect(left + (BODY.width * k) / 2).toBeCloseTo(size / 2, 9);
      expect(MARK_EXTENT.top * k + ty).toBeGreaterThanOrEqual(0);
      expect(MARK_EXTENT.bottom * k + ty).toBeLessThanOrEqual(size);
      expect(2.8 * k).toBeGreaterThanOrEqual(scale); // kilidin çizgisi en az bir piksel
    }
  });

  it('şablon görsel: her piksel siyah, şekil yalnız alfada, kilit tam opak (macOS açık ve koyu çubukta kendisi boyar)', () => {
    expect([...monochromePixels(Buffer.from([0x12, 0x15, 0x1a, 255, 0xec, 0xee, 0xf2, 255]), 0)]).toEqual([0, 0, 0, 0, 0, 0, 0, 255]);
    for (const name of ['trayTemplate.png', 'trayTemplate@2x.png']) {
      const { data } = rgbaPixels(path.join(ASSETS, name));
      const colored = [];
      let opaque = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] || data[i + 1] || data[i + 2]) colored.push(i / 4);
        if (data[i + 3] === 255) opaque++;
      }
      expect(colored).toEqual([]);
      expect(opaque).toBeGreaterThan(0);
    }
  });

  it('üç şevron, soluktan parlağa: Android\'in tek renkli katmanının merdiveni (0,41 · 0,70 · 0,90); 1x\'te en soluğu kaybolmaz', () => {
    // uçların satırında soldan sağa: kilidin kenarı, üç şevron, kilidin kenarı
    const [leftEdge, first, second, third, rightEdge, ...rest] = peaks(tipRow(2));
    expect(rest).toEqual([]);
    expect([leftEdge, rightEdge]).toEqual([1, 1]);
    [first, second, third].forEach((peak, index) => expect(peak).toBeCloseTo([0.41, 0.7, 0.9][index], 1));
    // 1x'te şevronların çizgisi pikselden ince (0,77–1,06 px): tepeler biraz düşer, sıra ve ayrım kalır
    const small = peaks(tipRow(1)).slice(1, -1);
    expect(small).toHaveLength(3);
    expect(small[0]).toBeGreaterThan(0.3);
    expect(small[0] < small[1] && small[1] < small[2]).toBe(true);
  });
});
