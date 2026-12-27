// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { VaultApp } from '../../app/VaultApp';
import type { DeviceView } from '../../app/VaultApp';
import { reachOf } from '../../app/reach';
import { DriveCloudPostService } from '../../services/cloudPost/DriveCloudPostService';
import { peerStatusFor } from '../../ui/components/PeerStatus';
import { hepsiGuncel, kayit, konusmuyor, MemoryDrive, NetworkHub, testPlatform, waitFor } from './appTestHelpers';

/**
 * Gelen kutusu ve bulut kutusundan alınan mektup (POSTA_VE_BULUT.md 3.8 › Gelen kutusu, geçişli; 26 Aralık 2026, W11'deki
 * gerçek uygulamalarda görüldü). Gerçek çekirdek ve uygulamalarla; durum mektubunun aralığı gerçek değerinde.
 */
const ULASTI = 'Ulaştı · kasası açılınca güncellenecek';
const acik: VaultApp[] = [];
afterEach(async () => {
  await Promise.all(
    acik.splice(0).map(async (app) => {
      app.lock();
      if (app.getState().phase === 'locked') await app.updateSettings({ autoSync: false });
    })
  );
});

/** Eşitleme turu kısa (tickMs); durum mektuplarının aralıkları gerçek değerinde (cihazlardaki gibi). */
function uygulama(platform: ReturnType<typeof testPlatform>['platform']): VaultApp {
  const app = new VaultApp(platform, { backupIterations: async () => 1_000, leaveWaitMs: 4_000, tickMs: 200 });
  acik.push(app);
  return app;
}

const kimlik = (app: VaultApp) => app.getState().self?.deviceId as string;
const kart = (app: VaultApp, hedef: VaultApp) => app.getState().devices.find((device) => device.info.deviceId === kimlik(hedef)) as DeviceView;
const durum = (app: VaultApp, hedef: VaultApp) => peerStatusFor(app.getState(), kart(app, hedef), Date.now());
const siteler = (app: VaultApp) => app.getState().records.map((record) => record.metadata.serviceName).sort();
const kaydin = (app: VaultApp, site: string) => app.getState().records.find((record) => record.metadata.serviceName === site) as { id: string; hlc: string };

/** İlk uygulama kasayı kurar, diğerlerini aynı ağda ekler. */
async function eslestir(ilk: VaultApp, ad: string, digerleri: ReadonlyArray<readonly [VaultApp, string]>) {
  await ilk.start();
  await ilk.createVault(ad);
  for (const [app, adi] of digerleri) {
    await app.start();
    await ilk.startInvite();
    const davet = ilk.getState().pairing;
    if (davet?.role !== 'inviter' || davet.stage !== 'waiting') throw new Error('Davet açılmadı');
    const katilim = app.joinWithCode(adi, davet.qr);
    await waitFor(() => ilk.getState().pairing?.stage === 'confirm');
    ilk.confirmPairing(true);
    await katilim;
  }
  const hepsi = [ilk, ...digerleri.map(([app]) => app)];
  for (const app of hepsi) await app.updateSettings({ autoLockMinutes: 0 });
  await waitFor(() => hepsi.every((app) => app.getState().devices.length === hepsi.length && konusmuyor(app)), 15_000);
}

/** Drive'ın bildirimi yok: cihazlar öne gelerek kutularına bakar (bakma aralığı bu testlerin konusu değil). */
function bakarak(apps: VaultApp[], kosul: () => boolean): () => boolean {
  let bakis = 0;
  return () => {
    if (bakis++ % 50 === 0) apps.forEach((app) => app.onForeground());
    return kosul();
  };
}

/** C (tablet) ve D (telefon) aynı ağda eşleşir, Drive'a bağlanır, sonra yalnız Drive'dan konuşur. */
async function driveIkili() {
  const hub = new NetworkHub();
  const drive = new MemoryDrive();
  const aglar = { c: hub.join(), d: hub.join() };
  const c = uygulama(testPlatform({ network: aglar.c, platform: 'android', drive: drive.join() }).platform);
  const d = uygulama(testPlatform({ network: aglar.d, platform: 'android', drive: drive.join() }).platform);
  await eslestir(c, 'Tablet', [[d, 'Telefon']]);
  await c.connectDrive();
  await d.connectDrive();
  hub.leave(aglar.d.address);
  await waitFor(() => !kart(c, d).nearby && !kart(d, c).nearby, 15_000);
  return { drive, c, d };
}

