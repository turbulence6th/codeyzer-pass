// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { CapacitorDsaBackend, type MlDsaPlugin } from '@/services/dsa/CapacitorDsaBackend';
import { base64UrlToBytes, bytesToBase64Url, utf8ToBytes } from '@/core/encoding';
import { dsaPublicKey, dsaSupported, dsaVerify, importDsaPrivateKey, webCryptoDsa } from '@/core/crypto/dsa';
import { randomBytes } from '@/core/crypto/primitives';
import { DsaUnavailableError } from '@/core/errors';

/** Eklentinin (MlDsaPlugin.swift, CryptoKit) taklidi: köprüdeki gibi base64url; WebCrypto'ya devreder, istekleri kaydeder. */
function eklenti() {
  const imzalar: Array<{ seed: string; publicKey: string; message: string }> = [];
  const plugin: MlDsaPlugin = {
    async publicKey({ seed }) {
      return { publicKey: bytesToBase64Url(await webCryptoDsa.publicKey(base64UrlToBytes(seed))) };
    },
    async sign(istek) {
      imzalar.push(istek);
      const key = await webCryptoDsa.importPrivateKey(base64UrlToBytes(istek.seed), base64UrlToBytes(istek.publicKey));
      return { signature: bytesToBase64Url(await key.sign(base64UrlToBytes(istek.message))) };
    },
    async verify({ publicKey, signature, message }) {
      return { valid: await webCryptoDsa.verify(base64UrlToBytes(publicKey), base64UrlToBytes(signature), base64UrlToBytes(message)) };
    },
  };
  return { plugin, imzalar };
}

describe("iPhone'un yerel ML-DSA'sı (Capacitor eklentisi)", () => {
  it('baytları base64url olarak geçirmeli; imzalarken tohumu ve açık anahtarı vermeli; WebCrypto ile aynı anahtar', async () => {
    const { plugin, imzalar } = eklenti();
    const arkaUc = new CapacitorDsaBackend(plugin);
    expect(await dsaSupported(arkaUc)).toBe(true);

    const seed = randomBytes(32);
    const acik = await dsaPublicKey(seed, arkaUc);
    expect(acik).toEqual(await dsaPublicKey(seed));
    const mesaj = utf8ToBytes('mektup');
    const imza = await (await importDsaPrivateKey(seed, acik, arkaUc)).sign(mesaj);
    expect(imzalar.at(-1)).toEqual({ seed: bytesToBase64Url(seed), publicKey: bytesToBase64Url(acik), message: bytesToBase64Url(mesaj) });
    expect(await dsaVerify(acik, imza, mesaj)).toBe(true);
    expect(await dsaVerify(acik, imza, mesaj, arkaUc)).toBe(true);
    expect(await dsaVerify(acik, imza, utf8ToBytes('başka'), arkaUc)).toBe(false);
  });

  it('köprünün hatası geçersiz imza sayılmamalı: dsaVerify ayrı hata vermeli (inceleme, Kasım 2026)', async () => {
    const { plugin } = eklenti();
    let bozuk = false;
    const arkaUc = new CapacitorDsaBackend({
      ...plugin,
      verify: async (istek) => {
        if (bozuk) throw new Error('Köprü cevap vermedi.');
        return plugin.verify(istek);
      },
    });
    const seed = randomBytes(32);
    const acik = await dsaPublicKey(seed, arkaUc);
    const mesaj = utf8ToBytes('mektup');
    const imza = await (await importDsaPrivateKey(seed, acik, arkaUc)).sign(mesaj);

    bozuk = true;
    await expect(dsaVerify(acik, imza, mesaj, arkaUc)).rejects.toThrow(DsaUnavailableError);
    bozuk = false;
    expect(await dsaVerify(acik, imza, mesaj, arkaUc)).toBe(true);
  });

  it("iOS 26'dan eskide eklenti desteklemiyor: deneme başarısız, cihaz klasik imzayla sürer", async () => {
    const yok = async (): Promise<never> => {
      throw Object.assign(new Error('ML-DSA bu iOS sürümünde yok.'), { code: 'desteklenmiyor' });
    };
    expect(await dsaSupported(new CapacitorDsaBackend({ publicKey: yok, sign: yok, verify: yok }))).toBe(false);
  });
});
