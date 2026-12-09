/*
 * Geri bildirim sunucusunun istek kuralları (MASAUSTU_UYGULAMASI.md 7.12): Codeyzer Screen deposundaki
 * FeedbackServer/feedback.go › Validate, aynı sırayla. Sözleşmenin tek otoritesi Screen'deki
 * shared/fixtures/feedback-request.json; Pass'teki birebir kopyası test-verileri/geri-bildirim/istek.json ve bütün örnekleri bu
 * kurallarla sınanır (`feedbackContract.test.ts`): sunucunun kuralı değişip kopya yenilenince test kırmızı olur. Pass isteği
 * göndermeden önce bunlarla son kez denetler. Screen'in gönderdiği alanlar da (görüş, puan, tablet, teşhis) denetlenir ki
 * ortak dosyanın her örneği burada da sınansın.
 */

export const FEEDBACK_URL = 'https://feedback.codeyzer.com/feedback';
/** Metnin en çok karakter sayısı: Unicode kod noktası (sunucu Go'nun rune sayısıyla sayar; emoji tek karakter). */
export const FEEDBACK_TEXT_MAX = 4000;
/** Ekran görüntüsünün çözülmüş en büyük boyutu, bayt. */
export const FEEDBACK_SCREENSHOT_MAX = 2 * 1024 * 1024;
export const SCREENSHOT_TYPES = ['image/jpeg', 'image/png'] as const;
export type ScreenshotType = (typeof SCREENSHOT_TYPES)[number];
/** Cevap adresinin en çok uzunluğu: UTF-8 bayt (sunucu Go'nun `len`'iyle sayar). */
export const REPLY_TO_MAX_BYTES = 254;
/** İşletim sisteminin sürümü (host.os) en çok bu kadar karakter; cihaz modeli 64. */
export const HOST_OS_MAX = 32;
const HOST_MODEL_MAX = 64;
const TABLET_FIELD_MAX = 64;
const DIAG_MAX_BYTES = 200_000;