describe('bulut kutusundan alınan mektup, alıcının kasası açıkken (26 Aralık 2026)', () => {
  it('C\'nin art arda iki değişikliği de D\'ye ulaşınca C\'nin D kartı birkaç bakışta "Gidecek değişiklik yok" demeli; arada "kasası açılınca güncellenecek" dememeli', async () => {
    const { drive, c, d } = await driveIkili();
    // İlk değişiklik: D alır, ulaştığını durum mektubuyla söyler
    await c.saveRecord(kayit('GitHub', 'deniz', 's1', 'github.com'));
    await waitFor(bakarak([c, d], () => siteler(d).includes('GitHub') && Object.keys(kart(c, d).waiting.inbox).length === 0 && kart(c, d).waiting.letters === undefined), 20_000);
    // İkincisi beş dakika dolmadan (W11'de bir dakika arayla): D'nin durum mektubu aralık beklemeden gitmeli
    await c.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    const slack = kaydin(c, 'Slack');
    const gorulen = new Set<string>();
    let son = '';
    await waitFor(
      bakarak([c, d], () => {
        const metin = durum(c, d).text;
        gorulen.add(metin);
        son = `${metin} | gelen kutusu: ${JSON.stringify(kart(c, d).waiting.inbox)} | mektup: ${kart(c, d).waiting.letters ?? 0} | D'de: ${siteler(d).includes('Slack')} | Drive: ${drive.letters(kimlik(d))}`;
        return siteler(d).includes('Slack') && kart(c, d).waiting.letters === undefined && metin.startsWith('Gidecek değişiklik yok');
      }),
      20_000
    ).catch((error: unknown) => {
      throw new Error(`C'nin D kartı: ${son}`, { cause: error });
    });
    expect(reachOf(kart(c, d), slack)).toBe('reached');
    expect([...gorulen]).not.toContain(ULASTI);
  }, 90_000);

  it('kilitli D mektubu Drive\'dan alıp işaretleyince C\'nin D kartı "Ulaştı · kasası açılınca güncellenecek" demeli, "sadece bu cihazda" saymamalı; D açınca kart "Gidecek değişiklik yok"', async () => {
    const { drive, c, d } = await driveIkili();
    await c.saveRecord(kayit('GitHub', 'deniz', 's1', 'github.com'));
    await waitFor(bakarak([c, d], () => siteler(d).includes('GitHub') && kart(c, d).waiting.letters === undefined), 20_000);
    d.lock();
    await c.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    const slack = kaydin(c, 'Slack');
    // Kilitli D kutusuna bakar, mektubu gelen kutusuna alır ve Drive'da "alındı" diye işaretler (27 Aralık 2026; POSTA_VE_BULUT.md
    // 3.12 › Alındı işareti); C işaretli mektubu gelen kutusunda sayar
    await waitFor(bakarak([c, d], () => drive.letters(kimlik(d)) === 0 && kart(c, d).waiting.lettersInCloud === undefined && (kart(c, d).waiting.letters ?? 0) > 0), 20_000);
    expect(kart(c, d).waiting.inbox).toEqual({ [slack.id]: slack.hlc });
    expect(kart(c, d).waiting.taken).toBeUndefined();
    expect(durum(c, d).text).toBe(ULASTI);
    expect(reachOf(kart(c, d), slack)).toBe('inbox');
    expect(reachOf(kart(c, d), slack, true)).toBe('inbox');
    expect(c.getState().sync.pendingCount).toBe(0);

    await d.unlock();
    await waitFor(bakarak([c, d], () => siteler(d).includes('Slack') && kart(c, d).waiting.letters === undefined), 20_000);
    expect(kart(c, d).waiting.inbox).toEqual({});
    expect(reachOf(kart(c, d), slack)).toBe('reached');
    expect(durum(c, d).text).toMatch(/^Gidecek değişiklik yok/);
  }, 90_000);

  it('kilitli D işaretlemede geçici hata alınca (ağ, sunucu) mektubu silmemeli: Drive\'da işaretsiz kalır, sonraki bakışta işaretlenir (27 Aralık 2026 incelemesi, bulgu D)', async () => {
    const { drive, c, d } = await driveIkili();
    await c.saveRecord(kayit('GitHub', 'deniz', 's1', 'github.com'));
    await waitFor(bakarak([c, d], () => siteler(d).includes('GitHub') && kart(c, d).waiting.letters === undefined), 20_000);
    drive.holdFailing = true;
    d.lock();
    const indirilen = drive.downloaded.length;
    await c.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    // D mektubu indirip gelen kutusuna alır, işaretleyemez: mektup Drive'da işaretsiz durur
    await waitFor(bakarak([c, d], () => drive.downloaded.length > indirilen), 20_000);
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(drive.letters(kimlik(d))).toBe(1);

    drive.holdFailing = false;
    await waitFor(bakarak([c, d], () => drive.letters(kimlik(d)) === 0 && durum(c, d).text === ULASTI), 20_000);
    expect(Array.from(drive.files.values()).filter((file) => file.appProperties.alici === kimlik(d)).map((file) => file.appProperties.tur)).toEqual(['alindi']);
  }, 90_000);

  it('listeden çıkarılan cihazın kutusunda önceki sürümden kalan işaretli mektupları kasası açık cihaz silmeli (27 Aralık 2026 incelemesi, bulgu D)', async () => {
    const { drive, c, d } = await driveIkili();
    // Önceki sürümün cihazı listeden çıkardığı cihazın kutusunda kalan: işaretli mektup (önceki sürüm yalnız işaretsizleri siler)
    const baglanti = drive.join();
    await baglanti.connect();
    await new DriveCloudPostService(baglanti).send('A'.repeat(22), [{ id: 'e1', from: kimlik(d), envelope: { v: 1, epk: 'e1', sid: 's', ct: 'c' } }]);
    drive.files.forEach((file) => file.appProperties.kimlik === 'e1' && (file.appProperties.tur = 'alindi'));
    const isaretliler = () => Array.from(drive.files.values()).filter((file) => file.appProperties.tur === 'alindi').map((file) => file.appProperties.kimlik);
    expect(isaretliler()).toEqual(['e1']);
    c.lock();
    await c.unlock();
    await waitFor(bakarak([c], () => isaretliler().length === 0), 20_000);
  }, 90_000);

  it('kilitli D mektubu işaretleyemeyip silince (önceki sürümün alıcısı gibi) C bunu "kasası açılınca güncellenecek" saymamalı (işlendiği bilinmiyor), "sadece bu cihazda" da saymamalı', async () => {
    const { drive, c, d } = await driveIkili();
    drive.holdRefused = true;
    await c.saveRecord(kayit('GitHub', 'deniz', 's1', 'github.com'));
    await waitFor(bakarak([c, d], () => siteler(d).includes('GitHub') && kart(c, d).waiting.letters === undefined), 20_000);
    d.lock();
    await c.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    const slack = kaydin(c, 'Slack');
    await waitFor(bakarak([c, d], () => kart(c, d).waiting.taken !== undefined), 20_000);
    expect(drive.letters(kimlik(d))).toBe(0);
    expect(kart(c, d).waiting.inbox).toEqual({});
    expect(kart(c, d).waiting.taken).toEqual({ [slack.id]: slack.hlc });
    expect(durum(c, d).text).not.toBe(ULASTI);
    expect(durum(c, d).text).toMatch(/^Gidecek değişiklik yok/);
    expect(reachOf(kart(c, d), slack)).toBe('elsewhere');
    // Güvenlik aynen: kutudan alınan mektup bu cihazdan çıktı sayılır
    expect(reachOf(kart(c, d), slack, true)).toBe('inbox');
    expect(c.getState().sync.pendingCount).toBe(0);

    await d.unlock();
    await waitFor(bakarak([c, d], () => siteler(d).includes('Slack') && kart(c, d).waiting.letters === undefined), 20_000);
    expect(kart(c, d).waiting.taken).toBeUndefined();
    expect(reachOf(kart(c, d), slack)).toBe('reached');
    expect(durum(c, d).text).toMatch(/^Gidecek değişiklik yok/);
  }, 90_000);
});

