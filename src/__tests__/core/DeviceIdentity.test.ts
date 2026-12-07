// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { DeviceIdentity } from '@/core/crypto/DeviceIdentity';
import { ML_DSA_87, ML_KEM_1024 } from '@/core/crypto/algorithms';
import { generateKemKeyPair } from '@/core/crypto/kem';
import { sha256 } from '@/core/crypto/primitives';
import { base64UrlToBytes, bytesToBase64Url, canonicalJson, utf8ToBytes } from '@/core/encoding';
import { IdentityError } from '@/core/errors';
import type { AlgKey, DevicePublicInfo } from '@/core/types';
import { YENI_TABLO, algoritmaEkle, ed25519Backend, x25519Backend } from './sahteAlgoritmalar';

const KEM = ML_KEM_1024;
const DSA = ML_DSA_87;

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

  describe('kuantuma dayanıklı anahtarlar (algKeys)', () => {
    it('cihaz kimliğini değiştirmemeli; cihaz listesindeki bilgide olmalı, eşleştirmede ve zarfta giden bilgide olmamalı', async () => {
      const { identity } = await DeviceIdentity.create('iPhone', 'ios');
      const cift = await generateKemKeyPair(KEM);

      const kemli = await identity.withKem(KEM.id, cift);
      const adiDegisen = kemli.withName('Deniz’in iPhone’u');

      expect(kemli.deviceId).toBe(identity.deviceId);
      expect(kemli.publicInfo).toEqual(identity.publicInfo);
      expect(kemli.publicKeyOf(KEM.id)).toBe(bytesToBase64Url(cift.publicKey));
      expect(kemli.kemAlgorithms).toEqual([KEM.id]);
      expect(kemli.listedInfo).toEqual({ ...identity.publicInfo, algKeys: [{ alg: KEM.id, key: kemli.publicKeyOf(KEM.id) }] });
      expect(identity.algKeys).toBeUndefined();
      expect(identity.keyDigest).toBeUndefined();
      expect(identity.listedInfo).toEqual(identity.publicInfo);
      // Ad değişince anahtarlar ve özetleri kalır
      expect(adiDegisen.listedInfo).toMatchObject({ name: 'Deniz’in iPhone’u', algKeys: kemli.algKeys });
      expect(adiDegisen.keyDigest).toEqual(kemli.keyDigest);
      expect(await DeviceIdentity.verifyPublicInfo(kemli.listedInfo)).toBe(true);
    });

    it('anahtarlar algoritma adına göre sıralı; özet listenin kendisinden (bilinmeyen öğeler dahil), boş listede yok', async () => {
      const { identity } = await DeviceIdentity.create('Mac', 'macos', YENI_TABLO);
      const hepsi = await algoritmaEkle(identity, YENI_TABLO.map((spec) => spec.id));

      expect(hepsi.algKeys?.map((entry) => entry.alg)).toEqual(['Ed25519-TEST', 'ML-DSA-87', 'ML-KEM-1024', 'X25519-TEST']);
      expect(hepsi.kemAlgorithms).toEqual(['ML-KEM-1024', 'X25519-TEST']);
      expect(hepsi.signatureAlgorithms).toEqual(['Ed25519-TEST', 'ML-DSA-87']);
      expect(hepsi.signatureKeys.map((entry) => entry.alg)).toEqual(['Ed25519-TEST', 'ML-DSA-87']);
      expect(hepsi.canVerify('Ed25519-TEST')).toBe(true);
      expect(hepsi.canVerify('X25519-TEST')).toBe(false);
      expect(await DeviceIdentity.verifyPublicInfo(hepsi.listedInfo, YENI_TABLO)).toBe(true);

      expect(hepsi.keyDigest).toEqual(await DeviceIdentity.keysDigest(hepsi.algKeys));
      const beklenen = await sha256(utf8ToBytes(canonicalJson(['codeyzer-algoritma-anahtarlari-v1', hepsi.algKeys])));
      expect(hepsi.keyDigest).toEqual(beklenen);
      const bilinmeyenli = [...(hepsi.algKeys ?? []), { alg: 'ZZ-YENI', key: 'AAAA', ek: 1 }];
      expect(await DeviceIdentity.keysDigest(bilinmeyenli)).not.toEqual(hepsi.keyDigest);
      expect(await DeviceIdentity.keysDigest([])).toBeUndefined();
      expect(await DeviceIdentity.keysDigest(undefined)).toBeUndefined();
    });

    it('tablonun bilmediği algoritmanın anahtarı eklenemez; uyuşmayan ya da bozuk anahtar çifti reddedilir', async () => {
      const { identity } = await DeviceIdentity.create('iPhone', 'ios');
      const bir = await generateKemKeyPair(KEM);
      const iki = await generateKemKeyPair(KEM);

      for (const cift of [
        { seed: bir.seed, publicKey: iki.publicKey },
        { seed: bir.seed.subarray(1), publicKey: bir.publicKey },
        { seed: bir.seed, publicKey: bir.publicKey.subarray(1) },
      ]) {
        await expect(identity.withKem(KEM.id, cift)).rejects.toThrow(IdentityError);
      }
      await expect(identity.decapsulate(KEM.id, new Uint8Array(KEM.ciphertextBytes))).rejects.toThrow(IdentityError);
      // Bugünkü tablo sahte algoritmaları bilmez; KEM adı imza olarak, imza adı KEM olarak kullanılamaz
      await expect(identity.withKem('X25519-TEST', await x25519Backend.generate(), x25519Backend)).rejects.toThrow(IdentityError);
      await expect(identity.withSignature('Ed25519-TEST', new Uint8Array(32), ed25519Backend)).rejects.toThrow(IdentityError);
      await expect(identity.withSignature(KEM.id, new Uint8Array(32))).rejects.toThrow(IdentityError);
      await expect(identity.withKem(DSA.id, bir)).rejects.toThrow(IdentityError);
      await expect(identity.signWith(DSA.id, utf8ToBytes('x'))).rejects.toThrow(IdentityError);
      expect(await identity.verifyWith(DSA.id, 'AAAA', new Uint8Array(4627), utf8ToBytes('x'))).toBe(false);
    });

    it('bilinen algoritmanın anahtarı tam boyunda olmalı; bilinmeyeninki serbest; liste biçimi denetlenir', async () => {
      const { identity } = await DeviceIdentity.create('A', 'macos');
      const bilgi = identity.publicInfo;
      const anahtar = (bayt: number) => bytesToBase64Url(new Uint8Array(bayt));
      const gecerli: AlgKey[][] = [
        [{ alg: KEM.id, key: anahtar(1568) }],
        [{ alg: DSA.id, key: anahtar(2592) }, { alg: KEM.id, key: anahtar(1568) }],
        [{ alg: 'ZZ-YENI', key: anahtar(5) }],
        [{ alg: 'A.b_c-1', key: anahtar(16384) }],
      ];
      const gecersiz: unknown[] = [
        // Aralık 2026'dan önceki boyutlar artık bilinen algoritmanın boyu değil
        [{ alg: KEM.id, key: anahtar(1184) }],
        [{ alg: DSA.id, key: anahtar(1952) }],
        // Sırasız, tekrarlı, geçersiz ad, geçersiz değer, sınır aşımı
        [{ alg: KEM.id, key: anahtar(1568) }, { alg: DSA.id, key: anahtar(2592) }],
        [{ alg: KEM.id, key: anahtar(1568) }, { alg: KEM.id, key: anahtar(1568) }],
        [{ alg: '-baslar', key: anahtar(4) }],
        [{ alg: 'a'.repeat(25), key: anahtar(4) }],
        [{ alg: 'ZZ YENI', key: anahtar(4) }],
        [{ alg: 'ZZ-YENI', key: 'bozuk!' }],
        [{ alg: 'ZZ-YENI', key: 42 }],
        [{ alg: 'ZZ-YENI', key: anahtar(16385) }],
        Array.from({ length: 9 }, (_, i) => ({ alg: `Z${i}`, key: anahtar(4) })),
        'liste değil',
        [null],
      ];

      for (const algKeys of gecerli) expect(await DeviceIdentity.verifyPublicInfo({ ...bilgi, algKeys })).toBe(true);
      for (const algKeys of gecersiz) {
        expect(await DeviceIdentity.verifyPublicInfo({ ...bilgi, algKeys } as unknown as DevicePublicInfo)).toBe(false);
      }
      // Bilinmeyen algoritma yeni tabloda bilinir: boyutu denetlenir
      expect(await DeviceIdentity.verifyPublicInfo({ ...bilgi, algKeys: [{ alg: 'Ed25519-TEST', key: anahtar(31) }] }, YENI_TABLO)).toBe(false);
      expect(await DeviceIdentity.verifyPublicInfo({ ...bilgi, algKeys: [{ alg: 'Ed25519-TEST', key: anahtar(31) }] })).toBe(true);
    });

    it('önceki işlem listesi (priorOps) biçimi denetlenir; eski alanlar bilinmeyen alandır', async () => {
      const { identity } = await DeviceIdentity.create('A', 'macos');
      const bilgi = identity.publicInfo;
      const ozet = bytesToBase64Url(new Uint8Array(32));

      expect(await DeviceIdentity.verifyPublicInfo({ ...bilgi, priorOps: [{ alg: DSA.id, ops: [ozet] }] })).toBe(true);
      expect(await DeviceIdentity.verifyPublicInfo({ ...bilgi, priorOps: [{ alg: 'ZZ-YENI', ops: [] }] })).toBe(true);
      for (const priorOps of [
        [{ alg: DSA.id, ops: ['kisa'] }],
        [{ alg: DSA.id, ops: 'liste değil' }],
        [{ alg: DSA.id, ops: [ozet] }, { alg: DSA.id, ops: [ozet] }],
        [{ alg: DSA.id, ops: Array.from({ length: 4097 }, () => ozet) }],
      ]) {
        expect(await DeviceIdentity.verifyPublicInfo({ ...bilgi, priorOps } as unknown as DevicePublicInfo)).toBe(false);
      }
      // Eski biçimin alanları bilinmeyen alandır: ne denetlenir ne okunur
      const eski = { ...bilgi, kemPublicKey: 'bozuk!', dsaPublicKey: 7, dsaPriorOps: 'x' } as unknown as DevicePublicInfo;
      expect(await DeviceIdentity.verifyPublicInfo(eski)).toBe(true);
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
