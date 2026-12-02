// @vitest-environment node
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { FULL_ICNS, iconProblems, installAppIcon, useFullLegacyIcns, withIconKeys } from '../../../desktop/derleme/simge.mjs';
import { MARK, TILE } from '../../../scripts/simge-isareti.mjs';
import { TINTED_LAYER, iconComposerColor, iconComposerDocument } from '../../../scripts/simge-turetme.mjs';

/**
 * Mac uygulama simgesi Icon Composer biçiminde (MASAUSTU_UYGULAMASI.md 7.7; Codeyzer Screen'in Kasım 2026 kararı). Ölçüldü
 * (macOS 27.2, `NSWorkspace.icon(forFile:)`): eski biçim .icns'i sistem 1x ekranda 16, 20 ve 32 pt'de açık gri bir kutunun
 * içine küçültüyordu (dış halka #C9CACA–#D1D1D1); yeni biçimde halka karonun kendisi (#13161B–#17191E). Eşitleme
 * yardımcısının paketinde simge yoktu: Yerel Ağ ve Güvenlik Duvarı listelerinde boş ızgara. Tasarım aynen taşınır: zemin
 * karonun rengi, katman işaretin kendisi, cam ve gölge kapalı.
 */
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const read = (...parts: string[]) => readFileSync(path.join(ROOT, ...parts), 'utf8');
const DOC = path.join(ROOT, 'desktop', 'mac', 'icon.icon');

interface Specialized<T> {
  appearance?: string;
  value: T;
}
interface IconDoc {
  'fill-specializations': Specialized<{ solid: string }>[];
  groups: { layers: { 'image-name-specializations': Specialized<string>[]; glass: boolean }[]; specular: boolean; shadow: { opacity: number }; translucency: { enabled: boolean } }[];
  'supported-platforms': { squares: string[] };
}
const doc = () => JSON.parse(readFileSync(path.join(DOC, 'icon.json'), 'utf8')) as IconDoc;

