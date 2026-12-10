// @vitest-environment node
import { describe, it, expect, beforeAll } from 'vitest';
import { DeviceIdentity } from '@/core/crypto/DeviceIdentity';
import { DeviceRegistry } from '@/core/sync/DeviceRegistry';
import { generateKemKeyPair } from '@/core/crypto/kem';
import { ML_DSA_87, ML_KEM_1024, entryOf } from '@/core/crypto/algorithms';
import { randomBytes } from '@/core/crypto/primitives';
import { base64UrlToBytes, bytesToBase64Url } from '@/core/encoding';
import { HybridLogicalClock } from '@/core/hlc';
import type { DevicePublicInfo, RegistryOp } from '@/core/types';
import { DsaUnavailableError } from '@/core/errors';
import { flipByte } from './coreTestHelpers';
import { type EskiBilgi, type EskiCihaz, type EskiIslemTipi, eskiCihaz, eskiIslem, eskiOzet } from './eskiKuantumTestHelpers';

const KEM = ML_KEM_1024;
const DSA = ML_DSA_87;
/** Üye görünümündeki (ya da duyurudaki) bir algoritmanın anahtarı. */
const kemOf = (bilgi?: DevicePublicInfo) => entryOf(bilgi?.algKeys, KEM.id)?.key;
const dsaOf = (bilgi?: DevicePublicInfo) => entryOf(bilgi?.algKeys, DSA.id)?.key;
const oncekiListe = async (deviceId: string, islemler: RegistryOp[]) => [
  { alg: DSA.id, ops: await DeviceRegistry.priorOpsOf(deviceId, DSA.id, islemler) },
];

