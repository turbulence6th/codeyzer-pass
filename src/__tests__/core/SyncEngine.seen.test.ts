// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { openEnvelope, sealEnvelope } from '@/core/crypto/envelope';
import { bytesToUtf8, utf8ToBytes } from '@/core/encoding';
import { knowledgeDigest } from '@/core/sync/knowledge';
import { MAX_SEEN_CLAIMS } from '@/core/sync/SyncEngine';
import { MAX_INBOX_RECORDS } from '@/core/sync/table';
import { cihazOlustur, eslestir, parolaKaydi, senkronize } from './coreTestHelpers';
import type { TestCihazi } from './coreTestHelpers';

/**
 * Mektuplarda geçişli bilgi (POSTA_VE_BULUT.md 3.8 › Geçişli bilgi; 2. aşama, 25 Aralık 2026): güncelleme, durum ve ayrılış
 * mektubu isteğe bağlı `seen` taşır: `by`'daki her cihaz alıcının kısa özeti `d` olan halini (ya da fazlasını) taşıyor.
 * Motor yalnız taşır ve okur: alan, `by`'dan kendini ve listede olmayan cihazları çıkarır. Ne anlama geldiğine uygulama
 * karar verir (src/app/seen.ts). Önceki sürüm alanı bilmez, mektubu yine açar.
 */

const D1 = 'A'.repeat(43);
const D2 = 'B'.repeat(43);

async function ucCihaz(): Promise<{ mac: TestCihazi; ipad: TestCihazi; telefon: TestCihazi }> {
  const mac = await cihazOlustur('Mac', 'macos');
  const ipad = await cihazOlustur('iPad', 'ios');
  const telefon = await cihazOlustur('iPhone', 'ios');
  await eslestir(mac, ipad);
  await eslestir(mac, telefon);
  await senkronize(mac, ipad);
  await senkronize(mac, telefon);
  await senkronize(ipad, telefon).catch(() => undefined);
  return { mac, ipad, telefon };
}

/** Alıcıya gönderenin adına ham bir mektup mühürler (biçimin sınırlarını denemek için). */
async function hamMektup(gonderen: TestCihazi, alici: TestCihazi, mesaj: unknown) {
  return sealEnvelope(gonderen.identity, alici.identity.publicInfo, utf8ToBytes(JSON.stringify(mesaj)));
}

async function duzMetin(alici: TestCihazi, zarf: Awaited<ReturnType<typeof hamMektup>>) {
  const { plaintext } = await openEnvelope(alici.identity, (claimed) => alici.engine.registry.getDevice(claimed.deviceId), zarf);
  return JSON.parse(bytesToUtf8(plaintext)) as Record<string, unknown>;
}

