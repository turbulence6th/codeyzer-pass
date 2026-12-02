// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { DeviceIdentity } from '../../core/crypto/DeviceIdentity';
import { openBox, sealBox, type SealedBox } from '../../core/crypto/sealedBox';
import { base64UrlToBytes, bytesToBase64Url, bytesToUtf8, utf8ToBytes } from '../../core/encoding';
import { testVerisi } from '../testVerisi';

/**
 * Bekleyen kayıt mührü: Android servisi (SaveSeal.kt) mühürler, çekirdek açar. İki taraf da aynı örneklere uyar
 * (test-verileri/otomatik-doldurma-kaydi/muhur.json; örnekler node:crypto ile, iki gerçeklemeden bağımsız üretildi).
 */
interface SealVectors {
  context: string;
  recipient: { publicKey: string; privateKeyJwk: JsonWebKey };
  cases: Array<{ name: string; plaintext: string; ephemeral: { privateKey: string; publicKey: string }; iv: string; sealed: SealedBox }>;
  invalid: Array<{ name: string; sealed: SealedBox }>;
}

const vectors = testVerisi<SealVectors>('otomatik-doldurma-kaydi/muhur.json');

/** Gerçek cihaz kimliği, ECDH anahtarı örneğin alıcısı. */
async function recipient(): Promise<DeviceIdentity> {
  const { exported } = await DeviceIdentity.create('Alıcı', 'android');
  return DeviceIdentity.restore({ ...exported, ecdhPublicKey: vectors.recipient.publicKey, ecdhPrivateKey: vectors.recipient.privateKeyJwk });
}

/** Örneğin geçici anahtarı (gizli sayı ve ham açık anahtar) WebCrypto anahtar çiftine. */
async function ephemeralOf(example: SealVectors['cases'][number]): Promise<CryptoKeyPair> {
  const raw = base64UrlToBytes(example.ephemeral.publicKey);
  const jwk = { kty: 'EC', crv: 'P-256', x: bytesToBase64Url(raw.subarray(1, 33)), y: bytesToBase64Url(raw.subarray(33)), d: example.ephemeral.privateKey };
  const params = { name: 'ECDH', namedCurve: 'P-256' };
  return {
    privateKey: await crypto.subtle.importKey('jwk', jwk, params, false, ['deriveBits']),
    publicKey: await crypto.subtle.importKey('raw', raw, params, true, []),
  };
}

describe('bekleyen kayıt mührü (ortak örnekler)', () => {
  it.each(vectors.cases)('açar: $name', async (example) => {
    const opened = await openBox(await recipient(), example.sealed, vectors.context);
    expect(bytesToUtf8(opened)).toBe(example.plaintext);
  });

  it.each(vectors.cases)('aynı geçici anahtar ve iv ile birebir aynı mühürü üretir: $name', async (example) => {
    const sealed = await sealBox(vectors.recipient.publicKey, utf8ToBytes(example.plaintext), vectors.context, {
      ephemeral: await ephemeralOf(example),
      iv: base64UrlToBytes(example.iv),
    });
    expect(sealed).toEqual(example.sealed);
  });

  it.each(vectors.invalid)('reddeder: $name', async (example) => {
    await expect(openBox(await recipient(), example.sealed, vectors.context)).rejects.toThrow();
  });

  it('başka bağlamın mührünü açmaz', async () => {
    await expect(openBox(await recipient(), vectors.cases[0]!.sealed, 'baska-baglam')).rejects.toThrow();
  });

  it('rastgele geçici anahtarla mühürlediğini açar; her mühür ayrı', async () => {
    const identity = await recipient();
    const plaintext = utf8ToBytes('{"kind":"giris"}');
    const first = await sealBox(identity.publicInfo.ecdhPublicKey, plaintext, vectors.context);
    const second = await sealBox(identity.publicInfo.ecdhPublicKey, plaintext, vectors.context);
    expect(first.epk).not.toBe(second.epk);
    expect(bytesToUtf8(await openBox(identity, first, vectors.context))).toBe('{"kind":"giris"}');
  });
});
