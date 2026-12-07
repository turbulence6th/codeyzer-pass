// @vitest-environment node
import { describe, it, expect, beforeAll } from 'vitest';
import { DeviceIdentity } from '@/core/crypto/DeviceIdentity';
import { LocalCipher, type StoredBlob } from '@/core/crypto/LocalCipher';
import { ML_DSA_87, ML_KEM_1024 } from '@/core/crypto/algorithms';
import { openEnvelope, sealEnvelope } from '@/core/crypto/envelope';
import { generateKemKeyPair } from '@/core/crypto/kem';
import { base64UrlToBytes, bytesToBase64Url, bytesToUtf8, utf8ToBytes } from '@/core/encoding';
import { DsaUnavailableError, EnvelopeError, UntrustedDeviceError } from '@/core/errors';
import { webCryptoDsa, type DsaBackend } from '@/core/crypto/dsa';
import { randomBytes } from '@/core/crypto/primitives';
import type { AlgKey, DevicePublicInfo, SealedEnvelope } from '@/core/types';
import { testVerisi } from '../testVerisi';
import { flipByte } from './coreTestHelpers';

const KEM = ML_KEM_1024;
const DSA = ML_DSA_87;
const kemli = async (kimlik: DeviceIdentity) => kimlik.withKem(KEM.id, await generateKemKeyPair(KEM));
const imzali = (kimlik: DeviceIdentity, tohum: Uint8Array = randomBytes(DSA.seedBytes), arka?: DsaBackend) =>
  kimlik.withSignature(DSA.id, tohum, arka);
const anahtariOlan = (bilgi: DevicePublicInfo, alg: string, key: string): DevicePublicInfo => ({
  ...bilgi,
  algKeys: [...(bilgi.algKeys ?? []).filter((entry) => entry.alg !== alg), { alg, key }].sort((a, b) => (a.alg < b.alg ? -1 : 1)),
});

