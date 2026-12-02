/**
 * Dil desteği (AGENTS.md bölüm 16; Codeyzer Screen'in düzeni): kütüphanesiz, doğal dilde anahtar. Kaynak dil Türkçedir:
 * metnin kendisi anahtardır ve çağrı yerinde durur (`t('Kasa kilitli')`); diğer dillerin kataloğu Türkçe metinden o
 * dildekine gider (`en.ts`). Anahtarın türü kataloğun anahtarlarıdır (`MsgId`): kataloğa girmemiş metin derlenmez.
 * Burada saf veri ve saf işlevler durur; o anki dil `locale.ts`'te, React kancaları `src/ui/i18n.ts`'te.
 */
import { en } from './en';
import { I18nParams, interpolate, stripContext } from './text';

export { interpolate, stripContext };
export type { I18nParams };

/** Arayüzün dilleri, tek liste: `tr` kaynak (kataloğu yok), diğerlerinin kataloğu TRANSLATIONS'ta. */
export const LOCALES = ['tr', 'en'] as const;
export type Locale = (typeof LOCALES)[number];
export type MsgId = keyof typeof en;
/** Ayarlar › Dil: sistemin dili ya da seçilen dil. */
export type LanguageMode = 'system' | Locale;

/** Kaynak dışındaki dillerin katalogları; her katalog en.ts'in anahtarlarını taşır (testi `src/__tests__/i18n`). */
export const TRANSLATIONS: { readonly [L in Exclude<Locale, 'tr'>]: Readonly<Record<MsgId, string>> } = { en };

/** Seçicide her dil kendi adıyla görünür (dili bilmeyen kendi dilini tanısın). */
export const LANGUAGE_NAMES: Readonly<Record<Locale, string>> = { tr: 'Türkçe', en: 'English' };

/**
 * Dilin BCP 47 etiketi: `<html lang>` (CSS'in büyük harfi Türkçede i→İ çevirir), tarih biçimleri, sıralama. İngilizcede
 * `en-GB`: tarih gün-ay sırasında, saat 24 saatlik (Intl'nin `en`'i ABD biçimidir: "Nov 23", "2:05 PM").
 */
const TAGS: Readonly<Record<Locale, string>> = { tr: 'tr-TR', en: 'en-GB' };

export function localeTag(locale: Locale): string {
  return TAGS[locale];
}

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (LOCALES as readonly string[]).includes(value);
}

export function isLanguageMode(value: unknown): value is LanguageMode {
  return value === 'system' || (typeof value === 'string' && (LOCALES as readonly string[]).includes(value));
}

/**
 * Etkin dil: seçilen dil olduğu gibi; `system` (ya da tanınmayan kayıtlı değer) sistemin dilinin alt etiketinden
 * (`tr-TR`, `tr_TR` → tr). Sistemin dili arayüzün dillerinden biri değilse İngilizce.
 */
export function resolveLocale(mode: unknown, systemLocale: string): Locale {
  if (isLanguageMode(mode) && mode !== 'system') return mode;
  const language = systemLocale.toLowerCase().split(/[-_]/)[0] ?? '';
  return (LOCALES as readonly string[]).includes(language) ? (language as Locale) : 'en';
}

/** Kataloğun anahtarı mı: köprüden ya da başka uçtan gelen metin ancak öyleyse çevrilir. */
export function isMsgId(value: unknown): value is MsgId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(en, value);
}

/**
 * Çeviri: Türkçede metnin kendisi (bağlam işareti kırpılır), diğer dilde o dilin kataloğu. Katalogda yoksa (tür bunu
 * engeller, çalışma anında yine de) İngilizceye, o da yoksa Türkçeye düşer: boş ya da anahtar gösterilmez.
 */
export function translate(locale: Locale, id: MsgId, params?: I18nParams): string {
  const text = locale === 'tr' ? stripContext(id) : (TRANSLATIONS[locale]?.[id] ?? en[id] ?? stripContext(id));
  return interpolate(text, params);
}
