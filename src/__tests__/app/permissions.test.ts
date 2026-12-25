// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { connectPermissions, PermissionDeps, PermissionMonitor } from '../../app/permissions';
import { VaultApp } from '../../app/VaultApp';
import type { ApprovedBrowser, AutofillService, BrowserAutofill } from '../../services/autofill/AutofillService';
import { NoCloudPostService } from '../../services/cloudPost/cloudPostServiceFactory';
import type { PeerNetworkService } from '../../services/peerNetwork/PeerNetworkService';
import type { PermissionKind, PermissionService, PermissionStatus, SettingsPage } from '../../services/permissions/PermissionService';
import type { VisibilityService } from '../../services/visibility/VisibilityService';
import { kayit, MemoryCloud, MemoryDrive, NetworkHub, testPlatform, waitFor } from './appTestHelpers';

const acik: VaultApp[] = [];
const izleyiciler: PermissionMonitor[] = [];

afterEach(async () => {
  izleyiciler.splice(0).forEach((monitor) => monitor.stop());
  await Promise.all(
    acik.splice(0).map(async (app) => {
      app.lock();
      if (app.getState().phase === 'locked') await app.updateSettings({ autoSync: false });
    })
  );
});

class SahteIzinler implements PermissionService {
  readonly istenen: PermissionKind[] = [];
  readonly acilan: SettingsPage[] = [];

  constructor(
    readonly kinds: readonly PermissionKind[],
    readonly pages: readonly SettingsPage[],
    readonly durumlar: Partial<Record<PermissionKind, PermissionStatus>> = {}
  ) {}

  async status(kind: PermissionKind): Promise<PermissionStatus> {
    return this.durumlar[kind] ?? { state: 'granted' };
  }

  /** Sorulmadıysa kullanıcı izin verir; sorulduysa ayarı açılır, durum değişmez. */
  async request(kind: PermissionKind): Promise<PermissionStatus> {
    this.istenen.push(kind);
    if (this.durumlar[kind]?.state === 'notDetermined') this.durumlar[kind] = { state: 'granted' };
    return this.status(kind);
  }

  async openSettings(page: SettingsPage): Promise<void> {
    this.acilan.push(page);
  }
}

function sahteDoldurma(enabled: boolean, tarayicilar: BrowserAutofill[] = [], guvenilenler: ApprovedBrowser[] = []) {
  const handlers = new Set<() => void>();
  const kayit = { enabled, acilanAyar: 0, actirma: 0, tarayicilar, acilanTarayici: [] as string[], guvenilenler, geriAlinan: [] as string[] };
  const service: AutofillService = {
    supported: true,
    status: async () => ({ enabled: kayit.enabled }),
    updateIdentities: async () => kayit.enabled,
    requestEnable: async () => {
      kayit.actirma++;
      kayit.enabled = true;
      return true;
    },
    openSettings: async () => {
      kayit.acilanAyar++;
    },
    onEnabled: (handler) => {
      handlers.add(handler);
      return () => handlers.delete(handler);
    },
    browsers: async () => kayit.tarayicilar.map((tarayici) => ({ ...tarayici })),
    openBrowserSettings: async (id) => {
      kayit.acilanTarayici.push(id);
    },
    approvedBrowsers: async () => kayit.guvenilenler.map((tarayici) => ({ ...tarayici })),
    revokeBrowser: async (id) => {
      kayit.geriAlinan.push(id);
      kayit.guvenilenler = kayit.guvenilenler.filter((tarayici) => tarayici.id !== id);
    },
  };
  return { service, kayit };
}

function sahteGorunurluk() {
  const handlers = new Set<() => void>();
  const service: VisibilityService = {
    isVisible: async () => true,
    onVisible: (handler) => {
      handlers.add(handler);
      return () => handlers.delete(handler);
    },
  };
  return { service, oneGel: () => handlers.forEach((handler) => handler()) };
}