/** SVG'deki şekiller (yol ve dikdörtgen) öznitelikleriyle, sırasıyla. */
const shapes = (svg: string) =>
  [...svg.matchAll(/<(path|rect)\b([^>]*?)\/?>/g)].map(([, tag, attrs]) => ({
    tag,
    ...Object.fromEntries([...(attrs ?? '').matchAll(/([\w-]+)="([^"]*)"/g)].map(([, name, value]) => [name, value])),
  }));

describe('Mac uygulama simgesi: Icon Composer biçimi, işarete sadık', () => {
  const build = JSON.parse(read('desktop', 'package.json')).build;

  it('paket yeni biçimi gösterir; Linux ve DMG tam .icns\'i (Linux .icon\'u okumaz, yoksa Electron\'un simgesine düşerdi)', () => {
    expect(build.mac.icon).toBe('mac/icon.icon');
    expect(build.linux.icon).toBe('mac/icon.icns');
    expect(build.dmg.icon).toBe('mac/icon.icns');
  });

  it('belge geçerli: katmanların dosyası var, cam, parlama, gölge ve saydamlık kapalı, yalnız macOS', () => {
    const { groups, 'supported-platforms': platforms } = doc();
    const layers = groups.flatMap((group) => group.layers);
    expect(layers.map((layer) => layer['image-name-specializations'])).toEqual([[{ value: 'isaret.svg' }, { appearance: 'tinted', value: TINTED_LAYER }]]);
    for (const layer of layers) {
      for (const { value } of layer['image-name-specializations']) expect(existsSync(path.join(DOC, 'Assets', value)), value).toBe(true);
      expect(layer.glass).toBe(false);
    }
    for (const group of groups) {
      expect(group.specular).toBe(false);
      expect(group.shadow.opacity).toBe(0);
      expect(group.translucency.enabled).toBe(false);
    }
    expect(platforms).toEqual({ squares: ['macOS'] });
  });

  it('koyu görünümde karo kendi rengini korur, renklendirilmişte katman tek renkli işaret: iPhone\'unkiyle aynı (30 Kasım 2026, kullanıcının kararı)', () => {
    expect(doc()['fill-specializations']).toEqual([{ value: { solid: iconComposerColor(TILE) } }, { appearance: 'dark', value: { solid: iconComposerColor(TILE) } }]);
    const tinted = readFileSync(path.join(DOC, 'Assets', TINTED_LAYER));
    expect([tinted.readUInt32BE(16), tinted.readUInt32BE(20), tinted[25]]).toEqual([1024, 1024, 6]);
    expect(tinted.equals(readFileSync(path.join(ROOT, 'ios', 'App', 'App', 'AppIcon.icon', 'Assets', TINTED_LAYER)))).toBe(true);
    const ios = iconComposerDocument('iOS');
    const mac = iconComposerDocument('macOS');
    expect(mac['icon.json']).toBe(ios['icon.json'].replace('"iOS"', '"macOS"'));
    expect(mac['Assets/isaret.svg']).toBe(ios['Assets/isaret.svg']);
  });

  it('zemin karonun rengi, katman işaretin aynısı: 1024\'lük tuvalde 16 kat (karonun içindeki yeri ve oranı aynı)', () => {
    expect(doc()['fill-specializations'][0]).toEqual({ value: { solid: iconComposerColor(TILE) } });
    expect(iconComposerColor('#12151A')).toBe('srgb:0.07059,0.08235,0.10196,1.00000');
    const layer = readFileSync(path.join(DOC, 'Assets', 'isaret.svg'), 'utf8');
    expect(layer).toContain('viewBox="0 0 1024 1024"');
    expect(layer).toContain('<g transform="scale(16)">');
    expect(shapes(layer)).toEqual(shapes(MARK));
  });

  it('depodaki belge üreticinin çıktısıyla aynı (elle değiştirilmez: scripts/uygulama-simgeleri.mjs)', () => {
    for (const [name, content] of Object.entries(iconComposerDocument())) expect(readFileSync(path.join(DOC, name), 'utf8')).toBe(content);
    const generator = read('scripts', 'uygulama-simgeleri.mjs');
    expect(generator).toContain("await writeIconDocument(path.join(ROOT, 'desktop/mac/icon.icon'), 'macOS');");
    expect(generator).toContain("'desktop/mac/icon.icon'");
    expect(generator).toContain("'desktop/mac/icon.icns'");
  });

  it('eski biçimin yedeği tam: 16–1024 px (macOS 13–15, Linux ve DMG)', () => {
    const icns = readFileSync(FULL_ICNS);
    expect(icns.toString('ascii', 0, 4)).toBe('icns');
    const types: string[] = [];
    for (let offset = 8; offset < icns.length; offset += icns.readUInt32BE(offset + 4)) types.push(icns.toString('ascii', offset, offset + 4));
    // 16, 32 (16@2x ve 32), 64 (32@2x), 128, 256 (128@2x ve 256), 512 (256@2x ve 512), 1024 (512@2x)
    expect(types).toEqual(expect.arrayContaining(['ic04', 'ic11', 'ic05', 'ic12', 'ic07', 'ic13', 'ic08', 'ic14', 'ic09', 'ic10']));
  });
});

const temporary: string[] = [];
afterEach(() => {
  for (const folder of temporary.splice(0)) rmSync(folder, { recursive: true, force: true });
});

const PLIST = (keys: string) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0">\n<dict>\n\t<key>CFBundleIdentifier</key>\n\t<string>com.codeyzer.pass.ag</string>\n${keys}\t<key>NSBonjourServices</key>\n\t<array>\n\t\t<string>_codeyzer._tcp</string>\n\t</array>\n</dict>\n</plist>\n`;

/** electron-builder'ın afterPack anındaki uygulaması ya da Xcode'un dışa aktardığı yardımcı: XML Info.plist ve Resources. */
function fakeApp(name: string, { iconName = false, car = false, icns = 'ACTOOL-EKSIK' as string | null } = {}) {
  const root = mkdtempSync(path.join(tmpdir(), 'cz-mac-simge-'));
  temporary.push(root);
  const app = path.join(root, name);
  mkdirSync(path.join(app, 'Contents', 'Resources'), { recursive: true });
  const keys = [icns !== null ? '\t<key>CFBundleIconFile</key>\n\t<string>icon.icns</string>\n' : '', iconName ? '\t<key>CFBundleIconName</key>\n\t<string>Icon</string>\n' : ''].join('');
  writeFileSync(path.join(app, 'Contents', 'Info.plist'), PLIST(keys));
  if (icns !== null) writeFileSync(path.join(app, 'Contents', 'Resources', 'icon.icns'), icns);
  if (car) writeFileSync(path.join(app, 'Contents', 'Resources', 'Assets.car'), 'CAR');
  return app;
}

describe('macOS 15 yedeği: tam .icns', () => {
  it('yeni biçimde actool\'un eksik yedeği (16, 32, 128, 256 px) tam .icns\'le değişir', () => {
    const app = fakeApp('Codeyzer Pass.app', { iconName: true, car: true });
    expect(useFullLegacyIcns(app)).toBe(true);
    expect(readFileSync(path.join(app, 'Contents', 'Resources', 'icon.icns')).equals(readFileSync(FULL_ICNS))).toBe(true);
  });

  it('eski biçimde (CFBundleIconName yok) dokunulmaz', () => {
    const app = fakeApp('Codeyzer Pass.app');
    expect(useFullLegacyIcns(app)).toBe(false);
    expect(readFileSync(path.join(app, 'Contents', 'Resources', 'icon.icns'), 'utf8')).toBe('ACTOOL-EKSIK');
  });

  it('kablo: paketin afterPack\'i macOS\'ta çağırır (imzadan önce)', () => {
    expect(read('desktop', 'derleme', 'paket-kancasi.mjs')).toMatch(
      /if \(context\.electronPlatformName === 'darwin'\) useFullLegacyIcns\(path\.join\(context\.appOutDir, `\$\{context\.packager\.appInfo\.productFilename\}\.app`\)\);/,
    );
    expect(JSON.parse(read('desktop', 'package.json')).build.afterPack).toBe('./derleme/paket-kancasi.mjs');
  });
});

describe('eşitleme yardımcısının simgesi: uygulamanınkiyle aynı', () => {
  it('Assets.car, tam .icns ve iki anahtar konur; ikinci kez çağrılınca anahtar çoğalmaz', () => {
    const helper = fakeApp('Codeyzer Pass Sync.app', { icns: null });
    installAppIcon(helper, { assetCatalog: Buffer.from('CAR') });
    installAppIcon(helper, { assetCatalog: Buffer.from('CAR') });
    const plist = readFileSync(path.join(helper, 'Contents', 'Info.plist'), 'utf8');
    expect(plist.match(/<key>CFBundleIconFile<\/key>\s*<string>icon\.icns<\/string>/g)).toHaveLength(1);
    expect(plist.match(/<key>CFBundleIconName<\/key>\s*<string>Icon<\/string>/g)).toHaveLength(1);
    expect(plist).toMatch(/<string>_codeyzer\._tcp<\/string>\n\t<\/array>\n\t<key>CFBundleIconFile<\/key>/);
    expect(readFileSync(path.join(helper, 'Contents', 'Resources', 'Assets.car'), 'utf8')).toBe('CAR');
    expect(iconProblems(helper)).toEqual([]);
  });

  it('var olan anahtarın değeri değişir, en dıştaki sözlüğün dışına yazılmaz', () => {
    const plist = PLIST('\t<key>CFBundleIconFile</key>\n\t<string>eski.icns</string>\n');
    const out = withIconKeys(plist);
    expect(out).toContain('<key>CFBundleIconFile</key>\n\t<string>icon.icns</string>');
    expect(out).not.toContain('eski.icns');
    expect(out.endsWith('\t<key>CFBundleIconName</key>\n\t<string>Icon</string>\n</dict>\n</plist>\n')).toBe(true);
    expect(() => withIconKeys('bplist00')).toThrow(/XML/);
  });

  it('paketin denetimi eksikleri adıyla söyler: anahtar, Assets.car, tam olmayan .icns', () => {
    expect(iconProblems(fakeApp('A.app', { car: true }))).toEqual(['A.app: Info.plist › CFBundleIconName "Icon" değil', 'A.app: icon.icns tam yedek (mac/icon.icns) değil']);
    expect(iconProblems(fakeApp('B.app', { iconName: true }))).toEqual(['B.app: Contents/Resources/Assets.car yok', 'B.app: icon.icns tam yedek (mac/icon.icns) değil']);
  });

  it('kablo: derleme betiği simgeyi yardımcının son imzasından önce koyar; paket betiği ikisini de denetler', () => {
    const script = read('desktop', 'derleme', 'build.mjs');
    const install = script.indexOf('installAppIcon(syncApp, { assetCatalog: (await compileIconDocument()).assetCatalog });');
    const sign = script.indexOf("'--enforce-constraint-validity', '--launch-constraint-parent', syncConstraint, syncApp,");
    expect(install).toBeGreaterThan(script.indexOf("const syncApp = path.join(out, 'Codeyzer Pass Sync.app');"));
    expect(sign).toBeGreaterThan(install);
    const pack = read('desktop', 'derleme', 'mac-paket.mjs');
    expect(pack).toContain("[APP, path.join(APP, 'Contents', 'Helpers', 'Codeyzer Pass Sync.app')].flatMap((app) => iconProblems(app))");
    // Derleme electron-builder'ın kendi işleviyle: ana uygulamanın Assets.car'ıyla aynı actool komutu
    expect(read('desktop', 'derleme', 'simge.mjs')).toContain("require('app-builder-lib/out/util/macosIconComposer.js')");
  });
});
