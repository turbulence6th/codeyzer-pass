/**
 * WebCrypto (crypto.subtle) üzerine ince sarmalayıcılar.
 * Tarayıcı, Capacitor WebView, Electron ve Node'da aynı şekilde çalışır; platforma özgü API kullanmaz.
 * Eğri: P-256 (WebCrypto, Android Keystore ve iOS Secure Enclave'in ortak desteklediği eğri).
 */

const subtle = (): SubtleCrypto => globalThis.crypto.subtle;

/**
 * WebCrypto'ya ve Blob'a giden baytlar. TypeScript 5.9'dan beri BufferSource yalnız ArrayBuffer üzerindeki görünümü kabul
 * eder, Uint8Array tipi ise SharedArrayBuffer'ı da kapsar. Uygulama paylaşılan bellek kullanmaz (WebCrypto da onu reddeder):
 * her Uint8Array bir ArrayBuffer üzerindedir, tip yalnızca daraltılır.
 */
export const bufferSource = (bytes: Uint8Array): Uint8Array<ArrayBuffer> => bytes as Uint8Array<ArrayBuffer>;
const b = bufferSource;

const ECDH_PARAMS: EcKeyImportParams = { name: 'ECDH', namedCurve: 'P-256' };
const ECDSA_PARAMS: EcKeyImportParams = { name: 'ECDSA', namedCurve: 'P-256' };
const ECDSA_SIGN_PARAMS: EcdsaParams = { name: 'ECDSA', hash: 'SHA-256' };
const HMAC_PARAMS: HmacImportParams = { name: 'HMAC', hash: 'SHA-256' };
const AES_KEY_BYTES = 32;
const AES_IV_BYTES = 12;

export interface AesGcmCiphertext {
  iv: Uint8Array;
  ciphertext: Uint8Array;
}

export const randomBytes = (length: number): Uint8Array<ArrayBuffer> =>
  globalThis.crypto.getRandomValues(new Uint8Array(length));

/** Ham 32 baytlık anahtarı dışa aktarılamaz AES-256-GCM anahtarına çevirir. */
export async function importAesKey(raw: Uint8Array): Promise<CryptoKey> {
  if (raw.length !== AES_KEY_BYTES) {
    throw new Error('AES anahtarı 32 bayt olmalı.');
  }
  return subtle().importKey('raw', b(raw), { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

/** iv verilmezse rastgeledir; verilmesi yalnız diller arası örneklerle sınamak içindir (sealedBox). */
export async function aesGcmEncrypt(
  key: CryptoKey,
  plaintext: Uint8Array,
  aad: Uint8Array,
  iv: Uint8Array = randomBytes(AES_IV_BYTES)
): Promise<AesGcmCiphertext> {
  const ciphertext = await subtle().encrypt({ name: 'AES-GCM', iv: b(iv), additionalData: b(aad) }, key, b(plaintext));
  return { iv, ciphertext: new Uint8Array(ciphertext) };
}

/** Anahtar yanlışsa, AAD uyuşmuyorsa veya veri değiştirilmişse hata fırlatır. */
export async function aesGcmDecrypt(key: CryptoKey, { iv, ciphertext }: AesGcmCiphertext, aad: Uint8Array): Promise<Uint8Array> {
  const plaintext = await subtle().decrypt({ name: 'AES-GCM', iv: b(iv), additionalData: b(aad) }, key, b(ciphertext));
  return new Uint8Array(plaintext);
}

/**
 * AES-GCM şifreli metninin ilk bloğunu (16 bayt) etiketi denetlemeden açar: GCM'nin şifrelemesi AES-CTR'dir, 96 bitlik
 * IV'de sayaç IV || 2'den başlar. Yalnız anahtarın doğru olup olmadığını ucuzca kestirmek içindir: dönen baytlar
 * doğrulanmamıştır, düz metne güvenmek için aesGcmDecrypt gerekir.
 */
export async function aesGcmPeekFirstBlock(raw: Uint8Array, { iv, ciphertext }: AesGcmCiphertext): Promise<Uint8Array> {
  if (raw.length !== AES_KEY_BYTES || iv.length !== AES_IV_BYTES) {
    throw new Error('AES anahtarı 32, IV 12 bayt olmalı.');
  }
  const key = await subtle().importKey('raw', b(raw), { name: 'AES-CTR' }, false, ['decrypt']);
  const counter = new Uint8Array(16);
  counter.set(iv);
  counter[15] = 2;
  return new Uint8Array(await subtle().decrypt({ name: 'AES-CTR', counter, length: 32 }, key, b(ciphertext.subarray(0, 16))));
}

/** Özel anahtar, platform katmanında bir kez sarılıp saklanabilsin diye dışa aktarılabilir üretilir. */
export const generateEcdhKeyPair = (): Promise<CryptoKeyPair> =>
  subtle().generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);

export const generateEcdsaKeyPair = (): Promise<CryptoKeyPair> =>
  subtle().generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);

/** Açık anahtarı ham (sıkıştırılmamış, 65 bayt) biçimde dışa aktarır. */
export async function exportPublicKey(key: CryptoKey): Promise<Uint8Array> {
  return new Uint8Array(await subtle().exportKey('raw', key));
}

export const exportPrivateKeyJwk = (key: CryptoKey): Promise<JsonWebKey> => subtle().exportKey('jwk', key);

/** Eğri üzerinde olmayan noktaları reddeder. */
export const importEcdhPublicKey = (raw: Uint8Array): Promise<CryptoKey> =>
  subtle().importKey('raw', b(raw), ECDH_PARAMS, true, []);

export const importEcdsaPublicKey = (raw: Uint8Array): Promise<CryptoKey> =>
  subtle().importKey('raw', b(raw), ECDSA_PARAMS, true, ['verify']);

/** Özel anahtarı bellekte dışa aktarılamaz olarak geri yükler. */
export const importEcdhPrivateKeyJwk = (jwk: JsonWebKey): Promise<CryptoKey> =>
  subtle().importKey('jwk', jwk, ECDH_PARAMS, false, ['deriveBits']);

export const importEcdsaPrivateKeyJwk = (jwk: JsonWebKey): Promise<CryptoKey> =>
  subtle().importKey('jwk', jwk, ECDSA_PARAMS, false, ['sign']);

/** ECDH ile 32 baytlık ortak sır türetir. */
export async function deriveSharedSecret(privateKey: CryptoKey, publicKey: CryptoKey): Promise<Uint8Array> {
  return new Uint8Array(await subtle().deriveBits({ name: 'ECDH', public: publicKey }, privateKey, 256));
}

export async function hkdfSha256(ikm: Uint8Array, salt: Uint8Array, info: Uint8Array, length: number): Promise<Uint8Array> {
  const key = await subtle().importKey('raw', b(ikm), 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await subtle().deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: b(salt), info: b(info) }, key, length * 8));
}

