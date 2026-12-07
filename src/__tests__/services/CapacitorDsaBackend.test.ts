// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { CapacitorDsaBackend, type MlDsaPlugin } from '@/services/dsa/CapacitorDsaBackend';
import { base64UrlToBytes, bytesToBase64Url, utf8ToBytes } from '@/core/encoding';
import { ML_DSA_87 } from '@/core/crypto/algorithms';
import { dsaPublicKey, dsaSupported, dsaVerify, importDsaPrivateKey, webCryptoDsa } from '@/core/crypto/dsa';
import { randomBytes } from '@/core/crypto/primitives';
import { DsaUnavailableError } from '@/core/errors';

const DSA = ML_DSA_87;

/**
 * Eklentinin (MlDsaPlugin.swift, CryptoKit) taklidi: köprüdeki gibi base64url; istenen algoritmanın WebCrypto'suna devreder,
 * bilmediği algoritmayı reddeder, istekleri kaydeder.
 */
function eklenti(bilinen: readonly string[] = [DSA.id]) {
  const imzalar: Array<{ alg: string; seed: string; publicKey: string; message: string }> = [];
  const algoritmalar: string[] = [];
  const arka = (alg: string) => {
    algoritmalar.push(alg);
    if (!bilinen.includes(alg)) throw Object.assign(new Error(`${alg} desteklenmiyor.`), { code: 'desteklenmiyor' });
    return webCryptoDsa(alg);
  };
  const plugin: MlDsaPlugin = {
    async publicKey({ alg, seed }) {
      return { publicKey: bytesToBase64Url(await arka(alg).publicKey(base64UrlToBytes(seed))) };
    },
    async sign(istek) {
      imzalar.push(istek);
      const key = await arka(istek.alg).importPrivateKey(base64UrlToBytes(istek.seed), base64UrlToBytes(istek.publicKey));
      return { signature: bytesToBase64Url(await key.sign(base64UrlToBytes(istek.message))) };
    },
    async verify({ alg, publicKey, signature, message }) {
      return { valid: await arka(alg).verify(base64UrlToBytes(publicKey), base64UrlToBytes(signature), base64UrlToBytes(message)) };
    },
  };
  return { plugin, imzalar, algoritmalar };
}

describe("iPhone'un yerel imza algoritması (Capacitor eklentisi)", () => {
  it('baytları base64url olarak geçirmeli; her çağrıda algoritmanın adını vermeli; WebCrypto ile aynı anahtar', async () => {
    const { plugin, imzalar, algoritmalar } = eklenti();
    const arkaUc = new CapacitorDsaBackend(DSA.id, plugin);
    expect(await dsaSupported(DSA, arkaUc)).toBe(true);

    const seed = randomBytes(32);
    const acik = await dsaPublicKey(DSA, seed, arkaUc);
    expect(acik).toEqual(await dsaPublicKey(DSA, seed));
    const mesaj = utf8ToBytes('mektup');
    const imza = await (await importDsaPrivateKey(DSA, seed, acik, arkaUc)).sign(mesaj);
    expect(imzalar.at(-1)).toEqual({ alg: DSA.id, seed: bytesToBase64Url(seed), publicKey: bytesToBase64Url(acik), message: bytesToBase64Url(mesaj) });
    expect(await dsaVerify(DSA, acik, imza, mesaj)).toBe(true);
    expect(await dsaVerify(DSA, acik, imza, mesaj, arkaUc)).toBe(true);
    expect(await dsaVerify(DSA, acik, imza, utf8ToBytes('başka'), arkaUc)).toBe(false);
    expect(new Set(algoritmalar)).toEqual(new Set([DSA.id]));
  });

  it('köprünün hatası geçersiz imza sayılmamalı: dsaVerify ayrı hata vermeli (inceleme, Kasım 2026)', async () => {
    const { plugin } = eklenti();
    let bozuk = false;
    const arkaUc = new CapacitorDsaBackend(DSA.id, {
      ...plugin,
      verify: async (istek) => {
        if (bozuk) throw new Error('Köprü cevap vermedi.');
        return plugin.verify(istek);
      },
    });
    const seed = randomBytes(32);
    const acik = await dsaPublicKey(DSA, seed, arkaUc);
    const mesaj = utf8ToBytes('mektup');
    const imza = await (await importDsaPrivateKey(DSA, seed, acik, arkaUc)).sign(mesaj);

    bozuk = true;
    await expect(dsaVerify(DSA, acik, imza, mesaj, arkaUc)).rejects.toThrow(DsaUnavailableError);
    bozuk = false;
    expect(await dsaVerify(DSA, acik, imza, mesaj, arkaUc)).toBe(true);
  });

  it("eklentinin bilmediği algoritma ya da iOS 26'dan eski sistem: deneme başarısız, cihaz o algoritma olmadan sürer", async () => {
    const yok = async (): Promise<never> => {
      throw Object.assign(new Error('ML-DSA bu iOS sürümünde yok.'), { code: 'desteklenmiyor' });
    };
    expect(await dsaSupported(DSA, new CapacitorDsaBackend(DSA.id, { publicKey: yok, sign: yok, verify: yok }))).toBe(false);
    expect(await dsaSupported(DSA, new CapacitorDsaBackend(DSA.id, eklenti([]).plugin))).toBe(false);
  });
});
