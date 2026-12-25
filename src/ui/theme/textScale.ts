/**
 * Sistemin yazı boyutu (iPhone'da Dynamic Type, Android'de yazı tipi boyutu; ARAYUZ_KURALLARI.md 5.6). Arayüzün yazı
 * boyutları sabit px'tir (sx'te ve temada); tema onları bu değişkenle çarpar: `calc(15px * var(--cz-yazi-olcegi, 1))`.
 * Değişkeni App sistemin ölçeğinden koyar (useTextScale); koyulmayan yerde (masaüstü, eklenti, web) 1'dir, görünüş aynı.
 * Kutular (girdi, düğme, satır) sabit kalır, yazı büyür: ölçek düzen bozulmasın diye sınırlıdır.
 */
export const TEXT_SCALE_VAR = '--cz-yazi-olcegi';

/** Ölçeğin sınırları: iPhone'un erişilebilirlik boyutları 3.1×'e, Android'inki 2×'e kadar çıkar; 48 px'lik kutular 1.4×'te taşmaz. */
export const MIN_TEXT_SCALE = 0.9;
export const MAX_TEXT_SCALE = 1.4;

/** Sistemin ölçeğinden (varsayılan boyutta 1) arayüzün ölçeği: sınırlar içinde, iki basamak. Bozuk değer 1. */
export function rootTextScale(system: number | undefined): number {
  if (system === undefined || !Number.isFinite(system) || system <= 0) return 1;
  const clamped = Math.min(MAX_TEXT_SCALE, Math.max(MIN_TEXT_SCALE, system));
  return Math.round(clamped * 100) / 100;
}

const PX = /^\d+(\.\d+)?px$/;
const scaled = (px: string) => `calc(${px} * var(${TEXT_SCALE_VAR}, 1))`;

/** Yazı boyutu: sayı px'tir (MUI'de olduğu gibi); px dışındaki değer (inherit, em) olduğu gibi kalır. */
export function scaledFontSize(value: unknown): string | number {
  if (typeof value === 'number') return scaled(`${value}px`);
  return typeof value === 'string' && PX.test(value) ? scaled(value) : (value as string);
}

/** Satır yüksekliği: yalnız px ölçeklenir; birimsiz sayı zaten yazının boyutuyla büyür. */
export function scaledLineHeight(value: unknown): string | number {
  return typeof value === 'string' && PX.test(value) ? scaled(value) : (value as string | number);
}

/**
 * Sığacağı yer dar olan yazı (alt menünün beş etiketi 320 px'te): sistemin ölçeğiyle büyür ama en çok `max` kat. sx'te px
 * olmayan değer olarak olduğu gibi kalır (scaledFontSize ikinci kez çarpmaz).
 */
export function cappedFontSize(px: number, max: number): string {
  return `calc(${px}px * min(var(${TEXT_SCALE_VAR}, 1), ${max}))`;
}