describe('SyncEngine - mektuplarda geçişli bilgi (seen)', () => {
  it('güncelleme mektubu seen taşımalı; alan kendini ve listede olmayanı çıkarmalı, göndereni bırakmalı', async () => {
    const { mac, ipad, telefon } = await ucCihaz();
    const yabanci = 'Z'.repeat(22);
    const zarf = await mac.engine.sealUpdate(telefon.engine.deviceId, [], [], undefined, [
      { d: D1, by: [mac.engine.deviceId, ipad.engine.deviceId, telefon.engine.deviceId, yabanci] },
    ]);
    expect((await duzMetin(telefon, zarf)).seen).toEqual([{ d: D1, by: [mac.engine.deviceId, ipad.engine.deviceId, telefon.engine.deviceId, yabanci] }]);
    const sonuc = await telefon.engine.receiveLetter(zarf);
    expect(sonuc.seen).toEqual([{ d: D1, by: [mac.engine.deviceId, ipad.engine.deviceId] }]);
  });

  it('iddianın kaynağı (origin) mektupta da taşınmalı; alan listede kalan cihazların listedeki kaynağını döndürmeli', async () => {
    const { mac, ipad, telefon } = await ucCihaz();
    const yabanci = 'Z'.repeat(22);
    const zarf = await mac.engine.sealUpdate(telefon.engine.deviceId, [], [], undefined, [
      { d: D1, by: [mac.engine.deviceId, ipad.engine.deviceId, yabanci], origin: { [ipad.engine.deviceId]: mac.engine.deviceId, [yabanci]: mac.engine.deviceId } },
    ]);
    expect((await telefon.engine.receiveLetter(zarf)).seen).toEqual([{ d: D1, by: [mac.engine.deviceId, ipad.engine.deviceId], origin: { [ipad.engine.deviceId]: mac.engine.deviceId } }]);
  });

  it('listede olmayan kaynak düşmeli, iddia kalmalı', async () => {
    const { mac, ipad, telefon } = await ucCihaz();
    const yabanci = 'Z'.repeat(22);
    const zarf = await mac.engine.sealUpdate(telefon.engine.deviceId, [], [], undefined, [
      { d: D1, by: [mac.engine.deviceId, ipad.engine.deviceId], origin: { [ipad.engine.deviceId]: yabanci } },
    ]);
    expect((await telefon.engine.receiveLetter(zarf)).seen).toEqual([{ d: D1, by: [mac.engine.deviceId, ipad.engine.deviceId] }]);
  });

  it('seen verilmezse mektupta alan olmamalı (bugünkü biçim); alan da seen döndürmemeli', async () => {
    const { mac, telefon } = await ucCihaz();
    const zarf = await mac.engine.sealUpdate(telefon.engine.deviceId, [], []);
    expect(await duzMetin(telefon, zarf)).not.toHaveProperty('seen');
    expect((await telefon.engine.receiveLetter(zarf)).seen).toBeUndefined();
    const durum = await mac.engine.sealStatus(telefon.engine.deviceId);
    expect(await duzMetin(telefon, durum)).not.toHaveProperty('seen');
  });

  it('durum mektubu seen taşımalı; kısa özet yine bildiklerden olmalı', async () => {
    const { mac, ipad, telefon } = await ucCihaz();
    const zarf = await mac.engine.sealStatus(telefon.engine.deviceId, [{ d: D2, by: [mac.engine.deviceId, ipad.engine.deviceId] }]);
    const sonuc = await telefon.engine.receiveLetter(zarf);
    expect(sonuc.status?.digest).toBe(await knowledgeDigest(mac.engine.knowledge()));
    expect(sonuc.seen).toEqual([{ d: D2, by: [mac.engine.deviceId, ipad.engine.deviceId] }]);
  });

  it('okurken sınırlar: en çok beş girdi (eşin dört özeti ve gönderenin son hali), by en çok 256 cihaz; bozuk girdi atlanmalı, mektup yine açılmalı', async () => {
    const { mac, ipad, telefon } = await ucCihaz();
    const by = [ipad.engine.deviceId, ...Array.from({ length: 300 }, (_, index) => `x${index}`)];
    const girdiler = [
      { d: 'kısa', by: [ipad.engine.deviceId] },
      { d: D1, by: 'iPad' },
      { d: D1, by: [] },
      { d: D2, by: [42, ''] },
      ...Array.from({ length: 6 }, () => ({ d: D1, by })),
    ];
    const zarf = await hamMektup(mac, telefon, { type: 'update', records: [], ops: [], sentAt: mac.now(), seen: girdiler });
    const sonuc = await telefon.engine.receiveLetter(zarf);
    expect(sonuc.seen).toHaveLength(MAX_SEEN_CLAIMS);
    sonuc.seen?.forEach((claim) => expect(claim).toEqual({ d: D1, by: [ipad.engine.deviceId] }));
    // 256'dan sonrası okunmaz: listede olan cihaz sonda kalsa da sayılmaz
    const sonda = await hamMektup(mac, telefon, {
      type: 'update',
      records: [],
      ops: [],
      sentAt: mac.now(),
      seen: [{ d: D1, by: [...Array.from({ length: 256 }, (_, index) => `x${index}`), ipad.engine.deviceId] }],
    });
    expect((await telefon.engine.receiveLetter(sonda)).seen).toBeUndefined();
    // Dizi değilse yok sayılır
    const bozuk = await hamMektup(mac, telefon, { type: 'status', records: [], ops: [], sentAt: mac.now(), digest: D1, seen: { d: D1 } });
    const durum = await telefon.engine.receiveLetter(bozuk);
    expect(durum.status?.digest).toBe(D1);
    expect(durum.seen).toBeUndefined();
  });

  it('bilinmeyen gelecek alanı mektubu düşürmemeli (önceki sürümün okuyucusu seen için de böyle)', async () => {
    const { mac, telefon } = await ucCihaz();
    const zarf = await hamMektup(mac, telefon, {
      type: 'update',
      records: [],
      ops: [],
      sentAt: mac.now(),
      seen: [{ d: D1, by: [mac.engine.deviceId], gelecek: true }],
      gelecekAlan: { v: 2 },
    });
    const sonuc = await telefon.engine.receiveLetter(zarf);
    expect(sonuc.sender).toBe(mac.engine.deviceId);
    expect(sonuc.seen).toEqual([{ d: D1, by: [mac.engine.deviceId] }]);
  });

  it('ayrılış mektubu eş başına seen taşımalı; alan, ayrılan çıkarılmış olsa da kalan cihazları okumalı', async () => {
    const { mac, ipad, telefon } = await ucCihaz();
    await mac.engine.save(parolaKaydi('GitHub'), 'a');
    const { letters } = await mac.engine.sealLeave((peerId) => (peerId === telefon.engine.deviceId ? [{ d: D1, by: [mac.engine.deviceId, ipad.engine.deviceId] }] : undefined));
    const telefona = letters.find((letter) => letter.peerId === telefon.engine.deviceId);
    const ipada = letters.find((letter) => letter.peerId === ipad.engine.deviceId);
    expect((await duzMetin(ipad, ipada?.envelope as NonNullable<typeof ipada>['envelope'])).seen).toBeUndefined();
    const sonuc = await telefon.engine.receiveLetter(telefona?.envelope as NonNullable<typeof telefona>['envelope']);
    expect(telefon.engine.registry.isRemoved(mac.engine.deviceId)).toBe(true);
    // Ayrılan artık listede değil: yalnız kalan iPad
    expect(sonuc.seen).toEqual([{ d: D1, by: [ipad.engine.deviceId] }]);
  });

  it('ayrılış mektubu eklemeyi kutusunda bekleyen cihazları söyleyebilmeli (introduced): alan listedeki diğerlerini okur; önceki sürüm alanı atar', async () => {
    const { mac, ipad, telefon } = await ucCihaz();
    const listedeYok = 'Z'.repeat(22);
    const { letters } = await mac.engine.sealLeave((peerId) =>
      peerId === telefon.engine.deviceId ? { introduced: [ipad.engine.deviceId, telefon.engine.deviceId, mac.engine.deviceId, listedeYok, 'bozuk', ipad.engine.deviceId] } : undefined
    );
    const telefona = letters.find((letter) => letter.peerId === telefon.engine.deviceId)?.envelope as Awaited<ReturnType<typeof hamMektup>>;
    const ipada = letters.find((letter) => letter.peerId === ipad.engine.deviceId)?.envelope as Awaited<ReturnType<typeof hamMektup>>;
    expect(await duzMetin(ipad, ipada)).not.toHaveProperty('introduced');
    // Düz metinde ayrı, üst düzey alan: önceki sürümün okuyucusu (parseLetter) bilmediği alanı atar, gerisini aynen okur
    const duz = await duzMetin(telefon, telefona);
    expect(duz.introduced).toEqual([ipad.engine.deviceId, telefon.engine.deviceId, mac.engine.deviceId, listedeYok]);
    expect(duz.type).toBe('update');
    expect((duz.ops as unknown[]).length).toBe(1);
    const sonuc = await telefon.engine.receiveLetter(telefona);
    expect(telefon.engine.registry.isRemoved(mac.engine.deviceId)).toBe(true);
    expect(sonuc.introduced).toEqual([ipad.engine.deviceId]);
    // Alansız mektup (önceki sürüm, güncelleme mektubu): bilgi yok
    const eski = await hamMektup(ipad, telefon, { type: 'update', records: [], ops: [], sentAt: ipad.now(), introduced: 'bozuk' });
    expect((await telefon.engine.receiveLetter(eski)).introduced).toBeUndefined();
  });

  it('mühürlerken de sınır: en çok dört girdi, by en çok 256', async () => {
    const { mac, telefon } = await ucCihaz();
    const by = Array.from({ length: 300 }, (_, index) => `x${index}`);
    const zarf = await mac.engine.sealUpdate(
      telefon.engine.deviceId,
      [],
      [],
      undefined,
      Array.from({ length: 6 }, () => ({ d: D1, by }))
    );
    const seen = (await duzMetin(telefon, zarf)).seen as Array<{ by: string[] }>;
    expect(seen).toHaveLength(MAX_SEEN_CLAIMS);
    seen.forEach((claim) => expect(claim.by).toHaveLength(256));
  });

  it('mektubu büyütmemeli: dört cihazlı kasada en dolu hali birkaç yüz bayt (syncLoad.test.ts ölçüsüyle)', async () => {
    const { mac, ipad, telefon } = await ucCihaz();
    const boyut = async (seen?: Array<{ d: string; by: string[] }>) => JSON.stringify(await mac.engine.sealStatus(telefon.engine.deviceId, seen)).length;
    const dorduncu = 'Q'.repeat(22);
    // Dört cihaz: alıcı dışında üç cihaz, her biri ayrı bir özette (en kötü dağılım), bir de alıcının en yeni özeti
    const seen = [D1, D2, 'C'.repeat(43), 'D'.repeat(43)].map((d, index) => ({ d, by: [[mac.engine.deviceId], [ipad.engine.deviceId], [dorduncu], [mac.engine.deviceId]][index] }));
    const fark = (await boyut(seen)) - (await boyut());
    // Düz metin ~4 × 80 bayt, zarfta base64'le ~4/3
    expect(fark).toBeGreaterThan(0);
    expect(fark).toBeLessThanOrEqual(600);
  });
});

