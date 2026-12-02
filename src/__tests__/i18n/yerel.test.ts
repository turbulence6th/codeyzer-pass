// @vitest-environment node
/**
 * Yerel katmanın dili (AGENTS.md 16): Swift'in kataloğu (apple/Sources/CodeyzerDil/en.swift) ve izin pencerelerinin
 * metinleri (InfoPlist.strings). Swift derlemesi anahtarı denetlemez: Loc.t'ye verilen metin katalogda yoksa İngilizcede
 * Türkçe görünürdü; izin metninin bir dili eksikse sistem o dilde taban metni (İngilizce) gösterirdi.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { en } from '../../i18n/en';

const ROOT = join(__dirname, '..', '..', '..');
const SWIFT_ROOTS = ['apple/Sources', 'ios/App/App', 'ios/App/AutoFillExtension', 'desktop/mac'];
const CATALOG = 'apple/Sources/CodeyzerDil/en.swift';

function swiftFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(join(ROOT, dir))) {
    const path = `${dir}/${name}`;
    if (statSync(join(ROOT, path)).isDirectory()) swiftFiles(path, out);
    else if (name.endsWith('.swift') && path !== CATALOG) out.push(path);
  }
  return out;
}

const unescape = (text: string) => text.replace(/\\(["\\'])/g, '$1').replace(/\\n/g, '\n');
const tokens = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort().join(',');

function swiftCatalog(): Map<string, string> {
  const source = readFileSync(join(ROOT, CATALOG), 'utf8');
  const entries = [...source.matchAll(/^\s*"((?:\\.|[^"\\])*)"\s*:\s*"((?:\\.|[^"\\])*)",?\s*$/gm)].map((m) => [unescape(m[1]), unescape(m[2])] as const);
  const catalog = new Map(entries);
  expect(catalog.size, 'yinelenen anahtar').toBe(entries.length);
  return catalog;
}

/** Loc.t("…") çağrılarının anahtarları, dosyasıyla. Aradeğerleme (\(…)) anahtarda olamaz: katalogda bulunmaz. */
function usedKeys(): Array<{ key: string; file: string }> {
  return swiftFiles('apple/Sources')
    .concat(...SWIFT_ROOTS.slice(1).map((dir) => swiftFiles(dir)))
    .flatMap((file) => [...readFileSync(join(ROOT, file), 'utf8').matchAll(/Loc\.t\("((?:\\.|[^"\\])*)"/g)].map((m) => ({ key: unescape(m[1]), file })));
}

describe('Swift kataloğu', () => {
  const catalog = swiftCatalog();
  const used = usedKeys();

  it('taranan çağrılar ve katalog boş değil (tarama kırılırsa yalancı yeşil olmasın)', () => {
    expect(catalog.size).toBeGreaterThan(50);
    expect(used.length).toBeGreaterThan(50);
  });

  it("her Loc.t anahtarı katalogda; anahtarda aradeğerleme yok, değer {jeton}'la verilir", () => {
    const missing = used.filter(({ key }) => !catalog.has(key)).map(({ key, file }) => `${file}: ${key}`);
    expect(missing, missing.join('\n')).toEqual([]);
    expect(used.filter(({ key }) => key.includes('\\(')).map(({ file }) => file)).toEqual([]);
  });

  it('katalogdaki her anahtar kullanılıyor', () => {
    const keys = new Set(used.map(({ key }) => key));
    expect([...catalog.keys()].filter((key) => !keys.has(key))).toEqual([]);
  });

  it('jetonlar aynı, çeviride Türkçe harf yok, boş çeviri yok', () => {
    const entries = [...catalog];
    expect(entries.filter(([key, text]) => tokens(key) !== tokens(text)).map(([key]) => key)).toEqual([]);
    expect(entries.filter(([, text]) => /[çğıöşüÇĞİÖŞÜ]/.test(text) || !text.trim()).map(([key]) => key)).toEqual([]);
  });

  it('uygulamanın kataloğunda da olan metin aynı çevrilir', () => {
    const app = en as Record<string, string>;
    const differs = [...catalog].filter(([key, text]) => key in app && app[key] !== text).map(([key, text]) => `${key}: Swift «${text}», uygulama «${app[key]}»`);
    expect(differs, differs.join('\n')).toEqual([]);
  });
});

/**
 * İzin pencerelerinin metinleri: taban İngilizce (Info.plist; Electron'da package.json › build.mac.extendInfo), her dilin
 * .strings'i aynı anahtarlarla.
 */
const PERMISSION_TEXTS = [
  { name: 'iPhone uygulaması', base: () => plistTexts('ios/App/App/Info.plist'), dir: 'ios/App/App' },
  { name: 'iPhone otomatik doldurma uzantısı', base: () => plistTexts('ios/App/AutoFillExtension/Info.plist'), dir: 'ios/App/AutoFillExtension' },
  { name: 'Mac uygulaması (Electron)', base: () => extendInfoTexts('desktop/package.json'), dir: 'desktop/mac/infoplist' },
  { name: 'Mac ağ yardımcısı', base: () => plistTexts('desktop/mac/ag/Info.plist'), dir: 'desktop/mac/ag' },
];

function extendInfoTexts(file: string): Map<string, string> {
  const info = (JSON.parse(readFileSync(join(ROOT, file), 'utf8')) as { build: { mac: { extendInfo: Record<string, unknown> } } }).build.mac.extendInfo;
  return new Map(Object.entries(info).filter((entry): entry is [string, string] => /^NS\w+UsageDescription$/.test(entry[0]) && typeof entry[1] === 'string'));
}

function plistTexts(file: string): Map<string, string> {
  const source = readFileSync(join(ROOT, file), 'utf8');
  const entity = (text: string) => text.replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  return new Map([...source.matchAll(/<key>(NS\w+UsageDescription)<\/key>\s*<string>([^<]*)<\/string>/g)].map((m) => [m[1], entity(m[2])]));
}

function stringsFile(file: string): Map<string, string> {
  const source = readFileSync(join(ROOT, file), 'utf8');
  return new Map([...source.matchAll(/^"(\w+)"\s*=\s*"((?:\\.|[^"\\])*)";\s*$/gm)].map((m) => [m[1], unescape(m[2])]));
}

describe.each(PERMISSION_TEXTS)('izin metinleri: $name', ({ base: read, dir }) => {
  const base = read();
  const english = stringsFile(`${dir}/en.lproj/InfoPlist.strings`);
  const turkish = stringsFile(`${dir}/tr.lproj/InfoPlist.strings`);

  it('her izin metni iki dilde de var', () => {
    expect(base.size).toBeGreaterThan(0);
    expect([...english.keys()].sort()).toEqual([...base.keys()].sort());
    expect([...turkish.keys()].sort()).toEqual([...base.keys()].sort());
  });

  it('taban metin İngilizcesiyle aynı; Türkçesi Türkçe, İngilizcesi değil', () => {
    for (const [key, text] of base) expect(english.get(key), key).toBe(text);
    for (const [key, text] of english) {
      expect(text, key).not.toMatch(/[çğıöşüÇĞİÖŞÜ]/);
      expect(turkish.get(key), key).not.toBe(text);
    }
  });
});

/**
 * Android'in WebView dışındaki metinleri (otomatik doldurma): values İngilizce (taban), values-tr Türkçe. Ekran onları
 * uygulamanın dilinde alır (dil.AppTexts). Uygulamanın ya da Swift'in kataloğunda da olan metin aynı çevrilir.
 */
describe('Android metinleri', () => {
  const ANDROID = 'android/app/src/main';
  /** Çevrilmeyen adlar: marka ve paket kimlikleri. */
  const FIXED = new Set(['app_name', 'title_activity_main', 'package_name', 'custom_url_scheme']);
  const strings = (file: string) =>
    new Map(
      [...readFileSync(join(ROOT, file), 'utf8').matchAll(/<string name="(\w+)"[^>]*>([^<]*)<\/string>/g)].map((m) => [m[1], m[2].replace(/\\'/g, "'").replace(/\\"/g, '"')] as const),
    );
  const english = strings(`${ANDROID}/res/values/strings.xml`);
  const turkish = strings(`${ANDROID}/res/values-tr/strings.xml`);
  const args = (text: string) => [...text.matchAll(/%(\d+)\$[sd]/g)].map((m) => m[0]).sort().join(',');

  it('her metin iki dilde; biçim jetonları aynı; İngilizcede Türkçe harf yok', () => {
    const names = [...english.keys()].filter((name) => !FIXED.has(name));
    expect(names.length).toBeGreaterThan(20);
    expect([...turkish.keys()].sort()).toEqual(names.sort());
    expect(names.filter((name) => args(english.get(name)!) !== args(turkish.get(name)!))).toEqual([]);
    expect(names.filter((name) => /[çğıöşüÇĞİÖŞÜ]/.test(english.get(name)!))).toEqual([]);
  });

  it("Kotlin'deki her R.string tanımlı", () => {
    const kotlin = (dir: string): string[] =>
      readdirSync(join(ROOT, dir)).flatMap((name) => {
        const path = `${dir}/${name}`;
        if (statSync(join(ROOT, path)).isDirectory()) return kotlin(path);
        return name.endsWith('.kt') ? [readFileSync(join(ROOT, path), 'utf8')] : [];
      });
    const used = new Set(kotlin(`${ANDROID}/java`).flatMap((source) => [...source.matchAll(/R\.string\.(\w+)/g)].map((m) => m[1])));
    expect(used.size).toBeGreaterThan(20);
    expect([...used].filter((name) => !english.has(name))).toEqual([]);
  });

  it('uygulamanın ya da Swift kataloğunda da olan metin aynı çevrilir', () => {
    const app = en as Record<string, string>;
    const swift = swiftCatalog();
    const differs = [...turkish].flatMap(([name, text]) => {
      const reference = app[text] ?? swift.get(text);
      return reference !== undefined && reference !== english.get(name) ? [`${name}: Android «${english.get(name)}», katalog «${reference}»`] : [];
    });
    expect(differs, differs.join('\n')).toEqual([]);
  });
});
