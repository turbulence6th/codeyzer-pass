// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { ML_DSA_87 } from '@/core/crypto/algorithms';
import {
  chooseDsaBackend,
  deriveSignatureSeed,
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
import { ED25519_TEST, ed25519Backend } from './sahteAlgoritmalar';

// İmza algoritmaları (bugün ML-DSA-87, FIPS 204; KARMA_MUHUR.md 3.14): algoritma başına WebCrypto, yoksa platformun yerel
// kütüphanesi (iPhone'da CryptoKit). Ortak örnekler test-verileri/ml-dsa/'da (TEST_STRATEJISI.md 9.5): node:crypto'nun ve
// CryptoKit'in ürettikleri.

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
const DSA = ML_DSA_87;
const web = webCryptoDsa(DSA.id);

describe('ML-DSA-87 arka uçları', () => {
  it('seçim: WebCrypto önce; desteklemiyorsa platformunki; ikisi de çalışmıyorsa yok', async () => {
    const yerel = yerelDsa();
    expect(await chooseDsaBackend(DSA, yerel)).toBe(web);
    expect(await chooseDsaBackend(DSA, yerel, desteksizDsa())).toBe(yerel);
    expect(await chooseDsaBackend(DSA, undefined, desteksizDsa())).toBeUndefined();
    // iOS 26'dan eski iPhone: eklenti de desteklemiyor
    expect(await chooseDsaBackend(DSA, desteksizDsa(), desteksizDsa())).toBeUndefined();
    expect(await dsaSupported(DSA, desteksizDsa())).toBe(false);
    expect(await dsaSupported(DSA, web)).toBe(true);
  });

  it('WebCrypto arka ucu algoritma adıyla seçilir: aynı adla aynı nesne, motorun bilmediği adla desteklenmez', async () => {
    expect(webCryptoDsa(DSA.id)).toBe(web);
    expect(await dsaSupported(ED25519_TEST)).toBe(false);
    expect(await dsaSupported(ED25519_TEST, ed25519Backend)).toBe(true);
    // Başka algoritmanın boyutları bu algoritmada geçmez
    expect(await dsaSupported(DSA, ed25519Backend)).toBe(false);
  });

  it('tohumdan aynı açık anahtar çıkmalı: WebCrypto, platformun arka ucu ve ortak örnek', async () => {
    const seed = bayt(ornekler.anahtar.seed);
    expect(seed).toHaveLength(DSA.seedBytes);
    expect(bytesToBase64Url(await dsaPublicKey(DSA, seed))).toBe(ornekler.anahtar.publicKey);
    expect(bytesToBase64Url(await dsaPublicKey(DSA, seed, yerelDsa()))).toBe(ornekler.anahtar.publicKey);
    expect(await dsaPublicKey(DSA, seed)).toHaveLength(DSA.publicKeyBytes);
  });

  it("CryptoKit'in tohumundan WebCrypto aynı açık anahtarı çıkarmalı ve imzasını doğrulamalı (WebKit desteği gelince anahtar değişmez)", async () => {
    expect(bytesToBase64Url(await dsaPublicKey(DSA, bayt(cryptoKit.seed)))).toBe(cryptoKit.publicKey);
    expect(await dsaVerify(DSA, bayt(cryptoKit.publicKey), bayt(cryptoKit.signature), utf8ToBytes(cryptoKit.message))).toBe(true);
    expect(await dsaVerify(DSA, bayt(cryptoKit.publicKey), bayt(cryptoKit.signature), utf8ToBytes(cryptoKit.message + '.'))).toBe(false);
  });

  it("node:crypto'nun imzası doğrulanmalı; başka mesajda, başka anahtarla ya da değişen imzayla doğrulanmamalı", async () => {
    const { publicKey, message, signature } = ornekler.imza;
    expect(bayt(signature)).toHaveLength(DSA.signatureBytes);
    expect(await dsaVerify(DSA, bayt(publicKey), bayt(signature), utf8ToBytes(message))).toBe(true);
    expect(await dsaVerify(DSA, bayt(publicKey), bayt(signature), utf8ToBytes(message.toUpperCase()))).toBe(false);
    expect(await dsaVerify(DSA, bayt(cryptoKit.publicKey), bayt(signature), utf8ToBytes(message))).toBe(false);
    const degisik = bayt(signature);
    degisik[100] ^= 0x01;
    expect(await dsaVerify(DSA, bayt(publicKey), degisik, utf8ToBytes(message))).toBe(false);
  });

  it('imzalayıp doğrulamalı: yerel arka ucun imzasını WebCrypto, WebCrypto\'nunkini yerel arka uç doğrular', async () => {
    const seed = randomBytes(DSA.seedBytes);
    const yerel = yerelDsa();
    const acik = await dsaPublicKey(DSA, seed);
    const mesaj = utf8ToBytes('cihaz listesi işlemi');
    const yereldenImza = await dsaSign(DSA, await importDsaPrivateKey(DSA, seed, acik, yerel), mesaj);
    const webdenImza = await dsaSign(DSA, await importDsaPrivateKey(DSA, seed, acik), mesaj);

    expect(yereldenImza).toHaveLength(DSA.signatureBytes);
    expect(yerel.sayac.imza).toBe(1);
    expect(await dsaVerify(DSA, acik, yereldenImza, mesaj)).toBe(true);
    expect(await dsaVerify(DSA, acik, webdenImza, mesaj, yerel)).toBe(true);
    expect(yerel.sayac.dogrulama).toBe(1);
  });

  it('yanlış boyutlu girdi doğrulanmamalı (hata yerine hayır); arka ucun yanlış boyutlu sonucu kabul edilmemeli', async () => {
    const { publicKey, message, signature } = ornekler.imza;
    const mesaj = utf8ToBytes(message);
    expect(await dsaVerify(DSA, bayt(publicKey), bayt(signature).subarray(0, 100), mesaj)).toBe(false);
    expect(await dsaVerify(DSA, bayt(publicKey), new Uint8Array(0), mesaj)).toBe(false);
    expect(await dsaVerify(DSA, bayt(publicKey).subarray(1), bayt(signature), mesaj)).toBe(false);
    // Arka ucun hatası geçersiz imza değildir (köprü bir kez hata verdi): ayrı hata, çağıran işi iptal eder
    await expect(dsaVerify(DSA, bayt(publicKey), bayt(signature), mesaj, desteksizDsa())).rejects.toThrow(DsaUnavailableError);

    await expect(dsaPublicKey(DSA, new Uint8Array(31))).rejects.toThrow();
    const kisaAcik = { ...web, publicKey: async () => new Uint8Array(10) };
    await expect(dsaPublicKey(DSA, randomBytes(32), kisaAcik)).rejects.toThrow();
    expect(await dsaSupported(DSA, kisaAcik)).toBe(false);
    const kisaImza = {
      ...web,
      importPrivateKey: async () => ({ sign: async () => new Uint8Array(5) }),
    };
    const seed = randomBytes(32);
    await expect(dsaSign(DSA, await importDsaPrivateKey(DSA, seed, await dsaPublicKey(DSA, seed), kisaImza), mesaj)).rejects.toThrow();
    expect(await dsaSupported(DSA, kisaImza)).toBe(false);
  });

  it('tohum kasa anahtarından türetilmeli: ortak örnekle aynı, aynı girdiyle hep aynı, başka anahtar, cihaz ya da algoritmada başka', async () => {
    const { kasaAnahtari, deviceId, seed, publicKey } = ornekler.tohum;
    const turetilen = await deriveSignatureSeed(bayt(kasaAnahtari), DSA, deviceId);

    expect(bytesToBase64Url(turetilen)).toBe(seed);
    expect(turetilen).toHaveLength(DSA.seedBytes);
    expect(bytesToBase64Url(await dsaPublicKey(DSA, turetilen))).toBe(publicKey);
    expect(await deriveSignatureSeed(bayt(kasaAnahtari), DSA, deviceId)).toEqual(turetilen);
    expect(await deriveSignatureSeed(randomBytes(32), DSA, deviceId)).not.toEqual(turetilen);
    expect(await deriveSignatureSeed(bayt(kasaAnahtari), DSA, 'AAAAAAAAAAAAAAAAAAAAAA')).not.toEqual(turetilen);
    // Her algoritmanın tohumu ayrıdır: aynı boyda bile başka bağlamla türer
    expect(await deriveSignatureSeed(bayt(kasaAnahtari), ED25519_TEST, deviceId)).not.toEqual(turetilen);
    await expect(deriveSignatureSeed(new Uint8Array(16), DSA, deviceId)).rejects.toThrow();
  });
});
