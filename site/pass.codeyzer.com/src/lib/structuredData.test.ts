import { describe, expect, it } from 'vitest';
import { getContent } from '../content';
import { LOCALES } from './routes';
import downloadLinks from './downloadLinks.json';
import {
  DOWNLOAD_URLS,
  PRODUCT_NAME,
  SOFTWARE_REQUIREMENTS,
  breadcrumbJsonLd,
  faqJsonLd,
  productJsonLd,
  websiteJsonLd,
} from './structuredData';

/** Yapılandırılmış veri (TANITIM_SITESI.md 12.10). Derlenmiş sayfalardaki karşılığını `scripts/check-rendered.mjs` sınar. */
describe('yapılandırılmış veri', () => {
  const input = { description: 'açıklama', url: 'https://pass.codeyzer.com/tr/', image: 'https://pass.codeyzer.com/og/tr.png', inLanguage: 'tr' };

  it('ürün ve site: ad düz "Codeyzer Pass" (mağazalardaki arama eki yok, DIL_DESTEGI.md 16.8)', () => {
    expect(PRODUCT_NAME).toBe('Codeyzer Pass');
    expect(productJsonLd(input).name).toBe(PRODUCT_NAME);
    expect(websiteJsonLd(input).name).toBe(PRODUCT_NAME);
    expect(productJsonLd(input)['@type']).toBe('SoftwareApplication');
  });

  it('ürün yayında: indirme adresleri mağazalar ve masaüstünün kurulum dosyaları, açık depo da sameAs\'te; fiyat bilerek yok', () => {
    const product = productJsonLd(input);
    expect(product).not.toHaveProperty('offers');
    expect(product.downloadUrl).toEqual(DOWNLOAD_URLS);
    for (const url of [downloadLinks.desktopMac, downloadLinks.desktopWindows, downloadLinks.desktopLinuxDeb, downloadLinks.desktopLinuxRpm]) {
      expect(DOWNLOAD_URLS).toContain(url);
    }
    // Sürüm sayfası bir düğme değil: yalnız SSS'teki "Nereden indiririm?" cevabında (12.2)
    expect(DOWNLOAD_URLS).not.toContain(downloadLinks.desktopReleases);
    expect(product.sameAs).toContain(downloadLinks.sourceCode);
    // Her adres downloadLinks.json'dan (derleme denetimi dışarıya giden bağlantıları bu listeyle sınırlar)
    const known = Object.values(downloadLinks);
    for (const url of [...product.downloadUrl, ...product.sameAs]) expect(known).toContain(url);
  });

  it('gereksinimler ana sayfanın platform listesiyle aynı sürümleri söyler (kayma kilidi)', () => {
    for (const locale of LOCALES) {
      const [iphone, android, mac, windows, linux] = getContent(locale)
        .home.platforms.groups.flatMap((group) => group.items)
        .map((item) => item.detail);
      expect(iphone).toContain('17');
      expect(android).toContain('8');
      expect(mac).toContain('13');
      expect(mac).toContain('Apple');
      expect(windows).toContain('x64');
      expect(linux).toContain('x64');
      for (const distro of ['Ubuntu 24.04', 'Debian 12', 'Fedora 40']) expect(linux).toContain(distro);
    }
    for (const part of ['iOS 17+', 'iPadOS 17+', 'Android 8+', 'macOS 13+ (Apple silicon)', 'Windows 10, 11 (x64)', 'Linux (x64; Ubuntu 24.04+, Debian 12+, Fedora 40+)']) {
      expect(SOFTWARE_REQUIREMENTS).toContain(part);
    }
  });

  it('SSS: her soru bir kez, cevaplar biçimsiz (bağlantının metni kalır, adresi ve ** düşer)', () => {
    for (const locale of LOCALES) {
      const faq = getContent(locale).faq;
      const ld = faqJsonLd(faq, locale);
      const items = faq.groups.flatMap((group) => group.items);
      expect(ld.mainEntity.map((entity) => entity.name)).toEqual(items.map((item) => item.q));
      for (const entity of ld.mainEntity) expect(entity.acceptedAnswer.text).not.toMatch(/\*\*|\]\(|`/);
    }
  });

  it('sayfa yolu: sıra numaralı öğeler', () => {
    const ld = breadcrumbJsonLd([
      { name: 'Ana sayfa', url: 'https://pass.codeyzer.com/tr/' },
      { name: 'SSS', url: 'https://pass.codeyzer.com/tr/sss/' },
    ]);
    expect(ld.itemListElement.map((item) => item.position)).toEqual([1, 2]);
    expect(ld.itemListElement[1]?.item).toBe('https://pass.codeyzer.com/tr/sss/');
  });
});
