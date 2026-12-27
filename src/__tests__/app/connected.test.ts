// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { VaultApp } from '../../app/VaultApp';
import type { DeviceView } from '../../app/VaultApp';
import type { SyncCoordinator } from '../../app/SyncCoordinator';
import { DISCOVERY_EPOCH_MS, isPostFrame, openPostRequest, sealPostReply } from '../../core';
import type { PostFrame, PostRequest } from '../../core';
import type { PeerNetworkService } from '../../services/peerNetwork/PeerNetworkService';
import { kayit, konusmuyor, NetworkHub, testPlatform, waitFor } from './appTestHelpers';

/**
 * "Bağlı" etiketi (POSTA_VE_BULUT.md 3.8 › Kart; kullanıcı, 26 Aralık 2026): eş şu an doğrudan bağlı, değişikliği anında alır.
 * Ölçü yalnız başarılı yerel ağ alışverişidir (eşin cevap verdiği istek ya da ondan gelen doğrulanmış istek); ilanı duymak
 * sayılmaz. Uygulama öndeyken ve kasa açıkken yakındaki eşlere yarım dakikada bir yoklama gider; cevap gelmezse bir dakikada düşer.
 * Saat sahte (ortak `simdi`), tur gerçek zamanda kısa: saat ileri alınınca bir sonraki tur onu görür.
 */
const acik: VaultApp[] = [];
// Keşif dönemi testin içinde değişmesin (ilan yenilenir, eşler yeniden duyulur): dönemin başından başlar
let simdi = 0;
const saat = () => simdi;
afterEach(async () => {
  await Promise.all(
    acik.splice(0).map(async (app) => {
      app.lock();
      if (app.getState().phase === 'locked') await app.updateSettings({ autoSync: false });
    })
  );
});

const kimlik = (app: VaultApp) => app.getState().self?.deviceId as string;
const kart = (app: VaultApp, hedef: VaultApp) => app.getState().devices.find((device) => device.info.deviceId === kimlik(hedef)) as DeviceView;
const baglanti = (app: VaultApp) => (app as unknown as { link: SyncCoordinator }).link as unknown as {
  lastContact: Map<string, number>;
  liveAt: Map<string, number>;
  secrets: { peers: Array<{ info: { deviceId: string }; post: Uint8Array }> };
};
const link = (app: VaultApp) => (app as unknown as { link: SyncCoordinator }).link;
const ilerle = (ms: number) => (simdi += ms);
/** Birkaç tur geçsin (tur 50 ms). */
const turlarGecsin = () => new Promise((resolve) => setTimeout(resolve, 300));

/** Ağdan çıkan posta istekleri: gönderen bilinir, sonra alıcının anahtarıyla açılır (yoklamayı ayırmak için). */
function istekleriKaydet(network: PeerNetworkService) {
  const giden: unknown[] = [];
  const exchange = network.exchange.bind(network);
  network.exchange = async (endpoint, message) => {
    giden.push(structuredClone(message));
    return exchange(endpoint, message);
  };
  return giden;
}

async function yoklamalar(giden: unknown[], gonderen: VaultApp, alici: VaultApp): Promise<number> {
  const key = baglanti(gonderen).secrets.peers.find((peer) => peer.info.deviceId === kimlik(alici))?.post as Uint8Array;
  let sayi = 0;
  for (const frame of giden.filter(isPostFrame)) {
    const { request } = await openPostRequest([{ peerId: kimlik(gonderen), key }], kimlik(alici), frame).catch(() => ({ request: undefined as PostRequest | undefined }));
    if (request?.type === 'birak' && request.letters.length === 0 && request.digest === undefined) sayi++;
  }
  return sayi;
}

