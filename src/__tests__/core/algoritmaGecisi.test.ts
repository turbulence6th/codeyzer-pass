// @vitest-environment node
import { beforeAll, describe, expect, it } from 'vitest';
import { DeviceIdentity } from '@/core/crypto/DeviceIdentity';
import { ALGORITHMS, ML_DSA_87, ML_KEM_1024, entryOf, type AlgorithmTable } from '@/core/crypto/algorithms';
import { openEnvelope, sealEnvelope } from '@/core/crypto/envelope';
import { randomBytes } from '@/core/crypto/primitives';
import { bytesToBase64Url, bytesToUtf8, utf8ToBytes } from '@/core/encoding';
import { EnvelopeError, PairingError } from '@/core/errors';
import { HybridLogicalClock } from '@/core/hlc';
import {
  PairingSession,
  createPairingHello,
  createPairingRequest,
  joinerSafetyCode,
  openPairingHelloReply,
  parseInvitation,
} from '@/core/pairing';
import { DeviceRegistry } from '@/core/sync/DeviceRegistry';
import type { DevicePlatform, DevicePublicInfo, ExportedDeviceIdentity, RegistryOp, SealedEnvelope } from '@/core/types';
import { BASLANGIC_MS } from './coreTestHelpers';
import { ED25519_TEST, X25519_TEST, YENI_TABLO, ed25519Backend, x25519Backend, yeniWebDsa, yeniWebKem } from './sahteAlgoritmalar';

/**
 * Algoritma çevikliğinin göç benzetimi (AGENTS.md 3.14 › Algoritma çevikliği; sözleşmenin 14. bölümü). Her yeni algoritma
 * böyle gelir: tabloya bir satır. Burada tabloya iki sahte algoritma eklenir (Ed25519-TEST imza, X25519-TEST KEM;
 * sahteAlgoritmalar.ts) ve iki sürüm yan yana denenir:
 * - eski sürüm: bugünkü tablo (ML-KEM-1024, ML-DSA-87);
 * - yeni sürüm: genişletilmiş tablo (YENI_TABLO).
 * Sınanan: eşleşme (özet bilinmeyen öğeleri de kapsar); eski sürüm yeni algoritmayı yok sayar ama korur (aktardığı işlem
 * imzasını kaybetmez); yeni sürüm anahtarı sabitledikten sonra o imzası olmayan işlemi ve mektubu reddeder; algoritmayı
 * sonradan kazanan cihazın önceki işlemleri priorOps ile geçerli kalır; anahtarı kaldıran duyuru geçersiz; başka anahtarlı
 * kanıtlı duyuru çelişki; daha iyi kopya kuralı; ortak KEM'lerin en yüksek sıralısı seçilir; mektuplar iki sürüm arasında iki
 * yönde açılır. Uygulama katmanında yerinde yükseltme src/__tests__/app/algoritmaGecisi.test.ts'te.
 *
 * Yeni bir algoritma eklenirken: sahte algoritmaların yerine (ya da yanına) gerçeği konup bu testler yeniden koşulur.
 */

const YENI_IMZA = ED25519_TEST.id;
const YENI_KEM = X25519_TEST.id;

/** Klasik kimlik ve imza tohumları sabit: aynı cihaz eski sürümle de yeni sürümle de kurulabilsin (yerinde yükseltme). */
interface Cihaz {
  exported: ExportedDeviceIdentity;
  tohumlar: Map<string, Uint8Array>;
  kemCiftleri: Map<string, { seed: Uint8Array; publicKey: Uint8Array }>;
}

async function cihaz(ad: string, platform: DevicePlatform): Promise<Cihaz> {
  const { exported } = await DeviceIdentity.create(ad, platform);
  const tohumlar = new Map<string, Uint8Array>();
  const kemCiftleri = new Map<string, { seed: Uint8Array; publicKey: Uint8Array }>();
  for (const spec of YENI_TABLO) {
    if (spec.kind === 'sig') tohumlar.set(spec.id, randomBytes(spec.seedBytes));
    else kemCiftleri.set(spec.id, await yeniWebKem(spec.id).generate());
  }
  return { exported, tohumlar, kemCiftleri };
}

