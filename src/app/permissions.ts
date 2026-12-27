import type { ApprovedBrowser, AutofillService, BrowserAutofill } from '../services/autofill/AutofillService';
import type { CloudAccount, CloudIssue, CloudPostService } from '../services/cloudPost/CloudPostService';
import type { LocalNetworkAccess, PeerNetworkService } from '../services/peerNetwork/PeerNetworkService';
import type { BackgroundPage, FirewallDetail, PermissionKind, PermissionService, PermissionState, PermissionStatus } from '../services/permissions/PermissionService';
import type { UiPlatform } from '../services/uiPlatform';
import type { VisibilityService } from '../services/visibility/VisibilityService';
import type { AppState, VaultApp } from './VaultApp';

/**
 * trustedBrowser (Android; inceleme bulgusu H22): kullanıcının otomatik doldurma ekranında güvendiği, kararlı olmayan ya da
 * az bilinen tarayıcı (Google'ın listesinin ikinci katı), tarayıcı başına bir satır. Dokununca arayüz önce sorar, sonra
 * open güveni geri alır: gösterdiği site adresine artık güvenilmez, bir dahaki doldurmada yeniden sorulur.
 */
export type PermissionId =
  | 'localNetwork'
  | 'firewall'
  | 'icloud'
  | 'drive'
  | 'camera'
  | 'biometry'
  | 'backgroundRefresh'
  | 'autostart'
  | 'autofill'
  | 'browserAutofill'
  | 'trustedBrowser';

/**
 * full, noAccount: iCloud ya da Google Drive (depolama dolu; giriş yapılmamış ya da Drive izni kaldırıldı); off:
 * uygulamanın kendi ayarı kapalı (iCloud ile eşitleme).
 */
export type PermissionItemStatus = PermissionState | 'full' | 'noAccount' | 'off' | 'unknown';

export interface PermissionItem {
  id: PermissionId;
  status: PermissionItemStatus;
  /** Eşitlemeyi durduruyor (eş varken yerel ağ izni yok, bulut mektupları reddediyor): menüde Ayarlar'da işaret çıkar. */
  blocking: boolean;
  /** Dokununca: sistem penceresiyle sorulur ya da ilgili ayar açılır. Yoksa arayüz yolu tarif eder. */
  action?: 'request' | 'settings';
  biometry?: PermissionStatus['biometry'];
  /** Güvenlik duvarının engeli ya da bilinmezliği: satır sebebi ve yolu yazar. */
  firewall?: FirewallDetail;
  /** Satırda gösterilecek ek bilgi: Google Drive'a bağlanılan hesap, tarayıcının adı. */
  detail?: string;
  /** Satırın kime ait olduğu (aynı türden birden çok satır): tarayıcının paket adı. */
  target?: string;
  /**
   * info: durum bir sorun değil, bilgi; satır uyarı rengi almaz. Android'de varsayılan pil optimizasyonu (neredeyse her
   * uygulamanın varsayılanı): iş ertelenir ama çalışır, satır hızlandırmanın yolunu söyler.
   */
  tone?: 'info';
  /** Arka planda eşitleme: dokununca açılacak sistem sayfası; metin o sayfanın adlarıyla ne seçileceğini söyler. */
  opens?: BackgroundPage;
}

export interface PermissionsView {
  items: PermissionItem[];
  /** Eşitlemeyi durduran izin sayısı. */
  blocking: number;
}

export interface PermissionDeps {
  ui: UiPlatform;
  network: PeerNetworkService;
  cloudPost: CloudPostService;
  permissions: PermissionService;
  autofill: AutofillService;
  visibility: Pick<VisibilityService, 'isVisible' | 'onVisible'>;
}

export interface PermissionMonitor {
  getState(): PermissionsView;
  subscribe(listener: () => void): () => void;
  /** Durumları sistemden yeniden sorar (Ayarlar açıldı, uygulama ya da pencere öne geldi); kasa açık değilken yalnız yerel ağ iznini. */
  refresh(): Promise<void>;
  /** İznin satırına dokunuldu: sistem penceresiyle sorar ya da ilgili ayarı açar (target: PermissionItem.target). */
  open(id: PermissionId, target?: string): Promise<void>;
  stop(): void;
}