/** Mac kasayı kurar, telefon aynı ağda katılır; ikisi de eşitlenip sakinleşir. */
async function eslesmis() {
  simdi = Math.floor(Date.now() / DISCOVERY_EPOCH_MS) * DISCOVERY_EPOCH_MS + 1_000;
  const hub = new NetworkHub();
  const aglar = { mac: hub.join(), telefon: hub.join() };
  const giden = istekleriKaydet(aglar.mac);
  const uygulama = (network: PeerNetworkService, platform?: 'ios') => {
    const app = new VaultApp(testPlatform({ network, ...(platform && { platform }) }).platform, { now: saat, backupIterations: async () => 1_000, tickMs: 50 });
    acik.push(app);
    return app;
  };
  const mac = uygulama(aglar.mac);
  const telefon = uygulama(aglar.telefon, 'ios');
  await mac.start();
  await mac.createVault('Mac');
  await mac.saveRecord(kayit('GitHub', 'deniz', 's1', 'github.com'));
  await telefon.start();
  await mac.startInvite();
  const davet = mac.getState().pairing;
  if (davet?.role !== 'inviter' || davet.stage !== 'waiting') throw new Error('Davet açılmadı');
  const katilim = telefon.joinWithCode('iPhone', davet.qr);
  await waitFor(() => mac.getState().pairing?.stage === 'confirm');
  mac.confirmPairing(true);
  await katilim;
  // Saat ileri alınınca hareketsizlik kilidi devreye girmesin
  for (const app of [mac, telefon]) await app.updateSettings({ autoLockMinutes: 0 });
  await waitFor(() => [mac, telefon].every((app) => app.getState().devices.length === 2 && konusmuyor(app)), 15_000);
  // Eşleşmenin artığı (anahtar duyurusu, bekleyen mektup, tablo, durum) gitsin: gönderim gerçek zamanda sürer, önce o geçer,
  // sonra yarım dakikalık adımlarda Mac'ten istek çıkmayana dek
  await new Promise((resolve) => setTimeout(resolve, 2_000));
  for (let adim = 0; adim < 8; adim++) {
    const once = giden.length;
    ilerle(30_000);
    await turlarGecsin();
    if (giden.length === once) break;
  }
  // Bağlantı yeniden kurulsun (adımlarda süresi doldu): elle eşitleme iki yönde konuşur
  await mac.syncNow();
  await waitFor(() => kart(mac, telefon)?.connected && kart(telefon, mac)?.connected, 15_000);
  return { hub, aglar, giden, mac, telefon };
}

describe('bağlı: yalnız başarılı yerel ağ alışverişi', () => {
  it('eşitlenen eş bağlı; bir dakika konuşulmazsa düşer (aynı ağda kalır); ilanı yeniden duymak bağlamaz, alışveriş bağlar', { timeout: 60_000 }, async () => {
    const { hub, mac, telefon } = await eslesmis();
    // Mac önde (süresi dolan bağlantı arayüze bildirilir) ama yoklamaz: otomatik eşitleme kapalı; telefon arka planda
    await mac.updateSettings({ autoSync: false });
    mac.onVisible();
    ilerle(59_000);
    await turlarGecsin();
    expect(kart(mac, telefon).connected).toBe(true);

    ilerle(2_000);
    await waitFor(() => !kart(mac, telefon).connected);
    expect(kart(mac, telefon).nearby).toBe(true);
    // Arka plandaki telefonda da düştü (arayüzü görünmüyor: öne gelince yenilenir)
    expect(link(telefon).isConnected(kimlik(mac))).toBe(false);

    // Arka plandaki telefonun ilanını işletim sistemi cevaplamaya devam eder: ilan bağlantı sayılmaz
    hub.reannounce();
    await turlarGecsin();
    expect(kart(mac, telefon).connected).toBe(false);
    expect(kart(mac, telefon).nearby).toBe(true);

    // Elle eşitleme: eş cevap verdi, iki tarafta da bağlı
    await mac.syncNow();
    await waitFor(() => kart(mac, telefon).connected && kart(telefon, mac).connected);
  });
});

