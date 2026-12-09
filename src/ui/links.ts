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
