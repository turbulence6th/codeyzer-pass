// @vitest-environment node
/**
 * Dil desteğinin çekirdeği ve kataloğu (AGENTS.md 16; Codeyzer Screen'in `shared/i18n/index.test.ts`'i). Katalog paritesi:
 * Türkçe anahtar ile her çeviri arasında `{jeton}` kümesi ve `**vurgu**` sayısı aynı olmalı. Tür jetonu denetlemez:
 * yazım hatalı `{devcie}` derlenir, kullanıcı satırda düz `{devcie}` görürdü (interpolate bilinmeyen jetonu bırakır).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import ts from '@typescript/typescript6';
import { afterEach, describe, expect, it } from 'vitest';
import { en } from '../../i18n/en';
import {
  interpolate,
  isLanguageMode,
  isLocale,
  isMsgId,
  LANGUAGE_NAMES,
  localeTag,
  LOCALES,
  MsgId,
  resolveLocale,
  stripContext,
  translate,
  TRANSLATIONS,
} from '../../i18n';
import { formatLocale, getLocale, setLanguage, t, tCount } from '../../i18n/locale';
import { cleanParams } from '../../i18n/text';

const ROOT = join(__dirname, '..', '..', '..');

afterEach(() => {
  setLanguage('tr');
});

describe('resolveLocale', () => {
  it('seçilen dil olduğu gibi', () => {
    expect(resolveLocale('tr', 'en-US')).toBe('tr');
    expect(resolveLocale('en', 'tr-TR')).toBe('en');
  });

  it('sistem: dilin alt etiketi (tr-TR, tr_TR, TR); arayüzün dili değilse İngilizce', () => {
    expect(resolveLocale('system', 'tr-TR')).toBe('tr');
    expect(resolveLocale('system', 'tr_TR')).toBe('tr');
    expect(resolveLocale('system', 'TR')).toBe('tr');
    expect(resolveLocale('system', 'en-GB')).toBe('en');
    // Örnek gerçek bir dil değil: dil eklenince test kuralı değil o günkü listeyi sınamasın (Screen'in dersi)
    expect(resolveLocale('system', 'xx-XX')).toBe('en');
    expect(resolveLocale('system', '')).toBe('en');
  });

  it('listedeki her dil sistemin dilinden seçilir', () => {
    for (const locale of LOCALES) {
      expect(resolveLocale('system', `${locale}-XX`)).toBe(locale);
      expect(resolveLocale('system', locale.toUpperCase())).toBe(locale);
    }
  });

  it('tanınmayan kayıtlı değer (ileri sürümden kalma) sistem sayılır, katalogsuz dile gitmez', () => {
    expect(resolveLocale('xx', 'tr-TR')).toBe('tr');
    expect(resolveLocale(undefined, 'en-US')).toBe('en');
    expect(isLanguageMode('xx')).toBe(false);
    expect(isLanguageMode('system')).toBe(true);
    expect(isLocale('system')).toBe(false);
  });
});

describe('dil listesi', () => {
  it('kaynak (tr) dışındaki her dilin kataloğu var', () => {
    expect(LOCALES).toContain('tr');
    expect(Object.keys(TRANSLATIONS).sort()).toEqual(LOCALES.filter((locale) => locale !== 'tr').sort());
  });

  it('her dilin seçicide kendi adı, etiketi var', () => {
    const names = LOCALES.map((locale) => LANGUAGE_NAMES[locale]);
    expect(new Set(names).size).toBe(names.length);
    for (const locale of LOCALES) expect(localeTag(locale)).toMatch(new RegExp(`^${locale}-`));
  });
});

describe('metin işlevleri', () => {
  it('interpolate: jeton değeri; bilinmeyen jeton olduğu gibi kalır', () => {
    expect(interpolate('{device} eklendi', { device: 'Mac' })).toBe('Mac eklendi');
    expect(interpolate('{a} {b}', { a: 1 })).toBe('1 {b}');
    expect(interpolate('{a}', {})).toBe('{a}');
  });

  it('stripContext: bitişik · bağlam işaretidir, boşluklu · metnin kendisidir', () => {
    expect(stripContext('{count} hesap·tekil')).toBe('{count} hesap');
    expect(stripContext('Kasa açık · {device}')).toBe('Kasa açık · {device}');
    expect(stripContext('Eşitlendi · {device}, {time}')).toBe('Eşitlendi · {device}, {time}');
    expect(stripContext('Kapat')).toBe('Kapat');
  });

  it('cleanParams: dışarıdan gelen değerlerden yalnız metin ve sayı', () => {
    expect(cleanParams({ a: 'x', b: 2, c: { d: 1 }, e: null })).toEqual({ a: 'x', b: 2 });
    expect(cleanParams('x')).toBeUndefined();
    expect(cleanParams([1])).toBeUndefined();
  });

  it('isMsgId: yalnız kataloğun anahtarı', () => {
    expect(isMsgId('Kasa kilitli')).toBe(true);
    expect(isMsgId('Kasa kilitli değil mi')).toBe(false);
    expect(isMsgId('toString')).toBe(false);
  });
});

describe('çeviri', () => {
  it('Türkçede metnin kendisi (bağlam işareti kırpılır), İngilizcede katalog', () => {
    expect(translate('tr', 'Kasa kilitli')).toBe('Kasa kilitli');
    expect(translate('en', 'Kasa kilitli')).toBe('Vault locked');
    expect(translate('tr', '{count} hesap·tekil', { count: 1 })).toBe('1 hesap');
  });

  it('o anki dil: setLanguage, t ve tarih biçimi', () => {
    setLanguage('en', 'tr-TR');
    expect(getLocale()).toBe('en');
    expect(t('{device} eklendi', { device: 'iPhone' })).toBe('iPhone added');
    // Sistemin dili arayüzünkü değil: dilin varsayılan bölgesi
    expect(formatLocale()).toBe('en-GB');
    setLanguage('system', 'en-US');
    expect(formatLocale()).toBe('en-US');
    setLanguage('system', 'tr-TR');
    expect(getLocale()).toBe('tr');
  });

  it('tCount: İngilizcede tekil ve çoğul, Türkçede aynı metin', () => {
    setLanguage('en');
    expect(tCount(1, '{count} hesap·tekil', '{count} hesap')).toBe('1 account');
    expect(tCount(3, '{count} hesap·tekil', '{count} hesap')).toBe('3 accounts');
    expect(tCount(0, '{count} hesap·tekil', '{count} hesap')).toBe('0 accounts');
    setLanguage('tr');
    expect(tCount(1, '{count} hesap·tekil', '{count} hesap')).toBe('1 hesap');
    expect(tCount(3, '{count} hesap·tekil', '{count} hesap')).toBe('3 hesap');
  });
});

describe.each(Object.entries(TRANSLATIONS))('%s kataloğu: kaynakla parite', (locale, catalog) => {
  const entries = Object.entries(catalog as Record<string, string>);
  const tokens = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort().join(',');
  const marks = (text: string) => text.split('**').length - 1;

  it('anahtar kümesi en.ts ile birebir (tarama kırılırsa yalancı yeşil olmasın)', () => {
    expect(Object.keys(en).length).toBeGreaterThan(700);
    expect(Object.keys(catalog).sort()).toEqual(Object.keys(en).sort());
  });

  it('her girişte Türkçe anahtar ile çevirinin jetonları aynı', () => {
    const mismatched = entries.filter(([key, text]) => tokens(key) !== tokens(text)).map(([key, text]) => `«${key}» [${tokens(key)}] ${locale}: [${tokens(text)}]`);
    expect(mismatched, mismatched.join('\n')).toEqual([]);
  });

  it('**vurgu** işaretleri korunmuş', () => {
    const mismatched = entries.filter(([key, text]) => marks(key) !== marks(text)).map(([key]) => key);
    expect(mismatched).toEqual([]);
  });

  it('boş çeviri yok, çeviride bağlam işareti yok', () => {
    expect(entries.filter(([, text]) => text.trim() === '').map(([key]) => key)).toEqual([]);
    expect(entries.filter(([, text]) => stripContext(text) !== text).map(([key]) => key)).toEqual([]);
  });

  it('kaynağın kopyası olan cümle yok (üç ve daha çok sözcük); Türkçe harf kalmamış', () => {
    const sentence = /\p{L}{2,}\s+\p{L}{2,}\s+\p{L}{2,}/u;
    const copied = entries.filter(([key, text]) => text === stripContext(key) && sentence.test(text.replace(/\{\w+\}/g, ' '))).map(([key]) => key);
    expect(copied).toEqual([]);
    if (locale === 'en') {
      const turkish = entries.filter(([, text]) => /[çğıöşüÇĞİÖŞÜ]/.test(text)).map(([key]) => key);
      expect(turkish).toEqual([]);
    }
  });
});

describe('katalog ve kaynak kod', () => {
  const keys = Object.keys(en) as MsgId[];

  it('tekil anahtarın (·tekil) çoğulu da var: tCount ikisini birlikte ister', () => {
    const orphans = keys.filter((key) => key.endsWith('·tekil') && !keys.includes(stripContext(key) as MsgId));
    expect(orphans).toEqual([]);
  });

  /**
   * Kullanılmayan anahtar kalmasın: metin koddan silinince katalogda unutulur, çevirisi bakımsız kalır. Anahtar kaynakta
   * dizgi olarak geçmeli (TypeScript'in bütün dizgileri); yerel katmanın gönderip arayüzün çevirdiği iletiler (kamera izni,
   * Drive izni, köprü programının "masaüstü çalışmıyor"u) Swift, Kotlin ve C++ kaynağında geçer.
   */
  it('her anahtar kaynakta kullanılıyor', () => {
    const literals = new Set<string>();
    const collect = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const absolute = join(dir, name);
        const path = relative(ROOT, absolute).split(sep).join('/');
        if (path === 'src/__tests__' || path === 'src/i18n/en.ts') continue;
        if (statSync(absolute).isDirectory()) collect(absolute);
        else if (/\.tsx?$/.test(name)) {
          const file = ts.createSourceFile(name, readFileSync(absolute, 'utf8'), ts.ScriptTarget.Latest, true, name.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
          const visit = (node: ts.Node) => {
            if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) literals.add(node.text);
            node.forEachChild(visit);
          };
          visit(file);
        }
      }
    };
    collect(join(ROOT, 'src'));
    collect(join(ROOT, 'desktop/src'));
    const native = [
      'ios/App/App/Plugins/QrScannerPlugin.swift',
      'ios/App/App/Plugins/GoogleDrivePlugin.swift',
      'android/app/src/main/java/com/codeyzer/pass/plugins/QrScannerPlugin.kt',
      'android/app/src/main/java/com/codeyzer/pass/plugins/GoogleDrivePlugin.kt',
      'apple/Sources/codeyzer-pass-host/main.swift',
      'desktop/windows/yardimci.cpp',
    ]
      .map((file) => readFileSync(join(ROOT, file), 'utf8'))
      .join('\n');
    expect(literals.size).toBeGreaterThan(1000);
    const unused = keys.filter((key) => !literals.has(key) && !native.includes(`"${key}"`));
    expect(unused, `kullanılmayan anahtarlar:\n${unused.join('\n')}`).toEqual([]);
  });
});