describe('yoklama', () => {
  it('öndeyken yarım dakikada bir yoklar; cevap bağlı tutar (yoklanan tarafta da), eşitleme turu açmaz, güvenlik yoklamasının zamanını değiştirmez', { timeout: 60_000 }, async () => {
    const { giden, mac, telefon } = await eslesmis();
    const konusmaMac = baglanti(mac).lastContact.get(kimlik(telefon));
    const konusmaTelefon = baglanti(telefon).lastContact.get(kimlik(mac));
    const once = giden.length;

    mac.onVisible();
    for (let adim = 1; adim <= 4; adim++) {
      ilerle(30_000);
      await waitFor(() => baglanti(mac).liveAt.get(kimlik(telefon)) === simdi);
      expect(kart(mac, telefon).connected).toBe(true);
    }
    // İki dakika geçti: bağlantı yoklamayla sürdü; telefon önde değil ama Mac'in yoklaması ona da ulaştı
    expect(link(telefon).isConnected(kimlik(mac))).toBe(true);
    expect(baglanti(telefon).liveAt.get(kimlik(mac))).toBe(simdi);
    expect(await yoklamalar(giden.slice(once), mac, telefon)).toBeGreaterThanOrEqual(4);
    // Yoklamadan başka istek yok (eşitleme turu açılmadı), konuşma anı değişmedi
    expect(giden.length - once).toBe(await yoklamalar(giden.slice(once), mac, telefon));
    expect(baglanti(mac).lastContact.get(kimlik(telefon))).toBe(konusmaMac);
    expect(baglanti(telefon).lastContact.get(kimlik(mac))).toBe(konusmaTelefon);
  });

  it('arka planda ve kilitliyken yoklamaz', { timeout: 60_000 }, async () => {
    const { giden, mac, telefon } = await eslesmis();
    mac.onVisible();
    ilerle(30_000);
    await waitFor(() => baglanti(mac).liveAt.get(kimlik(telefon)) === simdi);

    mac.onBackground();
    let once = giden.length;
    ilerle(30_000);
    await turlarGecsin();
    expect(giden.length).toBe(once);

    mac.onForeground();
    await waitFor(() => baglanti(mac).liveAt.get(kimlik(telefon)) === simdi);
    mac.lock();
    await waitFor(() => mac.getState().phase === 'locked');
    once = giden.length;
    ilerle(30_000);
    await turlarGecsin();
    expect(await yoklamalar(giden.slice(once), mac, telefon)).toBe(0);
  });

  it('önceki sürüm (4.0.x) de cevaplar: kısa özetsiz birak\'ı mektupları alıp sayısını söyleyerek (anı yok) cevaplar, eş bağlı sayılır', { timeout: 60_000 }, async () => {
    const { mac, telefon } = await eslesmis();
    // Telefon önceki sürüm gibi cevaplar: kısa özetsiz birak, mektupları gelen kutusuna ya da kasaya alır, cevapta yalnız sayı
    const link = baglanti(telefon) as unknown as {
      handlePost(frame: PostFrame): Promise<PostFrame>;
      accept(letters: unknown[], from: string, via: 'lan'): Promise<number>;
      secrets: { peers: Array<{ info: { deviceId: string }; post: Uint8Array }> };
    };
    const asil = link.handlePost.bind(link);
    let eskiCevap = 0;
    link.handlePost = async (frame) => {
      const keys = link.secrets.peers.map((peer) => ({ peerId: peer.info.deviceId, key: peer.post }));
      const { peerId, id, request } = await openPostRequest(keys, kimlik(telefon), frame);
      if (request.type !== 'birak' || request.digest !== undefined) return asil(frame);
      eskiCevap++;
      const key = keys.find((entry) => entry.peerId === peerId)?.key as Uint8Array;
      return sealPostReply(key, id, { type: 'birak', accepted: await link.accept(request.letters, peerId, 'lan') });
    };
    mac.onVisible();
    ilerle(30_000);
    await waitFor(() => baglanti(mac).liveAt.get(kimlik(telefon)) === simdi);
    expect(eskiCevap).toBeGreaterThanOrEqual(1);
    ilerle(45_000);
    await waitFor(() => baglanti(mac).liveAt.get(kimlik(telefon)) === simdi);
    expect(kart(mac, telefon).connected).toBe(true);
  });

  it('cevap gelmezse bağlantı bir dakikada düşer; eş aynı ağda kalır', { timeout: 60_000 }, async () => {
    const { hub, aglar, mac, telefon } = await eslesmis();
    mac.onVisible();
    ilerle(30_000);
    await waitFor(() => baglanti(mac).liveAt.get(kimlik(telefon)) === simdi);
    const son = simdi;

    // Telefon cevap vermiyor (Wi-Fi güç tasarrufu, arka plandaki uygulama); ilanı duruyor
    hub.unanswered.add(aglar.telefon.address);
    ilerle(30_000);
    await turlarGecsin();
    expect(kart(mac, telefon).connected).toBe(true);
    ilerle(30_000);
    await turlarGecsin();
    expect(simdi - son).toBe(60_000);
    expect(kart(mac, telefon).connected).toBe(true);
    ilerle(1_000);
    await waitFor(() => !kart(mac, telefon).connected);
    expect(kart(mac, telefon).nearby).toBe(true);
    expect(baglanti(mac).liveAt.get(kimlik(telefon))).toBe(son);
  });
});

