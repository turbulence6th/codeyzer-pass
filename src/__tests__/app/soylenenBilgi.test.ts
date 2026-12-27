// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { VaultApp } from '../../app/VaultApp';
import type { SeenClaim } from '../../core';
import { kayit, konusmuyor, NetworkHub, testPlatform, waitFor } from './appTestHelpers';

/**
 * Söylendi izi (POSTA_VE_BULUT.md 3.8 › Tetik): bilgi eşe ancak gerçekten gidince söylenmiş sayılır. Konuşmanın isteği ulaşmazsa
 * (eş ağdan çıktı) iz yazılmaz: sonraki konuşmanın tablosu ve söyleme kuyruğu bilgiyi yine götürür. Mektupla söylenen bilgi
 * (durum ya da güncelleme mektubu) tablonun yeniden yazılmasını susturmaz: tablo konuşan eş dönünce giden kutusundaki durum
 * mektubu atılır (noteTable), bilgiyi o konuşmanın tablosu taşır. İki gerçek uygulama; söylenecek bilgi (üçüncü bir cihazın
 * geçişli sırası) dışarıdan verilir, özel yöntemler doğrudan çağrılır.
 */
const acik: VaultApp[] = [];
afterEach(async () => {
  await Promise.all(
    acik.splice(0).map(async (app) => {
      app.lock();
      if (app.getState().phase === 'locked') await app.updateSettings({ autoSync: false });
    })
  );
});

interface Baglanti {
  options: { seenFor?: (peerId: string) => SeenClaim[] | undefined; autoSync: () => boolean };
  tablePeers: Set<string>;
  told: Map<string, { key: string; frame: boolean }>;
  vault: unknown;
  tellKey(peerId: string): { key: string };
  isTold(peerId: string, key: string): boolean;
  tableFor(peerId: string): { fields: { seen?: SeenClaim[] } };
  syncWith(peerId: string, manual: boolean): Promise<void>;
  retry(peerId: string, manual: boolean): Promise<void>;
  talkTable(peerId: string): void;
  tableDue: Set<string>;
  postStatusTell(vault: unknown, peerId: string): Promise<string>;
}
const baglanti = (app: VaultApp) => (app as unknown as { link: Baglanti }).link;
const kimlik = (app: VaultApp) => app.getState().self?.deviceId as string;
/** Üçüncü bir cihaz (listede değil: iddia yalnız taşınır, söyleme izi ondan kurulur). */
const UCUNCU = 'c'.repeat(64);
const yakinda = (link: Baglanti, peerId: string) => (link as unknown as { nearby: Map<string, unknown> }).nearby.has(peerId);

async function eslesmis() {
  const hub = new NetworkHub();
  const aglar = { a: hub.join(), b: hub.join() };
  const uygulama = (network: typeof aglar.a) => {
    const app = new VaultApp(testPlatform({ network }).platform, { backupIterations: async () => 1_000, tickMs: 50 });
    acik.push(app);
    return app;
  };
  const a = uygulama(aglar.a);
  const b = uygulama(aglar.b);
  await a.start();
  await a.createVault('A');
  await a.saveRecord(kayit('GitHub', 'deniz', 's1', 'github.com'));
  await b.start();
  await a.startInvite();
  const davet = a.getState().pairing;
  if (davet?.role !== 'inviter' || davet.stage !== 'waiting') throw new Error('Davet açılmadı');
  const katilim = b.joinWithCode('B', davet.qr);
  await waitFor(() => a.getState().pairing?.stage === 'confirm');
  a.confirmPairing(true);
  await katilim;
  await waitFor(() => [a, b].every((app) => app.getState().devices.length === 2 && konusmuyor(app)), 15_000);
  // A kendiliğinden konuşmasın: konuşmaları test açar (B cevap verir)
  await a.updateSettings({ autoSync: false });
  const link = baglanti(a);
  // Bir posta alışverişi: eş tablo konuşuyor (çerçevesinde okunan kutular)
  await waitFor(() => yakinda(link, kimlik(b)), 15_000);
  await link.syncWith(kimlik(b), true);
  if (!link.tablePeers.has(kimlik(b))) throw new Error('Eş tablo konuşmuyor');
  // B de kendiliğinden konuşmasın (cevap verir): A'nın cevaplarındaki tablo izi yazmasın. Süren konuşmalar bitsin
  await b.updateSettings({ autoSync: false });
  await waitFor(() => konusmuyor(a) && konusmuyor(b));
  link.options.seenFor = () => [{ d: 'ozet', by: [UCUNCU] }];
  return { hub, aglar, a, b, link };
}

