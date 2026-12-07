// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { DeviceIdentity } from '@/core/crypto/DeviceIdentity';
import { generateKemKeyPair } from '@/core/crypto/kem';
import { base64UrlToBytes, bytesToBase64Url, utf8ToBytes } from '@/core/encoding';
import { IdentityError } from '@/core/errors';
import type { DevicePublicInfo } from '@/core/types';

describe('DeviceIdentity - Cihaz kimliği', () => {
  it('cihaz kimliği açık anahtarlardan türetilmeli', async () => {
    // Act
    const { identity } = await DeviceIdentity.create('iPhone', 'ios');
    const info = identity.publicInfo;

    // Assert
    expect(info.deviceId).toBe(
      await DeviceIdentity.computeDeviceId(
        base64UrlToBytes(info.ecdhPublicKey),
        base64UrlToBytes(info.signingPublicKey)
      )
    );
    expect(info.deviceId).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(info.name).toBe('iPhone');
    expect(info.platform).toBe('ios');
  });

  it('her cihaz farklı kimlik almalı', async () => {
    const a = await DeviceIdentity.create('A', 'android');
    const b = await DeviceIdentity.create('B', 'android');

    expect(a.identity.deviceId).not.toBe(b.identity.deviceId);
  });

  it('dışa aktarılan halden geri yüklenince aynı kimlik olmalı', async () => {
    const { identity, exported } = await DeviceIdentity.create('Mac', 'macos');

    const geriYuklenen = await DeviceIdentity.restore(JSON.parse(JSON.stringify(exported)));

    expect(geriYuklenen.publicInfo).toEqual(identity.publicInfo);
  });

  it('geri yüklenen kimliğin imzası açık bilgiyle doğrulanabilmeli', async () => {
    const { identity, exported } = await DeviceIdentity.create('Mac', 'macos');
    const geriYuklenen = await DeviceIdentity.restore(exported);
    const veri = utf8ToBytes('imzalı veri');

    const imza = await geriYuklenen.sign(veri);

    expect(await DeviceIdentity.verifySignature(identity.publicInfo, imza, veri)).toBe(true);
    expect(await DeviceIdentity.verifySignature(identity.publicInfo, imza, utf8ToBytes('baska'))).toBe(false);
  });

  it('iki cihaz aynı ortak sırrı türetmeli', async () => {
    const a = (await DeviceIdentity.create('A', 'ios')).identity;
    const b = (await DeviceIdentity.create('B', 'android')).identity;

    expect(await a.deriveSharedSecret(b.publicInfo.ecdhPublicKey)).toEqual(
      await b.deriveSharedSecret(a.publicInfo.ecdhPublicKey)
    );
  });

  it('özel ve açık anahtar uyuşmazsa geri yükleme hata vermeli', async () => {
    const { exported: e1 } = await DeviceIdentity.create('A', 'ios');
    const { exported: e2 } = await DeviceIdentity.create('B', 'ios');

    await expect(DeviceIdentity.restore({ ...e1, signingPublicKey: e2.signingPublicKey })).rejects.toThrow(
      IdentityError
    );
    await expect(DeviceIdentity.restore({ ...e1, ecdhPublicKey: e2.ecdhPublicKey })).rejects.toThrow(
      IdentityError
    );
  });

  describe('ML-KEM-1024 anahtarı', () => {
    it('cihaz kimliğini değiştirmemeli; cihaz listesindeki bilgide olmalı, eşleştirmede ve zarfta giden bilgide olmamalı', async () => {
      const { identity } = await DeviceIdentity.create('iPhone', 'ios');
      const cift = await generateKemKeyPair();

      const kemli = await identity.withKem(cift);
      const adiDegisen = kemli.withName('Deniz’in iPhone’u');

      expect(kemli.deviceId).toBe(identity.deviceId);
      expect(kemli.publicInfo).toEqual(identity.publicInfo);
      expect(kemli.kemPublicKey).toBe(bytesToBase64Url(cift.publicKey));
      expect(kemli.listedInfo).toEqual({ ...identity.publicInfo, kemPublicKey: kemli.kemPublicKey });
      expect(identity.kemPublicKey).toBeUndefined();
      expect(identity.listedInfo).toEqual(identity.publicInfo);
      // Ad değişince ML-KEM anahtarı kalır
      expect(adiDegisen.listedInfo).toMatchObject({ name: 'Deniz’in iPhone’u', kemPublicKey: kemli.kemPublicKey });
      expect(await DeviceIdentity.verifyPublicInfo(kemli.listedInfo)).toBe(true);
    });

    it('uyuşmayan ya da bozuk anahtar çiftini reddetmeli', async () => {
      const { identity } = await DeviceIdentity.create('iPhone', 'ios');
      const bir = await generateKemKeyPair();
      const iki = await generateKemKeyPair();

      for (const cift of [
        { seed: bir.seed, publicKey: iki.publicKey },
        { seed: bir.seed.subarray(1), publicKey: bir.publicKey },
        { seed: bir.seed, publicKey: bir.publicKey.subarray(1) },
      ]) {
        await expect(identity.withKem(cift)).rejects.toThrow(IdentityError);
      }
      await expect(identity.decapsulate(new Uint8Array(1568))).rejects.toThrow(IdentityError);
    });

    it('cihaz bilgisindeki ML-KEM anahtarı yanlış boyuttaysa ya da bozuksa bilgi reddedilmeli', async () => {
      const kemli = await (await DeviceIdentity.create('A', 'macos')).identity.withKem(await generateKemKeyPair());
      const anahtar = kemli.kemPublicKey as string;

      for (const kemPublicKey of [anahtar.slice(0, -4), anahtar + 'AAAA', 'bozuk!', 42 as unknown as string]) {
        expect(await DeviceIdentity.verifyPublicInfo({ ...kemli.listedInfo, kemPublicKey })).toBe(false);
      }
    });

    it('Aralık 2026\'dan önceki boyutlar (ML-KEM-768 1184, ML-DSA-65 1952 bayt) yeni bilgide kabul edilmemeli', async () => {
      const { identity } = await DeviceIdentity.create('A', 'macos');

      expect(await DeviceIdentity.verifyPublicInfo({ ...identity.publicInfo, kemPublicKey: bytesToBase64Url(new Uint8Array(1184)) })).toBe(false);
      expect(await DeviceIdentity.verifyPublicInfo({ ...identity.publicInfo, dsaPublicKey: bytesToBase64Url(new Uint8Array(1952)) })).toBe(false);
      expect(await DeviceIdentity.verifyPublicInfo({ ...identity.publicInfo, kemPublicKey: bytesToBase64Url(new Uint8Array(1568)) })).toBe(true);
      expect(await DeviceIdentity.verifyPublicInfo({ ...identity.publicInfo, dsaPublicKey: bytesToBase64Url(new Uint8Array(2592)) })).toBe(true);
    });
  });

  describe('verifyPublicInfo', () => {
    it('geçerli bilgiyi kabul etmeli', async () => {
      const { identity } = await DeviceIdentity.create('A', 'macos');

      expect(await DeviceIdentity.verifyPublicInfo(identity.publicInfo)).toBe(true);
    });

    it('cihaz kimliği anahtarlarla uyuşmuyorsa reddetmeli', async () => {
      const a = (await DeviceIdentity.create('A', 'macos')).identity;
      const b = (await DeviceIdentity.create('B', 'macos')).identity;

      expect(await DeviceIdentity.verifyPublicInfo({ ...a.publicInfo, deviceId: b.deviceId })).toBe(false);
      expect(
        await DeviceIdentity.verifyPublicInfo({ ...a.publicInfo, ecdhPublicKey: b.publicInfo.ecdhPublicKey })
      ).toBe(false);
    });

    it('aynı anahtarın farklı yazılışını reddetmeli', async () => {
      const a = (await DeviceIdentity.create('A', 'macos')).identity;
      const alfabe = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
      const anahtar = a.publicInfo.ecdhPublicKey;
      const alternatif = anahtar.slice(0, -1) + alfabe[alfabe.indexOf(anahtar[anahtar.length - 1]) ^ 1];

      expect(await DeviceIdentity.verifyPublicInfo({ ...a.publicInfo, ecdhPublicKey: alternatif })).toBe(false);
    });

    it('bozuk veya eksik bilgiyi reddetmeli', async () => {
      const a = (await DeviceIdentity.create('A', 'macos')).identity;

      expect(
        await DeviceIdentity.verifyPublicInfo({ ...a.publicInfo, platform: 'desktop' } as unknown as DevicePublicInfo)
      ).toBe(false);
      expect(await DeviceIdentity.verifyPublicInfo({} as DevicePublicInfo)).toBe(false);
      expect(await DeviceIdentity.verifyPublicInfo({ ...a.publicInfo, signingPublicKey: 'bozuk' })).toBe(false);
    });
  });
});
