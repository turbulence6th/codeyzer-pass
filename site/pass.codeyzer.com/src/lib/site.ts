import type { Locale } from './routes';

/**
 * Dile bağlı olmayan sabitler: adres, iletişim, geliştirici, tarihler. Çeviri dosyalarında tekrarlanmaz, metinlere
 * `{jeton}` olarak girer (`lib/tokens.ts`); biri değişince tek yer güncellenir.
 */
export const SITE = {
  origin: 'https://pass.codeyzer.com',
  supportEmail: 'support@codeyzer.com',

  /**
   * Geliştiricinin adı, gizlilik politikasında (AppGallery kural 7.1: politika uygulamanın ve geliştiricinin adını
   * yazmalı, ad uygulamayı yükleyen hesabınkiyle aynı olmalı). Codeyzer Screen'le aynı AppGallery hesabı:
   * developerNameEn birebir. Kapı: `content/content.test.ts`.
   */
  developerName: 'Abdullah Oguz Tanrikulu',

  /** Dile özgü yazım; listede olmayan dil AppGallery'deki biçimi kullanır (Screen'deki karar). */
  developerNameLocal: { tr: 'Abdullah Oğuz Tanrıkulu' } as Readonly<Partial<Record<Locale, string>>>,

  copyrightYear: 2026,

  /**
   * Sitenin Google Analytics 4 web akışının ölçüm kimliği (`G-…`; TANITIM_SITESI.md 12.7). Yalnız bu siteyi ölçer:
   * uygulamada analitik yoktur. Kod yalnız çerez onayından sonra yüklenir (`lib/consentScript.ts`; KVKK ve GDPR analitik
   * çerezi için açık onay ister), onaydan önce Google'a istek gitmez. Boşken GA, onay penceresi ve alt bilgideki "Çerez
   * tercihleri" hiç derlenmez; derleme denetimi uyarır. Kapı: `content/site-analytics.test.ts`, `scripts/check-rendered.mjs`.
   */
  gaMeasurementId: 'G-JVRNM1HJM9' as string,

  /** Gizlilik politikasının yürürlük tarihi (ISO); sayfada dile göre yazılır. Metin değişince güncellenir. */
  privacyUpdated: '2026-12-25',

  /** Güvenlik sayfasının tarihi (ISO): uygulamanın korumasını anlatan metin değişince güncellenir (TANITIM_SITESI.md 12.8). */
  securityUpdated: '2026-12-25',

  /** `sitemap.xml`'deki `lastmod`: içerik gerçekten değişince güncellenir. */
  contentUpdated: '2026-12-20',

  /** Yandex Webmaster'ın sahiplik kodu (12.6, `scripts/site/yandex.mjs ekle`): her sayfanın başlığında
   * `<meta name="yandex-verification">`. Sır değildir; kaldırılırsa Yandex doğrulamayı düşürür. */
  yandexVerification: '53e0c35143affbf1',
} as const;

/**
 * Sitenin sayfa olmayan, `public/`'ten olduğu gibi kopyalanan dosyaları (TANITIM_SITESI.md 12.9). Metinler onlara jetonla
 * bağlanır (`lib/tokens.ts`); derleme denetimi dosyaların çıktıda olduğunu ve bağlantıların yalnız bunlara gittiğini sınar.
 *
 *  · securityTxt: güvenlik açığı bildirme iletişimi (RFC 9116). Kapı: `content/security-txt.test.ts`.
 *  · indexNowKey: IndexNow anahtarı (Bing ve öbür IndexNow arama motorları; 12.6). Kapı: `scripts/site/indexnow.test.mjs`.
 *
 * Yedek açıcı (YEDEK_VE_KURTARMA.md 3.13) Kasım 2026'dan beri sitede değil: uygulama onu yedeğin yanına kaydeder. Kapı:
 * `content/backup-opener.test.ts`.
 */
export const STATIC_FILES = {
  securityTxt: '/.well-known/security.txt',
  indexNowKey: '/23de169c51d25170149dcddf285abe27.txt',
} as const;

/** IndexNow anahtarı: `STATIC_FILES.indexNowKey` dosyasının adı ve içeriği. `scripts/site/indexnow.mjs` siteye sahip
 * olduğumuzu bu dosyayla gösterir; anahtar gizli değildir (protokol gereği herkese açık durur). */
export const INDEXNOW_KEY = '23de169c51d25170149dcddf285abe27';

export function developerNameFor(locale: Locale): string {
  return SITE.developerNameLocal[locale] ?? SITE.developerName;
}

export function supportMailto(subject = 'Codeyzer Pass'): string {
  return `mailto:${SITE.supportEmail}?subject=${encodeURIComponent(subject)}`;
}
