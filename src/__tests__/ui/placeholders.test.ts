// @vitest-environment node
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { en } from '../../i18n/en';

/**
 * Yer tutucular (ARAYUZ_KURALLARI.md 5.7): örnek değer gösteren yer tutucu örnek olduğunu metinle de söyler ("ör. Trendyol",
 * İngilizcede "e.g. "): girilmiş değer sanılmaz. Arama kutularının yer tutucusu ("Kasada ara") örnek değil yönergedir, öneki
 * yoktur. Her yer tutucu katalogdan geçer (t). Alanın adı her zaman etikettedir.
 */
const ROOT = join(__dirname, '../../');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return path.endsWith('.tsx') ? [path] : [];
  });
}

/** Arayüzdeki bütün `placeholder=` değerleri (dosya ve ham değer). */
function placeholders(): Array<{ file: string; value: string }> {
  return files(join(ROOT, 'ui')).flatMap((path) =>
    Array.from(readFileSync(path, 'utf8').matchAll(/placeholder=(\{[^}]*\}|"[^"]*")/g), (match) => ({ file: relative(ROOT, path), value: match[1] })),
  );
}

describe('yer tutucular', () => {
  it('her yer tutucu katalogdan geçer: örnekse "ör. " ile başlar, değilse arama yönergesidir', () => {
    const wrong = placeholders().filter(({ value }) => {
      if (value === '{placeholder}') return false;
      const key = /^\{t\('([^']*)'\)\}$/.exec(value)?.[1];
      return key === undefined || !(key.startsWith('ör. ') || /(^| )ara$/i.test(key));
    });
    expect(wrong).toEqual([]);
  });

  it('örnek yer tutucuların İngilizcesi "e.g. " ile başlar', () => {
    const examples = Object.entries(en).filter(([key]) => key.startsWith('ör. '));
    expect(examples.length).toBeGreaterThan(0);
    expect(examples.filter(([, value]) => !value.startsWith('e.g. '))).toEqual([]);
  });
});
