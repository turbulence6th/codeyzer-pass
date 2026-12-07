import { registerPlugin } from '@capacitor/core';
import type { DsaBackend, DsaPrivateKey } from '../../core/crypto/dsa';
import { base64UrlToBytes, bytesToBase64Url } from '../../core/encoding';

/**
 * Baytlar köprüden base64url olarak geçer (ios/App/App/Plugins/MlDsaPlugin.swift). Her çağrı algoritmanın adını taşır;
 * eklentinin bilmediği ad ya da iOS 26'dan eski sistem "desteklenmiyor" diye reddedilir.
 */
export interface MlDsaPlugin {
  publicKey(options: { alg: string; seed: string }): Promise<{ publicKey: string }>;
  sign(options: { alg: string; seed: string; publicKey: string; message: string }): Promise<{ signature: string }>;
  verify(options: { alg: string; publicKey: string; signature: string; message: string }): Promise<{ valid: boolean }>;
}

const MlDsa = registerPlugin<MlDsaPlugin>('MlDsa');

/**
 * iPhone'un yerel imza algoritması, bir algoritma için (Apple'ın CryptoKit'i, iOS 26 ve sonrası; bugün ML-DSA-87; AGENTS.md
 * 3.14): WebKit WebCrypto'da desteklemezken kullanılır, desteklediği gün çekirdek WebCrypto'yu seçer ve bu sınıf kullanılmaz
 * (dsa.ts › chooseDsaBackend). Eklenti algoritmayı bilmiyorsa ya da iOS eskiyse "desteklenmiyor" der, deneme (dsaSupported)
 * başarısız olur, cihaz o algoritma olmadan sürer. Tohum (kasa anahtarından türer) kasa açıkken bellekte durur (açık kayıtlar
 * gibi), imzalarken eklentiye verilir; CryptoKit açık anahtarla çiftin uyuştuğunu da denetler.
 */
export class CapacitorDsaBackend implements DsaBackend {
  constructor(
    private readonly alg: string,
    private readonly plugin: MlDsaPlugin = MlDsa
  ) {}

  async publicKey(seed: Uint8Array): Promise<Uint8Array> {
    return base64UrlToBytes((await this.plugin.publicKey({ alg: this.alg, seed: bytesToBase64Url(seed) })).publicKey);
  }

  async importPrivateKey(seed: Uint8Array, publicKey: Uint8Array): Promise<DsaPrivateKey> {
    const pair = { alg: this.alg, seed: bytesToBase64Url(seed), publicKey: bytesToBase64Url(publicKey) };
    return {
      sign: async (message) =>
        base64UrlToBytes((await this.plugin.sign({ ...pair, message: bytesToBase64Url(message) })).signature),
    };
  }

  /**
   * Eklenti bozuk girdiye de cevap verir ({ valid: false }); reddi köprünün ya da eklentinin hatasıdır, geçersiz imza değil:
   * olduğu gibi yükselir, dsaVerify onu DsaUnavailableError yapar (iş iptal edilir, hiçbir şey silinmez; 3.14).
   */
  async verify(publicKey: Uint8Array, signature: Uint8Array, message: Uint8Array): Promise<boolean> {
    const { valid } = await this.plugin.verify({
      alg: this.alg,
      publicKey: bytesToBase64Url(publicKey),
      signature: bytesToBase64Url(signature),
      message: bytesToBase64Url(message),
    });
    return valid === true;
  }
}
