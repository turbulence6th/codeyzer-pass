// @vitest-environment node
// Bağlı siteler listesi (CHROME_EKLENTISI.md 6.15): Apple'ın listesinin kayıt edilebilir alan adına çevrilmesi ve
// platformlardaki kopyaların kaynakla aynı olması. Disk okunur, ağ yok.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { OUTPUTS, SOURCE, linkedSitesData, linkedSitesJson, listSite, swiftSource } from './bagli-siteler.mjs';

const read = (url) => readFileSync(url, 'utf8');

describe('bağlı siteler listesinin çevrilmesi', () => {
  const meta = { commit: 'abc123', date: '2026-12-12' };

  it('her ad kayıt edilebilir alan adına çevrilir: uygulamadaki siteOf (tldts, özel bölümüyle; www. atılır)', () => {
    expect(listSite('signin.costco.com')).toBe('costco.com');
    expect(listSite('www.seek.com.au')).toBe('seek.com.au');
    expect(listSite('Login.Seek.COM.')).toBe('seek.com');
    expect(listSite('portal.titech.ac.jp')).toBe('titech.ac.jp');
  });

  it('ortak sonekin kendisi, kayıt edilebilir alanı olmayan ad ve paylaşılan barındırmanın (tldts özel bölümü) alanı hatadır', () => {
    for (const name of ['github.io', 'herokuapp.com', 'blogspot.com', 'com', 'co.uk', 'localhost', '192.168.1.1', '']) {
      expect(() => listSite(name), name).toThrow(/bağlı site/i);
    }
    for (const name of ['deniz.github.io', 'x.herokuapp.com', 'www.ornek.blogspot.com']) {
      expect(() => listSite(name), name).toThrow(/bağlı site/i);
    }
    expect(() => linkedSitesData([{ shared: ['a.com', 'kotu.github.io'] }], meta)).toThrow(/kotu\.github\.io/);
    expect(() => linkedSitesData([{ from: ['herokuapp.com'], to: ['b.com'] }], meta)).toThrow(/herokuapp\.com/);
  });

  it('iki yönlü gruplar ve tek yönlü bağlar ayrı tutulur; tekrarlar ve tek siteye inen gruplar atılır', () => {
    const data = linkedSitesData(
      [
        { shared: ['steampowered.com', 'steamcommunity.com', 'store.steampowered.com'] },
        { shared: ['a.ornek.com', 'b.ornek.com'] },
        { from: ['discordapp.com'], to: ['discord.com'], fromDomainsAreObsoleted: true },
        { from: ['jobsdb.com', 'hk.jobsdb.com', 'www.seek.com.au'], to: ['login.seek.com', 'seek.com.au'] },
        { from: ['x.ornek.net'], to: ['y.ornek.net'] },
      ],
      meta,
    );
    expect(data.shared).toEqual([['steampowered.com', 'steamcommunity.com']]);
    expect(data.oneWay).toEqual([
      { from: ['discordapp.com'], to: ['discord.com'] },
      // Yalnız aynı sitedeki adlar arası bağ düşer: seek.com.au'nun kendisine bağı yok, jobsdb.com'dan bağı var
      { from: ['jobsdb.com', 'seek.com.au'], to: ['=login.seek.com', 'seek.com.au'] },
    ]);
    expect(data.source).toBe('https://github.com/apple/password-manager-resources/blob/abc123/quirks/shared-credentials.json');
    expect(data.date).toBe('2026-12-12');
    expect(data.license).toMatch(/^MIT/);
  });

  it('yalnız alt alanı yazılan ad siteye genişlemez: "=" ile o alan olarak kalır; sitesi girdide de yazılıysa siteye iner', () => {
    const data = linkedSitesData(
      [
        { from: ['heroku.com'], to: ['verify.salesforce.com'] },
        { shared: ['meh.com', 'shop.univision.com'] },
        { from: ['login.cox.com', 'cox.com'], to: ['id.spectrum.net', 'spectrum.net', 'www.spectrum.net'] },
        { from: ['portal.titech.ac.jp', 'kyomu0.gakumu.titech.ac.jp'], to: ['portal.nap.gsic.titech.ac.jp'] },
        { shared: ['wikipedia.org', 'commons.wikimedia.org', 'Meta.Wikimedia.ORG.', 'meta.wikimedia.org'] },
        { from: ['costco.ca'], to: ['www.signin.costco.com'] },
        { from: ['soundok.koivis.com'], to: ['soundok.music'] },
      ],
      meta,
    );
    expect(data.shared).toEqual([
      ['meh.com', '=shop.univision.com'],
      ['wikipedia.org', '=commons.wikimedia.org', '=meta.wikimedia.org'],
    ]);
    // Aynı sitedeki alanlar arası bağ atılır (titech): kaydın sitesi sayfanınkiyle zaten aynıdır
    expect(data.oneWay).toEqual([
      { from: ['heroku.com'], to: ['=verify.salesforce.com'] },
      { from: ['cox.com'], to: ['spectrum.net'] },
      { from: ['costco.ca'], to: ['=signin.costco.com'] },
      { from: ['=soundok.koivis.com'], to: ['soundok.music'] },
    ]);
    expect(data.names).toMatch(/=/);
  });

  it('to\'daki ad from\'da kendi sitesi de olsa düşmez: başka sitelerin bağı kalır (24 Aralık 2026 incelemesi, NPO)', () => {
    const data = linkedSitesData([{ from: ['eo.nl', 'gld.nl', 'npo.nl', 'wnl.tv'], to: ['id.npo.nl'] }], meta);
    expect(data.oneWay).toEqual([{ from: ['eo.nl', 'gld.nl', 'npo.nl', 'wnl.tv'], to: ['npo.nl'] }]);
  });

  it('bilinmeyen biçimdeki girdi hatadır (Apple biçimi değiştirirse liste sessizce boşalmasın)', () => {
    expect(() => linkedSitesData([{ group: ['a.com', 'b.com'] }], meta)).toThrow(/biçim/);
  });

  it('JSON metni her grubu bir satıra yazar ve aynı veriye döner; Swift kaynağı metni olduğu gibi taşır', () => {
    const data = linkedSitesData([{ shared: ['a.com', 'b.com'] }, { from: ['c.com'], to: ['d.com'] }], meta);
    const text = linkedSitesJson(data);
    expect(JSON.parse(text)).toEqual(data);
    expect(text).toContain('\n    ["a.com", "b.com"]');
    expect(text.endsWith('\n')).toBe(true);
    const swift = swiftSource(text);
    // Swift kapanıştan önceki satır sonunu metne katmaz: metnin son satır sonu ayrı bir boş satırdır
    expect(swift).toContain('static let bundled: StaticString = #"""\n' + text + '\n"""#');
  });
});

describe('paketteki kopyalar', () => {
  const expected = linkedSitesJson(linkedSitesData(JSON.parse(read(SOURCE.list)), JSON.parse(read(SOURCE.meta))));

  it('uygulamanın, Android’in ve iPhone’un kopyası kaynaktan üretilenle aynı (node scripts/bagli-siteler.mjs)', () => {
    expect(read(OUTPUTS.app)).toBe(expected);
    expect(read(OUTPUTS.android)).toBe(expected);
    expect(read(OUTPUTS.swift)).toBe(swiftSource(expected));
  });

  it('liste dolu: iki yönlü gruplar da tek yönlü bağlar da var', () => {
    const data = JSON.parse(expected);
    expect(data.shared.length).toBeGreaterThan(50);
    expect(data.oneWay.length).toBeGreaterThan(50);
    expect(read(SOURCE.license)).toMatch(/Apple Inc\.[\s\S]*Permission is hereby granted/);
  });
});
