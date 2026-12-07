import { registerPlugin } from '@capacitor/core';
import type { KemBackend, KemKeyPair, KemPrivateKey } from '../../core/crypto/kem';
import { base64UrlToBytes, bytesToBase64Url } from '../../core/encoding';

/**
 * Baytlar köprüden base64url olarak geçer (ios/App/App/Plugins/MlKemPlugin.swift). Her çağrı algoritmanın adını taşır;
 * eklentinin bilmediği ad ya da iOS 26'dan eski sistem "desteklenmiyor" diye reddedilir.
 */
export interface MlKemPlugin {
  generate(options: { alg: string }): Promise<{ seed: string; publicKey: string }>;
  encapsulate(options: { alg: string; publicKey: string }): Promise<{ sharedSecret: string; ciphertext: string }>;
  decapsulate(options: { alg: string; seed: string; publicKey: string; ciphertext: string }): Promise<{ sharedSecret: string }>;
}

const MlKem = registerPlugin<MlKemPlugin>('MlKem');

/**
 * iPhone'un yerel KEM'i, bir algoritma için (Apple'ın CryptoKit'i, iOS 26 ve sonrası; bugün ML-KEM-1024; AGENTS.md 3.14):
 * WebKit WebCrypto'da desteklemezken kullanılır, desteklediği gün çekirdek WebCrypto'yu seçer ve bu sınıf kullanılmaz (kem.ts
 * › chooseKemBackend). Eklenti algoritmayı bilmiyorsa ya da iOS eskiyse "desteklenmiyor" der, deneme (kemSupported) başarısız
 * olur, cihaz o algoritmanın anahtarı olmadan sürer. Özel anahtar içe alınınca tohum oturum boyunca bellekte durur (kasa
 * açıkken açık kayıtlar gibi), açarken eklentiye verilir; CryptoKit açık anahtarla çiftin uyuştuğunu da denetler.
 */
export class CapacitorKemBackend implements KemBackend {
  constructor(
    private readonly alg: string,
    private readonly plugin: MlKemPlugin = MlKem
  ) {}

  async generate(): Promise<KemKeyPair> {
    const { seed, publicKey } = await this.plugin.generate({ alg: this.alg });
    return { seed: base64UrlToBytes(seed), publicKey: base64UrlToBytes(publicKey) };
  }

  async importPrivateKey(pair: KemKeyPair): Promise<KemPrivateKey> {
    const seed = bytesToBase64Url(pair.seed);
    const publicKey = bytesToBase64Url(pair.publicKey);
    return {
      decapsulate: async (ciphertext) =>
        base64UrlToBytes(
          (await this.plugin.decapsulate({ alg: this.alg, seed, publicKey, ciphertext: bytesToBase64Url(ciphertext) })).sharedSecret
        ),
    };
  }

  async encapsulate(publicKey: Uint8Array) {
    const { sharedSecret, ciphertext } = await this.plugin.encapsulate({ alg: this.alg, publicKey: bytesToBase64Url(publicKey) });
    return { sharedSecret: base64UrlToBytes(sharedSecret), ciphertext: base64UrlToBytes(ciphertext) };
  }
}