/** Sistemden öğrenilenler; undefined: henüz sorulmadı ya da sorulamadı. */
interface Known {
  localNetwork: LocalNetworkAccess;
  /** Masaüstü: aynı ağdaki cihazların bu bilgisayara bağlanması. */
  firewall?: PermissionStatus;
  icloud?: CloudAccount;
  camera?: PermissionState;
  biometry?: PermissionStatus;
  /** Durum ve (Android) dokununca açılacak sayfa. */
  backgroundRefresh?: PermissionStatus;
  /** unknown: Xiaomi'de durumu okunamadı (satır yine görünür). */
  autostart?: PermissionState | 'unknown';
  /** Otomatik başlatma satırına dokununca açılacak sayfa (Xiaomi'de Güvenlik'in listesi, yoksa uygulama bilgisi). */
  autostartOpens?: BackgroundPage;
  autofill?: boolean;
  /** Kendi otomatik doldurma ayarı olan tarayıcılar (Android: Chrome). */
  browsers?: BrowserAutofill[];
  /** Kullanıcının güvendiği tarayıcılar (Android, Google'ın listesinin ikinci katı). */
  approvedBrowsers?: ApprovedBrowser[];
}

const EMPTY: PermissionsView = { items: [], blocking: 0 };

/**
 * Ayarlar › İzinler: uygulamanın ihtiyaç duyduğu sistem izinleri, iCloud ve (açıksa) Google Drive. Kapalı olan,
 * kullanıcının bulması zor bir ayardır (macOS'ta yerel ağ izni yardımcının adıyla durur): satırı ilgili sayfayı açar,
 * eşitlemeyi durduranlar menüde işaretlenir. Durumlar kasa açıkken sorulur: kilit açılınca, Ayarlar açılınca ve uygulama
 * öne gelince. Kasa açık değilken (karşılama ekranında, gizlilik onayından önce de; kilitliyken) yüklü tarayıcılar gibi
 * hiçbir şey okunmaz, yalnız eşleşmenin ve kilitliyken postanın baktığı yerel ağ izni (AppGallery'nin gizlilik etiketi,
 * magaza/appgallery.md). Yerel ağ izni ağ katmanından anında, bulutların reddi eşitlemeden (AppState.cloudIssues) gelir.
 */
export function connectPermissions(app: VaultApp, deps: PermissionDeps): PermissionMonitor {
  const { network, cloudPost, permissions, autofill, visibility } = deps;
  const listeners = new Set<() => void>();
  const known: Known = { localNetwork: 'unknown' };
  let view = EMPTY;
  let signature = '';
  let previousPhase: AppState['phase'] | undefined;

  const publish = () => {
    const next = buildView(app.getState(), known, deps);
    const nextSignature = JSON.stringify(next);
    if (nextSignature === signature) return;
    signature = nextSignature;
    view = next;
    listeners.forEach((listener) => listener());
  };

  const has = (kind: PermissionKind) => permissions.kinds.includes(kind);
  const localNetworkAccess = (): Promise<LocalNetworkAccess> =>
    network.isSupported() ? network.localNetworkAccess().catch((): LocalNetworkAccess => 'unknown') : Promise.resolve<LocalNetworkAccess>('unknown');

  const settleLocalNetwork = (localNetwork: LocalNetworkAccess) => {
    // Taramanın bildirdiği daha yeni olabilir: sorgu sadece bilinmeyeni doldurur
    if (known.localNetwork === 'unknown') known.localNetwork = localNetwork;
    publish();
    // Kullanıcı ayardan dönmüş olabilir: izin yoksa tarama beklemeden yeniden denenir
    if (known.localNetwork === 'denied') void network.recheckLocalNetwork();
  };

  const refresh = async () => {
    if (app.getState().phase !== 'unlocked') {
      settleLocalNetwork(await localNetworkAccess());
      return;
    }
    const [localNetwork, firewall, icloud, camera, biometry, backgroundRefresh, autostart, enabled, browsers, approvedBrowsers] = await Promise.all([
      localNetworkAccess(),
      has('firewall') ? permissions.status('firewall').catch((): PermissionStatus => ({ state: 'unknown', firewall: { reason: 'unreadable' } })) : undefined,
      cloudPost.isSupported() ? cloudPost.accountStatus().catch((): CloudAccount => 'unknown') : undefined,
      has('camera') ? permissions.status('camera').then((status) => status.state, () => undefined) : undefined,
      has('biometry') ? permissions.status('biometry').catch(() => undefined) : undefined,
      has('backgroundRefresh') ? permissions.status('backgroundRefresh').catch(() => undefined) : undefined,
      has('autostart') ? permissions.status('autostart').catch(() => undefined) : undefined,
      autofill.supported ? autofill.status().then((status) => status.enabled, () => undefined) : undefined,
      autofill.supported ? autofill.browsers().catch(() => undefined) : undefined,
      autofill.supported ? autofill.approvedBrowsers().catch(() => undefined) : undefined,
    ]);
    Object.assign(known, {
      firewall,
      icloud,
      camera,
      biometry,
      backgroundRefresh,
      autostart: has('autostart') ? (autostart?.state ?? 'unknown') : undefined,
      autostartOpens: autostart?.opens,
      autofill: enabled,
      browsers,
      approvedBrowsers,
    });
    settleLocalNetwork(localNetwork);
  };

  const open = async (id: PermissionId, target?: string) => {
    switch (id) {
      case 'browserAutofill':
        // Tarayıcı ayar değişince kendini yeniden başlatır: durum uygulamaya dönülünce yeniden sorulur
        if (target) await autofill.openBrowserSettings(target);
        return;
      case 'trustedBrowser':
        // Güven geri alınır (arayüz önce sorar); liste yeniden okunur, okunamazsa satır yine kalkar
        if (!target) return;
        await autofill.revokeBrowser(target);
        known.approvedBrowsers = await autofill
          .approvedBrowsers()
          .catch(() => known.approvedBrowsers?.filter((browser) => browser.id !== target));
        break;
      case 'localNetwork':
        await permissions.openSettings('localNetwork');
        return;
      case 'icloud':
        await permissions.openSettings('icloud');
        return;
      case 'drive':
        // Bağlantı koptu (izin Google hesabından kaldırıldı): yeniden bağlanılır
        await app.connectDrive();
        return;
      case 'autofill':
        if (known.autofill) await autofill.openSettings();
        else known.autofill = await autofill.requestEnable();
        break;
      case 'biometry':
        known.biometry = await permissions.request('biometry');
        break;
      case 'backgroundRefresh':
        known.backgroundRefresh = await permissions.request('backgroundRefresh');
        break;
      case 'firewall':
        // Windows: kural yönetici onayıyla yazılır, yeni durum döner; macOS: ayarı açılır, durum pencereye dönülünce sorulur
        known.firewall = await permissions.request('firewall');
        break;
      default:
        known[id] = (await permissions.request(id)).state;
    }
    publish();
  };

  const stops = [
    network.onLocalNetworkAccess((access) => {
      known.localNetwork = access;
      publish();
    }),
    app.subscribe(() => {
      const { phase } = app.getState();
      const unlocked = phase === 'unlocked' && previousPhase !== 'unlocked';
      previousPhase = phase;
      // Kilit açılınca sorulur (kurulumda ya da kilitliyken Ayarlar görünmez); diğer değişikliklerde yeniden hesaplanır
      if (unlocked) void refresh();
      else publish();
    }),
    visibility.onVisible(() => void refresh()),
    autofill.onEnabled(() => {
      known.autofill = true;
      publish();
    }),
  ];

  return {
    getState: () => view,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    refresh,
    open,
    stop: () => stops.forEach((stop) => stop()),
  };
}

