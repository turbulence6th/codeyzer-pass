import { aesGcmDecrypt, aesGcmEncrypt, importAesKey, pbkdf2Sha256, randomBytes } from './crypto/primitives';
import { base64UrlToBytes, bytesToBase64Url, bytesToUtf8, canonicalJson, utf8ToBytes } from './encoding';
import { BackupFormatError, BackupPasswordError, UserError } from './errors';
import { HybridLogicalClock } from './hlc';
import { isRecordId } from './sync/validation';
import type { DevicePlatform, RecordPayload } from './types';

/**
 * Şifreli yedek dosyası (AGENTS.md 3.13): kasadaki kayıtlar, kullanıcının seçtiği parolayla şifreli tek bir dosyada.
 * Elle alınır, USB bellekte ya da benzeri bir yerde saklanmak içindir. Anahtar parolanın PBKDF2-SHA-256'sıdır (rastgele
 * tuz, tur sayısı dosyada), içerik AES-256-GCM; başlık (biçim, sürüm, türetme ayarları) AAD'ye bağlıdır.
 * Koruma parolanın gücü kadardır: dosya ele geçerse çevrimdışı denenebilir, yavaş türetme her denemeyi pahalılaştırır.
 * Buluttaki kurtarma yedeği ayrıdır (256 bitlik kurtarma anahtarı).
 */

export const BACKUP_FORMAT = 'codeyzer-pass-yedek';
/** OWASP'ın PBKDF2-HMAC-SHA-256 için önerdiği en az tur (2023): yavaş cihazda da bu kadar. */
export const BACKUP_ITERATIONS = 600_000;
/** Cihazda ölçülerek çıkılan en çok tur: açarken sınır 10 milyon, yavaş bir telefonda da birkaç saniyede açılsın. */
export const MAX_BACKUP_ITERATIONS = 5_000_000;
/** Türetmenin yedeği alan cihazda sürmesi hedeflenen süre. */
const TARGET_DERIVE_MS = 1000;
const PROBE_ITERATIONS = 100_000;
const ITERATION_STEP = 100_000;

const BACKUP_CONTEXT = 'codeyzer-yedek-v1';
const KDF_NAME = 'PBKDF2-SHA-256';
const SALT_BYTES = 16;
const IV_BYTES = 12;
/** Açarken üst sınır: bozuk ya da kötü niyetli bir dosya cihazı dakikalarca meşgul etmesin. */
const MAX_ITERATIONS = 10_000_000;

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  v: 1;
  kdf: { name: typeof KDF_NAME; iterations: number; salt: string };
  iv: string;
  ciphertext: string;
}

/** Yedeğin şifreli içeriği: yedeğin alındığı an ve cihaz, silinmemiş kayıtlar (kimlik ve son değişikliğin HLC'si). */
export interface BackupContents {
  createdAt: number;
  device: { name: string; platform: DevicePlatform };
  records: Array<{ id: string; hlc: string; payload: RecordPayload }>;
}

/** Parola NFC'ye getirilir: aynı parola başka bir cihazın klavyesinde başka baytlarla yazılmış olabilir (ş, ğ, İ). */
const passwordBytes = (password: string): Uint8Array => utf8ToBytes(password.normalize('NFC'));

const backupAad = (file: Pick<BackupFile, 'format' | 'v' | 'kdf'>): Uint8Array =>
  utf8ToBytes(canonicalJson([BACKUP_CONTEXT, file.format, file.v, file.kdf]));

async function backupKey(password: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  return importAesKey(await pbkdf2Sha256(passwordBytes(password), salt, iterations, 32));
}

/**
 * Yedeğin tur sayısı yedeği alan cihazda ölçülür (inceleme bulgusu H9): türetme orada yaklaşık bir saniye sürer,
 * dosyayı ele geçirenin her denemesi de o kadar pahalılaşır. En az BACKUP_ITERATIONS, en çok MAX_BACKUP_ITERATIONS,
 * 100 000'in katı. Biçim değişmez: tur sayısı zaten dosyadadır (kdf.iterations) ve başlıkla birlikte doğrulanır.
 */
