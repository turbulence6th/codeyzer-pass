import { aesGcmDecrypt, aesGcmEncrypt, deriveSharedSecret, exportPublicKey, generateEcdhKeyPair, hkdfSha256, importAesKey, importEcdhPublicKey } from './primitives';
import { base64UrlToBytes, bytesToBase64Url, canonicalJson, concatBytes, utf8ToBytes } from '../encoding';
import { EnvelopeError } from '../errors';

const IV_BYTES = 12;
const TAG_BYTES = 16;
const KEY_BYTES = 32;
const EMPTY_SALT = new Uint8Array(0);

/** Mühürlü kutu: geçici ECDH açık anahtarı (ham, base64url) ve iv'li şifreli metin (base64url). */
export interface SealedBox {
  epk: string;
  ct: string;
}

/** Kutuyu açan: bu cihazın ECDH anahtarı (DeviceIdentity). */
export interface BoxRecipient {
  readonly publicInfo: { readonly ecdhPublicKey: string };
  deriveSharedSecret(peerEcdhPublicKey: string): Promise<Uint8Array>;
}

/** Sınamada örnekle aynı mühürü üretmek için sabit geçici anahtar ve iv; üretimde verilmez. */
export interface SealOptions {
  ephemeral?: CryptoKeyPair;
  iv?: Uint8Array;
}

/**
 * Anonim mühür: içerik yalnız alıcının ECDH anahtarıyla açılır, gönderen doğrulanmaz (zarftan farkı, envelope.ts). Android
 * servisi otomatik doldurmada kaydedilen parolayı kasa kilitliyken bununla bu cihazın kendi açık anahtarına mühürler
 * (autofill/SaveSeal.kt), çekirdek kasa açılınca açar: bekleyen parola kilit açılmadan okunamaz (ANDROID_UYGULAMASI.md
 * 14.2). Biçim diller arası örneklerle sabitlenmiştir (test-verileri/otomatik-doldurma-kaydi/muhur.json):
 *   es = ECDH(geçici, alıcı); anahtar = HKDF-SHA256(es, boş tuz, [bağlam, epk, alıcı], 32 bayt)
 *   ct = iv(12) || AES-256-GCM(anahtar, iv, içerik, aad = [bağlam, epk])   (bağlam dizileri canonicalJson, UTF-8)
 * Bağlam mühürün amacıdır: başka amaçla mühürlenmiş kutu burada açılmaz.
 */
export async function sealBox(recipientEcdhPublicKey: string, plaintext: Uint8Array, context: string, options: SealOptions = {}): Promise<SealedBox> {
  const ephemeral = options.ephemeral ?? (await generateEcdhKeyPair());
  const epk = bytesToBase64Url(await exportPublicKey(ephemeral.publicKey));
  const es = await deriveSharedSecret(ephemeral.privateKey, await importEcdhPublicKey(base64UrlToBytes(recipientEcdhPublicKey)));
  const key = await boxKey(es, context, epk, recipientEcdhPublicKey);
  const { iv, ciphertext } = await aesGcmEncrypt(key, plaintext, additionalData(context, epk), options.iv);
  return { epk, ct: bytesToBase64Url(concatBytes(iv, ciphertext)) };
}

/** Kutuyu açar; anahtar, bağlam ya da içerik tutmazsa EnvelopeError. */
export async function openBox(recipient: BoxRecipient, box: SealedBox, context: string): Promise<Uint8Array> {
  try {
    const packed = base64UrlToBytes(box.ct);
    if (packed.length < IV_BYTES + TAG_BYTES) throw new Error('kısa');
    const es = await recipient.deriveSharedSecret(box.epk);
    const key = await boxKey(es, context, box.epk, recipient.publicInfo.ecdhPublicKey);
    return await aesGcmDecrypt(key, { iv: packed.subarray(0, IV_BYTES), ciphertext: packed.subarray(IV_BYTES) }, additionalData(context, box.epk));
  } catch {
    throw new EnvelopeError('Mühürlü kutu açılamadı.');
  }
}

async function boxKey(es: Uint8Array, context: string, epk: string, recipient: string): Promise<CryptoKey> {
  return importAesKey(await hkdfSha256(es, EMPTY_SALT, utf8ToBytes(canonicalJson([context, epk, recipient])), KEY_BYTES));
}

const additionalData = (context: string, epk: string): Uint8Array => utf8ToBytes(canonicalJson([context, epk]));
