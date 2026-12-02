import { expect } from 'vitest';
import { bufferSource } from '../../core/crypto/primitives';
import { bytesToBase64Url } from '../../core/encoding';

// Doğrulayıcının (authenticator) yanıtlarını sitenin göreceği gibi, uygulamanın kodlayıcısından bağımsız çözer: CBOR,
// authenticatorData, COSE anahtarı ve DER imza. Çekirdek, geçit ve gerçek tarayıcı testleri kullanır.

export type Cbor = number | string | Uint8Array | Cbor[] | Map<Cbor, Cbor>;

/** CTAP2'nin kullandığı kadarı: tam sayı, bayt dizisi, metin, dizi, sözlük. */
export function decodeCbor(bytes: Uint8Array): Cbor {
  let offset = 0;
  const length = (info: number): number => {
    if (info < 24) return info;
    const size = { 24: 1, 25: 2, 26: 4 }[info];
    if (!size) throw new Error(`CBOR uzunluğu desteklenmiyor: ${info}`);
    let value = 0;
    for (let index = 0; index < size; index++) value = value * 256 + bytes[offset++];
    return value;
  };
  const item = (): Cbor => {
    const head = bytes[offset++];
    const major = head >> 5;
    const value = length(head & 31);
    switch (major) {
      case 0:
        return value;
      case 1:
        return -1 - value;
      case 2:
        return bytes.slice(offset, (offset += value));
      case 3:
        return new TextDecoder().decode(bytes.slice(offset, (offset += value)));
      case 4:
        return Array.from({ length: value }, item);
      case 5: {
        const map = new Map<Cbor, Cbor>();
        for (let index = 0; index < value; index++) map.set(item(), item());
        return map;
      }
      default:
        throw new Error(`CBOR türü desteklenmiyor: ${major}`);
    }
  };
  const result = item();
  if (offset !== bytes.length) throw new Error('CBOR sonunda fazla bayt');
  return result;
}

export const sha256 = async (bytes: Uint8Array) => new Uint8Array(await crypto.subtle.digest('SHA-256', bufferSource(bytes)));
export const hex = (bytes: Uint8Array) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

/** authenticatorData: rpIdHash (32) ‖ bayraklar (1) ‖ sayaç (4) ‖ [AAGUID (16) ‖ kimlik uzunluğu (2) ‖ kimlik ‖ COSE anahtarı] */
export function parseAuthData(data: Uint8Array) {
  const flags = data[32];
  const counter = new DataView(data.buffer, data.byteOffset + 33, 4).getUint32(0);
  const result: { rpIdHash: Uint8Array; flags: number; counter: number; aaguid?: string; credentialId?: Uint8Array; cose?: Map<Cbor, Cbor> } = {
    rpIdHash: data.slice(0, 32),
    flags,
    counter,
  };
  if (flags & 0x40) {
    result.aaguid = hex(data.slice(37, 53));
    const idLength = (data[53] << 8) | data[54];
    result.credentialId = data.slice(55, 55 + idLength);
    result.cose = decodeCbor(data.slice(55 + idLength)) as Map<Cbor, Cbor>;
  } else {
    expect(data.length).toBe(37);
  }
  return result;
}

/** DER imza (SEQUENCE { INTEGER r, INTEGER s }) → WebCrypto'nun r ‖ s biçimi; kanonik olmayan DER reddedilir. */
export function derToRaw(der: Uint8Array): Uint8Array {
  expect(der[0]).toBe(0x30);
  expect(der[1]).toBe(der.length - 2);
  const raw = new Uint8Array(64);
  let offset = 2;
  for (const half of [0, 1]) {
    expect(der[offset]).toBe(0x02);
    const size = der[offset + 1];
    const value = der.slice(offset + 2, offset + 2 + size);
    // En kısa yazılış: baştaki 0 sadece işaret bitini korumak için
    if (value.length > 1) expect(value[0] === 0 && (value[1] & 0x80) === 0).toBe(false);
    expect(value[0] & 0x80).toBe(0);
    const trimmed = value[0] === 0 ? value.slice(1) : value;
    expect(trimmed.length).toBeLessThanOrEqual(32);
    raw.set(trimmed, half * 32 + 32 - trimmed.length);
    offset += 2 + size;
  }
  expect(offset).toBe(der.length);
  return raw;
}

export async function coseToKey(cose: Map<Cbor, Cbor>): Promise<CryptoKey> {
  expect(cose.get(1)).toBe(2); // EC2
  expect(cose.get(3)).toBe(-7); // ES256
  expect(cose.get(-1)).toBe(1); // P-256
  const jwk = { kty: 'EC', crv: 'P-256', x: bytesToBase64Url(cose.get(-2) as Uint8Array), y: bytesToBase64Url(cose.get(-3) as Uint8Array) };
  return crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, true, ['verify']);
}

export const verify = (key: CryptoKey, signature: Uint8Array, signed: Uint8Array) =>
  crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, bufferSource(derToRaw(signature)), bufferSource(signed));
