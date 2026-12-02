// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  chooseDsaBackend,
  deriveDsaSeed,
  DSA_PUBLIC_KEY_BYTES,
  DSA_SEED_BYTES,
  DSA_SIGNATURE_BYTES,
  dsaPublicKey,
  dsaSign,
  dsaSupported,
  dsaVerify,
  importDsaPrivateKey,
  webCryptoDsa,
} from '@/core/crypto/dsa';
import { base64UrlToBytes, bytesToBase64Url, utf8ToBytes } from '@/core/encoding';
import { randomBytes } from '@/core/crypto/primitives';
import { DsaUnavailableError } from '@/core/errors';
import { testVerisi } from '../testVerisi';
import { desteksizDsa, yerelDsa } from './dsaTestHelpers';

// ML-DSA-65 (FIPS 204; KARMA_MUHUR.md 3.14): WebCrypto, yoksa platformun yerel kütüphanesi (iPhone'da CryptoKit). Ortak
// örnekler test-verileri/ml-dsa/'da (TEST_STRATEJISI.md 9.5): node:crypto'nun ve CryptoKit'in ürettikleri.

interface Ornekler {
  anahtar: { seed: string; publicKey: string };
  tohum: { kasaAnahtari: string; deviceId: string; seed: string; publicKey: string };
  imza: { publicKey: string; message: string; signature: string };
}
interface CryptoKitOrnegi {
  seed: string;
  publicKey: string;
  message: string;
  signature: string;
}

const ornekler = testVerisi<Ornekler>('ml-dsa/ornekler.json');
const cryptoKit = testVerisi<CryptoKitOrnegi>('ml-dsa/cryptokit.json');
const bayt = base64UrlToBytes;