describe('envelope - Alıcının açık anahtarına mühürlü mesaj', () => {
  let mac: DeviceIdentity;
  let iphone: DeviceIdentity;
  let android: DeviceIdentity;
  const mesaj = utf8ToBytes('{"type":"summary"}');

  /** Sadece verilen cihaza güvenen yetkilendirici. */
  const sadece = (izinli: DeviceIdentity) => (iddia: DevicePublicInfo) =>
    iddia.deviceId === izinli.deviceId ? izinli.publicInfo : undefined;

  beforeAll(async () => {
    mac = (await DeviceIdentity.create('MacBook-Deniz', 'macos')).identity;
    iphone = (await DeviceIdentity.create('iPhone-Deniz', 'ios')).identity;
    android = (await DeviceIdentity.create('Android-Deniz', 'android')).identity;
  });

  it('alıcı açabilmeli ve göndereni doğru öğrenmeli', async () => {
    // Act
    const zarf = await sealEnvelope(mac, iphone.publicInfo, mesaj);
    const acilan = await openEnvelope(iphone, sadece(mac), zarf);

    // Assert
    expect(acilan.plaintext).toEqual(mesaj);
    expect(acilan.sender).toEqual(mac.publicInfo);
    expect(zarf.kem).toBeUndefined();
    expect(zarf.sg).toBeUndefined();
  });

  it('JSON üzerinden taşındıktan sonra da açılabilmeli', async () => {
    const zarf = await sealEnvelope(mac, iphone.publicInfo, mesaj);

    const kablodan: SealedEnvelope = JSON.parse(JSON.stringify(zarf));

    expect(bytesToUtf8((await openEnvelope(iphone, sadece(mac), kablodan)).plaintext)).toBe('{"type":"summary"}');
  });

  it('zarf düz metin, cihaz kimliği, adı veya anahtarı içermemeli (ağı dinleyene karşı)', async () => {
    const zarf = await sealEnvelope(mac, iphone.publicInfo, utf8ToBytes('çok gizli parola'));
    const json = JSON.stringify(zarf);

    for (const parca of [
      'gizli',
      mac.deviceId,
      iphone.deviceId,
      'MacBook-Deniz',
      'iPhone-Deniz',
      mac.publicInfo.ecdhPublicKey,
      mac.publicInfo.signingPublicKey,
      iphone.publicInfo.ecdhPublicKey,
    ]) {
      expect(json).not.toContain(parca);
    }
  });

  it('üçüncü bir cihaz açamamalı', async () => {
    const zarf = await sealEnvelope(mac, iphone.publicInfo, mesaj);

    await expect(openEnvelope(android, sadece(mac), zarf)).rejects.toThrow(EnvelopeError);
  });

  it('güvenilmeyen göndereni reddetmeli', async () => {
    const zarf = await sealEnvelope(android, iphone.publicInfo, mesaj);

    await expect(openEnvelope(iphone, sadece(mac), zarf)).rejects.toThrow(UntrustedDeviceError);
  });

  it('gönderen bölümü başka bir zarfa taşınamamalı (gönderen doğrulaması)', async () => {
    // Android, Mac'in iPhone'a gönderdiği gerçek zarfın parçalarını kendi zarfıyla birleştiremez
    const gercek = await sealEnvelope(mac, iphone.publicInfo, mesaj);
    const sahte = await sealEnvelope(android, iphone.publicInfo, utf8ToBytes('sahte'));

    await expect(openEnvelope(iphone, sadece(mac), { ...sahte, sid: gercek.sid })).rejects.toThrow(EnvelopeError);
    await expect(openEnvelope(iphone, sadece(mac), { ...gercek, ct: sahte.ct })).rejects.toThrow(EnvelopeError);
  });

  it('yetkilendirici iddia edilenden farklı anahtar döndürürse reddetmeli', async () => {
    const zarf = await sealEnvelope(mac, iphone.publicInfo, mesaj);
    const farkliAnahtar = () => ({ ...mac.publicInfo, ecdhPublicKey: android.publicInfo.ecdhPublicKey });

    await expect(openEnvelope(iphone, farkliAnahtar, zarf)).rejects.toThrow(UntrustedDeviceError);
  });

  it('değiştirilen alanları reddetmeli', async () => {
    const zarf = await sealEnvelope(mac, iphone.publicInfo, mesaj);
    const baska = await sealEnvelope(mac, iphone.publicInfo, mesaj);
    const bozuklar: SealedEnvelope[] = [
      { ...zarf, ct: flipByte(zarf.ct) },
      { ...zarf, sid: flipByte(zarf.sid) },
      { ...zarf, epk: baska.epk },
      { ...zarf, epk: 'bozuk' },
      { ...zarf, v: 2 as 1 },
    ];

    for (const bozuk of bozuklar) {
      await expect(openEnvelope(iphone, sadece(mac), bozuk)).rejects.toThrow(EnvelopeError);
    }
  });

  it('her mühürlemede yeni geçici anahtar kullanmalı', async () => {
    const a = await sealEnvelope(mac, iphone.publicInfo, mesaj);
    const b = await sealEnvelope(mac, iphone.publicInfo, mesaj);

    expect(a.epk).not.toBe(b.epk);
    expect(a.sid).not.toBe(b.sid);
  });

  it('alıcı bilgisi doğrulanamıyorsa mühürlemeyi reddetmeli (bilinen algoritmanın yanlış boyutlu anahtarı dahil)', async () => {
    await expect(
      sealEnvelope(mac, { ...iphone.publicInfo, deviceId: android.deviceId }, mesaj)
    ).rejects.toThrow(EnvelopeError);
    await expect(
      sealEnvelope(mac, anahtariOlan(iphone.publicInfo, KEM.id, bytesToBase64Url(randomBytes(1184))), mesaj)
    ).rejects.toThrow(EnvelopeError);
  });
});

