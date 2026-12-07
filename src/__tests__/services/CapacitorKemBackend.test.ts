// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { CapacitorKemBackend, type MlKemPlugin } from '@/services/kem/CapacitorKemBackend';
import { base64UrlToBytes, bytesToBase64Url } from '@/core/encoding';
import { ML_KEM_1024 } from '@/core/crypto/algorithms';
import { kemSupported, webCryptoKem } from '@/core/crypto/kem';

/**
 * Eklentinin (MlKemPlugin.swift, CryptoKit) taklidi: köprüdeki gibi base64url; istenen algoritmanın WebCrypto'suna devreder,
 * bilmediği algoritmayı reddeder, istekleri kaydeder.
 */
function eklenti(bilinen: readonly string[] = [ML_KEM_1024.id]) {
  const istekler: Array<{ yontem: string; alg: string }> = [];
  const acilanlar: Array<{ alg: string; seed: string; publicKey: string; ciphertext: string }> = [];
  const arka = (yontem: string, alg: string) => {
    istekler.push({ yontem, alg });
    if (!bilinen.includes(alg)) throw Object.assign(new Error(`${alg} desteklenmiyor.`), { code: 'desteklenmiyor' });
    return webCryptoKem(alg);
  };
  const plugin: MlKemPlugin = {
    async generate({ alg }) {
      const { seed, publicKey } = await arka('generate', alg).generate();
      return { seed: bytesToBase64Url(seed), publicKey: bytesToBase64Url(publicKey) };
    },
    async encapsulate({ alg, publicKey }) {
      const { sharedSecret, ciphertext } = await arka('encapsulate', alg).encapsulate(base64UrlToBytes(publicKey));
      return { sharedSecret: bytesToBase64Url(sharedSecret), ciphertext: bytesToBase64Url(ciphertext) };
    },
    async decapsulate(istek) {
      acilanlar.push(istek);
      const key = await arka('decapsulate', istek.alg).importPrivateKey({
        seed: base64UrlToBytes(istek.seed),
        publicKey: base64UrlToBytes(istek.publicKey),
      });
      return { sharedSecret: bytesToBase64Url(await key.decapsulate(base64UrlToBytes(istek.ciphertext))) };
    },
  };
  return { plugin, acilanlar, istekler };
}

describe('iPhone\'un yerel KEM\'i (Capacitor eklentisi)', () => {
  it('baytları base64url olarak geçirmeli; her çağrıda algoritmanın adını vermeli; açarken tohumu ve açık anahtarı vermeli', async () => {
    const { plugin, acilanlar, istekler } = eklenti();
    const arkaUc = new CapacitorKemBackend(ML_KEM_1024.id, plugin);
    expect(await kemSupported(ML_KEM_1024, arkaUc)).toBe(true);

    const cift = await arkaUc.generate();
    const ozel = await arkaUc.importPrivateKey(cift);
    const { sharedSecret, ciphertext } = await arkaUc.encapsulate(cift.publicKey);
    expect(await ozel.decapsulate(ciphertext)).toEqual(sharedSecret);
    expect(acilanlar.at(-1)).toEqual({
      alg: ML_KEM_1024.id,
      seed: bytesToBase64Url(cift.seed),
      publicKey: bytesToBase64Url(cift.publicKey),
      ciphertext: bytesToBase64Url(ciphertext),
    });
    expect(new Set(istekler.map((istek) => istek.alg))).toEqual(new Set([ML_KEM_1024.id]));
  });

  it('eklentinin bilmediği algoritma ya da iOS 26\'dan eski sistem: deneme başarısız, cihaz o algoritma olmadan sürer', async () => {
    const yok = async (): Promise<never> => {
      throw Object.assign(new Error('ML-KEM bu iOS sürümünde yok.'), { code: 'desteklenmiyor' });
    };
    expect(await kemSupported(ML_KEM_1024, new CapacitorKemBackend(ML_KEM_1024.id, { generate: yok, encapsulate: yok, decapsulate: yok }))).toBe(false);
    const { plugin, istekler } = eklenti([]);
    expect(await kemSupported(ML_KEM_1024, new CapacitorKemBackend(ML_KEM_1024.id, plugin))).toBe(false);
    expect(istekler).toEqual([{ yontem: 'generate', alg: ML_KEM_1024.id }]);
  });
});
