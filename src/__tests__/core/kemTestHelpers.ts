import { type KemBackend, webCryptoKem } from '../../core/crypto/kem';

/**
 * Apple'ın CryptoKit'inin (iOS 26, macOS 27.2'de) ürettiği ML-KEM-1024 anahtarı ve ona kapsüllediği sır: WebCrypto açmalı
 * (WebKit desteği gelince iPhone anahtarını değiştirmeden WebCrypto'ya geçer, AGENTS.md 3.14). Ters yönü apple/Tests/
 * CodeyzerKasaTests/MlKemTests.swift denetler. Anahtar yalnız bu test içindir.
 */
export const cryptoKitOrnegi = {
  seed: 'BzY5P9mGtpNxLqhuOcCAUlNx7RNizG39lk0t4SAcLj_eCgZcjCYCK_PmdhFv5V6uLKKxj-SgCYvYAHSTdw_3PA',
  publicKey: 'VCAwPQcnApeRLIyB7Fdb5SxZqlgCg5dgFHJmKOGGNvyfbGMHiFBwXQRKjAIKfVJUAnq2XnxXWLsquoNlJAO-kuyOSKwKUKKDOpt5pHRtS_IkNwdpCgzQDYwmkgjPT7p5who_epPKiyl6W6RSEMeOBtlCJdZd1xPCtztFlVSvaeo5gOdCycKQpRKL8Tsd7FoJGQkxDNSUZbq8eqluOWI2UWwFG0PDwtyL_0wopiWgRgw_WrCCF8EdOmp7X9NefyQu3PQmHAxjkeK-Q4WaucIpV6MLgpUHC5xE5AiHPQiWNXMQhPSSJYiJXOsmQEFlStRMbuIkpfCPRRSutmSioae9rdFVoUbPFmU2H3MY8FZ4dAyAbLuLN3JbJWY3rPseOwuQo-IpN1x9XPyQxbCzDnjFqWUhAA03PwCIuxcCzCIqSSu83OsK6TMHddlABIU9LXsIeUIzS1G7Q4u2DTWsAxyk0CdFMXJcj2o0B9rKDrG1h7yj0bk4yYdX-GpQhry3IoRLUEl6uSgYXmdV_MiES1vA1la9IGwzzGVIRcsN-tyAwGCH9yDAgnQZPgU7oFYfBSAL1CfPPPGeY9Ghk5pG_Aaue0hmpVdLmHlSozLIK-aLsIvFL1NImUoaujmKzyKY-eJYjKYi8dyjyBe87xIzqogOrleavniiqOG4dCwzdOiAsYugGGQBDyWEMCh0FKMT1qOpjxaFPwmZuazLbsagbCtSDTsah5y4upkkNweWdMuLjIVoW1FnJjIoftwixyeimpWljCOUaxCs6TgAsazGOTMXYTpC79uSxPt4Y2SlcRFzAlQDx5qWOGtdgIENGICKvsPIW-ArvRk1JqoSuXwRomUV8VJcljrHltWBk7CAMGI0ieeRCrVwSlAEYurFCRlkr_J55Vm97gJRWcJDI9yBzvhMOOcEHJZP75RKPAe2aRXPPrYdtUxx6qBqIqmo-MiDfXStjOOlxQOz4agY0gUsu5POHqCDl3qUjToRL-uOpmJFGYYab7YW3bu6YaIqXzXPC6WrLPo1MpV_tVnJegdnIRjDhskopdCBUVYqsBi_VCfEPJSzkPZiVWcTVUfCn6vNXkoyDft4aIQsobBiI9gCm6ZJWzjANmKSo9Vw7cpTEIwc73BdvODH7AsLU3YfyQIxKoii9zd6fsfBxweBCBmr37WY-hHA4xlxPFq0lkMihbmNFelgKpeKopaDoSyH-5HDLdgw9_Bg2niwqGSBtlMMNckUw5I4mnrKSSYg4rxhtXe0qONf_vYOJgVcghdV2Zat14OA9cR0xTkgK9Wy9CymLvxTBoRze9hF-IKK9SoCxSWnKnWIDDPN1wFz4KC3--CQxAR8TSSrXjq2IEnA75YwRHgKs2FPX6fNcIM2fggUy0GLHzlRU5u7PzrMhjdX9WQY9sqhPoSisEp0FnpNsvlLR6Udq8qD_aJUHWoOJAgyphOw55kzOVN_ztCasrGDmMkmLWO4QwKgnsC4t9FEJci_3jJ6g4QF-4d-99U882EJ_dOepsg2g7eutGRTHIRw3zWBwNeZSaWaHBdmtUoAGUoWNVzHUhKh1zS_xoOEx3NCVXupO1qTLVGKJXdG_TfOpqoQV9myaMgEL3My2UFX7dnBvfx0XcokjvfPs7MrN9Z-AbY4GIKPMtdaHlSO5GqpG-SMLCh768R9uFTOw3K1DxjN-WAoAvoSj4MIE5hprlkajeEoLwYpqwa_SIfIs7iYtLhKcwTAvNAaGqE9u-h19NNK1kB4JxeBMId5uMaHvWRu1gVD6EKGFWlWENejeXYPUbMLORQWkbZ9-AerEahvGzZj7YuVfyKFw3ufcmawfsvNuFqSxRpXS-lQVuNxOIKZanp8DTPPCcqweEJ1d3ZI_mQ8nxE3NETDyTqN3eVwkfZmeBaOzROI-jN0OccA6WoYAGJxHyBtuarPuYVtVIyp6oqLMibIElgAIIJuUfCyrEq9UMiXxyaac7O8NFrGaERoThN4GfuKuuVIWqYFnVBgpleHs6S-ZjgVASWZh3W5yoUXjFYM0sUTDNyKtCUI53uLrrxj95xuhsBJNRfHPNbgEEKYnIyZaW-OyHusyjLrJ-ogCg2sfHs',
  ciphertext: 'yl3dHmetJzKSX3Wh-5Kl7uYYuRWRCs_587v6A3wPlHPTy-yKsug5zFVV49I6EYvirtah7PdLDfPkU7qxdb567ExLS4EZdJpi4RFB6EOX-EaCixhsLUxOERUUtAW4nLw0YTH9r6qCG9smOw7nkODFe4bVlWcEEuF-9L37E6pIOkB5kImYlI7yvLyMgrzX0FgHTsPlWzTgcgwQUNebX2n5y0uAyvFH9qXyGf3nzcFvFhoKM2IRQde-jTpTe9himnDAZhbx9QqhnslhPbrStxl3nqBFMSAZkm5IKH-V6Bafsq9TcU7LbffPwiErzl5D47ItclbD3eROnCYfsFZXGS6wOAfWgaR5LU0pvC46yp-6Ro0PzY5tNRiXAyvwff6iOxkxuAYkTAjuZhu_LL8NWCUAoB5lFiscsGOmI68nYMY4725uCf7wgbpHPzaR8QYF4qFvgzjn7zg2QlDqlkiYKiIMXKSCqvpBP69bvvMOl8jtNGSnG2SSYTLGErEosNFAXnHaCnlISl3bw6LhxRe3-OGs5X1NcXIAysJWr2Xqd_uBvqFt8_KHX1je4-GBgrhEWucQoWerJmaACdBFbwcfJMeiBcb-NbU66sdvPy_ghv8y2Xp9TKHawwcUaotAo_dh9j78_LclFRyZ1QL_1jcNqaBJ1YgqUHIagVPbJPI1wjxQvw-yt20w8en4TN61rFwmM-VK2C1G26p5qQcQmj54wc4wtP-KxdyC_UhNwSiRKLfAh1Q6fbQdu9ulftZLoUmpoHznpPFxAOfXvCDkPQTTvtZKR4-DYTa2Cd6JquVUVYgB2e45MHOER3_Q1OZtCofy2RfdRiLZk_GGhJ9p9S_IEMQ0_pFWGUXUzyUh49ItgSwkAMiETdT02aglVE0Kd4-5q6DbjuN2f1YU9bSoprRHrgOZH0iQfmB26FBtsB3zefQRt8PGk6XuKYFciSJwlHhnQj3zhN3GiFsFhzkQI_z85Lz4csVVksYnXqQu6W193VrWV3YD4XTw79j2TuCQBJnOjGaVbHD-s7fGzCmPZk7lT2c0gDQ_mQflUl26V2zFfbWw6qbYC7GKrRRyO2kqTatUvq4fNM6A6gXMoeNjtXmBD11o-KBTuC7v2vdy5YdFcZBXgdp4lJlLuS9BeFlJOFa8VvKiP2NSW1UxqeRGZkHtzOtow1JhwCPyPoy57U4y0RYvkCUmCaQ07l_J3bn0Gd773N4jbJoyoze3QsYFKokyaM2wowoD4UZkdiqwhdbSCIslwZTB59fVcBHd762vorTNYuawjiyAL8KyAGrPslOpKu0rh4stUBtmi20LRd6Rc39R6F05QcO_0vYvbzOqiK21sxKYFnJFFy0wgwm4sUqmNZw6Yno09FZqglCQ29Gyl687LOI27pzEe2GUrqcb_xG8zJCEb6sq3vlBxaO1Q0rgNjlb0XzFlxvYg7A3a8tkrTMv8wcwmBVCH5lCOamW2u3Q2lZCpzg4HzAVaPfMJd1pVdClmPcH2b6010iAtPPibsQvaI2UeACjk80RGc_YWwPvHxP71-UrYbXywXc7KxqDjNBmk5IQNrBbSDVuwToR5HYDiMU12k4jOauCRJ6UePvnSPP5dXwI2AAs573m4Lb8wHl8l4DIwdOTohDVRZxNjrFbEWWI7M5ydqAP1_EWXAyEoh7J2S5ITO9F-kt3PY9VgODSSGc9bg81FOEmE-dcUW_epx0hTuXUJuTcaDLDC2NMYQ28HWYQadb8ee9ihURKcbsqCIEUfyykt_MhLSog-I1wX_kb6tM6xSD7nzFaqXARsBQS8t6eu2iM8d6i_7m5tvJYMGunbZCjK8YsH-c_C8NYD_zheYBHEVnhNVAp2zJtr1YosZamQxI_2iLBo9G0nMlpn71jgPNIQUgRCjabiRfuGEaksKOi20OldqSxvATmQHxBHCZ48NYQBWDfCailg3rJfgSwC5FQVcaRZBqBJ2Ip2xhkbxZg8liDyXyloWV8Kfj4hg3xRK08ATKxlyD_J0RI23V9-mmp9YhzUJ7ufWS_kLbiSuC5MUCdJpCG_s2Yf8nQxUJpOa0KhcZCxI4VPjq87-qELOV9G7XhdXvN_ncQcgM',
  sharedSecret: 'w4Qw8VfoS7u3ptjP_VSSjCDcTmigDyUu-GXq_zIYMCs',
};


/** Platformun yerel KEM'inin (iPhone'da CryptoKit) taklidi: WebCrypto'ya devreder, hangi arka ucun çalıştığı görünsün diye sayar. */
export function yerelKem(alg = 'ML-KEM-1024'): KemBackend & { sayac: { uret: number; kapsulle: number; ac: number } } {
  const sayac = { uret: 0, kapsulle: 0, ac: 0 };
  const web = webCryptoKem(alg);
  return {
    sayac,
    async generate() {
      sayac.uret++;
      return web.generate();
    },
    async importPrivateKey(pair) {
      const key = await web.importPrivateKey(pair);
      return {
        async decapsulate(ciphertext) {
          sayac.ac++;
          return key.decapsulate(ciphertext);
        },
      };
    },
    async encapsulate(publicKey) {
      sayac.kapsulle++;
      return web.encapsulate(publicKey);
    },
  };
}

/** KEM'i desteklemeyen arka uç (WebKit'in WebCrypto'su, iOS 26'dan eski iPhone'un eklentisi). */
export function desteksizKem(): KemBackend {
  const yok = async (): Promise<never> => {
    throw new Error('KEM desteklenmiyor.');
  };
  return { generate: yok, importPrivateKey: yok, encapsulate: yok };
}
