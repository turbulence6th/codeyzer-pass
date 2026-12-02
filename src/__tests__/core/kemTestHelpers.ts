import { type KemBackend, webCryptoKem } from '../../core/crypto/kem';

/**
 * Apple'ın CryptoKit'inin (iOS 26, macOS 27.2'de) ürettiği ML-KEM-768 anahtarı ve ona kapsüllediği sır: WebCrypto açmalı
 * (WebKit desteği gelince iPhone anahtarını değiştirmeden WebCrypto'ya geçer, AGENTS.md 3.14). Ters yönü apple/Tests/
 * CodeyzerKasaTests/MlKemTests.swift denetler. Anahtar yalnız bu test içindir.
 */
export const cryptoKitOrnegi = {
  seed: 'S-0zBlKt4OnN3PcqkbRG_tdgHHTFjxpc9sMZGMvCnq0OMKsffhDlxUj6pDmnuIDfqEDtgiOBqUNoqtF8zDF5xw',
  publicKey: 'L4i0kVgInSxkDvBK3JNOxwBWAvEpite2ebiHwjEDI-R6koGv6QoMfpcitIWbbxLMlqEscMJPEVTH5Ec3ocaMDBgu0GSPaDSfqcdNLae1UiBexhAzE6BGRLvL7uOjXOBHRxXLcVqnOYDP4_pdMWBbcfxWS-YPSceJSlNYR3QYkggCC1sstvChxkVPEpY7OvtRzpA42ko6trJxzCaAUpB851vBh7GGuXaAZRPASFK1uKVIV2FOL8xpRkgxLWk5-Whbo4Z5c5qAHcSuWJUJcsogSVmdDFeyyfR1Yas7phKGGByluAxSM_y2GYSnRRZr6faTAWs5YiVqPKOQXFiEyXt71ouw2_FOSXt56iiuM4etrMywG8hfuYEAHJZxy6FzmclGvMcodexLARuC_wpwRSEzciF5EAg7TioZBqfIDKVwJFNfB-gprEtyvCfCQ5hSgyaiJEiGAF29sZM-sgpg8EUj-pBMUvoGieRFRLYSEXvJOxQyA0WC7rlzDKVQ4wYAKQoSVKgRlLm7hMGl1oUl81WIu4aoiFEpVdp-lBdR6tayclqkDdyb5pgmMmOVc5QUgEcxdBSDqdAaTtM_DiUKSvaPgKOj0PIcrrmglvnADkRFKYECHvY1x6pO_mc993JUQHk8ogWjxGVCKaKiGguQ1qARE0kEWUy2wZISX_wXrQY_P0BUEWBDdufD_iOgNOFwHpxSjxeUxgJez8DId-intus85Ri48LJx-UV8U_JZPXZdEyS7OpmYqhVvVfxxPfSQhggwYZRooolWofVjYqSkppxWmLhQIxwBS9iglDB7ggVsr7yO8rB1UaCg6ObNeXeH21IefYc24yho1_UoOtxpwqRP06hvGfChJQcwHuCc_iRkCSAVdXYBGoIsuoFr52qP0SzG_stBHPcPoBsiwVYxdkVNGqKCYGtwUckGMMOLTkoMWMZPyBYvmETFXHpqS7KZ6mAafvyfkAoDcWwY6QMoZYUYKMF_p7qYhEJDrlrL47osbhSY0ww1F7IlT2E-OrqXdqacNvCoiWJ6imVLpfnDyXewG5vJllYVFEAcgsqdNDdgDegY80w1ALe9N1Oiyeesp2K5DScKMXJiLIuI6rtRiNApulFM7QYp6LsycMSEZvKkXRpye6VTJbPPlNuMsPh_AdcZNBEHU7E-2JaME7pGPDjG3lqgMrZaS8DPteJYrEzNHoyUXbG_XkO81_YySJak4XzBjqqLGHRXHOpsGUZkYVwAFeVgDLMy9HwXmzhPixGfy1IiIKU_9Ag0SDCOjdIso9dzZUB_pHsLjJykppG30FZ9DEglfsEgCzUqP9CUu4GRYNQ3rMexsElFuuqhTPEUFZy5bWJlO8QwwVAYsHS5VSJzWewws8M7jQq4ONdU55mgjeTHhmpCmTNWSJE1mTdphxaQqBlLVNCbamh-EqvOwkc29lK-TcWKm9Y2nSsPOTdwltg18eaMCkNkuEKpGSoKaBJ7kOOKQdmH_GeJGaEKuip-AicJf1AWO4inOKhQ4WqGxXqZtjK-70hnbZEajdU8XUZSINUIJqlpUBVaJDMozXUw-QjHdEwmlTnkHFBKaDXYSUc',
  ciphertext: 'DXjKhv7rgUnP7apE-yhvFSS0gAVmeG9fyXrdHC0VQ82KVc0rt3sw3z0X3tH3nyBeXSd9TJpQXDSF_1DPi77F-lVBc7Y9eyG1EdPO5kB4zbJC5IKBLJnYRmj3xN1Xnkva8gW3QaTkBbcGYFno2NAIxVzVFTcHfE7uw1M6NoXUzdNPUxGy72b9ZQnDeCfsWkUR6pHUY8UwUUY4n-cy3HeBAF5xGdiGC9-coTczi5qQJwVRUAybDnQGqsGoMeRTPuY7Q6zierPNGRygbHVV9WJlG_bOGzLqLYx6OFd-EOSpNfYi8kIzTwCRFdmv18RkO0IC8Gv5hx5Si3TrubdnhCoJDwv8zhgNPLxICfg2a9JgvcclMn39-yNxvQ7KWHEDFheYOF2YF8uPazRi__AeJBf1ZiNfas6g_YGtHFCZTciI8jy8CA_N23owrKm--x5LY2wwRApGoyeeXYEz2pm6zsKLqwO_CVMxCDfBUOdeIzS6b2D-jBtpR7J8OrMsmh9btL4eF9mfsxSB3edR4g5IIcf6_NOTlr5rOSeobVnD8CwUxROdeMi6HoxjOGTQiQUquoSOFsJStqW5ymiIOEC3Kh4856FhIa1Y-cAcXE2wU5LlaI8kvjGb-V6Kmh4JIauwMzTSURAP4dhGPeGWomE6vMHSrTCYxmFj_MSDg1L04i-yY1BApGX2pIU_B3Xf_vXZCTYJvfLp3po0SIQ5eXdQHh4RHUKXQcnPx83OuS_niRdVFALiYmgn6ep6H-o7oGqJn0ENJfrJnxj2Cdo_bqFvn4k8dw1G-3a7UONa8qP2bmC3XhEF9wHYPTuZKR7WIF6VQYlHB5ZZNhtfjMnS0dhgKtqv7LWLWA1r8d_czYyKxifHaCljBUgw_01FfkyTFN_uuSKkO6nJtNjwbM8mm2X9AIgluFnab9_zViOTl-pdZMUj0as6mMjfbPxUnyl-OZmzrVAiJkO47tXR46V73XAFQA9dcHioCshyxIVmWtUEkAxKQkn1YVnKJezo_ZKA7TsB27VHHZbbjX2lH7IgD1p_NRax074ABTFGm-8Oe0zKBRjZl2szH-nktMvOHKdJPXWkL2-3Tlv0Pp3vs4GuG-W59LvbuWUwkGDdK-PHrco7wQg33dL5cvePsM6lq7DAboERtpPIPqk-m0wFG2FIHoT0Od-pGdF87ymCIjrSELO497YWs2cg9SgF2pl9YOvWihqR4ljxMPwDm7nPzLEm7Kp7pQmFz-Yf3Z6ggZEiE31qy1YdvQOvFty8j_GM-oY0D4rxt17NK2HCzf-YXXWLqnP4PtfB7OFR3VXveuJI-jY6i5u9VSqXpzKSVb6XbWCkmQznyuSx5zHtOx8aU56nGYoBbBwu46qrrNdhMQFsYAkh-hBk1C09Kyn0mgFlbccawBh7o-LigjQr0UbPC3N359F8ZY9hFlMCGP-XBe_IiNxoxjaTU8g',
  sharedSecret: 'QyDbXnfLm8ToDCdItytae1gEJQXlnNAwSp7IWojTze8',
};

/** Platformun yerel ML-KEM'inin (iPhone'da CryptoKit) taklidi: WebCrypto'ya devreder, hangi arka ucun çalıştığı görünsün diye sayar. */
export function yerelKem(): KemBackend & { sayac: { uret: number; kapsulle: number; ac: number } } {
  const sayac = { uret: 0, kapsulle: 0, ac: 0 };
  return {
    sayac,
    async generate() {
      sayac.uret++;
      return webCryptoKem.generate();
    },
    async importPrivateKey(pair) {
      const key = await webCryptoKem.importPrivateKey(pair);
      return {
        async decapsulate(ciphertext) {
          sayac.ac++;
          return key.decapsulate(ciphertext);
        },
      };
    },
    async encapsulate(publicKey) {
      sayac.kapsulle++;
      return webCryptoKem.encapsulate(publicKey);
    },
  };
}

/** ML-KEM'i desteklemeyen arka uç (WebKit'in WebCrypto'su, iOS 26'dan eski iPhone'un eklentisi). */
export function desteksizKem(): KemBackend {
  const yok = async (): Promise<never> => {
    throw new Error('ML-KEM desteklenmiyor.');
  };
  return { generate: yok, importPrivateKey: yok, encapsulate: yok };
}