describe('envelope - Karma mühür (ECDH P-256 ve ML-KEM-1024)', () => {
  let mac: DeviceIdentity;
  let iphone: DeviceIdentity;
  /** Aynı iPhone, KEM anahtarı olmadan (çalışma ortamı desteklemiyor). */
  let iphoneKemsiz: DeviceIdentity;
  let macKemsiz: DeviceIdentity;
  const mesaj = utf8ToBytes('{"type":"update","records":[]}');
  const sadece = (izinli: DeviceIdentity) => (iddia: DevicePublicInfo) =>
    iddia.deviceId === izinli.deviceId ? izinli.publicInfo : undefined;

  beforeAll(async () => {
    macKemsiz = (await DeviceIdentity.create('MacBook', 'macos')).identity;
    iphoneKemsiz = (await DeviceIdentity.create('iPhone', 'ios')).identity;
    mac = await kemli(macKemsiz);
    iphone = await kemli(iphoneKemsiz);
  });

  it('iki cihazın da KEM anahtarı varsa karma mühürle mühürlenmeli ve açılmalı', async () => {
    const zarf = await sealEnvelope(mac, iphone.listedInfo, mesaj);
    const kablodan: SealedEnvelope = JSON.parse(JSON.stringify(zarf));
    const acilan = await openEnvelope(iphone, sadece(mac), kablodan);

    expect(zarf.v).toBe(1);
    expect(zarf.kem?.map((kem) => kem.alg)).toEqual([KEM.id]);
    expect(base64UrlToBytes(zarf.kem?.[0].ct as string)).toHaveLength(KEM.ciphertextBytes);
    expect(acilan.plaintext).toEqual(mesaj);
    expect(acilan.sender.deviceId).toBe(mac.deviceId);
  });

  it('alıcı KEM anahtarını duyurmadıysa ya da gönderenin çalışma ortamı desteklemiyorsa klasik mühür kullanılmalı', async () => {
    const duyurmamis = await sealEnvelope(mac, iphone.publicInfo, mesaj);
    const desteklemeyen = await sealEnvelope(macKemsiz, iphone.listedInfo, mesaj);

    expect(duyurmamis.kem).toBeUndefined();
    expect(desteklemeyen.kem).toBeUndefined();
    // KEM anahtarı olan alıcı klasik mühürü de açar
    expect((await openEnvelope(iphone, sadece(mac), duyurmamis)).plaintext).toEqual(mesaj);
    expect((await openEnvelope(iphone, sadece(macKemsiz), desteklemeyen)).plaintext).toEqual(mesaj);
  });

  it('alıcının yalnız bilinmeyen algoritmanın anahtarı varsa klasik mühür; bilinmeyen anahtar boyutundan bağımsız kabul edilir', async () => {
    const bilinmeyen = anahtariOlan(iphoneKemsiz.publicInfo, 'ZZ-YENI-KEM', bytesToBase64Url(randomBytes(77)));
    const zarf = await sealEnvelope(mac, bilinmeyen, mesaj);
    expect(zarf.kem).toBeUndefined();
    expect((await openEnvelope(iphoneKemsiz, sadece(mac), zarf)).plaintext).toEqual(mesaj);
  });

  it('KEM anahtarı olmayan alıcı karma mühürü açamamalı: ECDH tek başına yetmez', async () => {
    const zarf = await sealEnvelope(mac, iphone.listedInfo, mesaj);
    const baskaAnahtar = bytesToBase64Url((await generateKemKeyPair(KEM)).publicKey);
    const baskasina = await sealEnvelope(mac, anahtariOlan(iphone.listedInfo, KEM.id, baskaAnahtar), mesaj);

    await expect(openEnvelope(iphoneKemsiz, sadece(mac), zarf)).rejects.toThrow(EnvelopeError);
    // ECDH anahtarı doğru ama KEM payı başka anahtara kapsüllenmiş
    await expect(openEnvelope(iphone, sadece(mac), baskasina)).rejects.toThrow(EnvelopeError);
  });

  it('KEM listesi değiştirilir, çıkarılır, başka zarfınkiyle değiştirilir ya da biçimi bozulursa reddetmeli', async () => {
    const zarf = await sealEnvelope(mac, iphone.listedInfo, mesaj);
    const baska = await sealEnvelope(mac, iphone.listedInfo, mesaj);
    const { kem: _kem, ...kemsiz } = zarf;
    const oge = zarf.kem?.[0] as { alg: string; ct: string };
    const bozuklar = [
      { ...zarf, kem: [{ ...oge, ct: flipByte(oge.ct) }] },
      kemsiz,
      { ...zarf, kem: baska.kem },
      { ...zarf, kem: [{ ...oge, ct: 'bozuk' }] },
      { ...zarf, kem: [{ ...oge, alg: 'ZZ-YENI-KEM' }] },
      { ...zarf, kem: [] },
      { ...zarf, kem: [oge, oge] },
      { ...zarf, kem: oge.ct },
      { ...zarf, kem: 5 },
    ] as unknown as SealedEnvelope[];

    for (const bozuk of bozuklar) {
      await expect(openEnvelope(iphone, sadece(mac), bozuk)).rejects.toThrow(EnvelopeError);
    }
  });

  it('karma mühürde de zarf cihaz kimliği, adı ya da anahtar içermemeli; KEM payı zarfı yaklaşık 2,1 KB büyütmeli', async () => {
    const karma = JSON.stringify(await sealEnvelope(mac, iphone.listedInfo, mesaj));
    const bugunku = JSON.stringify(await sealEnvelope(macKemsiz, iphone.listedInfo, mesaj));

    for (const parca of [mac.deviceId, iphone.deviceId, 'MacBook', 'iPhone', mac.publicKeyOf(KEM.id), iphone.publicKeyOf(KEM.id)]) {
      expect(karma).not.toContain(parca);
    }
    // 1568 bayt base64url: 2091 karakter, öğenin adı ve JSON'u ile
    expect(karma.length - bugunku.length).toBeGreaterThan(2100);
    expect(karma.length - bugunku.length).toBeLessThan(2160);
  });
});

