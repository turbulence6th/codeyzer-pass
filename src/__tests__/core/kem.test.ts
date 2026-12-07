// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { DeviceIdentity } from '@/core/crypto/DeviceIdentity';
import { ML_KEM_1024 } from '@/core/crypto/algorithms';
import { openEnvelope, sealEnvelope } from '@/core/crypto/envelope';
import { base64UrlToBytes, bytesToBase64Url, bytesToUtf8, utf8ToBytes } from '@/core/encoding';
import {
  chooseKemBackend,
  generateKemKeyPair,
  importKemPrivateKey,
  kemDecapsulate,
  kemEncapsulate,
  kemSupported,
  webCryptoKem,
} from '@/core/crypto/kem';
import type { DevicePublicInfo } from '@/core/types';
import { cryptoKitOrnegi, desteksizKem, yerelKem } from './kemTestHelpers';
import { X25519_TEST, x25519Backend } from './sahteAlgoritmalar';

// KEM arka uçları (AGENTS.md 3.14): algoritma başına WebCrypto, yoksa platformun yerel kütüphanesi (iPhone'da CryptoKit).

const ML = ML_KEM_1024;
const web = webCryptoKem(ML.id);
const sadece = (izinli: DeviceIdentity) => (iddia: DevicePublicInfo) => (iddia.deviceId === izinli.deviceId ? izinli.publicInfo : undefined);

describe('KEM arka uçları', () => {
  it('seçim: WebCrypto önce; desteklemiyorsa platformunki; ikisi de çalışmıyorsa yok', async () => {
    const yerel = yerelKem();
    expect(await chooseKemBackend(ML, yerel)).toBe(web);
    expect(await chooseKemBackend(ML, yerel, desteksizKem())).toBe(yerel);
    expect(await chooseKemBackend(ML, undefined, desteksizKem())).toBeUndefined();
    // iOS 26'dan eski iPhone: eklenti de desteklemiyor
    expect(await chooseKemBackend(ML, desteksizKem(), desteksizKem())).toBeUndefined();
    expect(await kemSupported(ML, desteksizKem())).toBe(false);
  });

  it('WebCrypto arka ucu algoritma adıyla seçilir: aynı adla aynı nesne, motorun bilmediği adla desteklenmez', async () => {
    expect(webCryptoKem(ML.id)).toBe(web);
    expect(await kemSupported(X25519_TEST)).toBe(false);
    expect(await kemSupported(X25519_TEST, x25519Backend)).toBe(true);
    expect(await chooseKemBackend(X25519_TEST, x25519Backend)).toBe(x25519Backend);
  });

  it('CryptoKit\'in ürettiği anahtarı ve kapsülü WebCrypto açmalı: WebKit desteği gelince anahtar değişmeden geçilir', async () => {
    const cift = { seed: base64UrlToBytes(cryptoKitOrnegi.seed), publicKey: base64UrlToBytes(cryptoKitOrnegi.publicKey) };
    const ozel = await importKemPrivateKey(ML, cift, web);
    expect(bytesToBase64Url(await kemDecapsulate(ML, ozel, base64UrlToBytes(cryptoKitOrnegi.ciphertext)))).toBe(cryptoKitOrnegi.sharedSecret);

    // Yerel arka uçla duyurulmuş anahtar WebCrypto'yla aynı kimliğe bağlanır (çiftin uyuştuğu denenir), açık anahtar aynı
    const { identity } = await DeviceIdentity.create('iPhone', 'ios');
    const yerelle = await identity.withKem(ML.id, cift, yerelKem());
    const webCryptoyla = await identity.withKem(ML.id, cift, web);
    expect(webCryptoyla.publicKeyOf(ML.id)).toBe(yerelle.publicKeyOf(ML.id));
    expect(webCryptoyla.publicKeyOf(ML.id)).toBe(cryptoKitOrnegi.publicKey);
  });

  it('yerel arka uçlu cihaz ile WebCrypto\'lu cihaz karma mühürle yazışmalı; kapsülleme gönderenin arka ucuyla yapılmalı', async () => {
    const yerel = yerelKem();
    const mac = await (await DeviceIdentity.create('MacBook', 'macos')).identity.withKem(ML.id, await generateKemKeyPair(ML), web);
    const iphone = await (await DeviceIdentity.create('iPhone', 'ios')).identity.withKem(ML.id, await generateKemKeyPair(ML, yerel), yerel);
    const sayac = { ...yerel.sayac };

    const iphonedan = await sealEnvelope(iphone, mac.listedInfo, utf8ToBytes('iPhone yazdı'));
    expect(iphonedan.kem?.map((kem) => kem.alg)).toEqual([ML.id]);
    expect(base64UrlToBytes(iphonedan.kem?.[0].ct as string)).toHaveLength(ML.ciphertextBytes);
    expect(yerel.sayac.kapsulle).toBe(sayac.kapsulle + 1);
    expect(bytesToUtf8((await openEnvelope(mac, sadece(iphone), iphonedan)).plaintext)).toBe('iPhone yazdı');

    const mactan = await sealEnvelope(mac, iphone.listedInfo, utf8ToBytes('Mac yazdı'));
    expect(yerel.sayac.kapsulle).toBe(sayac.kapsulle + 1);
    expect(bytesToUtf8((await openEnvelope(iphone, sadece(mac), mactan)).plaintext)).toBe('Mac yazdı');
    expect(yerel.sayac.ac).toBeGreaterThan(sayac.ac);
  });

  it('arka ucun verdiği yanlış boyutlu sonuç kabul edilmemeli (boyutlar tablodan)', async () => {
    const kisa = { ...web, generate: async () => ({ seed: new Uint8Array(10), publicKey: new Uint8Array(ML.publicKeyBytes) }) };
    await expect(generateKemKeyPair(ML, kisa)).rejects.toThrow();
    const bozuk = { ...web, encapsulate: async () => ({ sharedSecret: new Uint8Array(32), ciphertext: new Uint8Array(5) }) };
    await expect(kemEncapsulate(ML, (await generateKemKeyPair(ML)).publicKey, bozuk)).rejects.toThrow();
    expect(await kemSupported(ML, kisa)).toBe(false);
    // Başka algoritmanın boyutları bu algoritmada geçmez
    await expect(kemEncapsulate(X25519_TEST, (await generateKemKeyPair(ML)).publicKey, x25519Backend)).rejects.toThrow();
  });
});
