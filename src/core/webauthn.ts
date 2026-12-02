import type { PasskeyData } from '../types/Parola';
import { base64UrlToBytes, bytesToBase64Url, concatBytes, hexToBytes, utf8ToBytes } from './encoding';

/**
 * Geçiş anahtarı doğrulayıcısı (WebAuthn, ES256): anahtar üretme, kayıt yanıtı ("none" tasdikli) ve giriş imzası.
 * iPhone'un otomatik doldurma uzantısındakinin (apple/Sources/CodeyzerKasa/Passkey.swift) karşılığı; masaüstünün sistem
 * sağlayıcıları (Windows 11'in geçiş anahtarı eklentisi, bekleyen iş: AGENTS.md 13) içindir: imza sistemin verdiği
 * istemci verisi özetinin (CTAP clientDataHash) üzerine atılır. Biçimler birebir aynıdır: bir cihazda oluşturulan anahtar
 * kayıtla eşitlenir ve diğerinde kullanılır. İmza sayacı hep 0; anahtar eşitlendiği için yedeklenebilir ve yedekli işaretlenir (BE, BS). UV bayrağı
 * kullanıcı o istekte gerçekten doğrulandıysa konur.
 */

/** Codeyzer Pass'in AAGUID'i (Passkey.swift ile aynı). */
export const CODEYZER_AAGUID = 'fc8377e4-7aeb-4be5-88bf-818eb258d1c3';
/** COSE ES256 (ECDSA P-256, SHA-256): tek desteklenen algoritma. */
export const ES256 = -7;

const FLAG = { userPresent: 0x01, userVerified: 0x04, backupEligible: 0x08, backedUp: 0x10, attestedData: 0x40 } as const;
const ALGORITHM = { name: 'ECDSA', namedCurve: 'P-256' } as const;

export interface PasskeyRegistration {
  /** Kasaya yazılacak anahtar (özel anahtar PKCS#8). */
  passkey: PasskeyData;
  credentialId: Uint8Array;
  authenticatorData: Uint8Array;
  /** { fmt: "none", attStmt: {}, authData } */
  attestationObject: Uint8Array;
  /** Açık anahtar, SPKI (DER): tarayıcının getPublicKey() cevabı. */
  publicKey: Uint8Array;
}

export interface PasskeyAssertion {
  authenticatorData: Uint8Array;
  /** ECDSA imzası (DER). */
  signature: Uint8Array;
}

export async function createPasskey(input: {
  rpId: string;
  userHandle: Uint8Array;
  userName: string;
  userVerified: boolean;
  now?: number;
}): Promise<PasskeyRegistration> {
  const pair = (await crypto.subtle.generateKey(ALGORITHM, true, ['sign', 'verify'])) as CryptoKeyPair;
  const credentialId = crypto.getRandomValues(new Uint8Array(16));
  const point = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const attested = concatBytes(hexToBytes(CODEYZER_AAGUID.replace(/-/g, '')), bigEndian16(credentialId.length), credentialId, coseKey(point));
  const flags = FLAG.userPresent | FLAG.backupEligible | FLAG.backedUp | FLAG.attestedData | (input.userVerified ? FLAG.userVerified : 0);
  const authenticatorData = concatBytes(await authenticatorPrefix(input.rpId, flags), attested);
  const attestationObject = cborMap([
    [cborText('fmt'), cborText('none')],
    [cborText('attStmt'), cborMap([])],
    [cborText('authData'), cborBytes(authenticatorData)],
  ]);
  return {
    passkey: {
      credentialId: bytesToBase64Url(credentialId),
      rpId: input.rpId,
      userHandle: bytesToBase64Url(input.userHandle),
      userName: input.userName,
      privateKey: bytesToBase64Url(new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey))),
      createdAt: Math.round(input.now ?? Date.now()),
    },
    credentialId,
    authenticatorData,
    attestationObject,
    publicKey: new Uint8Array(await crypto.subtle.exportKey('spki', pair.publicKey)),
  };
}

/** Giriş: imza authenticatorData ‖ clientDataHash üzerinedir. */
export async function signPasskey(passkey: PasskeyData, clientDataHash: Uint8Array, options: { userVerified: boolean }): Promise<PasskeyAssertion> {
  const key = await crypto.subtle.importKey('pkcs8', base64UrlToBytes(passkey.privateKey), ALGORITHM, false, ['sign']);
  const flags = FLAG.userPresent | FLAG.backupEligible | FLAG.backedUp | (options.userVerified ? FLAG.userVerified : 0);
  const authenticatorData = await authenticatorPrefix(passkey.rpId, flags);
  const raw = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, concatBytes(authenticatorData, clientDataHash)));
  return { authenticatorData, signature: ecdsaRawToDer(raw) };
}

/** WebCrypto'nun r ‖ s imzası → DER (SEQUENCE { INTEGER r, INTEGER s }), en kısa yazılışla. */
export function ecdsaRawToDer(raw: Uint8Array): Uint8Array {
  const integer = (bytes: Uint8Array) => {
    let start = 0;
    while (start < bytes.length - 1 && bytes[start] === 0) start++;
    const value = bytes.slice(start);
    const body = value[0] & 0x80 ? concatBytes(new Uint8Array([0]), value) : value;
    return concatBytes(new Uint8Array([0x02, body.length]), body);
  };
  const body = concatBytes(integer(raw.slice(0, 32)), integer(raw.slice(32, 64)));
  return concatBytes(new Uint8Array([0x30, body.length]), body);
}

/** rpIdHash (SHA-256) ‖ bayraklar ‖ imza sayacı (4 bayt, hep 0). */
async function authenticatorPrefix(rpId: string, flags: number): Promise<Uint8Array> {
  const rpIdHash = new Uint8Array(await crypto.subtle.digest('SHA-256', utf8ToBytes(rpId)));
  return concatBytes(rpIdHash, new Uint8Array([flags, 0, 0, 0, 0]));
}

/** COSE_Key (EC2, P-256, ES256); anahtarlar CTAP2'nin kanonik sırasıyla: 1, 3, -1, -2, -3. */
function coseKey(point: Uint8Array): Uint8Array {
  return cborMap([
    [cborInt(1), cborInt(2)],
    [cborInt(3), cborInt(ES256)],
    [cborInt(-1), cborInt(1)],
    [cborInt(-2), cborBytes(point.slice(1, 33))],
    [cborInt(-3), cborBytes(point.slice(33, 65))],
  ]);
}

const bigEndian16 = (value: number) => new Uint8Array([(value >> 8) & 0xff, value & 0xff]);

// CBOR: CTAP2'nin kullandığı kadarı (tam sayı, bayt dizisi, metin, sözlük; kanonik sıra çağıranın işi)
function cborHead(major: number, value: number): Uint8Array {
  const type = major << 5;
  if (value < 24) return new Uint8Array([type | value]);
  if (value < 0x100) return new Uint8Array([type | 24, value]);
  if (value < 0x10000) return new Uint8Array([type | 25, value >> 8, value & 0xff]);
  return new Uint8Array([type | 26, (value >>> 24) & 0xff, (value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff]);
}
const cborInt = (value: number) => (value >= 0 ? cborHead(0, value) : cborHead(1, -1 - value));
const cborBytes = (bytes: Uint8Array) => concatBytes(cborHead(2, bytes.length), bytes);
const cborText = (text: string) => {
  const bytes = utf8ToBytes(text);
  return concatBytes(cborHead(3, bytes.length), bytes);
};
const cborMap = (pairs: Array<[Uint8Array, Uint8Array]>) => concatBytes(cborHead(5, pairs.length), ...pairs.flat());