function izle(app: VaultApp, deps: Partial<PermissionDeps> & Pick<PermissionDeps, 'ui' | 'network'>) {
  const gorunurluk = sahteGorunurluk();
  const monitor = connectPermissions(app, {
    cloudPost: new NoCloudPostService(),
    permissions: new SahteIzinler([], []),
    autofill: { ...sahteDoldurma(false).service, supported: false },
    visibility: gorunurluk.service,
    ...deps,
  });
  izleyiciler.push(monitor);
  return { monitor, oneGel: gorunurluk.oneGel };
}

const satir = (monitor: PermissionMonitor, id: string) => monitor.getState().items.find((item) => item.id === id);

/** Aynı ağdaki ve aynı iCloud hesabındaki eşleşmiş Mac ve telefon. */
async function eslesmis() {
  const hub = new NetworkHub();
  const bulut = new MemoryCloud();
  const mac = testPlatform({ network: hub.join(), cloud: bulut.join() });
  const telefon = testPlatform({ network: hub.join(), cloud: bulut.join() });
  const a = new VaultApp(mac.platform);
  const b = new VaultApp(telefon.platform);
  acik.push(a, b);
  await a.start();
  await a.createVault('MacBook');
  await a.startInvite();
  const davet = a.getState().pairing;
  if (davet?.role !== 'inviter' || davet.stage !== 'waiting') throw new Error('Davet açılmadı');
  await b.start();
  const katilim = b.joinWithCode('iPhone', davet.qr);
  await waitFor(() => a.getState().pairing?.stage === 'confirm');
  a.confirmPairing(true);
  await katilim;
  await waitFor(() => !a.getState().devices.some((device) => device.syncing) && !b.getState().devices.some((device) => device.syncing));
  return { hub, bulut, mac, a, b, telefonId: b.getState().self?.deviceId as string };
}

describe('İzinler - yerel ağ', () => {
  it('Mac: eş varken yerel ağ izni yoksa eşitlemeyi durduran izin sayılmalı; satırı Yerel Ağ ayarını açmalı; izin açılınca uyarı kalkmalı', async () => {
    const { hub, mac, a } = await eslesmis();
    const izinler = new SahteIzinler([], ['localNetwork', 'icloud']);
    hub.setAccess('denied');
    const { monitor } = izle(a, { ui: 'macos', network: mac.platform.network, permissions: izinler });
    await monitor.refresh();

    expect(satir(monitor, 'localNetwork')).toMatchObject({ status: 'denied', blocking: true, action: 'settings' });
    expect(monitor.getState().blocking).toBe(1);
    await monitor.open('localNetwork');
    expect(izinler.acilan).toEqual(['localNetwork']);

    // Kullanıcı Sistem Ayarları'nda açtı: ağ katmanı taramadan öğrenip bildirir, uygulama yeniden başlatılmaz
    hub.setAccess('granted');
    expect(satir(monitor, 'localNetwork')).toMatchObject({ status: 'granted', blocking: false, action: undefined });
    expect(monitor.getState().blocking).toBe(0);
  }, 15_000);

  it('eş yokken ya da aynı ağda otomatik eşitleme kapalıyken kapalı izin görünmeli ama eşitlemeyi durduran sayılmamalı', async () => {
    const hub = new NetworkHub();
    const tek = testPlatform({ network: hub.join() });
    const app = new VaultApp(tek.platform);
    acik.push(app);
    await app.start();
    await app.createVault('MacBook');
    hub.setAccess('denied');
    const { monitor } = izle(app, { ui: 'macos', network: tek.platform.network });
    await monitor.refresh();
    expect(satir(monitor, 'localNetwork')).toMatchObject({ status: 'denied', blocking: false });

    const { mac, a } = await eslesmis();
    await a.updateSettings({ autoSync: false });
    const ikinci = izle(a, { ui: 'macos', network: { ...mac.platform.network, localNetworkAccess: async () => 'denied' } });
    await ikinci.monitor.refresh();
    expect(satir(ikinci.monitor, 'localNetwork')).toMatchObject({ status: 'denied', blocking: false });
  }, 15_000);

  it('uygulama öne gelince durumlar yeniden sorulmalı; yerel ağ izni yoksa tarama beklemeden yeniden denenmeli', async () => {
    const hub = new NetworkHub();
    const tek = testPlatform({ network: hub.join() });
    const app = new VaultApp(tek.platform);
    acik.push(app);
    await app.start();
    await app.createVault('iPhone');
    hub.setAccess('denied');
    let yenilenen = 0;
    const network: PeerNetworkService = { ...tek.platform.network, recheckLocalNetwork: async () => void yenilenen++ };
    const izinler = new SahteIzinler(['camera'], ['localNetwork', 'camera', 'app'], { camera: { state: 'denied' } });
    const { monitor, oneGel } = izle(app, { ui: 'ios', network, permissions: izinler });
    await monitor.refresh();
    expect(satir(monitor, 'camera')?.status).toBe('denied');

    // Kullanıcı Ayarlar'da kamerayı açıp döndü
    izinler.durumlar.camera = { state: 'granted' };
    const once = yenilenen;
    oneGel();
    await waitFor(() => satir(monitor, 'camera')?.status === 'granted');
    expect(yenilenen).toBeGreaterThan(once);
  });

  it('Windows ve Linux\'ta yerel ağ satırı olmamalı (uygulamaya böyle bir izin yok)', async () => {
    const hub = new NetworkHub();
    const tek = testPlatform({ network: hub.join() });
    const app = new VaultApp(tek.platform);
    acik.push(app);
    await app.start();
    await app.createVault('PC');
    const { monitor } = izle(app, { ui: 'windows', network: tek.platform.network });
    await monitor.refresh();
    expect(satir(monitor, 'localNetwork')).toBeUndefined();
  });
});

