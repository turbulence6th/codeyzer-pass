// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { VaultApp } from '../../app/VaultApp';
import type { DeviceView } from '../../app/VaultApp';
import { REPAIR_SETTLE_MS } from '../../app/repair';
import { SyncCoordinator } from '../../app/SyncCoordinator';
import { openPostReply, sealPostRequest } from '../../core/post';
import type { PostFrame } from '../../core/post';
import { peerStatusFor } from '../../ui/components/PeerStatus';
import { reachOf } from '../../app/reach';
import { kayit, konusmuyor, MemoryCloud, MemoryDrive, NetworkHub, testPlatform, waitFor } from './appTestHelpers';

/**
 * Zincir (25 Aralık 2026; POSTA_VE_BULUT.md 3.8 › Zincir): A–B ve B–C konuşur, A ile C hiç konuşmaz (ne aynı ağda ne aynı
 * bulutta). Her şey yakınsamalı, kalıcı uyarı kalmamalı, veri kaybolmamalı. Gerçek çekirdek ve uygulamalarla; A ile C
 * arasında hiçbir yol yok, sonda elle eşitleme yok.
 */
const acik: VaultApp[] = [];
/** Bütün cihazların ortak saati: ileri alınabilir (yeni değişiklik onarılmaz, REPAIR_SETTLE_MS). */
let ileri = 0;
const saat = () => Date.now() + ileri;
/** Yeni değişikliğin bekleme süresi geçer (onarım onu artık yollar). */
const bekleyisGecsin = () => (ileri += REPAIR_SETTLE_MS + 1_000);
afterEach(async () => {
  ileri = 0;
  await Promise.all(
    acik.splice(0).map(async (app) => {
      app.lock();
      if (app.getState().phase === 'locked') await app.updateSettings({ autoSync: false });
    })
  );
});

/**
 * gercekAralik: acil olmayan bilginin bulut aralığı gerçek değerinde (beş dakika; aynı ağda tablo beklemesiz gitmeli); 'tik': eşitleme
 * turu (30 sn) da gerçek aralığında, cihazlardaki gibi. kaymaMs: cihazın saati ortak saatten bu kadar ileride (eksiyse geride).
 */
function uygulama(platform: ReturnType<typeof testPlatform>['platform'], gercekAralik: boolean | 'tik' = false, kaymaMs = 0): VaultApp {
  const tik = gercekAralik === 'tik' ? {} : { tickMs: 200 };
  const app = new VaultApp(platform, { now: () => saat() + kaymaMs, backupIterations: async () => 1_000, leaveWaitMs: 4_000, ...tik, ...(!gercekAralik && { lazyMs: 500 }) });
  acik.push(app);
  return app;
}

const kimlik = (app: VaultApp) => app.getState().self?.deviceId as string;
const kart = (app: VaultApp, hedef: VaultApp) => app.getState().devices.find((device) => device.info.deviceId === kimlik(hedef)) as DeviceView;
/** Öne gelir (Drive'ın bildirimi yok: kutuya öne gelince bakılır) ve koşulu bekler. */
async function oneGelerek(app: VaultApp, kosul: () => boolean, timeoutMs = 20_000) {
  let bakis = 0;
  await waitFor(() => {
    if (bakis++ % 50 === 0) app.onForeground();
    return kosul();
  }, timeoutMs);
}
const siteler = (app: VaultApp) => app.getState().records.map((record) => record.metadata.serviceName).sort();

/** Motorun bildikleri (kayıt sürümleri ve cihaz listesi işlemleri), karşılaştırmak için. */
const bildikleri = (app: VaultApp) => {
  const session = (app as unknown as { session?: { engine: { knowledge(): { records: Array<[string, string]>; ops: string[] } } } }).session;
  if (!session) return 'kilitli';
  const { records, ops } = session.engine.knowledge();
  return JSON.stringify([records.map((record) => record.join()).sort(), [...ops].sort()]);
};

/** Giden kutularında eşlere bekleyen mektup sayısı (durum mektupları hariç). */
async function bekleyen(app: VaultApp): Promise<number> {
  let toplam = 0;
  for (const device of app.getState().devices.filter((entry) => !entry.isSelf)) toplam += (await app.lettersTo(device.info.deviceId)).length;
  return toplam;
}

/** Kartlarda uyarı ya da bekleyen gönderim var mı (kalıcı uyarı kalmamalı). */
const uyarilar = (app: VaultApp) =>
  app
    .getState()
    .devices.filter((device) => !device.isSelf)
    .map((device) => ({ ad: device.info.name, durum: peerStatusFor(app.getState(), device, Date.now()) }))
    .filter(({ durum }) => durum.icon === 'uyari' || durum.label === 'Gönderilmeyi bekliyor' || durum.text.includes('bekliyor'))
    .map(({ ad, durum }) => `${ad}: ${durum.text}`);

/** Zincir yakınsadı: aynı bildikler, boş giden kutuları, uyarısız kartlar, "sadece bu cihazda" yok. Elle eşitleme yok. */
async function yakinsadi(apps: VaultApp[], timeoutMs = 40_000) {
  let son = '';
  await waitFor(() => {
    void Promise.all(apps.map((app) => bekleyen(app).catch(() => -1))).then((sayilar) => {
      son = JSON.stringify({
        ayni: new Set(apps.map(bildikleri)).size === 1,
        bekleyen: sayilar,
        uyarilar: apps.flatMap(uyarilar),
        sadeceBurada: apps.map((app) => app.getState().sync.pendingCount),
      });
    });
    return son === JSON.stringify({ ayni: true, bekleyen: apps.map(() => 0), uyarilar: [], sadeceBurada: apps.map(() => 0) });
  }, timeoutMs).catch((error: unknown) => {
    throw new Error(`Yakınsamadı: ${son}`, { cause: error });
  });
}

/**
 * Saf zincir: A (Mac), B (Windows), C (tablet). Üçü aynı ağda eşleşir, sonra A ile C birbirini hiç göremez; bulut yok.
 * A–B ve B–C aynı ağda.
 */
async function zincir(ekstra: { d?: boolean; eskiB?: boolean; gercekAralik?: boolean | 'tik' } = {}) {
  const hub = new NetworkHub();
  const aglar = { a: hub.join(), b: hub.join(), c: hub.join(), d: hub.join() };
  const gercek = ekstra.gercekAralik ?? false;
  const a = uygulama(testPlatform({ network: aglar.a }).platform, gercek);
  const b = uygulama(testPlatform({ network: aglar.b, platform: 'windows' }).platform, gercek);
  const c = uygulama(testPlatform({ network: aglar.c, platform: 'android' }).platform, gercek);
  const d = ekstra.d ? uygulama(testPlatform({ network: aglar.d, platform: 'android' }).platform, gercek) : undefined;
  // B önceki sürüm (4.0.6) gibi: geçişli bilgi yollamaz, onarmaz
  if (ekstra.eskiB) Object.assign(b as unknown as Record<string, unknown>, { seenFor: () => undefined, repairInput: async () => undefined });
  await eslestir(a, 'Mac', [
    [b, 'iPad'],
    [c, 'Tablet'],
    ...(d ? ([[d, 'Telefon']] as const) : []),
  ]);
  await a.saveRecord(kayit('GitHub', 'deniz', 's1', 'github.com'));
  // Sonradan eklenen cihazın ilanını önce eklenenler o an tanımıyordu: gerçek ağdaki gibi yeniden duyulur
  const hepsi = [a, b, c, ...(d ? [d] : [])];
  await hepsiYakin(hub, hepsi);
  await yakinsadi(hepsi);
  hub.split(aglar.a.address, aglar.c.address);
  await waitFor(() => !kart(a, c).nearby && !kart(c, a).nearby, 15_000);
  await yakinsadi(hepsi);
  return { hub, aglar, a, b, c, d };
}

/**
 * Hepsi birbirini aynı ağda görür. Cihaz, karşısının ilanını onu tanımadan (eşleşmeden sonra ağ sırları biraz geç yayılır)
 * duyarsa yok sayar; gerçek mDNS ilanları aralıkla yeniden yayınlar, sonraki yayında tanınır. Burada da yayın koşul
 * sağlanana dek yinelenir: tek bir yeniden yayın yükte sırlardan önce gelip boşa gidiyordu (bütün koşuda zaman aşımı).
 * Süre yalnız güvenlik sınırı.
 */
async function hepsiYakin(hub: NetworkHub, apps: VaultApp[]) {
  const yakin = () => apps.every((app) => app.getState().devices.filter((device) => !device.isSelf).every((device) => device.nearby));
  let bakis = 0;
  await waitFor(() => {
    if (yakin()) return true;
    if (bakis++ % 20 === 0) hub.reannounce();
    return false;
  }, 60_000).catch((error: unknown) => {
    const gormeyen = apps.flatMap((app) => app.getState().devices.filter((device) => !device.isSelf && !device.nearby).map((device) => `${app.getState().self?.name} → ${device.info.name}`));
    throw new Error(`Aynı ağda görmeyenler: ${gormeyen.join(', ')}`, { cause: error });
  });
}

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
  // Saat ileri alınınca (bekleyisGecsin) hareketsizlik kilidi devreye girmesin
  for (const app of hepsi) await app.updateSettings({ autoLockMinutes: 0 });
  await waitFor(() => hepsi.every((app) => app.getState().devices.length === hepsi.length), 15_000);
  await waitFor(() => hepsi.every((app) => konusmuyor(app)), 10_000);
}

/** Cihazın giden işi bitti: bekleyen ulaştı bilgisi (söyleme kuyruğu) yok, mühürleme ve bulut turu sürmüyor. */
async function gidenBitti(app: VaultApp) {
  type Ic = { tells: { confirming(): boolean }; cloudRunning: boolean; sealing: Promise<void> };
  const link = () => (app as unknown as { link: Ic }).link;
  await waitFor(() => !link().tells.confirming() && !link().cloudRunning, 15_000);
  await link().sealing;
}

describe('bulut yolunun kanıtı (Z4)', () => {
  it('eşin okuduğu kanıtlanmayan kutu "yolda" sayılmamalı: değişikliği alan cihaz da aktarmalı; kanıt gelince aktarmamalı. Mektup yine kutuya bırakılmalı', async () => {
    const hub = new NetworkHub();
    const bulut = new MemoryCloud();
    const aglar = { mac: hub.join(), telefon: hub.join(), ipad: hub.join() };
    const mac = uygulama(testPlatform({ network: aglar.mac, cloud: bulut.join() }).platform);
    const telefon = uygulama(testPlatform({ network: aglar.telefon, cloud: bulut.join(), platform: 'ios' }).platform);
    const ipad = uygulama(testPlatform({ network: aglar.ipad, cloud: bulut.join(), platform: 'ios' }).platform);
    await eslestir(mac, 'Mac', [
      [telefon, 'iPhone'],
      [ipad, 'iPad'],
    ]);
    // Eşleşme ve eşitleme aynı ağda oldu: iPad'in iCloud kutusundan okuduğu hiç görülmedi
    expect(kart(mac, ipad).readsBoxes).toEqual([]);
    // iPad uzakta ve kutusuna bakmıyor (iCloud eşitlemesi kapalı)
    hub.leave(aglar.ipad.address);
    await ipad.updateSettings({ icloudSync: false });
    // Telefon da evden uzakta: Mac'in değişikliğini mektupla (iCloud) alır; mektubun "yolda" listesine göre aktarır
    hub.leave(aglar.telefon.address);
    await waitFor(() => !mac.getState().devices.some((device) => device.nearby));

    // Telefonun iPad'e aktardığı kayıtlar (giden kutusundaki mektuplar; durum mektupları giden kutusuna girmez)
    const aktarilan = async (site: string) => {
      const id = telefon.getState().records.find((record) => record.metadata.serviceName === site)?.id;
      return (await telefon.lettersTo(kimlik(ipad))).some((letter) => letter.records.some((record) => record.id === id));
    };
    let aktardi = false;
    const mactan = () => [...(bulut.boxes.get(kimlik(ipad))?.values() ?? [])].filter((letter) => letter.from === kimlik(mac)).length;
    await mac.saveRecord(kayit('GitHub', 'deniz', 's1', 'github.com'));
    // Mac'in mektubu yine iPad'in kutusuna bırakılır (uzun süre uzakta kalan cihaz mektubunu bulur)
    await waitFor(() => mactan() > 0, 15_000);
    // Telefon buluttan alır ve iPad'e aktarır: Mac'in mektubu iPad'i yolda saymadı (kanıtsız kutu)
    await waitFor(() => siteler(telefon).includes('GitHub'), 15_000);
    await waitFor(() => {
      void aktarilan('GitHub').then((sonuc) => (aktardi = sonuc));
      return aktardi;
    }, 15_000);
    // Mac'in değişikliği iPad'e yalnız kanıtsız kutuda bekliyor ama telefonda: sadece bu cihazda değil (Mac bunu telefonun
    // durum mektubundan birkaç ms sonra öğrenir)
    await waitFor(() => mac.getState().sync.pendingCount === 0, 10_000);

    // iPad kutusuna bakar, alır: Mac bunu görür (kanıt)
    await ipad.updateSettings({ icloudSync: true });
    await ipad.syncNow();
    await waitFor(() => siteler(ipad).includes('GitHub'), 20_000);
    await waitFor(() => (kart(mac, ipad).readsBoxes ?? []).includes('icloud'), 30_000);
    await waitFor(() => (kart(telefon, ipad).readsBoxes ?? []).includes('icloud'), 30_000);

    // Yeniden bakamaz olur; yeni değişiklikte Mac'in mektubu iPad'i yolda sayar, telefon aktarmaz. Önce iPad'in giden işi biter
    // (durum mektupları): kapatılırken mühürlenen mektup kapanan buluttan gitmez (ürün kuralı), test buna güvenmez
    await gidenBitti(ipad);
    await ipad.updateSettings({ icloudSync: false });
    await mac.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await waitFor(() => siteler(telefon).includes('Slack'), 15_000);
    await new Promise((resolve) => setTimeout(resolve, 2_000));
    expect(await aktarilan('Slack')).toBe(false);
  }, 120_000);
});

