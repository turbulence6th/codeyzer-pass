/**
 * O anki dil (AGENTS.md 16.3). Uygulamada Ayarlar › Dil belirler (`VaultApp`, cihaza özel ayar), eklentide tarayıcının
 * dili, masaüstünün ana sürecinde arayüzün bildirdiği dil. Kataloğu kullanan her yer (`t`) buradan okur; React
 * bileşenleri değişikliği `src/ui/i18n.ts` › `useT` ile izler.
 */
import { I18nParams, LanguageMode, Locale, MsgId, localeTag, resolveLocale, translate } from './index';

/**
 * Sistemin dili: eklentide Chrome'un arayüz dili (eklentinin adını ve açıklamasını da o seçer, public/_locales),
 * uygulamanın web görünümünde navigator.language. Electron'un ana süreci kendisi verir.
 */
export function systemLocale(): string {
  const chromeLanguage = (globalThis as { chrome?: { i18n?: { getUILanguage?(): string } } }).chrome?.i18n?.getUILanguage?.();
  if (chromeLanguage) return chromeLanguage;
  return typeof navigator === 'undefined' ? '' : (navigator.language ?? '');
}

let current: Locale = resolveLocale('system', systemLocale());
let system = systemLocale();
const listeners = new Set<() => void>();

export function getLocale(): Locale {
  return current;
}

export function setLocale(locale: Locale): void {
  if (locale === current) return;
  current = locale;
  listeners.forEach((listener) => listener());
}

/** Ayarın etkin dili; sistemin dili verilmezse web görünümünün dili. */
export function setLanguage(mode: LanguageMode, systemLanguage = systemLocale()): Locale {
  system = systemLanguage;
  const locale = resolveLocale(mode, systemLanguage);
  setLocale(locale);
  return locale;
}

export function subscribeLocale(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** O anki dilde metin. */
export function t(id: MsgId, params?: I18nParams): string {
  return translate(current, id, params);
}

/**
 * Sayıya göre metin ("1 result", "2 results"): dilin çoğul kuralı `one` diyorsa ilk anahtar, yoksa ikincisi; sayı
 * `{count}` jetonuna girer. Türkçede iki anahtar aynı metindir (tekil olanın sonunda `·tekil` bağlam işareti). Yalnız
 * bir/çok ayrımı: üç biçimli dil (Rusça) eklenirse genişletilir (AGENTS.md 16.5).
 */
export function tCount(count: number, one: MsgId, other: MsgId, params?: I18nParams): string {
  const rule = new Intl.PluralRules(localeTag(current)).select(count);
  return translate(current, rule === 'one' ? one : other, { ...params, count });
}

/**
 * Adların listesi dilin bağlacıyla ("Casper ve Honor", "Casper, Honor and Pixel"): cihaz adları gibi çevrilmeyen değerler.
 * Cümlenin tekili ve çoğulu ayrı anahtardır; bu yalnız adları birleştirir.
 */
export function listNames(names: readonly string[]): string {
  return new Intl.ListFormat(localeTag(current), { style: 'long', type: 'conjunction' }).format(names);
}

/**
 * Tarih, saat ve sıralamanın dil etiketi: sistemin dili arayüzün diliyse sistemin bölgesiyle (`en-US`: "Nov 23, 2:05 PM"),
 * değilse dilin varsayılanı (`localeTag`).
 */
export function formatLocale(locale: Locale = current): string {
  const language = system.toLowerCase().split(/[-_]/)[0];
  if (language === locale && /^[a-z]{2,3}([-_][A-Za-z0-9]+)*$/.test(system)) {
    try {
      return Intl.DateTimeFormat.supportedLocalesOf(system.replace(/_/g, '-'))[0] ?? localeTag(locale);
    } catch {
      return localeTag(locale);
    }
  }
  return localeTag(locale);
}
