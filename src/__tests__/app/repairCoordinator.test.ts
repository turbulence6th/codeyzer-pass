// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { VaultApp } from '../../app/VaultApp';
import type { DeviceView } from '../../app/VaultApp';
import { REPAIR_SETTLE_MS } from '../../app/repair';
import { guncel, kayit, MemoryCloud, MemoryDrive, NetworkHub, testPlatform, waitFor } from './appTestHelpers';

/**
 * Onarımın koordinatördeki kararları (Z1; POSTA_VE_BULUT.md 3.8 › Zincir › Onarım): ilerlemeyen onarımın beklemesi, bütün
 * listenin gönderilmesi (diffAt, fullAt), bulutta bekleyen yazanlar (kanıtlı ve kanıtsız kutu), Drive'ın listesinin yalnız
 * yollanacak bir şey varken okunması, bekletilen adayın yeniden deneme zamanı. İki gerçek uygulama, ortak sahte saat; özel
 * yöntemler doğrudan çağrılır (girdiler denetimli).
 */
const acik: VaultApp[] = [];
let ileri = 0;
/** Verilirse saat durur (beklenen değer çağrıdan önce okunan ana göre hesaplanır). */
let durdu: number | undefined;
const saat = () => (durdu ?? Date.now()) + ileri;
const DAKIKA = 60_000;
const SAAT = 60 * DAKIKA;
afterEach(async () => {
  ileri = 0;
  durdu = undefined;
  await Promise.all(
    acik.splice(0).map(async (app) => {
      app.lock();
      if (app.getState().phase === 'locked') await app.updateSettings({ autoSync: false });
    })
  );
});

function uygulama(platform: ReturnType<typeof testPlatform>['platform']): VaultApp {
  const app = new VaultApp(platform, { now: saat, backupIterations: async () => 1_000, tickMs: 200, leaveWaitMs: 4_000, lazyMs: 500 });
  acik.push(app);
  return app;
}

interface Onarim {
  checkedAt: number;
  sentAt?: number;
  wait: number;
}
interface Baglanti {
  repairPeer(peerId: string, route: string, exact?: unknown): Promise<number>;
  noteStatus(peerId: string, status: { digest?: string; records: Array<[string, string]>; ops: string[] }, via?: string): Promise<void>;
  waitingSenders(peerId: string, kind: string): Promise<Set<string> | undefined>;
  snapshot(): Promise<{ digest: string }>;
  repairs: Map<string, Onarim>;
  repairDue: Map<string, { kind: string; at: number }>;
  options: { repairInput: (peerId: string) => Promise<Record<string, unknown> | undefined> };
}
const baglanti = (app: VaultApp) => (app as unknown as { link: Baglanti }).link;
const kimlik = (app: VaultApp) => app.getState().self?.deviceId as string;
const kart = (app: VaultApp, hedef: VaultApp) => app.getState().devices.find((device) => device.info.deviceId === kimlik(hedef)) as DeviceView;
const siteler = (app: VaultApp) => app.getState().records.map((record) => record.metadata.serviceName).sort();
const post = (app: VaultApp) =>
  (app as unknown as { post: { clear(peerId: string, before: number): Promise<void>; lettersFor(peerId: string): Promise<Array<{ records: Array<[string, string]> }>> } }).post;
/** Giden kutusundaki mektupların taşıdığı kayıtların adları. */
async function gidenler(b: VaultApp, c: VaultApp): Promise<string[]> {
  const ids = new Set((await post(b).lettersFor(kimlik(c))).flatMap((letter) => letter.records.map(([id]) => id)));
  return b
    .getState()
    .records.filter((record) => ids.has(record.id))
    .map((record) => record.metadata.serviceName as string)
    .sort();
}
/** Giden kutusu boşalır (mektuplar kayboldu): onarım onları giden kutusunda bekliyor saymaz. */
async function kaybet(b: VaultApp, c: VaultApp): Promise<void> {
  // Mühürleme bitsin: mektup giden kutusuna girdikten sonra düşer
  await (baglanti(b) as unknown as { sealing: Promise<void> }).sealing;
  await post(b).clear(kimlik(c), saat() + 1);
}