/** Paroladan anahtar (PBKDF2-HMAC-SHA-256): düşük entropili girdi için yavaş türetme. */
export async function pbkdf2Sha256(password: Uint8Array, salt: Uint8Array, iterations: number, length: number): Promise<Uint8Array> {
  const key = await subtle().importKey('raw', b(password), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await subtle().deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: b(salt), iterations }, key, length * 8));
}

export async function hmacSha256(key: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const hmacKey = await subtle().importKey('raw', b(key), HMAC_PARAMS, false, ['sign']);
  return new Uint8Array(await subtle().sign('HMAC', hmacKey, b(data)));
}

/**
 * HKDF-SHA256 ile türeyen, dışa aktarılamaz HMAC-SHA256 anahtarı: türeyen baytlar JavaScript'e hiç gelmez (yerel iz,
 * LocalFingerprint).
 */
export async function deriveHmacKey(ikm: Uint8Array, salt: Uint8Array, info: Uint8Array): Promise<CryptoKey> {
  const base = await subtle().importKey('raw', b(ikm), 'HKDF', false, ['deriveKey']);
  return subtle().deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: b(salt), info: b(info) }, base, { ...HMAC_PARAMS, length: 256 }, false, ['sign']);
}

export async function hmacSign(key: CryptoKey, data: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await subtle().sign('HMAC', key, b(data)));
}

/** Sabit zamanlı HMAC doğrulaması. */
export async function hmacSha256Verify(key: Uint8Array, mac: Uint8Array, data: Uint8Array): Promise<boolean> {
  const hmacKey = await subtle().importKey('raw', b(key), HMAC_PARAMS, false, ['verify']);
  return subtle().verify('HMAC', hmacKey, b(mac), b(data));
}

/** ECDSA P-256 / SHA-256 imzası; IEEE P1363 (r || s, 64 bayt) biçiminde. */
export async function sign(privateKey: CryptoKey, data: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await subtle().sign(ECDSA_SIGN_PARAMS, privateKey, b(data)));
}

export const verify = (publicKey: CryptoKey, signature: Uint8Array, data: Uint8Array): Promise<boolean> =>
  subtle().verify(ECDSA_SIGN_PARAMS, publicKey, b(signature), b(data));

export async function sha256(data: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await subtle().digest('SHA-256', b(data)));
}