const PRODUCTS: readonly string[] = ['screen', 'pass'];
const PLATFORMS: readonly string[] = ['mac', 'windows', 'linux', 'android', 'web'];
const VERSION = /^[0-9A-Za-z.+-]{1,32}$/;
const LOCALE = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})?$/;
/** Sunucunun `emailRe`'si. Go'da `\s` yalnız ASCII boşluğudur: sekme, satır sonu, sayfa sonu, boşluk. */
const SERVER_EMAIL = /^[^\t\n\f\r @<>()",;:\\]+@[^\t\n\f\r @<>()",;:\\]+\.[^\t\n\f\r @<>()",;:\\]+$/;
/** Standart alfabe, dolgulu; satır sonu yok. */
const BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
/** Dosyanın ilk baytları: tür bunlarla uyuşmalı. */
const MAGIC: Record<ScreenshotType, readonly number[]> = {
  'image/jpeg': [0xff, 0xd8, 0xff],
  'image/png': [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
};
/** Go'nun `unicode.IsControl`'ü: Latin-1'in denetim karakterleri. */
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/u;
/** Çok satırlı alanda satır sonu (CR, LF) ve sekme serbest. */
const CONTROL_EXCEPT_BREAKS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/u;

/** UTF-8 bayt sayısı; tek başına vekil, sunucunun JSON çözücüsündeki gibi U+FFFD sayılır. */
export function utf8Length(value: string): number {
  return new TextEncoder().encode(value).length;
}

const runes = (value: string) => [...value].length;
const line = (value: string, max: number) => runes(value) <= max && !CONTROL.test(value);
const multiline = (value: string, max: number) => runes(value) <= max && !CONTROL_EXCEPT_BREAKS.test(value);

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Türü yanlış alan: sunucunun JSON çözücüsü onu çözemez, 400 `json` döner. */
class WrongType extends Error {}

/** Go'nun çözdüğü gibi: eksik ya da null alan yoktur (`undefined`), türü yanlışsa çözülemez. */
function optionalString(object: Json, key: string): string | undefined {
  const value = object[key];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') throw new WrongType(key);
  return value;
}

function optionalObject(object: Json, key: string): Json | undefined {
  const value = object[key];
  if (value === undefined || value === null) return undefined;
  if (!isObject(value)) throw new WrongType(key);
  return value;
}

/**
 * Sunucunun kabul edeceği ekran görüntüsü mü: `{type, data}`, tanınan tür, boş olmayan standart base64 (sondaki dolgu bitleri
 * sıfır: Go'nun katı çözücüsü), çözülmüş en çok FEEDBACK_SCREENSHOT_MAX bayt, ilk baytlar türle uyuşur.
 */
export function isValidScreenshot(value: unknown): value is { type: ScreenshotType; data: string } {
  if (!isObject(value)) return false;
  const { type, data } = value;
  const known = SCREENSHOT_TYPES.find((candidate) => candidate === type);
  if (!known || typeof data !== 'string' || data === '') return false;
  if (data.length > Math.ceil(FEEDBACK_SCREENSHOT_MAX / 3) * 4 || !BASE64.test(data)) return false;
  const padding = data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0;
  if (padding > 0) {
    // Dolgudan önceki karakterin kullanılmayan bitleri sıfır olmalı (2 dolguda 4, 1 dolguda 2 bit)
    const last = BASE64_ALPHABET.indexOf(data[data.length - padding - 1]);
    if (last % (padding === 2 ? 16 : 4) !== 0) return false;
  }
  if ((data.length / 4) * 3 - padding > FEEDBACK_SCREENSHOT_MAX) return false;
  const head = atob(data.slice(0, 12));
  return MAGIC[known].every((byte, index) => head.charCodeAt(index) === byte);
}

function check(payload: Json): string | null {
  const { v } = payload;
  if (v !== undefined && v !== null && !(typeof v === 'number' && Number.isInteger(v))) throw new WrongType('v');
  if (v !== 1) return 'version';
  const product = optionalString(payload, 'product');
  if (product !== undefined && !PRODUCTS.includes(product)) return 'product';
  const kind = optionalString(payload, 'kind') ?? '';
  const rating = optionalString(payload, 'rating');
  const text = optionalString(payload, 'text') ?? '';
  if (kind === 'opinion') {
    if (rating !== 'up' && rating !== 'down') return 'rating';
  } else if (kind === 'message') {
    if (rating !== undefined) return 'rating';
    // JS'in trim'i U+FEFF'i de atar: sunucudan bir parça katı, zararsız
    if (!text.trim()) return 'text';
  } else {
    return 'kind';
  }
  if (!multiline(text, FEEDBACK_TEXT_MAX)) return 'text';
  const replyTo = optionalString(payload, 'replyTo');
  if (replyTo !== undefined && (utf8Length(replyTo) > REPLY_TO_MAX_BYTES || !SERVER_EMAIL.test(replyTo))) return 'replyTo';
  const app = optionalObject(payload, 'app') ?? {};
  const locale = optionalString(app, 'locale') ?? '';
  if (
    !PLATFORMS.includes(optionalString(app, 'platform') ?? '') ||
    !VERSION.test(optionalString(app, 'version') ?? '') ||
    (locale !== '' && !LOCALE.test(locale))
  ) {
    return 'app';
  }
  const host = optionalObject(payload, 'host');
  if (host && (!line(optionalString(host, 'model') ?? '', HOST_MODEL_MAX) || !line(optionalString(host, 'os') ?? '', HOST_OS_MAX))) {
    return 'host';
  }
  const tablet = optionalObject(payload, 'tablet');
  if (tablet) {
    const tabletApp = optionalString(tablet, 'app') ?? '';
    if (
      !line(optionalString(tablet, 'manufacturer') ?? '', TABLET_FIELD_MAX) ||
      !line(optionalString(tablet, 'model') ?? '', TABLET_FIELD_MAX) ||
      (tabletApp !== '' && !VERSION.test(tabletApp))
    ) {
      return 'tablet';
    }
  }
  const diag = optionalString(payload, 'diag');
  if (diag !== undefined && (utf8Length(diag) > DIAG_MAX_BYTES || !multiline(diag, DIAG_MAX_BYTES))) return 'diag';
  const { screenshot } = payload;
  if (screenshot !== undefined && screenshot !== null && !isValidScreenshot(screenshot)) return 'screenshot';
  return null;
}

/**
 * Sunucunun bu isteğe vereceği 400'ün alanı (`version`, `product`, `kind`, `rating`, `text`, `replyTo`, `app`, `host`,
 * `tablet`, `diag`, `screenshot`; türü yanlış alan ya da nesne olmayan istek `json`); kabul edecekse null. Sunucu bilmediği
 * alanı yok sayar, burada da yok sayılır.
 */
export function feedbackPayloadProblem(payload: unknown): string | null {
  if (!isObject(payload)) return 'json';
  try {
    return check(payload);
  } catch (error) {
    if (error instanceof WrongType) return 'json';
    throw error;
  }
}
