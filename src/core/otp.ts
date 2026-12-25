/**
 * Doğrulama kodları (iki adımlı doğrulama): zamana dayalı tek kullanımlık parola (TOTP, RFC 6238). Anahtar kaydın gizli
 * kısmında otpauth bağlantısı olarak durur (Google Authenticator'ın anahtar biçimi); kod her an yeniden hesaplanır.
 * Sadece WebCrypto: tarayıcıda, Capacitor'da, Electron'da ve Node'da aynı çalışır.
 */
import { bufferSource } from './crypto/primitives';
import { UserError } from './errors';

export type OtpAlgorithm = 'SHA1' | 'SHA256' | 'SHA512';

export interface TotpParams {
  secret: Uint8Array;
  algorithm: OtpAlgorithm;
  /** Kodun hane sayısı (6–8). */
  digits: number;
  /** Kodun geçerli olduğu süre (saniye). */
  period: number;
  issuer?: string;
  account?: string;
}

export interface TotpCode {
  code: string;
  /** Bu kodun süresinin dolduğu an (ms). */
  expiresAt: number;
}

/** Kullanıcının verdiği anahtar ya da bağlantı okunamadı; mesaj arayüzde gösterilir. */
export class OtpFormatError extends UserError {}

/**
 * Girilen, sitenin SMS'le ya da uygulamayla gönderdiği tek seferlik kod gibi görünüyor (6–8 rakam): kurulum anahtarı
 * değil. Genel "sadece harf ve 2–7" iletisi asıl yanlışı söylemiyordu (ilk kullanım incelemesi, Aralık 2026).
 */
export class OtpOneTimeCodeError extends OtpFormatError {}

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const HASHES: Record<OtpAlgorithm, string> = { SHA1: 'SHA-1', SHA256: 'SHA-256', SHA512: 'SHA-512' };
const DEFAULT_DIGITS = 6;
const DEFAULT_PERIOD = 30;
/** Kısa anahtar tahmin edilebilir; RFC 4226 en az 128 bit önerir, siteler pratikte 80 bit verir. */
const MIN_SECRET_BYTES = 10;

/** RFC 4648 Base32 (kurulum anahtarı). Boşluk, tire ve dolgu yok sayılır; büyük-küçük harf fark etmez. */
export function base32ToBytes(text: string): Uint8Array {
  const clean = text.replace(/[\s-]/g, '').replace(/=+$/, '').toUpperCase();
  if (!clean || /[^A-Z2-7]/.test(clean)) throw new OtpFormatError('Kurulum anahtarı geçersiz: sadece harf ve 2–7 rakamları olabilir.');
  const bytes: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const char of clean) {
    buffer = (buffer << 5) | BASE32.indexOf(char);
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >> bits) & 0xff);
    }
    buffer &= (1 << bits) - 1;
  }
  return new Uint8Array(bytes);
}

export function bytesToBase32(bytes: Uint8Array): string {
  let text = '';
  let buffer = 0;
  let bits = 0;
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      text += BASE32[(buffer >> bits) & 31];
    }
    buffer &= (1 << bits) - 1;
  }
  if (bits > 0) text += BASE32[(buffer << (5 - bits)) & 31];
  return text;
}

/**
 * otpauth://totp/Site:hesap?secret=…&issuer=…&algorithm=SHA1&digits=6&period=30. Sayaç tabanlı kodlar (hotp)
 * desteklenmez: sayacın her kullanımda bütün cihazlarda birlikte ilerlemesi gerekirdi.
 */