describe('iki cihaz (kullanıcı, 26 Aralık 2026: "aynı ağda ama arka planda kalabiliyor")', () => {
  it('telefon arka plana geçip cevap vermeyi bırakınca Mac\'te bir dakika içinde "Bağlı" düşer; öne gelince yoklamayla geri gelir', { timeout: 60_000 }, async () => {
    const { hub, aglar, mac, telefon } = await eslesmis();
    mac.onVisible();
    telefon.onVisible();
    ilerle(30_000);
    await waitFor(() => kart(mac, telefon).connected && kart(telefon, mac).connected && baglanti(mac).liveAt.get(kimlik(telefon)) === simdi);

    // Telefon arka planda: uygulaması askıda, ne cevap verir ne istek yollar; ilanını işletim sistemi cevaplamaya devam eder
    telefon.onBackground();
    hub.unanswered.add(aglar.telefon.address);
    const exchange = aglar.telefon.exchange;
    aglar.telefon.exchange = () => Promise.reject(new Error('Uygulama askıda.'));
    const gitti = simdi;
    for (let gecen = 0; gecen < 60_000; gecen += 15_000) {
      ilerle(15_000);
      await turlarGecsin();
    }
    ilerle(1_000);
    await waitFor(() => !kart(mac, telefon).connected);
    expect(simdi - gitti).toBeLessThanOrEqual(61_000);
    expect(kart(mac, telefon).nearby).toBe(true);

    // Öne geldi: hemen yoklar, iki tarafta da bağlı
    hub.unanswered.delete(aglar.telefon.address);
    aglar.telefon.exchange = exchange;
    telefon.onForeground();
    await waitFor(() => kart(mac, telefon).connected && kart(telefon, mac).connected);
  });
});

