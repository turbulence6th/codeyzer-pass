import { describe, expect, it } from 'vitest';
import {
  EXPLAINER_PAGES,
  LOCALES,
  NAV_PAGES,
  PAGES,
  ROOT_PATH,
  ROUTES,
  astroParam,
  pathFor,
  sectionHref,
  xDefaultFor,
} from './routes';

describe('adres tablosu', () => {
  it('mağazalara ve Google’ın izin ekranına yazılan adresler yerinde', () => {
    // AppGallery: /en/privacy/ · App Store (magaza/app-store.md): dört adres · Google izin ekranı: /en/ ve /en/privacy/
    const paths = ROUTES.map((route) => route.path);
    for (const path of ['/tr/', '/en/', '/tr/gizlilik/', '/en/privacy/', '/tr/destek/', '/en/support/']) {
      expect(paths).toContain(path);
    }
    expect(pathFor('privacy', 'tr')).toBe('/tr/gizlilik/');
    expect(pathFor('privacy', 'en')).toBe('/en/privacy/');
    expect(pathFor('support', 'tr')).toBe('/tr/destek/');
    expect(pathFor('support', 'en')).toBe('/en/support/');
  });

  it('her sayfa her dilde bir kez; adresler tekil, önekli ve / ile biter', () => {
    expect(ROUTES).toHaveLength(PAGES.length * LOCALES.length);
    const paths = ROUTES.map((route) => route.path);
    expect(new Set(paths).size).toBe(paths.length);
    for (const route of ROUTES) {
      expect(route.path.startsWith(`/${route.locale}/`)).toBe(true);
      expect(route.path.endsWith('/')).toBe(true);
      expect(astroParam(route.path)).not.toMatch(/^\/|\/$/);
    }
  });

  it('adresler ASCII küçük harf ve tire (Türkçe adresler Türkçe sözcüklerle, yüzde kodlaması yok)', () => {
    for (const route of ROUTES) expect(route.path, route.path).toMatch(/^\/[a-z]{2}\/(?:[a-z0-9]+(?:-[a-z0-9]+)*\/)?$/);
  });

  it('sayfalar: ana sayfa, özellikler, SSS, beş rehber, güvenlik, gizlilik, destek (TANITIM_SITESI.md 12.10)', () => {
    expect(PAGES).toEqual(['home', 'features', 'faq', ...EXPLAINER_PAGES, 'security', 'privacy', 'support']);
    expect(EXPLAINER_PAGES).toEqual(['whyPasswordManager', 'noMasterPassword', 'sync', 'twoFactor', 'backup']);
    expect(pathFor('features', 'tr')).toBe('/tr/ozellikler/');
    expect(pathFor('features', 'en')).toBe('/en/features/');
    expect(pathFor('faq', 'tr')).toBe('/tr/sss/');
    expect(pathFor('faq', 'en')).toBe('/en/faq/');
  });

  it('başlıktaki gezinme: Özellikler · Güvenlik · SSS (Screen’deki gibi üç sayfa)', () => {
    expect(NAV_PAGES).toEqual(['features', 'security', 'faq']);
    for (const page of NAV_PAGES) expect(PAGES).toContain(page);
  });

  it('güvenlik sayfası iki dilde kendi adıyla (AGENTS.md 15.3, TANITIM_SITESI.md 12.8)', () => {
    expect(pathFor('security', 'tr')).toBe('/tr/guvenlik/');
    expect(pathFor('security', 'en')).toBe('/en/security/');
  });

  it('x-default: ana sayfada dili seçen kök, alt sayfalarda İngilizcesi', () => {
    expect(xDefaultFor('home')).toBe(ROOT_PATH);
    for (const page of PAGES.filter((other) => other !== 'home')) expect(xDefaultFor(page)).toBe(pathFor(page, 'en'));
  });

  it('bölüm bağlantısı ana sayfada çapa, alt sayfada tam yol', () => {
    expect(sectionHref('platforms', 'tr', 'home')).toBe('#platforms');
    expect(sectionHref('platforms', 'tr', 'privacy')).toBe('/tr/#platforms');
  });
});