/**
 * Karşılama ekranında, gizlilik onayından önce uygulama yüklü uygulamalara bakmaz; kilitliyken de İzinler görünmez
 * (AppGallery'nin gizlilik etiketi, magaza/appgallery.md). Yerel ağ izni yine izlenir: eşleşme ve kilitliyken posta ona bakar.
 */
describe('İzinler - kasa açık değilken', () => {
  it('Android: kurulumda ve kilitliyken yüklü tarayıcılar ve izinler sorulmamalı; kasa açılınca sorulmalı', async () => {
    const hub = new NetworkHub();
    const tek = testPlatform({ network: hub.join() });
    const app = new VaultApp(tek.platform);
    acik.push(app);
    await app.start();
    expect(app.getState().phase).toBe('setup');
    const sorulan: string[] = [];
    const izinler = new SahteIzinler(['camera', 'backgroundRefresh'], ['camera', 'app']);
    const durum = izinler.status.bind(izinler);
    izinler.status = async (kind) => {
      sorulan.push(kind);
      return durum(kind);
    };
    const doldurma = sahteDoldurma(false, [{ id: 'com.android.chrome', name: 'Chrome', enabled: false }]);
    const autofill: AutofillService = {
      ...doldurma.service,
      browsers: async () => {
        sorulan.push('tarayicilar');
        return doldurma.service.browsers();
      },
    };
    const { monitor, oneGel } = izle(app, { ui: 'android', network: tek.platform.network, permissions: izinler, autofill });

    // Karşılama ekranı: öne gelmek de elle yenilemek de bir şey sormaz
    oneGel();
    await monitor.refresh();
    expect(sorulan).toEqual([]);
    expect(satir(monitor, 'browserAutofill')).toBeUndefined();

    await app.createVault('Telefon');
    await waitFor(() => satir(monitor, 'browserAutofill') !== undefined);
    expect(sorulan).toEqual(expect.arrayContaining(['camera', 'backgroundRefresh', 'tarayicilar']));

    app.lock();
    sorulan.length = 0;
    oneGel();
    await monitor.refresh();
    expect(sorulan).toEqual([]);
  });

  it('iPhone: kurulumda da öne gelince yerel ağ izni sorulmalı, izin yoksa tarama beklemeden yeniden denenmeli', async () => {
    const hub = new NetworkHub();
    const tek = testPlatform({ network: hub.join() });
    const app = new VaultApp(tek.platform);
    acik.push(app);
    await app.start();
    hub.setAccess('denied');
    let yenilenen = 0;
    const network: PeerNetworkService = { ...tek.platform.network, recheckLocalNetwork: async () => void yenilenen++ };
    const { oneGel } = izle(app, { ui: 'ios', network });
    oneGel();
    await waitFor(() => yenilenen > 0);
    expect(app.getState().phase).toBe('setup');
  });
});