/**
 * Okunan kutular (POSTA_VE_BULUT.md 3.12 › Okunan kutular; 26 Aralık 2026): her mektup gönderenin o an okuduğu bulut
 * kutularını isteğe bağlı `boxes` alanıyla söyler (motorun `setBoxes`'ı; verilmemişse alan yok). Boş liste de bilgidir ("hiçbir
 * kutudan okumuyorum"). Önceki sürüm alanı bilmez, mektubu yine açar.
 */
describe('SyncEngine - mektuplarda okunan kutular (boxes)', () => {
  it('setBoxes verilince güncelleme, durum ve ayrılış mektubu boxes taşımalı; alan onu döndürmeli', async () => {
    const { mac, telefon } = await ucCihaz();
    expect(await duzMetin(telefon, await mac.engine.sealUpdate(telefon.engine.deviceId, [], []))).not.toHaveProperty('boxes');
    mac.engine.setBoxes(['drive']);
    const guncelleme = await mac.engine.sealUpdate(telefon.engine.deviceId, [], []);
    expect((await duzMetin(telefon, guncelleme)).boxes).toEqual(['drive']);
    expect((await telefon.engine.receiveLetter(guncelleme)).boxes).toEqual(['drive']);
    mac.engine.setBoxes([]);
    const durum = await mac.engine.sealStatus(telefon.engine.deviceId);
    expect((await telefon.engine.receiveLetter(durum)).boxes).toEqual([]);
    const { letters } = await mac.engine.sealLeave();
    const ayrilis = letters.find((letter) => letter.peerId === telefon.engine.deviceId)?.envelope;
    expect((await duzMetin(telefon, ayrilis as Awaited<ReturnType<typeof hamMektup>>)).boxes).toEqual([]);
  });

  it('bozuk boxes atlanmalı, mektup yine açılmalı; tanınmayan ad ve fazlası okunmaz', async () => {
    const { mac, telefon } = await ucCihaz();
    for (const boxes of ['drive', [42], { drive: 1 }]) {
      const zarf = await hamMektup(mac, telefon, { type: 'update', records: [], ops: [], sentAt: mac.now(), boxes });
      expect((await telefon.engine.receiveLetter(zarf)).boxes).toBeUndefined();
    }
    const cok = await hamMektup(mac, telefon, { type: 'status', records: [], ops: [], sentAt: mac.now(), boxes: ['drive', 'Büyük Harf', '', ...Array.from({ length: 20 }, (_, i) => `kutu${i}`)] });
    const okunan = (await telefon.engine.receiveLetter(cok)).boxes as string[];
    expect(okunan[0]).toBe('drive');
    expect(okunan).not.toContain('Büyük Harf');
    expect(okunan.length).toBeLessThanOrEqual(8);
  });
});