describe('zincir: A–B ve B–C konuşur, A ile C hiç (25 Aralık 2026)', () => {
  it('A\'nın değişikliği C\'ye B üzerinden ulaşmalı; A\'nın C\'ye mektubu budanmalı, kart "Eşitlendi" demeli', async () => {
    const { a, b, c } = await zincir();
    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await waitFor(() => siteler(c).includes('Slack'), 20_000);
    await yakinsadi([a, b, c]);
    expect(peerStatusFor(a.getState(), kart(a, c), Date.now())).toMatchObject({ icon: 'saat' });
    expect(peerStatusFor(a.getState(), kart(a, c), Date.now()).text).toMatch(/^Gidecek değişiklik yok · /);
    // C'nin değişikliği de A'ya
    await c.saveRecord(kayit('Figma', 'deniz', 's3', 'figma.com'));
    await waitFor(() => siteler(a).includes('Figma'), 20_000);
    await yakinsadi([a, b, c]);
  }, 120_000);

  it('A\'nın çıkardığı cihazı C B üzerinden öğrenmeli; A\'daki "Çıkardığın cihazı henüz bilmiyor" kalkmalı', async () => {
    const { a, b, c, d } = await zincir({ d: true });
    const dId = kimlik(d as VaultApp);
    await a.removeDevice(dId);
    await waitFor(() => !c.getState().devices.some((device) => device.info.deviceId === dId), 20_000);
    await yakinsadi([a, b, c]);
    expect(kart(a, c).waiting.removals).toBeUndefined();
  }, 120_000);

  it('A\'nın eklediği D (yalnız A\'yla konuşur) B ve C\'de bilinmeli; D\'nin kartları ve duyuru uyarısı kapanmalı', async () => {
    const { hub, aglar, a, b, c } = await zincir();
    const d = uygulama(testPlatform({ network: aglar.d, platform: 'android' }).platform);
    hub.split(aglar.d.address, aglar.b.address);
    hub.split(aglar.d.address, aglar.c.address);
    await d.start();
    await a.startInvite();
    const davet = a.getState().pairing;
    if (davet?.role !== 'inviter' || davet.stage !== 'waiting') throw new Error('Davet açılmadı');
    const katilim = d.joinWithCode('Telefon', davet.qr);
    await waitFor(() => a.getState().pairing?.stage === 'confirm');
    a.confirmPairing(true);
    await katilim;
    hub.reannounce();
    await waitFor(() => [b, c].every((app) => app.getState().devices.some((device) => device.info.deviceId === kimlik(d))), 20_000);
    await yakinsadi([a, b, c, d], 60_000);
    // Duyuru uyarısı yok, D kimseyi "seni henüz tanımıyor" diye göstermiyor
    expect(peerStatusFor(d.getState(), kart(d, c), Date.now()).text).not.toBe('Seni henüz tanımıyor');
    expect(peerStatusFor(d.getState(), kart(d, b), Date.now()).text).not.toBe('Seni henüz tanımıyor');
  }, 150_000);

  it('A kasasını silerse C onu listeden çıkarmalı', async () => {
    const { a, b, c } = await zincir();
    const aId = kimlik(a);
    await a.resetDevice();
    await waitFor(() => !c.getState().devices.some((device) => device.info.deviceId === aId), 20_000);
    await yakinsadi([b, c]);
  }, 120_000);

  it('A ile C aynı kaydı aynı anda değiştirirse kaybeden kopya kalmalı', async () => {
    const { hub, aglar, a, b, c } = await zincir();
    const github = (app: VaultApp) => app.getState().records.find((record) => record.metadata.serviceName === 'GitHub')?.id as string;
    // B bir an ağdan çıkar: iki değişiklik birbirini görmeden yapılır
    hub.leave(aglar.b.address);
    await waitFor(() => !kart(a, b).nearby && !kart(c, b).nearby, 15_000);
    await a.saveRecord({ data: { parola: 'a-parolasi' } }, github(a));
    await c.saveRecord({ data: { parola: 'c-parolasi' } }, github(c));
    hub.arrive(aglar.b.address);
    await yakinsadi([a, b, c], 60_000);
    await waitFor(() => [a, b, c].some((app) => app.getState().conflicts.length > 0), 20_000);
  }, 150_000);

  it('C uzaktayken A\'da 300 değişiklik: C döndüğünde en sonuncusunu almalı', async () => {
    const { hub, aglar, a, b, c } = await zincir();
    const github = a.getState().records.find((record) => record.metadata.serviceName === 'GitHub')?.id as string;
    hub.leave(aglar.c.address);
    await waitFor(() => !kart(b, c).nearby, 15_000);
    for (let i = 1; i <= 300; i++) await a.saveRecord({ data: { parola: `parola-${i}` } }, github);
    await waitFor(() => bildikleri(a) === bildikleri(b), 60_000);
    hub.arrive(aglar.c.address);
    await yakinsadi([a, b, c], 90_000);
    expect(c.getState().records.find((record) => record.id === github)?.hlc).toBe(a.getState().records.find((record) => record.id === github)?.hlc);
  }, 240_000);

  it('B kilitliyken A\'nın değişikliği B açılınca C\'ye aktarılmalı', async () => {
    const { a, b, c } = await zincir();
    b.lock();
    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    expect(siteler(c)).not.toContain('Slack');
    await b.unlock();
    await waitFor(() => siteler(c).includes('Slack'), 20_000);
    await yakinsadi([a, b, c]);
  }, 120_000);
});

describe('zincirde kart, değişiklik her yere ulaşınca saniyeler içinde (26 Aralık 2026, cihazlarda görüldü)', () => {
  /**
   * W11'deki gerçek uygulamalarda: A–B ve B–C aynı ağda, üçü açık. A'nın değişikliği C'ye ulaştı ama A'nın C kartı
   * "Değişiklikler yolda"da kaldı (91 sn izlendi), kasa kilitlenip açılınca "Gidecek değişiklik yok" oldu. Kök neden: B'de
   * aralığı dolmayan bir eşin (o an aynı ağda görünmeyen) durum mektubu yeniden denemesi beklerken geçişli bilgiye bakış hiç
   * çalışmıyordu; "C aldı" tablosu A'ya beş dakika gitmiyordu. Saat ilerletilmez, eşitleme turu gerçek aralığında (30 sn):
   * yoklamaya ve beş dakikalık güvenlik yoklamasına dayanmadan.
   */
  const SURE = 8_000;
  /** Zincirin öbür ucuna ulaşma: aktaran aynı ağdaki eşe beklemeden aktarır, turu (30 sn) beklemez. */
  const AKTARMA = 6_000;
  const ULASIR = AKTARMA;
  async function kartSakin(app: VaultApp, hedef: VaultApp, kayitId: string) {
    let son = '';
    await waitFor(() => {
      const kartta = peerStatusFor(app.getState(), kart(app, hedef), saat());
      void app.lettersTo(kimlik(hedef)).then((letters) => (son = `${kartta.text} | mektup: ${letters.filter((letter) => letter.records.some((record) => record.id === kayitId)).length}`));
      // Bağlı eşte "Eşitlendi", değilse "Gidecek değişiklik yok · an" (POSTA_VE_BULUT.md 3.8 › Kart)
      return (son.startsWith('Gidecek değişiklik yok') || son.startsWith('Eşitlendi')) && son.endsWith('mektup: 0');
    }, SURE).catch((error: unknown) => {
      throw new Error(`${app.getState().self?.name} → ${hedef.getState().self?.name}: ${son}`, { cause: error });
    });
  }
  const kaydin = (app: VaultApp, site: string) => app.getState().records.find((record) => record.metadata.serviceName === site) as { id: string; hlc: string };
  const ulasti = (app: VaultApp, site: string, hlc: string) => app.getState().records.some((record) => record.metadata.serviceName === site && record.hlc === hlc);

  it('A\'nın değişikliği C\'ye ulaşınca A\'nın C kartı "Gidecek değişiklik yok" olmalı, C\'ye mektubu budanmalı', async () => {
    const { a, b, c } = await zincir({ gercekAralik: 'tik' });
    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    const { id, hlc } = kaydin(a, 'Slack');
    await waitFor(() => ulasti(c, 'Slack', hlc) && ulasti(b, 'Slack', hlc), ULASIR);
    await kartSakin(a, c, id);
    await kartSakin(a, b, id);
    // Aynı kaydın yeni hali de
    await a.saveRecord(kayit('Slack', 'deniz-is', 's3', 'slack.com'), id);
    const yeni = kaydin(a, 'Slack').hlc;
    await waitFor(() => ulasti(c, 'Slack', yeni), ULASIR);
    await kartSakin(a, c, id);
  }, 150_000);

  it('B\'nin değişikliği: B\'nin kartları; A\'nın C kartı ve C\'nin A kartı bekletmemeli', async () => {
    const { a, b, c } = await zincir({ gercekAralik: 'tik' });
    await b.saveRecord(kayit('Figma', 'deniz', 's3', 'figma.com'));
    const { id, hlc } = kaydin(b, 'Figma');
    await waitFor(() => ulasti(a, 'Figma', hlc) && ulasti(c, 'Figma', hlc), ULASIR);
    await kartSakin(b, a, id);
    await kartSakin(b, c, id);
    expect(peerStatusFor(a.getState(), kart(a, c), saat()).text).not.toBe('Değişiklikler yolda');
    expect(peerStatusFor(c.getState(), kart(c, a), saat()).text).not.toBe('Değişiklikler yolda');
  }, 150_000);

  it('C\'nin değişikliği A\'ya ulaşınca C\'nin A kartı ve B kartı "Gidecek değişiklik yok" olmalı', async () => {
    const { a, b, c } = await zincir({ gercekAralik: 'tik' });
    await c.saveRecord(kayit('Figma', 'deniz', 's3', 'figma.com'));
    const { id, hlc } = kaydin(c, 'Figma');
    await waitFor(() => ulasti(a, 'Figma', hlc) && ulasti(b, 'Figma', hlc), ULASIR);
    await kartSakin(c, a, id);
    await kartSakin(c, b, id);
  }, 150_000);

  it('aracı aynı ağdaki eşe aktarmayı turu beklemeden yapmalı: A\'nın, B\'nin ve C\'nin değişikliği zincirin öbür ucuna birkaç saniyede', async () => {
    // Cihazlarda görüldü (26 Aralık 2026): A'daki değişiklik B'ye anında, C'ye 15–20 sn sonra (aktarılan mektup B'nin 30 sn'lik turunu bekliyordu)
    const { a, b, c } = await zincir({ gercekAralik: 'tik' });
    for (const [yazan, uzak, site] of [
      [a, c, 'Slack'],
      [c, a, 'Figma'],
      [b, c, 'Notion'],
    ] as const) {
      await yazan.saveRecord(kayit(site, 'deniz', 's2', `${site.toLowerCase()}.com`));
      const { hlc } = kaydin(yazan, site);
      await waitFor(() => ulasti(uzak, site, hlc), AKTARMA).catch((error: unknown) => {
        throw new Error(`${site} ${uzak.getState().self?.name} cihazına ${AKTARMA} ms içinde ulaşmadı`, { cause: error });
      });
    }
  }, 150_000);

  it('Drive yolu (D–Drive–C–B–A): D\'nin değişikliği A\'ya ulaşınca D\'nin A kartı da durum mektubu aralığını beklemeden düzelmeli (saat ileri alınmadan)', async () => {
    // Cihazlarda görüldü (26 Aralık 2026): değişiklik A'ya ulaştıktan sonra D'nin A kartı 15 dk "Değişiklikler yolda" kaldı
    const hub = new NetworkHub();
    const drive = new MemoryDrive();
    const aglar = { a: hub.join(), b: hub.join(), c: hub.join(), d: hub.join() };
    const a = uygulama(testPlatform({ network: aglar.a }).platform, 'tik');
    const b = uygulama(testPlatform({ network: aglar.b, platform: 'windows' }).platform, 'tik');
    const c = uygulama(testPlatform({ network: aglar.c, platform: 'android', drive: drive.join() }).platform, 'tik');
    const d = uygulama(testPlatform({ network: aglar.d, platform: 'android', drive: drive.join() }).platform, 'tik');
    await eslestir(a, 'Mac', [
      [b, 'iPad'],
      [c, 'Tablet'],
      [d, 'Telefon'],
    ]);
    await c.connectDrive();
    await d.connectDrive();
    await hepsiYakin(hub, [a, b, c, d]);
    await a.saveRecord(kayit('GitHub', 'deniz', 's1', 'github.com'));
    await yakinsadi([a, b, c, d]);
    // D yalnız Drive'dan C'ye; A ile C birbirini görmez
    hub.leave(aglar.d.address);
    hub.split(aglar.a.address, aglar.c.address);
    await waitFor(() => [a, b, c].every((app) => !kart(app, d).nearby) && !kart(a, c).nearby && !kart(c, a).nearby, 15_000);
    // Saat ileri alınmaz (27 Aralık 2026): ayrılırken D'ye giden geçişli bilginin durum mektubu az önce gitti, beş dakikalık
    // aralığı dolmadı. Önceden C'nin "B ve A aldı" bilgisi bu aralığı bekliyordu (W11: dakikalarca "Değişiklikler yolda"); borçlu
    // bilgi (C, D'nin değişikliğini D'nin ulaşamadığı B'ye ve A'ya götürdü) aralık beklemez, 10 sn toplanıp gider
    await d.saveRecord(kayit('Figma', 'deniz', 's3', 'figma.com'));
    const { id, hlc } = kaydin(d, 'Figma');
    // D ve C öne gelerek kutularına bakar (Drive'ın bildirimi yok): bakma aralığı bu testin konusu değil
    let bakis = 0;
    const bakarak = (kosul: () => boolean) => () => {
      if (bakis++ % 100 === 0) {
        c.onForeground();
        d.onForeground();
      }
      return kosul();
    };
    await waitFor(bakarak(() => ulasti(a, 'Figma', hlc)), 60_000);
    const ulastiAn = Date.now();
    let son = '';
    await waitFor(
      bakarak(() => {
        const kartta = peerStatusFor(d.getState(), kart(d, a), saat());
        void d.lettersTo(kimlik(a)).then((letters) => (son = `${kartta.text} | mektup: ${letters.filter((letter) => letter.records.some((record) => record.id === id)).length}`));
        return son.startsWith('Gidecek değişiklik yok');
      }),
      30_000
    ).catch((error: unknown) => {
      throw new Error(`Telefon → Mac (${Date.now() - ulastiAn} ms): ${son}`, { cause: error });
    });
  }, 180_000);

  it('borç, alıcının eski bir hali için gelen sözle kapanmamalı: alıcı aktarılanı alınca tablo yine hemen gitmeli', async () => {
    // Drive testinde üç koşudan birinde görüldü (26 Aralık 2026): B, D'nin değişikliğini C'den alıp A'ya aktardı. A almadan
    // önce B'nin C'ye tablosu "A, C'nin eski halini taşıyor" dedi ve aktarmanın izini tüketti; A alınca tablo bir sonraki
    // konuşmaya kaldı, o konuşma hiç olmadı (yoklama tablo taşımaz), C ve D A'nın aldığını öğrenmedi. Borç süreyle ya da
    // eski halle değil, A'nın sırası aktarılanı kapsayınca kapanır (söyleme kuyruğu, 27 Aralık 2026)
    const { a, b, c } = await zincir({ gercekAralik: 'tik' });
    type Link = {
      talkTable(peerId: string): void;
      knowledgeChanged(): void;
      tells: { owe(from: string, to: readonly string[], n: number, now: number): void };
      options: { seenFor?: (peerId: string) => Array<{ d: string; by: string[] }> | undefined; echoOf?: (peerId: string) => Set<string> };
      now(): number;
    };
    const link = (b as unknown as { link: Link }).link;
    const asil = link.talkTable.bind(link);
    let hemen = 0;
    link.talkTable = (peerId) => {
      if (peerId === kimlik(c)) hemen++;
      asil(peerId);
    };
    // B, C'den gelen bir değişikliği A'ya aktardı (A'nın sırası onu henüz kapsamıyor)
    link.tells.owe(kimlik(c), [kimlik(a)], Number.MAX_SAFE_INTEGER, link.now());
    const { seenFor, echoOf } = link.options;
    let hal = 'eski-hal';
    // Yalnız bu söz: A'nın bilgisi C'den de gelmiş olabilir (yankı süzülürdü)
    link.options.seenFor = (peerId) => (peerId === kimlik(c) ? [{ d: hal, by: [kimlik(a)] }] : seenFor?.(peerId));
    link.options.echoOf = (peerId) => (peerId === kimlik(c) ? new Set() : (echoOf?.(peerId) ?? new Set()));
    try {
      // A almadan önce: A, C'nin eski bir halini taşıyor
      link.knowledgeChanged();
      await waitFor(() => hemen >= 1, 5_000);
      // Konuşma eski hali taşıdı; A aktarılanı aldı: C'nin yeni hali
      await waitFor(() => konusmuyor(b), 5_000);
      const once = hemen;
      hal = 'yeni-hal';
      link.knowledgeChanged();
      await waitFor(() => hemen > once, 5_000);
    } finally {
      link.options.seenFor = seenFor;
      link.options.echoOf = echoOf;
    }
  }, 150_000);

  it('uzakta bir dördüncü cihaz varken de (her cihazda onun durum mektubu aralık bekliyor): A\'nın C kartı saniyeler içinde', async () => {
    const { hub, aglar, a, b, c, d } = await zincir({ d: true, gercekAralik: 'tik' });
    // D evden uzakta, bulut yok: her cihazın D'ye geçişli bilgisi beş dakikalık aralığı bekler
    hub.leave(aglar.d.address);
    await waitFor(() => [a, b, c].every((app) => !kart(app, d as VaultApp).nearby), 15_000);
    await b.saveRecord(kayit('Figma', 'deniz', 's3', 'figma.com'));
    const figma = kaydin(b, 'Figma');
    await waitFor(() => ulasti(a, 'Figma', figma.hlc) && ulasti(c, 'Figma', figma.hlc), ULASIR);
    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    const { id, hlc } = kaydin(a, 'Slack');
    await waitFor(() => ulasti(c, 'Slack', hlc), ULASIR);
    await kartSakin(a, c, id);
  }, 150_000);
});

