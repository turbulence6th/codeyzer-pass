import downloadLinks from './downloadLinks.json';
import policyLinks from './policyLinks.json';
import { PAGES, pathFor, type Locale } from './routes';
import { SITE, STATIC_FILES, developerNameFor, supportMailto } from './site';

/**
 * Metinlerde `{jeton}` olarak geçen değişmezler: adres ve e-posta çeviri dosyalarına gömülmez, tek kaynaktan gelir.
 *
 *  · Dilden bağımsız: e-posta, gizlilik sayfasının dışarıya verdiği politika bağlantıları (`policyLinks.json`), ürünün
 *    indirildiği ve kaynak kodunun durduğu adresler (`downloadLinks.json`: mağazalar, masaüstünün en son kurulum
 *    dosyaları ve sürüm sayfası, açık depo; TANITIM_SITESI.md 12.2), sitenin statik dosyaları (`public/`: güvenlik
 *    iletişimi `security.txt`, 12.9). Derleme denetimi `scripts/check-rendered.mjs` dışarıya giden bağlantıları bu iki
 *    listeyle sınırlar.
 *  · Dile bağlı: sayfa adresleri (`lib/routes.ts`'ten; her sayfa için `{<sayfa>Path}`: `{featuresPath}`, `{syncPath}`),
 *    geliştiricinin adının yazımı.
 */
const SHARED: Readonly<Record<string, string>> = {
  supportEmail: SITE.supportEmail,
  securityTxtPath: STATIC_FILES.securityTxt,
  ...policyLinks,
  ...downloadLinks,
  // Sayfadaki Play düğmeleri kaynak etiketiyle (Play Console'un edinme raporunda siteden gelen kurulum ayrı görünür;
  // uygulamaya analitik eklemeden, 19 Aralık 2026). Yapılandırılmış veri (structuredData.ts) etiketsiz adresi kullanır.
  googlePlay: downloadLinks.googlePlayFromSite,
};

const SECURITY_SUBJECT: Record<Locale, string> = { tr: 'Güvenlik', en: 'Security' };

function tokensFor(locale: Locale): Readonly<Record<string, string>> {
  return {
    ...SHARED,
    supportMailto: supportMailto(),
    securityMailto: supportMailto(SECURITY_SUBJECT[locale]),
    developerName: developerNameFor(locale),
    ...Object.fromEntries(PAGES.map((page) => [`${page}Path`, pathFor(page, locale)])),
    // Bölüm çapaları: algoritmalar ve kuantum tablosu güvenlik sayfasının "Teknik ayrıntılar" bölümünde (Kasım 2026'ya
    // kadar ana sayfadaydı); SSS ve sayfanın kendisi onlara bağlanır. Bağlanılan adreslerin listesi gizlilik
    // politikasındadır. Çapaların varlığını derleme denetimi sınar.
    securityTechPath: `${pathFor('security', locale)}#tech`,
    quantumPath: `${pathFor('security', locale)}#quantum`,
    connectionsPath: `${pathFor('privacy', locale)}#connections`,
  };
}

/** Metinde geçebilecek bütün jetonların adı (testler için). */
export const TOKEN_NAMES: readonly string[] = Object.keys(tokensFor('tr'));

/** Politika adresleri: yalnız gizlilik ve destek sayfalarında. */
export const POLICY_TOKENS: readonly string[] = Object.keys(policyLinks);

/** İndirme ve kaynak kodu adresleri: her sayfada (ürün yayında, 12.2). */
export const DOWNLOAD_TOKENS: readonly string[] = Object.keys(downloadLinks);

/** Dışarıya giden (başka siteye) bütün bağlantı jetonları. */
export const EXTERNAL_TOKENS: readonly string[] = [...POLICY_TOKENS, ...DOWNLOAD_TOKENS];

const PLACEHOLDER = /\{(\w+)\}/g;

/** Bilinmeyen jeton hatadır: sayfalar derlemede çizildiği için yazım hatası `npm run build`'de yakalanır. */
export function fillTokens(source: string, locale: Locale): string {
  const table = tokensFor(locale);
  return source.replace(PLACEHOLDER, (_whole, name: string) => {
    const value = table[name];
    if (value === undefined) throw new Error(`Metinde bilinmeyen jeton: {${name}}; lib/tokens.ts'e ekle.`);
    return value;
  });
}

/** İçerik ağacındaki bütün metinlerin jetonlarını doldurur (yapı aynı kalır). */
export function fillDeep<T>(value: T, locale: Locale): T {
  if (typeof value === 'string') return fillTokens(value, locale) as T;
  if (Array.isArray(value)) return value.map((item) => fillDeep(item, locale)) as T;
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, fillDeep(child, locale)])) as T;
  }
  return value;
}