/** B kasayı kurar, C katılır; aynı ağda eşitlenir (C'nin sırası ölçülür), sonra C ağdan çıkar (yakinKal: çıkmaz). */
async function cift(secenek: { bulut?: MemoryCloud; drive?: MemoryDrive; yakinKal?: boolean } = {}) {
  const hub = new NetworkHub();
  const aglar = { b: hub.join(), c: hub.join() };
  const apple = secenek.bulut !== undefined;
  const b = uygulama(testPlatform({ network: aglar.b, ...(apple ? { cloud: secenek.bulut?.join() } : { platform: 'windows' as const }), ...(secenek.drive && { drive: secenek.drive.join() }) }).platform);
  const c = uygulama(testPlatform({ network: aglar.c, platform: apple ? 'ios' : 'android', ...(apple && { cloud: secenek.bulut?.join() }), ...(secenek.drive && { drive: secenek.drive.join() }) }).platform);
  await b.start();
  await b.createVault('B');
  await c.start();
  await b.startInvite();
  const davet = b.getState().pairing;
  if (davet?.role !== 'inviter' || davet.stage !== 'waiting') throw new Error('Davet açılmadı');
  const katilim = c.joinWithCode('C', davet.qr);
  await waitFor(() => b.getState().pairing?.stage === 'confirm');
  b.confirmPairing(true);
  await katilim;
  for (const app of [b, c]) await app.updateSettings({ autoLockMinutes: 0 });
  if (secenek.drive) {
    await b.connectDrive();
    await c.connectDrive();
  }
  await b.saveRecord(kayit('GitHub', 'deniz', 's1', 'github.com'));
  // B, C'nin GitHub'ı taşıdığını C'nin sırasından bilmeli: bilmeden C çıkarsa onarım GitHub'ı da aday sayar
  await waitFor(() => siteler(c).includes('GitHub') && guncel(b, c), 15_000);
  if (secenek.yakinKal) return { hub, aglar, b, c };
  hub.leave(aglar.c.address);
  await waitFor(() => !kart(b, c).nearby, 15_000);
  return { hub, aglar, b, c };
}

type Zarf = { epk: string };
interface Motor {
  sealStatus(peerId: string, seen?: undefined, full?: boolean): Promise<Zarf>;
  sealUpdate(peerId: string, records: unknown[], ops: unknown[], covered?: string[]): Promise<Zarf>;
  recordsByIds(ids: string[]): Promise<unknown[]>;
}
const motor = (app: VaultApp) => (app as unknown as { session: { engine: Motor } }).session.engine;
/** C'nin mektupları B'nin gelen kutusuna doğrudan girer (iPhone'un alıcısı ve Android'in arka plan işi gibi; via verilmezse yolsuz). */
const gelenKutusuna = (b: VaultApp, c: VaultApp, zarflar: Zarf[], via?: string) =>
  (b as unknown as { post: { receive(envelopes: Zarf[], from: string, via?: string): Promise<number>; inbox(): Promise<unknown[]> } }).post.receive(zarflar, kimlik(c), via);
const gelenKutusu = (b: VaultApp) => (b as unknown as { post: { inbox(): Promise<unknown[]> } }).post.inbox();
/** repairPeer çağrıları (yolu ve tam liste olup olmadığı). */
function onarimlariIzle(app: VaultApp): Array<{ peerId: string; route: string; exact: boolean }> {
  const link = baglanti(app);
  const calls: Array<{ peerId: string; route: string; exact: boolean }> = [];
  const asil = link.repairPeer.bind(link);
  link.repairPeer = (peerId, route, exact) => {
    calls.push({ peerId, route, exact: exact !== undefined });
    return asil(peerId, route, exact);
  };
  return calls;
}