describe('aynı ağdaki eşe beklemeden (26 Aralık 2026; kullanıcı: "bağlı görünenlerde anında göndersin")', () => {
  /**
   * Değişiklik, aktarma ve tablo sıfır beklemeli zamanlayıcıyla başlar (SyncCoordinator.talkSoon): setTimeout sahte, saat hiç
   * ilerletilmez, yalnız o an dolan (0 ms) zamanlayıcılar çalışır. Önceden üçü de 1,5 sn bekliyordu. Eşitleme turu gerçek
   * aralığında (30 sn): tur bu sürede gelmez, iş ona kalmaz.
   */
  async function beklemeden(kosul: () => boolean | Promise<boolean>, ne: string, sureMs = 20_000) {
    const basla = Date.now();
    while (!(await kosul())) {
      if (Date.now() - basla > sureMs) throw new Error(`Saat ilerlemeden olmadı: ${ne}`);
      vi.advanceTimersByTime(0);
      await new Promise((resolve) => setImmediate(resolve));
    }
  }
  const kaydin = (app: VaultApp, site: string) => app.getState().records.find((record) => record.metadata.serviceName === site) as { id: string; hlc: string };
  const ulasti = (app: VaultApp, site: string, hlc: string) => app.getState().records.some((record) => record.metadata.serviceName === site && record.hlc === hlc);
  const sahteSaat = () => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

  it('A\'nın değişikliği B\'ye, B\'nin aktarması C\'ye, C\'nin aldığı da tabloyla A\'nın C kartına saat ilerlemeden gitmeli', async () => {
    const { a, b, c } = await zincir({ gercekAralik: 'tik' });
    sahteSaat();
    try {
      await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
      const { id, hlc } = kaydin(a, 'Slack');
      await beklemeden(() => ulasti(b, 'Slack', hlc), 'B aldı');
      await beklemeden(() => ulasti(c, 'Slack', hlc), 'C aldı (B aktardı)');
      let son = '';
      await beklemeden(async () => {
        const metin = peerStatusFor(a.getState(), kart(a, c), saat()).text;
        const mektup = (await a.lettersTo(kimlik(c))).filter((letter) => letter.records.some((record) => record.id === id)).length;
        son = `${metin} | mektup: ${mektup}`;
        return (metin.startsWith('Gidecek değişiklik yok') || metin.startsWith('Eşitlendi')) && mektup === 0;
      }, 'A\'nın C kartı (B\'nin tablosu)').catch((error: unknown) => {
        throw new Error(`A → C: ${son}`, { cause: error });
      });
    } finally {
      vi.useRealTimers();
    }
  }, 150_000);

  it('art arda 20 değişiklik en çok iki konuşma açmalı: biri hemen, biri o konuşma bitince (arada gelenlerin hepsi)', async () => {
    const hub = new NetworkHub();
    const aglar = { a: hub.join(), b: hub.join() };
    const a = uygulama(testPlatform({ network: aglar.a }).platform, 'tik');
    const b = uygulama(testPlatform({ network: aglar.b, platform: 'windows' }).platform, 'tik');
    await eslestir(a, 'Mac', [[b, 'iPad']]);
    await hepsiYakin(hub, [a, b]);
    await yakinsadi([a, b]);
    await waitFor(() => [a, b].every((app) => konusmuyor(app)), 10_000);
    // A'nın B'yle konuşmaları (posta alışverişi; bir konuşma birden çok istek olabilir). İlki kapıda bekletilir: sonraki 19
    // değişiklik o konuşma sürerken gelir
    const link = (a as unknown as { link: { exchange(...args: unknown[]): Promise<unknown> } }).link;
    const asil = link.exchange.bind(link);
    let konusma = 0;
    let ac = () => {};
    let kapi: Promise<void> | undefined = new Promise((resolve) => (ac = resolve));
    link.exchange = async (...args) => {
      konusma++;
      if (kapi) await kapi;
      return asil(...args);
    };
    sahteSaat();
    try {
      await a.saveRecord(kayit('Site 0', 'deniz', 'p0', 'site0.com'));
      await beklemeden(() => konusma === 1, 'ilk konuşma hemen başladı');
      for (let i = 1; i < 20; i++) await a.saveRecord(kayit(`Site ${i}`, 'deniz', `p${i}`, `site${i}.com`));
      expect(konusma, 'konuşma sürerken yeni konuşma açılmamalı').toBe(1);
      kapi = undefined;
      ac();
      await beklemeden(() => Array.from({ length: 20 }, (_, i) => `Site ${i}`).every((site) => siteler(b).includes(site)), 'B yirmisini de aldı');
      await beklemeden(async () => (await bekleyen(a)) === 0 && konusmuyor(a), 'A\'nın giden kutusu boşaldı');
      // Sakinleşsin: başka konuşma açılmamalı
      for (let i = 0; i < 200; i++) {
        vi.advanceTimersByTime(0);
        await new Promise((resolve) => setImmediate(resolve));
      }
      expect(konusma, 'A\'nın B\'yle konuşmaları').toBe(2);
    } finally {
      vi.useRealTimers();
    }
  }, 150_000);
});

