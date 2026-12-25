// @vitest-environment node
/**
 * Bağlı siteler (CHROME_EKLENTISI.md 6.15): ortak örnekler (test-verileri/bagli-siteler/eslesme.json; Kotlin ve Swift
 * testleri de aynı dosyayı okur) paketteki listeyle; sonra kuralın kendisi kurgu listeyle.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { linkedSites, linkedTargets, siteMatch } from '../../app/linkedSites';

const ornekler = JSON.parse(readFileSync('test-verileri/bagli-siteler/eslesme.json', 'utf8')) as {
  matches: Array<{ record: string; page: string; match: 'ayni' | 'bagli' | null }>;
  targets: Array<{ record: string; targets: string[] }>;
};

describe('bağlı siteler: ortak örnekler', () => {
  it('kaydın sitesi sayfanınkiyle aynı, listede bağlı ya da hiçbiri', () => {
    expect(ornekler.matches.length).toBeGreaterThan(10);
    for (const { record, page, match } of ornekler.matches) {
      expect(siteMatch(record, page), `${record} → ${page}`).toBe(match ?? undefined);
    }
  });

  it('kaydın önerilebileceği bağlı siteler (iPhone ve Mac’in öneri kimlikleri), sıralı', () => {
    for (const { record, targets } of ornekler.targets) expect(linkedTargets(record), record).toEqual(targets);
  });
});

describe('bağlı siteler: kural', () => {
  const liste = linkedSites({
    shared: [
      ['a.com', 'b.com', 'c.com'],
      ['c.com', 'd.com'],
    ],
    oneWay: [{ from: ['eski.com', 'eski2.com'], to: ['yeni.com'] }],
  });

  it('iki yönlü grupta her site öbürleriyle bağlı; bir site birden çok grupta olabilir, gruplar birbirine geçmez', () => {
    expect(liste.match('a.com', 'b.com')).toBe('bagli');
    expect(liste.match('b.com', 'a.com')).toBe('bagli');
    expect(liste.match('c.com', 'd.com')).toBe('bagli');
    expect(liste.match('a.com', 'd.com')).toBeUndefined();
    expect(liste.targets('c.com')).toEqual(['a.com', 'b.com', 'd.com']);
  });

  it('tek yönlü bağ: eski sitenin hesabı yenide önerilir, tersi ya da iki eski site arası değil', () => {
    expect(liste.match('eski.com', 'yeni.com')).toBe('bagli');
    expect(liste.match('yeni.com', 'eski.com')).toBeUndefined();
    expect(liste.match('eski.com', 'eski2.com')).toBeUndefined();
    expect(liste.targets('yeni.com')).toEqual([]);
  });

  it('aynı site her zaman "ayni"; listede olmayan site ve boş site bağlı değil', () => {
    expect(liste.match('x.com', 'x.com')).toBe('ayni');
    expect(liste.match('a.com', 'a.com')).toBe('ayni');
    expect(liste.match('x.com', 'a.com')).toBeUndefined();
    expect(liste.match('', 'a.com')).toBeUndefined();
    expect(liste.targets('x.com')).toEqual([]);
  });

  it('kaydın ve sayfanın alt alanı aynı sitedir; adres de verilebilir', () => {
    expect(liste.match('https://giris.a.com/login', 'www.b.com')).toBe('bagli');
    expect(liste.match('a.com', 'https://x.a.com/')).toBe('ayni');
    expect(liste.targets('https://giris.eski.com/')).toEqual(['yeni.com']);
  });

  describe('"=" ile yazılan alan (Apple yalnız o alt alanı yazmış): siteye genişlemez', () => {
    const alanlar = linkedSites({
      shared: [['meh.com', '=shop.univision.com']],
      oneWay: [{ from: ['heroku.com', '=soundok.koivis.com'], to: ['=verify.salesforce.com'] }],
    });

    it('sayfa tarafında o alan ve alt alanları uyar, sitenin geri kalanı uymaz', () => {
      expect(alanlar.match('heroku.com', 'verify.salesforce.com')).toBe('bagli');
      expect(alanlar.match('heroku.com', 'https://eu.verify.salesforce.com/')).toBe('bagli');
      expect(alanlar.match('heroku.com', 'evilcorp.my.salesforce.com')).toBeUndefined();
      expect(alanlar.match('heroku.com', 'salesforce.com')).toBeUndefined();
      expect(alanlar.match('heroku.com', 'xverify.salesforce.com')).toBeUndefined();
      expect(alanlar.match('meh.com', 'shop.univision.com')).toBe('bagli');
      expect(alanlar.match('meh.com', 'univision.com')).toBeUndefined();
    });

    it('kayıt tarafında kaydın alanı o alan ya da alt alanı olmalı', () => {
      expect(alanlar.match('soundok.koivis.com', 'verify.salesforce.com')).toBe('bagli');
      expect(alanlar.match('www.soundok.koivis.com', 'verify.salesforce.com')).toBe('bagli');
      expect(alanlar.match('koivis.com', 'verify.salesforce.com')).toBeUndefined();
      expect(alanlar.match('xsoundok.koivis.com', 'verify.salesforce.com')).toBeUndefined();
      expect(alanlar.match('shop.univision.com', 'meh.com')).toBe('bagli');
      expect(alanlar.match('univision.com', 'meh.com')).toBeUndefined();
      // Aynı site yine aynıdır: liste yalnız eşdeğerlik ekler
      expect(alanlar.match('univision.com', 'shop.univision.com')).toBe('ayni');
    });

    it('önerilebileceği alan adları "=" olmadan, alt alanıyla', () => {
      expect(alanlar.targets('heroku.com')).toEqual(['verify.salesforce.com']);
      expect(alanlar.targets('soundok.koivis.com')).toEqual(['verify.salesforce.com']);
      expect(alanlar.targets('koivis.com')).toEqual([]);
      expect(alanlar.targets('meh.com')).toEqual(['shop.univision.com']);
      expect(alanlar.targets('shop.univision.com')).toEqual(['meh.com']);
      expect(alanlar.targets('univision.com')).toEqual([]);
    });
  });
});
