import type { FaqContent } from '../content/types';
import downloadLinks from './downloadLinks.json';
import { plainText } from './richText';

/**
 * Yapılandırılmış veri (schema.org, JSON-LD; TANITIM_SITESI.md 12.10). `layouts/Base.astro` basar; saf işlevler,
 * `structuredData.test.ts` sınar, derlenmiş çıktıyı ayrıca `scripts/check-rendered.mjs` denetler.
 *
 *  · Ana sayfa: `WebSite` (sitenin adı arama sonucunda "Codeyzer Pass" görünsün) ve `SoftwareApplication`. Ürünün adı
 *    düz "Codeyzer Pass"tır: mağazaların başlık alanındaki arama eki (`Codeyzer Pass: Parola Kasası`) burada yoktur
 *    (DIL_DESTEGI.md 16.8).
 *  · SSS: `FAQPage`; soru ve cevaplar sayfadakiyle aynı kaynaktan (görünmeyen ya da farklı cevap arama motoruna çelişki).
 *  · Alt sayfalar: `BreadcrumbList` (Ana sayfa › Sayfa); sayfadaki görünen sayfa yolunun aynısı.
 *
 * İndirme: `downloadUrl` mağaza sayfaları ve masaüstünün en son kurulum dosyaları (sürümsüz adlar, 12.2), `sameAs`
 * mağaza sayfaları ve açık depo (`downloadLinks.json`; site ilk kez lansmanla açılır, 12.2).
 *
 * ⛔ `offers` BİLEREK YOK: fiyat belli değil; `price: 0` arama sonucunda makine-okunur bir "ücretsiz" sözüne dönüşürdü
 * (Screen'deki kural).
 */

export const PRODUCT_NAME = 'Codeyzer Pass';

/** İşletim sistemleri ve en düşük sürümler: ana sayfanın platform listesinin dilden bağımsız özeti (kayma kilidi testte). */
export const OPERATING_SYSTEMS = 'iOS, iPadOS, Android, macOS, Windows, Linux';
export const SOFTWARE_REQUIREMENTS =
  'iOS 17+ · iPadOS 17+ · Android 8+ · macOS 13+ (Apple silicon) · Windows 10, 11 (x64) · Linux (x64; Ubuntu 24.04+, Debian 12+, Fedora 40+)';

/** Ürünün indirildiği yerler: mağazalar ve masaüstünün en son kurulum dosyaları (Mac, Windows, Linux'un deb'i ve rpm'i). */
export const DOWNLOAD_URLS: readonly string[] = [
  downloadLinks.appStore,
  downloadLinks.googlePlay,
  downloadLinks.appGallery,
  downloadLinks.chromeWebStore,
  downloadLinks.desktopMac,
  downloadLinks.desktopWindows,
  downloadLinks.desktopLinuxDeb,
  downloadLinks.desktopLinuxRpm,
];

/** Ürünü tanıtan başka sayfalar: mağaza sayfaları ve açık depo. */
export const SAME_AS: readonly string[] = [
  downloadLinks.appStore,
  downloadLinks.googlePlay,
  downloadLinks.appGallery,
  downloadLinks.chromeWebStore,
  downloadLinks.sourceCode,
];

export interface ProductLdInput {
  readonly description: string;
  readonly url: string;
  readonly image: string;
  readonly inLanguage: string;
}

export function websiteJsonLd(input: { readonly url: string; readonly inLanguage: string }) {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: PRODUCT_NAME,
    url: input.url,
    inLanguage: input.inLanguage,
  };
}

export function productJsonLd(input: ProductLdInput) {
  return {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: PRODUCT_NAME,
    applicationCategory: 'SecurityApplication',
    operatingSystem: OPERATING_SYSTEMS,
    softwareRequirements: SOFTWARE_REQUIREMENTS,
    description: input.description,
    url: input.url,
    image: input.image,
    inLanguage: input.inLanguage,
    downloadUrl: DOWNLOAD_URLS,
    sameAs: SAME_AS,
    publisher: { '@type': 'Organization', name: 'Codeyzer' },
  };
}

/** SSS'nin bütün soruları; cevaplar biçimsiz (bağlantının metni kalır, adresi düşer). */
export function faqJsonLd(faq: FaqContent, inLanguage: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    inLanguage,
    mainEntity: faq.groups.flatMap((group) =>
      group.items.map((item) => ({
        '@type': 'Question',
        name: item.q,
        acceptedAnswer: { '@type': 'Answer', text: plainText(item.a) },
      })),
    ),
  };
}

export function breadcrumbJsonLd(items: ReadonlyArray<{ readonly name: string; readonly url: string }>) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: item.url,
    })),
  };
}