/**
 * Hepsi birbirini aynı ağda görür (ilanlar sırlardan önce gelip boşa gidebilir: gerçek mDNS gibi yeniden yayınlanır).
 */
async function hepsiYakin(hub: NetworkHub, apps: VaultApp[]) {
  let bakis = 0;
  await waitFor(() => {
    if (apps.every((app) => app.getState().devices.filter((device) => !device.isSelf).every((device) => device.nearby))) return true;
    if (bakis++ % 20 === 0) hub.reannounce();
    return false;
  }, 60_000);
}

/** Yalnız bu çiftler aynı ağda birbirini görür; diğer bütün çiftler ayrılır. */
async function yalniz(hub: NetworkHub, cihazlar: Record<string, { app: VaultApp; adres: string }>, ciftler: string[]) {
  const adlar = Object.keys(cihazlar);
  for (const [i, x] of adlar.entries()) {
    for (const y of adlar.slice(i + 1)) {
      if (!ciftler.includes(`${x}${y}`) && !ciftler.includes(`${y}${x}`)) hub.split(cihazlar[x].adres, cihazlar[y].adres);
    }
  }
  await waitFor(
    () =>
      adlar.every((x) =>
        adlar.every((y) => x === y || kart(cihazlar[x].app, cihazlar[y].app).nearby === (ciftler.includes(`${x}${y}`) || ciftler.includes(`${y}${x}`)))
      ),
    20_000
  );
}

