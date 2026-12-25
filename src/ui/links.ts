import type { Locale } from '../i18n';

/**
 * Tanıtım sitesinin gizlilik politikası, arayüzün dilinde. Adresler sitenin adres tablosundandır
 * (site/pass.codeyzer.com/src/lib/routes.ts: tr `gizlilik`, en `privacy`; orada testle kilitli). Hoş geldin ekranında
 * onayla, Ayarlar › Genel'de kalıcı bağlantı olarak (AppGallery kural 7.5, magaza/appgallery.md).
 */
export function privacyPolicyUrl(locale: Locale): string {
  return locale === 'tr' ? 'https://pass.codeyzer.com/tr/gizlilik/' : 'https://pass.codeyzer.com/en/privacy/';
}

/** Tanıtım sitesinin destek sayfası, arayüzün dilinde (adres tablosunda tr `destek`, en `support`): Ayarlar › Destek. */
export function supportPageUrl(locale: Locale): string {
  return locale === 'tr' ? 'https://pass.codeyzer.com/tr/destek/' : 'https://pass.codeyzer.com/en/support/';
}

/**
 * Tanıtım sitesinin indirme bölümü (ana sayfa › `platforms`; sitenin başlığındaki "İndir" düğmesinin hedefi), arayüzün
 * dilinde: Yeni cihaz ekle ekranı öbür cihazın nereden kurulacağını söylerken gösterir ve kopyalar (ARAYUZ_KURALLARI.md 5.13).
 */
export function downloadPageUrl(locale: Locale): string {
  return `https://pass.codeyzer.com/${locale}/#platforms`;
}

/** Ekranda görünen kısa adres (bağlantının hedefi downloadPageUrl). */
export const SITE_HOST = 'pass.codeyzer.com';

/**
 * Codeyzer Pass eklentisinin Chrome Web Store sayfası, arayüzün dilinde (`hl`). Masaüstünde bağlı tarayıcı yokken İlk
 * adımlar, kasa ekranının şeridi, Ayarlar › Tarayıcı bağlantıları ve Chrome'dan aktarmanın sonucu gösterir
 * (ARAYUZ_KURALLARI.md 5.14); sayfayı sistemin tarayıcısı açar, uygulama bu adrese bağlanmaz. Kimlik masaüstünün hizmet
 * verdiği mağaza eklentisininkidir (desktop/src/extensionBridge.ts › STORE_EXTENSION_ORIGIN; testle kilitli).
 */
export function extensionStoreUrl(locale: Locale): string {
  return `https://chromewebstore.google.com/detail/dbbjgbbdbfjpckknlppoalklnmkohhln?hl=${locale}`;
}