describe('söylendi izi bilgi gidince yazılır', () => {
  it('konuşmanın isteği ulaşmazsa bilgi söylenmiş sayılmaz; ulaşınca sayılır, tablo yeniden yazılmaz', { timeout: 30_000 }, async () => {
    const { hub, aglar, b, link } = await eslesmis();
    const eş = kimlik(b);
    const { key } = link.tellKey(eş);
    expect(key).not.toBe('');
    // İki yönde de ulaşılamaz: B'nin isteğine A'nın cevabı da tabloyu söylemesin
    hub.unanswered.add(aglar.a.address);
    hub.unanswered.add(aglar.b.address);
    await link.syncWith(eş, true);
    // Tabloyla söylenmedi (bu arada söyleme kuyruğu bilgiyi durum mektubuyla giden kutusuna yazmış olabilir: mektupla söylenen
    // tabloyu susturmaz)
    const iz = link.told.get(eş);
    expect(iz?.key === key && iz.frame).toBe(false);
    expect(link.tableFor(eş).fields.seen).toBeDefined();
    hub.unanswered.clear();
    // Düşen eş son adresiyle yeniden denenir (aynı ilanın yeniden duyulması onu geri getirmez; onFound)
    await link.retry(eş, true);
    expect(yakinda(link, eş)).toBe(true);
    expect(link.isTold(eş, key)).toBe(true);
    expect(link.told.get(eş)?.frame).toBe(true);
    expect(link.tableFor(eş).fields.seen).toBeUndefined();
  });

  it('durum mektubuyla söylenen bilgiyi tablo yine taşır (eş dönünce durum mektubu atılır, bilgi tabloyla gider)', { timeout: 30_000 }, async () => {
    const { b, link } = await eslesmis();
    const eş = kimlik(b);
    const { key } = link.tellKey(eş);
    expect(await link.postStatusTell(link.vault, eş)).toBe('sent');
    expect(link.isTold(eş, key)).toBe(true);
    expect(link.tableFor(eş).fields.seen).toEqual([{ d: 'ozet', by: [UCUNCU] }]);
  });

  it('konuşma sürerken tablo yeniden beklerse konuşma bitince beklemeden bir kez daha konuşulur (başarılı konuşmada da)', { timeout: 30_000 }, async () => {
    const { aglar, a, b, link } = await eslesmis();
    const eş = kimlik(b);
    await a.updateSettings({ autoSync: true });
    await waitFor(() => konusmuyor(a));
    // Bilgi konuşma sürerken değişti: tablo yeniden bekliyor (sıfır beklemeli zamanlayıcı konuşma sürerken ateşlenir)
    const exchange = aglar.a.exchange.bind(aglar.a);
    let ilk = true;
    aglar.a.exchange = async (endpoint, message) => {
      if (ilk) {
        ilk = false;
        link.talkTable(eş);
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
      return exchange(endpoint, message);
    };
    await link.syncWith(eş, true);
    expect(ilk).toBe(false);
    expect(link.tableDue.has(eş)).toBe(true);
    // Takip konuşması sıfır beklemeli zamanlayıcıyla başlar (turu beklemez)
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(link.tableDue.has(eş)).toBe(false);
  });
});

describe('posta cevabı bulut listesini beklemez', () => {
  it('eşin okunan kutuları değişince okur işaretine bakmak (Drive listesi) cevaptan sonra yapılır', { timeout: 30_000 }, async () => {
    const { a, b, link } = await eslesmis();
    const cevaplayan = link as unknown as { activeClouds(): unknown[]; cloudReaders(force: boolean): Promise<unknown> };
    // A'nın okuyucusu bilinen bir bulutu var, listesi hiç gelmiyor; B o bulutu okumadığını söylüyor (A'da kayıtlı söyleyişten farklı)
    cevaplayan.activeClouds = () => [{ kind: 'drive', readers: async () => [] }];
    let bakildi = false;
    cevaplayan.cloudReaders = () => {
      bakildi = true;
      return new Promise(() => undefined);
    };
    const soran = baglanti(b) as unknown as { ownBoxes(): string[] };
    soran.ownBoxes = () => ['icloud'];
    const bitti = baglanti(b).syncWith(kimlik(a), true).then(() => true);
    expect(await Promise.race([bitti, new Promise((resolve) => setTimeout(() => resolve(false), 3_000))])).toBe(true);
    expect(bakildi).toBe(true);
  });
});
