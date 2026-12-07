import { type DsaBackend, webCryptoDsa } from '../../core/crypto/dsa';

/** Platformun yerel imza algoritmasının (iPhone'da CryptoKit) taklidi: WebCrypto'ya devreder, hangi arka ucun çalıştığı görünsün diye sayar. */
export function yerelDsa(alg = 'ML-DSA-87'): DsaBackend & { sayac: { acik: number; imza: number; dogrulama: number } } {
  const sayac = { acik: 0, imza: 0, dogrulama: 0 };
  const web = webCryptoDsa(alg);
  return {
    sayac,
    async publicKey(seed) {
      sayac.acik++;
      return web.publicKey(seed);
    },
    async importPrivateKey(seed, publicKey) {
      const key = await web.importPrivateKey(seed, publicKey);
      return {
        async sign(message) {
          sayac.imza++;
          return key.sign(message);
        },
      };
    },
    async verify(publicKey, signature, message) {
      sayac.dogrulama++;
      return web.verify(publicKey, signature, message);
    },
  };
}

/** İmza algoritmasını desteklemeyen arka uç (WebKit'in WebCrypto'su, iOS 26'dan eski iPhone'un eklentisi, eski Android WebView'ı). */
export function desteksizDsa(): DsaBackend {
  const yok = async (): Promise<never> => {
    throw new Error('İmza algoritması desteklenmiyor.');
  };
  return { publicKey: yok, importPrivateKey: yok, verify: yok };
}