describe('İzinler - iCloud', () => {
  it('depolama alanı doluyken iCloud eşitlemeyi durduran sayılmalı ve satırı iCloud ayarını açmalı; ayar kapalıysa kullanılmıyor görünmeli', async () => {
    const { bulut, mac, a, b } = await eslesmis();
    const izinler = new SahteIzinler([], ['localNetwork', 'icloud']);
    const { monitor } = izle(a, { ui: 'macos', network: mac.platform.network, cloudPost: mac.platform.cloudPost, permissions: izinler });
    await monitor.refresh();
    expect(satir(monitor, 'icloud')).toMatchObject({ status: 'granted', blocking: false });

    // Telefon başka ağda: mektup iCloud'a bırakılmak ister, iCloud reddeder
    b.lock();
    await b.updateSettings({ autoSync: false });
    bulut.full = true;
    await a.saveRecord(kayit('Slack', 'deniz-is', 's2', 'slack.com'));
    await waitFor(() => satir(monitor, 'icloud')?.status === 'full');
    expect(satir(monitor, 'icloud')).toMatchObject({ blocking: true, action: 'settings' });
    await monitor.open('icloud');
    expect(izinler.acilan).toEqual(['icloud']);

    await a.updateSettings({ icloudSync: false });
    expect(satir(monitor, 'icloud')).toMatchObject({ status: 'off', blocking: false, action: undefined });
  }, 15_000);

  it('iCloud\'a giriş yapılmamışsa satırda görünmeli', async () => {
    const bulut = new MemoryCloud();
    bulut.account = 'noAccount';
    const hub = new NetworkHub();
    const tek = testPlatform({ network: hub.join(), cloud: bulut.join() });
    const app = new VaultApp(tek.platform);
    acik.push(app);
    await app.start();
    await app.createVault('MacBook');
    const { monitor } = izle(app, { ui: 'macos', network: tek.platform.network, cloudPost: tek.platform.cloudPost });
    await monitor.refresh();
    expect(satir(monitor, 'icloud')?.status).toBe('noAccount');
  });
});

describe('İzinler - Google Drive (isteğe bağlı)', () => {
  it('kapalıyken satır olmamalı; bağlantı kopunca eşitlemeyi durduran sayılmalı, satırı yeniden bağlamalı', async () => {
    const hub = new NetworkHub();
    const drive = new MemoryDrive();
    const tek = testPlatform({ network: hub.join(), drive: drive.join(), platform: 'android' });
    const app = new VaultApp(tek.platform);
    acik.push(app);
    await app.start();
    await app.createVault('Tablet');
    const { monitor } = izle(app, { ui: 'android', network: tek.platform.network });
    await monitor.refresh();
    expect(satir(monitor, 'drive')).toBeUndefined();

    await app.connectDrive();
    expect(satir(monitor, 'drive')).toMatchObject({ status: 'granted', blocking: false, detail: 'deniz@gmail.com' });

    drive.revoked = true;
    app.onForeground();
    await waitFor(() => satir(monitor, 'drive')?.status === 'noAccount');
    expect(satir(monitor, 'drive')).toMatchObject({ action: 'request' });

    await monitor.open('drive');
    expect(satir(monitor, 'drive')).toMatchObject({ status: 'granted', action: undefined });
  });
});