describe('DeviceRegistry - Güvenilir cihaz listesi', () => {
  let a: DeviceIdentity;
  let b: DeviceIdentity;
  let c: DeviceIdentity;
  let d: DeviceIdentity;

  beforeAll(async () => {
    a = (await DeviceIdentity.create('Mac', 'macos')).identity;
    b = (await DeviceIdentity.create('iPhone', 'ios')).identity;
    c = (await DeviceIdentity.create('Android', 'android')).identity;
    d = (await DeviceIdentity.create('Tablet', 'android')).identity;
  });

  const ts = (wallMs: number, yapan: DeviceIdentity) =>
    HybridLogicalClock.format({ wallMs, counter: 0, nodeId: yapan.deviceId });
  const ekle = (yapan: DeviceIdentity, hedef: DeviceIdentity, zaman: number) =>
    DeviceRegistry.createAddOp(yapan, hedef.publicInfo, ts(zaman, yapan));
  const cikar = (yapan: DeviceIdentity, hedef: DeviceIdentity, zaman: number) =>
    DeviceRegistry.createRemoveOp(yapan, hedef.deviceId, ts(zaman, yapan));
  const yukle = (kendi: DeviceIdentity, islemler: RegistryOp[]) => DeviceRegistry.load(kendi.publicInfo, islemler);
  const guvenilenler = (registry: DeviceRegistry) =>
    registry.trustedDevices().map((cihaz) => cihaz.deviceId).sort();

  it('başlangıçta sadece kendisine güvenmeli', async () => {
    const registry = await yukle(a, []);

    expect(registry.isTrusted(a.deviceId)).toBe(true);
    expect(registry.isTrusted(b.deviceId)).toBe(false);
    expect(registry.trustedPeers()).toEqual([]);
  });

  it('QR ile eşleşen cihazlar birbirine güvenmeli', async () => {
    // Arrange
    const islemler = [await ekle(a, b, 1), await ekle(b, a, 2)];

    // Act
    const regA = await yukle(a, islemler);
    const regB = await yukle(b, islemler);

    // Assert
    expect(regA.isTrusted(b.deviceId)).toBe(true);
    expect(regB.isTrusted(a.deviceId)).toBe(true);
    expect(regA.getDevice(b.deviceId)).toEqual(b.publicInfo);
    expect(regA.trustedPeers()).toEqual([b.publicInfo]);
  });

  it('güven geçişli olmalı ve eklemelerin zaman sırasına bağlı olmamalı', async () => {
    // A-B eşleşmesi, C'nin A ile eşleşmesinden ÖNCE oldu; C yine de B'ye güvenmeli
    const islemler = [await ekle(a, b, 1), await ekle(b, a, 2), await ekle(a, c, 3), await ekle(c, a, 4)];

    const regC = await yukle(c, islemler);

    expect(regC.isTrusted(a.deviceId)).toBe(true);
    expect(regC.isTrusted(b.deviceId)).toBe(true);
  });

  it('aynı işlem kümesiyle her cihaz aynı güvenilir listeye ulaşmalı', async () => {
    const islemler = [
      await ekle(a, b, 1), await ekle(b, a, 2),
      await ekle(a, c, 3), await ekle(c, a, 4),
      await ekle(c, d, 5), await ekle(d, c, 6),
      await cikar(b, d, 7),
    ];

    const sonuclar = await Promise.all([a, b, c].map(async (kendi) => guvenilenler(await yukle(kendi, islemler))));

    expect(sonuclar[0]).toEqual([a.deviceId, b.deviceId, c.deviceId].sort());
    expect(sonuclar[1]).toEqual(sonuclar[0]);
    expect(sonuclar[2]).toEqual(sonuclar[0]);
  });

  it('çıkarılan cihaza artık güvenilmemeli ve çıkarıldıktan sonraki işlemleri geçersiz olmalı', async () => {
    const islemler = [
      await ekle(a, c, 1), await ekle(c, a, 2),
      await cikar(a, c, 10),
      await ekle(c, d, 12), await ekle(d, c, 13),
    ];

    const regA = await yukle(a, islemler);

    expect(regA.isTrusted(c.deviceId)).toBe(false);
    expect(regA.isTrusted(d.deviceId)).toBe(false);
  });

  it('çıkarılmadan önce yaptığı eklemeler geçerli kalmalı (geriye dönük iptal yok)', async () => {
    const islemler = [
      await ekle(a, c, 1), await ekle(c, a, 2),
      await ekle(c, d, 5), await ekle(d, c, 6),
      await cikar(a, c, 10),
    ];

    const regA = await yukle(a, islemler);

    expect(regA.isTrusted(c.deviceId)).toBe(false);
    expect(regA.isTrusted(d.deviceId)).toBe(true);
    expect(regA.addedBy(c.deviceId)).toContain(d.deviceId);
  });

  describe('yalnız bir cihaz üzerinden tanınan cihazlar (çıkarırken gösterilir; inceleme bulgusu G3)', () => {
    let x: DeviceIdentity;
    beforeAll(async () => {
      // Saldırganın cihazı: adı ve türü de onun beyanıdır
      x = (await DeviceIdentity.create('iPhone', 'ios')).identity;
    });

    const eslestir = async (bir: DeviceIdentity, iki: DeviceIdentity, zaman: number) => [
      await ekle(bir, iki, zaman),
      await ekle(iki, bir, zaman + 1),
    ];
    const bagimlilar = async (kendi: DeviceIdentity, islemler: RegistryOp[], cihaz: DeviceIdentity) =>
      (await yukle(kendi, islemler)).dependentsOf(cihaz.deviceId);

    it('cihazın eklediği cihazlar ve onların ekledikleri sayılmalı', async () => {
      // Mac telefonla, telefon Android'le, Android tabletle eşleşti
      const islemler = [...(await eslestir(a, b, 1)), ...(await eslestir(b, c, 3)), ...(await eslestir(c, d, 5))];

      expect(await bagimlilar(a, islemler, b)).toEqual([c.deviceId, d.deviceId].sort());
      expect(await bagimlilar(a, islemler, c)).toEqual([d.deviceId]);
      expect(await bagimlilar(a, islemler, d)).toEqual([]);
    });

    it('başka bir yoldan da eklenen cihaz sayılmamalı', async () => {
      // Android'i Mac de ekledi; tableti telefonla birlikte Android de ekledi
      const islemler = [
        ...(await eslestir(a, b, 1)),
        ...(await eslestir(b, c, 3)),
        ...(await eslestir(a, c, 5)),
        ...(await eslestir(b, d, 7)),
        ...(await eslestir(c, d, 9)),
      ];

      expect(await bagimlilar(a, islemler, b)).toEqual([]);
    });

    it('bu cihaz hiç sayılmamalı: her cihaz kendi bakışından, o cihaz üzerinden tanıdıklarını görür', async () => {
      // Tablet (C) kasaya telefon (B) üzerinden katıldı: Mac'i de telefon üzerinden tanır
      const islemler = [...(await eslestir(a, b, 1)), ...(await eslestir(b, c, 3))];

      expect(await bagimlilar(a, islemler, b)).toEqual([c.deviceId]);
      expect(await bagimlilar(c, islemler, b)).toEqual([a.deviceId]);
    });

    it('bu cihaz, listede olmayan ve çıkarılmış cihaz için boş olmalı', async () => {
      const islemler = [...(await eslestir(a, b, 1)), ...(await eslestir(b, c, 3)), await cikar(a, b, 10)];

      expect(await bagimlilar(a, islemler, a)).toEqual([]);
      expect(await bagimlilar(a, islemler, d)).toEqual([]);
      expect(await bagimlilar(a, islemler, b)).toEqual([]);
    });

    it('ele geçirilen telefonun geriye tarihli eklediği cihaz gösterilmeli; birlikte çıkarılınca güvenilmemeli', async () => {
      // Saldırgan telefonla (B) kendi cihazını ekler; zaman damgası imzalayanın beyanıdır, eşleşmeden eski tarih atar
      const islemler = [...(await eslestir(a, b, 5)), await ekle(b, x, 2), await ekle(x, b, 2)];
      expect(await bagimlilar(a, islemler, b)).toEqual([x.deviceId]);

      // Sadece telefon çıkarılırsa saldırganın cihazı listede kalır (çıkarma geriye dönük değil)
      const yalniz = await yukle(a, [...islemler, await cikar(a, b, 10)]);
      expect(yalniz.isTrusted(x.deviceId)).toBe(true);
      // Gösterilen cihaz da seçilip birlikte çıkarılınca kalmaz
      const birlikte = await yukle(a, [...islemler, await cikar(a, b, 10), await cikar(a, x, 11)]);
      expect(birlikte.isTrusted(b.deviceId)).toBe(false);
      expect(birlikte.isTrusted(x.deviceId)).toBe(false);
    });
  });

  it('çıkarılan cihaz yeniden eklenememeli', async () => {
    const islemler = [
      await ekle(a, b, 1), await ekle(b, a, 2),
      await ekle(a, c, 3), await cikar(a, c, 5),
      await ekle(b, c, 7),
    ];

    const regA = await yukle(a, islemler);

    expect(regA.isTrusted(c.deviceId)).toBe(false);
  });

  it('kendisi çıkarılan cihaz bunu bilmeli', async () => {
    const islemler = [await ekle(a, c, 1), await ekle(c, a, 2), await cikar(a, c, 5)];

    expect((await yukle(c, islemler)).isSelfRemoved()).toBe(true);
    expect((await yukle(a, islemler)).isSelfRemoved()).toBe(false);
  });

  describe('kendini çıkarma (Bu cihazdaki kasayı sil, KASA_VE_ANAHTARLAR.md 3.16)', () => {
    let yeni1: DeviceIdentity;
    let yeni2: DeviceIdentity;
    beforeAll(async () => {
      yeni1 = (await DeviceIdentity.create('Yeni 1', 'android')).identity;
      yeni2 = (await DeviceIdentity.create('Yeni 2', 'android')).identity;
    });

    /** Mac, iPhone ve Tablet aynı kasada; Tablet kasasını silmeden önce kendini çıkarır (yapan ve hedef Tablet). */
    const kasa = async () => [await ekle(a, b, 1), await ekle(b, a, 1), await ekle(a, d, 2), await ekle(d, a, 2)];

    it('cihazın kendini çıkarması olağan çıkarma gibi kabul edilmeli: her cihazda listeden düşmeli', async () => {
      const ayrilis = await cikar(d, d, 10);
      const islemler = [...(await kasa()), ayrilis];

      expect(await DeviceRegistry.verifyOp(ayrilis)).toBe(true);
      for (const kendi of [a, b]) {
        const registry = await yukle(kendi, islemler);
        expect(registry.isTrusted(d.deviceId)).toBe(false);
        expect(guvenilenler(registry)).toEqual([a.deviceId, b.deviceId].sort());
      }
      // Kendi görünümünde de çıkarılmıştır (cihaz zaten kasasını siler)
      expect((await yukle(d, islemler)).isSelfRemoved()).toBe(true);
      // Sırasız gelse de sonuç aynı
      const registry = await yukle(a, []);
      await registry.addOps([ayrilis]);
      await registry.addOps(await kasa());
      expect(registry.isTrusted(d.deviceId)).toBe(false);
    });

    it('başkası adına uydurulamamalı: imzası yapanın olmayan ya da hedefi değiştirilen ayrılış reddedilmeli', async () => {
      const islemler = await kasa();
      // iPhone, Tablet'i kendisi çıkarabilir (olağan çıkarma) ama işlemi Tablet'in ayrılışı gibi gösteremez
      const iphoneninki = await cikar(b, d, 10);
      const ayrilis = await cikar(d, d, 11);
      const uydurmalar: RegistryOp[] = [
        { ...iphoneninki, actor: d.publicInfo },
        // Ayrılan cihazın imzası başkasını çıkarmaya taşınamaz
        { ...ayrilis, targetId: a.deviceId },
        { ...ayrilis, signature: iphoneninki.signature },
      ];
      const registry = await yukle(a, islemler);

      for (const uydurma of uydurmalar) expect(await DeviceRegistry.verifyOp(uydurma)).toBe(false);
      expect(await registry.addOps(uydurmalar)).toEqual([]);
      expect(registry.isTrusted(d.deviceId)).toBe(true);
      expect(registry.isSelfRemoved()).toBe(false);
      // Listede olmayan cihazın kendini çıkarması etkisizdir
      await registry.addOps([await cikar(c, c, 12)]);
      expect(guvenilenler(registry)).toEqual([a.deviceId, b.deviceId, d.deviceId].sort());
    });

    it('ayrılan cihazın eklediği cihazlar listede kalmalı (çıkarma geriye dönük değil, G3)', async () => {
      // Android kasaya Tablet üzerinden katıldı
      const islemler = [...(await kasa()), await ekle(d, c, 5), await ekle(c, d, 5), await cikar(d, d, 10)];

      const registry = await yukle(a, islemler);

      expect(registry.isTrusted(d.deviceId)).toBe(false);
      expect(registry.isTrusted(c.deviceId)).toBe(true);
      expect(registry.addedBy(d.deviceId)).toEqual([c.deviceId]);
      expect(registry.dependentsOf(c.deviceId)).toEqual([]);
    });

    it('ayrılma anı işlemin kendi anıdır: o andaki ve sonraki işlemleri geçersiz, öncekiler geçerli', async () => {
      // Aynı HLC'li ikinci işlem gerçekte olmaz (saat artar); kuralın sınırı: çıkarılma anındaki işlem sayılmaz
      const islemler = [...(await kasa()), await ekle(d, c, 9), await cikar(d, d, 10), await ekle(d, yeni1, 10), await ekle(d, yeni2, 11)];

      const registry = await yukle(a, islemler);

      expect(registry.isTrusted(c.deviceId)).toBe(true);
      expect(registry.isTrusted(yeni1.deviceId)).toBe(false);
      expect(registry.isTrusted(yeni2.deviceId)).toBe(false);
      // Daha önce başkası çıkardıysa ayrılış bir şey değiştirmez: çıkarılma anı ilki
      const once = await yukle(a, [...(await kasa()), await ekle(d, c, 9), await cikar(b, d, 8), await cikar(d, d, 10)]);
      expect(once.isTrusted(d.deviceId)).toBe(false);
      expect(once.isTrusted(c.deviceId)).toBe(false);
    });
  });

  it('güvenilmeyen bir cihazın çıkarma işlemi yok sayılmalı', async () => {
    const islemler = [await ekle(a, b, 1), await ekle(b, a, 2), await cikar(d, b, 3)];

    const regA = await yukle(a, islemler);

    expect(regA.isTrusted(b.deviceId)).toBe(true);
  });

  it('önce çıkarılan cihaz, sonra yaptığı çıkarma işlemiyle başkasını çıkaramamalı', async () => {
    // B, C'yi 7'de çıkarıyor; C, D'yi 10'da çıkarmaya çalışıyor ama 7'den beri güvenilmiyor
    const islemler = [
      await ekle(a, b, 1), await ekle(b, a, 2),
      await ekle(a, c, 3), await ekle(c, a, 4),
      await ekle(a, d, 5), await ekle(d, a, 6),
      await cikar(b, c, 7), await cikar(c, d, 10),
    ];

    const regA = await yukle(a, islemler);

    expect(regA.isTrusted(b.deviceId)).toBe(true);
    expect(regA.isTrusted(c.deviceId)).toBe(false);
    expect(regA.isTrusted(d.deviceId)).toBe(true);
  });

  describe('karşılıklı çıkarma: damgalar ne olursa olsun ikisi de çıkar (inceleme bulgusu S1)', () => {
    // Mac (A) ile iPhone (B) ve Android (C) eşleşmiş
    const kasa = async () => [
      await ekle(a, b, 1), await ekle(b, a, 2),
      await ekle(a, c, 3), await ekle(c, a, 4),
    ];

    it('çıkarılan cihaz, kendisini çıkaranı geriye tarihli çıkararak listede kalamamalı', async () => {
      // Kullanıcı Mac'ten iPhone'u 100'de çıkarıyor; anahtarları elde kalan iPhone, Mac'i 99'da çıkarmış gibi imzalıyor
      const islemler = [...(await kasa()), await cikar(a, b, 100), await cikar(b, a, 99)];

      // Çıkarmayı henüz duymamış Android'e verse de aynı sonuç: işlem kümesi her cihazda aynı listeye varır
      const regC = await yukle(c, islemler);
      expect(regC.isTrusted(b.deviceId)).toBe(false);
      expect(regC.isTrusted(a.deviceId)).toBe(false);
      expect(regC.isSelfRemoved()).toBe(false);
      const regA = await yukle(a, islemler);
      expect(regA.isTrusted(b.deviceId)).toBe(false);
      expect(regA.isSelfRemoved()).toBe(true);
    });

    it('sonradan karşı çıkarma da sayılmalı: ikisi de düşmeli', async () => {
      // B, C'yi 5'te çıkarıyor; çıkarılan C, B'yi 10'da çıkarıyor
      const regA = await yukle(a, [...(await kasa()), await cikar(b, c, 5), await cikar(c, b, 10)]);

      expect(regA.isTrusted(b.deviceId)).toBe(false);
      expect(regA.isTrusted(c.deviceId)).toBe(false);
      expect(regA.isRemoved(b.deviceId)).toBe(true);
    });

    it('istisna yalnız ikisi arasında: çıkaranı başkası daha önce çıkardıysa çıkarması sayılmamalı', async () => {
      // Android, Mac'i 50'de çıkarmış; Mac'in 100'deki çıkarması sayılmaz, iPhone'un 99'daki karşı çıkarması bir şey değiştirmez
      const islemler = [...(await kasa()), await cikar(c, a, 50), await cikar(a, b, 100), await cikar(b, a, 99)];

      const regC = await yukle(c, islemler);
      expect(regC.isTrusted(a.deviceId)).toBe(false);
      expect(regC.isTrusted(b.deviceId)).toBe(true);
    });

    it('kendini çıkaran cihaz (3.16) sonra kimseyi çıkaramamalı', async () => {
      const regA = await yukle(a, [...(await kasa()), await cikar(b, b, 5), await cikar(b, c, 6)]);

      expect(regA.isTrusted(b.deviceId)).toBe(false);
      expect(regA.isTrusted(c.deviceId)).toBe(true);
    });
  });

  describe('ad ve tür cihazın kendi beyanı (inceleme bulgusu S9)', () => {
    it('başka bir üye cihazı başka adla yeniden ekleyerek onu yanlış gösterememeli', async () => {
      const islemler = [
        await ekle(a, b, 1), await ekle(b, a, 2),
        await ekle(a, c, 3), await ekle(c, a, 4),
        // Ele geçmiş iPhone, Mac'i ileri tarihli bir eklemeyle "Eski telefon" gösteriyor; kullanıcı yanlış cihazı çıkarırdı
        await DeviceRegistry.createAddOp(b, { ...a.publicInfo, name: 'Eski telefon', platform: 'android' }, ts(50, b)),
      ];

      const regC = await yukle(c, islemler);
      expect(regC.getDevice(a.deviceId)?.name).toBe('Mac');
      expect(regC.getDevice(a.deviceId)?.platform).toBe('macos');
    });

    it('cihazın yeni adı (kendi duyurusu) görünmeli; kendi işlemi henüz gelmemiş cihaz onu ekleyenin bildirdiğiyle', async () => {
      const yeniAd = a.withName('Mac mini');
      const islemler = [await ekle(a, b, 1), await ekle(b, a, 2), await DeviceRegistry.createAddOp(yeniAd, yeniAd.publicInfo, ts(5, a))];

      expect((await yukle(b, islemler)).getDevice(a.deviceId)?.name).toBe('Mac mini');
      // Mac, Android'i ekledi; Android'in kendi işlemi iPhone'a henüz gelmedi
      const regB = await yukle(b, [...islemler, await ekle(a, c, 6)]);
      expect(regB.getDevice(c.deviceId)?.name).toBe('Android');
      expect((await yukle(b, [...islemler, await ekle(a, c, 6), await ekle(c, a, 7)])).getDevice(c.deviceId)?.platform).toBe('android');
    });
  });

  it('sonradan çıkarılan cihazın daha önceki çıkarma işlemi geçerli kalmalı', async () => {
    const islemler = [
      await ekle(a, b, 1), await ekle(b, a, 2),
      await ekle(a, c, 3), await ekle(c, a, 4),
      await cikar(b, c, 5), await cikar(a, b, 10),
    ];

    const regA = await yukle(a, islemler);

    expect(regA.isTrusted(b.deviceId)).toBe(false);
    expect(regA.isTrusted(c.deviceId)).toBe(false);
  });

  it('işlemler sırasız gelse de sonuç değişmemeli', async () => {
    const registry = await yukle(a, []);

    // C'nin D'yi eklemesi, A'nın C'yi eklemesinden önce ulaşıyor
    await registry.addOps([await ekle(c, d, 5)]);
    expect(registry.isTrusted(d.deviceId)).toBe(false);

    await registry.addOps([await ekle(a, c, 6)]);
    expect(registry.isTrusted(c.deviceId)).toBe(true);
    expect(registry.isTrusted(d.deviceId)).toBe(true);
  });

  it('değiştirilmiş veya sahte işlemleri reddetmeli', async () => {
    const islem = await ekle(a, b, 1);
    const registry = await yukle(a, []);
    const bozuklar: RegistryOp[] = [
      { ...islem, hlc: ts(2, a) },
      { ...islem, target: c.publicInfo, targetId: c.deviceId },
      { ...islem, actor: b.publicInfo },
      { ...islem, signature: flipByte(islem.signature) },
      { ...islem, opId: 'baska-islem-kimligi1' },
      { ...islem, kind: 'remove' },
    ];

    expect(await registry.addOps(bozuklar)).toEqual([]);
    expect(registry.isTrusted(b.deviceId)).toBe(false);
    expect(await DeviceRegistry.verifyOp(islem)).toBe(true);
  });

  it('aynı işlemi iki kez eklemek etkisiz olmalı', async () => {
    const islem = await ekle(a, b, 1);
    const registry = await yukle(a, []);

    expect(await registry.addOps([islem])).toHaveLength(1);
    expect(await registry.addOps([islem])).toHaveLength(0);
    expect(registry.getOps()).toHaveLength(1);
    expect(registry.hasOp(islem.opId)).toBe(true);
  });

  it('doğrulanamayan cihaz bilgisini eklemeyi reddetmeli', async () => {
    await expect(
      DeviceRegistry.createAddOp(a, { ...b.publicInfo, deviceId: c.deviceId }, ts(1, a))
    ).rejects.toThrow();
  });

  describe('boyut sınırları (inceleme bulgusu S24)', () => {
    /** Adı uydurulmuş uzunlukta (uygulama 40 harfle sınırlar) kendi duyurusu: boyu aşağı yukarı adınınki kadar. */
    const uzunAdli = (yapan: DeviceIdentity, harf: number, zaman: number) =>
      DeviceRegistry.createAddOp(yapan, { ...yapan.publicInfo, name: 'x'.repeat(harf) }, ts(zaman, yapan));

    it('256 KiB\'ı aşan işlem reddedilmeli (uzun ad ya da aktarıcının eklediği alan); küçük bilinmeyen alan korunmalı', async () => {
      const registry = await yukle(a, [await ekle(a, b, 1), await ekle(b, a, 1)]);
      const buyuk = await uzunAdli(b, 300_000, 2);
      const dolgulu = { ...(await ekle(b, c, 3)), dolgu: 'x'.repeat(300_000) };
      const kucukDolgulu = { ...(await ekle(b, d, 4)), dolgu: 'x'.repeat(1000) };

      expect(await DeviceRegistry.verifyOp(buyuk)).toBe(false);
      expect(await DeviceRegistry.verifyOp(dolgulu)).toBe(false);
      const sonuc = await registry.merge([buyuk, dolgulu, kucukDolgulu], { remote: true });

      expect(sonuc.accepted).toEqual([kucukDolgulu]);
      expect(registry.getDevice(b.deviceId)?.name).toBe('iPhone');
      expect(registry.isTrusted(c.deviceId)).toBe(false);
      expect(registry.isTrusted(d.deviceId)).toBe(true);
      // Alanların izin verdiği en uzun önceki işlem listesi (4096 özet, ~190 KB) sınırın altında kalır
      const enUzunListe = { alg: DSA.id, ops: Array.from({ length: 4096 }, (_, sira) => String(sira).padStart(43, 'A')) };
      expect(await DeviceRegistry.verifyOp(await DeviceRegistry.createAddOp(b, { ...b.publicInfo, priorOps: [enUzunListe] }, ts(5, b)))).toBe(true);
    });

    it('başkasından gelen, listede olmayanın işlemlerinden en çok 2 MiB saklanmalı; üye olunca alınmalı; açılışta atılmamalı', async () => {
      const registry = await yukle(a, [await ekle(a, b, 1), await ekle(b, a, 1)]);
      const yabancilar = await Promise.all(
        Array.from({ length: 12 }, async (_, sira) => (await DeviceIdentity.create(`yabancı-${sira}`, 'android')).identity)
      );
      // Ele geçmiş üyenin aktardığı, kasada olmayan kimliklerin işlemleri: her biri ~200 KB, ancak 10 tanesi sığar
      const islemler = await Promise.all(yabancilar.map((yabanci, sira) => uzunAdli(yabanci, 200_000, 10 + sira)));

      const sonuc = await registry.merge(islemler, { remote: true });

      expect(sonuc.accepted).toEqual(islemler.slice(0, 10));
      expect(registry.getOps()).toHaveLength(12);
      // Üyenin işlemi sınırdan etkilenmez
      expect((await registry.merge([await ekle(b, c, 30)], { remote: true })).accepted).toHaveLength(1);
      // Alınmayan işlem, sahibi üye olunca (onu ekleyen işlemle birlikte ya da sonra gelirse) alınır
      expect((await registry.merge([await ekle(b, yabancilar[11], 31), islemler[11]], { remote: true })).accepted).toHaveLength(2);
      expect(registry.isTrusted(yabancilar[11].deviceId)).toBe(true);
      // Sınır yalnız başkasından gelene: depodaki işlemler açılışta atılmaz
      const yeniden = await yukle(a, [...registry.getOps(), islemler[10]]);
      expect(yeniden.removedOnLoad).toEqual([]);
      expect(yeniden.getOps()).toHaveLength(registry.getOps().length + 1);
    });
  });

  describe('cihazı kasaya ekleyen (Cihazlar ekranı ve yeni cihaz bildirimi; inceleme bulgusu H1)', () => {
    const ekleyen = (registry: DeviceRegistry, cihaz: DeviceIdentity) => {
      const giris = registry.introducer(cihaz.deviceId);
      return giris && { by: giris.by.deviceId, hlc: giris.hlc };
    };

    it('eşleşmede iki taraf birbirini ekler: ekleyen, kendi duyurusuyla listede daha önce görünen kurucudur', async () => {
      // Yeni cihaz QR'a güvenip önce ekler (joinVault), kurucu onaydan sonra
      const islemler = [await ekle(a, a, 1), await ekle(b, a, 5), await ekle(a, b, 6)];
      for (const kendi of [a, b]) {
        const registry = await yukle(kendi, islemler);
        expect(ekleyen(registry, b)).toEqual({ by: a.deviceId, hlc: ts(6, a) });
        expect(registry.introducer(a.deviceId)).toBeUndefined();
      }
    });

    it('kurucunun duyurusu yoksa (iki taraf ilk kez aynı eşleşmede) ekleyen sonraki işlemin sahibidir', async () => {
      const islemler = [await ekle(b, a, 5), await ekle(a, b, 6)];
      const registry = await yukle(c, [...islemler, await ekle(a, c, 9), await ekle(c, a, 8)]);
      expect(ekleyen(registry, b)).toEqual({ by: a.deviceId, hlc: ts(6, a) });
      expect(registry.introducer(a.deviceId)).toBeUndefined();
    });

    it('kasadaki cihazın eklediği yeni cihaz: yeni cihazın kendi işlemi daha önce imzalansa da ekleyen eski üyedir', async () => {
      const islemler = [await ekle(a, a, 1), await ekle(b, a, 5), await ekle(a, b, 6), await ekle(c, b, 20), await ekle(b, c, 21)];
      const registry = await yukle(a, islemler);
      expect(ekleyen(registry, c)).toEqual({ by: b.deviceId, hlc: ts(21, b) });
      // Sonraki eşleşmede C'nin B'yi eklemesi B'nin ekleyenini değiştirmez
      expect(ekleyen(registry, b)).toEqual({ by: a.deviceId, hlc: ts(6, a) });
    });

    it('kasadan olmayan bir cihazın imzaladığı ekleme ekleyen sayılmaz; listede olmayan cihazın ekleyeni yok', async () => {
      const islemler = [await ekle(a, a, 1), await ekle(b, a, 5), await ekle(a, b, 6), await ekle(d, c, 2), await ekle(d, b, 3)];
      const registry = await yukle(a, islemler);
      expect(ekleyen(registry, b)).toEqual({ by: a.deviceId, hlc: ts(6, a) });
      expect(registry.introducer(c.deviceId)).toBeUndefined();
    });

    it('ekleyen sonradan çıkarılsa da eklediği cihazın ekleyeni olarak kalır', async () => {
      const islemler = [await ekle(a, a, 1), await ekle(b, a, 5), await ekle(a, b, 6), await ekle(c, b, 10), await ekle(b, c, 11), await cikar(a, b, 30)];
      const registry = await yukle(a, islemler);
      expect(registry.isTrusted(c.deviceId)).toBe(true);
      expect(ekleyen(registry, c)).toEqual({ by: b.deviceId, hlc: ts(11, b) });
      expect(registry.introducer(b.deviceId)).toBeUndefined();
    });
  });

  describe('ML-KEM anahtarının duyurulması', () => {
    let bKemli: DeviceIdentity;

    beforeAll(async () => {
      bKemli = await b.withKem(KEM.id, await generateKemKeyPair(KEM));
    });

    const duyur = (cihaz: DeviceIdentity, zaman: number) => DeviceRegistry.createAddOp(cihaz, cihaz.listedInfo, ts(zaman, cihaz));

    it('ML-KEM anahtarı cihazın kendi işleminden alınmalı; sonraki bir ekleme onu silmemeli', async () => {
      const islemler = [await ekle(a, b, 1), await ekle(b, a, 1), await duyur(bKemli, 2)];
      // Mac iPhone'u sonradan (ör. yeniden eşleşmede) ML-KEM anahtarı olmadan bir daha ekler
      const sonraki = await ekle(a, b, 3);

      const registry = await yukle(c, [await ekle(c, a, 0), ...islemler, sonraki]);
      const kendi = await yukle(a, [...islemler, sonraki]);

      for (const gorunum of [registry, kendi]) {
        expect(kemOf(gorunum.getDevice(b.deviceId))).toBe(bKemli.publicKeyOf(KEM.id));
      }
    });

    it('başka bir cihaz bir cihaza ML-KEM anahtarı uyduramamalı', async () => {
      const sahteAnahtar = bytesToBase64Url((await generateKemKeyPair(KEM)).publicKey);
      const sahte = await DeviceRegistry.createAddOp(a, { ...b.publicInfo, algKeys: [{ alg: KEM.id, key: sahteAnahtar }] }, ts(5, a));

      const registry = await yukle(c, [await ekle(c, a, 0), sahte]);

      expect(registry.isTrusted(b.deviceId)).toBe(true);
      expect(kemOf(registry.getDevice(b.deviceId))).toBeUndefined();
    });

    it('cihazın ML-KEM anahtarı olmayan son duyurusu anahtarı geri çekmeli', async () => {
      const islemler = [await ekle(a, b, 1), await duyur(bKemli, 2), await duyur(b, 3)];

      const registry = await yukle(a, islemler);

      expect(kemOf(registry.getDevice(b.deviceId))).toBeUndefined();
    });

    it('cihaz kendi en son duyurusunu bilmeli; kendini eklemesi eklediği cihazlardan sayılmamalı', async () => {
      const islemler = [await ekle(a, b, 1), await ekle(b, a, 1), await duyur(bKemli, 2)];

      const bGorunumu = await yukle(b, islemler);
      const yeni = await yukle(b, [...islemler, await duyur(bKemli.withName('Deniz’in iPhone’u'), 4)]);

      expect((await yukle(b, [])).announcedSelf()).toBeUndefined();
      expect(kemOf(bGorunumu.announcedSelf())).toBe(bKemli.publicKeyOf(KEM.id));
      expect(yeni.announcedSelf()?.name).toBe('Deniz’in iPhone’u');
      expect(bGorunumu.addedBy(b.deviceId)).toEqual([a.deviceId]);
    });
  });

  describe('ML-DSA-87: kuantuma dayanıklı imza ve düşürmeye karşı kurallar (3.14)', () => {
    let aPq: DeviceIdentity;
    let bPq: DeviceIdentity;
    /**
     * Kuantum bilgisayarı olan saldırgan: iPhone'un klasik anahtarlarını (ECDSA) Shor'la bulmuş, ML-DSA anahtarını bilemez;
     * kendi ML-DSA anahtarıyla imzalar.
     */
    let bSahte: DeviceIdentity;

    beforeAll(async () => {
      aPq = await a.withSignature(DSA.id, randomBytes(32));
      bPq = await b.withSignature(DSA.id, randomBytes(32));
      bSahte = await b.withSignature(DSA.id, randomBytes(32));
    });

    /** ML-DSA'yı doğrulayabilen cihazın görünümü (çalışma ortamı destekliyor). */
    const dogrulayan = (kendi: DeviceIdentity, islemler: RegistryOp[]) =>
      DeviceRegistry.load(kendi.publicInfo, islemler, DeviceRegistry.optionsFor(aPq));
    /** Cihazın kendi duyurusu; ilk ML-DSA duyurusunda anahtarsız imzaladığı önceki işlemleri de onaylar. */
    const duyur = async (cihaz: DeviceIdentity, zaman: number, onceki: RegistryOp[] = []) =>
      DeviceRegistry.createAddOp(
        cihaz,
        { ...cihaz.listedInfo, ...(onceki.length > 0 && { priorOps: await oncekiListe(cihaz.deviceId, onceki) }) },
        ts(zaman, cihaz)
      );
    const imzasiz = ({ algSignatures: _imza, ...islem }: RegistryOp): RegistryOp => islem;
    /** Mac ile iPhone eşleşmiş, iPhone anahtarını duyurmuş (eşleşmedeki klasik işlemini onaylayarak). */
    const duyurulmus = async () => {
      const eslesme = [await ekle(a, b, 1), await ekle(b, a, 1)];
      return [...eslesme, await duyur(bPq, 2, eslesme)];
    };

    it('duyuru hem klasik hem ML-DSA anahtarıyla imzalı olmalı; anahtar listede görünmeli, cihaz kimliği değişmemeli', async () => {
      const islemler = await duyurulmus();
      const duyuru = islemler[2];
      const registry = await dogrulayan(a, islemler);

      expect(typeof duyuru.signature).toBe('string');
      expect(duyuru.algSignatures?.map((imza) => imza.alg)).toEqual([DSA.id]);
      expect(bPq.deviceId).toBe(b.deviceId);
      expect(registry.getDevice(b.deviceId)?.deviceId).toBe(b.deviceId);
      expect(dsaOf(registry.getDevice(b.deviceId))).toBe(bPq.publicKeyOf(DSA.id));
      // Onay listesi cihaz bilgisine taşınmaz
      expect(registry.getDevice(b.deviceId)?.priorOps).toBeUndefined();
      // Klasik imzası bozuk duyuru ML-DSA imzası tutsa da geçersiz
      expect(await (await dogrulayan(a, islemler.slice(0, 2))).addOps([{ ...duyuru, signature: flipByte(duyuru.signature) }])).toEqual([]);
    });

    it('anahtarı bilinen cihazın ML-DSA imzası silinmiş işlemi reddedilmeli; imzalı hali kabul edilmeli', async () => {
      const registry = await dogrulayan(a, await duyurulmus());
      const islem = await ekle(bPq, c, 3);

      expect(await registry.addOps([imzasiz(islem)])).toEqual([]);
      expect(registry.isTrusted(c.deviceId)).toBe(false);
      expect(await registry.addOps([islem])).toHaveLength(1);
      expect(registry.isTrusted(c.deviceId)).toBe(true);
    });

    it('başka bir ML-DSA anahtarıyla (klasik anahtarı kırılmış cihaz adına) imzalanan işlem reddedilmeli', async () => {
      const registry = await dogrulayan(a, await duyurulmus());

      expect(await registry.addOps([await ekle(bSahte, d, 3), await cikar(bSahte, a, 4)])).toEqual([]);
      expect(registry.isTrusted(d.deviceId)).toBe(false);
      expect(registry.isSelfRemoved()).toBe(false);
    });

    it('kendini çıkarma (3.16): anahtarı bilinen cihazın ayrılışı ML-DSA ile de imzalı olmalı; klasik uydurması reddedilmeli', async () => {
      const islemler = await duyurulmus();
      const ayrilis = await cikar(bPq, b, 10);
      expect(entryOf(ayrilis.algSignatures, DSA.id)).toBeDefined();

      // Kuantum bilgisayarlı saldırgan iPhone'un klasik anahtarıyla "iPhone ayrıldı" uyduramaz
      const registry = await dogrulayan(a, islemler);
      expect(await registry.addOps([imzasiz(ayrilis), await cikar(bSahte, b, 11)])).toEqual([]);
      expect(registry.isTrusted(b.deviceId)).toBe(true);
      // Gerçeği kabul edilir; aynı işlem kümesiyle doğrulamayan cihaz da aynı sonuca varır
      expect(await registry.addOps([ayrilis])).toHaveLength(1);
      expect(registry.isTrusted(b.deviceId)).toBe(false);
      expect((await yukle(a, [...islemler, ayrilis])).isTrusted(b.deviceId)).toBe(false);
    });

    it('karşılıklı çıkarma (inceleme bulgusu S1): ML-DSA kurallarıyla da ikisi de düşmeli', async () => {
      // iPhone anahtarını duyurmuş; Mac onu 100'de çıkarıyor, iPhone kendi ML-DSA anahtarıyla Mac'i 99'da çıkarıyor
      const islemler = [...(await duyurulmus()), await cikar(a, b, 100), await cikar(bPq, a, 99)];
      const registry = await dogrulayan(a, islemler);

      expect(registry.isTrusted(b.deviceId)).toBe(false);
      expect(registry.isSelfRemoved()).toBe(true);
      expect((await yukle(a, islemler)).isTrusted(b.deviceId)).toBe(false);
    });

    it('anahtar kaldırılamamalı: anahtarsız duyuru (klasik ya da ML-DSA ile imzalı) reddedilmeli, anahtar kalmalı', async () => {
      const registry = await dogrulayan(a, await duyurulmus());
      const klasik = await duyur(b, 5);
      const anahtarsiz = await DeviceRegistry.createAddOp(bPq, b.publicInfo, ts(6, b));

      expect(entryOf(anahtarsiz.algSignatures, DSA.id)).toBeDefined();
      expect(await registry.addOps([klasik, anahtarsiz])).toEqual([]);
      expect(dsaOf(registry.getDevice(b.deviceId))).toBe(bPq.publicKeyOf(DSA.id));
    });

    it('anahtar sessizce değiştirilememeli: başka anahtarı duyuran işlem (kendi anahtarıyla kanıtlı) sayılmamalı, çelişki görünmeli', async () => {
      const registry = await dogrulayan(a, await duyurulmus());
      const degisim = await duyur(bSahte, 7);

      // Saklanır (çelişkinin kanıtı) ama sayılmaz: anahtar ilk duyurudaki kalır
      await registry.addOps([degisim]);
      expect(dsaOf(registry.getDevice(b.deviceId))).toBe(bPq.publicKeyOf(DSA.id));
      expect(registry.keyConflicts()).toEqual([{ deviceId: b.deviceId, reportedBy: [b.deviceId] }]);
      // Sırası ne olursa olsun: ilk duyuru geçerli kalır, sonradan gelen değişim sayılmaz
      const yeniden = await dogrulayan(c, [await ekle(c, a, 0), ...(await duyurulmus()), degisim]);
      expect(dsaOf(yeniden.getDevice(b.deviceId))).toBe(bPq.publicKeyOf(DSA.id));
      expect(yeniden.keyConflicts().map((celiski) => celiski.deviceId)).toEqual([b.deviceId]);
      // Değişimle gelen adın da sayılmadığı: cihaz bilgisi ilk duyurudaki gibi
      expect(yeniden.getDevice(b.deviceId)?.name).toBe(bPq.publicInfo.name);
    });

    it('ML-DSA kanıtı olmayan duyuru (anahtar var ama imzası yok ya da tutmuyor) kabul edilmemeli, anahtar sabitlenmemeli', async () => {
      const eslesme = [await ekle(a, b, 1), await ekle(b, a, 1)];
      const kanitsiz = await DeviceRegistry.createAddOp(b, { ...b.publicInfo, algKeys: [{ alg: DSA.id, key: bPq.publicKeyOf(DSA.id) as string }] }, ts(2, b));
      const gercek = await duyur(bPq, 2, eslesme);
      const registry = await dogrulayan(a, eslesme);

      expect(kanitsiz.algSignatures).toBeUndefined();
      expect(await registry.addOps([kanitsiz, imzasiz(gercek), { ...gercek, algSignatures: [{ alg: DSA.id, sig: flipByte(gercek.algSignatures?.[0].sig as string) }] }])).toEqual([]);
      expect(dsaOf(registry.getDevice(b.deviceId))).toBeUndefined();
      // Anahtar sabitlenmediği için iPhone'un klasik işlemleri hâlâ geçer (henüz duyurmamış cihaz gibi)
      expect(await registry.addOps([await ekle(b, c, 3)])).toHaveLength(1);
    });

    it('duyurudan önceki klasik işlemler onay listesiyle geçerli kalmalı; listede olmayan geriye tarihli klasik işlem düşmeli', async () => {
      const once = [await ekle(a, b, 1), await ekle(b, a, 1), await ekle(b, c, 2)];
      const duyuru = await duyur(bPq, 5, once);
      // Saldırgan iPhone'un klasik anahtarıyla duyurudan önceye tarihli bir ekleme uydurur
      const uydurma = await ekle(b, d, 3);

      const registry = await dogrulayan(a, [...once, duyuru, uydurma]);

      expect(registry.isTrusted(c.deviceId)).toBe(true);
      expect(registry.isTrusted(d.deviceId)).toBe(false);
      expect(registry.hasOp(uydurma.opId)).toBe(false);
    });

    it('duyuru, kendisinden önce kabul edilmiş ama onaylanmamış klasik işlemi düşürmeli: depodan silinmek üzere bildirilir', async () => {
      const once = [await ekle(a, b, 1), await ekle(b, a, 1)];
      const uydurma = await ekle(b, d, 3);
      const registry = await dogrulayan(a, [...once, uydurma]);
      expect(registry.isTrusted(d.deviceId)).toBe(true);

      const sonuc = await registry.merge([await duyur(bPq, 5, once)]);

      expect(sonuc.accepted).toHaveLength(1);
      expect(sonuc.removed).toEqual([uydurma.opId]);
      expect(registry.isTrusted(d.deviceId)).toBe(false);
      expect(registry.getOps().map((op) => op.opId)).not.toContain(uydurma.opId);
    });

    it('depodan açılırken geçersiz kalmış işlem de bildirilmeli (çalışma ortamı ML-DSA desteği kazandı)', async () => {
      const once = [await ekle(a, b, 1), await ekle(b, a, 1)];
      const uydurma = await ekle(b, d, 3);
      const depo = [...once, uydurma, await duyur(bPq, 5, once)];
      // Desteklemeyen çalışma ortamında uydurma da saklanmıştı
      expect((await yukle(a, depo)).hasOp(uydurma.opId)).toBe(true);

      const registry = await dogrulayan(a, depo);

      expect(registry.removedOnLoad).toEqual([uydurma.opId]);
      expect(registry.isTrusted(d.deviceId)).toBe(false);
    });

    it('saldırı yokken işlemlerin geliş sırası sonucu değiştirmemeli', async () => {
      const once = [await ekle(a, b, 1), await ekle(b, a, 1), await ekle(b, c, 2)];
      const sonra = [await duyur(bPq, 5, once), await ekle(bPq, d, 6), await duyur(bPq.withName('Deniz’in iPhone’u'), 7)];
      const tum = [...once, ...sonra];
      const sirali = await dogrulayan(a, tum);
      const ters = await dogrulayan(a, [...tum].reverse());
      const tekTek = await dogrulayan(a, []);
      for (const islem of [...sonra].reverse()) await tekTek.addOps([islem]);
      for (const islem of once) await tekTek.addOps([islem]);

      for (const gorunum of [sirali, ters, tekTek]) {
        expect(guvenilenler(gorunum)).toEqual(guvenilenler(sirali));
        expect(dsaOf(gorunum.getDevice(b.deviceId))).toBe(bPq.publicKeyOf(DSA.id));
        expect(gorunum.getDevice(b.deviceId)?.name).toBe('Deniz’in iPhone’u');
        expect(gorunum.getOps()).toHaveLength(tum.length);
      }
    });

    it('başkasından gelen, cihazın kendi adına ama kendi ML-DSA imzası olmayan işlem kabul edilmemeli', async () => {
      const islemler = await duyurulmus();
      const kendi = await DeviceRegistry.load(bPq.publicInfo, islemler, DeviceRegistry.optionsFor(bPq));
      // Saldırgan iPhone'un klasik anahtarıyla, ya da kendi ML-DSA anahtarıyla imzalar
      const uydurmalar = [await ekle(b, d, 3), await ekle(bSahte, d, 4)];

      expect((await kendi.merge(uydurmalar, { remote: true })).accepted).toEqual([]);
      expect((await kendi.merge([await ekle(bPq, c, 5)], { remote: true })).accepted).toHaveLength(1);
      // Cihazın kendi yaptığı işlem (yerel) kabul edilir
      expect((await kendi.merge([await ekle(bPq, d, 6)])).accepted).toHaveLength(1);
      // ML-DSA'yı desteklemeyen cihaz da başkasından kendi adına gelen, elinde olmayan işlemi almaz
      const klasik = await yukle(b, islemler);
      expect((await klasik.merge([await ekle(b, d, 3)], { remote: true })).accepted).toEqual([]);
      expect(klasik.isTrusted(d.deviceId)).toBe(false);
    });

    it('kendi işlemleri her zaman geçerli: cihaz kendi deposundaki işlemleri düşürmemeli', async () => {
      const once = [await ekle(a, b, 1), await ekle(b, a, 1), await ekle(b, c, 2)];
      const registry = await DeviceRegistry.load(bPq.publicInfo, [...once, await duyur(bPq, 5)], DeviceRegistry.optionsFor(bPq));

      expect(registry.getOps()).toHaveLength(4);
      expect(registry.removedOnLoad).toEqual([]);
      expect(dsaOf(registry.announcedSelf())).toBe(bPq.publicKeyOf(DSA.id));
    });

    it('geri düşme: doğrulayamayan cihaz klasik kurallarla kabul etmeli; anahtar yalnız gösterim için listede', async () => {
      const islemler = await duyurulmus();
      const registry = await yukle(c, [await ekle(c, a, 0), ...islemler]);

      // Desteklemeyen cihaz ML-DSA imzasını denetleyemez: silinmiş imzalı ya da başka anahtarla imzalı işlem de geçer
      expect(await registry.addOps([imzasiz(await ekle(bPq, d, 3))])).toHaveLength(1);
      expect(registry.isTrusted(d.deviceId)).toBe(true);
      expect(dsaOf(registry.getDevice(b.deviceId))).toBe(bPq.publicKeyOf(DSA.id));
    });

    it('eski veri ve önceki sürüm: ML-DSA alanı olmayan işlemler okunmalı; JSON\'dan geçen imzalı işlem aynı kalmalı', async () => {
      const klasik = [await ekle(a, b, 1), await ekle(b, a, 1), await ekle(a, c, 2)];
      const imzali = await duyurulmus();
      // Önceki sürüm bilmediği alanları saklar ve olduğu gibi aktarır
      const aktarilan: RegistryOp[] = JSON.parse(JSON.stringify(imzali));

      expect(guvenilenler(await dogrulayan(a, klasik))).toEqual(guvenilenler(await yukle(a, klasik)));
      expect(dsaOf((await dogrulayan(c, [await ekle(c, a, 0), ...aktarilan])).getDevice(b.deviceId))).toBe(bPq.publicKeyOf(DSA.id));
      for (const islem of imzali) expect(await DeviceRegistry.verifyOp(islem)).toBe(true);
    });

    describe('eşleşmede doğrulanan anahtarlar (katılma anı, 3.14)', () => {
      let bTam: DeviceIdentity;
      let bSahteTam: DeviceIdentity;

      beforeAll(async () => {
        bTam = await (await b.withKem(KEM.id, await generateKemKeyPair(KEM))).withSignature(DSA.id, randomBytes(32));
        bSahteTam = await (await b.withKem(KEM.id, await generateKemKeyPair(KEM))).withSignature(DSA.id, randomBytes(32));
      });

      /** Mac, eşleşmede iPhone'un anahtarlarını doğruladı (QR'daki özet ya da QR'ın sırrı): eşleşme işlemi onları taşır. */
      const eslesmeIslemi = (yapan: DeviceIdentity, hedef: DeviceIdentity, zaman: number) =>
        DeviceRegistry.createAddOp(yapan, hedef.listedInfo, ts(zaman, yapan));
      const macGorunumu = (islemler: RegistryOp[]) =>
        DeviceRegistry.load(aPq.publicInfo, islemler, DeviceRegistry.optionsFor(aPq));

      it('kendi eşleşme işlemindeki anahtarlar duyurudan önce geçerli olmalı: ML-KEM ilk turda, ML-DSA sabit', async () => {
        const registry = await macGorunumu([await eslesmeIslemi(aPq, bTam, 1)]);

        expect(kemOf(registry.getDevice(b.deviceId))).toBe(bTam.publicKeyOf(KEM.id));
        expect(dsaOf(registry.getDevice(b.deviceId))).toBe(bTam.publicKeyOf(DSA.id));
        // iPhone'un ML-DSA imzası olmayan ya da başka anahtarla imzalı işlemi geçmez; kendi anahtarıyla imzalısı geçer
        expect(await registry.addOps([await ekle(b, c, 2), await ekle(bSahteTam, c, 2)])).toEqual([]);
        expect(await registry.addOps([await ekle(bTam, c, 3)])).toHaveLength(1);
      });

      it('eşleşmede öğrenilenden başka anahtarı duyuran (kendi anahtarıyla kanıtlı) işlem sayılmamalı; gerçeği kabul edilmeli', async () => {
        const registry = await macGorunumu([await eslesmeIslemi(aPq, bTam, 1)]);

        await registry.addOps([await DeviceRegistry.createAddOp(bSahteTam, bSahteTam.listedInfo, ts(2, b))]);
        expect(registry.keyConflicts()).toEqual([{ deviceId: b.deviceId, reportedBy: [b.deviceId] }]);
        expect(dsaOf(registry.getDevice(b.deviceId))).toBe(bTam.publicKeyOf(DSA.id));
        expect(kemOf(registry.getDevice(b.deviceId))).toBe(bTam.publicKeyOf(KEM.id));
        expect(await registry.addOps([await DeviceRegistry.createAddOp(bTam, bTam.listedInfo, ts(3, b))])).toHaveLength(1);
      });

      it('duyurudaki ML-KEM anahtarı eşleşmedekinin yerine geçmeli (yenilenen anahtar)', async () => {
        const yenilenmis = await (await b.withKem(KEM.id, await generateKemKeyPair(KEM))).withSignature(DSA.id, randomBytes(32));
        const ayniDsa = await bTam.withKem(KEM.id, await generateKemKeyPair(KEM));
        const registry = await macGorunumu([await eslesmeIslemi(aPq, bTam, 1)]);

        await registry.addOps([await DeviceRegistry.createAddOp(ayniDsa, ayniDsa.listedInfo, ts(2, b))]);

        expect(kemOf(registry.getDevice(b.deviceId))).toBe(ayniDsa.publicKeyOf(KEM.id));
        expect(kemOf(registry.getDevice(b.deviceId))).not.toBe(yenilenmis.publicKeyOf(KEM.id));
      });

      it('kasadaki üçüncü cihaz yeni cihazın anahtarını onu ekleyenin ML-DSA imzalı eşleşme işleminden öğrenmeli; sahte duyuru düşmeli', async () => {
        // Android Mac'in anahtarını biliyor; Mac iPhone'u anahtarlarıyla ekledi
        const macDuyurusu = await DeviceRegistry.createAddOp(aPq, aPq.listedInfo, ts(1, a));
        const kefil = await eslesmeIslemi(aPq, bTam, 2);
        // Kuantum bilgisayarlı saldırgan iPhone'un klasik anahtarıyla, kendi ML-DSA anahtarını duyurur
        const sahte = await DeviceRegistry.createAddOp(bSahteTam, bSahteTam.listedInfo, ts(3, b));
        const cPq = await c.withSignature(DSA.id, randomBytes(32));
        const android = (islemler: RegistryOp[]) =>
          DeviceRegistry.load(cPq.publicInfo, islemler, DeviceRegistry.optionsFor(cPq));
        const baslangic = [await ekle(cPq, a, 0), macDuyurusu];

        // Sahte duyuru kefaletten önce gelse de: iPhone o an listede değil, duyurusu onu ekleyen kefaletle birlikte sayılır
        for (const islemler of [[...baslangic, kefil, sahte], [...baslangic, kefil], [...baslangic, sahte, kefil]]) {
          const registry = await android(islemler);
          expect(dsaOf(registry.getDevice(b.deviceId))).toBe(bTam.publicKeyOf(DSA.id));
          expect(kemOf(registry.getDevice(b.deviceId))).toBe(bTam.publicKeyOf(KEM.id));
          // Saklanır ama sayılmaz; varsa çelişki olarak görünür
          expect(registry.keyConflicts()).toEqual(islemler.includes(sahte) ? [{ deviceId: b.deviceId, reportedBy: [b.deviceId] }] : []);
        }
        // Kefilin ML-DSA imzası silinmişse (klasik anahtarı kırılmış Mac adına) kefalet de işlem de geçmez
        const registry = await android([...baslangic, imzasiz(kefil)]);
        expect(registry.isTrusted(b.deviceId)).toBe(false);
      });

      it('başkasının eşleşme işlemindeki anahtar, kefil ML-DSA ile doğrulanmadıkça kullanılmamalı', async () => {
        // Mac anahtarını duyurmamış (desteklemiyor): klasik işlemi kefil olamaz
        const registry = await dogrulayan(c, [await ekle(c, a, 0), await DeviceRegistry.createAddOp(a, bTam.listedInfo, ts(2, a))]);

        expect(registry.isTrusted(b.deviceId)).toBe(true);
        expect(kemOf(registry.getDevice(b.deviceId))).toBeUndefined();
        expect(dsaOf(registry.getDevice(b.deviceId))).toBeUndefined();
        // Doğrulayamayan cihaz da yalnız kendi eşleşme işlemine güvenir
        const klasik = await yukle(c, [await ekle(c, a, 0), await eslesmeIslemi(aPq, bTam, 2)]);
        expect(kemOf(klasik.getDevice(b.deviceId))).toBeUndefined();
        const kendi = await yukle(c, [await eslesmeIslemi(c, bTam, 2)]);
        expect(kemOf(kendi.getDevice(b.deviceId))).toBe(bTam.publicKeyOf(KEM.id));
      });
    });

    describe('kefil ve sabitleme: listede olmayan kefil, çelişki, çıkarılmış kefil (inceleme, Kasım 2026)', () => {
      let bTam: DeviceIdentity;
      let bSahteTam: DeviceIdentity;
      let cPq: DeviceIdentity;
      /** Saldırganın kendi cihazları: kasada yoklar. */
      let x: DeviceIdentity;
      let y: DeviceIdentity;
      let j: DeviceIdentity;
      let jSahte: DeviceIdentity;

      beforeAll(async () => {
        bTam = await (await b.withKem(KEM.id, await generateKemKeyPair(KEM))).withSignature(DSA.id, randomBytes(32));
        bSahteTam = await (await b.withKem(KEM.id, await generateKemKeyPair(KEM))).withSignature(DSA.id, randomBytes(32));
        cPq = await c.withSignature(DSA.id, randomBytes(32));
        x = await (await DeviceIdentity.create('x', 'android')).identity.withSignature(DSA.id, randomBytes(32));
        y = (await DeviceIdentity.create('y', 'android')).identity;
        const jKlasik = (await DeviceIdentity.create('Yeni', 'ios')).identity;
        j = await (await jKlasik.withKem(KEM.id, await generateKemKeyPair(KEM))).withSignature(DSA.id, randomBytes(32));
        jSahte = await (await jKlasik.withKem(KEM.id, await generateKemKeyPair(KEM))).withSignature(DSA.id, randomBytes(32));
      });

      const anahtarli = (yapan: DeviceIdentity, hedef: DeviceIdentity, zaman: number) =>
        DeviceRegistry.createAddOp(yapan, hedef.listedInfo, ts(zaman, yapan));
      /** Mac'in (doğrulayan, kendisi) görünümü; verify sayılır. */
      const mac = (islemler: RegistryOp[], sayac = { dogrulama: 0 }) =>
        DeviceRegistry.load(aPq.publicInfo, islemler, {
          ...DeviceRegistry.optionsFor(aPq),
          verify: (alg, anahtar, imza, mesaj) => {
            sayac.dogrulama++;
            return aPq.verifyWith(alg, anahtar, imza, mesaj);
          },
        });
      /**
       * Kasa: Mac ve iPhone eşleşmiş, iPhone anahtarını duyurmuş ve bir cihaz eklemiş (Tablet); Mac, ML-DSA'yı desteklemeyen
       * Android'i (L) eklemiş.
       */
      const kasa = async () => {
        const eslesme = [await ekle(aPq, b, 1), await ekle(b, a, 1)];
        const duyuru = await DeviceRegistry.createAddOp(bTam, { ...bTam.listedInfo, priorOps: await oncekiListe(b.deviceId, eslesme) }, ts(2, b));
        const tablet = await ekle(bTam, d, 3);
        return { iphoneIslemleri: [eslesme[1], duyuru, tablet], islemler: [...eslesme, duyuru, tablet, await ekle(aPq, c, 4), await ekle(c, a, 4)] };
      };

      it('listede olmayan bir "kefil" sabitlenmiş anahtarı değiştirememeli; gerçek işlemler kalmalı, uydurma eklenen güvenilmemeli', async () => {
        const { islemler, iphoneIslemleri } = await kasa();
        const registry = await mac(islemler);
        // Kuantum bilgisayarlı saldırgan, desteklemeyen Android adına uydurduğu zarfla üç işlem getirir: kendi cihazı x'in kanıtlı
        // duyurusu, x'in "iPhone'u ekle" işlemi (iPhone'un gerçek klasik anahtarları, saldırganın ML-DSA anahtarı) ve iPhone
        // adına (ECDSA kırılmış, saldırganın ML-DSA'sıyla) "y'yi ekle"
        const saldiri = [await duyur(x, 10), await anahtarli(x, bSahteTam, 11), await ekle(bSahteTam, y, 12)];

        const sonuc = await registry.merge(saldiri, { remote: true });

        expect(sonuc.removed).toEqual([]);
        expect(registry.pinnedKey(b.deviceId, DSA.id)).toBe(bTam.publicKeyOf(DSA.id));
        expect(dsaOf(registry.getDevice(b.deviceId))).toBe(bTam.publicKeyOf(DSA.id));
        for (const islem of iphoneIslemleri) expect(registry.hasOp(islem.opId)).toBe(true);
        expect(registry.isTrusted(d.deviceId)).toBe(true);
        expect(registry.isTrusted(y.deviceId)).toBe(false);
        expect(registry.isTrusted(x.deviceId)).toBe(false);
        // x listede değil: söyledikleri hiçbir şeye girmez, çelişki de sayılmaz
        expect(registry.keyConflicts()).toEqual([]);
        // Açılışta da aynı (işlemler depodan aynı sırayla)
        const yeniden = await mac(registry.getOps());
        expect(yeniden.pinnedKey(b.deviceId, DSA.id)).toBe(bTam.publicKeyOf(DSA.id));
        expect(yeniden.isTrusted(y.deviceId)).toBe(false);
        expect(yeniden.removedOnLoad).toEqual([]);
      });

      it('desteklemeyen cihaz adına x de eklense: sabitleme değişmemeli, kefalet çelişki olarak görünmeli', async () => {
        const { islemler, iphoneIslemleri } = await kasa();
        const registry = await mac(islemler);
        // Bu kez Android adına "x'i ekle" de uydurulur: x listeye girer (desteklemeyen cihazın bilinen açığı, 3.14 › kalan 3)
        const saldiri = [await ekle(c, x, 9), await duyur(x, 10), await anahtarli(x, bSahteTam, 11), await ekle(bSahteTam, y, 12)];

        const sonuc = await registry.merge(saldiri, { remote: true });

        expect(registry.isTrusted(x.deviceId)).toBe(true);
        expect(sonuc.removed).toEqual([]);
        expect(registry.pinnedKey(b.deviceId, DSA.id)).toBe(bTam.publicKeyOf(DSA.id));
        for (const islem of iphoneIslemleri) expect(registry.hasOp(islem.opId)).toBe(true);
        expect(registry.isTrusted(y.deviceId)).toBe(false);
        expect(registry.keyConflicts()).toEqual([{ deviceId: b.deviceId, reportedBy: [x.deviceId] }]);
      });

      it('kuantumsuz zehirleme: ele geçmiş eşleşmiş cihazın başka anahtarlı kefaleti iPhone\'u kilitleyememeli', async () => {
        const { islemler, iphoneIslemleri } = await kasa();
        // Tablet ML-DSA'yı destekliyor, anahtarını duyurmuş; sonra ele geçiyor (anahtarları saldırganda)
        const tabletPq = await d.withSignature(DSA.id, randomBytes(32));
        const registry = await mac([...islemler, await duyur(tabletPq, 5)]);
        expect(registry.pinnedKey(d.deviceId, DSA.id)).toBe(tabletPq.publicKeyOf(DSA.id));

        const sonuc = await registry.merge([await anahtarli(tabletPq, bSahteTam, 6), await ekle(bSahteTam, y, 7)], { remote: true });

        expect(sonuc.removed).toEqual([]);
        expect(registry.pinnedKey(b.deviceId, DSA.id)).toBe(bTam.publicKeyOf(DSA.id));
        for (const islem of iphoneIslemleri) expect(registry.hasOp(islem.opId)).toBe(true);
        expect(registry.isTrusted(y.deviceId)).toBe(false);
        expect(registry.keyConflicts()).toEqual([{ deviceId: b.deviceId, reportedBy: [d.deviceId] }]);
        // iPhone'un sonraki gerçek işlemleri geçer
        expect(await registry.addOps([await ekle(bTam, y, 8)])).toHaveLength(1);
      });

      it('kefil kendini çıkarınca (kasasını sildi): eklediği cihaz listede kalmalı, anahtarı kendi duyurusundan sabitlenmeli', async () => {
        const { islemler } = await kasa();
        // iPhone yeni cihaz j'yi anahtarlarıyla ekledi (kefil), j anahtarını duyurdu; sonra iPhone kasasını silip ayrıldı
        const registry = await mac([...islemler, await anahtarli(bTam, j, 5), await ekle(j, b, 5), await duyur(j, 6)]);
        expect(registry.pinnedKey(j.deviceId, DSA.id)).toBe(j.publicKeyOf(DSA.id));

        const sonuc = await registry.merge([await cikar(bTam, b, 10)], { remote: true });

        expect(sonuc.removed).toEqual([]);
        expect(registry.isTrusted(b.deviceId)).toBe(false);
        expect(registry.isTrusted(j.deviceId)).toBe(true);
        expect(registry.isTrusted(d.deviceId)).toBe(true);
        expect(registry.pinnedKey(j.deviceId, DSA.id)).toBe(j.publicKeyOf(DSA.id));
        expect(registry.keyConflicts()).toEqual([]);
        // j'nin klasik uydurması geçmez, kendi imzalısı geçer
        expect(await registry.addOps([await ekle(jSahte, y, 11)])).toEqual([]);
        expect(await registry.addOps([await ekle(j, y, 12)])).toHaveLength(1);
      });

      it('henüz duyurmamış cihaza kefalet: ele geçen kefil çıkarılınca cihazın kendi duyurusu geçerli olmalı', async () => {
        // Mac ve Tablet (anahtarı duyurulmuş) kasada; Tablet ele geçmiş, yeni cihaz j'yi saldırganın anahtarıyla "kefil olarak"
        // ekler, j'nin gerçek ekleyeni (Mac) anahtarsız (klasik) eklemiş
        const tabletPq = await d.withSignature(DSA.id, randomBytes(32));
        const temel = [await ekle(aPq, d, 1), await ekle(d, a, 1), await duyur(tabletPq, 2), await ekle(aPq, j, 3)];
        const registry = await mac([...temel, await anahtarli(tabletPq, jSahte, 4)]);
        expect(registry.pinnedKey(j.deviceId, DSA.id)).toBe(jSahte.publicKeyOf(DSA.id));
        const jDuyurusu = await duyur(j, 5);
        // j'nin gerçek duyurusu çelişir: sayılmaz ama saklanır, çelişki görünür
        await registry.addOps([jDuyurusu]);
        expect(registry.hasOp(jDuyurusu.opId)).toBe(true);
        expect(registry.keyConflicts()).toEqual([{ deviceId: j.deviceId, reportedBy: [j.deviceId] }]);

        // Kullanıcı Tablet'i çıkarır: çıkarılmış kefilin kefaleti sayılmaz, j'nin duyurusu anahtarını sabitler
        await registry.addOps([await cikar(aPq, d, 6)]);

        expect(registry.pinnedKey(j.deviceId, DSA.id)).toBe(j.publicKeyOf(DSA.id));
        expect(registry.keyConflicts()).toEqual([]);
        expect(await registry.addOps([await ekle(j, c, 7)])).toHaveLength(1);
        expect(registry.isTrusted(c.deviceId)).toBe(true);
      });

      it('çıkarılmış kefil: çıkarıldıktan sonraki ve geriye tarihli kefaleti anahtar sabitlememeli', async () => {
        const temel = [await ekle(aPq, c, 1), await ekle(c, a, 1), await duyur(cPq, 2), await cikar(aPq, c, 5)];
        // Çıkarılmadan önceye tarihli kefalet: ekleme geçerli kalır (G3'ün sınırı) ama anahtar onunla sabitlenmez
        const geriyeTarihli = await mac([...temel, await anahtarli(cPq, jSahte, 4)]);
        expect(geriyeTarihli.isTrusted(j.deviceId)).toBe(true);
        expect(geriyeTarihli.pinnedKey(j.deviceId, DSA.id)).toBeUndefined();
        expect(await geriyeTarihli.addOps([await duyur(j, 6)])).toHaveLength(1);
        expect(geriyeTarihli.pinnedKey(j.deviceId, DSA.id)).toBe(j.publicKeyOf(DSA.id));
        // Çıkarıldıktan sonraki kefalet: ekleme de geçersiz
        const sonra = await mac([...temel, await anahtarli(cPq, jSahte, 6)]);
        expect(sonra.isTrusted(j.deviceId)).toBe(false);
        expect(sonra.pinnedKey(j.deviceId, DSA.id)).toBeUndefined();
      });

      it('iki kefil farklı anahtar derse: önce gelen sabitlenmeli, diğeri çelişki olarak görünmeli', async () => {
        // Mac, iPhone'u ve Android'i anahtarlarıyla eklemiş (ikisi de sabit); ikisi de yeni cihaz j'ye kefil olur
        const temel = [await anahtarli(aPq, bTam, 1), await ekle(b, a, 1), await anahtarli(aPq, cPq, 1), await ekle(c, a, 1)];
        const gercek = await anahtarli(bTam, j, 2);
        const sahte = await anahtarli(cPq, jSahte, 3);

        const once = await mac([...temel, gercek, sahte]);
        expect(once.pinnedKey(j.deviceId, DSA.id)).toBe(j.publicKeyOf(DSA.id));
        expect(once.keyConflicts()).toEqual([{ deviceId: j.deviceId, reportedBy: [c.deviceId] }]);
        const ters = await mac([...temel, sahte, gercek]);
        expect(ters.pinnedKey(j.deviceId, DSA.id)).toBe(jSahte.publicKeyOf(DSA.id));
        expect(ters.keyConflicts()).toEqual([{ deviceId: j.deviceId, reportedBy: [b.deviceId] }]);
      });

      it('kefil yalnız kendi anahtarıyla imzaladığında sayılmalı; anahtarı sonradan sabitlenen kefilin kefaleti o an sayılmalı', async () => {
        // Android Mac'i, Mac iPhone'u (anahtarlarıyla) ekler; Android'e Mac'in duyurusu kefaletten sonra gelir
        const android = (islemler: RegistryOp[]) =>
          DeviceRegistry.load(cPq.publicInfo, islemler, DeviceRegistry.optionsFor(cPq));
        const macDuyurusu = await DeviceRegistry.createAddOp(aPq, aPq.listedInfo, ts(1, a));
        const kefil = await anahtarli(aPq, bTam, 2);

        const registry = await android([await ekle(cPq, a, 0), kefil, macDuyurusu]);
        expect(registry.pinnedKey(b.deviceId, DSA.id)).toBe(bTam.publicKeyOf(DSA.id));
        expect(kemOf(registry.getDevice(b.deviceId))).toBe(bTam.publicKeyOf(KEM.id));
        // Kefilin anahtarıyla imzalı olmayan kefalet sayılmaz: üyelik klasik kalır, anahtar sabitlenmez
        const imzasizKefil = await android([await ekle(cPq, a, 0), macDuyurusu, imzasiz(kefil)]);
        expect(imzasizKefil.hasOp(kefil.opId)).toBe(false);
        expect(imzasizKefil.pinnedKey(b.deviceId, DSA.id)).toBeUndefined();
      });

      it('üye olmayanın çok sayıda kanıtlı duyurusu ML-DSA doğrulaması yaptırmamalı, açılış hızlı kalmalı', async () => {
        const { islemler } = await kasa();
        const yabancilar = await Promise.all(
          Array.from({ length: 150 }, async (_, sira) => {
            const kimlik = await (await DeviceIdentity.create(`yabancı-${sira}`, 'android')).identity.withSignature(DSA.id, randomBytes(32));
            return duyur(kimlik, 20 + sira);
          })
        );
        const temel = { dogrulama: 0 };
        await mac(islemler, temel);
        const sayac = { dogrulama: 0 };
        const baslangic = performance.now();

        // Kopyalar: doğrulama sonuçları işlem nesnesi başına saklanır, ilk açılışınkiler sayılmasın
        const registry = await mac(JSON.parse(JSON.stringify([...islemler, ...yabancilar])), sayac);

        const sure = performance.now() - baslangic;
        // Üye olmayanın duyurusu doğrulanmaz: doğrulama sayısı yabancılarla büyümez
        expect(sayac.dogrulama).toBe(temel.dogrulama);
        expect(registry.trustedPeers()).toHaveLength(3);
        // Saklanır ve aktarılır (işlem kümesi her cihazda aynı kalır), sonuç değişmez
        expect(registry.getOps()).toHaveLength(islemler.length + yabancilar.length);
        expect(sure).toBeLessThan(3000);
      });

      describe('uzun ve yakınsamayan değerlendirme (inceleme bulgusu S25)', () => {
        interface Uclu {
          /** Ele geçmiş kefil: anahtarı duyurulmuş. */
          v: DeviceIdentity;
          /** Kefilin saldırganın anahtarıyla kefil olduğu cihaz, gerçek anahtarıyla. */
          r: DeviceIdentity;
          /** Aynı cihaz: klasik anahtarları (kırılmış), saldırganın ML-DSA anahtarı. */
          rSahte: DeviceIdentity;
        }
        const uclu = async (sira: number): Promise<Uclu> => {
          const v = await (await DeviceIdentity.create(`Kefil-${sira}`, 'android')).identity.withSignature(DSA.id, randomBytes(32));
          const rKlasik = (await DeviceIdentity.create(`Cihaz-${sira}`, 'ios')).identity;
          return { v, r: await rKlasik.withSignature(DSA.id, randomBytes(32)), rSahte: await rKlasik.withSignature(DSA.id, randomBytes(32)) };
        };
        /**
         * Mac kefili ve cihazı anahtarsız ekler; kefil anahtarını duyurur ve cihaza saldırganın anahtarıyla kefil olur; cihazın
         * gerçek duyurusu sonra gelir (kefalet sayıldıkça çelişir, sayılmaz).
         */
        const kur = async ({ v, r, rSahte }: Uclu, zaman: number) => [
          await ekle(aPq, v, zaman),
          await duyur(v, zaman),
          await ekle(aPq, r, zaman),
          await anahtarli(v, rSahte, zaman + 1),
          await duyur(r, zaman + 2),
        ];

        it('beş tur isteyen zincir: çıkarılan her kefilin kefaleti düşmeli, cihazlar gerçek anahtarlarıyla kalmalı', async () => {
          const zincir = await Promise.all([1, 2, 3, 4, 5].map(uclu));
          const islemler = (await Promise.all(zincir.map((u, sira) => kur(u, 10 * sira + 1)))).flat();
          // Mac ilk kefili çıkarır; her cihazın sonraki kefili çıkarması ancak kendi kefili çıkarılınca geçerli (gerçek anahtarı
          // sabitlenir): her tur bir çıkarma daha ortaya çıkar
          islemler.push(await cikar(aPq, zincir[0].v, 100));
          for (let sira = 0; sira < 4; sira++) islemler.push(await cikar(zincir[sira].r, zincir[sira + 1].v, 101 + sira));

          const registry = await mac(islemler);

          expect(registry.removedOnLoad).toEqual([]);
          for (const { v, r } of zincir) {
            expect(registry.isTrusted(v.deviceId)).toBe(false);
            expect(registry.isTrusted(r.deviceId)).toBe(true);
            expect(registry.pinnedKey(r.deviceId, DSA.id)).toBe(r.publicKeyOf(DSA.id));
          }
          expect(registry.keyConflicts()).toEqual([]);
        });

        it('gidip gelen değerlendirme: kefil çıkarılmış kalmalı, cihazın anahtarı gerçek duyurusundan; açılışta aynı sonuç', async () => {
          const u = await uclu(1);
          // Saldırgan (cihazın klasik anahtarı kırılmış, kefil ele geçmiş) cihaz adına kefili çıkarır: çıkarma yalnız kefalet
          // sayılırken geçerli; kefil çıkarılınca cihazın anahtarı gerçek duyurusundan sabitlenir, çıkarma geçersizleşir
          const uydurma = await cikar(u.rSahte, u.v, 100);

          const registry = await mac([...(await kur(u, 1)), uydurma]);

          expect(registry.isTrusted(u.v.deviceId)).toBe(false);
          expect(registry.isTrusted(u.r.deviceId)).toBe(true);
          expect(registry.pinnedKey(u.r.deviceId, DSA.id)).toBe(u.r.publicKeyOf(DSA.id));
          expect(registry.keyConflicts()).toEqual([]);
          // Uydurma sayılmaz ama silinmez: silinseydi sonraki açılışta kefil geri gelir, cihaz saldırganın anahtarına kalırdı
          expect(registry.removedOnLoad).toEqual([]);
          expect(registry.hasOp(uydurma.opId)).toBe(true);
          const yeniden = await mac(registry.getOps());
          expect(yeniden.isTrusted(u.v.deviceId)).toBe(false);
          expect(yeniden.pinnedKey(u.r.deviceId, DSA.id)).toBe(u.r.publicKeyOf(DSA.id));
          expect(yeniden.removedOnLoad).toEqual([]);
        });
      });
    });

    describe('aynı işlemin iki kopyası (inceleme, Kasım 2026)', () => {
      it('doğrulamayan aktarıcıda imzalı kopya, önce gelen imzasız kopyanın yerini almalı', async () => {
        const islemler = await duyurulmus();
        const islem = await ekle(bPq, d, 3);
        const aktarici = await yukle(c, [await ekle(c, a, 0), ...islemler]);

        expect(await aktarici.addOps([imzasiz(islem)])).toHaveLength(1);
        const sonuc = await aktarici.merge([islem], { remote: true });

        expect(sonuc.accepted).toEqual([islem]);
        expect(aktarici.getOps().find((op) => op.opId === islem.opId)?.algSignatures).toEqual(islem.algSignatures);
        // Sıra değişmez; imzasız kopya imzalının yerini almaz
        expect(aktarici.getOps().map((op) => op.opId)).toEqual([...(await yukle(c, [await ekle(c, a, 0), ...islemler])).getOps().map((op) => op.opId), islem.opId]);
        expect((await aktarici.merge([imzasiz(islem)], { remote: true })).accepted).toEqual([]);
        expect(aktarici.getOps().find((op) => op.opId === islem.opId)?.algSignatures).toEqual(islem.algSignatures);
      });

      it('doğrulayan cihazda imzalı kopya kazanmalı: duyuru gelince işlem geçerli kalmalı', async () => {
        const eslesme = [await ekle(a, b, 1), await ekle(b, a, 1)];
        const islem = await ekle(bPq, d, 3);
        const registry = await dogrulayan(a, eslesme);
        // iPhone henüz duyurmamış: imzasız kopya klasik kurallarla geçer; sonra imzalısı gelir
        await registry.addOps([imzasiz(islem)]);
        await registry.merge([islem], { remote: true });

        const sonuc = await registry.merge([await duyur(bPq, 5, eslesme)], { remote: true });

        expect(sonuc.removed).toEqual([]);
        expect(registry.isTrusted(d.deviceId)).toBe(true);
      });
    });

    describe('doğrulayıcının geçici hatası (inceleme, Kasım 2026)', () => {
      it('hata geçersiz imza sayılmamalı: birleştirme ve açılış iptal edilmeli, hiçbir şey silinmemeli', async () => {
        const once = [await ekle(a, b, 1), await ekle(b, a, 1)];
        const uydurma = await ekle(b, d, 3);
        const duyuru = await duyur(bPq, 5, once);
        let bozuk = true;
        const secenekler = {
          ...DeviceRegistry.optionsFor(aPq),
          verify: async (alg: string, anahtar: string, imza: Uint8Array, mesaj: Uint8Array) => {
            if (bozuk) throw new DsaUnavailableError();
            return aPq.verifyWith(alg, anahtar, imza, mesaj);
          },
        };
        const registry = await DeviceRegistry.load(a.publicInfo, [...once, uydurma], secenekler);
        const oncekiler = registry.getOps().map((op) => op.opId);

        await expect(registry.merge([duyuru], { remote: true })).rejects.toThrow(DsaUnavailableError);
        expect(registry.getOps().map((op) => op.opId)).toEqual(oncekiler);
        expect(registry.hasOp(duyuru.opId)).toBe(false);
        expect(registry.isTrusted(d.deviceId)).toBe(true);
        await expect(DeviceRegistry.load(a.publicInfo, [...once, duyuru], secenekler)).rejects.toThrow(DsaUnavailableError);

        // Doğrulayıcı düzelince aynı işlemler bugünkü gibi değerlendirilir
        bozuk = false;
        const sonuc = await registry.merge([duyuru], { remote: true });
        expect(sonuc.accepted).toEqual([duyuru]);
        expect(sonuc.removed).toEqual([uydurma.opId]);
        expect(registry.pinnedKey(b.deviceId, DSA.id)).toBe(bPq.publicKeyOf(DSA.id));
      });
    });
  });

  describe('Aralık 2026\'dan önceki işlemler (ML-KEM-768, ML-DSA-65): okunur kalmalı, eski anahtar yokmuş gibi (3.14)', () => {
    let aE: EskiCihaz;
    let bE: EskiCihaz;
    let cE: EskiCihaz;
    let dE: EskiCihaz;
    /** Bugünkü sürümün iPhone'u: ML-KEM-1024 ve ML-DSA-87 anahtarlı. */
    let bYeni: DeviceIdentity;
    let dogrulayici: DeviceIdentity;
    /** Geliştiricinin kasası gibi: klasik eşleşme, ML-KEM-768 duyurusu, ML-DSA-65 duyurusu, kuantum eşleşmesi, çıkarma. */
    let tum: EskiIslemTipi[];

    const dogrulayan = (kendi: DeviceIdentity, islemler: RegistryOp[]) =>
      DeviceRegistry.load(kendi.publicInfo, islemler, DeviceRegistry.optionsFor(dogrulayici));
    const eskiEkle = (yapan: EskiCihaz, hedef: EskiBilgi, zaman: number, dsa = true) =>
      eskiIslem(yapan, { kind: 'add', target: hedef, targetId: hedef.deviceId, hlc: ts(zaman, yapan.kimlik) }, { dsa });
    const yeniDuyuru = async (islemler: RegistryOp[], zaman: number) =>
      DeviceRegistry.createAddOp(
        bYeni,
        { ...bYeni.listedInfo, priorOps: await oncekiListe(b.deviceId, islemler) },
        ts(zaman, bYeni)
      );
    const kimlikler = (islemler: RegistryOp[]) => islemler.map((op) => op.opId).sort();

    beforeAll(async () => {
      [aE, bE, cE, dE] = await Promise.all([a, b, c, d].map(eskiCihaz));
      bYeni = await (await b.withKem(KEM.id, await generateKemKeyPair(KEM))).withSignature(DSA.id, randomBytes(32));
      dogrulayici = await a.withSignature(DSA.id, randomBytes(32));
      // Ekim: klasik eşleşme ve ML-KEM-768 duyuruları (ML-DSA yok)
      const klasik = [await eskiEkle(aE, b.publicInfo, 1, false), await eskiEkle(bE, a.publicInfo, 1, false)];
      const kemDuyurusu = [
        await eskiEkle(aE, { ...a.publicInfo, kemPublicKey: aE.kem.publicKey }, 2, false),
        await eskiEkle(bE, { ...b.publicInfo, kemPublicKey: bE.kem.publicKey }, 2, false),
      ];
      // Kasım: ML-DSA-65 duyuruları, önceki (klasik) işlemlerini listeleyerek
      const onceki = async (cihaz: EskiCihaz) =>
        Promise.all([...klasik, ...kemDuyurusu].filter((op) => op.actor.deviceId === cihaz.kimlik.deviceId).map(eskiOzet));
      const dsaDuyurusu = [
        await eskiEkle(aE, { ...aE.listedInfo, dsaPriorOps: await onceki(aE) }, 3),
        await eskiEkle(bE, { ...bE.listedInfo, dsaPriorOps: await onceki(bE) }, 3),
      ];
      // Kuantum eşleşmesi (eşleşmede doğrulanan anahtarlar hedefte), duyuru, Mac'in Tablet'i çıkarması
      const kuantum = [
        await eskiEkle(aE, cE.listedInfo, 4),
        await eskiEkle(cE, aE.listedInfo, 4),
        await eskiEkle(cE, cE.listedInfo, 5),
        await eskiEkle(cE, dE.listedInfo, 6),
        await eskiEkle(dE, cE.listedInfo, 6),
        await eskiIslem(aE, { kind: 'remove', targetId: d.deviceId, hlc: ts(7, a) }),
      ];
      tum = [...klasik, ...kemDuyurusu, ...dsaDuyurusu, ...kuantum];
    });

    it('eski boyutlu işlemler üretilmiş olmalı (testin önkoşulu)', () => {
      const boyut = (deger?: string) => (deger === undefined ? 0 : base64UrlToBytes(deger).length);
      expect(boyut(aE.listedInfo.kemPublicKey)).toBe(1184);
      expect(boyut(aE.listedInfo.dsaPublicKey)).toBe(1952);
      expect(boyut(tum[4].dsaSignature)).toBe(3309);
    });

    it('liste yüklenince hiçbir işlem reddedilmemeli ve silinmemeli; cihazlar güvenilir kalmalı, çelişki olmamalı', async () => {
      for (const kendi of [a, b, c]) {
        for (const registry of [await dogrulayan(kendi, tum), await yukle(kendi, tum)]) {
          expect(registry.removedOnLoad).toEqual([]);
          expect(kimlikler(registry.getOps())).toEqual(kimlikler(tum));
          expect(guvenilenler(registry)).toEqual([a.deviceId, b.deviceId, c.deviceId].sort());
          expect(registry.isRemoved(d.deviceId)).toBe(true);
          expect(registry.keyConflicts()).toEqual([]);
          // Üyeler eski anahtar taşımaz: mektuplar onlara klasik mühürle gider, imzaları beklenmez
          for (const uye of registry.trustedPeers()) {
            expect(uye.algKeys).toBeUndefined();
            expect(Object.keys(uye).sort()).toEqual(['deviceId', 'ecdhPublicKey', 'name', 'platform', 'signingPublicKey']);
            expect(registry.pinnedKey(uye.deviceId, DSA.id)).toBeUndefined();
          }
          // Kendi eski duyurusu anahtarsız okunur: yeni anahtarlarını duyurmamış sayılır
          expect(kemOf(registry.announcedSelf())).toBeUndefined();
          expect(dsaOf(registry.announcedSelf())).toBeUndefined();
        }
      }
      // Eşten gelen eski işlemler de alınır
      const tablet = (op: RegistryOp) => op.actor.deviceId === c.deviceId;
      const registry = await dogrulayan(c, tum.filter(tablet));
      const sonuc = await registry.merge(tum.filter((op) => !tablet(op)), { remote: true });
      expect(kimlikler(sonuc.accepted)).toEqual(kimlikler(tum.filter((op) => !tablet(op))));
      expect(sonuc.removed).toEqual([]);
    });

    it('yeni anahtarlarını duyuran cihaz eşlerde sabitlenmeli; eski işlemlerinin hiçbiri geçersiz olmamalı ve silinmemeli', async () => {
      // Önceki işlem listesi ML-DSA-65 imzalıları da içerir
      const bEskileri = tum.filter((op) => op.actor.deviceId === b.deviceId);
      expect(await DeviceRegistry.priorOpsOf(b.deviceId, DSA.id, tum)).toEqual(await Promise.all(bEskileri.map(eskiOzet)));
      const duyuru = await yeniDuyuru(tum, 10);

      for (const kendi of [a, c]) {
        const registry = await dogrulayan(kendi, tum);
        const sonuc = await registry.merge([duyuru], { remote: true });
        expect(sonuc.accepted).toEqual([duyuru]);
        expect(sonuc.removed).toEqual([]);
        expect(registry.pinnedKey(b.deviceId, DSA.id)).toBe(bYeni.publicKeyOf(DSA.id));
        expect(dsaOf(registry.getDevice(b.deviceId))).toBe(bYeni.publicKeyOf(DSA.id));
        expect(kemOf(registry.getDevice(b.deviceId))).toBe(bYeni.publicKeyOf(KEM.id));
        expect(kimlikler(registry.getOps())).toEqual(kimlikler([...tum, duyuru]));
        expect(guvenilenler(registry)).toEqual([a.deviceId, b.deviceId, c.deviceId].sort());
        expect(registry.keyConflicts()).toEqual([]);
        // Açılışta da, işlemler hangi sırayla gelirse gelsin
        const yeniden = await dogrulayan(kendi, [duyuru, ...tum].reverse());
        expect(yeniden.removedOnLoad).toEqual([]);
        expect(yeniden.pinnedKey(b.deviceId, DSA.id)).toBe(bYeni.publicKeyOf(DSA.id));
      }
    });

    it('yeni anahtar sabitlendikten sonra eski biçimde uydurulan işlem ve duyuru reddedilmeli', async () => {
      const registry = await dogrulayan(a, [...tum, await yeniDuyuru(tum, 10)]);
      // Kuantum bilgisayarlı saldırgan iPhone'un eski anahtarlarını bilse de yeni anahtarla imzalayamaz
      const uydurma = await eskiEkle(bE, d.publicInfo, 11);
      const eskiAnahtarlar = await eskiEkle(bE, bE.listedInfo, 12);
      const klasik = await eskiEkle(bE, { ...b.publicInfo, kemPublicKey: bE.kem.publicKey }, 13, false);

      expect((await registry.merge([uydurma, eskiAnahtarlar, klasik], { remote: true })).accepted).toEqual([]);
      expect(registry.pinnedKey(b.deviceId, DSA.id)).toBe(bYeni.publicKeyOf(DSA.id));
      expect(kemOf(registry.getDevice(b.deviceId))).toBe(bYeni.publicKeyOf(KEM.id));
      expect(registry.isRemoved(d.deviceId)).toBe(true);
    });

    it('yeni veri katı: eski boyutlu anahtar algKeys\'te bilinen algoritmanın adıyla eklenemez; eski alanlar yalnız taşınır', async () => {
      const eskiBoy = { ...c.publicInfo, algKeys: [{ alg: KEM.id, key: cE.kem.publicKey }] };
      await expect(DeviceRegistry.createAddOp(a, eskiBoy, ts(20, a))).rejects.toThrow();
      // Eski alanlar bilinmeyen alandır: işlem gövdesinde kalır, üye görünümüne girmez
      const tasiyan = await DeviceRegistry.createAddOp(a, cE.listedInfo, ts(20, a));
      expect((tasiyan.target as EskiBilgi).kemPublicKey).toBe(cE.kem.publicKey);
      const registry = await yukle(a, [tasiyan]);
      expect(registry.getDevice(c.deviceId)).toEqual(c.publicInfo);
    });
  });
});