export function parseOtpAuth(uri: string): TotpParams {
  let url: URL;
  try {
    url = new URL(uri.trim());
  } catch {
    throw new OtpFormatError('Bağlantı okunamadı.');
  }
  if (url.protocol !== 'otpauth:') throw new OtpFormatError('Bu bir doğrulama kodu bağlantısı değil.');
  const type = url.hostname.toLowerCase();
  if (type === 'hotp') throw new OtpFormatError("Bu kod türü desteklenmiyor; sitede 'kimlik doğrulayıcı uygulaması' seçeneğini kullan.");
  if (type !== 'totp') throw new OtpFormatError('Bilinmeyen kod türü.');

  const query = url.searchParams;
  const secret = base32ToBytes(query.get('secret') ?? '');
  if (secret.length < MIN_SECRET_BYTES) throw new OtpFormatError('Kurulum anahtarı çok kısa.');

  const algorithm = (query.get('algorithm') ?? 'SHA1').toUpperCase().replace('-', '');
  if (!(algorithm in HASHES)) throw new OtpFormatError('Bilinmeyen algoritma.');
  const digits = integer(query.get('digits'), DEFAULT_DIGITS);
  if (!Number.isInteger(digits) || digits < 6 || digits > 8) throw new OtpFormatError('Kod 6–8 haneli olmalı.');
  const period = integer(query.get('period'), DEFAULT_PERIOD);
  if (!Number.isInteger(period) || period < 10 || period > 3600) throw new OtpFormatError('Bu kodun ayarları desteklenmiyor.');

  // Etiket "Site:hesap" ya da yalnız "hesap"; issuer parametresi önceliklidir
  let label = '';
  try {
    label = decodeURIComponent(url.pathname.replace(/^\//, ''));
  } catch {
    label = url.pathname.replace(/^\//, '');
  }
  const colon = label.indexOf(':');
  const prefix = colon >= 0 ? label.slice(0, colon).trim() : '';
  const account = (colon >= 0 ? label.slice(colon + 1) : label).trim();
  const issuer = (query.get('issuer') ?? '').trim() || prefix;
  return {
    secret,
    algorithm: algorithm as OtpAlgorithm,
    digits,
    period,
    ...(issuer && { issuer }),
    ...(account && { account }),
  };
}

/**
 * Varsayılan olmayan ayarlarıyla birlikte otpauth bağlantısı. Boşluk %20 yazılır ("+" değil): iPhone'daki otomatik
 * doldurma bağlantıyı URLComponents ile okur, o "+"yı boşluğa çevirmez.
 */
export function buildOtpAuth(params: TotpParams): string {
  const label = [params.issuer, params.account].filter(Boolean).join(':');
  const query: Array<[string, string]> = [['secret', bytesToBase32(params.secret)]];
  if (params.issuer) query.push(['issuer', params.issuer]);
  if (params.algorithm !== 'SHA1') query.push(['algorithm', params.algorithm]);
  if (params.digits !== DEFAULT_DIGITS) query.push(['digits', String(params.digits)]);
  if (params.period !== DEFAULT_PERIOD) query.push(['period', String(params.period)]);
  const text = query.map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join('&');
  return `otpauth://totp/${encodeURIComponent(label)}?${text}`;
}

/**
 * Kullanıcının girdiği bağlantı ya da kurulum anahtarı kayıtta saklanacak biçime getirilir. Yalnız anahtar verildiyse
 * site ve hesap adı kayıttan alınır, ayarlar varsayılandır (SHA1, 6 hane, 30 sn: sitelerin neredeyse hepsi).
 */
export function normalizeOtpInput(input: string, defaults: { issuer?: string; account?: string } = {}): string {
  const text = input.trim();
  if (/^otpauth-migration:/i.test(text)) {
    throw new OtpFormatError("Bu, Google Authenticator'ın toplu aktarma kodu; hesabı sitedeki kurulum anahtarıyla ya da QR koduyla ekle.");
  }
  if (/^otpauth:/i.test(text)) return buildOtpAuth(parseOtpAuth(text));
  if (/^\d{6,8}$/.test(text.replace(/[\s-]/g, ''))) {
    throw new OtpOneTimeCodeError(
      "Bu, sitenin SMS'le ya da uygulamayla gönderdiği tek seferlik kod gibi görünüyor. Buraya sitenin iki adımlı doğrulamayı açarken verdiği kurulum anahtarı yazılır; SMS kodlarını saklaman gerekmez.",
    );
  }
  const secret = base32ToBytes(text);
  if (secret.length < MIN_SECRET_BYTES) throw new OtpFormatError('Kurulum anahtarı çok kısa.');
  const issuer = defaults.issuer?.trim();
  const account = defaults.account?.trim();
  return buildOtpAuth({
    secret,
    algorithm: 'SHA1',
    digits: DEFAULT_DIGITS,
    period: DEFAULT_PERIOD,
    ...(issuer && { issuer }),
    ...(account && { account }),
  });
}

/** RFC 4226: anahtar ve sayaçtan kod. */
export async function hotp(secret: Uint8Array, counter: number, algorithm: OtpAlgorithm, digits: number): Promise<string> {
  const message = new Uint8Array(8);
  const view = new DataView(message.buffer);
  view.setUint32(0, Math.floor(counter / 2 ** 32));
  view.setUint32(4, counter >>> 0);
  const key = await globalThis.crypto.subtle.importKey('raw', bufferSource(secret), { name: 'HMAC', hash: HASHES[algorithm] }, false, ['sign']);
  const mac = new Uint8Array(await globalThis.crypto.subtle.sign('HMAC', key, message));
  const offset = mac[mac.length - 1] & 0x0f;
  const binary = ((mac[offset] & 0x7f) << 24) | (mac[offset + 1] << 16) | (mac[offset + 2] << 8) | mac[offset + 3];
  return String(binary % 10 ** digits).padStart(digits, '0');
}

/** RFC 6238: verilen andaki kod ve süresinin dolacağı an. */
export async function totp(params: TotpParams, nowMs: number): Promise<TotpCode> {
  const counter = Math.floor(nowMs / 1000 / params.period);
  return {
    code: await hotp(params.secret, counter, params.algorithm, params.digits),
    expiresAt: (counter + 1) * params.period * 1000,
  };
}

function integer(value: string | null, fallback: number): number {
  if (value === null || value === '') return fallback;
  if (!/^\d+$/.test(value)) return NaN;
  return Number(value);
}
