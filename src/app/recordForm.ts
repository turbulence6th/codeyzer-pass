import { parseOtpAuth } from '../core';
import { parseAndroidApps } from './recordView';

/**
 * Kayıt formunun saf kararları (ARAYUZ_KURALLARI.md 5.3): ileri bölümlerin açık başlaması, bağlı uygulamaların
 * görünmesi ve web adresi notu. Form gizli bölümün değerini de korur: kayıt yalnız kullanıcının değişikliğiyle yazılır.
 */

/**
 * Web adresi notu: ad dolu, adres boşken. Adresi olmayan kayıt eklentide ve sistemin otomatik doldurmasında önerilmez
 * (extensionGateway, autofill.ts › autofillIdentities); bağlı uygulaması olan kayıt Android'de uygulamada adressiz de
 * önerildiği için not çıkmaz. Kaydetmeyi engellemez.
 */
export function urlHintShown(values: { serviceName: string; url: string; android: string }): boolean {
  return Boolean(values.serviceName.trim()) && !values.url.trim() && parseAndroidApps(values.android).length === 0;
}

/**
 * Hangi ileri bölüm açık başlar: kayıtta değeri olan (düzenleme, eklentiden ya da aktarmadan gelen kayıt); iki adımlı
 * doğrulama Kodlar ekranından açılınca da (otpFirst). Yeni kayıtta hepsi kapalıdır, yerlerinde ekleme düğmesi durur.
 */
export function initialSections(
  values: { otp: string; android: string; not: string },
  options: { otpFirst?: boolean } = {}
): { otp: boolean; apps: boolean; not: boolean } {
  return {
    otp: Boolean(values.otp) || options.otpFirst === true,
    apps: parseAndroidApps(values.android).length > 0,
    not: noteOf(values.not) !== undefined,
  };
}

/**
 * Kod önce gelir (DOGRULAMA_KODLARI.md 3.10; 23 Aralık 2026, ilk kullanım denetimi): Kodlar ekranının "Kod ekle"si yeni
 * kaydı açınca QR okutmak formun başında birincil iştir, ad alanına odaklanılmaz (klavye QR düğmesinin üstünü örtüyordu).
 * Düzenleme ve olağan yeni kayıt değişmez.
 */
export function codeFirstForm(options: { editing: boolean; otpFirst?: boolean }): boolean {
  return !options.editing && options.otpFirst === true;
}

/**
 * Okutulan ya da yapıştırılan otpauth bağlantısının sitesi ve hesabı, formda boş olan alanlara (kod önce gelen formda:
 * QR okutulunca "Kaydet" ad yazmadan açılır). Kullanıcının yazdığının üstüne yazmaz; yalnız anahtar ya da okunamayan
 * bağlantı bir şey doldurmaz.
 *
 * 23 Aralık 2026 incelemesi:
 * - Etiketin hesap kısmı yoksa ("otpauth://totp/Binance?secret=…": iki nokta yok, site parametresi yok) yalın etiket sitenin
 *   adıdır: kullanıcı adına değil, boşsa site adına girer. E-posta gibi görünen yalın etiket hesaptır. Site parametresiyle
 *   gelen yalın etiket standart biçimde hesaptır. Hesap siteyle aynıysa (büyük küçük harf fark etmez) kullanıcı adı boş kalır.
 * - Yalnız bağlantı geçerli hale geldiği an doldurur (previous: alanın önceki değeri; okutma ve yapıştırmada boş ya da
 *   geçersiz). Elle yazılırken bu, anahtarın yeterli uzunluğa ulaştığı andır: etiket anahtardan önce gelir, o anda tamamdır;
 *   sonradan yazılan yarım site parametresi bir alanı doldurup kullanıcının yazdığı sayılmaz.
 */
export function namesFromOtp(
  input: string,
  current: { serviceName: string; kullaniciAdi: string },
  previous = ''
): { serviceName?: string; kullaniciAdi?: string } {
  const names = otpNames(input);
  if (!names || otpNames(previous)) return {};
  const { site, account } = names;
  return {
    ...(site && !current.serviceName.trim() && { serviceName: site }),
    ...(account && !current.kullaniciAdi.trim() && { kullaniciAdi: account }),
  };
}

/** Geçerli otpauth bağlantısının site ve hesap adı; bağlantı değilse ya da geçersizse undefined. */
function otpNames(input: string): { site?: string; account?: string } | undefined {
  if (!/^\s*otpauth:/i.test(input)) return undefined;
  let params: { issuer?: string; account?: string };
  try {
    params = parseOtpAuth(input);
  } catch {
    return undefined;
  }
  const lone = !labelOf(input).includes(':');
  let site = params.issuer;
  let account = params.account;
  // Yalın etiket, site parametresi yok: e-posta değilse sitenin adı
  if (lone && !site && account && !account.includes('@')) {
    site = account;
    account = undefined;
  }
  if (account && site && account.toLocaleLowerCase() === site.toLocaleLowerCase()) account = undefined;
  return { site, account };
}

/** Bağlantının etiketi (yolu), çözülmüş: parseOtpAuth'un okuduğu yer. */
function labelOf(input: string): string {
  const path = new URL(input.trim()).pathname.replace(/^\//, '');
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

/**
 * Formdaki notun kayda yazılacak hali (KASA_VE_ANAHTARLAR.md 3.6): baştaki ve sondaki boş satırlar ve boşluklar atılır,
 * satır içi girinti kalır; boş ya da yalnız boşluksa undefined (alan kayıttan kalkar).
 */
export function noteOf(value: string): string | undefined {
  return value.trim() || undefined;
}

/**
 * Bağlı uygulamalar bölümü: yalnız onları kullanan platformda (AutofillService.appSuggestions: Android) ya da kayıtta
 * değer varken görünür. Başka platformda değeri olan kaydın değeri gösterilir ve korunur.
 */
export function appsSectionShown(options: { appSuggestions?: boolean; android: string }): boolean {
  return options.appSuggestions === true || parseAndroidApps(options.android).length > 0;
}