/** Cihazın bir sürümdeki kimliği: tablonun (eksikler hariç) her algoritmasının anahtarıyla. */
async function surum(c: Cihaz, tablo: AlgorithmTable, eksik: readonly string[] = []): Promise<DeviceIdentity> {
  let kimlik = await DeviceIdentity.restore(c.exported, tablo);
  for (const spec of tablo) {
    if (eksik.includes(spec.id)) continue;
    kimlik =
      spec.kind === 'kem'
        ? await kimlik.withKem(spec.id, c.kemCiftleri.get(spec.id) as { seed: Uint8Array; publicKey: Uint8Array }, yeniWebKem(spec.id))
        : await kimlik.withSignature(spec.id, c.tohumlar.get(spec.id) as Uint8Array, yeniWebDsa(spec.id));
  }
  return kimlik;
}
const eskiSurum = (c: Cihaz) => surum(c, ALGORITHMS);
const yeniSurum = (c: Cihaz, eksik: readonly string[] = []) => surum(c, YENI_TABLO, eksik);

const ts = (ms: number, yapan: DeviceIdentity) => HybridLogicalClock.format({ wallMs: BASLANGIC_MS + ms, counter: 0, nodeId: yapan.deviceId });
/** Eşleşme işlemi: eşleşmede doğrulanan anahtarlar hedefte (listedeki bilgi). */
const ekle = (yapan: DeviceIdentity, hedef: DeviceIdentity | DevicePublicInfo, ms: number) =>
  DeviceRegistry.createAddOp(yapan, hedef instanceof DeviceIdentity ? hedef.listedInfo : hedef, ts(ms, yapan));
/** Kendi duyurusu; önceki işlem listesi her imza algoritması için o algoritmanın imzası olmayan kendi işlemleriyle. */
async function duyur(kimlik: DeviceIdentity, ms: number, islemler: RegistryOp[] = []): Promise<RegistryOp> {
  const priorOps = [];
  for (const alg of kimlik.signatureAlgorithms) {
    const ops = await DeviceRegistry.priorOpsOf(kimlik.deviceId, alg, islemler);
    if (ops.length > 0) priorOps.push({ alg, ops });
  }
  return DeviceRegistry.createAddOp(kimlik, priorOps.length > 0 ? { ...kimlik.listedInfo, priorOps } : kimlik.listedInfo, ts(ms, kimlik));
}
const gorunum = (kimlik: DeviceIdentity, islemler: readonly RegistryOp[]) =>
  DeviceRegistry.load(kimlik.publicInfo, islemler, DeviceRegistry.optionsFor(kimlik));
/** İşlemden bir algoritmanın imzasını çıkarır (aktarıcı ya da saldırgan). */
const imzasiz = (islem: RegistryOp, alg: string): RegistryOp => {
  const kalan = (islem.algSignatures ?? []).filter((imza) => imza.alg !== alg);
  const { algSignatures: _imzalar, ...govde } = islem;
  return kalan.length > 0 ? { ...govde, algSignatures: kalan } : govde;
};
const algoritmalar = (bilgi?: DevicePublicInfo) => bilgi?.algKeys?.map((entry) => entry.alg);
const kemOf = (zarf: SealedEnvelope) => zarf.kem?.map((entry) => entry.alg);
const imzalarOf = (zarf: SealedEnvelope) => zarf.sg?.map((entry) => entry.alg);
/** Zarftan bir algoritmanın imzasını çıkarır. */
const zarfImzasiz = (zarf: SealedEnvelope, alg: string): SealedEnvelope => ({ ...zarf, sg: zarf.sg?.filter((entry) => entry.alg !== alg) });
/** Mektubu, alıcının cihaz listesindeki bilgiyle açar (motor gibi). */
const ac = (alici: DeviceIdentity, liste: DeviceRegistry, zarf: SealedEnvelope) =>
  openEnvelope(alici, (iddia) => liste.getDevice(iddia.deviceId), zarf);