describe('bilgi tablosu (26 Aralık 2026): aynı ağda her konuşmada, kutular tabloda', () => {
  it('C değişikliği F\'den alınca S\'nin C kartı saniyeler içinde "Eşitlendi" olmalı; aynı ağda geçişli bilgi için durum mektubu üretilmemeli', async () => {
    const hub = new NetworkHub();
    const aglar = { s: hub.join(), f: hub.join(), c: hub.join() };
    const s = uygulama(testPlatform({ network: aglar.s, platform: 'android' }).platform, true);
    const f = uygulama(testPlatform({ network: aglar.f, platform: 'windows' }).platform, true);
    const c = uygulama(testPlatform({ network: aglar.c, platform: 'android' }).platform, true);
    await eslestir(s, 'Samsung', [
      [f, 'Fedora'],
      [c, 'Casper'],
    ]);
    await s.saveRecord(kayit('GitHub', 'deniz', 's1', 'github.com'));
    await hepsiYakin(hub, [s, f, c]);
    await yakinsadi([s, f, c]);
    hub.leave(aglar.c.address);
    await waitFor(() => !kart(s, c).nearby && !kart(f, c).nearby, 15_000);
    // F'nin S'ye durum mektupları sayılır (aynı ağda olmamalı)
    const fPost = (f as unknown as { post: { postStatus(peerId: string, envelope: unknown): Promise<void> } }).post;
    const asil = fPost.postStatus.bind(fPost);
    let durum = 0;
    fPost.postStatus = (peerId, envelope) => {
      if (peerId === kimlik(s)) durum++;
      return asil(peerId, envelope);
    };
    await s.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await waitFor(() => siteler(f).includes('Slack'), 20_000);
    hub.split(aglar.s.address, aglar.c.address);
    hub.arrive(aglar.c.address);
    await waitFor(() => siteler(c).includes('Slack'), 20_000);
    // Saat ilerletilmez: beş dakikalık durum mektubu beklemesi olmadan
    let son = '';
    await waitFor(() => {
      const kartta = peerStatusFor(s.getState(), kart(s, c), saat());
      void s.lettersTo(kimlik(c)).then((letters) => (son = `${kartta.text} | mektup: ${letters.length}`));
      return son.startsWith('Gidecek değişiklik yok · ') && son.endsWith('mektup: 0');
    }, 15_000).catch((error: unknown) => {
      throw new Error(`S'nin C kartı: ${son}`, { cause: error });
    });
    expect(durum).toBe(0);
  }, 120_000);

  it('Drive izni düşen cihaz kutu listesini Drive\'sız söylemeli: eş onu Drive\'dan ulaşılabilir saymamalı, değişikliği ona başkası aktarmalı', async () => {
    const hub = new NetworkHub();
    const aglar = { a: hub.join(), b: hub.join(), s: hub.join() };
    const drive = new MemoryDrive();
    // S'nin Drive'ı: bağlıydı, okur işareti ve kanıtı duruyor; sonra izni başka yerden geri alındı
    const sDrive = drive.join();
    let sIzinYok = false;
    const hesapYok = () => Object.assign(new Error('Google Drive bağlı değil.'), { code: 'drive-hesap' });
    const sToken = sDrive.token.bind(sDrive);
    sDrive.token = async () => {
      if (sIzinYok) throw hesapYok();
      return sToken();
    };
    const sRequest = sDrive.request.bind(sDrive);
    sDrive.request = async (request) => {
      if (sIzinYok) throw hesapYok();
      return sRequest(request);
    };
    const a = uygulama(testPlatform({ network: aglar.a, platform: 'windows', drive: drive.join() }).platform);
    const b = uygulama(testPlatform({ network: aglar.b, platform: 'android' }).platform);
    const s = uygulama(testPlatform({ network: aglar.s, platform: 'android', drive: sDrive }).platform);
    await eslestir(a, 'Fedora', [
      [b, 'Tablet'],
      [s, 'Samsung'],
    ]);
    await a.connectDrive();
    await s.connectDrive();
    await waitFor(() => Array.from(drive.files.values()).some((file) => file.appProperties.tur === 'okur' && file.appProperties.cihaz === kimlik(s)), 15_000);
    await hepsiYakin(hub, [a, b, s]);
    await a.saveRecord(kayit('GitHub', 'deniz', 's1', 'github.com'));
    await yakinsadi([a, b, s]);
    type Meta = { syncMeta: Record<string, { reads?: string[]; boxes?: Record<string, number> }> };
    // A, S'nin Drive kutusundan okuduğunu yakın zamanda gördü (Z4 kanıtı taze); S kutularını söyledi
    await (a as unknown as { recordSync(id: string, info: { boxes: { drive: number } }): Promise<void> }).recordSync(kimlik(s), { boxes: { drive: saat() } });
    await waitFor(() => (a as unknown as Meta).syncMeta[kimlik(s)]?.reads?.includes('drive') === true, 15_000);

    // İzin düşer: S bir sonraki konuşmasında Drive'sız kutu listesi söyler
    sIzinYok = true;
    await oneGelerek(s, () => {
      const meta = (a as unknown as Meta).syncMeta[kimlik(s)];
      return meta?.reads !== undefined && !meta.reads.includes('drive');
    });
    expect((a as unknown as Meta).syncMeta[kimlik(s)]?.boxes?.drive).toBeUndefined();
    type Link = { routeFor(peer: unknown, readers: Map<string, Set<string>>): unknown; cloudReaders(force: boolean): Promise<Map<string, Set<string>>> };
    const aLink = (a as unknown as { link: Link }).link;
    const okurlar = await aLink.cloudReaders(true);
    expect(okurlar.get('drive')?.has(kimlik(s))).toBe(true);
    expect(aLink.routeFor(kart(a, s).info, okurlar)).toBeUndefined();

    // A ile S artık birbirini görmez; B ikisini de görür. A'nın değişikliği S'ye B üzerinden gitmeli
    hub.split(aglar.a.address, aglar.s.address);
    await waitFor(() => !kart(a, s).nearby && !kart(s, a).nearby, 15_000);
    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await waitFor(() => siteler(s).includes('Slack'), 20_000);

    // İzin geri gelir: S yine Drive'lı söyler (B ile konuştuğu gibi A'ya Drive'dan da duyurur), A'da Drive yeniden S'nin yolu
    sIzinYok = false;
    await oneGelerek(s, () => {
      a.onForeground();
      return (a as unknown as Meta).syncMeta[kimlik(s)]?.reads?.includes('drive') === true;
    });
    expect(aLink.routeFor(kart(a, s).info, await aLink.cloudReaders(true))).toBeDefined();
  }, 120_000);

  it('tablosuz istek (Android\'in arka plan alıcısı cevabın tablosunu okumaz) iddiaları yazılmış saymamalı: sonraki tablolu konuşmada gitmeli', async () => {
    const { a, b, c } = await zincir();
    // B'nin yeni hali C'ye doğrudan gider: B, A'ya "C bunu taşıyor" der (A bunu yalnız B'den öğrenebilir)
    await b.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await yakinsadi([a, b, c]);
    // Arka planda konuşma olmasın: istekler elle
    await a.updateSettings({ autoSync: false });
    await b.updateSettings({ autoSync: false });
    type Link = { secrets: { peers: Array<{ info: { deviceId: string }; post: Uint8Array }> }; handlePost(frame: PostFrame): Promise<PostFrame> };
    const bLink = (b as unknown as { link: Link }).link;
    const anahtar = bLink.secrets.peers.find((peer) => peer.info.deviceId === kimlik(a))?.post as Uint8Array;
    const sor = async (tablolu: boolean) => {
      const { frame, id } = await sealPostRequest(anahtar, kimlik(a), { type: 'getir', records: [], ops: [], have: [], digest: 'A'.repeat(43), ...(tablolu && { boxes: [] }) });
      return openPostReply(anahtar, id, 'getir', await bLink.handlePost(frame));
    };
    // Eşe yazılmış iddiaların süresi dolar: B, C hakkındaki iddiasını A'ya yeniden yazmalı
    ileri += 31 * 60_000;
    expect((await sor(false)).seen?.length).toBeGreaterThan(0);
    expect((await sor(true)).seen?.length).toBeGreaterThan(0);
  }, 120_000);

  it('saati yedi dakika geri cihazın "izin geri geldi" duyurusu atılmamalı: eş ona yine Drive\'dan mektup bırakmalı', async () => {
    const hub = new NetworkHub();
    const aglar = { a: hub.join(), s: hub.join() };
    const drive = new MemoryDrive();
    const sDrive = drive.join();
    let sIzinYok = false;
    const hesapYok = () => Object.assign(new Error('Google Drive bağlı değil.'), { code: 'drive-hesap' });
    const sToken = sDrive.token.bind(sDrive);
    sDrive.token = async () => {
      if (sIzinYok) throw hesapYok();
      return sToken();
    };
    const sRequest = sDrive.request.bind(sDrive);
    sDrive.request = async (request) => {
      if (sIzinYok) throw hesapYok();
      return sRequest(request);
    };
    const a = uygulama(testPlatform({ network: aglar.a, platform: 'windows', drive: drive.join() }).platform);
    const s = uygulama(testPlatform({ network: aglar.s, platform: 'android', drive: sDrive }).platform, false, -7 * 60_000);
    await eslestir(a, 'Fedora', [[s, 'Samsung']]);
    await a.connectDrive();
    await s.connectDrive();
    await a.saveRecord(kayit('GitHub', 'deniz', 's1', 'github.com'));
    await yakinsadi([a, s]);
    type Meta = { syncMeta: Record<string, { reads?: string[]; denies?: string[] }> };
    const meta = () => (a as unknown as Meta).syncMeta[kimlik(s)];
    await waitFor(() => meta()?.reads?.includes('drive') === true, 15_000);

    // İzin düşer: S aynı ağda Drive'sız söyler (A'nın saatiyle), A Drive'ı reddedilmiş sayar
    sIzinYok = true;
    await oneGelerek(s, () => meta()?.denies?.includes('drive') === true);
    // S evden çıkar, izin geri gelir: duyuru Drive'dan, S'nin saatiyle (A'nın son duyduğundan yedi dakika önce) mühürlenir
    hub.leave(aglar.s.address);
    await waitFor(() => !kart(a, s).nearby, 15_000);
    sIzinYok = false;
    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await oneGelerek(s, () => {
      a.onForeground();
      return siteler(s).includes('Slack');
    }, 15_000);
  }, 120_000);

  it('iCloud\'u aynı ağda kapatıp evden uzakta yeniden açan iPhone kutudan duyurmalı: Mac ona yine iCloud\'dan mektup bırakmalı', async () => {
    const hub = new NetworkHub();
    const bulut = new MemoryCloud();
    const aglar = { mac: hub.join(), telefon: hub.join() };
    // Tur gerçek aralığında (30 sn): ayar turu beklemeden söylenmeli. Önceden okunan kutular yalnız turda yeniden hesaplanıyordu;
    // kapatıp açmak iki tur arasında kalınca (tablo kapalıyı söylemişti) açılış duyurulmuyordu, test ara sıra takılıyordu
    const mac = uygulama(testPlatform({ network: aglar.mac, cloud: bulut.join() }).platform, 'tik');
    const telefon = uygulama(testPlatform({ network: aglar.telefon, cloud: bulut.join(), platform: 'ios' }).platform, 'tik');
    await eslestir(mac, 'Mac', [[telefon, 'iPhone']]);
    await mac.saveRecord(kayit('GitHub', 'deniz', 's1', 'github.com'));
    await yakinsadi([mac, telefon]);
    type Meta = { syncMeta: Record<string, { reads?: string[]; denies?: string[] }> };
    const meta = () => (mac as unknown as Meta).syncMeta[kimlik(telefon)];
    // Aynı ağda iCloud kapatılır: tablo iCloud'suz söyler, Mac iCloud'u telefonun yolu saymaz
    await telefon.updateSettings({ icloudSync: false });
    await waitFor(() => meta()?.denies?.includes('icloud') === true, 15_000);

    // Telefon evden çıkar, iCloud'u yeniden açar: Mac'in yeni değişikliği ona iCloud'dan gitmeli
    hub.leave(aglar.telefon.address);
    await waitFor(() => !kart(mac, telefon).nearby, 15_000);
    await telefon.updateSettings({ icloudSync: true });
    await mac.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await oneGelerek(telefon, () => {
      mac.onForeground();
      return siteler(telefon).includes('Slack');
    }, 15_000);
    expect(meta()?.denies).toBeUndefined();
  }, 120_000);

  it('izni düşmüş Drive\'ı kesip (okur işareti silinemedi) uygulama yeniden açıldıktan sonra yeniden bağlayan cihaz kutudan duyurmalı: eş ona yine Drive\'dan mektup bırakmalı', async () => {
    const hub = new NetworkHub();
    const aglar = { a: hub.join(), s: hub.join() };
    const drive = new MemoryDrive();
    const sDrive = drive.join();
    let sIzinYok = false;
    const hesapYok = () => Object.assign(new Error('Google Drive bağlı değil.'), { code: 'drive-hesap' });
    const sToken = sDrive.token.bind(sDrive);
    sDrive.token = async () => {
      if (sIzinYok) throw hesapYok();
      return sToken();
    };
    const sRequest = sDrive.request.bind(sDrive);
    sDrive.request = async (request) => {
      if (sIzinYok) throw hesapYok();
      return sRequest(request);
    };
    const a = uygulama(testPlatform({ network: aglar.a, platform: 'windows', drive: drive.join() }).platform);
    const sCihaz = testPlatform({ network: aglar.s, platform: 'android', drive: sDrive });
    const s = uygulama(sCihaz.platform);
    await eslestir(a, 'Fedora', [[s, 'Samsung']]);
    await a.connectDrive();
    await s.connectDrive();
    await a.saveRecord(kayit('GitHub', 'deniz', 's1', 'github.com'));
    await yakinsadi([a, s]);
    type Meta = { syncMeta: Record<string, { reads?: string[]; denies?: string[] }> };
    const meta = () => (a as unknown as Meta).syncMeta[kimlik(s)];
    await waitFor(() => meta()?.reads?.includes('drive') === true, 15_000);

    // İzin düşer: S Drive'sız söyler, işareti Drive'da durduğu için A Drive'ı reddedilmiş sayar
    sIzinYok = true;
    await oneGelerek(s, () => meta()?.denies?.includes('drive') === true);
    // S evden çıkar; "bağlantıyı kes" işareti silemez (izin yok), sonra yeniden bağlanır
    hub.leave(aglar.s.address);
    await waitFor(() => !kart(a, s).nearby, 15_000);
    await s.disconnectDrive();
    expect(drive.readers()).toContain(kimlik(s));
    // Uygulama yeniden açılır (bu oturum Drive'ı hiç okumadı), izin geri verilip yeniden bağlanır
    s.lock();
    await s.updateSettings({ autoSync: false });
    const yeniS = uygulama(sCihaz.platform);
    await yeniS.start();
    await yeniS.unlock();
    await yeniS.updateSettings({ autoSync: true });
    sIzinYok = false;
    await yeniS.connectDrive();
    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await oneGelerek(yeniS, () => {
      a.onForeground();
      return siteler(yeniS).includes('Slack');
    }, 15_000);
  }, 120_000);
});

describe('yankı: geçişli bilgi söyleyene geri dönmemeli', () => {
  /**
   * P, A ve Q aynı ağda, X evden uzakta (bulut yok). P, A'ya "X senin bu halini taşıyor" der (yalancı B gibi: kendi ölçtüğüne
   * dayanmayan söz). Söz A'dan Q'ya, Q'dan P'ye döner (Q'da aracı A): P'ye kendi sözü üçüncü bir cihazdan gelir, P X'e
   * mektubunu kendi sözüyle budamamalı (onarım da böyle budanırdı; tek adımlık yankı tabloya hiç yazılmaz).
   */
  it('iki adımda dönen söz (P → A → Q → P) P\'nin X\'e mektubunu budamamalı', async () => {
    const hub = new NetworkHub();
    const aglar = { p: hub.join(), a: hub.join(), q: hub.join(), x: hub.join() };
    const p = uygulama(testPlatform({ network: aglar.p, platform: 'windows' }).platform);
    const a = uygulama(testPlatform({ network: aglar.a, platform: 'android' }).platform);
    const q = uygulama(testPlatform({ network: aglar.q, platform: 'android' }).platform);
    const x = uygulama(testPlatform({ network: aglar.x, platform: 'android' }).platform);
    await eslestir(p, 'P', [
      [a, 'A'],
      [q, 'Q'],
      [x, 'X'],
    ]);
    await p.saveRecord(kayit('GitHub', 'deniz', 's1', 'github.com'));
    await hepsiYakin(hub, [p, a, q, x]);
    await yakinsadi([p, a, q, x]);
    // X evden uzakta, bulut yok: P'nin X'e mektubu giden kutusunda bekler
    hub.leave(aglar.x.address);
    await waitFor(() => [p, a, q].every((app) => !kart(app, x).nearby), 15_000);
    type Ic = {
      arrivals: { ring: Array<[string, number]> };
      syncMeta: Record<string, { seq?: number }>;
      noteSeen(sender: string, claims: Array<{ d: string; by: string[] }>): Promise<void>;
      post: { undelivered(peerId: string): Promise<Array<{ records: Array<[string, string]> }>> };
    };
    const ic = (app: VaultApp) => app as unknown as Ic;
    const slackBekliyor = async () => {
      const id = p.getState().records.find((record) => record.metadata.serviceName === 'Slack')?.id;
      return (await ic(p).post.undelivered(kimlik(x))).some((letter) => letter.records.some(([kayitId]) => kayitId === id));
    };
    await p.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    let bekliyor = false;
    await waitFor(() => {
      void slackBekliyor().then((sonuc) => (bekliyor = sonuc));
      return bekliyor;
    }, 15_000);
    // A, P'nin Slack'li halini doğrudan taşıyor (P taşıyandır)
    await waitFor(() => siteler(a).includes('Slack') && siteler(q).includes('Slack'), 15_000);
    await waitFor(() => (ic(a).syncMeta[kimlik(p)]?.seq ?? -1) >= ic(a).arrivals.ring[0][1], 15_000);

    // P'nin sözü A'ya (tablo gibi): X, A'nın bu halini taşıyor
    await ic(a).noteSeen(kimlik(p), [{ d: ic(a).arrivals.ring[0][0], by: [kimlik(x)] }]);
    // Söz Q'ya gider (Q'da aracı A, kaynak P), sonra Q P'yle konuşur (yeni kayıt yok: tablolar elle eşitlemeyle)
    type Meta = { syncMeta: Record<string, { viaDevice?: string }> };
    const kosarak = async (kosul: () => boolean) => {
      let tur = 0;
      await waitFor(() => {
        if (tur++ % 100 === 0) void [q, a, p][Math.floor(tur / 100) % 3].syncNow();
        return kosul();
      }, 40_000);
    };
    await kosarak(() => (q as unknown as Meta).syncMeta[kimlik(x)]?.viaDevice === kimlik(a));
    // Mektuplarda da (uzakta, bulut ya da gelen kutusu yolunda): Q'nun P'ye mektubu X'i P'nin en yeni haliyle yazmamalı, o bilgi
    // P'den geldi (X'in Q'nun kendi ölçtüğü doğrudan sırasıyla eski bir halde yazılması yankı değildir)
    const pEnYeni = (q as unknown as { syncMeta: Record<string, { anchors?: Array<[string, number]> }> }).syncMeta[kimlik(p)]?.anchors?.[0]?.[0];
    const qMektubu = (q as unknown as { seenFor(peerId: string): Array<{ d: string; by: string[] }> | undefined }).seenFor(kimlik(p));
    expect(pEnYeni).toBeDefined();
    expect(qMektubu?.find((claim) => claim.d === pEnYeni)?.by.includes(kimlik(x)) ?? false).toBe(false);
    type Link = { noteTable(peerId: string, table: unknown): Promise<void> };
    const pLink = (p as unknown as { link: Link }).link;
    const asil = pLink.noteTable.bind(pLink);
    let qTablosu = 0;
    pLink.noteTable = (peerId, table) => {
      if (peerId === kimlik(q)) qTablosu++;
      return asil(peerId, table);
    };
    await kosarak(() => qTablosu >= 3);
    await new Promise((resolve) => setTimeout(resolve, 500));
    // Q, P'ye kendi sözünü geri yazmadı: P'nin X'e mektubu duruyor
    expect(await slackBekliyor()).toBe(true);
  }, 150_000);
});