function buildView(state: AppState, known: Known, deps: PermissionDeps): PermissionsView {
  const { ui, network, cloudPost, permissions, autofill } = deps;
  const { settings, cloudIssues } = state;
  const hasPeers = state.devices.some((device) => !device.isSelf);
  const items: PermissionItem[] = [];
  const canOpen = (page: Parameters<PermissionService['openSettings']>[0]) => permissions.pages.includes(page);

  // Yerel ağ izni sadece Apple sistemlerinde var (macOS 15+, iOS)
  if ((ui === 'macos' || ui === 'ios') && network.isSupported()) {
    const status = known.localNetwork;
    items.push({
      id: 'localNetwork',
      status,
      blocking: status === 'denied' && settings.autoSync && hasPeers,
      action: status === 'denied' && canOpen('localNetwork') ? 'settings' : undefined,
    });
  }

  // Masaüstü: aynı ağdaki cihazların bu bilgisayara bağlanması. Eşitlemeyi durdurmaz: bu bilgisayar eşlere bağlanabilir.
  // Başka bir program ya da kurum politikası yönetiyorsa açılacak bir şey yoktur, satır kime bakılacağını söyler.
  if (permissions.kinds.includes('firewall') && known.firewall && known.firewall.state !== 'unavailable') {
    const { state: status, firewall } = known.firewall;
    const fixable = status === 'denied' || firewall?.reason === 'unreadable';
    items.push({ id: 'firewall', status, blocking: false, action: fixable ? 'request' : undefined, firewall });
  }

  if (cloudPost.isSupported()) {
    const status = icloudStatus(settings.icloudSync, cloudIssues.icloud, known.icloud);
    const problem = status === 'full' || status === 'noAccount' || status === 'restricted' || status === 'unavailable';
    items.push({
      id: 'icloud',
      status,
      blocking: problem && hasPeers,
      action: problem && canOpen('icloud') ? 'settings' : undefined,
    });
  }

  // İsteğe bağlı: kapalıyken eksik bir izin gibi gösterilmez (Ayarlar › Eşitleme'de açılır)
  if (state.driveSupported && settings.driveSync) {
    const issue = cloudIssues.drive;
    const status = issue === 'full' ? 'full' : issue === 'account' ? 'noAccount' : 'granted';
    items.push({
      id: 'drive',
      status,
      blocking: status !== 'granted' && hasPeers,
      action: status === 'noAccount' ? 'request' : undefined,
      detail: state.driveAccount,
    });
  }

  if (permissions.kinds.includes('camera') && known.camera !== 'unavailable') {
    const status = known.camera ?? 'unknown';
    // Sorulmadıysa sistem penceresi açılır, kapatıldıysa ayarı
    items.push({ id: 'camera', status, blocking: false, action: status === 'notDetermined' || status === 'denied' ? 'request' : undefined });
  }

  if (permissions.kinds.includes('biometry') && known.biometry?.state !== 'unavailable') {
    const status = known.biometry?.state ?? 'unknown';
    items.push({ id: 'biometry', status, blocking: false, action: status === 'denied' ? 'request' : undefined, biometry: known.biometry?.biometry });
  }

  if (permissions.kinds.includes('backgroundRefresh')) {
    const status = known.backgroundRefresh?.state ?? 'unknown';
    // Android'de kısıtlı: pil optimizasyonu açık (varsayılan; iş ertelenir ama çalışır): uyarı değil bilgi, kullanıcı
    // açılan sayfadan kaldırabilir. iPhone'da kısıtlı: Düşük Güç Modu ya da Ekran Süresi, uygulamanın açabileceği bir
    // ayar değil. Kapalı (arka plan etkinliği kısıtlanmış): iş hiç çalışmaz, uyarı kalır.
    const optimized = status === 'restricted' && ui === 'android';
    const fixable = status === 'denied' || optimized;
    items.push({
      id: 'backgroundRefresh',
      status,
      blocking: false,
      action: fixable ? 'request' : undefined,
      ...(optimized && { tone: 'info' as const }),
      ...(known.backgroundRefresh?.opens && { opens: known.backgroundRefresh.opens }),
    });
  }

  // Xiaomi: kapalıyken sistem arka plan işini hiç başlatmaz; başka üreticide satır yok (durum sorulunca anlaşılır)
  if (permissions.kinds.includes('autostart') && known.autostart !== undefined && known.autostart !== 'unavailable') {
    const status = known.autostart;
    items.push({
      id: 'autostart',
      status,
      blocking: false,
      action: status === 'granted' ? undefined : 'request',
      ...(known.autostartOpens && { opens: known.autostartOpens }),
    });
  }

  if (autofill.supported) {
    const status = known.autofill === undefined ? 'unknown' : known.autofill ? 'granted' : 'denied';
    // Açıkken sistemin ayarını gösterir, kapalıyken açtırır (iOS 18 ve macOS 15'te sistem penceresiyle)
    items.push({ id: 'autofill', status, blocking: false, action: status === 'granted' ? 'settings' : 'request' });
  }

  // Android: Chrome kendi ayarı kapalıyken sistemin hizmetine hiç sormaz; satır ayarın sayfasını açar
  for (const browser of known.browsers ?? []) {
    const status = browser.enabled === undefined ? 'unknown' : browser.enabled ? 'granted' : 'denied';
    items.push({ id: 'browserAutofill', status, blocking: false, action: 'settings', detail: browser.name, target: browser.id });
  }

  // Android: kullanıcının güvendiği kararlı olmayan ya da az bilinen tarayıcılar (H22); satır güveni geri alır
  for (const browser of known.approvedBrowsers ?? []) {
    items.push({ id: 'trustedBrowser', status: 'granted', blocking: false, action: 'request', detail: browser.name, target: browser.id });
  }

  return { items, blocking: items.filter((item) => item.blocking).length };
}

/** Uygulamanın ayarı kapalıysa iCloud kullanılmıyor; reddi hesabın durumundan önce gelir (hesap açık ama depolama dolu). */
function icloudStatus(enabled: boolean, issue: CloudIssue | undefined, account: CloudAccount | undefined): PermissionItemStatus {
  if (!enabled) return 'off';
  if (issue === 'full') return 'full';
  if (issue === 'account' || account === 'noAccount') return 'noAccount';
  switch (account) {
    case 'available':
      return 'granted';
    case 'restricted':
      return 'restricted';
    case 'unavailable':
      return 'unavailable';
    default:
      return 'unknown';
  }
}
