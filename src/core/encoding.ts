/**
 * Platformdan bağımsız bayt/metin dönüşümleri.
 * Sadece TextEncoder/TextDecoder ve atob/btoa kullanır (tarayıcı, WebView, Electron ve Node'da mevcut).
 */

const BASE64URL_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const BASE64URL_PATTERN = /^[A-Za-z0-9_-]*$/;
const CHUNK_SIZE = 0x8000;
/** Uzunluk % 4 değerine göre son karakterde kullanılmayan bit sayısı. */
const UNUSED_TAIL_BITS = [0, 0, 4, 2];

export const utf8ToBytes = (text: string): Uint8Array<ArrayBuffer> => new TextEncoder().encode(text);

export const bytesToUtf8 = (bytes: Uint8Array): string => new TextDecoder().decode(bytes);

export const bytesToBase64Url = (bytes: Uint8Array): string => {
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK_SIZE) {
    binary += String.fromCharCode(...Array.from(bytes.subarray(i, i + CHUNK_SIZE)));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

/**
 * Sadece standart yazılışı kabul eder: son karakterdeki kullanılmayan bitler sıfır olmalıdır.
 * Aksi halde aynı baytların birden fazla metin hali olur ve metin karşılaştırmasına dayanan
 * kimlik kontrolleri atlatılabilir.
 */
export const base64UrlToBytes = (text: string): Uint8Array<ArrayBuffer> => {
  if (typeof text !== 'string' || !BASE64URL_PATTERN.test(text) || text.length % 4 === 1 || hasDirtyTail(text)) {
    throw new Error('Geçersiz base64url verisi.');
  }
  const base64 = text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (text.length % 4)) % 4);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
};

const hasDirtyTail = (text: string): boolean => {
  const unusedBits = UNUSED_TAIL_BITS[text.length % 4];
  if (unusedBits === 0) return false;
  const value = BASE64URL_ALPHABET.indexOf(text[text.length - 1]);
  return (value & ((1 << unusedBits) - 1)) !== 0;
};

export const bytesToHex = (bytes: Uint8Array): string =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

/** Çift uzunluklu, sadece onaltılık rakamlardan oluşan metin beklenir. */
export const hexToBytes = (hex: string): Uint8Array<ArrayBuffer> => {
  if (hex.length % 2 || !/^[0-9a-f]*$/i.test(hex)) throw new Error('Geçersiz onaltılık metin.');
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return bytes;
};

export const concatBytes = (...parts: Uint8Array[]): Uint8Array<ArrayBuffer> => {
  const result = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
};

/**
 * Anahtarları alfabetik sıralanmış, deterministik JSON üretir.
 * İmza, AAD ve anahtar türetme gibi baytı baytına aynı olması gereken girdiler için kullanılır.
 */
export const canonicalJson = (value: unknown): string => JSON.stringify(sortKeys(value));

const sortKeys = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.map(sortKeys);
  }
  if (value !== null && typeof value === 'object') {
    const source = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(source).sort()) {
      if (source[key] !== undefined) {
        sorted[key] = sortKeys(source[key]);
      }
    }
    return sorted;
  }
  return value;
};