/**
 * Gelen kutularında bekleyenler (`inbox`; POSTA_VE_BULUT.md 3.8 › Gelen kutusu, geçişli): "bu kayıt bu sürümüyle o eşin gelen
 * kutusunda" olguları (cihaz → [kimlik, hlc]; 27 Aralık 2026'dan beri gönderenin bıraktıkları ve duydukları birlikte). Tablonun
 * isteğe bağlı alanı: güncelleme, durum ve ayrılış mektubu taşır; alan bu cihazı, göndereni (kasası açık) ve listede olmayan
 * cihazları çıkarır. Boş alan bilgi değildir. Önceki sürüm alanı bilmez, mektubu yine açar.
 */
describe('SyncEngine - mektuplarda gelen kutularında bekleyenler (inbox)', () => {
  const H1 = '000001700000000:000000:abc';
  const H2 = '000001700000001:000000:abc';

  it('güncelleme ve durum mektubu inbox taşımalı; alan kendini, göndereni ve listede olmayanı çıkarmalı; boş alan bilgi değil', async () => {
    const { mac, ipad, telefon } = await ucCihaz();
    const yabanci = 'Z'.repeat(22);
    const inbox = {
      [ipad.engine.deviceId]: [['k1', H1] as [string, string]],
      [telefon.engine.deviceId]: [['k2', H2] as [string, string]],
      [mac.engine.deviceId]: [['k4', H2] as [string, string]],
      [yabanci]: [['k3', H1] as [string, string]],
    };
    const zarf = await mac.engine.sealUpdate(telefon.engine.deviceId, [], [], undefined, { seen: [{ d: D1, by: [mac.engine.deviceId] }], inbox });
    expect((await duzMetin(telefon, zarf)).inbox).toEqual(inbox);
    const sonuc = await telefon.engine.receiveLetter(zarf);
    expect(sonuc.seen).toEqual([{ d: D1, by: [mac.engine.deviceId] }]);
    expect(sonuc.inbox).toEqual({ [ipad.engine.deviceId]: [['k1', H1]] });
    const durum = await mac.engine.sealStatus(telefon.engine.deviceId, { inbox: {} });
    expect((await telefon.engine.receiveLetter(durum)).inbox).toBeUndefined();
    // Yalnız seen verilirse (bugünkü çağrı) alan yok
    const eski = await mac.engine.sealStatus(telefon.engine.deviceId, [{ d: D1, by: [mac.engine.deviceId] }]);
    expect(await duzMetin(telefon, eski)).not.toHaveProperty('inbox');
    expect((await telefon.engine.receiveLetter(eski)).inbox).toBeUndefined();
  });

  it('ayrılış mektubu da inbox taşıyabilmeli', async () => {
    const { mac, ipad, telefon } = await ucCihaz();
    const { letters } = await mac.engine.sealLeave(() => ({ inbox: { [ipad.engine.deviceId]: [['k1', H1]] } }));
    const telefona = letters.find((letter) => letter.peerId === telefon.engine.deviceId)?.envelope as Awaited<ReturnType<typeof hamMektup>>;
    expect((await telefon.engine.receiveLetter(telefona)).inbox).toEqual({ [ipad.engine.deviceId]: [['k1', H1]] });
  });

  it('bozuk inbox atlanmalı, mektup yine açılmalı: kimlik biçiminde olmayan cihaz, bozuk çift düşer; fazlası okunmaz', async () => {
    const { mac, ipad, telefon } = await ucCihaz();
    for (const inbox of ['bozuk', [['k1', H1]], 42]) {
      const zarf = await hamMektup(mac, telefon, { type: 'update', records: [], ops: [], sentAt: mac.now(), inbox });
      const sonuc = await telefon.engine.receiveLetter(zarf);
      expect(sonuc.sender).toBe(mac.engine.deviceId);
      expect(sonuc.inbox).toBeUndefined();
    }
    const karisik = await hamMektup(mac, telefon, {
      type: 'status',
      records: [],
      ops: [],
      sentAt: mac.now(),
      inbox: { __proto__: [['k', H1]], kisa: [['k', H1]], [ipad.engine.deviceId]: [['k1', H1], ['k2', 'bozuk'], 'x', ['k3']] },
    });
    expect((await telefon.engine.receiveLetter(karisik)).inbox).toEqual({ [ipad.engine.deviceId]: [['k1', H1]] });
    const cok = Array.from({ length: MAX_INBOX_RECORDS + 50 }, (_, index) => [`k${index}`, H1]);
    const buyuk = await hamMektup(mac, telefon, { type: 'status', records: [], ops: [], sentAt: mac.now(), inbox: { [ipad.engine.deviceId]: cok } });
    expect((await telefon.engine.receiveLetter(buyuk)).inbox?.[ipad.engine.deviceId]).toHaveLength(MAX_INBOX_RECORDS);
    // Mühürlerken de sınır
    const sinirli = await mac.engine.sealStatus(telefon.engine.deviceId, { inbox: { [ipad.engine.deviceId]: cok as Array<[string, string]> } });
    expect(((await duzMetin(telefon, sinirli)).inbox as Record<string, unknown[]>)[ipad.engine.deviceId]).toHaveLength(MAX_INBOX_RECORDS);
  });
});

