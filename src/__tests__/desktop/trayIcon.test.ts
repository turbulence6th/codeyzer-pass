// @vitest-environment node
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { peaks, rgbaPixels } from '../png';
import { linuxPanelDark, trayIcon } from '../../../desktop/src/trayIcon';
import { MARK, MARK_OPEN, MARK_TILE_OPEN, SHACKLE, SHACKLE_OPEN, SHACKLE_TILE_OPEN, TILE } from '../../../scripts/simge-isareti.mjs';
import {
  BODY,
  MARK_EXTENT,
  MARK_OPEN_EXTENT,
  TRAY_OPEN_PAD,
  TRAY_POINTS,
  linuxTrayPlacement,
  linuxTraySvg,
  monochromePixels,
  smallPlacement,
  smallScale,
  tileIconSvg,
  tilePlacement,
  trayCanvas,
  trayPlacement,
  traySvg,
} from '../../../scripts/simge-turetme.mjs';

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
  assetsDir: path.join('/depo', 'desktop', 'assets'),
  desktopDir: path.join('/depo', 'desktop'),
};

describe('bildirim alanı ve menü çubuğu simgesi', () => {
  it('Windows: paketli uygulamada kaynaklardaki .ico, geliştirmede depodaki', () => {
    expect(trayIcon({ ...PLACES, platform: 'win32', packaged: true })).toEqual({ file: path.join('/paket', 'resources', 'icon.ico'), template: false });
    expect(trayIcon({ ...PLACES, platform: 'win32' })).toEqual({ file: path.join('/depo', 'desktop', 'windows', 'icon.ico'), template: false });
  });

  it('kasa açıkken kilidi açık hâli: macOS şablon, Windows kaynaklardaki ya da depodaki .ico, Linux masaüstünün assets\'i', () => {
    expect(trayIcon({ ...PLACES, platform: 'darwin', packaged: true }, true)).toEqual({ file: path.join('/depo', 'desktop', 'assets', 'trayAcikTemplate.png'), template: true });
    expect(trayIcon({ ...PLACES, platform: 'win32', packaged: true }, true)).toEqual({ file: path.join('/paket', 'resources', 'tray-acik.ico'), template: false });
    expect(trayIcon({ ...PLACES, platform: 'win32' }, true)).toEqual({ file: path.join('/depo', 'desktop', 'windows', 'tray-acik.ico'), template: false });
    expect(trayIcon({ ...PLACES, platform: 'linux', packaged: true }, true)).toEqual({ file: path.join('/depo', 'desktop', 'assets', 'trayAcikBeyaz.png'), template: false });
  });

  it('macOS şablon görseli (sistem boyar)', () => {
    expect(trayIcon({ ...PLACES, platform: 'darwin', packaged: true })).toEqual({ file: path.join('/depo', 'desktop', 'assets', 'trayTemplate.png'), template: true });
  });

  it('Linux: Mac\'inkiyle aynı tek renkli işaret (karo değil); koyu panelde beyaz, açık panelde siyah, şablon bayrağı yok', () => {
    expect(trayIcon({ ...PLACES, platform: 'linux', packaged: true, darkPanel: true })).toEqual({ file: path.join('/depo', 'desktop', 'assets', 'trayBeyaz.png'), template: false });
    expect(trayIcon({ ...PLACES, platform: 'linux', packaged: true, darkPanel: false })).toEqual({ file: path.join('/depo', 'desktop', 'assets', 'traySiyah.png'), template: false });
    expect(trayIcon({ ...PLACES, platform: 'linux', packaged: true, darkPanel: false }, true)).toEqual({ file: path.join('/depo', 'desktop', 'assets', 'trayAcikSiyah.png'), template: false });
    // GNOME'un üst çubuğu temadan bağımsız koyu (Ubuntu: "ubuntu:GNOME"); KDE temayı izler
    expect(linuxPanelDark('ubuntu:GNOME', false)).toBe(true);
    expect(linuxPanelDark('GNOME', false)).toBe(true);
    expect(linuxPanelDark('KDE', false)).toBe(false);
    expect(linuxPanelDark('KDE', true)).toBe(true);
    expect(linuxPanelDark(undefined, false)).toBe(false);
  });

  it('Linux\'un beyaz ve siyah işareti aynı çizim, yalnız mürekkep farklı (alfa bayt bayt aynı)', () => {
    for (const [white, template] of [['trayBeyaz.png', 'traySiyah.png'], ['trayBeyaz@2x.png', 'traySiyah@2x.png'], ['trayAcikBeyaz.png', 'trayAcikSiyah.png'], ['trayAcikBeyaz@2x.png', 'trayAcikSiyah@2x.png']]) {
      const w = rgbaPixels(path.join(ROOT, 'desktop', 'assets', white));
      const b = rgbaPixels(path.join(ROOT, 'desktop', 'assets', template));
      expect([w.width, w.height]).toEqual([b.width, b.height]);
      for (let i = 0; i < w.data.length; i += 4) {
        expect(w.data[i + 3]).toBe(b.data[i + 3]);
        if (w.data[i + 3]) expect([w.data[i], w.data[i + 1], w.data[i + 2]]).toEqual([255, 255, 255]);
      }
    }
  });

  it('paket .ico\'yu kaynaklara "icon.ico" adıyla koyar; geliştirmenin yolu var', () => {
    const win = JSON.parse(readFileSync(path.join(ROOT, 'desktop', 'package.json'), 'utf8')).build.win as { icon: string; extraResources: { from: string; to: string }[] };
    expect(win.extraResources).toContainEqual({ from: 'windows/icon.ico', to: 'icon.ico' });
    expect(win.extraResources).toContainEqual({ from: 'windows/tray-acik.ico', to: 'tray-acik.ico' });
    expect(existsSync(path.join(ROOT, 'desktop', 'windows', 'tray-acik.ico'))).toBe(true);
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
    const image = main.slice(main.indexOf('function trayImage'), main.indexOf('let trayUnlocked'));
    expect(image).toContain('const { file, template } = trayIcon(');
    expect(image).toContain('const icon = nativeImage.createFromPath(file);');
    expect(image).toContain('if (template) icon.setTemplateImage(true);');
    expect(main).toContain('tray = new Tray(trayImage(false));');
    expect(main).not.toContain("path.join(RENDERER_DIR, 'logo32.png')");
    expect(image).toContain('darkPanel: linuxPanelDark(process.env.XDG_CURRENT_DESKTOP, nativeTheme.shouldUseDarkColors),');
    expect(main).toContain("if (process.platform === 'linux') nativeTheme.on('updated', () => tray?.setImage(trayImage(trayUnlocked)));");
  });

  it('kablo: kasa açılınca ve kilitlenince simge değişir; yalnız uygulamanın sayfası bildirir, sayfa giderse kilitli hâle döner', () => {
    const main = readFileSync(path.join(ROOT, 'desktop', 'src', 'main.ts'), 'utf8');
    expect(main).toContain("ipcMain.on('kasa:durum', (event, unlocked: unknown) => {\n    if (trusted(event)) setTrayUnlocked(unlocked === true);");
    expect(main).toContain('tray.setImage(trayImage(unlocked));');
    // Çıkışta simge pencereden önce yok edilir: yok edilen simgeye dokunulmaz ("Tray is destroyed", Fedora KDE 24 Aralık 2026)
    expect(main).toContain('if (!tray || tray.isDestroyed()) return;');
    expect(main).toMatch(/tray\?\.destroy\(\);\s*tray = null;/);
    const closed = main.slice(main.indexOf("win.on('closed'"), main.indexOf('setWindowOpenHandler'));
    expect(closed.match(/setTrayUnlocked\(false\)/g)).toHaveLength(3); // pencere kapandı, süreç çöktü, sayfa yeniden yükleniyor
    // Adresin #'den sonrası değişince (arayüz kasa açılınca #/kasa'ya geçer) simge kilitliye dönmez: yalnız gerçek yükleme
    expect(closed).toContain("win.webContents.on('did-start-navigation', (details) => {\n    if (details.isMainFrame && !details.isSameDocument) setTrayUnlocked(false);");
    expect(closed).not.toContain("on('did-start-loading', () => setTrayUnlocked");
    const preload = readFileSync(path.join(ROOT, 'desktop', 'src', 'preload.ts'), 'utf8');
    expect(preload).toContain("reportUnlocked: (unlocked) => ipcRenderer.send('kasa:durum', unlocked === true),");
    const index = readFileSync(path.join(ROOT, 'src', 'index.tsx'), 'utf8');
    expect(index).toContain("const unlocked = app.getState().phase === 'unlocked';");
    expect(index).toContain('platform.lockSignals.reportUnlocked(unlocked);');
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
    expect(script).toContain("[[1, 'trayTemplate.png', false], [2, 'trayTemplate@2x.png', false], [1, 'trayAcikTemplate.png', true], [2, 'trayAcikTemplate@2x.png', true]]");
    expect(script).toContain('const { width, height } = trayCanvas(scale, { open });');
    expect(script).toContain('const colored = await sharp(Buffer.from(traySvg(scale, { open }))).ensureAlpha().raw().toBuffer();');
    expect(script).toContain('await sharp(monochromePixels(colored, 0), { raw: { width, height, channels: 4 } }).png().toBuffer()');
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

describe('kasa açıkken: kilidi açık işaret (20 Aralık 2026, seçenek B)', () => {
  const ASSETS = path.join(ROOT, 'desktop', 'assets');

  it('yalnız kemer farklı: 4 birim kalkık, sağ bacağı gövdeye girmez; gövde ve şevronlar aynı', () => {
    expect(MARK_OPEN).toBe(MARK.replace(SHACKLE, SHACKLE_OPEN));
    expect(SHACKLE_OPEN).toContain('M24 28V16.5a8 8 0 0 1 16 0V19');
    expect(MARK_OPEN_EXTENT.top).toBeCloseTo(16.5 - 8 - 2.8 / 2, 9);
    expect(MARK_OPEN_EXTENT.bottom).toBe(MARK_EXTENT.bottom);
    expect(19 + 2.8 / 2).toBeLessThan(BODY.top); // sağ bacağın ucu gövdenin üst kenarından yukarıda: boşluk 6,2 birim
    expect(traySvg(1, { open: true })).toContain(MARK_OPEN);
  });

  // Kullanıcının isteği (21 Aralık 2026): "alttaki karo falan büyümesin kemeri çıksın sadece": hâl değişince gövde ve
  // şevronlar piksel piksel aynı yerde kalır, yalnız kemer kalkar
  const sameBodyPixels = (closed: string, open: string, dy: number) => {
    const a = rgbaPixels(path.join(ASSETS, closed));
    const b = rgbaPixels(path.join(ASSETS, open));
    expect(b.width).toBe(a.width);
    const { k, ty } = closed.includes('Siyah') || closed.includes('Beyaz') ? linuxTrayPlacement(a.width / TRAY_POINTS) : trayPlacement(a.width / TRAY_POINTS);
    const from = Math.ceil(BODY.top * k + ty); // gövdenin üst kenarından aşağısı: kemerin bacakları dışında aynı
    for (let y = from + 1; y < a.height; y++) {
      for (let x = 0; x < a.width; x++) expect(b.data[((y + dy) * b.width + x) * 4 + 3], `${open} (${x}, ${y})`).toBe(a.data[(y * a.width + x) * 4 + 3]);
    }
  };

  it('menü çubuğu (Mac): kapalının yerleşimi aynen, tuval altta ve üstte 2 nokta uzun (16 × 20); gövde aynı yerde, kemer tuvalin içinde', () => {
    for (const scale of [1, 2]) {
      const closed = trayPlacement(scale);
      const open = trayPlacement(scale, { open: true });
      expect(open).toEqual({ ...closed, ty: closed.ty + TRAY_OPEN_PAD * scale });
      expect(trayCanvas(scale, { open: true })).toEqual({ width: 16 * scale, height: 20 * scale });
      expect(MARK_OPEN_EXTENT.top * open.k + open.ty).toBeGreaterThanOrEqual(0);
      expect(MARK_OPEN_EXTENT.bottom * open.k + open.ty).toBeLessThanOrEqual(20 * scale);
    }
    expect(rgbaPixels(path.join(ASSETS, 'trayAcikTemplate.png'))).toMatchObject({ width: 16, height: 20 });
    expect(rgbaPixels(path.join(ASSETS, 'trayAcikTemplate@2x.png'))).toMatchObject({ width: 32, height: 40 });
    sameBodyPixels('trayTemplate.png', 'trayAcikTemplate.png', TRAY_OPEN_PAD);
    sameBodyPixels('trayTemplate@2x.png', 'trayAcikTemplate@2x.png', 2 * TRAY_OPEN_PAD);
  });

  it('Linux: kare tuval, iki hâl tek yerleşimle (panel simgeyi kare kutuya sığdırır); gövde 1x\'te 11 px, kemer tuvalin içinde', () => {
    for (const scale of [1, 2]) {
      const { k, tx, ty } = linuxTrayPlacement(scale);
      const left = BODY.left * k + tx;
      expect(BODY.width * k).toBeCloseTo(11 * scale, 9);
      expect(left).toBeCloseTo(Math.round(left), 9);
      expect(MARK_OPEN_EXTENT.top * k + ty).toBeGreaterThanOrEqual(0);
      expect(MARK_OPEN_EXTENT.bottom * k + ty).toBeLessThanOrEqual(TRAY_POINTS * scale);
      expect(linuxTraySvg(scale)).toContain(MARK);
      expect(linuxTraySvg(scale, { open: true })).toContain(MARK_OPEN);
    }
    for (const [suffix, size] of [['', 16], ['@2x', 32]] as const) {
      for (const name of ['trayBeyaz', 'traySiyah', 'trayAcikBeyaz', 'trayAcikSiyah']) expect(rgbaPixels(path.join(ASSETS, `${name}${suffix}.png`))).toMatchObject({ width: size, height: size });
      sameBodyPixels(`traySiyah${suffix}.png`, `trayAcikSiyah${suffix}.png`, 0);
    }
  });

  // Kullanıcının isteği (24 Aralık 2026): 4 birim kalkan kemer karonun üst kenarına değiyordu ("arka planı geçecek nerdeyse");
  // karoda kemer 2 birim kalkar (taslaklardan seçilen), menü çubuğu ve Linux'un karosuz işareti 4 birimde kalır
  it('karo (Windows): kemer 2 birim kalkar, sağ bacağı gövdeye girmez; gövde ve şevronlar aynı', () => {
    expect(MARK_TILE_OPEN).toBe(MARK.replace(SHACKLE, SHACKLE_TILE_OPEN));
    expect(SHACKLE_TILE_OPEN).toContain('M24 28V18.5a8 8 0 0 1 16 0V21');
    expect(21 + 2.8 / 2).toBeLessThan(BODY.top);
    expect(tileIconSvg(16, { open: true })).toContain(MARK_TILE_OPEN);
  });

  it('karo (Windows): kapalı ve açık aynı yerleşim (gövde 16 px\'te 10 px), kemerin üstünde karonun kenarına boşluk (16 px\'te 0,66 px, önceden 0,05)', () => {
    const tileOpenTop = 18.5 - 8 - 2.8 / 2;
    for (const size of [16, 20, 24, 32, 48]) {
      const { a, ty } = tilePlacement(size);
      expect(tilePlacement(size)).toEqual(smallPlacement(size, smallScale(size), 32));
      expect((tileOpenTop * a + ty) * (size / 64)).toBeGreaterThanOrEqual(0.6);
      expect(tileIconSvg(size, { open: true }).replace(MARK_TILE_OPEN, MARK)).toBe(tileIconSvg(size));
    }
    expect(BODY.width * tilePlacement(16).a * 0.25).toBeCloseTo(10, 9);
    const ico = readFileSync(path.join(ROOT, 'desktop', 'windows', 'tray-acik.ico'));
    const sizes = Array.from({ length: ico.readUInt16LE(4) }, (_, index) => ico.readUInt8(6 + 16 * index) || 256);
    expect(sizes).toEqual(expect.arrayContaining([16, 20, 24, 32]));
  });
});
