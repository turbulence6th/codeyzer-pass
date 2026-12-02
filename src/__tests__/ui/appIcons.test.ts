// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { MARK, TILE } from '../../../scripts/simge-isareti.mjs';
import { MARK_LIGHTEST, TINTED_LAYER, iconComposerColor, iconComposerDocument, monochromeAlpha, monochromePixels } from '../../../scripts/simge-turetme.mjs';
import { colors } from '../../ui/theme/tokens';

/**
 * İşaret ve ondan türeyen simgeler (ARAYUZ_KURALLARI.md 5.7): işaretin uygulamadaki (Logo.tsx), üreticideki
 * (scripts/simge-isareti.mjs) ve sitedeki (favicon.svg) kopyaları aynı olmalı; simgeler üreticinin kopyasından türer.
 * Codeyzer Screen'deki kural: "orijinal SVG neyse ona sadık kal". Biri bir kopyayı değiştirip diğerlerini unutursa burada
 * kırmızı yanar.
 */
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const read = (...parts: string[]) => readFileSync(path.join(ROOT, ...parts), 'utf8');
const RES = path.join(ROOT, 'android', 'app', 'src', 'main', 'res');
const DENSITIES = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };

/** Çizimi belirleyen öznitelikler (JSX'in camelCase yazımı SVG'ninkine çevrilir; `{colors.x}` belirteçten okunur). */
const GEOMETRY = ['d', 'x', 'y', 'width', 'height', 'rx', 'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin'];
function shapes(markup: string): Record<string, string>[] {
  return [...markup.matchAll(/<(path|rect)\b([^>]*?)\/?>/g)].map(([, tag, attrs]) => {
    const all = Object.fromEntries(
      [...(attrs ?? '').matchAll(/([\w-]+)=(?:"([^"]*)"|\{colors\.(\w+)\})/g)].map(([, name, value, token]) => [
        name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`),
        token ? colors[token as keyof typeof colors] : value,
      ]),
    );
    return { tag, ...Object.fromEntries(GEOMETRY.filter((name) => name in all && all[name] !== 'none').map((name) => [name, all[name]])) };
  });
}
const pngHeader = (file: string) => {
  const png = readFileSync(file);
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20), colorType: png[25] };
};

/** Kaynağın iki işaret arasındaki kısmı. */
const between = (text: string, start: string, end: string) => text.slice(text.indexOf(start), text.indexOf(end, text.indexOf(start)));

describe('işaretin kopyaları', () => {
  const logo = read('src', 'ui', 'components', 'Logo.tsx');
  const app = shapes(between(logo, 'function MarkShapes', 'export function LogoMark'));
  const appTile = shapes(between(logo, 'export function LogoMark', 'const BARE'));
  const site = shapes(read('site', 'pass.codeyzer.com', 'public', 'favicon.svg'));

  it('uygulama, üretici ve site aynı işareti çizer (kilit, gövde, üç şevron: şekil, renk, kalınlık)', () => {
    expect(app).toEqual(shapes(MARK));
    expect(site.slice(1)).toEqual(shapes(MARK));
    expect(shapes(MARK).map((shape) => shape.stroke)).toEqual(['#ECEEF2', '#ECEEF2', '#2E6F6A', '#3DB7A8', '#5EEAD4']);
  });

  it('eklentinin işareti aynı işareti çizer: karo aynı, işaret küçük boyut yöntemiyle karonun ortasında ×1,18', () => {
    const brand = read('src', 'inline', 'brandMark.ts');
    expect(shapes(between(brand, 'const MARK', 'export const BRAND_TILE'))).toEqual(shapes(MARK));
    const tile = brand.slice(brand.indexOf('export const BRAND_TILE'));
    expect(shapes(tile)).toEqual([{ tag: 'rect', x: '0.5', y: '0.5', width: '63', height: '63', rx: '15.5', fill: TILE, stroke: '#2A2F37' }]);
    expect(tile).toContain('<g transform="translate(32 32) scale(1.18) translate(-32 -32.25)">${MARK}</g>');
  });

  it('alan içi simge, liste ve kaydetme önerisinin başlığı işareti tek yerden alır; elle çizilmiş kopya (iki şevron) kalmadı', () => {
    const inline = read('src', 'contentScript', 'inline.ts');
    const header = read('src', 'inline', 'ui.ts');
    for (const [source, from] of [[inline, "from '../inline/brandMark'"], [header, "from './brandMark'"]]) {
      expect(source).toContain(from);
      expect(source).toContain('BRAND_TILE');
      // İşaretin yolları bu dosyalarda yazılı değil: tek kaynak brandMark.ts
      expect(source).not.toMatch(/M24 28V20\.5/);
    }
  });

  it('karo her yerde aynı renk: uygulama, üretici, site, Android\'in zemin katmanı', () => {
    expect(TILE).toBe('#12151A');
    expect(appTile).toEqual([expect.objectContaining({ tag: 'rect', fill: TILE, stroke: '#2A2F37' })]);
    expect(site[0]).toMatchObject({ tag: 'rect', width: '64', height: '64', fill: TILE });
    expect(read('android', 'app', 'src', 'main', 'res', 'values', 'ic_launcher_background.xml')).toContain(`<color name="ic_launcher_background">${TILE}</color>`);
  });
});

describe('uygulama içi logo: başlıklarda karosuz işaret, ekranlarda karo', () => {
  const logo = read('src', 'ui', 'components', 'Logo.tsx');

  it('karosuz işaret aynı şekilleri çizer, görünüm kutusu sitenin logosuyla aynı (işarete kırpılmış)', () => {
    const astro = read('site', 'pass.codeyzer.com', 'src', 'components', 'Logo.astro');
    expect(astro).toContain('const VIEW_BOX = { x: 15.4, y: 10.9, width: 33.2, height: 42.7 };');
    expect(logo).toContain('const BARE = { x: 15.4, y: 10.9, width: 33.2, height: 42.7 };');
    expect(between(logo, 'export function BareMark', 'export function Wordmark')).toContain('<MarkShapes />');
    expect(between(logo, 'export function LogoMark', 'const BARE')).toContain('<MarkShapes />');
  });

  it('zemini sabit ve koyu başlıklarda karosuz, karonun yüksekliğinde (30 ve 28 px); kilit, karşılama ve durum ekranlarında karo', () => {
    expect(read('src', 'ui', 'layout', 'DesktopShell.tsx')).toContain('<BareMark height={30} />');
    expect(read('src', 'ui', 'extension', 'ExtensionApp.tsx')).toContain('<BareMark height={28} />');
    for (const file of ['DesktopShell.tsx', 'ExtensionApp.tsx']) {
      const source = read('src', 'ui', file === 'DesktopShell.tsx' ? 'layout' : 'extension', file);
      expect(source, file).not.toContain('<LogoMark');
    }
    expect(read('src', 'ui', 'screens', 'LockScreen.tsx')).toContain('<LogoMark size={72} />');
    expect(read('src', 'ui', 'screens', 'WelcomeScreen.tsx')).toContain('<LogoMark size={48} />');
    expect(read('src', 'ui', 'screens', 'StatusScreens.tsx')).toContain('<LogoMark size={72} />');
  });
});

describe('Android: temalı simgenin tek renkli katmanı (Android 13+)', () => {
  it('iki uyarlanabilir simge de tek renkli katmanı bildirir', () => {
    for (const name of ['ic_launcher.xml', 'ic_launcher_round.xml']) {
      const xml = read('android', 'app', 'src', 'main', 'res', 'mipmap-anydpi-v26', name);
      expect(xml, name).toContain('<foreground android:drawable="@mipmap/ic_launcher_foreground" />');
      expect(xml, name).toContain('<monochrome android:drawable="@mipmap/ic_launcher_monochrome" />');
    }
  });

  it('her yoğunlukta ön katmanla aynı ölçüde (108 dp), alfalı PNG', () => {
    for (const [density, scale] of Object.entries(DENSITIES)) {
      const size = Math.round(108 * scale);
      expect(pngHeader(path.join(RES, `mipmap-${density}`, 'ic_launcher_monochrome.png')), density).toEqual({ width: size, height: size, colorType: 6 });
      expect(pngHeader(path.join(RES, `mipmap-${density}`, 'ic_launcher_foreground.png')), density).toMatchObject({ width: size, height: size });
    }
  });

  it('opaklık renkli simgenin karo üstündeki açıklığıdır: kilit 1, karo 0, şevronların parlaması merdivene döner', () => {
    const alpha = (hex: string) => monochromeAlpha(...([1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number]));
    expect(alpha(MARK_LIGHTEST)).toBe(1);
    expect(alpha(TILE)).toBe(0);
    expect(alpha('#1D2127')).toBeCloseTo(0.07, 2); // kilidin gövdesi: karodan ancak bu kadar açık
    const ladder = ['#2E6F6A', '#3DB7A8', '#5EEAD4'].map(alpha);
    expect(ladder.map((value) => +value.toFixed(2))).toEqual([0.41, 0.7, 0.9]);
    expect(alpha('#FFFFFF')).toBe(1);
    expect(alpha('#000000')).toBe(0);
  });

  it('piksel dönüşümü: renk beyaz, alfa açıklıktan; kaynak alfası okunmaz', () => {
    const out = monochromePixels(Buffer.from([0x12, 0x15, 0x1a, 255, 0xec, 0xee, 0xf2, 255, 0x5e, 0xea, 0xd4, 0]));
    expect([...out]).toEqual([255, 255, 255, 0, 255, 255, 255, 255, 255, 255, 255, Math.round(255 * monochromeAlpha(0x5e, 0xea, 0xd4))]);
  });

  it('kullanılmayan şablon robotu yok (Capacitor şablonunun ön katmanı; @mipmap/ic_launcher_foreground ile karışmasın)', () => {
    expect(() => read('android', 'app', 'src', 'main', 'res', 'drawable-v24', 'ic_launcher_foreground.xml')).toThrow();
  });
});

/** ICO'daki bir boyutun PNG'si. */
function icoEntry(file: string, size: number) {
  const ico = readFileSync(file);
  for (let index = 0; index < ico.readUInt16LE(4); index++) {
    const entry = 6 + 16 * index;
    if ((ico.readUInt8(entry) || 256) === size) return ico.subarray(ico.readUInt32LE(entry + 12), ico.readUInt32LE(entry + 12) + ico.readUInt32LE(entry + 8));
  }
  throw new Error(`${file}: ${size} px yok`);
}

describe('karolu simge ve karosuz işaret', () => {
  it('temaya göre zemini değişen yüzeyler karolu simgeyi kullanır: Chrome\'un araç çubuğu ve uzantılar sayfası, sitenin sekmesi', () => {
    const manifest = JSON.parse(read('public', 'manifest.json'));
    expect(manifest.icons).toEqual({ 16: 'logo16.png', 32: 'logo32.png', 48: 'logo48.png', 128: 'logo128.png' });
    for (const size of [16, 32, 48, 128]) expect(pngHeader(path.join(ROOT, 'public', `logo${size}.png`)), `logo${size}`).toEqual({ width: size, height: size, colorType: 6 });
    expect(read('site', 'pass.codeyzer.com', 'src', 'layouts', 'Base.astro')).toMatch(/href="\/favicon\.svg"/);
  });

  it('Chrome\'un araç çubuğu 1x\'te 16, 2x\'te 32 px\'i çizer; ikisi ve sekme simgesinin 16, 32 px\'i Windows\'un küçük boyutlarıyla bayt bayt aynı', () => {
    // Tek dosya verilince Chrome 32 px'i 1x'te 16'ya küçültüyordu; küçük boyut yöntemi (5.7) 16 px'te ancak böyle görünür
    expect(JSON.parse(read('public', 'manifest.json')).action.default_icon).toEqual({ 16: 'logo16.png', 32: 'logo32.png' });
    const windows = path.join(ROOT, 'desktop', 'windows', 'icon.ico');
    for (const size of [16, 32]) {
      expect(readFileSync(path.join(ROOT, 'public', `logo${size}.png`)).equals(icoEntry(windows, size)), `logo${size}`).toBe(true);
      expect(icoEntry(path.join(ROOT, 'public', 'favicon.ico'), size).equals(icoEntry(windows, size)), `favicon.ico ${size}`).toBe(true);
    }
    // 48 ve 128 px ana çizim (büyütme yok); Web Store'un 128 px'i ayrı (scripts/gorsel)
    expect(readFileSync(path.join(ROOT, 'public', 'logo48.png')).equals(icoEntry(windows, 48))).toBe(false);
    const generator = read('scripts', 'uygulama-simgeleri.mjs');
    expect(generator).toContain("const tileIcon = (size) => (size === 16 || size === 32 ? sharp(Buffer.from(tileIconSvg(size))).png().toBuffer() : png(size, tile({ size, radius: size / 4 })));");
    expect(read('scripts', 'magaza', 'chrome-paket.mjs')).toContain('Object.values(manifest.action?.default_icon ?? {})');
  });

  it('sitenin favicon.ico\'su: 16 ve 32 px küçük boyut yöntemiyle (Windows\'unkiyle bayt bayt aynı), 48 px ve apple-touch-icon favicon.svg\'den', () => {
    const site = path.join(ROOT, 'site', 'pass.codeyzer.com');
    const windows = path.join(ROOT, 'desktop', 'windows', 'icon.ico');
    for (const size of [16, 32]) expect(icoEntry(path.join(site, 'public', 'favicon.ico'), size).equals(icoEntry(windows, size)), `${size} px`).toBe(true);
    expect(icoEntry(path.join(site, 'public', 'favicon.ico'), 48).equals(icoEntry(windows, 48))).toBe(false);
    const script = read('site', 'pass.codeyzer.com', 'scripts', 'simgeler.mjs');
    expect(script).toContain("import { tileIconSvg } from '../../../scripts/simge-turetme.mjs';");
    expect(script).toContain('size === 16 || size === 32');
    expect(pngHeader(path.join(site, 'public', 'apple-touch-icon.png'))).toEqual({ width: 180, height: 180, colorType: 2 });
  });

  it('mağaza simgesi kırpmasız tam kare, köşeleri opak, 32 bit (Play)', () => {
    expect(read('scripts', 'gorsel', 'gorsel.mjs')).toContain('await sharp(iconSvg(size, tile({ size, radius: 0 }))).flatten({ background: TILE }).ensureAlpha().png().toFile(file);');
  });
});

describe('iPhone: Icon Composer belgesi', () => {
  const DOC = path.join(ROOT, 'ios', 'App', 'App', 'AppIcon.icon');
  interface Layer { glass: boolean; 'image-name-specializations': { appearance?: string; value: string }[] }
  const doc = () =>
    JSON.parse(readFileSync(path.join(DOC, 'icon.json'), 'utf8')) as {
      'fill-specializations': { appearance?: string; value: { solid: string } }[];
      groups: { layers: Layer[]; specular: boolean; shadow: { opacity: number } }[];
      'supported-platforms': { squares: string[] };
    };

  it('koyu görünümde karo kendi rengini korur; renklendirilmişte katman tek renkli işaret; cam, parlama ve gölge kapalı', () => {
    const { 'fill-specializations': fill, groups, 'supported-platforms': platforms } = doc();
    expect(fill).toEqual([{ value: { solid: iconComposerColor(TILE) } }, { appearance: 'dark', value: { solid: iconComposerColor(TILE) } }]);
    const layers = groups.flatMap((group) => group.layers);
    expect(layers.map((layer) => layer['image-name-specializations'])).toEqual([[{ value: 'isaret.svg' }, { appearance: 'tinted', value: TINTED_LAYER }]]);
    for (const layer of layers) expect(layer.glass).toBe(false);
    for (const group of groups) expect([group.specular, group.shadow.opacity]).toEqual([false, 0]);
    expect(platforms).toEqual({ squares: ['iOS'] });
  });

  it('katman Mac\'inkiyle aynı işaret; tek renkli katman 1024 px alfalı PNG; depodaki belge üreticinin çıktısı', () => {
    const generated = iconComposerDocument('iOS');
    for (const [name, content] of Object.entries(generated)) expect(readFileSync(path.join(DOC, name), 'utf8'), name).toBe(content);
    expect(generated['Assets/isaret.svg']).toBe(iconComposerDocument('macOS')['Assets/isaret.svg']);
    expect(pngHeader(path.join(DOC, 'Assets', TINTED_LAYER))).toEqual({ width: 1024, height: 1024, colorType: 6 });
    expect(read('scripts', 'uygulama-simgeleri.mjs')).toContain("await writeIconDocument(path.join(ROOT, 'ios/App/App/AppIcon.icon'), 'iOS');");
  });

  it('Xcode projesi belgeyi uygulamanın kaynaklarına koyar, simgenin adı belgenin adı; eski simge seti yok', () => {
    const project = read('ios', 'App', 'App.xcodeproj', 'project.pbxproj');
    expect(project).toContain('/* AppIcon.icon */ = {isa = PBXFileReference; lastKnownFileType = folder.iconcomposer.icon; path = AppIcon.icon; sourceTree = "<group>"; };');
    const resources = between(project, '504EC3021FED79650016851F /* Resources */ = {', 'runOnlyForDeploymentPostprocessing');
    expect(resources).toContain('/* AppIcon.icon in Resources */');
    expect(project.match(/ASSETCATALOG_COMPILER_APPICON_NAME = (\w+);/g)).toEqual(['ASSETCATALOG_COMPILER_APPICON_NAME = AppIcon;', 'ASSETCATALOG_COMPILER_APPICON_NAME = AppIcon;']);
    expect(() => readFileSync(path.join(ROOT, 'ios', 'App', 'App', 'Assets.xcassets', 'AppIcon.appiconset', 'Contents.json'))).toThrow();
  });
});