describe('ML-DSA-65 arka uçları', () => {
  it('seçim: WebCrypto önce; desteklemiyorsa platformunki; ikisi de çalışmıyorsa yok', async () => {
    const yerel = yerelDsa();
    expect(await chooseDsaBackend(yerel)).toBe(webCryptoDsa);
    expect(await chooseDsaBackend(yerel, desteksizDsa())).toBe(yerel);
    expect(await chooseDsaBackend(undefined, desteksizDsa())).toBeUndefined();
    // iOS 26'dan eski iPhone: eklenti de desteklemiyor
    expect(await chooseDsaBackend(desteksizDsa(), desteksizDsa())).toBeUndefined();
    expect(await dsaSupported(desteksizDsa())).toBe(false);
    expect(await dsaSupported(webCryptoDsa)).toBe(true);
  });

  it('tohumdan aynı açık anahtar çıkmalı: WebCrypto, platformun arka ucu ve ortak örnek', async () => {
    const seed = bayt(ornekler.anahtar.seed);
    expect(seed).toHaveLength(DSA_SEED_BYTES);
    expect(bytesToBase64Url(await dsaPublicKey(seed))).toBe(ornekler.anahtar.publicKey);
    expect(bytesToBase64Url(await dsaPublicKey(seed, yerelDsa()))).toBe(ornekler.anahtar.publicKey);
    expect(await dsaPublicKey(seed)).toHaveLength(DSA_PUBLIC_KEY_BYTES);
  });

  it("CryptoKit'in tohumundan WebCrypto aynı açık anahtarı çıkarmalı ve imzasını doğrulamalı (WebKit desteği gelince anahtar değişmez)", async () => {
    expect(bytesToBase64Url(await dsaPublicKey(bayt(cryptoKit.seed)))).toBe(cryptoKit.publicKey);
    expect(await dsaVerify(bayt(cryptoKit.publicKey), bayt(cryptoKit.signature), utf8ToBytes(cryptoKit.message))).toBe(true);
    expect(await dsaVerify(bayt(cryptoKit.publicKey), bayt(cryptoKit.signature), utf8ToBytes(cryptoKit.message + '.'))).toBe(false);
  });

  it("node:crypto'nun imzası doğrulanmalı; başka mesajda, başka anahtarla ya da değişen imzayla doğrulanmamalı", async () => {
    const { publicKey, message, signature } = ornekler.imza;
    expect(bayt(signature)).toHaveLength(DSA_SIGNATURE_BYTES);
    expect(await dsaVerify(bayt(publicKey), bayt(signature), utf8ToBytes(message))).toBe(true);
    expect(await dsaVerify(bayt(publicKey), bayt(signature), utf8ToBytes(message.toUpperCase()))).toBe(false);
    expect(await dsaVerify(bayt(cryptoKit.publicKey), bayt(signature), utf8ToBytes(message))).toBe(false);
    const degisik = bayt(signature);
    degisik[100] ^= 0x01;
    expect(await dsaVerify(bayt(publicKey), degisik, utf8ToBytes(message))).toBe(false);
  });

  it('imzalayıp doğrulamalı: yerel arka ucun imzasını WebCrypto, WebCrypto\'nunkini yerel arka uç doğrular', async () => {
    const seed = randomBytes(DSA_SEED_BYTES);
    const yerel = yerelDsa();
    const acik = await dsaPublicKey(seed);
    const mesaj = utf8ToBytes('cihaz listesi işlemi');
    const yereldenImza = await dsaSign(await importDsaPrivateKey(seed, acik, yerel), mesaj);
    const webdenImza = await dsaSign(await importDsaPrivateKey(seed, acik), mesaj);

    expect(yereldenImza).toHaveLength(DSA_SIGNATURE_BYTES);
    expect(yerel.sayac.imza).toBe(1);
    expect(await dsaVerify(acik, yereldenImza, mesaj)).toBe(true);
    expect(await dsaVerify(acik, webdenImza, mesaj, yerel)).toBe(true);
    expect(yerel.sayac.dogrulama).toBe(1);
  });

  it('yanlış boyutlu girdi doğrulanmamalı (hata yerine hayır); arka ucun yanlış boyutlu sonucu kabul edilmemeli', async () => {
    const { publicKey, message, signature } = ornekler.imza;
    const mesaj = utf8ToBytes(message);
    expect(await dsaVerify(bayt(publicKey), bayt(signature).subarray(0, 100), mesaj)).toBe(false);
    expect(await dsaVerify(bayt(publicKey), new Uint8Array(0), mesaj)).toBe(false);
    expect(await dsaVerify(bayt(publicKey).subarray(1), bayt(signature), mesaj)).toBe(false);
    // Arka ucun hatası geçersiz imza değildir (köprü bir kez hata verdi): ayrı hata, çağıran işi iptal eder
    await expect(dsaVerify(bayt(publicKey), bayt(signature), mesaj, desteksizDsa())).rejects.toThrow(DsaUnavailableError);

    await expect(dsaPublicKey(new Uint8Array(31))).rejects.toThrow();
    const kisaAcik = { ...webCryptoDsa, publicKey: async () => new Uint8Array(10) };
    await expect(dsaPublicKey(randomBytes(32), kisaAcik)).rejects.toThrow();
    expect(await dsaSupported(kisaAcik)).toBe(false);
    const kisaImza = {
      ...webCryptoDsa,
      importPrivateKey: async () => ({ sign: async () => new Uint8Array(5) }),
    };
    const seed = randomBytes(32);
    await expect(dsaSign(await importDsaPrivateKey(seed, await dsaPublicKey(seed), kisaImza), mesaj)).rejects.toThrow();
    expect(await dsaSupported(kisaImza)).toBe(false);
  });

  it('tohum kasa anahtarından türetilmeli: ortak örnekle aynı, aynı girdiyle hep aynı, başka anahtar ya da cihazda başka', async () => {
    const { kasaAnahtari, deviceId, seed, publicKey } = ornekler.tohum;
    const turetilen = await deriveDsaSeed(bayt(kasaAnahtari), deviceId);

    expect(bytesToBase64Url(turetilen)).toBe(seed);
    expect(turetilen).toHaveLength(DSA_SEED_BYTES);
    expect(bytesToBase64Url(await dsaPublicKey(turetilen))).toBe(publicKey);
    expect(await deriveDsaSeed(bayt(kasaAnahtari), deviceId)).toEqual(turetilen);
    expect(await deriveDsaSeed(randomBytes(32), deviceId)).not.toEqual(turetilen);
    expect(await deriveDsaSeed(bayt(kasaAnahtari), 'AAAAAAAAAAAAAAAAAAAAAA')).not.toEqual(turetilen);
    await expect(deriveDsaSeed(new Uint8Array(16), deviceId)).rejects.toThrow();
  });
});