describe('envelope - ML-DSA-87 imzası (gönderenin kuantuma dayanıklı doğrulaması, 3.14)', () => {
  let mac: DeviceIdentity;
  let iphone: DeviceIdentity;
  /** İmza algoritmasını desteklemeyen cihaz (iOS 26'dan eski iPhone, eski WebView): imzalamaz, doğrulayamaz. */
  let android: DeviceIdentity;
  /**
   * Kuantum bilgisayarı olan saldırgan: Mac'in klasik anahtarlarını (ECDH, ECDSA) Shor'la bulmuş, ML-DSA anahtarını
   * bilemez; kendi ML-DSA anahtarıyla imzalar.
   */
  let sahteMac: DeviceIdentity;
  const mesaj = utf8ToBytes('{"type":"update","records":[],"ops":[],"sentAt":1}');
  const sadece = (izinli: DeviceIdentity, bilgi: DevicePublicInfo = izinli.listedInfo) => (iddia: DevicePublicInfo) =>
    iddia.deviceId === izinli.deviceId ? bilgi : undefined;

  beforeAll(async () => {
    const macKlasik = (await DeviceIdentity.create('MacBook', 'macos')).identity;
    mac = await imzali(macKlasik);
    sahteMac = await imzali(macKlasik);
    iphone = await imzali((await DeviceIdentity.create('iPhone', 'ios')).identity);
    android = (await DeviceIdentity.create('Tablet', 'android')).identity;
  });

  it('imza anahtarı olan gönderen her zarfı imzalamalı; anahtarını bilen alıcı imzayı doğrulayıp açmalı', async () => {
    const zarf = await sealEnvelope(mac, iphone.listedInfo, mesaj);
    const kablodan: SealedEnvelope = JSON.parse(JSON.stringify(zarf));

    expect(zarf.sg?.map((sg) => sg.alg)).toEqual([DSA.id]);
    const acilan = await openEnvelope(iphone, sadece(mac), kablodan);
    expect(acilan.plaintext).toEqual(mesaj);
    expect(acilan.sender.algKeys).toEqual(mac.algKeys);
    // Desteklemeyen alıcıya da imzalı gider: o yok sayar
    expect((await sealEnvelope(mac, android.publicInfo, mesaj)).sg).toBeDefined();
  });

  it('anahtarı bilinen göndericinin imzası çıkarılmış, değiştirilmiş, başka anahtarla atılmış ya da başka zarftan taşınmışsa reddetmeli', async () => {
    const zarf = await sealEnvelope(mac, iphone.listedInfo, mesaj);
    const baska = await sealEnvelope(mac, iphone.listedInfo, utf8ToBytes('{"type":"update","records":[],"ops":[],"sentAt":2}'));
    const { sg: _sg, ...imzasiz } = zarf;
    const oge = zarf.sg?.[0] as { alg: string; sig: string };
    const bozuklar = [
      imzasiz,
      { ...zarf, sg: [] },
      { ...zarf, sg: [{ ...oge, sig: flipByte(oge.sig) }] },
      { ...zarf, sg: baska.sg },
      { ...zarf, sg: [{ ...oge, sig: 'bozuk' }] },
      { ...zarf, sg: [{ ...oge, alg: 'ZZ-YENI-IMZA' }] },
      { ...zarf, sg: oge.sig },
      { ...zarf, sg: 7 },
      // Klasik anahtarları kırılmış Mac adına, saldırganın ML-DSA anahtarıyla
      await sealEnvelope(sahteMac, iphone.listedInfo, mesaj),
    ] as unknown as SealedEnvelope[];

    for (const bozuk of bozuklar) {
      await expect(openEnvelope(iphone, sadece(mac), bozuk)).rejects.toThrow(EnvelopeError);
    }
  });

  it('doğrulayıcının geçici hatası geçersiz imza sayılmamalı: mektup atılmasın diye ayrı hata (inceleme, Kasım 2026)', async () => {
    let bozuk = false;
    const web = webCryptoDsa(DSA.id);
    const koprulu: DsaBackend = {
      ...web,
      verify: async (anahtar, imza, ileti) => {
        if (bozuk) throw new Error('Köprü cevap vermedi.');
        return web.verify(anahtar, imza, ileti);
      },
    };
    const alici = await imzali((await DeviceIdentity.create('iPhone', 'ios')).identity, randomBytes(32), koprulu);
    const zarf = await sealEnvelope(mac, alici.listedInfo, mesaj);

    bozuk = true;
    await expect(openEnvelope(alici, sadece(mac), zarf)).rejects.toThrow(DsaUnavailableError);
    bozuk = false;
    expect((await openEnvelope(alici, sadece(mac), zarf)).plaintext).toEqual(mesaj);
    // Geçersiz imza yine EnvelopeError
    await expect(openEnvelope(alici, sadece(mac), await sealEnvelope(sahteMac, alici.listedInfo, mesaj))).rejects.toThrow(EnvelopeError);
  });

  it('imzasız zarf, göndericinin imza anahtarı bilinmiyorsa açılmalı: duyurmamış ya da desteklemeyen cihaz (klasik)', async () => {
    const androiddan = await sealEnvelope(android, iphone.listedInfo, mesaj);
    expect(androiddan.sg).toBeUndefined();
    expect((await openEnvelope(iphone, sadece(android), androiddan)).plaintext).toEqual(mesaj);

    // Mac imzalar ama anahtarını henüz duyurmadı: alıcı imzayı doğrulayamaz, yok sayar
    const duyurmamis = await sealEnvelope(mac, iphone.listedInfo, mesaj);
    expect((await openEnvelope(iphone, sadece(mac, mac.publicInfo), duyurmamis)).plaintext).toEqual(mesaj);
  });

  it('imzayı doğrulayamayan alıcı (desteklemeyen çalışma ortamı) imzayı yok saymalı: klasik doğrulamayla açmalı', async () => {
    const zarf = await sealEnvelope(mac, android.publicInfo, mesaj);
    const { sg: _sg, ...imzasiz } = zarf;

    expect((await openEnvelope(android, sadece(mac), zarf)).plaintext).toEqual(mesaj);
    // Bu, geri düşmenin bıraktığı açık: desteklemeyen alıcı imzasız zarfı da kabul eder
    expect((await openEnvelope(android, sadece(mac), imzasiz)).plaintext).toEqual(mesaj);
  });

  it('karma mühürde de imzalamalı; zarfta cihaz kimliği, adı ya da anahtar yok; imza zarfı yaklaşık 6,2 KB büyütmeli', async () => {
    const macKemli = await kemli(mac);
    const iphoneKemli = await kemli(iphone);
    const karma = await sealEnvelope(macKemli, iphoneKemli.listedInfo, mesaj);
    const { sg: _sg, ...imzasiz } = karma;

    expect(karma.kem).toBeDefined();
    expect((await openEnvelope(iphoneKemli, sadece(macKemli), karma)).plaintext).toEqual(mesaj);
    await expect(openEnvelope(iphoneKemli, sadece(macKemli), imzasiz)).rejects.toThrow(EnvelopeError);
    const metin = JSON.stringify(karma);
    for (const parca of [mac.deviceId, iphone.deviceId, 'MacBook', mac.publicKeyOf(DSA.id) as string, macKemli.publicKeyOf(KEM.id) as string]) {
      expect(metin).not.toContain(parca);
    }
    // 4627 baytlık imza, iv ve etiketiyle base64url: 6207 karakter; öğenin adı ve JSON'u ile
    expect(metin.length - JSON.stringify(imzasiz).length).toBeGreaterThan(6200);
    expect(metin.length - JSON.stringify(imzasiz).length).toBeLessThan(6260);
  });

  describe('ortak örnekler (test-verileri/ml-dsa; node:crypto ile, çekirdekten bağımsız)', () => {
    interface Mektup {
      alici: {
        deviceId: string;
        anahtarlar: string;
        kemAnahtarlari: { blob: StoredBlob; acik: { v: 1; keys: Array<{ alg: string; seed: string; publicKey: string }> } };
      };
      gonderen: DevicePublicInfo;
      gonderenGelecek: { name: string; info: DevicePublicInfo };
      duzMetin: string;
      gecerli: Array<{ name: string; envelope: SealedEnvelope }>;
      imzasiz: { name: string; envelope: SealedEnvelope };
      gecersiz: Array<{ name: string; envelope: SealedEnvelope }>;
    }
    const mektup = testVerisi<{ mektup: Mektup }>('ml-dsa/ornekler.json').mektup;
    let alici: DeviceIdentity;
    const gonderen = (bilgi: DevicePublicInfo) => (iddia: DevicePublicInfo) => (iddia.deviceId === bilgi.deviceId ? bilgi : undefined);
    const algKeysOlmadan = (bilgi: DevicePublicInfo, alg: string): DevicePublicInfo => ({
      ...bilgi,
      algKeys: (bilgi.algKeys as AlgKey[]).filter((entry) => entry.alg !== alg),
    });

    beforeAll(async () => {
      const kimlik = await DeviceIdentity.restore(JSON.parse(mektup.alici.anahtarlar).identity);
      let kemliKimlik = kimlik;
      for (const { alg, seed, publicKey } of mektup.alici.kemAnahtarlari.acik.keys) {
        kemliKimlik = await kemliKimlik.withKem(alg, { seed: base64UrlToBytes(seed), publicKey: base64UrlToBytes(publicKey) });
      }
      alici = await imzali(kemliKimlik);
    });

    it('KEM deposu: blob kasa anahtarıyla açılmalı ve açık haline eşit olmalı', async () => {
      const { localKey } = JSON.parse(mektup.alici.anahtarlar) as { localKey: string };
      const cipher = await LocalCipher.fromRawKey(base64UrlToBytes(localKey));
      expect(await cipher.decryptBlob('kem-anahtarlari', mektup.alici.kemAnahtarlari.blob)).toEqual(mektup.alici.kemAnahtarlari.acik);
      // Başka adla açılmaz (bağlam depo adını taşır)
      await expect(cipher.decryptBlob('mlkem-anahtari', mektup.alici.kemAnahtarlari.blob)).rejects.toThrow();
    });

    it('imzalı mektuplar (klasik ve karma mühür) açılmalı ve imza doğrulanmalı: bugünkü gönderenle de, bilinmeyen anahtarı olanla da', async () => {
      expect(alici.deviceId).toBe(mektup.alici.deviceId);
      for (const bilgi of [mektup.gonderen, mektup.gonderenGelecek.info]) {
        expect(await DeviceIdentity.verifyPublicInfo(bilgi)).toBe(true);
        for (const { envelope } of mektup.gecerli) {
          const acilan = await openEnvelope(alici, gonderen(bilgi), envelope);
          expect(bytesToUtf8(acilan.plaintext)).toBe(mektup.duzMetin);
        }
      }
    });

    it.each(mektup.gecersiz.map((ornek) => [ornek.name, ornek.envelope] as const))('reddetmeli: %s', async (_ad, envelope) => {
      await expect(openEnvelope(alici, gonderen(mektup.gonderen), envelope)).rejects.toThrow(EnvelopeError);
      await expect(openEnvelope(alici, gonderen(mektup.gonderenGelecek.info), envelope)).rejects.toThrow(EnvelopeError);
    });

    it('imzasız mektup: göndericinin ML-DSA-87 anahtarı biliniyorsa reddedilmeli, bilinmiyorsa açılmalı', async () => {
      const { envelope } = mektup.imzasiz;
      await expect(openEnvelope(alici, gonderen(mektup.gonderen), envelope)).rejects.toThrow(EnvelopeError);
      await expect(openEnvelope(alici, gonderen(mektup.gonderenGelecek.info), envelope)).rejects.toThrow(EnvelopeError);
      expect(bytesToUtf8((await openEnvelope(alici, gonderen(algKeysOlmadan(mektup.gonderen, DSA.id)), envelope)).plaintext)).toBe(
        mektup.duzMetin
      );
      expect(
        bytesToUtf8((await openEnvelope(alici, gonderen(algKeysOlmadan(mektup.gonderenGelecek.info, DSA.id)), envelope)).plaintext)
      ).toBe(mektup.duzMetin);
    });
  });
});