describe('İzinler - kamera, Face ID, arka planda yenileme ve otomatik doldurma', () => {
  async function tekCihaz() {
    const hub = new NetworkHub();
    const tek = testPlatform({ network: hub.join() });
    const app = new VaultApp(tek.platform);
    acik.push(app);
    await app.start();
    await app.createVault('iPhone');
    return { app, network: tek.platform.network };
  }

  it('kamera sorulmadıysa satırı sistem penceresiyle sormalı; izin verilince satır açık görünmeli', async () => {
    const { app, network } = await tekCihaz();
    const izinler = new SahteIzinler(['camera'], ['camera'], { camera: { state: 'notDetermined' } });
    const { monitor } = izle(app, { ui: 'macos', network, permissions: izinler });
    await monitor.refresh();
    expect(satir(monitor, 'camera')).toMatchObject({ status: 'notDetermined', action: 'request', blocking: false });

    await monitor.open('camera');
    expect(izinler.istenen).toEqual(['camera']);
    expect(satir(monitor, 'camera')).toMatchObject({ status: 'granted', action: undefined });
  });

  it('iPhone: Face ID uygulamaya kapatılmışsa satırı ayarları açmalı; Face ID olmayan cihazda satır görünmemeli', async () => {
    const { app, network } = await tekCihaz();
    const izinler = new SahteIzinler(['camera', 'biometry', 'backgroundRefresh'], ['localNetwork', 'camera', 'app'], {
      biometry: { state: 'denied', biometry: 'face' },
      backgroundRefresh: { state: 'denied' },
    });
    const { monitor } = izle(app, { ui: 'ios', network, permissions: izinler });
    await monitor.refresh();
    expect(satir(monitor, 'biometry')).toMatchObject({ status: 'denied', biometry: 'face', action: 'request', blocking: false });
    expect(satir(monitor, 'backgroundRefresh')).toMatchObject({ status: 'denied', action: 'request', blocking: false });
    await monitor.open('biometry');
    expect(izinler.istenen).toEqual(['biometry']);

    izinler.durumlar.biometry = { state: 'unavailable' };
    await monitor.refresh();
    expect(satir(monitor, 'biometry')).toBeUndefined();
  });

  it('otomatik doldurma kapalıyken satırı açtırmalı, açıkken sistemin ayarını göstermeli', async () => {
    const { app, network } = await tekCihaz();
    const doldurma = sahteDoldurma(false);
    const { monitor } = izle(app, { ui: 'ios', network, autofill: doldurma.service });
    await monitor.refresh();
    expect(satir(monitor, 'autofill')).toMatchObject({ status: 'denied', action: 'request' });

    await monitor.open('autofill');
    expect(doldurma.kayit.actirma).toBe(1);
    expect(satir(monitor, 'autofill')).toMatchObject({ status: 'granted', action: 'settings' });
    await monitor.open('autofill');
    expect(doldurma.kayit.acilanAyar).toBe(1);
  });

  it('Android: otomatik başlatma satırı dokununca açılacak sayfayı taşımalı (Xiaomi\'de Güvenlik\'in listesi)', async () => {
    // HyperOS 3'te uygulama bilgisinde anahtar yok; metin açılan sayfaya göre seçilir (SettingsScreen › permissionHint)
    const { app, network } = await tekCihaz();
    const izinler = new SahteIzinler(['autostart'], ['app'], { autostart: { state: 'denied', opens: 'autostartList' } });
    const { monitor } = izle(app, { ui: 'android', network, permissions: izinler });
    await monitor.refresh();
    expect(satir(monitor, 'autostart')).toMatchObject({ status: 'denied', action: 'request', opens: 'autostartList' });
  });

  it('Android: pil kısıtlıysa ve Xiaomi\'de otomatik başlatma kapalıysa satırlar uygulama bilgisini açmalı; açılınca düzelmeli', async () => {
    const { app, network } = await tekCihaz();
    const izinler = new SahteIzinler(['backgroundRefresh', 'autostart'], ['app'], {
      backgroundRefresh: { state: 'restricted' },
      autostart: { state: 'denied' },
    });
    const { monitor, oneGel } = izle(app, { ui: 'android', network, permissions: izinler });
    // Sorulmadan önce otomatik başlatma satırı yok: Xiaomi dışındaki cihazda bir an bile görünmesin
    expect(satir(monitor, 'autostart')).toBeUndefined();
    await monitor.refresh();
    expect(satir(monitor, 'backgroundRefresh')).toMatchObject({ status: 'restricted', action: 'request', blocking: false });
    expect(satir(monitor, 'autostart')).toMatchObject({ status: 'denied', action: 'request', blocking: false });

    await monitor.open('autostart');
    expect(izinler.istenen).toEqual(['autostart']);
    // Kullanıcı uygulama bilgisinde ikisini de açıp uygulamaya döndü
    izinler.durumlar.autostart = { state: 'granted' };
    izinler.durumlar.backgroundRefresh = { state: 'granted' };
    oneGel();
    await waitFor(() => satir(monitor, 'autostart')?.status === 'granted');
    expect(satir(monitor, 'autostart')).toMatchObject({ action: undefined });
    expect(satir(monitor, 'backgroundRefresh')).toMatchObject({ status: 'granted', action: undefined });
  });

  it("Android: Chrome doldurmayı kendisi yapıyorsa satırı Chrome'un ayarını açmalı; durumunu bildirmeyen tarayıcı da listelenmeli", async () => {
    const { app, network } = await tekCihaz();
    const doldurma = sahteDoldurma(true, [
      { id: 'com.android.chrome', name: 'Chrome', enabled: false },
      { id: 'com.brave.browser', name: 'Brave' },
    ]);
    const { monitor, oneGel } = izle(app, { ui: 'android', network, autofill: doldurma.service });
    await monitor.refresh();
    const tarayicilar = () => monitor.getState().items.filter((item) => item.id === 'browserAutofill');
    expect(tarayicilar()).toEqual([
      { id: 'browserAutofill', status: 'denied', blocking: false, action: 'settings', detail: 'Chrome', target: 'com.android.chrome' },
      { id: 'browserAutofill', status: 'unknown', blocking: false, action: 'settings', detail: 'Brave', target: 'com.brave.browser' },
    ]);
    // Eşitlemeyi durdurmaz: menüde işaret çıkmaz
    expect(monitor.getState().blocking).toBe(0);
    // Sistemin hizmeti satırından sonra gelir
    const sira = monitor.getState().items.map((item) => item.id);
    expect(sira.indexOf('browserAutofill')).toBe(sira.indexOf('autofill') + 1);

    await monitor.open('browserAutofill', 'com.android.chrome');
    expect(doldurma.kayit.acilanTarayici).toEqual(['com.android.chrome']);
    // Kullanıcı Chrome'da "Başka bir hizmet kullanarak otomatik doldur"u seçip uygulamaya döndü
    doldurma.kayit.tarayicilar[0].enabled = true;
    oneGel();
    await waitFor(() => tarayicilar()[0]?.status === 'granted');
  });

  it('Android: kullanıcının güvendiği tarayıcılar satır olarak görünmeli; satır güveni geri almalı, satır kalkmalı (H22)', async () => {
    const { app, network } = await tekCihaz();
    const doldurma = sahteDoldurma(true, [], [
      { id: 'com.chrome.beta', name: 'Chrome Beta' },
      { id: 'org.mozilla.fenix', name: 'Firefox Nightly' },
    ]);
    const { monitor } = izle(app, { ui: 'android', network, autofill: doldurma.service });
    await monitor.refresh();
    const guvenilenler = () => monitor.getState().items.filter((item) => item.id === 'trustedBrowser');
    expect(guvenilenler()).toEqual([
      { id: 'trustedBrowser', status: 'granted', blocking: false, action: 'request', detail: 'Chrome Beta', target: 'com.chrome.beta' },
      { id: 'trustedBrowser', status: 'granted', blocking: false, action: 'request', detail: 'Firefox Nightly', target: 'org.mozilla.fenix' },
    ]);
    expect(monitor.getState().blocking).toBe(0);

    await monitor.open('trustedBrowser', 'com.chrome.beta');
    expect(doldurma.kayit.geriAlinan).toEqual(['com.chrome.beta']);
    expect(guvenilenler().map((item) => item.target)).toEqual(['org.mozilla.fenix']);
    // Hedefsiz dokunma bir şey geri almaz
    await monitor.open('trustedBrowser');
    expect(doldurma.kayit.geriAlinan).toEqual(['com.chrome.beta']);
  });

  it('güvenilen tarayıcı listesi okunamazsa geri alınan satır yine kalkmalı; güvenilen yoksa satır olmamalı', async () => {
    const { app, network } = await tekCihaz();
    const doldurma = sahteDoldurma(true, [], [{ id: 'com.chrome.beta', name: 'Chrome Beta' }]);
    const { monitor } = izle(app, { ui: 'android', network, autofill: doldurma.service });
    await monitor.refresh();
    doldurma.service.approvedBrowsers = async () => {
      throw new Error('okunamadı');
    };

    await monitor.open('trustedBrowser', 'com.chrome.beta');
    expect(satir(monitor, 'trustedBrowser')).toBeUndefined();

    const bos = izle(app, { ui: 'android', network, autofill: sahteDoldurma(true).service });
    await bos.monitor.refresh();
    expect(satir(bos.monitor, 'trustedBrowser')).toBeUndefined();
  });

  it('kendi otomatik doldurma ayarı olan tarayıcı yoksa (iPhone, Mac) tarayıcı satırı olmamalı', async () => {
    const { app, network } = await tekCihaz();
    const { monitor } = izle(app, { ui: 'ios', network, autofill: sahteDoldurma(true).service });
    await monitor.refresh();
    expect(satir(monitor, 'autofill')).toBeDefined();
    expect(satir(monitor, 'browserAutofill')).toBeUndefined();
  });

  it('Android: varsayılan pil optimizasyonu uyarı değil bilgi olmalı; satır açılacak sayfayı taşımalı, arka plan kapalıysa uyarı kalmalı', async () => {
    const { app, network } = await tekCihaz();
    const izinler = new SahteIzinler(['backgroundRefresh'], ['app'], { backgroundRefresh: { state: 'restricted', opens: 'batterySaver' } });
    const { monitor, oneGel } = izle(app, { ui: 'android', network, permissions: izinler });
    await monitor.refresh();
    // Neredeyse her uygulamanın varsayılanı: iş ertelenir ama çalışır
    expect(satir(monitor, 'backgroundRefresh')).toMatchObject({ status: 'restricted', tone: 'info', opens: 'batterySaver', action: 'request', blocking: false });

    await monitor.open('backgroundRefresh');
    expect(izinler.istenen).toEqual(['backgroundRefresh']);

    // Kullanıcı arka plan etkinliğini tamamen kısıtladı: iş hiç çalışmaz, uyarı rengi kalır
    izinler.durumlar.backgroundRefresh = { state: 'denied', opens: 'appBattery' };
    oneGel();
    await waitFor(() => satir(monitor, 'backgroundRefresh')?.status === 'denied');
    expect(satir(monitor, 'backgroundRefresh')).toMatchObject({ opens: 'appBattery', action: 'request' });
    expect(satir(monitor, 'backgroundRefresh')?.tone).toBeUndefined();

    // Dokununca dönen yeni durum da sayfayı taşır
    izinler.durumlar.backgroundRefresh = { state: 'restricted', opens: 'appLaunch' };
    await monitor.open('backgroundRefresh');
    expect(satir(monitor, 'backgroundRefresh')).toMatchObject({ status: 'restricted', tone: 'info', opens: 'appLaunch' });
  });

  it('Android: Xiaomi dışında otomatik başlatma satırı olmamalı; durumu okunamazsa satır yine görünmeli', async () => {
    const { app, network } = await tekCihaz();
    const izinler = new SahteIzinler(['backgroundRefresh', 'autostart'], ['app'], { autostart: { state: 'unavailable' } });
    const { monitor } = izle(app, { ui: 'android', network, permissions: izinler });
    await monitor.refresh();
    expect(satir(monitor, 'autostart')).toBeUndefined();

    izinler.status = async (kind) => {
      if (kind === 'autostart') throw new Error('okunamadı');
      return { state: 'granted' };
    };
    await monitor.refresh();
    expect(satir(monitor, 'autostart')).toMatchObject({ status: 'unknown', action: 'request' });
  });

  it('iPhone: arka planda yenileme kısıtlıysa (Düşük Güç Modu) satır bir şey açmamalı', async () => {
    const { app, network } = await tekCihaz();
    const izinler = new SahteIzinler(['backgroundRefresh'], ['app'], { backgroundRefresh: { state: 'restricted' } });
    const { monitor } = izle(app, { ui: 'ios', network, permissions: izinler });
    await monitor.refresh();

    expect(satir(monitor, 'backgroundRefresh')).toMatchObject({ status: 'restricted', action: undefined });
    expect(satir(monitor, 'backgroundRefresh')?.tone).toBeUndefined();
  });
});

