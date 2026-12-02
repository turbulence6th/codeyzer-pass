/**
 * Dil × sayfa adres tablosu: sitenin tek otoritesi (Codeyzer Screen'in sitesindeki düzen).
 *
 * Buradan türeyenler: üretilen sayfalar (`pages/[...path].astro`), canonical ve hreflang (`layouts/Base.astro`),
 * dil seçici, başlıktaki gezinme, alt bilgideki site haritası, kökün yönlendirme tablosu, `sitemap.xml` ve
 * `llms.txt`. Bir adresi değiştirmek için tek dosya yeter.
 *
 * Bütün diller önekli (`/tr/`, `/en/`); kök `/` içerik taşımaz, tarayıcının diline bakıp yönlendirir (desteklenmeyen
 * dil → İngilizce). Önek dil seçicinin götürdüğü dilde kalınsın diye: kök yeniden tespit yapıp geri fırlatmaz.
 *
 * ⛔ Mağazalara ve Google'ın izin ekranına yazılan adresler değişmez (`routes.test.ts` kilitler): `/en/privacy/`
 * AppGallery'de, `/tr/destek/`, `/en/support/`, `/tr/gizlilik/` ve `/en/privacy/` App Store'da
 * (`magaza/app-store.md`), `/en/` ve `/en/privacy/` Google Cloud'daki izin ekranında. Uygulama da `/tr/gizlilik/` ve
 * `/en/privacy/`'ye bağlanır (`src/ui/links.ts`: hoş geldin ekranındaki onay ve Ayarlar; AppGallery kural 7.5).
 */
export const LOCALES = ['tr', 'en'] as const;
export type Locale = (typeof LOCALES)[number];

/** Tarayıcının dili desteklenmiyorsa düşülen dil; alt sayfaların x-default'u. */
export const DEFAULT_LOCALE: Locale = 'en';

export interface LocaleMeta {
  /** `<html lang>` değeri. */
  readonly htmlLang: string;
  /** `<link rel="alternate" hreflang>` değeri. */
  readonly hreflang: string;
  /** Dil seçicide görünen ad, kendi dilinde. */
  readonly label: string;
  /** `og:locale` değeri. */
  readonly ogLocale: string;
}

export const LOCALE_META: Record<Locale, LocaleMeta> = {
  tr: { htmlLang: 'tr', hreflang: 'tr', label: 'Türkçe', ogLocale: 'tr_TR' },
  en: { htmlLang: 'en', hreflang: 'en', label: 'English', ogLocale: 'en_US' },
};

/**
 * Açıklayıcı sayfalar (TANITIM_SITESI.md 12.10): her biri tek bir aramayı karşılar ve o soruyu baştan sona cevaplar
 * (Screen'deki `Explainer` deseni). Başlıktaki gezinmede yoktur; alt bilgideki site haritasından, ana sayfadan,
 * özellikler sayfasından, SSS'den ve birbirinden bağlanır.
 */
export const EXPLAINER_PAGES = ['whyPasswordManager', 'noMasterPassword', 'sync', 'twoFactor', 'backup'] as const;
export type ExplainerPageId = (typeof EXPLAINER_PAGES)[number];

/** Sitenin bütün sayfaları; sıra site haritasının ve `llms.txt`'nin sırasıdır. */
export const PAGES = ['home', 'features', 'faq', ...EXPLAINER_PAGES, 'security', 'privacy', 'support'] as const;
export type PageId = (typeof PAGES)[number];

/** Başlıktaki sayfa gezinmesi (Screen'deki gibi üç sayfa); dar ekranda gizlenir, alt bilgideki site haritası devralır. */
export const NAV_PAGES = ['features', 'security', 'faq'] as const satisfies readonly PageId[];

/**
 * Sayfanın dile göre adı. Türkçe sayfalar Türkçe adlıdır, öbür diller İngilizce; adresler ASCII küçük harf ve tire.
 * Açıklayıcı sayfaların adı aranan ifadedir (adres de arama sonucunda görünür).
 */
const SLUG: Record<PageId, Record<Locale, string>> = {
  home: { tr: '', en: '' },
  features: { tr: 'ozellikler', en: 'features' },
  faq: { tr: 'sss', en: 'faq' },
  whyPasswordManager: { tr: 'neden-parola-yoneticisi', en: 'why-use-a-password-manager' },
  noMasterPassword: { tr: 'ana-parolasiz-parola-yoneticisi', en: 'password-manager-without-master-password' },
  sync: { tr: 'parola-esitleme', en: 'sync-passwords' },
  twoFactor: { tr: 'dogrulama-kodlarini-yedekle', en: 'back-up-2fa-codes' },
  backup: { tr: 'sifreli-yedek', en: 'encrypted-backup' },
  security: { tr: 'guvenlik', en: 'security' },
  privacy: { tr: 'gizlilik', en: 'privacy' },
  support: { tr: 'destek', en: 'support' },
};

/** Kökün kendisi: dili seçen giriş sayfası; ana sayfanın `hreflang="x-default"` hedefi. */
export const ROOT_PATH = '/';

/** `/tr/`, `/tr/gizlilik/`, `/en/support/` … (daima `/` ile biter). */
export function pathFor(page: PageId, locale: Locale): string {
  const slug = SLUG[page][locale];
  return slug ? `/${locale}/${slug}/` : `/${locale}/`;
}

/** Ana sayfanın bir bölümü: ana sayfadaysa yalnız çapa, alt sayfadan tam yol. */
export function sectionHref(section: string, locale: Locale, page: PageId): string {
  return page === 'home' ? `#${section}` : `${pathFor('home', locale)}#${section}`;
}

export interface RouteEntry {
  readonly page: PageId;
  readonly locale: Locale;
  readonly path: string;
}

/** Üretilecek bütün sayfalar: her sayfa her dilde. */
export const ROUTES: readonly RouteEntry[] = PAGES.flatMap((page) =>
  LOCALES.map((locale) => ({ page, locale, path: pathFor(page, locale) })),
);

/**
 * `hreflang="x-default"` hedefi. Ana sayfanınki dili seçen kök; alt sayfalarınki İngilizcesi (kök yalnız ana sayfaların
 * kümesini ilan eder, alt sayfaya verilen kök karşılıksız kalırdı; Screen'deki kural).
 */
export function xDefaultFor(page: PageId): string {
  return page === 'home' ? ROOT_PATH : pathFor(page, DEFAULT_LOCALE);
}

/** Astro'nun `[...path]` parametresi: baştaki ve sondaki `/` olmadan (`/tr/gizlilik/` → `tr/gizlilik`). */
export function astroParam(path: string): string {
  return path.slice(1, -1);
}

export const isLocale = (value: unknown): value is Locale => (LOCALES as readonly unknown[]).includes(value);
export const isExplainer = (page: PageId): page is ExplainerPageId =>
  (EXPLAINER_PAGES as readonly PageId[]).includes(page);