export async function calibrateBackupIterations(now: () => number = () => performance.now()): Promise<number> {
  const start = now();
  await pbkdf2Sha256(new Uint8Array(SALT_BYTES), new Uint8Array(SALT_BYTES), PROBE_ITERATIONS, 32);
  const elapsed = Math.max(now() - start, 1);
  const iterations = Math.floor((PROBE_ITERATIONS * TARGET_DERIVE_MS) / elapsed / ITERATION_STEP) * ITERATION_STEP;
  return Math.min(MAX_BACKUP_ITERATIONS, Math.max(BACKUP_ITERATIONS, iterations));
}

/** Yedek dosyasının metni (JSON). */
export async function sealBackup(contents: BackupContents, password: string, options: { iterations?: number } = {}): Promise<string> {
  if (!password) throw new UserError('Yedek için bir parola gerekli.');
  const iterations = options.iterations ?? BACKUP_ITERATIONS;
  const salt = randomBytes(SALT_BYTES);
  const header = { format: BACKUP_FORMAT, v: 1, kdf: { name: KDF_NAME, iterations, salt: bytesToBase64Url(salt) } } as const;
  const key = await backupKey(password, salt, iterations);
  const { iv, ciphertext } = await aesGcmEncrypt(key, utf8ToBytes(JSON.stringify(contents)), backupAad(header));
  const file: BackupFile = { ...header, iv: bytesToBase64Url(iv), ciphertext: bytesToBase64Url(ciphertext) };
  return `${JSON.stringify(file, null, 2)}\n`;
}

/** Yedeği açar. Dosya yedek değilse BackupFormatError, parola tutmazsa BackupPasswordError. */
export async function openBackup(text: string, password: string): Promise<BackupContents> {
  const file = parseBackupFile(text);
  const salt = base64UrlToBytes(file.kdf.salt);
  const key = await backupKey(password, salt, file.kdf.iterations);
  let plaintext: Uint8Array;
  try {
    plaintext = await aesGcmDecrypt(key, { iv: base64UrlToBytes(file.iv), ciphertext: base64UrlToBytes(file.ciphertext) }, backupAad(file));
  } catch {
    throw new BackupPasswordError('Yedek bu parolayla açılmadı.');
  }
  let contents: unknown;
  try {
    contents = JSON.parse(bytesToUtf8(plaintext));
  } catch {
    contents = undefined;
  }
  if (!isBackupContents(contents)) throw new BackupFormatError('Yedeğin içeriği okunamadı.');
  return contents;
}

/** Dosyanın başlığını denetler; içerik açılmaz. */
export function parseBackupFile(text: string): BackupFile {
  let file: Partial<BackupFile> | null;
  try {
    file = JSON.parse(text);
  } catch {
    file = null;
  }
  if (file?.format !== BACKUP_FORMAT) throw new BackupFormatError('Bu dosya bir Codeyzer Pass yedeği değil.');
  if (file.v !== 1) throw new BackupFormatError('Bu yedek uygulamanın daha yeni bir sürümüyle alınmış.');
  const { kdf } = file;
  const valid =
    kdf?.name === KDF_NAME &&
    Number.isInteger(kdf.iterations) &&
    kdf.iterations >= 1 &&
    kdf.iterations <= MAX_ITERATIONS &&
    bytesLength(kdf.salt) >= SALT_BYTES &&
    bytesLength(file.iv) === IV_BYTES &&
    bytesLength(file.ciphertext) > 0;
  if (!valid) throw new BackupFormatError('Yedek dosyası bozuk.');
  return file as BackupFile;
}

function bytesLength(value: unknown): number {
  try {
    return typeof value === 'string' ? base64UrlToBytes(value).length : -1;
  } catch {
    return -1;
  }
}

function isBackupContents(value: unknown): value is BackupContents {
  const contents = value as Partial<BackupContents> | null;
  return (
    typeof contents === 'object' &&
    contents !== null &&
    typeof contents.createdAt === 'number' &&
    typeof contents.device?.name === 'string' &&
    Array.isArray(contents.records) &&
    contents.records.every(
      (record) =>
        isRecordId(record?.id) &&
        HybridLogicalClock.isValid(record.hlc) &&
        typeof record.payload?.data === 'object' &&
        record.payload.data !== null &&
        typeof record.payload.metadata === 'object' &&
        record.payload.metadata !== null
    )
  );
}
