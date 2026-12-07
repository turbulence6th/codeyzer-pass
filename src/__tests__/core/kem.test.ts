// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { DeviceIdentity } from '@/core/crypto/DeviceIdentity';
import { openEnvelope, sealEnvelope } from '@/core/crypto/envelope';
import { base64UrlToBytes, bytesToBase64Url, bytesToUtf8, utf8ToBytes } from '@/core/encoding';
import {
  chooseKemBackend,
  generateKemKeyPair,
  importKemPrivateKey,
  kemDecapsulate,
  kemEncapsulate,
  KEM_CIPHERTEXT_BYTES,
  kemSupported,
  webCryptoKem,
} from '@/core/crypto/kem';
import type { DevicePublicInfo } from '@/core/types';
import { cryptoKitOrnegi, desteksizKem, yerelKem } from './kemTestHelpers';

// ML-KEM-1024'ün arka uçları (AGENTS.md 3.14): WebCrypto, yoksa platformun yerel kütüphanesi (iPhone'da CryptoKit).

const sadece = (izinli: DeviceIdentity) => (iddia: DevicePublicInfo) => (iddia.deviceId === izinli.deviceId ? izinli.publicInfo : undefined);

describe('ML-KEM arka uçları', () => {
  it('seçim: WebCrypto önce; desteklemiyorsa platformunki; ikisi de çalışmıyorsa yok', async () => {
    const yerel = yerelKem();
    expect(await chooseKemBackend(yerel)).toBe(webCryptoKem);
    expect(await chooseKemBackend(yerel, desteksizKem())).toBe(yerel);
    expect(await chooseKemBackend(undefined, desteksizKem())).toBeUndefined();
    // iOS 26'dan eski iPhone: eklenti de desteklemiyor
    expect(await chooseKemBackend(desteksizKem(), desteksizKem())).toBeUndefined();
    expect(await kemSupported(desteksizKem())).toBe(false);
  });

  it('CryptoKit\'in ürettiği anahtarı ve kapsülü WebCrypto açmalı: WebKit desteği gelince anahtar değişmeden geçilir', async () => {
    const cift = { seed: base64UrlToBytes(cryptoKitOrnegi.seed), publicKey: base64UrlToBytes(cryptoKitOrnegi.publicKey) };
    const ozel = await importKemPrivateKey(cift, webCryptoKem);
    expect(bytesToBase64Url(await kemDecapsulate(ozel, base64UrlToBytes(cryptoKitOrnegi.ciphertext)))).toBe(cryptoKitOrnegi.sharedSecret);

    // Yerel arka uçla duyurulmuş anahtar WebCrypto'yla aynı kimliğe bağlanır (çiftin uyuştuğu denenir), açık anahtar aynı
    const { identity } = await DeviceIdentity.create('iPhone', 'ios');
    const yerelle = await identity.withKem(cift, yerelKem());
    const webCryptoyla = await identity.withKem(cift, webCryptoKem);
    expect(webCryptoyla.kemPublicKey).toBe(yerelle.kemPublicKey);
    expect(webCryptoyla.kemPublicKey).toBe(cryptoKitOrnegi.publicKey);
  });

  it('yerel arka uçlu cihaz ile WebCrypto\'lu cihaz karma mühürle yazışmalı; kapsülleme gönderenin arka ucuyla yapılmalı', async () => {
    const yerel = yerelKem();
    const mac = await (await DeviceIdentity.create('MacBook', 'macos')).identity.withKem(await generateKemKeyPair(), webCryptoKem);
    const iphone = await (await DeviceIdentity.create('iPhone', 'ios')).identity.withKem(await generateKemKeyPair(yerel), yerel);
    const sayac = { ...yerel.sayac };

    const iphonedan = await sealEnvelope(iphone, mac.listedInfo, utf8ToBytes('iPhone yazdı'));
    expect(base64UrlToBytes(iphonedan.kct as string)).toHaveLength(KEM_CIPHERTEXT_BYTES);
    expect(yerel.sayac.kapsulle).toBe(sayac.kapsulle + 1);
    expect(bytesToUtf8((await openEnvelope(mac, sadece(iphone), iphonedan)).plaintext)).toBe('iPhone yazdı');

    const mactan = await sealEnvelope(mac, iphone.listedInfo, utf8ToBytes('Mac yazdı'));
    expect(yerel.sayac.kapsulle).toBe(sayac.kapsulle + 1);
    expect(bytesToUtf8((await openEnvelope(iphone, sadece(mac), mactan)).plaintext)).toBe('Mac yazdı');
    expect(yerel.sayac.ac).toBeGreaterThan(sayac.ac);
  });

  it('arka ucun verdiği yanlış boyutlu sonuç kabul edilmemeli', async () => {
    const kisa = { ...webCryptoKem, generate: async () => ({ seed: new Uint8Array(10), publicKey: new Uint8Array(1568) }) };
    await expect(generateKemKeyPair(kisa)).rejects.toThrow();
    const bozuk = { ...webCryptoKem, encapsulate: async () => ({ sharedSecret: new Uint8Array(32), ciphertext: new Uint8Array(5) }) };
    await expect(kemEncapsulate((await generateKemKeyPair()).publicKey, bozuk)).rejects.toThrow();
    expect(await kemSupported(kisa)).toBe(false);
  });
});