describe('cihazlarda görülen (26 Aralık 2026): S ile F hep aynı ağda, C sonradan F\'den alır', () => {
  /**
   * Samsung (S, bulutu yok: Drive izni düştü), Fedora (F, masaüstü) ve Casper (C). S ile F hep aynı ağda ve açık; C uzaktayken
   * S yazar, F alır; sonra C F'yle aynı ağa gelir (S'yle hiç buluşmaz) ve değişikliği F'den alır. S'nin C kartı en geç birkaç
   * dakikada "Eşitlendi" demeli, S'nin C'ye mektubu budanmalı (F'nin geçişli bilgisiyle; F'nin verisi S'de doğrudan bilinir).
   */
  async function senaryo(fDrive: boolean, sDusen = false) {
    const hub = new NetworkHub();
    const aglar = { s: hub.join(), f: hub.join(), c: hub.join() };
    const drive = new MemoryDrive();
    // S'nin Drive'ı: bağlıydı, okur işareti ve kanıtı duruyor; sonra izni başka yerden geri alındı (okuyamıyor, işaretini silemiyor)
    const sDrive = drive.join();
    let sIzinYok = false;
    const sToken = sDrive.token.bind(sDrive);
    sDrive.token = async () => {
      if (sIzinYok) throw Object.assign(new Error('Google Drive bağlı değil.'), { code: 'drive-hesap' });
      return sToken();
    };
    const sRequest = sDrive.request.bind(sDrive);
    sDrive.request = async (request) => {
      if (sIzinYok) throw Object.assign(new Error('Google Drive bağlı değil.'), { code: 'drive-hesap' });
      return sRequest(request);
    };
    const s = uygulama(testPlatform({ network: aglar.s, platform: 'android', ...(sDusen && { drive: sDrive }) }).platform);
    const f = uygulama(testPlatform({ network: aglar.f, platform: 'windows', ...(fDrive && { drive: drive.join() }) }).platform);
    const c = uygulama(testPlatform({ network: aglar.c, platform: 'android' }).platform);
    await eslestir(s, 'Samsung', [
      [f, 'Fedora'],
      [c, 'Casper'],
    ]);
    if (fDrive) await f.connectDrive();
    if (sDusen) {
      await s.connectDrive();
      await waitFor(() => Array.from(drive.files.values()).some((file) => file.appProperties.tur === 'okur' && file.appProperties.cihaz === kimlik(s)), 15_000);
    }
    await s.saveRecord(kayit('GitHub', 'deniz', 's1', 'github.com'));
    await hepsiYakin(hub, [s, f, c]);
    await yakinsadi([s, f, c]);
    // C evden çıkar
    hub.leave(aglar.c.address);
    await waitFor(() => !kart(s, c).nearby && !kart(f, c).nearby, 15_000);
    if (sDusen) {
      sIzinYok = true;
      // F, S'nin Drive kutusundan okuduğunu yakın zamanda gördü (Z4 kanıtı taze)
      await (f as unknown as { recordSync(id: string, info: { boxes: { drive: number } }): Promise<void> }).recordSync(kimlik(s), { boxes: { drive: saat() } });
    }
    // S yazar, F aynı ağda alır
    await s.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await waitFor(() => siteler(f).includes('Slack'), 20_000);
    // C eve döner ama S'yi göremez; F'den alır
    hub.split(aglar.s.address, aglar.c.address);
    hub.arrive(aglar.c.address);
    await waitFor(() => siteler(c).includes('Slack'), 20_000);
    // Birkaç dakika geçer; S önde
    ileri += 6 * 60_000;
    let son = '';
    await oneGelerek(
      s,
      () => {
        const durum = peerStatusFor(s.getState(), kart(s, c), saat());
        void s.lettersTo(kimlik(c)).then((letters) => (son = `${durum.text} | mektup: ${letters.length}`));
        return son.startsWith('Gidecek değişiklik yok · ') && son.endsWith('mektup: 0');
      },
      20_000
    ).catch((error: unknown) => {
      throw new Error(`S'nin C kartı: ${son}`, { cause: error });
    });
  }

  it('aynı ağda özetler aynıyken getir cevabındaki durum mektubu işlenmeli (eşin giden kutusundan alınmıştı, kayboluyordu); tablo konuşmayan (önceki sürüm) eşe', async () => {
    const hub = new NetworkHub();
    const aglar = { s: hub.join(), f: hub.join() };
    const s = uygulama(testPlatform({ network: aglar.s, platform: 'android' }).platform);
    const f = uygulama(testPlatform({ network: aglar.f, platform: 'windows' }).platform);
    await eslestir(s, 'Samsung', [[f, 'Fedora']]);
    await hepsiYakin(hub, [s, f]);
    await yakinsadi([s, f]);
    type Link = {
      syncWith(peerId: string, manual: boolean): Promise<void>;
      postStatusTell(vault: unknown, peerId: string): Promise<string>;
      vault: unknown;
      tableFor(peerId: string): object;
      tablePeers: Set<string>;
      noteTable(peerId: string, table: object): Promise<void>;
      options: { onSeen?: (sender: string, claims: unknown[]) => Promise<void>; seenFor?: (peerId: string) => unknown };
    };
    const fLink = (f as unknown as { link: Link }).link;
    const sLink = (s as unknown as { link: Link }).link;
    // S önceki sürüm gibi: çerçevelerinde tablo yok (tablo konuşan eşe durum mektubu yazılmaz, bilgi tabloyla gider). F, S'nin
    // tablosunu da yok sayar: S'nin bu andan önce mühürlenip hâlâ yolda olan çerçevesi (yakınsamadan sonra süren bir konuşma)
    // tabloyu taşıyabilir; ağır yükte F'ye geç varıp S'yi yeniden tablo konuşan sayıyordu ('shared'), sonra gelirse durum
    // mektubunu düşürüyordu (noteTable → dropStatus)
    sLink.tableFor = () => ({});
    const tablosu = fLink.noteTable.bind(fLink);
    fLink.noteTable = (peerId, table) => tablosu(peerId, peerId === kimlik(s) ? {} : table);
    fLink.tablePeers.delete(kimlik(s));
    // F turu başlatmaz (durum mektubunu kendisi bırakmasın): S sorar, özetler aynı
    fLink.syncWith = async () => undefined;
    const gorulen: string[] = [];
    // Kısa özet biçiminde, S'nin bilmediği bir özet
    const ozet = 'Q'.repeat(43);
    const asil = sLink.options.onSeen;
    sLink.options.onSeen = async (sender, claims) => {
      if (JSON.stringify(claims).includes(ozet)) gorulen.push(sender);
      await asil?.(sender, claims);
    };
    // F'nin S'ye bırakılmamış mektubu kalmayana dek (durum mektubu onlarla birlikte bırakılmasın)
    const fPost = (f as unknown as { post: { undelivered(peerId: string): Promise<Array<{ status?: unknown }>> } }).post;
    for (let deneme = 0; (await fPost.undelivered(kimlik(s))).some((letter) => !letter.status); deneme++) {
      if (deneme > 100) throw new Error('F\'nin S\'ye mektubu bırakılmadı');
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    // F'nin geçişli bilgisinin durum mektubu (söyleme kuyruğunun giden kutusuna yazdığı)
    fLink.options.seenFor = () => [{ d: ozet, by: [kimlik(f)] }];
    expect(await fLink.postStatusTell(fLink.vault, kimlik(s))).toBe('sent');
    // S sorar (sürmekte olan turu bitince yeniden)
    let soru = 0;
    await waitFor(() => {
      if (soru++ % 20 === 0) void sLink.syncWith(kimlik(f), true);
      return gorulen.includes(kimlik(f));
    }, 10_000);
  }, 60_000);

  it('F bulutsuz', async () => {
    await senaryo(false);
  }, 120_000);

  it('F Drive\'a bağlı (S okuyamaz)', async () => {
    await senaryo(true);
  }, 120_000);

  it('S\'nin Drive izni düştü: okur işareti ve kanıtı duruyor, okuyamıyor; F\'nin mektupları aynı ağdan gitmeli', async () => {
    await senaryo(true, true);
  }, 120_000);
});

describe('onarım (Z1): "yolda" listesi yanılsa da veri ulaşmalı', () => {
  /**
   * A (Mac) ile B (Windows) aynı ağda; B ile C (iPhone) yalnız Google Drive'dan; A ile C hiç. A, C'ye iCloud'dan ulaştığını
   * sanıyor (C'nin kutusundan okuduğu görülmüş), ama C başka bir iCloud hesabına geçti: A'nın mektubu C'ye hiç ulaşmaz, B de
   * aktarmaz (A'nın mektubu C'yi yolda sayar).
   */
  async function yanilanZincir() {
    const hub = new NetworkHub();
    const aglar = { a: hub.join(), b: hub.join(), c: hub.join() };
    const icloud = new MemoryCloud();
    const drive = new MemoryDrive();
    const a = uygulama(testPlatform({ network: aglar.a, cloud: icloud.join() }).platform);
    const b = uygulama(testPlatform({ network: aglar.b, drive: drive.join(), platform: 'windows' }).platform);
    const cPlatform = testPlatform({ network: aglar.c, cloud: new MemoryCloud().join(), drive: drive.join(), platform: 'ios' });
    const c = uygulama(cPlatform.platform);
    await eslestir(a, 'Mac', [
      [b, 'Windows'],
      [c, 'iPhone'],
    ]);
    await b.connectDrive();
    await c.connectDrive();
    await hepsiYakin(hub, [a, b, c]);
    await a.saveRecord(kayit('GitHub', 'deniz', 's1', 'github.com'));
    await yakinsadi([a, b, c]);
    // A, C'nin iCloud kutusundan okuduğunu biliyor (kanıt)
    await (a as unknown as { recordSync(id: string, info: { boxes: { icloud: number } }): Promise<void> }).recordSync(kimlik(c), { boxes: { icloud: Date.now() } });
    // C evden çıkar: A ve B'yi aynı ağda görmez; B ile Drive'dan konuşur
    hub.leave(aglar.c.address);
    await waitFor(() => !kart(a, c).nearby && !kart(b, c).nearby, 15_000);
    return { hub, aglar, drive, icloud, a, b, c };
  }

  it('C\'nin hali B\'ye gelince (Drive\'dan, kendi özetiyle) B onda olmayanı onarmalı; yalancı B\'nin budattığı da ulaşmalı; sıklık sınırı', async () => {
    const { drive, a, b, c } = await yanilanZincir();
    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await waitFor(() => siteler(b).includes('Slack'), 15_000);
    // B aktarmadı: A'nın mektubu C'yi yolda saydı
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    expect((await b.lettersTo(kimlik(c))).length).toBe(0);
    expect(siteler(c)).not.toContain('Slack');
    // Yalancı B (ele geçirilmiş üye, mimari 13.6): A'ya C'nin Slack'li hali taşıdığını söyler. A, C'ye mektubunu budar; uyarı
    // da kalkar. Yalnız erişilebilirlik: veri yine onarımla ulaşır (aşağıda)
    expect((await a.lettersTo(kimlik(c))).length).toBeGreaterThan(0);
    const aIc = a as unknown as { arrivals: { ring: Array<[string, number]> }; noteSeen(sender: string, claims: Array<{ d: string; by: string[] }>): Promise<void> };
    await aIc.noteSeen(kimlik(b), [{ d: aIc.arrivals.ring[0][0], by: [kimlik(b), kimlik(c)] }]);
    expect(await a.lettersTo(kimlik(c))).toEqual([]);
    // Yeni değişiklik onarılmaz (yazanın mektubu yolda olabilir): beş dakika geçer
    bekleyisGecsin();

    // C bir değişiklik yapar: mektubu Drive'dan B'ye, C'nin kendi özetiyle. B onarır
    const bDenC = () => Array.from(drive.files.values()).filter((file) => file.appProperties.alici === kimlik(c) && file.appProperties.gonderen === kimlik(b)).length;
    await c.saveRecord(kayit('Figma', 'deniz', 's3', 'figma.com'));
    c.onForeground();
    await waitFor(() => Array.from(drive.files.values()).some((file) => file.appProperties.alici === kimlik(b)), 20_000);
    await oneGelerek(b, () => siteler(b).includes('Figma'));
    await waitFor(() => bDenC() > 0, 20_000);
    await oneGelerek(c, () => siteler(c).includes('Slack'));

    // Sıklık sınırı (bulutta eş başına beş dakikada bir): A'nın yeni değişikliği yine C'ye gitmez (yolda sanılıyor), özetler
    // tutmaz. C'nin beş dakika içindeki mektubu onarımı açmaz (eşin hali, giden kutusu, Drive'ın listesi okunmaz)
    const link = (b as unknown as { link: { options: { repairInput: (peerId: string) => Promise<unknown> } } }).link;
    const asil = link.options.repairInput;
    let onarim = 0;
    link.options.repairInput = (peerId) => {
      onarim++;
      return asil(peerId);
    };
    const cdenB = () => Array.from(drive.files.values()).filter((file) => file.appProperties.alici === kimlik(b)).length > 0;
    await a.saveRecord(kayit('Notion', 'deniz', 's5', 'notion.so'));
    await waitFor(() => siteler(b).includes('Notion'), 15_000);
    await c.saveRecord(kayit('Banka', 'deniz', 's4', 'banka.example'));
    await oneGelerek(c, cdenB);
    await oneGelerek(b, () => siteler(b).includes('Banka'));
    await new Promise((resolve) => setTimeout(resolve, 1_000));
    expect(onarim).toBe(0);
    expect(siteler(c)).not.toContain('Notion');
    // Beş dakika sonra C'nin mektubu onarımı açar: Notion da ulaşır
    bekleyisGecsin();
    await c.saveRecord(kayit('Kitap', 'deniz', 's6', 'kitap.example'));
    await oneGelerek(c, cdenB);
    await oneGelerek(b, () => siteler(b).includes('Kitap'));
    await oneGelerek(c, () => siteler(c).includes('Notion'));
    expect(onarim).toBeGreaterThan(0);
  }, 150_000);

  it('B kilitliyken gelen C\'nin mektubu B açılınca okunur: onarım yine çalışmalı (gelen kutusundaki mektubun yolu saklı)', async () => {
    const { drive, a, b, c } = await yanilanZincir();
    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await waitFor(() => siteler(b).includes('Slack'), 15_000);
    // B hemen kilitlenir: C'den gelen her şey (durum mektubu, değişiklik) gelen kutusuna girer, açılmadan bekler
    b.lock();
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    expect(siteler(c)).not.toContain('Slack');
    bekleyisGecsin();
    const gelen = (b as unknown as { post: { inbox(): Promise<Array<{ from: string }>> } }).post;
    let cden = 0;
    await c.saveRecord(kayit('Figma', 'deniz', 's3', 'figma.com'));
    // İşaretsiz mektuplar: kilitli B aldığını silmez, "alındı" diye işaretler (POSTA_VE_BULUT.md 3.12 › Alındı işareti)
    const bKutusu = () => drive.letters(kimlik(b));
    await oneGelerek(c, () => bKutusu() > 0);
    // C kilitlenir: başka mektup yollayamaz (onarımı buluttan gelen bir mektup tetiklemesin). B'nin Drive kutusu boşalır,
    // C'nin mektupları gelen kutusunda
    await new Promise((resolve) => setTimeout(resolve, 500));
    c.lock();
    await oneGelerek(b, () => {
      void gelen.inbox().then((letters) => (cden = letters.filter((letter) => letter.from === kimlik(c)).length));
      return cden > 0 && bKutusu() === 0;
    });
    // B açılır: C'nin özeti gelen kutusundan okunur, Slack'i taşıyan onarım C'nin Drive kutusuna bırakılır
    await b.unlock();
    await waitFor(() => siteler(b).includes('Figma'), 15_000);
    const slack = b.getState().records.find((record) => record.metadata.serviceName === 'Slack')?.id as string;
    const giden = (b as unknown as { post: { lettersFor(peerId: string): Promise<Array<{ records: Array<[string, string]>; where: string }>> } }).post;
    let bulutta = false;
    await oneGelerek(b, () => {
      void giden.lettersFor(kimlik(c)).then((letters) => (bulutta = letters.some((letter) => letter.where === 'drive' && letter.records.some(([id]) => id === slack))));
      return bulutta;
    });
    await c.unlock();
    await oneGelerek(c, () => siteler(c).includes('Slack'), 30_000);
  }, 150_000);
});

describe('kilitli eşin gelen kutusu, geçişli (26 Aralık 2026)', () => {
  const ULASTI = 'Ulaştı · kasası açılınca güncellenecek';
  const durum = (app: VaultApp, hedef: VaultApp) => peerStatusFor(app.getState(), kart(app, hedef), Date.now());
  const kaydin = (app: VaultApp, site: string) => app.getState().records.find((record) => record.metadata.serviceName === site) as { id: string; hlc: string };

  it('B\'nin ve A\'nın değişikliği C\'nin gelen kutusuna B\'den bırakılınca A\'nın C kartı ve kaydın satırı da "Ulaştı · kasası açılınca güncellenecek" demeli; mektup budanmamalı; C açınca "Gidecek değişiklik yok"', async () => {
    const { a, b, c } = await zincir();
    c.lock();
    // B'nin değişikliği: B onu A'ya ve kilitli C'nin gelen kutusuna bırakır
    await b.saveRecord(kayit('Figma', 'deniz', 's3', 'figma.com'));
    await waitFor(() => durum(b, c).text === ULASTI, 20_000);
    await waitFor(() => siteler(a).includes('Figma'), 20_000);
    await waitFor(() => durum(a, c).text === ULASTI && reachOf(kart(a, c), kaydin(a, 'Figma')) === 'inbox', 20_000);
    expect(kart(a, c).behind.elsewhere).toBe(0);

    // A'nın değişikliği: B onu C'nin gelen kutusuna aktarır; A'nın C'ye mektubu giden kutusunda kalır ("Değişiklikler yolda" değil)
    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await waitFor(() => reachOf(kart(a, c), kaydin(a, 'Slack')) === 'inbox' && durum(a, c).text === ULASTI, 20_000);
    expect(kart(a, c).behind).toMatchObject({ missing: 0, cloud: 0, elsewhere: 0 });
    // Güvenlik: gelen kutusunda bekleyen C'nin bildiği sayılmaz; A'nın C'ye mektubu budanmaz, kayıp uyarısını doğrudan bilgi kapatır
    expect((await a.lettersTo(kimlik(c))).some((letter) => letter.records.some((record) => record.id === kaydin(a, 'Slack').id))).toBe(true);
    expect(reachOf(kart(a, c), kaydin(a, 'Slack'), true)).toBe('missing');
    expect(a.getState().sync.pendingCount).toBe(0);

    await c.unlock();
    await waitFor(() => siteler(c).includes('Slack') && siteler(c).includes('Figma'), 20_000);
    await waitFor(() => durum(a, c).text.startsWith('Gidecek değişiklik yok'), 20_000);
    expect(kart(a, c).relayedInbox).toBeUndefined();
    await yakinsadi([a, b, c]);
  }, 150_000);

  it('A ile B yalnız bulutla konuşsa da (durum mektubu) A\'nın C kartı "Ulaştı · kasası açılınca güncellenecek" demeli', async () => {
    const hub = new NetworkHub();
    const bulut = new MemoryCloud();
    const aglar = { a: hub.join(), b: hub.join(), c: hub.join() };
    const a = uygulama(testPlatform({ network: aglar.a, cloud: bulut.join() }).platform);
    const b = uygulama(testPlatform({ network: aglar.b, cloud: bulut.join() }).platform);
    const c = uygulama(testPlatform({ network: aglar.c, cloud: new MemoryCloud().join(), platform: 'ios' }).platform);
    await eslestir(a, 'Mac', [
      [b, 'MacBook'],
      [c, 'iPhone'],
    ]);
    await hepsiYakin(hub, [a, b, c]);
    await a.saveRecord(kayit('GitHub', 'deniz', 's1', 'github.com'));
    await yakinsadi([a, b, c]);
    // A evden uzakta: B ile yalnız iCloud'dan; C (başka iCloud hesabı) yalnız B'yle aynı ağda
    hub.leave(aglar.a.address);
    await waitFor(() => !kart(b, a).nearby && !kart(a, b).nearby, 15_000);
    c.lock();
    await b.saveRecord(kayit('Figma', 'deniz', 's3', 'figma.com'));
    await waitFor(() => durum(b, c).text === ULASTI, 20_000);
    await oneGelerek(a, () => siteler(a).includes('Figma') && durum(a, c).text === ULASTI, 30_000);
    expect(reachOf(kart(a, c), kaydin(a, 'Figma'))).toBe('inbox');
  }, 150_000);
});

describe('zincirde önceki sürüm ve kilitli eş', () => {
  it('B önceki sürümse (geçişli bilgi yok) veri yine akmalı; A\'nın C\'ye mektubu budanmamalı ama kalıcı uyarı çıkmamalı', async () => {
    const { a, b, c } = await zincir({ eskiB: true });
    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await waitFor(() => siteler(c).includes('Slack'), 20_000);
    await waitFor(() => bildikleri(a) === bildikleri(c) && bildikleri(b) === bildikleri(c), 20_000);
    await new Promise((resolve) => setTimeout(resolve, 2_000));
    // A, C'nin aldığını öğrenemez: mektup giden kutusunda kalır (doğrudan bilgi yok)
    expect((await a.lettersTo(kimlik(c))).length).toBeGreaterThan(0);
    // Kart uyarı göstermez: "Değişiklikler yolda" (taşıyan önceki sürüm olsa da; 27 Aralık 2026)
    const durum = peerStatusFor(a.getState(), kart(a, c), Date.now());
    expect(durum.icon).toBe('saat');
    expect(durum.text).toBe('Değişiklikler yolda');
    expect(uyarilar(a)).toEqual([]);
    expect(a.getState().sync.pendingCount).toBe(0);
  }, 120_000);

  it('yerel ağda kilitli eşe onarım hemen gelen kutusuna gitmeli (Z1)', async () => {
    const hub = new NetworkHub();
    const aglar = { a: hub.join(), b: hub.join(), c: hub.join() };
    const a = uygulama(testPlatform({ network: aglar.a, cloud: new MemoryCloud().join() }).platform);
    const b = uygulama(testPlatform({ network: aglar.b, platform: 'windows' }).platform);
    const c = uygulama(testPlatform({ network: aglar.c, cloud: new MemoryCloud().join(), platform: 'ios' }).platform);
    await eslestir(a, 'Mac', [
      [b, 'Windows'],
      [c, 'iPhone'],
    ]);
    await hepsiYakin(hub, [a, b, c]);
    await a.saveRecord(kayit('GitHub', 'deniz', 's1', 'github.com'));
    await yakinsadi([a, b, c]);
    // A, C'ye iCloud'dan ulaştığını sanıyor (C başka hesapta): B aktarmaz
    await (a as unknown as { recordSync(id: string, info: { boxes: { icloud: number } }): Promise<void> }).recordSync(kimlik(c), { boxes: { icloud: Date.now() } });
    hub.split(aglar.a.address, aglar.c.address);
    await waitFor(() => !kart(a, c).nearby, 15_000);
    c.lock();
    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await waitFor(() => siteler(b).includes('Slack'), 15_000);
    bekleyisGecsin();
    // B kilitli C'yle konuşunca özetler tutmaz, tur yok: Slack'i taşıyan onarım mektubu C'nin gelen kutusuna bırakılır. B,
    // Slack'i alınca C'yle beklemeden konuşmuş olabilir (tablo; değişiklik o an onarım için yeniydi): onarım sıradaki konuşmada
    // (güvenlik yoklaması ya da yeni değişiklik; burada elle). Önceden 1,5 sn'lik bekleme konuşmayı saat ileri alındıktan sonraya
    // bırakıyordu, test buna dayanıyordu
    await b.syncNow();
    const slack = b.getState().records.find((record) => record.metadata.serviceName === 'Slack')?.id as string;
    const giden = (b as unknown as { post: { lettersFor(peerId: string): Promise<Array<{ records: Array<[string, string]>; where: string }>> } }).post;
    let birakildi = false;
    await waitFor(() => {
      void giden.lettersFor(kimlik(c)).then((letters) => (birakildi = letters.some((letter) => letter.where === 'inbox' && letter.records.some(([id]) => id === slack))));
      return birakildi;
    }, 20_000);
    // B ile C ayrılır: kilit açılınca Slack yalnız gelen kutusundan gelebilir (etkileşimli tur yok)
    hub.split(aglar.b.address, aglar.c.address);
    await waitFor(() => !kart(b, c).nearby, 15_000);
    await c.unlock();
    await waitFor(() => siteler(c).includes('Slack'), 15_000);
  }, 120_000);
});


describe('okunan kutular: sıra, saat ve duyuru (inceleme, 26 Aralık 2026)', () => {
  type KutuBilgisi = { reads?: string[]; readsAt?: number; readsSaidAt?: number; denies?: string[]; fullAt?: number; diffAt?: number };
  type KutuLink = {
    noteBoxes(peerId: string, boxes: string[], said?: number): Promise<void>;
    clockOffsets: Map<string, number>;
    handlePost(frame: PostFrame): Promise<PostFrame>;
    secrets: { peers: Array<{ info: { deviceId: string }; post: Uint8Array }> };
    pumpCloud(fetch: boolean): Promise<void>;
    cloudIssues: Map<string, string>;
    boxesSettled: boolean;
    reportCloudIssue(kind: string, issue: string | undefined): void;
  };
  const linkOf = (app: VaultApp) => (app as unknown as { link: KutuLink }).link;
  const bilgisi = (app: VaultApp, peerId: string) => (app as unknown as { syncMeta?: Record<string, KutuBilgisi> }).syncMeta?.[peerId];
  /** Fedora (Drive'a bağlı) ve Samsung (bulutsuz) eşleşir, sonra aynı ağda konuşmaz: Samsung'un söyleyişleri elle verilir. */
  async function ikili() {
    const hub = new NetworkHub();
    const aglar = { a: hub.join(), s: hub.join() };
    const drive = new MemoryDrive();
    const aCihaz = testPlatform({ network: aglar.a, platform: 'windows', drive: drive.join() });
    const a = uygulama(aCihaz.platform);
    const s = uygulama(testPlatform({ network: aglar.s, platform: 'android' }).platform);
    await eslestir(a, 'Fedora', [[s, 'Samsung']]);
    await a.connectDrive();
    hub.leave(aglar.s.address);
    await waitFor(() => !kart(a, s).nearby && !kart(s, a).nearby, 15_000);
    // Eşleşmedeki konuşmaların anlarından sonra
    ileri += 60_000;
    return { a, aCihaz, sId: kimlik(s) };
  }

  it('mühürlenirken iCloud kapatılırsa durum mektubu kapanan buluttan gitmemeli', async () => {
    const hub = new NetworkHub();
    const bulut = new MemoryCloud();
    const aglar = { mac: hub.join(), telefon: hub.join() };
    const mac = uygulama(testPlatform({ network: aglar.mac, cloud: bulut.join() }).platform);
    const telefon = uygulama(testPlatform({ network: aglar.telefon, cloud: bulut.join(), platform: 'ios' }).platform);
    await eslestir(mac, 'Mac', [[telefon, 'iPhone']]);
    hub.leave(aglar.telefon.address);
    await waitFor(() => !kart(mac, telefon).nearby, 15_000);
    await gidenBitti(telefon);
    type Ic = { vault: { engine: { sealStatus(...args: unknown[]): Promise<unknown> } }; sendStatus(vault: unknown, peerId: string, via?: string): Promise<void> };
    const link = (telefon as unknown as { link: Ic }).link;
    const { engine } = link.vault;
    const asil = engine.sealStatus.bind(engine);
    // Mühür kuyrukta beklerken iCloud kapanır
    engine.sealStatus = async (...args: unknown[]) => {
      await telefon.updateSettings({ icloudSync: false });
      return asil(...args);
    };
    const once = bulut.sent.get(kimlik(mac)) ?? 0;
    await link.sendStatus(link.vault, kimlik(mac), 'icloud');
    expect(bulut.sent.get(kimlik(mac)) ?? 0).toBe(once);
  }, 60_000);

  it('yeniden açılışta eski mektup diskteki daha yeni söyleyişi ezmemeli', async () => {
    const { a, aCihaz, sId } = await ikili();
    const t = saat();
    await linkOf(a).noteBoxes(sId, ['drive'], t);
    expect(bilgisi(a, sId)?.reads).toEqual(['drive']);
    a.lock();
    await a.updateSettings({ autoSync: false });
    const yeniA = uygulama(aCihaz.platform);
    await yeniA.start();
    await yeniA.unlock();
    // Samsung'un daha önce mühürlenen mektubu ([]) şimdi gelir
    await linkOf(yeniA).noteBoxes(sId, [], t - 1_000);
    expect(bilgisi(yeniA, sId)?.reads).toEqual(['drive']);
  }, 60_000);

  it('istekten önce mühürlenen mektup istekle gelen söyleyişi ezmemeli: istek gönderenin anını taşır', async () => {
    const { a, sId } = await ikili();
    const link = linkOf(a);
    const anahtar = link.secrets.peers.find((peer) => peer.info.deviceId === sId)?.post as Uint8Array;
    const t = saat();
    const { frame } = await sealPostRequest(anahtar, sId, { type: 'getir', records: [], ops: [], have: [], digest: 'A'.repeat(43), boxes: ['drive'], at: t });
    await link.handlePost(frame);
    expect(bilgisi(a, sId)?.reads).toEqual(['drive']);
    await link.noteBoxes(sId, [], t - 1_000);
    expect(bilgisi(a, sId)?.reads).toEqual(['drive']);
  }, 60_000);

  it('ileri tarihli an eşin saat farkı ve payla sınırlanmalı: saati düzelen eşin sonraki söyleyişi kabul edilmeli, diskteki an da sınırlı', async () => {
    const { a, sId } = await ikili();
    const link = linkOf(a);
    const GUN = 24 * 60 * 60_000;
    // Saat farkı bilinmiyor (ya da sıfır): bir gün ileri an pay kadarıyla sınırlanır
    link.clockOffsets.delete(sId);
    await link.noteBoxes(sId, ['drive'], saat() + GUN);
    expect(bilgisi(a, sId)?.reads).toEqual(['drive']);
    expect(bilgisi(a, sId)?.readsSaidAt).toBeLessThanOrEqual(saat() + 10 * 60_000);
    ileri += 10 * 60_000;
    await link.noteBoxes(sId, [], saat());
    expect(bilgisi(a, sId)?.reads).toEqual([]);

    // Saat farkı bir gün ölçülmüştü (eş gerçekten ileriydi), sonra düzeldi ve yeniden ölçüldü: eski an artık geçersiz
    link.clockOffsets.set(sId, GUN);
    await link.noteBoxes(sId, ['drive'], saat() + GUN);
    expect(bilgisi(a, sId)?.reads).toEqual(['drive']);
    link.clockOffsets.set(sId, 0);
    await link.noteBoxes(sId, [], saat());
    expect(bilgisi(a, sId)?.reads).toEqual([]);
  }, 60_000);

  it('eşzamanlı iki söyleyişte eskisi (okur işaretine bakarken) yenisinin üstüne yazılmamalı', async () => {
    const { a, sId } = await ikili();
    const link = linkOf(a);
    const t = saat();
    await link.noteBoxes(sId, ['drive'], t);
    // Eskisi farklı söyler, okur işaretine bakarken yenisi (aynı söyleyiş, daha yeni) gelir
    const eski = link.noteBoxes(sId, [], t + 1);
    const yeni = link.noteBoxes(sId, ['drive'], t + 2);
    await Promise.all([eski, yeni]);
    expect(bilgisi(a, sId)?.reads).toEqual(['drive']);
  }, 60_000);

  it('eşitleme bilgisine eşzamanlı iki yazma ikisini de saklamalı', async () => {
    const { a, sId } = await ikili();
    const yaz = (a as unknown as { recordSync(id: string, info: KutuBilgisi): Promise<void> }).recordSync.bind(a);
    await Promise.all([yaz(sId, { fullAt: 111 }), yaz(sId, { diffAt: 222 })]);
    expect(bilgisi(a, sId)).toMatchObject({ fullAt: 111, diffAt: 222 });
  }, 60_000);

  it('eşzamanlı iki geçişli bilgide geçişli sıra geri gitmemeli (ikisi aynı eski kayda bakıp 10 ve 8 hesapladı)', async () => {
    const { a, sId } = await ikili();
    type Gecisli = { seqVia?: number; viaDevice?: string; viaAt?: number; viaOrigin?: string };
    const yaz = (a as unknown as { recordSync(id: string, info: Gecisli): Promise<void> }).recordSync.bind(a);
    await Promise.all([yaz(sId, { seqVia: 10, viaDevice: 'B', viaAt: 1, viaOrigin: 'P' }), yaz(sId, { seqVia: 8, viaDevice: 'C', viaAt: 2 })]);
    expect(bilgisi(a, sId)).toMatchObject({ seqVia: 10, viaDevice: 'B', viaAt: 1, viaOrigin: 'P' });
    // İlerleyen sıra aracısını ve kaynağını birlikte getirir (kaynağı yoksa eskisi kalmaz)
    await yaz(sId, { seqVia: 12, viaDevice: 'C', viaAt: 3, viaOrigin: undefined });
    expect(bilgisi(a, sId)).toMatchObject({ seqVia: 12, viaDevice: 'C', viaAt: 3 });
    expect((bilgisi(a, sId) as Gecisli).viaOrigin).toBeUndefined();
  }, 60_000);

  const SIRA_PENCERESI = 30 * 60_000;

  it('saat farkı eş uzaktayken bayatlarsa saati düzelen eşin söyleyişi pencere dolunca kabul edilmeli (kalıcı kör nokta yok)', async () => {
    const { a, sId } = await ikili();
    const link = linkOf(a);
    const GUN = 24 * 60 * 60_000;
    // Eş bir gün ileriydi ve ölçülmüştü; uzakta saati düzeldi, fark yeniden ölçülmedi
    link.clockOffsets.set(sId, GUN);
    await link.noteBoxes(sId, ['drive'], saat() + GUN);
    expect(bilgisi(a, sId)?.reads).toEqual(['drive']);
    // Pencere içinde eski an sıralar (geç gelen eski mektup da böyle görünür)
    await link.noteBoxes(sId, [], saat());
    expect(bilgisi(a, sId)?.reads).toEqual(['drive']);
    ileri += SIRA_PENCERESI + 60_000;
    await link.noteBoxes(sId, [], saat());
    expect(bilgisi(a, sId)?.reads).toEqual([]);
    // Yeni saat dönemi: sonraki söyleyiş yeni ana göre sıralanır (eski ileri an sıralamaz)
    await link.noteBoxes(sId, ['drive'], saat() + 1_000);
    expect(bilgisi(a, sId)?.reads).toEqual(['drive']);
  }, 60_000);

  it('saati geri alınan eşin söyleyişi yeniden açılıştan sonra da pencere dolunca kabul edilmeli; pencere içinde eski mektup yine ezmemeli', async () => {
    const { a, aCihaz, sId } = await ikili();
    const t = saat();
    await linkOf(a).noteBoxes(sId, ['drive'], t);
    a.lock();
    await a.updateSettings({ autoSync: false });
    const yeniA = uygulama(aCihaz.platform);
    await yeniA.start();
    await yeniA.unlock();
    // Eşin saati bir saat geri alındı (fark ölçülmedi: uzakta)
    await linkOf(yeniA).noteBoxes(sId, [], saat() - 60 * 60_000);
    expect(bilgisi(yeniA, sId)?.reads).toEqual(['drive']);
    ileri += SIRA_PENCERESI + 60_000;
    await linkOf(yeniA).noteBoxes(sId, [], saat() - 60 * 60_000);
    expect(bilgisi(yeniA, sId)?.reads).toEqual([]);
  }, 60_000);

  it('kilitliyken gelen kutusuna giren eski mektup kasa pencereden sonra açılınca kilitliyken duyulan daha yeni söyleyişi ezmemeli (pencere varış anıyla ölçülür)', async () => {
    const hub = new NetworkHub();
    const aglar = { a: hub.join(), s: hub.join() };
    const drive = new MemoryDrive();
    const { sDrive, izin } = izinliDrive(drive);
    const a = uygulama(testPlatform({ network: aglar.a, platform: 'windows', drive: drive.join() }).platform);
    const s = uygulama(testPlatform({ network: aglar.s, platform: 'android', drive: sDrive }).platform);
    await eslestir(a, 'Fedora', [[s, 'Samsung']]);
    await a.connectDrive();
    await s.connectDrive();
    const sId = kimlik(s);
    await waitFor(() => bilgisi(a, sId)?.reads?.includes('drive') === true, 15_000);
    const gelen = () => (a as unknown as { post: { inbox(): Promise<unknown[]> } }).post.inbox();
    // Fedora kilitlenir (ağ kilitli kipte sürer); Samsung aynı ağda bir kayıt ekler: mektubu (okunan kutular: drive) gelen kutusuna
    a.lock();
    await waitFor(() => a.getState().phase === 'locked', 5_000);
    ileri += 60_000;
    await s.saveRecord(kayit('GitHub', 'deniz', 's1', 'github.com'));
    let sayi = 0;
    await waitFor(() => {
      void gelen().then((mektuplar) => (sayi = mektuplar.length));
      return sayi > 0;
    }, 20_000);
    // Sonra Samsung'un Drive izni düşer: kilitli Fedora bunu aynı ağda tablodan duyar
    ileri += 60_000;
    izin.yok = true;
    await waitFor(() => {
      void linkOf(s).pumpCloud(true);
      return bilgisi(a, sId)?.denies?.includes('drive') === true;
    }, 20_000);
    expect(bilgisi(a, sId)?.reads).toEqual([]);
    hub.leave(aglar.s.address);
    await waitFor(() => !kart(s, a).nearby, 15_000);
    // Fedora pencereden sonra açılır: gelen kutusundaki eski mektup açılır
    ileri += SIRA_PENCERESI + 60_000;
    await a.unlock();
    await waitFor(() => {
      void gelen().then((mektuplar) => (sayi = mektuplar.length));
      return sayi === 0;
    }, 15_000);
    await (a as unknown as { link: { boxesWork: Promise<void> } }).link.boxesWork;
    expect(bilgisi(a, sId)?.reads).toEqual([]);
    expect(bilgisi(a, sId)?.denies).toEqual(['drive']);
  }, 120_000);

  /** S'nin Drive'ı: izni dışarıdan alınıp geri verilebilir. */
  function izinliDrive(drive: MemoryDrive) {
    const sDrive = drive.join();
    const izin = { yok: false };
    const hesapYok = () => Object.assign(new Error('Google Drive bağlı değil.'), { code: 'drive-hesap' });
    const sToken = sDrive.token.bind(sDrive);
    sDrive.token = async () => {
      if (izin.yok) throw hesapYok();
      return sToken();
    };
    const sRequest = sDrive.request.bind(sDrive);
    sDrive.request = async (request) => {
      if (izin.yok) throw hesapYok();
      return sRequest(request);
    };
    return { sDrive, izin };
  }

  /** Uygulama kapanıp aynı depoyla yeniden açılır. */
  async function yenidenAc(app: VaultApp, platform: ReturnType<typeof testPlatform>['platform']) {
    app.lock();
    await app.updateSettings({ autoSync: false });
    const yeni = uygulama(platform);
    await yeni.start();
    await yeni.unlock();
    await yeni.updateSettings({ autoSync: true });
    return yeni;
  }

  it('izin uygulama kapalıyken geri gelirse açılışta kutudan duyurulmalı: eş ona yine Drive\'dan mektup bırakmalı', async () => {
    const hub = new NetworkHub();
    const aglar = { a: hub.join(), s: hub.join() };
    const drive = new MemoryDrive();
    const { sDrive, izin } = izinliDrive(drive);
    const a = uygulama(testPlatform({ network: aglar.a, platform: 'windows', drive: drive.join() }).platform);
    const sCihaz = testPlatform({ network: aglar.s, platform: 'android', drive: sDrive });
    const s = uygulama(sCihaz.platform);
    await eslestir(a, 'Fedora', [[s, 'Samsung']]);
    await a.connectDrive();
    await s.connectDrive();
    await a.saveRecord(kayit('GitHub', 'deniz', 's1', 'github.com'));
    await yakinsadi([a, s]);
    const meta = () => bilgisi(a, kimlik(s));
    await waitFor(() => meta()?.reads?.includes('drive') === true, 15_000);
    // İzin düşer: S Drive'sız söyler, A Drive'ı reddedilmiş sayar
    izin.yok = true;
    await oneGelerek(s, () => meta()?.denies?.includes('drive') === true);
    hub.leave(aglar.s.address);
    await waitFor(() => !kart(a, s).nearby, 15_000);
    await gidenBitti(s);
    // Uygulama kapalıyken izin geri gelir
    s.lock();
    await s.updateSettings({ autoSync: false });
    izin.yok = false;
    const yeniS = uygulama(sCihaz.platform);
    await yeniS.start();
    await yeniS.unlock();
    await yeniS.updateSettings({ autoSync: true });
    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await oneGelerek(yeniS, () => {
      a.onForeground();
      return siteler(yeniS).includes('Slack');
    }, 20_000);
  }, 120_000);

  /** Fedora ve Samsung Drive'a bağlı, aynı ağda; Samsung'un Drive izni dışarıdan alınıp geri verilebilir. */
  async function izinliIkili() {
    const hub = new NetworkHub();
    const aglar = { a: hub.join(), s: hub.join() };
    const drive = new MemoryDrive();
    const { sDrive, izin } = izinliDrive(drive);
    const a = uygulama(testPlatform({ network: aglar.a, platform: 'windows', drive: drive.join() }).platform);
    const sCihaz = testPlatform({ network: aglar.s, platform: 'android', drive: sDrive });
    const s = uygulama(sCihaz.platform);
    await eslestir(a, 'Fedora', [[s, 'Samsung']]);
    await a.connectDrive();
    await s.connectDrive();
    await a.saveRecord(kayit('GitHub', 'deniz', 's1', 'github.com'));
    await yakinsadi([a, s]);
    const meta = () => bilgisi(a, kimlik(s));
    await waitFor(() => meta()?.reads?.includes('drive') === true, 15_000);
    return { hub, aglar, a, s, sCihaz, izin, meta };
  }

  /** Samsung kilitliyken Drive izni düşer: Fedora bunu aynı ağda tablodan duyar; sonra Samsung ağdan çıkar. */
  async function kilitliykenDuser({ hub, aglar, a, s, izin, meta }: Awaited<ReturnType<typeof izinliIkili>>) {
    s.lock();
    await waitFor(() => s.getState().phase === 'locked', 5_000);
    izin.yok = true;
    await waitFor(() => {
      void linkOf(s).pumpCloud(true);
      return meta()?.denies?.includes('drive') === true;
    }, 20_000);
    hub.leave(aglar.s.address);
    await waitFor(() => !kart(a, s).nearby, 15_000);
  }

  it('kasa kilitliyken düşüp kilitliyken geri gelen Drive izni kasa açılınca duyurulmalı: eş ona yine Drive\'dan mektup bırakmalı', async () => {
    const ikisi = await izinliIkili();
    const { a, s, izin } = ikisi;
    await kilitliykenDuser(ikisi);
    // Kasa kilitliyken izin geri gelir
    izin.yok = false;
    await waitFor(() => {
      void linkOf(s).pumpCloud(true);
      return !linkOf(s).cloudIssues.has('drive');
    }, 20_000);
    await s.unlock();
    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await oneGelerek(s, () => {
      a.onForeground();
      return siteler(s).includes('Slack');
    }, 20_000);
  }, 120_000);

  it('duyuru gönderilemezse küme yazılmamalı: sonraki turda yeniden denenmeli, eş ona yine Drive\'dan mektup bırakmalı', async () => {
    const ikisi = await izinliIkili();
    const { a, s, sCihaz, izin } = ikisi;
    await kilitliykenDuser(ikisi);
    izin.yok = false;
    await waitFor(() => {
      void linkOf(s).pumpCloud(true);
      return !linkOf(s).cloudIssues.has('drive');
    }, 20_000);
    // Kasa açılınca giden duyuru bir kez gönderilemez (ağ koptu)
    const sKutu = (s as unknown as { drive: { send(...args: unknown[]): Promise<void> } }).drive;
    const asilSend = sKutu.send.bind(sKutu);
    let deneme = 0;
    const kume = () => JSON.parse(sCihaz.storage.items.get('test.okunan-kutular') as string) as string[];
    let ikinciDenemede: string[] | undefined;
    sKutu.send = async (...args: unknown[]) => {
      if (deneme++ === 0) throw new TypeError('Failed to fetch');
      // Duyuru gitmemişti: kutu son duyurulan kümeye girmemiş olmalı
      ikinciDenemede ??= kume();
      return asilSend(...args);
    };
    await s.unlock();
    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await oneGelerek(s, () => {
      a.onForeground();
      return siteler(s).includes('Slack');
    }, 20_000);
    expect(ikinciDenemede).not.toContain('drive');
    expect(kume()).toContain('drive');
  }, 120_000);

  it('kasa kilitliyken düşen izin uygulama kapalıyken geri gelirse açılışta duyurulmalı', async () => {
    const ikisi = await izinliIkili();
    const { a, s, sCihaz, izin } = ikisi;
    await kilitliykenDuser(ikisi);
    await gidenBitti(s);
    await s.updateSettings({ autoSync: false });
    izin.yok = false;
    const yeniS = uygulama(sCihaz.platform);
    await yeniS.start();
    await yeniS.unlock();
    await yeniS.updateSettings({ autoSync: true });
    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await oneGelerek(yeniS, () => {
      a.onForeground();
      return siteler(yeniS).includes('Slack');
    }, 20_000);
  }, 120_000);

  it('son duyurulan küme diskte yokken (ilk geçiş) kilitliyken düşüp kilitliyken geri gelen izin kasa açılınca duyurulmalı', async () => {
    const ikisi = await izinliIkili();
    const { hub, a, s, sCihaz, izin } = ikisi;
    const sId = kimlik(s);
    // Önceki sürümden geçen cihaz gibi: küme diskte yok; uygulama kilitli açılır, ağ kilitli kipte başlar
    s.lock();
    await s.updateSettings({ autoSync: false });
    sCihaz.storage.items.delete('test.okunan-kutular');
    const yeniS = uygulama(sCihaz.platform);
    await yeniS.start();
    await yeniS.updateSettings({ autoSync: true });
    let bakis = 0;
    await waitFor(() => {
      if (bakis++ % 20 === 0) hub.reannounce();
      return a.getState().devices.find((device) => device.info.deviceId === sId)?.nearby === true && linkOf(yeniS).boxesSettled;
    }, 30_000);
    await kilitliykenDuser({ ...ikisi, s: yeniS });
    izin.yok = false;
    await waitFor(() => {
      void linkOf(yeniS).pumpCloud(true);
      return !linkOf(yeniS).cloudIssues.has('drive');
    }, 20_000);
    await yeniS.unlock();
    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await oneGelerek(yeniS, () => {
      a.onForeground();
      return siteler(yeniS).includes('Slack');
    }, 20_000);
  }, 120_000);

  it('açılıştaki ilk bulut turu sürerken izin geri gelirse kutu bir kez duyurulmalı', async () => {
    const ikisi = await izinliIkili();
    const { hub, aglar, a, s, sCihaz, izin, meta } = ikisi;
    // İzin kasa açıkken düşer ve duyurulur; uygulama kapanır
    izin.yok = true;
    await oneGelerek(s, () => meta()?.denies?.includes('drive') === true);
    hub.leave(aglar.s.address);
    await waitFor(() => !kart(a, s).nearby, 15_000);
    await gidenBitti(s);
    s.lock();
    await s.updateSettings({ autoSync: false });
    izin.yok = false;
    const sId = kimlik(s);
    const proto = SyncCoordinator.prototype as unknown as { announceBoxes(this: { options: { selfId: string } }, kinds: string[]): Promise<void> };
    const asil = proto.announceBoxes;
    let duyuru = 0;
    proto.announceBoxes = function (kinds) {
      if (this.options.selfId === sId) duyuru++;
      return asil.call(this, kinds);
    };
    try {
      const yeniS = uygulama(sCihaz.platform);
      // İlk tur bekletilir: izin tur sürerken düşüp geri gelir
      let birak = () => {};
      const kapi = new Promise<void>((resolve) => (birak = resolve));
      const post = (yeniS as unknown as { post: { retryTaken(): Promise<number> } }).post;
      const asilRetry = post.retryTaken.bind(post);
      post.retryTaken = async () => {
        await kapi;
        return asilRetry();
      };
      await yeniS.start();
      await yeniS.unlock();
      const link = linkOf(yeniS);
      link.reportCloudIssue('drive', 'account');
      link.reportCloudIssue('drive', undefined);
      birak();
      await waitFor(() => link.boxesSettled, 15_000);
      await gidenBitti(yeniS);
      await new Promise((resolve) => setTimeout(resolve, 500));
      expect(duyuru).toBe(1);
    } finally {
      proto.announceBoxes = asil;
    }
  }, 120_000);

  /** S'nin duyuruları sayılır (announceBoxes); iş bitince sayaç bırakılır. */
  async function duyurulariSay(sId: string, is: (sayi: () => number) => Promise<void>) {
    const proto = SyncCoordinator.prototype as unknown as { announceBoxes(this: { options: { selfId: string } }, kinds: string[]): Promise<void> };
    const asil = proto.announceBoxes;
    let duyuru = 0;
    proto.announceBoxes = function (kinds) {
      if (this.options.selfId === sId) duyuru++;
      return asil.call(this, kinds);
    };
    try {
      await is(() => duyuru);
    } finally {
      proto.announceBoxes = asil;
    }
  }

  it('açılıştaki ilk bulut turu sürerken ilk kez bağlanan Drive duyurulmamalı (ilk bağlanışta duyuru yok)', async () => {
    const hub = new NetworkHub();
    const aglar = { a: hub.join(), s: hub.join() };
    const drive = new MemoryDrive();
    const bulut = new MemoryCloud();
    const a = uygulama(testPlatform({ network: aglar.a, platform: 'windows', drive: drive.join() }).platform);
    // Mac (iCloud'u açık): ilk bulut turu iCloud'la sürer
    const sCihaz = testPlatform({ network: aglar.s, cloud: bulut.join(), drive: drive.join() });
    const s = uygulama(sCihaz.platform);
    await eslestir(a, 'Fedora', [[s, 'Mac']]);
    await a.connectDrive();
    await waitFor(() => linkOf(s).boxesSettled, 15_000);
    hub.leave(aglar.s.address);
    await waitFor(() => !kart(a, s).nearby, 15_000);
    await gidenBitti(s);
    s.lock();
    await s.updateSettings({ autoSync: false });
    await duyurulariSay(kimlik(s), async (duyuru) => {
      const yeniS = uygulama(sCihaz.platform);
      let birak = () => {};
      const kapi = new Promise<void>((resolve) => (birak = resolve));
      const post = (yeniS as unknown as { post: { retryTaken(): Promise<number> } }).post;
      const asilRetry = post.retryTaken.bind(post);
      post.retryTaken = async () => {
        await kapi;
        return asilRetry();
      };
      await yeniS.start();
      await yeniS.unlock();
      await yeniS.updateSettings({ autoSync: true });
      // İlk tur sürerken Drive ilk kez bağlanır
      expect(linkOf(yeniS).boxesSettled).toBe(false);
      await yeniS.connectDrive();
      birak();
      await waitFor(() => linkOf(yeniS).boxesSettled, 15_000);
      await gidenBitti(yeniS);
      await new Promise((resolve) => setTimeout(resolve, 500));
      expect(duyuru()).toBe(0);
    });
  }, 120_000);

  it('çevrimdışı açılış (Drive isteği ağ hatası verir) hesap sorunu sayılmamalı, ağ gelince duyuru olmamalı', async () => {
    const hub = new NetworkHub();
    const aglar = { a: hub.join(), s: hub.join() };
    const drive = new MemoryDrive();
    const sDrive = drive.join();
    const ag = { yok: false };
    const sRequest = sDrive.request.bind(sDrive);
    sDrive.request = async (request) => {
      if (ag.yok) throw new TypeError('Failed to fetch');
      return sRequest(request);
    };
    const a = uygulama(testPlatform({ network: aglar.a, platform: 'windows', drive: drive.join() }).platform);
    const sCihaz = testPlatform({ network: aglar.s, platform: 'android', drive: sDrive });
    const s = uygulama(sCihaz.platform);
    await eslestir(a, 'Fedora', [[s, 'Samsung']]);
    await a.connectDrive();
    await s.connectDrive();
    await waitFor(() => linkOf(s).boxesSettled, 15_000);
    hub.leave(aglar.s.address);
    await waitFor(() => !kart(a, s).nearby, 15_000);
    await gidenBitti(s);
    s.lock();
    await s.updateSettings({ autoSync: false });
    await duyurulariSay(kimlik(s), async (duyuru) => {
      ag.yok = true;
      const yeniS = await yenidenAc(s, sCihaz.platform);
      await waitFor(() => linkOf(yeniS).boxesSettled, 15_000);
      expect(linkOf(yeniS).cloudIssues.get('drive')).not.toBe('account');
      ag.yok = false;
      await linkOf(yeniS).pumpCloud(true);
      await gidenBitti(yeniS);
      await new Promise((resolve) => setTimeout(resolve, 500));
      expect(duyuru()).toBe(0);
    });
  }, 120_000);

  it('açılıştaki ilk bulut turunda giden kutusu hata verirse okunan kutular yine yerleşmeli (yakalanmamış hata yok)', async () => {
    const ikisi = await izinliIkili();
    const { hub, aglar, a, s, sCihaz } = ikisi;
    hub.leave(aglar.s.address);
    await waitFor(() => !kart(a, s).nearby, 15_000);
    await gidenBitti(s);
    s.lock();
    await s.updateSettings({ autoSync: false });
    const yeniS = uygulama(sCihaz.platform);
    const post = (yeniS as unknown as { post: { retryTaken(): Promise<number> } }).post;
    const asilRetry = post.retryTaken.bind(post);
    let ilk = true;
    post.retryTaken = async () => {
      if (ilk) {
        ilk = false;
        throw new Error('depo okunamadı');
      }
      return asilRetry();
    };
    await yeniS.start();
    await yeniS.unlock();
    await waitFor(() => linkOf(yeniS).boxesSettled, 15_000);
  }, 120_000);

  it('açılışta okunan kutular değişmediyse duyuru olmamalı (gereksiz mektup yok)', async () => {
    const hub = new NetworkHub();
    const aglar = { a: hub.join(), s: hub.join() };
    const drive = new MemoryDrive();
    const a = uygulama(testPlatform({ network: aglar.a, platform: 'windows', drive: drive.join() }).platform);
    const sCihaz = testPlatform({ network: aglar.s, platform: 'android', drive: drive.join() });
    const s = uygulama(sCihaz.platform);
    await eslestir(a, 'Fedora', [[s, 'Samsung']]);
    await a.connectDrive();
    await s.connectDrive();
    await a.saveRecord(kayit('GitHub', 'deniz', 's1', 'github.com'));
    await yakinsadi([a, s]);
    hub.leave(aglar.s.address);
    await waitFor(() => !kart(a, s).nearby, 15_000);
    const sId = kimlik(s);
    const proto = SyncCoordinator.prototype as unknown as { announceBoxes(this: { options: { selfId: string } }, kinds: string[]): Promise<void> };
    const asil = proto.announceBoxes;
    let duyuru = 0;
    proto.announceBoxes = function (kinds) {
      if (this.options.selfId === sId) duyuru++;
      return asil.call(this, kinds);
    };
    try {
      // İki kez: son duyurulan küme diskte yokken (önceki sürümden gelen cihaz) ve kayıtlı küme aynıyken
      let acilan = s;
      for (let tur = 0; tur < 2; tur++) {
        if (tur === 0) sCihaz.storage.items.delete('test.okunan-kutular');
        acilan = await yenidenAc(acilan, sCihaz.platform);
        await gidenBitti(acilan);
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
      expect(duyuru).toBe(0);
    } finally {
      proto.announceBoxes = asil;
    }
  }, 120_000);
});
