import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

/*
 * Sistemin doğrulamasına bağlı sır (inceleme bulgusu G2). safeStorage'ın anahtarı Windows'ta DPAPI ile kullanıcıya
 * bağlıdır, uygulamaya değil: aynı kullanıcının herhangi bir programı dosyayı sorusuz açardı. Bağlı sırda değer rastgele
 * bir anahtarla (AES-256-GCM) şifrelenir, o anahtar da sistemin her kullanımda doğrulama soran anahtarıyla sarılır
 * (Windows'ta Windows Hello'nun TPM'deki anahtarı: windowsHello.ts; Linux'ta root'un açtığı systemd-creds mühürü:
 * linux/polkit.ts). Dosyayı okuyan program sarılı anahtarı ancak kullanıcı doğrularsa açtırabilir. Zarf yine
 * safeStorage'la şifreli dosyaya yazılır (secrets.ts).
 */

/** Sistemin doğrulamasına bağlı yeni bir anahtar: adı, 32 baytlık anahtar ve onun sarılmış hali. */
export interface BoundKey {
  /** Sistemdeki anahtarın adı: 32 onaltılık karakter. */
  name: string;
  key: Buffer;
  wrapped: Buffer;
}

/**
 * Anahtarı sistemin doğrulamasına bağlayan platform katmanı (Windows: windowsHello.ts; macOS: mac/touchId.ts; Linux:
 * linux/polkit.ts). Hatalar kullanıcı içindir (systemAuth.ts): iptal "Kimlik doğrulanamadı.", sorulamıyorsa ne
 * yapılacağı, anahtar silinmişse ne olduğu.
 */
export interface KeyBinding {
  /**
   * Sistem bu cihazda anahtar bağlayabiliyor mu (macOS: güvenlik çipi var ve uygulamanın yetkisi gömülü profille geldi).
   * false ise yeni sır bağlanmaz, önceki gibi yazılır; bağlı sır yine açılır. Tanımsızsa bağlayabilir (Windows Hello).
   */
  available?(): Promise<boolean>;
  /** Yeni bir bağlı anahtar oluşturur ve rastgele 32 baytlık anahtarı ona sarar (sistem oluştururken sorabilir). */
  create(): Promise<BoundKey>;
  /** Sarılı anahtarı açar: sistem doğrulamayı her seferinde sorar. */
  open(name: string, wrapped: Buffer, message: string): Promise<Buffer>;
  /** Bağlı anahtarı siler; yoksa bir şey yapmaz. */
  remove(name: string): Promise<void>;
}

/** Zarfın başı: eski biçimin değerleri JSON'dur, bununla başlamaz. Sürüm biçimle birlikte yazılır. */
const PREFIX = 'codeyzer-bagli:1:';
const NAME = /^[0-9a-f]{32}$/;
const BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
const KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;

interface Envelope {
  name: string;
  wrapped: Buffer;
  iv: Buffer;
  data: Buffer;
}

export function isBound(text: string): boolean {
  return text.startsWith(PREFIX);
}

/** Bağlı sırrın sistemdeki anahtarının adı; eski biçimde ya da zarf bozuksa yok. */
export function boundKeyName(text: string): string | undefined {
  if (!isBound(text)) return undefined;
  try {
    return parse(text).name;
  } catch {
    return undefined;
  }
}

/**
 * Değeri bağlı anahtarla şifreler. Ek veri sırrın ve sistemdeki anahtarın adıdır: zarf başka bir sırrın yerine konamaz.
 * Anahtara dokunmaz (çağıran işi bitince siler).
 */
export function sealBound(secret: string, value: string, bound: BoundKey): string {
  if (!NAME.test(bound.name)) throw new Error('Bağlı anahtarın adı geçersiz.');
  if (bound.key.length !== KEY_BYTES) throw new Error('Bağlı anahtar 32 bayt olmalı.');
  if (bound.wrapped.length === 0) throw new Error('Sarılı anahtar boş.');
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', bound.key, iv);
  cipher.setAAD(additionalData(secret, bound.name));
  const data = Buffer.concat([cipher.update(value, 'utf8'), cipher.final(), cipher.getAuthTag()]);
  return (
    PREFIX +
    JSON.stringify({ ad: bound.name, sarili: bound.wrapped.toString('base64'), iv: iv.toString('base64'), veri: data.toString('base64') })
  );
}

/**
 * Bağlı sırrı açar: önce zarf denetlenir (bozuk zarf için doğrulama sorulmaz), sonra sistem sarılı anahtarı doğrulamayla
 * açar. Doğrulamanın hataları olduğu gibi geçer; kurcalanmış ya da başka anahtarla yazılmış zarf çözülmez.
 */
export async function openBound(secret: string, text: string, binding: KeyBinding, message: string): Promise<string> {
  const envelope = parse(text);
  const key = await binding.open(envelope.name, envelope.wrapped, message);
  try {
    if (key.length !== KEY_BYTES) throw new Error('Bağlı anahtar 32 bayt olmalı.');
    const decipher = createDecipheriv('aes-256-gcm', key, envelope.iv);
    decipher.setAAD(additionalData(secret, envelope.name));
    decipher.setAuthTag(envelope.data.subarray(envelope.data.length - TAG_BYTES));
    try {
      return Buffer.concat([decipher.update(envelope.data.subarray(0, envelope.data.length - TAG_BYTES)), decipher.final()]).toString('utf8');
    } catch (error) {
      throw new Error('Kasanın anahtarı çözülemedi: dosya değiştirilmiş ya da başka bir anahtarla yazılmış.', { cause: error });
    }
  } finally {
    key.fill(0);
  }
}

function additionalData(secret: string, name: string): Buffer {
  return Buffer.from(JSON.stringify(['codeyzer-bagli-v1', secret, name]), 'utf8');
}

function parse(text: string): Envelope {
  if (!isBound(text)) throw new Error('Bağlı sır değil.');
  let raw: unknown;
  try {
    raw = JSON.parse(text.slice(PREFIX.length));
  } catch (error) {
    throw corrupt(error);
  }
  const fields = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const name = fields.ad;
  const wrapped = base64(fields.sarili);
  const iv = base64(fields.iv);
  const data = base64(fields.veri);
  if (typeof name !== 'string' || !NAME.test(name) || !wrapped?.length || iv?.length !== IV_BYTES || !data || data.length <= TAG_BYTES) {
    throw corrupt();
  }
  return { name, wrapped, iv, data };
}

function base64(value: unknown): Buffer | undefined {
  return typeof value === 'string' && BASE64.test(value) ? Buffer.from(value, 'base64') : undefined;
}

function corrupt(cause?: unknown): Error {
  return new Error('Kasanın anahtar dosyası bozuk.', cause === undefined ? undefined : { cause });
}