describe('gelen kutusu bilgisi zincir boyunca (26 Aralık 2026: "B\'ye geldi ama A\'ya gelmedi")', () => {
  /** A–B, B–C, C–D aynı ağda; başka çift birbirini görmez. Bulut yok. */
  async function dortluZincir() {
    const hub = new NetworkHub();
    const aglar = { a: hub.join(), b: hub.join(), c: hub.join(), d: hub.join() };
    const a = uygulama(testPlatform({ network: aglar.a }).platform);
    const b = uygulama(testPlatform({ network: aglar.b, platform: 'windows' }).platform);
    const c = uygulama(testPlatform({ network: aglar.c, platform: 'android' }).platform);
    const d = uygulama(testPlatform({ network: aglar.d, platform: 'android' }).platform);
    await eslestir(a, 'Mac', [
      [b, 'Windows'],
      [c, 'Tablet'],
      [d, 'Telefon'],
    ]);
    await a.saveRecord(kayit('GitHub', 'deniz', 's1', 'github.com'));
    await hepsiYakin(hub, [a, b, c, d]);
    await waitFor(() => [b, c, d].every((app) => siteler(app).includes('GitHub')), 20_000);
    // Hepsi birbirinin GitHub'ı taşıdığını bilsin (ulaştığı bilinmeyen kalmasın): değişiklik beklemeden gidince iki cihaz
    // kaydı almadan önce konuşabiliyor, ayrıldıktan sonra kart kaydı "ulaştığı bilinmiyor" sayıyordu (26 Aralık 2026)
    const hepsi = [a, b, c, d];
    await Promise.all(hepsi.map((app) => app.syncNow()));
    await waitFor(() => hepsiGuncel(hepsi) && hepsi.every(konusmuyor), 20_000);
    await yalniz(
      hub,
      { A: { app: a, adres: aglar.a.address }, B: { app: b, adres: aglar.b.address }, C: { app: c, adres: aglar.c.address }, D: { app: d, adres: aglar.d.address } },
      ['AB', 'BC', 'CD']
    );
    return { a, b, c, d };
  }
  /** Uygulamanın hedefin gelen kutusunda olduğunu başkalarından bildiği kayıtlar (seen.ts inboxHas). */
  const olgular = (app: VaultApp, hedef: VaultApp) => ((app as unknown as { syncMeta?: Record<string, { inboxHas?: Array<[string, string]> }> }).syncMeta?.[kimlik(hedef)]?.inboxHas ?? []).map(([id]) => id);

  it('C kilitli D\'nin gelen kutusuna bırakınca A\'nın da D kartı "Ulaştı · kasası açılınca güncellenecek" demeli; D açınca zincir boyunca kalkmalı, yankı kalmamalı', async () => {
    const { a, b, c, d } = await dortluZincir();
    d.lock();
    // A'nın değişikliği B ve C üzerinden kilitli D'nin gelen kutusuna (C bırakır)
    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    const slack = kaydin(a, 'Slack');
    await waitFor(() => durum(c, d).text === ULASTI, 20_000);
    await waitFor(() => durum(b, d).text === ULASTI, 20_000);
    let son = '';
    await waitFor(() => {
      son = `${durum(a, d).text} | ${reachOf(kart(a, d), slack)} | olgular: ${olgular(a, d).length}`;
      return durum(a, d).text === ULASTI && reachOf(kart(a, d), slack) === 'inbox';
    }, 20_000).catch((error: unknown) => {
      throw new Error(`A'nın D kartı: ${son}`, { cause: error });
    });
    // A, D'nin gelen kutusunda Slack olduğunu biliyor (C'nin gözlemi, B üzerinden)
    expect(olgular(a, d)).toEqual([slack.id]);
    // Güvenlik aynen: A'nın D'ye mektubu budanmaz, doğrudan bilgi saymaz
    expect(reachOf(kart(a, d), slack, true)).not.toBe('inbox');
    expect(a.getState().sync.pendingCount).toBe(0);

    await d.unlock();
    await waitFor(() => siteler(d).includes('Slack'), 20_000);
    await waitFor(() => [a, b, c].every((app) => durum(app, d).text !== ULASTI && olgular(app, d).length === 0), 20_000).catch((error: unknown) => {
      throw new Error(`Kalkmadı: ${[a, b, c].map((app) => `${app.getState().self?.name}: ${durum(app, d).text} ${olgular(app, d).join()}`).join(' | ')}`, { cause: error });
    });
    // Olgu kalktıktan sonra da yankıyla geri gelmez
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    expect([a, b, c].map((app) => olgular(app, d).length)).toEqual([0, 0, 0]);
    // D'nin aldığı A'ya geçişli bilgiyle gider: kart da öğrenir
    await waitFor(() => durum(a, d).text.startsWith('Gidecek değişiklik yok'), 10_000);
  }, 150_000);

  it('aradaki B tek adımlı sürümse (yalnız kendi bıraktıklarını yazar, duyduğunu aktarmaz) A bilgiyi alamaz ama bir şey bozulmamalı: D açınca hepsi "Gidecek değişiklik yok"', async () => {
    const { a, b, c, d } = await dortluZincir();
    // B, 26 Aralık'ın tek adımlı sürümü gibi: yalnız kendi gözlemini yazar
    type Ic = { inboxFor(peerId: string): { inbox?: unknown; own?: unknown } | undefined };
    const eski = b as unknown as Ic;
    const yeniInboxFor = eski.inboxFor.bind(b);
    Object.assign(b as unknown as Record<string, unknown>, {
      inboxFor: (peerId: string) => {
        const table = yeniInboxFor(peerId);
        return table?.own ? { inbox: table.own, own: table.own } : undefined;
      },
    });
    d.lock();
    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await waitFor(() => durum(b, d).text === ULASTI, 20_000);
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    // B aktarmaz: A bilmez, bugünkü gibi
    expect(durum(a, d).text).not.toBe(ULASTI);
    expect(olgular(a, d)).toEqual([]);
    await d.unlock();
    await waitFor(() => [b, c].every((app) => olgular(app, d).length === 0) && durum(b, d).text !== ULASTI, 30_000);
    // C, D'ye bağlı: "Eşitlendi"; A ve B'nin D'ye yolu yok: "Gidecek değişiklik yok"
    const bitti = (app: VaultApp) => (app === c ? durum(app, d).text === 'Eşitlendi' : durum(app, d).text.startsWith('Gidecek değişiklik yok')) && olgular(app, d).length === 0;
    // A'nın D kartı geçişli bilgiyle B ile sıradaki konuşmada düzelir (bugünkü gibi: acil değil, tablo beklemeden gitmez)
    await a.syncNow();
    await waitFor(() => [a, b, c].every(bitti), 30_000).catch((error: unknown) => {
      throw new Error(`Kalkmadı: ${[a, b, c].map((app) => `${app.getState().self?.name}: ${durum(app, d).text} ${olgular(app, d).join()}`).join(' | ')}`, { cause: error });
    });
  }, 150_000);

  it('D bulut kutusundan işaretlemeden aldıysa (C–D yalnız Drive) bilgi zincire "kasası açılınca güncellenecek" diye gitmemeli', async () => {
    const hub = new NetworkHub();
    const drive = new MemoryDrive();
    const aglar = { b: hub.join(), c: hub.join(), d: hub.join() };
    const b = uygulama(testPlatform({ network: aglar.b, platform: 'windows' }).platform);
    const c = uygulama(testPlatform({ network: aglar.c, platform: 'android', drive: drive.join() }).platform);
    const d = uygulama(testPlatform({ network: aglar.d, platform: 'android', drive: drive.join() }).platform);
    await eslestir(b, 'Windows', [
      [c, 'Tablet'],
      [d, 'Telefon'],
    ]);
    await c.connectDrive();
    await d.connectDrive();
    await hepsiYakin(hub, [b, c, d]);
    hub.leave(aglar.d.address);
    await waitFor(() => !kart(c, d).nearby && !kart(b, d).nearby, 15_000);
    // D önceki sürümün alıcısı gibi: işaretlemeden alıp siler (işaretlerse C gelen kutusunu bilir ve zincire söyler)
    drive.holdRefused = true;
    d.lock();
    await b.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await waitFor(() => siteler(c).includes('Slack'), 20_000);
    // C aktarır, kilitli D Drive'dan alır (gelen kutusuna; işlemez)
    await waitFor(bakarak([c, d], () => drive.letters(kimlik(d)) === 0 && kart(c, d).waiting.taken !== undefined), 20_000);
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    expect(durum(c, d).text).not.toBe(ULASTI);
    expect(durum(b, d).text).not.toBe(ULASTI);
    expect(olgular(b, d)).toEqual([]);
  }, 120_000);
});