/**
 * 26 Aralık'ın denemesindeki zincir alanı (`inboxRelay`: damgalı raporlar; 27 Aralık 2026'da kalktı): yazılmaz, okunmaz. O
 * sürümün mektubu yine açılır, `inbox`'u okunur, zincir yok sayılır (K4).
 */
describe('SyncEngine - eski zincir alanı (inboxRelay) okunmaz', () => {
  const H1 = '000001700000000:000000:abc';

  it('zinciri taşıyan mektup açılmalı; inbox okunmalı, zincir sonuca girmemeli; yeni mektup zinciri yazmamalı', async () => {
    const { mac, ipad, telefon } = await ucCihaz();
    const inboxRelay = { t: 5, via: { [ipad.engine.deviceId]: { t: 7, r: { [mac.engine.deviceId]: [['k1', H1]] } } } };
    for (const type of ['update', 'status'] as const) {
      const zarf = await hamMektup(mac, telefon, { type, records: [], ops: [], sentAt: mac.now(), inbox: { [ipad.engine.deviceId]: [['k0', H1]] }, inboxRelay });
      const sonuc = await telefon.engine.receiveLetter(zarf);
      expect(sonuc.sender).toBe(mac.engine.deviceId);
      expect(sonuc.inbox).toEqual({ [ipad.engine.deviceId]: [['k0', H1]] });
      expect(sonuc).not.toHaveProperty('inboxRelay');
    }
    const yeni = await mac.engine.sealStatus(telefon.engine.deviceId, { inbox: { [ipad.engine.deviceId]: [['k0', H1]] } });
    expect(await duzMetin(telefon, yeni)).not.toHaveProperty('inboxRelay');
  });
});
