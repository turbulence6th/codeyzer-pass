import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LOCALES, pathFor } from '../lib/routes';
import { SITE, STATIC_FILES } from '../lib/site';

/**
 * Güvenlik açığı bildirme iletişimi (RFC 9116; TANITIM_SITESI.md 12.9, SECURITY.md): `public/.well-known/security.txt`
 * derlemeye olduğu gibi girer. İletişim sitenin destek adresidir, politika güvenlik sayfasıdır (iki dilde). Expires bir
 * yıldan yakındır (RFC'nin önerisi) ve geçmemiştir: süresi dolunca bu test ve derleme durur, dosya yenilenir.
 */
const metin = readFileSync(new URL('../../public/.well-known/security.txt', import.meta.url), 'utf8');

/** Yorum ve boş satır dışındaki satırlar: [alan, değer]. */
const alanlar: Array<[string, string]> = metin
  .split(/\r?\n/)
  .filter((satir) => satir.trim() && !satir.startsWith('#'))
  .map((satir) => {
    const ayrac = satir.indexOf(':');
    return [satir.slice(0, ayrac), satir.slice(ayrac + 1).trim()];
  });

const degerler = (ad: string) => alanlar.filter(([alan]) => alan.toLowerCase() === ad.toLowerCase()).map(([, deger]) => deger);

const GUN = 24 * 60 * 60 * 1000;

describe('security.txt (RFC 9116)', () => {
  it('yalnız bilinen alanlar, her biri "Alan: değer"', () => {
    for (const [alan, deger] of alanlar) {
      expect(['Contact', 'Expires', 'Preferred-Languages', 'Canonical', 'Policy'], alan).toContain(alan);
      expect(deger, alan).not.toBe('');
    }
  });

  it('iletişim sitenin destek adresi', () => {
    expect(degerler('Contact')).toEqual([`mailto:${SITE.supportEmail}`]);
  });

  it('Expires tek, RFC 3339 biçiminde, geçmemiş ve bir yıldan yakın', () => {
    const [expires, ...fazla] = degerler('Expires');

    expect(fazla).toEqual([]);
    expect(expires).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/);
    const kalan = Date.parse(expires) - Date.now();
    expect(kalan, 'security.txt’in süresi dolmuş: Expires’ı bir yıl ileri al').toBeGreaterThan(0);
    expect(kalan).toBeLessThanOrEqual(366 * GUN);
  });

  it('tercih edilen diller sitenin dilleri', () => {
    expect(degerler('Preferred-Languages')).toEqual([LOCALES.join(', ')]);
  });

  it('kanonik adres dosyanın kendi adresi, politika iki dilde güvenlik sayfası', () => {
    expect(degerler('Canonical')).toEqual([`${SITE.origin}${STATIC_FILES.securityTxt}`]);
    expect([...degerler('Policy')].sort()).toEqual(LOCALES.map((locale) => `${SITE.origin}${pathFor('security', locale)}`).sort());
  });

  it('düz ASCII, satır sonuyla biter', () => {
    expect(metin).toMatch(/^[\t\n\r\x20-\x7e]*$/);
    expect(metin.endsWith('\n')).toBe(true);
  });
});