describe('gelen kutusu olguları yalnız büyür: sıra, tekrar ve yankı zararsız (27 Aralık 2026)', () => {
  type Ic = {
    noteInbox(sender: string, inbox: Record<string, Array<[string, string]>>): Promise<void>;
    inboxFor(peerId: string): { inbox?: Record<string, Array<[string, string]>>; own?: Record<string, unknown> } | undefined;
    inboxes?: Record<string, Record<string, string>>;
    syncMeta?: Record<string, { inboxHas?: Array<[string, string]> }>;
  };
  const ic = (app: VaultApp) => app as unknown as Ic;

  it('kayıt başına en yeni sürüm kalır; eski kopya, tekrar ve yankı bir şey değiştirmez; gönderenin ve bu cihazın kendi gelen kutusu alınmaz; boş rapor bilgi değil', async () => {
    const hub = new NetworkHub();
    const a = uygulama(testPlatform({ network: hub.join() }).platform);
    const b = uygulama(testPlatform({ network: hub.join(), platform: 'windows' }).platform);
    const c = uygulama(testPlatform({ network: hub.join(), platform: 'android' }).platform);
    const d = uygulama(testPlatform({ network: hub.join(), platform: 'android' }).platform);
    await eslestir(a, 'Mac', [
      [b, 'Windows'],
      [c, 'Tablet'],
      [d, 'Telefon'],
    ]);
    // Bundan sonra kimse konuşmaz: olgular elle verilir
    await Promise.all([a, b, c, d].map((app) => app.updateSettings({ autoSync: false })));
    const [A, B, C, D] = [a, b, c, d].map(kimlik);
    const H1 = '000001700000000:000000:abc';
    const H2 = '000001700000001:000000:abc';
    const dOlgu = () => ic(a).syncMeta?.[D]?.inboxHas;

    // C'nin gözlemi B üzerinden: D'nin gelen kutusunda k1 (H2)
    await ic(a).noteInbox(B, { [D]: [['k1', H2]] });
    expect(dOlgu()).toEqual([['k1', H2]]);
    // Aynı olgunun eski kopyası (D'den dolanan yankı) ve tekrarı bir şey değiştirmez; yenisi ve başka kayıt eklenir
    await ic(a).noteInbox(C, { [D]: [['k1', H1]] });
    await ic(a).noteInbox(B, { [D]: [['k1', H2]] });
    expect(dOlgu()).toEqual([['k1', H2]]);
    await ic(a).noteInbox(C, { [D]: [['k2', H1]] });
    expect(dOlgu()).toEqual([
      ['k1', H2],
      ['k2', H1],
    ]);
    // Gönderenin kendi gelen kutusu (kasası açık: onu kendisi bilir) ve bu cihazınki alınmaz; boş rapor bir şey silmez
    await ic(a).noteInbox(D, { [D]: [['k9', H1]] });
    await ic(a).noteInbox(B, { [A]: [['k8', H1]], [D]: [] });
    expect(dOlgu()).toHaveLength(2);
    expect(ic(a).syncMeta?.[A]?.inboxHas).toBeUndefined();

    // Söylenen: kendi bıraktıkları ve duydukları birlikte; D'nin kendisine yazılmaz, kendi gözlemi (own) ayrıca bilinir
    ic(a).inboxes = { [D]: { k3: H1 } };
    expect(ic(a).inboxFor(B)).toEqual({ inbox: { [D]: [['k1', H2], ['k2', H1], ['k3', H1]] }, own: { [D]: [['k3', H1]] } });
    expect(ic(a).inboxFor(D)).toBeUndefined();
    ic(a).inboxes = {};
    expect(ic(a).inboxFor(C)).toEqual({ inbox: { [D]: [['k1', H2], ['k2', H1]] } });
  }, 60_000);
});