describe('İzinler - güvenlik duvarı (masaüstü)', () => {
  async function bilgisayar() {
    const hub = new NetworkHub();
    const tek = testPlatform({ network: hub.join() });
    const app = new VaultApp(tek.platform);
    acik.push(app);
    await app.start();
    await app.createVault('PC');
    return { app, network: tek.platform.network };
  }

  it('Windows: engelliyse satır kuralı yazdırmalı (eşitlemeyi durduran sayılmaz); yazılınca izin veriyor görünmeli', async () => {
    const { app, network } = await bilgisayar();
    const izinler = new SahteIzinler(['firewall'], ['firewall'], { firewall: { state: 'denied', firewall: { reason: 'app', canAllow: true } } });
    const { monitor } = izle(app, { ui: 'windows', network, permissions: izinler });
    await monitor.refresh();
    expect(satir(monitor, 'firewall')).toMatchObject({ status: 'denied', blocking: false, action: 'request', firewall: { reason: 'app', canAllow: true } });
    expect(monitor.getState().blocking).toBe(0);

    // Kullanıcı Windows'un yönetici onayını verdi: platform kuralı yazar ve yeni durumu döner
    izinler.durumlar.firewall = { state: 'granted' };
    await monitor.open('firewall');
    expect(izinler.istenen).toEqual(['firewall']);
    expect(satir(monitor, 'firewall')).toMatchObject({ status: 'granted', action: undefined });
  });

  it('başka bir program ya da kurum politikası yönetiyorsa satır bir şey açmamalı; durum okunamazsa ayara götürmeli', async () => {
    const { app, network } = await bilgisayar();
    const izinler = new SahteIzinler(['firewall'], ['firewall'], { firewall: { state: 'unknown', firewall: { reason: 'thirdParty', product: 'ESET Security' } } });
    const { monitor } = izle(app, { ui: 'windows', network, permissions: izinler });
    await monitor.refresh();
    expect(satir(monitor, 'firewall')).toMatchObject({ status: 'unknown', action: undefined, firewall: { product: 'ESET Security' } });

    izinler.durumlar.firewall = { state: 'restricted', firewall: { reason: 'policy' } };
    await monitor.refresh();
    expect(satir(monitor, 'firewall')).toMatchObject({ status: 'restricted', action: undefined });

    izinler.durumlar.firewall = { state: 'unknown', firewall: { reason: 'unreadable' } };
    await monitor.refresh();
    expect(satir(monitor, 'firewall')).toMatchObject({ status: 'unknown', action: 'request' });
  });

  it('platform durumu soramıyorsa satır bilinmiyor görünmeli: izin verilmiş sayılmaz', async () => {
    const { app, network } = await bilgisayar();
    const izinler = new SahteIzinler(['firewall'], ['firewall']);
    izinler.status = async () => {
      throw new Error('yardımcı çalışmadı');
    };
    const { monitor } = izle(app, { ui: 'windows', network, permissions: izinler });
    await monitor.refresh();
    expect(satir(monitor, 'firewall')).toMatchObject({ status: 'unknown', action: 'request', firewall: { reason: 'unreadable' } });
  });

  it('Mac: yardımcı engelliyse satır güvenlik duvarı ayarını açtırmalı; Linux\'ta satır olmamalı', async () => {
    const { app, network } = await bilgisayar();
    const mac = new SahteIzinler(['firewall'], ['localNetwork', 'icloud', 'firewall'], { firewall: { state: 'denied', firewall: { reason: 'blockAll' } } });
    const { monitor } = izle(app, { ui: 'macos', network, permissions: mac });
    await monitor.refresh();
    expect(satir(monitor, 'firewall')).toMatchObject({ status: 'denied', action: 'request', firewall: { reason: 'blockAll' } });
    // Ayar açıldı, kullanıcı henüz değiştirmedi: durum aynı kalır
    await monitor.open('firewall');
    expect(satir(monitor, 'firewall')).toMatchObject({ status: 'denied' });

    const { monitor: linux } = izle(app, { ui: 'linux', network, permissions: new SahteIzinler([], []) });
    await linux.refresh();
    expect(satir(linux, 'firewall')).toBeUndefined();
  });
});