describe('eskiyen adres (canlı deneme, 27 Aralık 2026: iPhone\'un Wi-Fi\'ı kapalıyken Mac yeniden kuruldu)', () => {
  it('eş yeni adreste yeniden başladı, bu cihazın taraması duymadı: cevapsız yoklama taramayı yeniler, eş yeni adresiyle yine bağlı', { timeout: 60_000 }, async () => {
    const { hub, aglar, mac, telefon } = await eslesmis();
    // Telefon önde ve yokluyor; Mac arka planda, yoklamaz
    telefon.onVisible();
    ilerle(30_000);
    await waitFor(() => baglanti(telefon).liveAt.get(kimlik(mac)) === simdi);

    // Telefonun taraması ilan değişikliklerini kaçırdı (Wi-Fi kapanıp açıldı); bu arada Mac'in uygulaması yeniden başladı ve
    // yeni adreste dinliyor. Telefonun bildiği adres artık cevap vermez
    hub.stall(aglar.telefon.address);
    const eski = aglar.mac.address;
    const yeni = hub.restart(eski);
    expect(aglar.mac.address).toBe(yeni);
    // Telefonun Mac'e ulaşan istekleri (Mac'in telefona ulaşması telefonda da "bağlı" gösterir: ölçü telefonun kendi isteği)
    const ulasan: string[] = [];
    const exchange = aglar.telefon.exchange.bind(aglar.telefon);
    aglar.telefon.exchange = async (endpoint, message) => {
      const reply = await exchange(endpoint, message);
      ulasan.push(endpoint.address);
      return reply;
    };

    // Yoklama eski adrese gider, cevapsız kalır; birkaç yoklama aralığında telefon Mac'e yeni adresinden ulaşır, ikisi de bağlı
    for (let adim = 0; adim < 4 && !ulasan.includes(yeni); adim++) {
      ilerle(15_000);
      await turlarGecsin();
    }
    expect(ulasan).toContain(yeni);
    await waitFor(() => link(telefon).isConnected(kimlik(mac)) && link(mac).isConnected(kimlik(telefon)));
  });

  it('ilan tanınırken kaybolursa (bulundu, hemen ardından kayboldu) geç biten tanıma eşi geri getirmez: eş dönünce ilanıyla yine bulunur', { timeout: 60_000 }, async () => {
    const { hub, aglar, mac, telefon } = await eslesmis();
    // Telefon kendisi eşitlemez (Mac'e ulaşıp onu yakına geri getirmesin): dönüşünü Mac yalnız ilanından öğrenir
    await telefon.updateSettings({ autoSync: false });
    // Mac'te ilanı tanımak (keşif anahtarlarıyla çözmek) biraz sürer
    const kesif = (link(mac) as unknown as { discovery: { identify(txt: Record<string, string>): Promise<unknown> } }).discovery;
    const identify = kesif.identify.bind(kesif);
    kesif.identify = async (txt) => {
      const peer = await identify(txt);
      await new Promise((resolve) => setTimeout(resolve, 50));
      return peer;
    };
    // Telefonun ilanı yeniden duyulur, tanınırken telefon ağdan çıkar
    hub.reannounce();
    hub.leave(aglar.telefon.address);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(link(mac).isNearby(kimlik(telefon))).toBe(false);
    // Telefon döner, aynı ilanla: Mac onu düşenlerde tutmadığı için yeni bulunmuş sayar
    hub.arrive(aglar.telefon.address);
    await waitFor(() => link(mac).isNearby(kimlik(telefon)), 2_000);
  });

  it('yenilenen tarama, düşen eşin önbellekte kalan aynı ilanını yeniden bildirir: uyuyan tabletin yeniden deneme aralığı sıfırlanmaz, hemen denenmez', { timeout: 60_000 }, async () => {
    const { hub, aglar, mac, telefon } = await eslesmis();
    const tabletAgi = hub.join();
    const tablet = new VaultApp(testPlatform({ network: tabletAgi, platform: 'ios' }).platform, { now: saat, backupIterations: async () => 1_000, tickMs: 50 });
    acik.push(tablet);
    await tablet.start();
    await mac.startInvite();
    const davet = mac.getState().pairing;
    if (davet?.role !== 'inviter' || davet.stage !== 'waiting') throw new Error('Davet açılmadı');
    const katilim = tablet.joinWithCode('iPad', davet.qr);
    await waitFor(() => mac.getState().pairing?.stage === 'confirm');
    mac.confirmPairing(true);
    await katilim;
    await tablet.updateSettings({ autoLockMinutes: 0 });
    // Telefon tableti tanıyıp aynı ağda görsün (ilanı onu tanımadan duyduysa yeniden duyması gerekir)
    let bakis = 0;
    await waitFor(() => {
      if (kart(telefon, tablet)?.nearby) return true;
      if (bakis++ % 20 === 0) hub.reannounce();
      return false;
    }, 15_000);
    telefon.onVisible();

    // Tablet uyudu: ne cevap verir ne istek yollar, ilanı önbelleklerde kalır. Telefon ona ulaşamaz, düşürür (yeniden deneme 30 sn sonra)
    hub.unanswered.add(tabletAgi.address);
    tabletAgi.exchange = () => Promise.reject(new Error('Uyuyor.'));
    await telefon.syncNow();
    await waitFor(() => !kart(telefon, tablet).nearby);
    const tabletDenemeleri: number[] = [];
    const taramalar: number[] = [];
    const exchange = aglar.telefon.exchange.bind(aglar.telefon);
    aglar.telefon.exchange = (endpoint, message) => {
      if (endpoint.address === tabletAgi.address) tabletDenemeleri.push(simdi);
      return exchange(endpoint, message);
    };
    const browse = aglar.telefon.browse.bind(aglar.telefon);
    aglar.telefon.browse = (onFound, onLost) => {
      taramalar.push(simdi);
      return browse(onFound, onLost);
    };

    // Mac telefonun yoklamasına cevap vermez (arka plan): tarama yenilenir, tabletin aynı ilanı yeniden bildirilir
    hub.unanswered.add(aglar.mac.address);
    ilerle(16_000);
    await waitFor(() => taramalar.length > 0);
    await turlarGecsin();
    // Tabletin aralığı dolmadı (30 sn): denenmez, yakında sayılmaz
    expect(tabletDenemeleri).toEqual([]);
    expect(kart(telefon, tablet).nearby).toBe(false);
  });
});
