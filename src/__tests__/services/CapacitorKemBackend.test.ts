// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { CapacitorKemBackend, type MlKemPlugin } from '@/services/kem/CapacitorKemBackend';
import { base64UrlToBytes, bytesToBase64Url } from '@/core/encoding';
import { kemSupported, webCryptoKem } from '@/core/crypto/kem';

/** Eklentinin (MlKemPlugin.swift, CryptoKit) taklidi: köprüdeki gibi base64url; WebCrypto'ya devreder, istekleri kaydeder. */
function eklenti() {
  const acilanlar: Array<{ seed: string; publicKey: string; ciphertext: string }> = [];
  const plugin: MlKemPlugin = {
    async generate() {
      const { seed, publicKey } = await webCryptoKem.generate();
      return { seed: bytesToBase64Url(seed), publicKey: bytesToBase64Url(publicKey) };
    },
    async encapsulate({ publicKey }) {
      const { sharedSecret, ciphertext } = await webCryptoKem.encapsulate(base64UrlToBytes(publicKey));
      return { sharedSecret: bytesToBase64Url(sharedSecret), ciphertext: bytesToBase64Url(ciphertext) };
    },
    async decapsulate(istek) {
      acilanlar.push(istek);
      const key = await webCryptoKem.importPrivateKey({ seed: base64UrlToBytes(istek.seed), publicKey: base64UrlToBytes(istek.publicKey) });
      return { sharedSecret: bytesToBase64Url(await key.decapsulate(base64UrlToBytes(istek.ciphertext))) };
    },
  };
  return { plugin, acilanlar };
}

describe('iPhone\'un yerel ML-KEM\'i (Capacitor eklentisi)', () => {
  it('baytları base64url olarak geçirmeli; açarken tohumu ve açık anahtarı vermeli', async () => {
    const { plugin, acilanlar } = eklenti();
    const arkaUc = new CapacitorKemBackend(plugin);
    expect(await kemSupported(arkaUc)).toBe(true);

    const cift = await arkaUc.generate();
    const ozel = await arkaUc.importPrivateKey(cift);
    const { sharedSecret, ciphertext } = await arkaUc.encapsulate(cift.publicKey);
    expect(await ozel.decapsulate(ciphertext)).toEqual(sharedSecret);
    expect(acilanlar.at(-1)).toEqual({ seed: bytesToBase64Url(cift.seed), publicKey: bytesToBase64Url(cift.publicKey), ciphertext: bytesToBase64Url(ciphertext) });
  });

  it('iOS 26\'dan eskide eklenti desteklemiyor: deneme başarısız, cihaz bugünkü mühürle sürer', async () => {
    const yok = async (): Promise<never> => {
      throw Object.assign(new Error('ML-KEM bu iOS sürümünde yok.'), { code: 'desteklenmiyor' });
    };
    expect(await kemSupported(new CapacitorKemBackend({ generate: yok, encapsulate: yok, decapsulate: yok }))).toBe(false);
  });
});