describe('onarımın koordinatördeki kararları (Z1)', () => {
  it('gelen kutusunda biriken eski durum mektubu onarım açmamalı: eş başına son durum, kutu bitince', async () => {
    const { b, c } = await cift();
    const link = baglanti(b);
    let onarim = 0;
    const asil = link.options.repairInput;
    link.options.repairInput = async (peerId) => {
      onarim++;
      return asil(peerId);
    };
    // C uzaktayken Kitap'ı yazar; B'nin gelen kutusuna sırayla: Kitap'tan sonraki durumu (B'de Kitap yok, tutmuyor), Kitap'ı
    // taşıyan mektup, yine aynı durum (Kitap'tan sonra tutar)
    await c.saveRecord(kayit('Kitap', 'deniz', 'k', 'kitap.example'));
    const kitap = c.getState().records.find((record) => record.metadata.serviceName === 'Kitap')?.id as string;
    const eski = await motor(c).sealStatus(kimlik(b));
    const degisiklik = await motor(c).sealUpdate(kimlik(b), await motor(c).recordsByIds([kitap]), [], [kimlik(c), kimlik(b)]);
    const son = await motor(c).sealStatus(kimlik(b));
    ileri += REPAIR_SETTLE_MS + 1_000;
    await gelenKutusuna(b, c, [eski, degisiklik, son], 'drive');
    await waitFor(() => siteler(b).includes('Kitap'), 15_000);
    let bos = false;
    await waitFor(() => {
      void gelenKutusu(b).then((letters) => (bos = letters.length === 0));
      return bos;
    }, 15_000);
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(onarim).toBe(0);
  }, 60_000);

  it('yolsuz gelen kutusu mektubu (iPhone\'un alıcısı, Android\'in arka plan işi): eş aynı ağdaysa yerel ağdan onarılmalı', async () => {
    const drive = new MemoryDrive();
    const { b, c } = await cift({ drive, yakinKal: true });
    const onarimlar = onarimlariIzle(b);
    await gelenKutusuna(b, c, [await motor(c).sealStatus(kimlik(b), undefined, true)]);
    await waitFor(() => onarimlar.some((call) => call.peerId === kimlik(c) && call.exact), 15_000);
    expect(onarimlar.filter((call) => call.peerId === kimlik(c) && call.exact).map((call) => call.route)).toEqual(['lan']);
  }, 60_000);

  it('yolsuz gelen kutusu mektubu: eş uzaktaysa ona giden bulut yolundan onarılmalı', async () => {
    const drive = new MemoryDrive();
    const { b, c } = await cift({ drive });
    const onarimlar = onarimlariIzle(b);
    // Okuyucu listesi C Drive'a bağlanmadan önce okunmuştu: tazelenme aralığı geçer
    ileri += 5 * DAKIKA + 1_000;
    await gelenKutusuna(b, c, [await motor(c).sealStatus(kimlik(b), undefined, true)]);
    await waitFor(() => onarimlar.some((call) => call.peerId === kimlik(c) && call.exact), 15_000);
    expect(onarimlar.filter((call) => call.peerId === kimlik(c) && call.exact).map((call) => call.route)).toEqual(['drive']);
  }, 60_000);

  it('ilerlemeyen onarım beklenir, sonra beklemesi ikiye katlanır; beklerken yeni aday yine gider (bekleme değişmez)', async () => {
    const { b, c } = await cift();
    const link = baglanti(b);
    await b.saveRecord(kayit('X', 'deniz', 'x', 'x.example'));
    await kaybet(b, c);
    ileri += REPAIR_SETTLE_MS + 1_000;
    expect(await link.repairPeer(kimlik(c), 'drive')).toBeGreaterThan(0);
    expect(await gidenler(b, c)).toEqual(['X']);
    expect(link.repairs.get(kimlik(c))?.wait).toBe(SAAT);

    // Mektup kayboldu, C'nin sırası ilerlemedi: bir saat dolmadan yeniden gitmez
    await kaybet(b, c);
    ileri += 5 * DAKIKA + 1_000;
    expect(await link.repairPeer(kimlik(c), 'drive')).toBe(0);

    // Beklerken yeni değişiklik: yalnız o gider, bekleme aynı kalır
    await b.saveRecord(kayit('Y', 'deniz', 'y', 'y.example'));
    await kaybet(b, c);
    ileri += REPAIR_SETTLE_MS + 1_000;
    expect(await link.repairPeer(kimlik(c), 'drive')).toBeGreaterThan(0);
    expect(await gidenler(b, c)).toEqual(['Y']);
    expect(link.repairs.get(kimlik(c))?.wait).toBe(SAAT);

    // Bir saat doldu, sıra hâlâ ilerlemedi: hepsi yeniden gider, bekleme iki saat
    await kaybet(b, c);
    ileri += SAAT;
    expect(await link.repairPeer(kimlik(c), 'drive')).toBeGreaterThan(0);
    expect(await gidenler(b, c)).toEqual(['X', 'Y']);
    expect(link.repairs.get(kimlik(c))?.wait).toBe(2 * SAAT);
  }, 60_000);

  it('beklerken yollanacak bir şey kalmadıysa bulutta bekleyen yazanlar (Drive listesi) sorulmamalı', async () => {
    const { b, c } = await cift();
    const link = baglanti(b);
    let sorulan = 0;
    const asil = link.waitingSenders.bind(link);
    link.waitingSenders = (peerId, kind) => {
      sorulan++;
      return asil(peerId, kind);
    };
    await b.saveRecord(kayit('X', 'deniz', 'x', 'x.example'));
    await kaybet(b, c);
    ileri += REPAIR_SETTLE_MS + 1_000;
    expect(await link.repairPeer(kimlik(c), 'drive')).toBeGreaterThan(0);
    expect(sorulan).toBe(1);
    // C ilerlemedi, bir saat dolmadı: X yeniden gitmez, liste de okunmaz
    await kaybet(b, c);
    ileri += 5 * DAKIKA + 1_000;
    expect(await link.repairPeer(kimlik(c), 'drive')).toBe(0);
    expect(sorulan).toBe(1);
  }, 60_000);

  it('eşin ilerlemesi hiç ölçülmüyorsa (sıra ve damga sınırı yok) her gönderimde bekleme katlanmaz', async () => {
    const { b, c } = await cift();
    const link = baglanti(b);
    const asil = link.options.repairInput;
    link.options.repairInput = async (peerId) => {
      const input = await asil(peerId);
      if (!input) return input;
      const { seq: _seq, through: _through, ...rest } = input;
      return rest;
    };
    await b.saveRecord(kayit('X', 'deniz', 'x', 'x.example'));
    await kaybet(b, c);
    ileri += REPAIR_SETTLE_MS + 1_000;
    expect(await link.repairPeer(kimlik(c), 'drive')).toBeGreaterThan(0);
    await kaybet(b, c);
    ileri += 5 * DAKIKA + 1_000;
    expect(await link.repairPeer(kimlik(c), 'drive')).toBeGreaterThan(0);
    expect(link.repairs.get(kimlik(c))?.wait).toBe(SAAT);
  }, 60_000);

  it('özetler bir gündür tutmuyorsa bütün liste bir kez gider (diffAt, fullAt); eş tam farkı onarır; özetler tutunca diffAt silinir', async () => {
    const bulut = new MemoryCloud();
    const { b, c } = await cift({ bulut });
    const link = baglanti(b);
    const bilgi = () => (b as unknown as { syncMeta: Record<string, { diffAt?: number; fullAt?: number }> }).syncMeta[kimlik(c)];
    const bdenC = () => [...(bulut.boxes.get(kimlik(c))?.values() ?? [])].filter((letter) => letter.from === kimlik(b)).length;
    // C, B'nin bilmediği bir kayıt yazar; mektubu kaybolur (bulut doluyken bırakılamadı, sonra giden kutusundan düştü)
    bulut.full = true;
    await c.saveRecord(kayit('Z', 'deniz', 'z', 'z.example'));
    await new Promise((resolve) => setTimeout(resolve, 500));
    await kaybet(c, b);
    bulut.full = false;
    const once = bdenC();

    await link.noteStatus(kimlik(c), { digest: 'baska-bir-hal', records: [], ops: [] }, 'icloud');
    const diffAt = bilgi()?.diffAt;
    expect(diffAt).toBeDefined();
    expect(bdenC()).toBe(once);
    // Bir gün sonra yine tutmuyor: bütün liste gider, diffAt korunur
    ileri += 25 * SAAT;
    await link.noteStatus(kimlik(c), { digest: 'baska-bir-hal', records: [], ops: [] }, 'icloud');
    expect(bdenC()).toBe(once + 1);
    expect(bilgi()?.fullAt).toBeGreaterThanOrEqual((diffAt as number) + 24 * SAAT);
    expect(bilgi()?.diffAt).toBe(diffAt);
    // Bir gün dolmadan ikinci kez gitmez
    await link.noteStatus(kimlik(c), { digest: 'baska-bir-hal', records: [], ops: [] }, 'icloud');
    expect(bdenC()).toBe(once + 1);
    // C bütün listeyi alır, tam farkı (Z) onarır
    await waitFor(() => siteler(b).includes('Z'), 20_000);
    // Özetler tutunca diffAt silinir
    const { digest } = await link.snapshot();
    await link.noteStatus(kimlik(c), { digest, records: [], ops: [] }, 'icloud');
    expect(bilgi()?.diffAt).toBeUndefined();
  }, 60_000);

  it('bulutta bekleyen yazanlar yalnız eşin o kutudan okuduğu kanıtlıyken sayılır; Drive\'ın listesi yalnız yollanacak bir şey varken okunur', async () => {
    const drive = new MemoryDrive();
    const { b, c } = await cift({ drive });
    const link = baglanti(b);
    drive.files.set('elle-1', { appProperties: { tur: 'mektup', alici: kimlik(c), gonderen: 'yazar', kimlik: 'elle-1' }, content: '{}' });
    // Kanıt yok (C bu kutudan okumadı ya da okuduğu görülmedi): bekleyen sayılmaz, onarım hepsini yollar
    expect(await link.waitingSenders(kimlik(c), 'drive')).toBeUndefined();
    await (b as unknown as { recordSync(id: string, info: { boxes: { drive: number } }): Promise<void> }).recordSync(kimlik(c), { boxes: { drive: saat() } });
    expect(await link.waitingSenders(kimlik(c), 'drive')).toEqual(new Set(['yazar']));
    // Yollanacak bir şey yoksa Drive'ın listesi okunmaz (kota)
    const listeler = () => drive.listed.get(kimlik(c)) ?? 0;
    const once = listeler();
    expect(await link.repairPeer(kimlik(c), 'drive')).toBe(0);
    expect(listeler()).toBe(once);
    // Kanıt yedi günden eski: yine sayılmaz
    ileri += 8 * 24 * SAAT;
    expect(await link.waitingSenders(kimlik(c), 'drive')).toBeUndefined();
  }, 60_000);

  it('yeni olduğu için bekletilen aday: tıkta yeniden deneme zamanı adayın beklemesi dolunca (beş dakikadan erken değil, en geç bir saat)', async () => {
    const { b, c } = await cift();
    const link = baglanti(b);
    await b.saveRecord(kayit('X', 'deniz', 'x', 'x.example'));
    await kaybet(b, c);
    ileri += 2 * DAKIKA;
    // Saat durur: onarımın okuduğu an, beklenen değerin hesaplandığı anla aynı (yoksa bir milisaniye kayabilir)
    durdu = Date.now();
    const simdi = saat();
    expect(await link.repairPeer(kimlik(c), 'drive')).toBe(0);
    const due = link.repairDue.get(kimlik(c));
    expect(due?.kind).toBe('drive');
    const x = b.getState().records.find((record) => record.metadata.serviceName === 'X') as { hlc: string };
    const yazildi = Number(x.hlc.split(':')[0]);
    expect(due?.at).toBe(Math.max(yazildi + REPAIR_SETTLE_MS, simdi + 5 * DAKIKA));
    expect(due?.at).toBeLessThanOrEqual(simdi + SAAT);
  }, 60_000);
});
