import { bytesToUtf8 } from './encoding';
import { OtpFormatError } from './otp';
import type { OtpAlgorithm, TotpParams } from './otp';
import type { MsgId } from '../i18n';

/**
 * Google Authenticator'ın "Hesapları aktar" QR kodları: otpauth-migration://offline?data=<base64 protobuf>. Çok hesap
 * birkaç QR'a bölünür (batchSize, batchIndex; aynı aktarmanın QR'larının batchId'si aynı).
 *
 *   MigrationPayload { repeated OtpParameters otp_parameters = 1; int32 version = 2; int32 batch_size = 3;
 *                      int32 batch_index = 4; int32 batch_id = 5; }
 *   OtpParameters { bytes secret = 1; string name = 2; string issuer = 3; Algorithm algorithm = 4;
 *                   DigitCount digits = 5; OtpType type = 6; int64 counter = 7; }
 */
export interface MigratedAccount {
  /** Google Authenticator'daki ad: çoğu zaman hesap (e-posta), bazen "Site:hesap". */
  account?: string;
  issuer?: string;
  /** Kullanılabilen (zamana dayalı) hesabın ayarları; kullanılamıyorsa undefined ve neden unsupported'da. */
  params?: TotpParams;
  unsupported?: MsgId;
}

export interface MigrationBatch {
  accounts: MigratedAccount[];
  batchId: number;
  batchIndex: number;
  batchSize: number;
}

const ALGORITHMS: Record<number, OtpAlgorithm | undefined> = { 0: 'SHA1', 1: 'SHA1', 2: 'SHA256', 3: 'SHA512' };
const DIGITS: Record<number, number | undefined> = { 0: 6, 1: 6, 2: 8 };
const HOTP = 1;
/** Google Authenticator sadece 30 saniyelik kod üretir; aktarma kodunda süre yazmaz. */
const PERIOD = 30;

export function isOtpMigration(text: string): boolean {
  return /^otpauth-migration:/i.test(text.trim());
}

export function parseOtpMigration(uri: string): MigrationBatch {
  let data: string | null;
  try {
    const url = new URL(uri.trim());
    if (url.protocol !== 'otpauth-migration:') throw new Error();
    data = url.searchParams.get('data');
  } catch {
    throw new OtpFormatError("Google Authenticator'ın aktarma kodu okunamadı.");
  }
  if (!data) throw new OtpFormatError("Google Authenticator'ın aktarma kodunda hesap yok.");
  let bytes: Uint8Array;
  try {
    // Sorgu değeri form kodlamasıyla okunur: base64'teki "+" boşluğa dönmüş olabilir
    bytes = Uint8Array.from(atob(data.replace(/ /g, '+')), (char) => char.charCodeAt(0));
  } catch {
    throw new OtpFormatError("Google Authenticator'ın aktarma kodu bozuk.");
  }

  const batch: MigrationBatch = { accounts: [], batchId: 0, batchIndex: 0, batchSize: 1 };
  try {
    for (const { field, value } of fields(bytes)) {
      if (field === 1 && value instanceof Uint8Array) batch.accounts.push(account(value));
      else if (field === 3 && typeof value === 'number') batch.batchSize = value;
      else if (field === 4 && typeof value === 'number') batch.batchIndex = value;
      else if (field === 5 && typeof value === 'number') batch.batchId = value;
    }
  } catch {
    throw new OtpFormatError("Google Authenticator'ın aktarma kodu bozuk.");
  }
  if (batch.accounts.length === 0) throw new OtpFormatError("Google Authenticator'ın aktarma kodunda hesap yok.");
  return batch;
}

function account(bytes: Uint8Array): MigratedAccount {
  let secret: Uint8Array = new Uint8Array();
  let name = '';
  let issuer = '';
  let algorithm = 0;
  let digits = 0;
  let type = 0;
  for (const { field, value } of fields(bytes)) {
    if (field === 1 && value instanceof Uint8Array) secret = value;
    else if (field === 2 && value instanceof Uint8Array) name = bytesToUtf8(value);
    else if (field === 3 && value instanceof Uint8Array) issuer = bytesToUtf8(value);
    else if (field === 4 && typeof value === 'number') algorithm = value;
    else if (field === 5 && typeof value === 'number') digits = value;
    else if (field === 6 && typeof value === 'number') type = value;
  }
  // Ad "Site:hesap" olabilir; site ayrıca yazılmamışsa addan alınır
  const colon = name.indexOf(':');
  const prefix = colon >= 0 ? name.slice(0, colon).trim() : '';
  const accountName = (colon >= 0 && (!issuer || prefix === issuer) ? name.slice(colon + 1) : name).trim();
  const site = issuer.trim() || prefix;
  const labels = { ...(accountName && { account: accountName }), ...(site && { issuer: site }) };

  const otpAlgorithm = ALGORITHMS[algorithm];
  const otpDigits = DIGITS[digits];
  if (type === HOTP) return { ...labels, unsupported: 'Sayaç tabanlı (HOTP) kod' satisfies MsgId };
  if (!otpAlgorithm) return { ...labels, unsupported: 'Desteklenmeyen algoritma' satisfies MsgId };
  if (!otpDigits) return { ...labels, unsupported: 'Desteklenmeyen hane sayısı' satisfies MsgId };
  if (secret.length < 10) return { ...labels, unsupported: 'Anahtar çok kısa' satisfies MsgId };
  return { ...labels, params: { secret, algorithm: otpAlgorithm, digits: otpDigits, period: PERIOD, ...labels } };
}

/** Protobuf alanları: varint ve uzunluklu değerler okunur, diğer türler atlanır. */
function* fields(bytes: Uint8Array): Generator<{ field: number; value: number | Uint8Array }> {
  let offset = 0;
  const varint = (): number => {
    let result = 0;
    let multiplier = 1;
    for (let shift = 0; shift < 64; shift += 7) {
      if (offset >= bytes.length) throw new Error('eksik varint');
      const byte = bytes[offset++];
      result += (byte & 0x7f) * multiplier;
      multiplier *= 128;
      if (!(byte & 0x80)) return result;
    }
    throw new Error('uzun varint');
  };
  while (offset < bytes.length) {
    const key = varint();
    const field = Math.floor(key / 8);
    const wire = key % 8;
    if (wire === 0) {
      yield { field, value: varint() };
    } else if (wire === 2) {
      const length = varint();
      if (offset + length > bytes.length) throw new Error('eksik alan');
      yield { field, value: bytes.subarray(offset, offset + length) };
      offset += length;
    } else if (wire === 1) {
      offset += 8;
    } else if (wire === 5) {
      offset += 4;
    } else {
      throw new Error('bilinmeyen alan türü');
    }
  }
}