describe('algoritma geçişi: eski sürüm (bugünkü tablo) ile yeni sürüm (sahte algoritmalarla) yan yana', () => {
  let macC: Cihaz;
  let iphoneC: Cihaz;
  let ipadC: Cihaz;
  /** Eski sürüm. */
  let mac: DeviceIdentity;
  /** Yeni sürüm. */
  let iphone: DeviceIdentity;
  let ipad: DeviceIdentity;
  /** Mac iPhone ve iPad'le eşleşmiş; herkes duyurmuş. iPhone ile iPad birbirini Mac üzerinden tanır. */
  let kasa: RegistryOp[];
  let iphoneDuyurusu: RegistryOp;

  beforeAll(async () => {
    [macC, iphoneC, ipadC] = await Promise.all([cihaz('Mac', 'macos'), cihaz('iPhone', 'ios'), cihaz('iPad', 'ios')]);
    mac = await eskiSurum(macC);
    iphone = await yeniSurum(iphoneC);
    ipad = await yeniSurum(ipadC);
    iphoneDuyurusu = await duyur(iphone, 3);
    kasa = [
      await ekle(mac, iphone, 1),
      await ekle(iphone, mac, 1),
      await ekle(mac, ipad, 2),
      await ekle(ipad, mac, 2),
      await duyur(mac, 3),
      iphoneDuyurusu,
      await duyur(ipad, 3),
    ];
  });

  it('önkoşul: iki sürümün anahtarları ve imzaları', () => {
    expect(algoritmalar(mac.listedInfo)).toEqual([ML_DSA_87.id, ML_KEM_1024.id]);
    expect(algoritmalar(iphone.listedInfo)).toEqual([YENI_IMZA, ML_DSA_87.id, ML_KEM_1024.id, YENI_KEM]);
    expect(iphoneDuyurusu.algSignatures?.map((imza) => imza.alg)).toEqual([YENI_IMZA, ML_DSA_87.id]);
  });

  it('eski sürüm, eşlerinin bilmediği bir algoritmayı duyurduğunu görür ("bu cihazı güncelle" notu); yeni sürüm görmez', async () => {
    const yeniler = [iphone.deviceId, ipad.deviceId].sort();
    expect((await gorunum(mac, kasa)).newerPeers()).toEqual(yeniler);
    expect((await gorunum(iphone, kasa)).newerPeers()).toEqual([]);
    // Listede olmayan cihazın duyurusu sayılmaz
    const yabanci = await yeniSurum(await cihaz('Yabancı', 'linux'));
    expect((await gorunum(mac, [...kasa, await duyur(yabanci, 4)])).newerPeers()).toEqual(yeniler);
  });

  describe('eşleşme', () => {
    const saat = { now: () => BASLANGIC_MS };

    for (const [ad, davetEden, katilan] of [
      ['eski sürüm QR gösterir, yeni sürüm katılır', () => mac, () => iphone],
      ['yeni sürüm QR gösterir, eski sürüm katılır', () => iphone, () => mac],
    ] as const) {
      it(`${ad}: QR'daki özet bilinmeyen öğeleri de kapsar, iki tarafın kodu aynı`, async () => {
        const oturum = PairingSession.create(davetEden(), saat);
        const davet = await parseInvitation(oturum.qrPayload, saat);
        expect(davet.keyDigest).toBe(bytesToBase64Url(davetEden().keyDigest as Uint8Array));
        const selam = await createPairingHello(katilan(), davet);
        const alinan = await oturum.receive(selam.envelope);
        if (alinan.type !== 'hello') throw new Error('Selam kabul edilmedi');
        const cevap = await openPairingHelloReply(katilan(), davet, selam, alinan.reply);
        const istek = await oturum.receive(await createPairingRequest(katilan(), davet, selam, cevap));
        if (istek.type !== 'request') throw new Error('İstek kabul edilmedi');

        // Bilinmeyen algoritmaların anahtarları da olduğu gibi geçer (eşleşme işlemi onları taşır)
        expect(cevap.inviter).toEqual(davetEden().listedInfo);
        expect(istek.joiner).toEqual(katilan().listedInfo);
        expect(istek.code).toBe(await joinerSafetyCode(katilan(), davet, selam, cevap));
        expect(await ekle(davetEden(), istek.joiner, 1)).toBeDefined();
        expect(await ekle(katilan(), cevap.inviter, 1)).toBeDefined();
      });
    }

    it('yeni sürümün bilinmeyen anahtarı eşleşmede silinemez: özet ve kanıt onu da bağlar', async () => {
      // Eski sürüm QR gösterir; yeni sürümün isteğinden Ed25519-TEST anahtarı çıkarılır
      const oturum = PairingSession.create(mac, saat);
      const davet = await parseInvitation(oturum.qrPayload, saat);
      const selam = await createPairingHello(iphone, davet);
      const alinan = await oturum.receive(selam.envelope);
      if (alinan.type !== 'hello') throw new Error('Selam kabul edilmedi');
      const cevap = await openPairingHelloReply(iphone, davet, selam, alinan.reply);
      const istek = await createPairingRequest(iphone, davet, selam, cevap);
      const ileti = JSON.parse(bytesToUtf8((await openEnvelope(mac, (gonderen) => gonderen, istek)).plaintext));
      const eksik = { ...ileti, algKeys: ileti.algKeys.filter((entry: { alg: string }) => entry.alg !== YENI_IMZA) };

      await expect(oturum.receive(await sealEnvelope(iphone, mac.publicInfo, utf8ToBytes(JSON.stringify(eksik))))).rejects.toThrow(PairingError);
      expect(await DeviceIdentity.keysDigest(eksik.algKeys)).not.toEqual(iphone.keyDigest);
      expect(await oturum.receive(istek)).toMatchObject({ type: 'request', joiner: iphone.listedInfo });
    });
  });

  describe('cihaz listesi', () => {
    it('eski sürüm yeni algoritmayı yok sayar ama korur: üye görünümünde yok, işlemde aynen; aktardığı işlem imzasını kaybetmez', async () => {
      const eski = await gorunum(mac, kasa);
      const islem = await ekle(iphone, { ...(await DeviceIdentity.create('Tablet', 'android')).identity.publicInfo }, 4);
      expect(await eski.addOps([islem])).toHaveLength(1);

      // Üye görünümü yalnız bilinen algoritmalar; sabitleme yalnız desteklenen
      expect(algoritmalar(eski.getDevice(iphone.deviceId))).toEqual([ML_DSA_87.id, ML_KEM_1024.id]);
      expect(eski.pinnedKey(iphone.deviceId, YENI_IMZA)).toBeUndefined();
      expect(eski.pinnedKey(iphone.deviceId, ML_DSA_87.id)).toBe(iphone.publicKeyOf(ML_DSA_87.id));
      // İşlem ve duyuru olduğu gibi saklanır ve aktarılır: bilinmeyen anahtarlar ve imzalar dahil
      const aktarilan: RegistryOp[] = JSON.parse(JSON.stringify(eski.getOps()));
      expect(aktarilan.find((op) => op.opId === islem.opId)).toEqual(islem);
      expect(aktarilan.find((op) => op.opId === iphoneDuyurusu.opId)).toEqual(iphoneDuyurusu);

      // Yeni sürümdeki iPad işlemleri eski Mac'ten alır: iPhone'un Ed25519-TEST imzası doğrulanır
      const yeni = await gorunum(ipad, [await ekle(ipad, mac, 2), await ekle(mac, ipad, 2)]);
      const sonuc = await yeni.merge(aktarilan, { remote: true });
      expect(sonuc.removed).toEqual([]);
      expect(yeni.hasOp(islem.opId)).toBe(true);
      expect(yeni.pinnedKey(iphone.deviceId, YENI_IMZA)).toBe(iphone.publicKeyOf(YENI_IMZA));
      expect(algoritmalar(yeni.getDevice(iphone.deviceId))).toEqual(algoritmalar(iphone.listedInfo));
    });

    it('yeni sürüm anahtarı sabitledikten sonra o imzası olmayan işlemi reddeder; eski sürüm kabul eder (bilmediği imza)', async () => {
      const yeni = await gorunum(ipad, kasa);
      const eski = await gorunum(mac, kasa);
      const islem = await ekle(iphone, (await DeviceIdentity.create('Tablet', 'android')).identity.publicInfo, 5);
      const eksik = imzasiz(islem, YENI_IMZA);

      expect(yeni.pinnedKey(iphone.deviceId, YENI_IMZA)).toBe(iphone.publicKeyOf(YENI_IMZA));
      expect(await yeni.addOps([eksik])).toEqual([]);
      expect(await eski.addOps([eksik])).toHaveLength(1);
      // Başka Ed25519-TEST anahtarıyla imzalı (klasik ve ML-DSA anahtarı kırılmış iPhone adına) da reddedilir
      const sahte = await yeniSurum({ ...iphoneC, tohumlar: new Map(iphoneC.tohumlar).set(YENI_IMZA, randomBytes(32)) });
      expect(await yeni.addOps([await ekle(sahte, (await DeviceIdentity.create('x', 'android')).identity.publicInfo, 6)])).toEqual([]);
      expect(await yeni.addOps([islem])).toHaveLength(1);
    });

    it('algoritmayı sonradan kazanan cihaz: önceki işlemleri priorOps ile geçerli kalır, listede olmayan geriye tarihli işlem düşer', async () => {
      // Tablet önce eski sürüm: Mac'le eşleşir, bir cihaz ekler; sonra yeni sürüme geçip duyurur
      const tabletC = await cihaz('Tablet', 'android');
      const tabletEski = await eskiSurum(tabletC);
      const tabletYeni = await yeniSurum(tabletC);
      const telefon = (await DeviceIdentity.create('Telefon', 'android')).identity;
      const once = [await ekle(mac, tabletEski, 10), await ekle(tabletEski, mac, 10), await duyur(tabletEski, 11), await ekle(tabletEski, telefon, 12)];
      const duyuru = await duyur(tabletYeni, 20, once);
      expect(entryOf(duyuru.target?.priorOps, YENI_IMZA)?.ops).toHaveLength(3);
      expect(entryOf(duyuru.target?.priorOps, ML_DSA_87.id)).toBeUndefined();
      // Saldırgan tabletin eski anahtarlarıyla (Ed25519-TEST'siz) geriye tarihli bir ekleme uydurur
      const uydurma = await ekle(tabletEski, (await DeviceIdentity.create('Uydurma', 'android')).identity.publicInfo, 13);

      const yeni = await gorunum(ipad, [...kasa, ...once, duyuru, uydurma]);
      expect(yeni.pinnedKey(tabletYeni.deviceId, YENI_IMZA)).toBe(tabletYeni.publicKeyOf(YENI_IMZA));
      expect(yeni.isTrusted(telefon.deviceId)).toBe(true);
      for (const islem of once) expect(yeni.hasOp(islem.opId)).toBe(true);
      expect(yeni.hasOp(uydurma.opId)).toBe(false);
      expect(yeni.removedOnLoad).toEqual([uydurma.opId]);
      // Eski sürüm Ed25519-TEST'i bilmez: uydurmayı ayırt edemez (bilinen sınır), ML-DSA kuralları sürer
      const eski = await gorunum(mac, [...kasa, ...once, duyuru, uydurma]);
      expect(eski.hasOp(uydurma.opId)).toBe(true);
    });

    it('anahtarı kaldıran duyuru geçersiz: yeni sürüm reddeder, sabitleme kalır', async () => {
      const yeni = await gorunum(ipad, kasa);
      // Aynı iPhone, Ed25519-TEST'siz (çalışma ortamı kaybetti ya da saldırgan düşürmek istiyor), ML-DSA ile imzalı
      const kaldiran = await duyur(await yeniSurum(iphoneC, [YENI_IMZA]), 7);

      expect(await yeni.addOps([kaldiran])).toEqual([]);
      expect(yeni.pinnedKey(iphone.deviceId, YENI_IMZA)).toBe(iphone.publicKeyOf(YENI_IMZA));
      // Eski sürüm Ed25519-TEST'i bilmez: onun için duyuru geçerli (ML-DSA sabit kaldı)
      expect(await (await gorunum(mac, kasa)).addOps([kaldiran])).toHaveLength(1);
    });

    it('başka anahtarı kanıtlı duyuran işlem çelişkidir: saklanır, sayılmaz, sabitleme değişmez', async () => {
      const yeni = await gorunum(ipad, kasa);
      const baska = await yeniSurum({ ...iphoneC, tohumlar: new Map(iphoneC.tohumlar).set(YENI_IMZA, randomBytes(32)) });
      const degisim = await duyur(baska, 8);

      await yeni.addOps([degisim]);
      expect(yeni.hasOp(degisim.opId)).toBe(true);
      expect(yeni.pinnedKey(iphone.deviceId, YENI_IMZA)).toBe(iphone.publicKeyOf(YENI_IMZA));
      expect(yeni.keyConflicts()).toEqual([{ deviceId: iphone.deviceId, reportedBy: [iphone.deviceId] }]);
      // Eski sürümde çelişki yok: bilmediği algoritma hiçbir şey sabitlemez
      const eski = await gorunum(mac, kasa);
      await eski.addOps([degisim]);
      expect(eski.keyConflicts()).toEqual([]);
    });

    it('daha iyi kopya: eski sürümde de imzaları kesin üst küme olan kopya azının yerini alır, tersi olmaz', async () => {
      const islem = await ekle(iphone, (await DeviceIdentity.create('Tablet', 'android')).identity.publicInfo, 9);
      const eksik = imzasiz(islem, YENI_IMZA);
      const baskaImza = {
        ...islem,
        algSignatures: islem.algSignatures?.map((imza) => (imza.alg === YENI_IMZA ? { ...imza, sig: bytesToBase64Url(randomBytes(64)) } : imza)),
      };
      const eski = await gorunum(mac, kasa);

      expect(await eski.addOps([eksik])).toHaveLength(1);
      expect((await eski.merge([islem], { remote: true })).accepted).toEqual([islem]);
      expect(eski.getOps().find((op) => op.opId === islem.opId)).toEqual(islem);
      // Eksik kopya ve aynı algoritmalarla başka imzalı kopya yerini almaz
      expect((await eski.merge([eksik, baskaImza], { remote: true })).accepted).toEqual([]);
      expect(eski.getOps().find((op) => op.opId === islem.opId)).toEqual(islem);
    });
  });

  describe('mektuplar', () => {
    let macListesi: DeviceRegistry;
    let iphoneListesi: DeviceRegistry;
    let ipadListesi: DeviceRegistry;
    const ileti = utf8ToBytes('{"type":"update","records":[],"ops":[],"sentAt":1}');

    beforeAll(async () => {
      macListesi = await gorunum(mac, kasa);
      iphoneListesi = await gorunum(iphone, kasa);
      ipadListesi = await gorunum(ipad, kasa);
    });

    it('ortak KEM\'lerin en yüksek sıralısı seçilir: yeniler arasında X25519-TEST, eskiyle ML-KEM-1024', async () => {
      expect(kemOf(await sealEnvelope(iphone, iphoneListesi.getDevice(ipad.deviceId) as DevicePublicInfo, ileti))).toEqual([YENI_KEM]);
      expect(kemOf(await sealEnvelope(iphone, iphoneListesi.getDevice(mac.deviceId) as DevicePublicInfo, ileti))).toEqual([ML_KEM_1024.id]);
      // Eski sürüm X25519-TEST anahtarını görmez bile (üye görünümü bilinen algoritmalarla)
      expect(kemOf(await sealEnvelope(mac, macListesi.getDevice(iphone.deviceId) as DevicePublicInfo, ileti))).toEqual([ML_KEM_1024.id]);
      expect(kemOf(await sealEnvelope(mac, iphone.listedInfo, ileti))).toEqual([ML_KEM_1024.id]);
    });

    it('eşit sıradaki KEM\'lerden adı alfabede önce gelen seçilir', async () => {
      const ikiz = { ...X25519_TEST, id: 'W25519-TEST' };
      const tablo = [...YENI_TABLO, ikiz];
      const iki = async (ad: string) =>
        (await DeviceIdentity.create(ad, 'ios', tablo)).identity
          .withKem(YENI_KEM, await x25519Backend.generate(), x25519Backend)
          .then(async (kimlik) => kimlik.withKem(ikiz.id, await x25519Backend.generate(), x25519Backend));
      const a = await iki('A');
      const b = await iki('B');
      const zarf = await sealEnvelope(a, b.listedInfo, ileti);
      expect(kemOf(zarf)).toEqual(['W25519-TEST']);
      expect((await openEnvelope(b, () => a.listedInfo, zarf)).plaintext).toEqual(ileti);
    });

    it('mektuplar iki sürüm arasında iki yönde açılır; her sürüm bildiği ve doğrulayabildiği imzaları ister', async () => {
      const macDan = await sealEnvelope(mac, macListesi.getDevice(iphone.deviceId) as DevicePublicInfo, ileti);
      const iphoneDan = await sealEnvelope(iphone, iphoneListesi.getDevice(mac.deviceId) as DevicePublicInfo, ileti);
      const ipadDen = await sealEnvelope(ipad, ipadListesi.getDevice(iphone.deviceId) as DevicePublicInfo, ileti);

      expect(imzalarOf(macDan)).toEqual([ML_DSA_87.id]);
      expect(imzalarOf(iphoneDan)).toEqual([YENI_IMZA, ML_DSA_87.id]);
      expect((await ac(iphone, iphoneListesi, macDan)).plaintext).toEqual(ileti);
      expect((await ac(mac, macListesi, iphoneDan)).plaintext).toEqual(ileti);
      expect((await ac(iphone, iphoneListesi, ipadDen)).plaintext).toEqual(ileti);
      // Eski sürüm Ed25519-TEST imzasını yok sayar: o imza silinmiş mektubu da açar, ML-DSA imzası silinmişi açmaz
      expect((await ac(mac, macListesi, zarfImzasiz(iphoneDan, YENI_IMZA))).plaintext).toEqual(ileti);
      await expect(ac(mac, macListesi, zarfImzasiz(iphoneDan, ML_DSA_87.id))).rejects.toThrow(EnvelopeError);
    });

    it('yeni sürüm anahtarı sabitledikten sonra o imzası olmayan ya da başka anahtarla imzalı mektubu reddeder', async () => {
      const zarf = await sealEnvelope(iphone, iphoneListesi.getDevice(ipad.deviceId) as DevicePublicInfo, ileti);
      const sahte = await yeniSurum({ ...iphoneC, tohumlar: new Map(iphoneC.tohumlar).set(YENI_IMZA, randomBytes(32)) });

      await expect(ac(ipad, ipadListesi, zarfImzasiz(zarf, YENI_IMZA))).rejects.toThrow(EnvelopeError);
      await expect(ac(ipad, ipadListesi, await sealEnvelope(sahte, ipad.listedInfo, ileti))).rejects.toThrow(EnvelopeError);
      expect((await ac(ipad, ipadListesi, zarf)).plaintext).toEqual(ileti);
      // Ed25519-TEST'i doğrulayamayan (çalışma ortamı desteklemiyor) yeni sürüm o imzayı istemez
      const desteksiz = await yeniSurum(ipadC, [YENI_IMZA]);
      const desteksizListe = await gorunum(desteksiz, kasa);
      expect((await ac(desteksiz, desteksizListe, zarfImzasiz(zarf, YENI_IMZA))).plaintext).toEqual(ileti);
    });
  });

  it('sahte arka uçlar gerçekten çalışır (testin önkoşulu)', async () => {
    const tohum = randomBytes(32);
    const acik = await ed25519Backend.publicKey(tohum);
    const imza = await (await ed25519Backend.importPrivateKey(tohum, acik)).sign(utf8ToBytes('x'));
    expect(await ed25519Backend.verify(acik, imza, utf8ToBytes('x'))).toBe(true);
    expect(await ed25519Backend.verify(acik, imza, utf8ToBytes('y'))).toBe(false);
    const cift = await x25519Backend.generate();
    const { sharedSecret, ciphertext } = await x25519Backend.encapsulate(cift.publicKey);
    expect(await (await x25519Backend.importPrivateKey(cift)).decapsulate(ciphertext)).toEqual(sharedSecret);
  });
});
