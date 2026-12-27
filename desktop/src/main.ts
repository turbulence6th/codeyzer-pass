import {
  app,
  BrowserWindow,
  clipboard,
  ClipboardItem,
  dialog,
  ipcMain,
  IpcMainEvent,
  IpcMainInvokeEvent,
  Menu,
  MenuItemConstructorOptions,
  nativeImage,
  nativeTheme,
  net,
  Notification,
  powerMonitor,
  protocol,
  RenderProcessGoneDetails,
  session,
  shell,
  Tray,
} from 'electron';
import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import type { Socket } from 'node:net';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { DiscoveryAdvertisement } from '../../src/core/discovery';
import type { SealedEnvelope } from '../../src/core/types';
import type { ExtensionClient, ExtensionReply, ExtensionRequest } from '../../src/services/desktopLink/protocol';
import type { LocalNetworkAccess, PeerEndpoint } from '../../src/services/peerNetwork/PeerNetworkService';
import { UserError } from '../../src/core/errors';
import { checkCopy, ClipboardWrites, electronClipboard, KDE_SECRET_HINT, QrClipboard, macClipboard, SecretClipboard, windowsClipboard, withFallback } from './clipboard';
import type { ClearableImageClipboard, MacPasteboard, PlainClipboard } from './clipboard';
import { isLocale } from '../../src/i18n';
import { getLocale, setLanguage, setLocale, t } from '../../src/i18n/locale';
import { BridgeResult, failureOf } from '../../src/services/desktop/bridgeErrors';
import { computerName } from './deviceName';
import { endToEndAuth, endToEndMode, FAKE_DRIVE_ARG, fakeDriveOrigin } from './endToEnd';
import { developmentRun, launchViolations } from './launchGuard';
import { AUTOFILL_GROUP, AUTOFILL_SOCKET, AutofillBridge, socketDescriptor } from './mac/autofillBridge';
import { AUTOFILL_EXTENSION_IDENTIFIER, BRIDGE_IDENTIFIER, ownCodeRequirement } from './codeSignatures';
import { fetchIconImage, fetchIconPage } from './siteIcons';
import { linuxPanelDark, trayIcon } from './trayIcon';
import { GoogleDrive } from './googleDrive';
import { openSettingsPage, PermissionPaths, permissionStatus, requestPermission } from './permissions';
import { FileStorage } from './fileStorage';
import { openFile, saveFile } from './files';
import { sendFeedback } from './feedback';
import { APPROVAL_NOT_READY, ApprovalAnswer, approvalAnswerOf } from './extensionApproval';
import { ApprovalAttention, dockAttention } from './approvalAttention';
import { ExtensionBridge, extensionOrigins, extensionSocketPath } from './extensionBridge';
import { LINUX_BRIDGE, type LinuxNative, trustedBridgePeer } from './linux/bridgePeer';
import { ExtensionClients } from './extensionClients';
import { UnpairedExtensionMark } from './unpairedExtension';
import { registerNativeHost, registerWindowsNativeHost, singleFlight, writeLauncher, writeWindowsLauncher } from './nativeHost';
import { NativePeerNetwork } from './mac/nativeNetwork';
import { touchId, type EnclaveNative } from './mac/touchId';
import type { RawCloudLetter } from '../../src/services/cloudPost/CloudPostService';
import type { DriveRequest } from '../../src/services/cloudPost/DriveCloudPostService';
import { DesktopNetwork, MdnsPeerNetwork } from './network';
import { memoryOpens, memoryReport, readableProcesses, selfUndumpable } from './linux/memoryProtection';
import { polkit } from './linux/polkit';
import { RestartBudget } from './rendererRecovery';
import { ProgrammaticMinimize, shownToUser, windowEventEffect, type WindowEventEffect } from './windowLeave';
import { webPermissionAllowed } from './webPermissions';
import { SecretVault } from './secrets';
import type { SystemAuth } from './systemAuth';
import type { UpdateController } from './updateController';
import { menuCheckOutcome } from './updateFlow';
import { createUpdater, mockUpdateMode } from './updater';
import { relaunchWithoutNoNewPrivs } from './linux/noNewPrivs';
import { repairLoginItem } from './windows/loginItem';
import { MemoryGuard } from './windows/memoryGuard';
import { windowsHello } from './windows/windowsHello';

// Geliştirmeye özgü her şey (test ve geliştirme kipleri, DevTools, hata ayıklama portu) yalnız `electron .` ile açılır
// (launchGuard.ts › developmentRun). Paketli uygulama yalnız kendi argümanlarıyla açılır: hata ayıklama portu gibi Chromium
// anahtarlarıyla açık kasaya dışarıdan bağlanılamasın (inceleme bulgusu H2). Chromium'un kendi ayrıştırdığı hata ayıklama
// anahtarlarına ayrıca bakılır. --inspect, NODE_OPTIONS ve ELECTRON_RUN_AS_NODE paketlemede fuses ile kapalıdır
// (package.json › build.electronFuses).
const development = developmentRun(process.defaultApp);
/** Derleme bayrağı (derleme/ana-surec.mjs): geliştiricinin kendi kurulumu için derlenen paket. */
declare const CZ_GELISTIRME_EKLENTISI: boolean;
/**
 * Köprünün tanıdığı eklentiler (inceleme bulgusu H17): dist/'ten paketlenmemiş yüklenen geliştirme eklentisi yalnız
 * geliştirme çalıştırmasında ve CZ_GELISTIRME_EKLENTISI=1 ile derlenen pakette; dağıtılan paket yalnız mağaza eklentisiyle
 * konuşur. Bayrak tanımlı değilse (eski derleme komutu) kabul edilmez.
 */
const EXTENSIONS = extensionOrigins(development || (typeof CZ_GELISTIRME_EKLENTISI !== 'undefined' && CZ_GELISTIRME_EKLENTISI));
if (!development) {
  const rejected = launchViolations(process.argv.slice(1), process.platform);
  if (rejected.length > 0 || app.commandLine.hasSwitch('remote-debugging-port') || app.commandLine.hasSwitch('remote-debugging-pipe')) {
    console.error(`[açılış] tanınmayan argüman, uygulama açılmadı: ${rejected.join(' ') || 'hata ayıklama anahtarı'}`);
    process.exit(1);
  }
}

/** Arayüz: kök projenin Vite derlemesi (npm run build -> dist/); pakette Resources/dist. */
const RENDERER_DIR = app.isPackaged ? path.join(process.resourcesPath, 'dist') : path.resolve(__dirname, '../../dist');
const ASSETS_DIR = path.resolve(__dirname, '../assets');
/** Windows yardımcı programı (desktop/windows: Windows Hello); pakette kaynaklar klasöründe. */
const WINDOWS_HELPER = app.isPackaged
  ? path.join(process.resourcesPath, 'Codeyzer Pass Helper.exe')
  : path.join(__dirname, 'yardimci', 'Codeyzer Pass Helper.exe');
/**
 * Eklenti köprü programı. macOS: Codeyzer Pass Bridge (kaynağı apple/Sources/codeyzer-pass-host), pakette uygulamanın
 * yanında, Contents/MacOS altında. Linux: desktop/linux/kopru.c, pakette root'un setgid programı (bridgePeer.ts).
 */
const NATIVE_HOST =
  process.platform === 'linux'
    ? app.isPackaged
      ? LINUX_BRIDGE
      : path.join(__dirname, 'linux', 'kopru')
    : app.isPackaged
      ? path.join(path.dirname(process.execPath), 'Codeyzer Pass Bridge')
      : path.join(__dirname, 'Codeyzer Pass Bridge');
/** Ağ ve iCloud yardımcısı (desktop/mac/ag): kendi imza profili olan uygulama paketi, pakette Contents/Helpers altında. */
const NATIVE_NETWORK = path.join(
  app.isPackaged ? path.join(path.dirname(process.execPath), '..', 'Helpers') : __dirname,
  'Codeyzer Pass Sync.app/Contents/MacOS/Codeyzer Pass Sync'
);
/**
 * Güvenlik duvarının sorduğu programlar (permissions.ts): gelen bağlantıyı macOS'ta ağ yardımcısı, Windows'ta uygulamanın
 * kendisi dinler. Windows'un yönetici onayı uygulama öndeyse onun penceresine bağlanır.
 */
const PERMISSION_PATHS: PermissionPaths = {
  windowsHelper: WINDOWS_HELPER,
  program: process.execPath,
  networkHelper: NATIVE_NETWORK,
  window: () => {
    const handle = window?.isFocused() ? window.getNativeWindowHandle() : undefined;
    return handle && handle.length >= 8 ? handle.readBigUInt64LE(0).toString() : '0';
  },
};
const DEV_SERVER = 'http://127.0.0.1:3000';
const SCHEME = 'app';
const APP_ORIGIN = `${SCHEME}://codeyzer`;
/** Chrome eklentisindeki "Masaüstü uygulamasını aç" bu adresi kullanır. */
const DEEP_LINK_SCHEME = 'codeyzer-pass';
/**
 * Doğrulama kodu kurulum bağlantıları (package.json › build.protocols): macOS'ta "Doğrulama kodlarını ayarlayın" Codeyzer
 * Pass ise Safari'deki ya da bir görüntüdeki kurulum QR'ı buraya gelir. Arayüz bağlantıyı alıp kullanıcıya sorar.
 */
const CODE_LINK = /^otpauth(-migration)?:\/\//i;
const MAX_CODE_LINK = 64 * 1024;
/** Girişte başlatılınca pencere açılmaz, uygulama menü çubuğunda bekler (Windows'ta argüman olarak gelir). */
const HIDDEN_START_FLAG = '--gizli';
/** Eşleştirmede QR sahibi kullanıcının onayını bekler. */
const NETWORK_REPLY_TIMEOUT_MS = 3 * 60_000;
const EXTENSION_REPLY_TIMEOUT_MS = 15_000;
/** Kullanıcıyı bekleyen işler: eklentiden kilit açma (Touch ID) ve yeni tarayıcı onayı. */
const USER_REPLY_TIMEOUT_MS = 2 * 60_000;
/**
 * Tarayıcı onayı uygulama açılırken gelirse pencerenin yüklenmesi bu kadar beklenir; yüklenmezse cevap "hazır değil"dir, ret
 * sayılmaz (extensionApproval.ts, CHROME_EKLENTISI.md 6.6).
 */
const RENDERER_READY_WAIT_MS = 20_000;
/** Sayfa yüklendikten sonra ilk çizimin (ready-to-show) en çok beklendiği süre (createWindow). */
const FIRST_PAINT_WAIT_MS = 500;
/**
 * Chrome köprüsünün kaydı uygulama çalışırken bu aralıkla yeniden denenir (connectExtension): pencereyi hiç açmadan sayfada
 * alan içi doldurmayı deneyen kullanıcı da sonradan kurduğu tarayıcıda en geç bu kadar bekler. Değişmeyen kayda yazılmaz.
 */
const NATIVE_HOST_REFRESH_MS = 5 * 60_000;
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "media-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
].join('; ');

// Geliştirme kipi arayüzü yerel sunucudan yükler; yalnız geliştirme çalıştırmasında (başka bir sayfa köprüye erişemesin)
const dev = development && process.argv.includes('--gelistirme');
const profile = process.argv.find((arg) => arg.startsWith('--profil='))?.slice('--profil='.length);
if (profile !== undefined && !/^[a-z0-9-]{1,16}$/i.test(profile)) {
  throw new Error('Geçersiz profil adı.');
}
const mac = process.platform === 'darwin';
// Uçtan uca test kipi (endToEnd.ts): yalnız geliştirme çalıştırmasında ve uctan-uca- profilinde
const endToEnd = endToEndMode(process.argv, development, profile);
// Sahte Google Drive (endToEnd.ts › fakeDriveOrigin): yalnız test kipinde, CZ_SAHTE_DRIVE verildiyse
const fakeDrive = fakeDriveOrigin(endToEnd, process.env);

app.setName('Codeyzer Pass');
// Geliştirme ve deneme profilleri gerçek kasadan ayrı klasör kullanır
const suffix = [dev ? 'gelistirme' : '', profile ?? ''].filter(Boolean).join('-');
if (suffix) {
  // userData'yı okumak varsayılan klasörü yaratırdı; yol appData üzerinden kurulur
  app.setPath('userData', path.join(app.getPath('appData'), `${app.getName()}-${suffix}`));
}

protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

// Kasa pencerenin sayfasında yaşar ve pencere çoğu zaman gizlidir (menü çubuğu, bildirim alanı); eklentinin ve ağın
// istekleri oraya gider (MASAUSTU_UYGULAMASI.md 7.4). Chromium gizli pencerenin sayfasını arka plana atar: süreci
// verimlilik moduna alır (Windows 11'de Idle öncelik ve EcoQoS, Görev Yöneticisi'nde yaprak; macOS'ta arka plan önceliği)
// ve 5 dakikadan uzun gizli kalan sayfanın zamanlayıcılarını dakikada bire indirir (Windows 11'de ölçüldü). Eklentinin
// isteği 15 sn'de cevap alamayınca eklenti "Codeyzer Pass çalışmıyor" diyebiliyordu. İkisi kapatılır; sayfa yine gizli
// sayılır (çizim ve animasyon durur). backgroundThrottling: false seçilmedi: sayfayı hep görünür sayar, gizli pencerede
// çizim sürer ve görünürlüğe bağlı "öne gelme" olayı gelmezdi.
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
// Linux'ta paketteki programın süreçleri dökülemez (MASAUSTU_LINUX.md 7.10, desktop/linux/dokulemez.c). xdg-desktop-portal
// dökülemez sürecin isteğini reddeder ("Unable to open /proc/<pid>/root"): dosya pencereleri portal yerine Chromium'un
// kendi yoluyla (GTK, KDE'de kdialog) açılır. Portalın her sürümü bu sayıdan küçüktür.
const linuxUndumpable = process.platform === 'linux' && selfUndumpable();
if (linuxUndumpable) app.commandLine.appendSwitch('xdg-portal-required-version', '999');
let memoryReported = false;

let window: BrowserWindow | null = null;
let tray: Tray | null = null;
/** Yeni tarayıcının onayında pencereyle birlikte dikkat isteği ve sistem bildirimi (approvalAttention.ts, 6.6). */
const approvalAttention = new ApprovalAttention(
  { showWindow: () => showWindow(), prepareWindow: prepareApprovalWindow, attract: attractAttention, notify: showApprovalNotification },
  !endToEnd
);
/** Tarayıcı onayı için küçültülen pencereler: 'minimize' olayları kullanıcının çıkışı sayılmaz (windowLeave.ts › programmatic). */
const approvalMinimized = new ProgrammaticMinimize<BrowserWindow>();
let quitting = false;
let secrets: SecretVault;
let network: DesktopNetwork;
let extensionClients: ExtensionClients;
/** Bağlanmamış bir eklentinin son ulaştığı an (ARAYUZ_KURALLARI.md 5.14); kasa silinince gider (3.16). */
let unpairedExtension: UnpairedExtensionMark;
let extensionBridge: ExtensionBridge | undefined;
let autofillBridge: AutofillBridge | undefined;
/** Kasanın kalıcı deposu (fileStorage.ts): kullanıcı veri klasöründe dosyalar. */
let fileStorage: FileStorage;
/**
 * GitHub Releases'tan güncelleme (updater.ts; MASAUSTU_UYGULAMASI.md 7.11): yalnız paketli uygulamanın varsayılan
 * profilinde; geliştirme çalıştırmasında yalnız sahte akışla (CZ_SAHTE_GUNCELLEME). Deneme profilleri ve uçtan uca test
 * gerçek kurulumu güncellemez.
 */
let updates: UpdateController;
/**
 * Otomatik doldurmanın yerel modülü (desktop/mac/oneriler): önerileri sağlayıcının sahibi olan uygulama yazmalı, uzantı ancak
 * kullanıcı onu açınca çalışır; uzantının soketi için uygulama grubunun klasörü ve bağlananın imzası da buradan. Sadece
 * paketlenmiş Mac uygulamasında (yetki ve profil orada).
 */
interface AutofillNative {
  status(): Promise<boolean>;
  replace(identities: unknown[]): Promise<boolean>;
  requestEnable(): Promise<boolean>;
  openSettings(): Promise<boolean>;
  /** Uygulama grubunun klasörü; macOS ona erişimi bu çağrıyla verir. */
  groupContainer(id: string): string | null;
  verifyPeer(fd: number, requirement: string): Promise<boolean>;
  /** Sistem kaydına yazar (log show --predicate 'subsystem == "com.codeyzer.pass"'); site ve kullanıcı adı yazılmaz. */
  log(message: string): void;
  /** Gizli metnin panosu (clipboard.ts): bu Mac'te kalır, gizli ve geçici işaretli; değişiklik sayacı döner. */
  writeSecret?: MacPasteboard['writeSecret'];
  clearIfUnchanged?: MacPasteboard['clearIfUnchanged'];
  /** Klasör Time Machine yedeğine girmez (backupExclusion); başardıysa true. */
  excludeFromBackup?(directory: string): boolean;
  /** Güvenlik çipi (Secure Enclave): kasa anahtarlarını saran, bu Mac'ten çıkmayan anahtar (mac/touchId.ts). */
  enclaveAvailable?: EnclaveNative['enclaveAvailable'];
  enclaveCreate?: EnclaveNative['enclaveCreate'];
  enclaveOpen?: EnclaveNative['enclaveOpen'];
  enclaveRemove?: EnclaveNative['enclaveRemove'];
}
let macNativeModule: AutofillNative | null | undefined;

/**
 * macOS'un yerel modülü (desktop/mac/oneriler): pakette Resources'ta, geliştirmede derlemenin klasöründe. İmza denetimi
 * (verifyPeer) ikisinde de kullanılır; otomatik doldurmanın kendisi yalnız pakette (autofillModule).
 */
function macNative(): AutofillNative | undefined {
  if (macNativeModule === undefined) {
    macNativeModule = null;
    if (mac) {
      try {
        const file = app.isPackaged ? path.join(process.resourcesPath, 'codeyzer-oneriler.node') : path.join(__dirname, 'codeyzer-oneriler.node');
        macNativeModule = require(file) as AutofillNative;
      } catch (error) {
        console.error('[yerel modül]', error);
      }
    }
  }
  return macNativeModule ?? undefined;
}

let secretClipboardInstance: SecretClipboard | undefined;

/** Electron'un panosu; biçimlerin hepsi tek clipboard.write'la, birlikte gider. */
const electronPano: PlainClipboard & ClearableImageClipboard = {
  writeText: (text) => clipboard.writeText(text),
  writeFormats: (formats) => clipboard.write([new ClipboardItem(formats)]),
  readText: () => clipboard.readText(),
  read: () => clipboard.read(),
  clear: () => clipboard.clear(),
};

/**
 * Pano yöneticisine verilen gizli işareti: Linux'ta KDE'nin işareti (Klipper geçmişine almaz, boşalan panoya geri koymaz);
 * silmek de işaretli boş metin yazmaktır (clipboard.ts › clipboardWipe). Diğer sistemlerde Electron yolu işaretsiz.
 */
const panoSecretFormats = process.platform === 'linux' ? KDE_SECRET_HINT : undefined;
/** Uygulamanın panoya yazışları: silme, araya giren kendi kopyalamamızı silmez (clipboard.ts › ClipboardWrites). */
const clipboardWrites = new ClipboardWrites();

/**
 * Gizli metnin panosu (clipboard.ts; inceleme bulgusu H6): macOS'ta yerel modül, Windows'ta yardımcı program; ikisi
 * yazamazsa ve Linux'ta Electron'un panosu (Linux'ta KDE'nin gizli işaretiyle). Ana süreç odak istemez: silme kullanıcı
 * başka uygulamadayken de olur.
 */
function secretClipboard(): SecretClipboard {
  if (!secretClipboardInstance) {
    const plain = electronClipboard(electronPano, { secretFormats: panoSecretFormats, writes: clipboardWrites });
    const native = macNative();
    const backend =
      native?.writeSecret && native.clearIfUnchanged
        ? withFallback(macClipboard({ writeSecret: native.writeSecret, clearIfUnchanged: native.clearIfUnchanged }), plain)
        : process.platform === 'win32'
          ? withFallback(windowsClipboard(WINDOWS_HELPER), plain)
          : plain;
    secretClipboardInstance = new SecretClipboard(backend, clipboardWrites);
  }
  return secretClipboardInstance;
}

/** Doğrulama kodunun QR'ı için panodaki görsel: okunan görselin yalnız özeti tutulur (clipboard.ts › QrClipboard). */
const qrClipboard = new QrClipboard(electronPano, { secretFormats: panoSecretFormats, writes: clipboardWrites });

function autofillModule(): AutofillNative | undefined {
  return app.isPackaged ? macNative() : undefined;
}

/**
 * Chrome köprüsünün soketine bağlanan, bizim köprü programımız mı (inceleme bulgusu H23; codeSignatures.ts). macOS'ta yerel
 * modül bağlantının belirteciyle imzaya bakar. Linux'ta imza yoktur: paketteki köprü root'un setgid programıdır, bağlantının
 * kimlik bilgisindeki grup onun grubu olmalı (linux/bridgePeer.ts); geliştirme çalıştırmasının köprüsü setgid değildir,
 * denetlenmez. Modül yüklenemezse hiçbir bağlantı kabul edilmez.
 */
function bridgePeerCheck(): ((socket: Socket) => Promise<boolean>) | undefined {
  if (process.platform === 'linux') return app.isPackaged ? linuxBridgePeerCheck : undefined;
  if (!mac) return undefined;
  const requirement = ownCodeRequirement(BRIDGE_IDENTIFIER, development);
  return async (socket) => {
    const native = macNative();
    const fd = socketDescriptor(socket);
    return native !== undefined && fd !== undefined && native.verifyPeer(fd, requirement);
  };
}

let linuxNativeModule: LinuxNative | null | undefined;

/** Linux'un yerel modülü (desktop/linux/kimlik.c): pakette kaynaklar klasöründe. */
function linuxNative(): LinuxNative | undefined {
  if (linuxNativeModule === undefined) {
    linuxNativeModule = null;
    try {
      linuxNativeModule = require(path.join(process.resourcesPath, 'codeyzer-linux.node')) as LinuxNative;
    } catch (error) {
      console.error('[yerel modül]', error);
    }
  }
  return linuxNativeModule ?? undefined;
}

async function linuxBridgePeerCheck(socket: Socket): Promise<boolean> {
  const native = linuxNative();
  const fd = socketDescriptor(socket);
  if (!native || fd === undefined) return false;
  const file = await fs.stat(LINUX_BRIDGE).catch(() => undefined);
  const groups = [process.getgid?.(), process.getegid?.(), ...(process.getgroups?.() ?? [])].filter((id): id is number => id !== undefined);
  return trustedBridgePeer(native.peerCredentials(fd), file, { uid: process.getuid?.() ?? -1, groups });
}

/** Arayüzün henüz almadığı doğrulama kodu kurulum bağlantısı (en sonuncusu). */
let pendingCodeLink: string | undefined;
const waitingReplies = new Map<string, { resolve(reply: unknown): void; reject(error: Error): void; timer: NodeJS.Timeout }>();
/** Arayüz süreci kapanınca pencerenin yeniden yüklenme sınırı (recoverRenderer). */
const rendererRestarts = new RestartBudget();

/** Windows'ta uygulamanın süreçlerinin belleği aynı kullanıcının diğer programlarına kapalı (memoryGuard.ts, 7.9). */
let memoryGuard: MemoryGuard | undefined;

// Linux: no_new_privs ile açıldıysa (4.0.1'in güncelleyicisi uygulamayı app.relaunch() ile böyle açıyordu; pkexec yetki
// alamaz, kasanın kilidi açılmaz) kendini bayraksız yeniden açar, bu süreç çıkar (linux/noNewPrivs.ts)
const relaunching = process.platform === 'linux' && app.isPackaged && relaunchWithoutNoNewPrivs();

if (relaunching || !app.requestSingleInstanceLock()) {
  app.quit();
} else {
  // Olabildiğince erken: Chromium'un alt süreçleri doğmadan bekçi çalışıyor olsun
  if (process.platform === 'win32') {
    memoryGuard = new MemoryGuard(WINDOWS_HELPER);
    memoryGuard.start();
    app.on('will-quit', () => memoryGuard?.stop());
    // Kurulum paketinin Başlat menüsü kısayolu uygulamayı bu kimlikle (build.appId) tanıtır; süreç aynı kimliği taşımazsa
    // Windows sistem bildirimini (eklenti onayı, approvalAttention.ts) göstermez
    if (app.isPackaged) app.setAppUserModelId('com.codeyzer.pass');
  }
  app.on('second-instance', () => showWindow());
  // macOS: codeyzer-pass:// bağlantısı uygulamayı öne getirir
  app.on('open-url', (event, url) => {
    event.preventDefault();
    if (CODE_LINK.test(url) && url.length <= MAX_CODE_LINK) {
      // Pencere henüz yüklenmediyse arayüz bağlantıyı açılışta alır (kod:al)
      pendingCodeLink = url;
      window?.webContents.send('kod:baglanti');
    }
    showWindow();
  });
  app.on('activate', () => showWindow());
  app.on('window-all-closed', () => {
    if (!mac) app.quit();
  });
  app.on('before-quit', (event) => {
    // Panoda silinmeyi bekleyen parola çıkmadan silinir (clipboard.ts; Windows'ta yardımcı ayrı süreç: beklenir)
    if (secretClipboardInstance?.pending) {
      event.preventDefault();
      void secretClipboardInstance
        .clear()
        .catch(() => undefined)
        .finally(() => app.quit());
      return;
    }
    // Bundan sonra pencere gizlenmez, gerçekten kapanır
    quitting = true;
    void network?.stop();
    extensionBridge?.stop();
    autofillBridge?.stop();
    // Pencerenin 'closed' olayı (setTrayUnlocked) çıkışta simgeden sonra gelir: yok edilen simgeye dokunulmasın (kasa açıkken
    // tepsiden çıkınca "Tray is destroyed" hatası, Fedora KDE denemesi 24 Aralık 2026)
    tray?.destroy();
    tray = null;
  });
  void app.whenReady().then(start);
}

/** Kilit açarken sistemin doğrulaması (systemAuth.ts). */
function systemAuth(): SystemAuth | undefined {
  if (endToEnd) return endToEndAuth();
  // Touch ID; çip bu uygulamaya açıksa (gömülü profilli paket, Secure Enclave'li Mac) kasa anahtarları ona bağlanır.
  // Yerel modül yüklenemezse Touch ID yine sorulur, anahtar önceki gibi yazılır.
  if (mac) return touchId(enclaveOf(macNative()));
  // Windows Hello'nun penceresi kullanıcının baktığı yerde açılır: uygulama öndeyse onun penceresine, değilse (tarayıcı
  // eklentisinden kilit açma) yardımcı öndeki pencereye (eklentinin açılır penceresine) bağlar. Gizli pencereye
  // bağlanınca başka ekranda açılıyordu.
  if (process.platform === 'win32') {
    return windowsHello(WINDOWS_HELPER, () => (window?.isFocused() ? window.getNativeWindowHandle() : undefined));
  }
  // polkit'in penceresini masaüstünün aracısı açar; kuralı paket kurar, geliştirme sürümünde elle kurulur
  if (process.platform === 'linux') return polkit({ development: !app.isPackaged });
  return undefined;
}

/** Yerel modülün güvenlik çipi işleri; önceki derlemenin modülünde yoksa yok. */
function enclaveOf(native: AutofillNative | undefined): EnclaveNative | undefined {
  const { enclaveAvailable, enclaveCreate, enclaveOpen, enclaveRemove } = native ?? {};
  return enclaveAvailable && enclaveCreate && enclaveOpen && enclaveRemove ? { enclaveAvailable, enclaveCreate, enclaveOpen, enclaveRemove } : undefined;
}

/**
 * Kasa anahtarlarının klasörü Time Machine yedeğine girmesin (inceleme bulgusu H10): yedek diski ve Mac'in parolası
 * (anahtar zincirindeki safeStorage anahtarını açar) kasayı Touch ID'siz açtırmasın. iPhone'da anahtarlar ThisDeviceOnly,
 * Android'de yedekten dışlı, Windows'ta Windows Hello'ya bağlı. Kasa anahtarları güvenlik çipine de bağlıdır (touchId.ts:
 * yedek çipin anahtarını taşımaz); dışlama ağ sırlarını ve çipin kullanılamadığı Mac'i de korur. Yedekten geri yüklenen
 * Mac'te anahtar olmaz: kilit ekranı "anahtarlar bulunamadı" der, Mac kasaya yeniden bağlanır ya da şifreli yedekten
 * kurulur (KASA_VE_ANAHTARLAR.md 3.2).
 */
function backupExclusion(): ((directory: string) => void) | undefined {
  if (!mac) return undefined;
  return (directory) => {
    const native = macNative();
    if (!native?.excludeFromBackup) throw new Error('Yerel modül yok.');
    if (!native.excludeFromBackup(directory)) throw new Error('Klasör yedekten dışlanamadı.');
  };
}

function start(): void {
  // Arayüz dilini bildirene kadar sistemin dili (menüler ve ilk pencereler); sonra 'dil:ayarla' (AGENTS.md 16.3)
  setLanguage('system', app.getLocale());
  const userData = app.getPath('userData');
  fileStorage = new FileStorage(path.join(userData, 'kasa'));
  void fileStorage.cleanup();
  secrets = new SecretVault(path.join(userData, 'anahtarlar'), { systemAuth: systemAuth(), excludeFromBackup: backupExclusion() });
  void secrets.protect();
  extensionClients = new ExtensionClients(path.join(userData, 'eklenti-baglantilari.json'));
  unpairedExtension = new UnpairedExtensionMark(path.join(userData, 'eklenti-eslesmemis.json'));
  updates = createUpdater({
    enabled: !development && !profile && !endToEnd,
    mock: development && !endToEnd ? mockUpdateMode(process.env.CZ_SAHTE_GUNCELLEME) : 'off',
    locale: getLocale,
    publish: (status) => {
      const target = window;
      if (target && !target.isDestroyed() && !target.webContents.isDestroyed()) target.webContents.send('guncelleme:olay', status);
    },
    // Kurulumdan hemen önce: pencere kapanınca gizlenmez, uygulama gerçekten çıkar (güncelleyici pencereleri kapatıp çıkar)
    markQuitting: () => {
      quitting = true;
    },
  });
  const networkEvents = {
    onEnvelope: (envelope: SealedEnvelope) => askRenderer<SealedEnvelope | null>('ag:istek', envelope, NETWORK_REPLY_TIMEOUT_MS),
    onFound: (browseId: string, endpoint: PeerEndpoint) => window?.webContents.send('ag:bulundu', browseId, endpoint),
    onLost: (browseId: string, address: string) => window?.webContents.send('ag:kayboldu', browseId, address),
    onCloudMail: () => window?.webContents.send('bulut:yeni'),
    onAccess: (access: LocalNetworkAccess) => window?.webContents.send('ag:izin', access),
  };
  // macOS: iOS'la ortak Swift ağ çekirdeği (yerel ağ iznini macOS doğru sorar); diğer sistemlerde kendi mDNS'imiz (mdns.ts)
  network = mac ? new NativePeerNetwork(NATIVE_NETWORK, networkEvents) : new MdnsPeerNetwork(networkEvents);
  void connectExtension();
  void connectAutofill();
  serveRenderer();
  registerIpc();
  // Panoya yazma dışında izin verilmez; kamera ve mikrofon (media) ne istekte ne denetimde (webPermissions.ts)
  session.defaultSession.setPermissionRequestHandler((_contents, permission, callback) => callback(webPermissionAllowed(permission)));
  session.defaultSession.setPermissionCheckHandler((_contents, permission) => webPermissionAllowed(permission));
  createTray();
  applyMenus();
  // Ekran kilitlenince veya bilgisayar uykuya geçince kasa kilitlenir
  powerMonitor.on('lock-screen', requestLock);
  powerMonitor.on('suspend', requestLock);
  // Uyanınca ağ yeniden kurulur, arayüz eşleri ve bulut kutusunu yeniler (inceleme bulgusu S3: uykudan sonra Mac ağda
  // kaybolabiliyordu, kilitli Mac değişikliğini vermiyordu)
  powerMonitor.on('resume', () => {
    network.wake();
    if (window && !window.isDestroyed()) window.webContents.send('sistem:uyandi');
  });
  if (!profile) {
    registerDeepLink();
    void applyLoginItemDefault()
      .then(repairLoginItemPath)
      .catch((error) => console.error('[giriş]', error));
  }
  // Kasa arayüzde yaşar: pencere girişte gizli açılsa da arayüz yüklenir ki eklenti kilidi açtırabilsin
  const startHidden = process.argv.includes(HIDDEN_START_FLAG) || (mac && app.getLoginItemSettings().wasOpenedAtLogin);
  window = createWindow(!startHidden);
}

/** Arayüz dosyaları app://codeyzer/ altından sunulur; klasör dışına çıkılamaz. */
function serveRenderer(): void {
  protocol.handle(SCHEME, async (request) => {
    const { pathname } = new URL(request.url);
    const relative = pathname === '/' ? 'index.html' : decodeURIComponent(pathname).replace(/^\/+/, '');
    const file = path.resolve(RENDERER_DIR, relative);
    if (!file.startsWith(RENDERER_DIR + path.sep)) {
      return new Response(null, { status: 403 });
    }
    try {
      const response = await net.fetch(pathToFileURL(file).toString());
      if (!file.endsWith('.html')) return response;
      const headers = new Headers(response.headers);
      headers.set('Content-Security-Policy', CSP);
      return new Response(response.body, { status: response.status, headers });
    } catch {
      return new Response(null, { status: 404 });
    }
  });
}

function isAppUrl(url: string): boolean {
  return url.startsWith(`${APP_ORIGIN}/`) || (dev && url.startsWith(`${DEV_SERVER}/`));
}

/**
 * Linux: süreçlerin dökülemezliği (MASAUSTU_LINUX.md 7.10) arayüz süreci açılınca bir kez günlüğe yazılır. Kullanıcıya
 * gösterilmez: paketteki kurulumda koruma vardır.
 */
function reportMemoryProtection(): void {
  if (memoryReported) return;
  memoryReported = true;
  const processes = app.getAppMetrics().map(({ pid, type }) => ({ pid, type }));
  console.log(memoryReport(readableProcesses(processes, { pid: process.pid, undumpable: linuxUndumpable }, memoryOpens)));
}

function createWindow(visible: boolean): BrowserWindow {
  const windows = process.platform === 'win32';
  const win = new BrowserWindow({
    width: 1200,
    height: 780,
    minWidth: 380,
    minHeight: 600,
    show: false,
    title: 'Codeyzer Pass',
    // Arayüz teması bu başlık çubuğu düzenine göre pay bırakır (src/ui/theme/theme.ts › platformLook). Windows'ta ve
    // Linux'ta pencere düğmelerini Electron arayüzün üstüne çizer; Linux'ta masaüstünün düğme düzeniyle (GNOME'da sağda,
    // düğmeleri sola alan masaüstünde solda), arayüz yerini Window Controls Overlay'den okur. Linux'ta sistemin başlık
    // çubuğu GTK temasına uyar, açık temada koyu arayüzün üstünde beyaz kalıyordu.
    titleBarStyle: mac ? 'hiddenInset' : 'hidden',
    trafficLightPosition: mac ? { x: 20, y: 19 } : undefined,
    titleBarOverlay: mac ? undefined : { color: '#00000000', symbolColor: '#ECEEF2', height: 40 },
    vibrancy: mac ? 'sidebar' : undefined,
    visualEffectState: mac ? 'active' : undefined,
    backgroundMaterial: windows ? 'mica' : undefined,
    backgroundColor: mac ? '#00000000' : '#0E1013',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
      devTools: development,
      additionalArguments: fakeDrive ? [FAKE_DRIVE_ARG] : [],
    },
  });
  // Linux'ta Electron'un pencere içi menü çubuğu (Düzen, Pencere) gizlenir, kısayolları çalışmaya devam eder
  if (process.platform === 'linux') {
    win.setMenuBarVisibility(false);
    win.webContents.once('did-finish-load', reportMemoryProtection);
  }
  if (visible) {
    // Pencere ilk çizimden sonra gösterilir (boş kare görünmesin). KDE Plasma'da (KWin, Wayland) gizli pencerenin ilk
    // çizimi çoğu açılışta bildirilmiyor, ready-to-show hiç gelmiyordu: pencere sadece sistem tepsisindeki simgeden
    // açılabiliyordu. Sayfa yüklendikten sonra beklenen süre içinde gelmezse pencere yine gösterilir; Windows'ta ve
    // Linux'ta zemin rengi arayüzünkiyle aynı olduğu için açılışta beyaz kare görünmez.
    let shown = false;
    const showOnce = () => {
      if (shown || win.isDestroyed()) return;
      shown = true;
      win.show();
    };
    win.once('ready-to-show', showOnce);
    win.webContents.once('did-finish-load', () => setTimeout(showOnce, FIRST_PAINT_WAIT_MS));
  } else if (mac) {
    app.dock?.hide();
  }
  // Pencereyi kapatmak uygulamadan çıkmaz ve kasayı kilitlemez (otomatik kilit "Uygulamadan çıkınca" seçili değilse): uygulama
  // menü çubuğunda kalır. Otomatik kilit "Uygulamadan çıkınca" (src/app/leaveLock.ts) kapatma, küçültme ve Mac'te Gizle'yle
  // beslenir; pencerenin 'hide' olayı Mac'te örtülen pencerede de gelir, çıkış ve Dock simgesi için kullanılmaz
  // (windowLeave.ts). Sayfanın görünürlüğü de kullanılmaz: Mac'te başka pencerenin altında kalınca da gizli olur
  const apply = (effect: WindowEventEffect) => {
    if (effect.left) leftWindow(win);
    if (effect.dockHide) app.dock?.hide();
  };
  win.on('close', (event) => {
    const effect = windowEventEffect({ kind: 'close', quitting }, mac);
    if (!effect.keepRunning) return;
    event.preventDefault();
    win.hide();
    apply(effect);
  });
  win.on('minimize', () => apply(windowEventEffect({ kind: 'minimize', programmatic: approvalMinimized.consume(win) }, mac)));
  win.on('restore', () => approvalMinimized.clear(win));
  win.on('hide', () => apply(windowEventEffect({ kind: 'hide', appHidden: mac && app.isHidden() }, mac)));
  // Küçültülmüş görünen pencere (tarayıcı onayında görev çubuğu düğmesi, prepareApprovalWindow) kilidi kendiliğinden sormaz
  win.on('show', () => {
    if (!win.isMinimized()) win.webContents.send('pencere:gosterildi');
  });
  win.on('closed', () => {
    if (window === win) window = null;
    setTrayUnlocked(false);
    abandonWaitingReplies();
    void network.stop();
    // Sayfanın kendi window.close() çağrısı 'close' olayına uğramadan pencereyi yok eder; kasa kilitli
    // olarak gizli pencerede yeniden kurulur ki eklenti ve menü çubuğu çalışmaya devam etsin
    if (!quitting && !window) window = createWindow(false);
  });
  win.webContents.on('render-process-gone', (_event, details) => {
    setTrayUnlocked(false);
    recoverRenderer(win, details);
  });
  // Yeni arayüz süreci (açılış, çökme sonrası yeniden yükleme) bekçinin aralığını beklemeden korunsun (memoryGuard.ts)
  win.webContents.on('did-start-loading', () => void memoryGuard?.sweep());
  // Yeniden yüklenen sayfada kasa kilitli başlar (menü çubuğu simgesi). Yalnız gerçek yükleme: arayüz kasa açılınca adresin
  // #'den sonrasını değiştirir (#/kasa), Electron bunu da "yükleme" sayar (did-start-loading); onu dinleyen ilk sürümde ilk
  // kilit açmada simge hemen kilitliye dönüyordu (20 Aralık 2026, üç sistemde de)
  win.webContents.on('did-start-navigation', (details) => {
    if (details.isMainFrame && !details.isSameDocument) setTrayUnlocked(false);
  });
  win.webContents.on('did-finish-load', () => void memoryGuard?.sweep());
  // Dış bağlantılar sistem tarayıcısında açılır; pencere başka sayfaya gitmez
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (!isAppUrl(url)) event.preventDefault();
  });
  void win.loadURL(dev ? DEV_SERVER : `${APP_ORIGIN}/index.html`);
  return win;
}

/** Bekleyen ağ ve eklenti istekleri hemen cevap alır (zaman aşımını beklemez): kasa kapandı. */
function abandonWaitingReplies(): void {
  waitingReplies.forEach(({ reject, timer }) => {
    clearTimeout(timer);
    reject(new UserError('Kasa kapandı.'));
  });
  waitingReplies.clear();
}

/**
 * Pencerede kasa var mı: pencere yoksa, kapandıysa, arayüz süreci öldüyse ya da sayfa (yeniden) yükleniyorsa yoktur. Yüklenen
 * sayfaya gönderilen mesaj kaybolabilir, istek zaman aşımını beklerdi; yüklendikten sonra köprü betiği hazır olmayan kasa
 * için hemen "Kasa hazır değil." der (preload.ts).
 */
function vaultWindow(): BrowserWindow | undefined {
  return window && !window.isDestroyed() && !window.webContents.isCrashed() && !window.webContents.isLoading() ? window : undefined;
}

/**
 * Arayüz süreci (kasa onda) çöktü ya da sistem onu kapattı: pencere yeniden yüklenir, kasa kilitli açılır. Önceden ana süreç
 * ayakta kalırken eklentinin, ağın ve menü çubuğunun her isteği ölü sürece gidip zaman aşımına uğruyordu: 29 Kasım 2026'da
 * Mac'te eklentinin açılır penceresi ve alan içi listesi 15 sn boş kaldı, sonra "Masaüstü uygulaması çalışmıyor" dedi;
 * uygulama yeniden açılana kadar düzelmedi. Sebep sistem kaydına yazılır (Mac'te subsystem com.codeyzer.pass). Yükler
 * yüklemez çöken sayfa döngüye girmesin: dakikada en çok üç kez (rendererRecovery.ts).
 */
function recoverRenderer(win: BrowserWindow, details: RenderProcessGoneDetails): void {
  const native = macNative();
  console.error(`[arayüz] süreç kapandı: ${details.reason}, çıkış kodu ${details.exitCode}`);
  if (native) native.log(`arayüz süreci kapandı: ${details.reason}, çıkış kodu ${details.exitCode}`);
  abandonWaitingReplies();
  void network.stop();
  if (quitting || win.isDestroyed() || window !== win) return;
  if (!rendererRestarts.allow(Date.now())) {
    if (native) native.log('arayüz süreci art arda kapandı; pencere yeniden yüklenmedi');
    return;
  }
  win.webContents.reload();
}

function showWindow(): void {
  // Uçtan uca testte pencere öne gelmez: test arayüzü DevTools'tan sürer, kullanıcının ekranına ve odağına dokunmaz
  if (!app.isReady() || endToEnd) return;
  if (!window || window.isDestroyed()) {
    window = createWindow(true);
  } else {
    // Arayüz süreci öldüyse ve sınır dolduğu için yeniden yüklenmediyse (recoverRenderer) kullanıcı açınca yüklenir
    if (window.webContents.isCrashed()) window.webContents.reload();
    if (window.isMinimized()) window.restore();
    window.show();
  }
  if (mac) void app.dock?.show();
  app.focus({ steal: true });
  window.focus();
}

/** Menü çubuğu simgesi: uygulama penceresiz de çalışır (eklenti, eşitleme, otomatik kilit). */
function createTray(): void {
  // macOS'ta şablon görsel (sistem açık/koyu menü çubuğuna göre renklendirir), Windows'ta .ico (bildirim alanının boyutuna
  // uyan girdi dosyadan alınır), Linux'ta Mac'inkiyle aynı tek renkli işaret, panelin rengine göre (trayIcon.ts)
  tray = new Tray(trayImage(false));
  tray.setToolTip(trayToolTip());
  // Linux: panelin rengi temayla değişirse (KDE) işaretin rengi de değişir
  if (process.platform === 'linux') nativeTheme.on('updated', () => tray?.setImage(trayImage(trayUnlocked)));
  // Windows'ta (ve Linux'ta) sol tık pencereyi açar, sağ tık menüyü; macOS'ta tık menüyü açar (menü çubuğunun alışkanlığı)
  if (!mac) tray.on('click', () => showWindow());
}

/** Menü çubuğu simgesinin görseli: kasa açıkken kilidi açık işaret (trayIcon.ts). */
function trayImage(unlocked: boolean): Electron.NativeImage {
  const { file, template } = trayIcon(
    {
      platform: process.platform,
      packaged: app.isPackaged,
      resourcesPath: process.resourcesPath,
      assetsDir: ASSETS_DIR,
      desktopDir: path.resolve(__dirname, '..'),
      darkPanel: linuxPanelDark(process.env.XDG_CURRENT_DESKTOP, nativeTheme.shouldUseDarkColors),
    },
    unlocked
  );
  const icon = nativeImage.createFromPath(file);
  if (template) icon.setTemplateImage(true);
  return icon;
}

/** Arayüzün bildirdiği kasa durumu: menü çubuğu simgesi ve ipucu buna göre (MASAUSTU_UYGULAMASI.md 7.4). */
let trayUnlocked = false;

function trayToolTip(): string {
  return trayUnlocked ? t('Codeyzer Pass · kasa açık') : t('Codeyzer Pass · kasa kilitli');
}

/**
 * Kasa açıldı ya da kilitlendi: simge değişir. Arayüz süreci yeniden yüklenir, çöker ya da pencere kapanırsa kasa
 * bellekte kalmaz, simge kilitli hâline döner (arayüz yeniden açılınca durumunu kendisi bildirir).
 */
function setTrayUnlocked(unlocked: boolean): void {
  if (trayUnlocked === unlocked) return;
  trayUnlocked = unlocked;
  if (!tray || tray.isDestroyed()) return;
  tray.setImage(trayImage(unlocked));
  tray.setToolTip(trayToolTip());
}

/** Kullanıcı uygulamadan çıktı (windowLeave.ts): otomatik kilit "Uygulamadan çıkınca" seçiliyse arayüz kilitler. */
function leftWindow(win: BrowserWindow | null = window): void {
  if (win && !win.isDestroyed() && !win.webContents.isDestroyed()) win.webContents.send('pencere:ayrildi');
}

/** Mac'in uygulama menüsündeki Gizle (⌘H): uygulama gizlenir, çıkış sayılır (windowLeave.ts › appHide). */
function hideApp(): void {
  if (windowEventEffect({ kind: 'appHide' }, mac).left) leftWindow();
  app.hide();
}

/** Arayüzdeki kasaya kilitlenme isteği (ekran kilidi, uyku, menü çubuğu simgesinin "Kasayı kilitle"si): her zaman kilitler. */
function requestLock(): void {
  if (window && !window.isDestroyed()) window.webContents.send('kasa:kilitle');
}

/**
 * Uygulama menüsünün "Kasayı kilitle"si (⌘L): klavye kısayolunun kuralıyla, açık pencerede (kaydedilmemiş form) kilitlemez;
 * karar arayüzde (vaultKeys.ts › menuLockAllowed, ARAYUZ_KURALLARI.md 5.15).
 */
function requestShortcutLock(): void {
  if (window && !window.isDestroyed()) window.webContents.send('kasa:kilitle-kisayol');
}

function loginItemSupported(): boolean {
  // Geliştirmede Electron'un kendisi kaydedilirdi; sadece paketlenmiş uygulamada anlamlı
  return app.isPackaged && (mac || process.platform === 'win32');
}

/**
 * Girişte gizli açılır. Windows kaydı yol ve argümanlarla birlikte karşılaştırır: durum aynı argümanlarla sorulmazsa kayıt
 * varken de kapalı görünür (Ayarlar'daki anahtar açılmıyordu).
 */
const LOGIN_ITEM = { args: [HIDDEN_START_FLAG] };

function setLoginItem(enabled: boolean): void {
  app.setLoginItemSettings({ openAtLogin: enabled, ...LOGIN_ITEM });
}

/** İlk açılışta girişte başlatma açılır; kullanıcı Ayarlar'dan kapatırsa bir daha dokunulmaz. */
async function applyLoginItemDefault(): Promise<void> {
  if (!loginItemSupported()) return;
  const marker = path.join(app.getPath('userData'), 'masaustu.json');
  try {
    await fs.access(marker);
  } catch {
    setLoginItem(true);
    await fs.writeFile(marker, JSON.stringify({ giristeBaslatAyarlandi: true }));
  }
}

/**
 * Windows: girişte başlatma kaydı başka bir yolu gösteriyorsa bu kopyaya çevrilir (4.0.2'de kurulum Program Files'a
 * taşındı; windows/loginItem.ts). Kaydın adı Electron'un varsayılan uygulama kimliğidir: `electron.app.<ürün adı>`.
 */
async function repairLoginItemPath(): Promise<void> {
  if (process.platform !== 'win32' || !loginItemSupported() || app.getLoginItemSettings(LOGIN_ITEM).openAtLogin) return;
  if (await repairLoginItem(`electron.app.${app.getName()}`, process.execPath, LOGIN_ITEM.args)) {
    console.log('[giriş] başlatma kaydı bu kopyaya çevrildi');
  }
}

/** Ağdan veya eklentiden gelen isteği arayüzdeki kasaya iletir ve cevabını bekler. */
function askRenderer<T>(channel: 'ag:istek' | 'eklenti:istek' | 'eklenti:onay', payload: unknown, timeoutMs: number): Promise<T> {
  const target = vaultWindow();
  if (!target) {
    return Promise.reject(new UserError('Kasa açık değil.'));
  }
  const id = randomUUID();
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      waitingReplies.delete(id);
      // Süresi dolan tarayıcı onayının penceresi arayüzde açık kalmasın (extensionApproval.ts › cancel)
      if (channel === 'eklenti:onay' && !target.isDestroyed()) target.webContents.send('eklenti:onay-bitti', id);
      reject(new UserError('Kasa cevap vermedi.'));
    }, timeoutMs);
    waitingReplies.set(id, { resolve: resolve as (reply: unknown) => void, reject, timer });
    target.webContents.send(channel, id, payload);
  });
}

function settleReply(event: IpcMainEvent, id: string, reply: unknown, error?: Error): void {
  const waiting = trusted(event) ? waitingReplies.get(id) : undefined;
  if (!waiting) return;
  waitingReplies.delete(id);
  clearTimeout(waiting.timer);
  if (error) waiting.reject(error);
  else waiting.resolve(reply);
}

/** Chrome eklentisi köprüsü: yerel soket, başlatıcı betik ve tarayıcı kaydı. */
async function connectExtension(): Promise<void> {
  const socketPath = extensionSocketPath(app.getPath('userData'));
  extensionBridge = new ExtensionBridge(
    socketPath,
    extensionClients,
    { answer: answerExtension, approve: approveExtension, verifyPeer: bridgePeerCheck() },
    // Windows'ta borunun sunucusu yardımcı programdır: bağlananın imzasını o denetler (H23)
    { windowsHelper: process.platform === 'win32' ? WINDOWS_HELPER : undefined, origins: EXTENSIONS, unpaired: unpairedExtension },
  );
  try {
    await extensionBridge.start();
    // Deneme profilleri gerçek kaydı ezmez; geliştirme sürümünde --kopru-kaydi ile deneme profili de kaydedilir
    const register = !profile || (development && process.argv.includes('--kopru-kaydi'));
    const windows = process.platform === 'win32';
    const launcher = windows
      ? await writeWindowsLauncher(app.getPath('userData'), socketPath, WINDOWS_HELPER)
      : await writeLauncher(app.getPath('userData'), socketPath, NATIVE_HOST);
    if (!register) return;
    const registerBrowsers = singleFlight(() =>
      windows ? registerWindowsNativeHost(app.getPath('userData'), launcher, EXTENSIONS) : registerNativeHost(launcher, EXTENSIONS),
    );
    await registerBrowsers();
    // Uygulama açıkken kurulan tarayıcı da kaydını alsın (Fedora 45'te Chrome sonradan kurulunca eklenti "açık değil"
    // diyordu, Aralık 2026): pencere öne gelince (eklentinin "Masaüstü uygulamasını aç" düğmesi de getirir) ve aralıkla
    // yeniden denenir. Değişmeyen kayda yazılmaz (nativeHost.ts), deneme birkaç dosya yoklaması ya da reg.exe sorgusudur.
    app.on('browser-window-focus', () => void registerBrowsers());
    setInterval(() => void registerBrowsers(), NATIVE_HOST_REFRESH_MS).unref();
  } catch (error) {
    console.error('[eklenti köprüsü]', error);
  }
}

/**
 * Mac otomatik doldurma uzantısının soketi (autofillBridge.ts). Sadece paketlenmiş uygulamada: uzantı ve uygulama grubu
 * yetkisi orada. Deneme profilleri gerçek uygulamanın soketini almaz. Klasör sistemden alınır, bağlanan süreç bizim
 * uzantımız değilse cevap verilmez.
 */
async function connectAutofill(): Promise<void> {
  if (!mac || !app.isPackaged || profile) return;
  const native = autofillModule();
  const folder = native?.groupContainer(AUTOFILL_GROUP);
  if (!native || !folder) {
    console.error('[otomatik doldurma] uygulama grubunun klasörü yok');
    return;
  }
  autofillBridge = new AutofillBridge(path.join(folder, AUTOFILL_SOCKET), {
    answer: answerExtension,
    verifyPeer: async (socket) => {
      const fd = socketDescriptor(socket);
      return fd !== undefined && native.verifyPeer(fd, ownCodeRequirement(AUTOFILL_EXTENSION_IDENTIFIER, development));
    },
  });
  try {
    await autofillBridge.start();
    native.log('otomatik doldurma soketi açıldı');
  } catch (error) {
    native.log(`otomatik doldurma soketi açılamadı: ${error instanceof Error ? error.message : String(error)}`);
    console.error('[otomatik doldurma]', error);
  }
}

function answerExtension(request: ExtensionRequest): Promise<ExtensionReply> {
  // Pencere yoksa (açılış sürüyor, uygulama kapanıyor ya da arayüz süreci öldü ve yeniden yükleniyor) kasa da yoktur
  if (!vaultWindow()) {
    if (request.type === 'durum') return Promise.resolve({ result: { unlocked: false } });
    if (request.type === 'kilitle') return Promise.resolve({ result: true });
    return Promise.resolve({ error: 'Kasa kilitli.' });
  }
  const timeout = request.type === 'kilit-ac' ? USER_REPLY_TIMEOUT_MS : EXTENSION_REPLY_TIMEOUT_MS;
  return askRenderer<ExtensionReply>('eklenti:istek', request, timeout);
}

/**
 * Yeni tarayıcı: pencere hazırlanır ama öne gelmez (approvalAttention.ts); kullanıcı simgeye ya da bildirime tıklayıp iki taraftaki
 * kodu karşılaştırır ve onaylar. Uygulama açılırken gelen istek
 * pencerenin yüklenmesini bekler; yüklenmezse "hazır değil" (ret değil, 30 sn'lik bekleme başlamaz).
 */
async function approveExtension(client: ExtensionClient, code: string): Promise<ApprovalAnswer> {
  approvalAttention.begin(client.name, code);
  try {
    if (!(await rendererReady(RENDERER_READY_WAIT_MS))) return APPROVAL_NOT_READY;
    return approvalAnswerOf(await askRenderer<unknown>('eklenti:onay', { name: client.name, code }, USER_REPLY_TIMEOUT_MS));
  } catch {
    return false;
  } finally {
    approvalAttention.end();
  }
}

/**
 * Onay penceresi hazır olur ama öne gelmez, odağı almaz (approvalAttention.ts): kullanıcı simgeye ya da bildirime tıklayınca
 * showWindow. Mac'te gizli pencere gizli kalır (showInactive de pencereyi öbürlerinin üstüne çıkarırdı); Dock simgesi zıplar,
 * tıklanınca 'activate' pencereyi açar. Windows'ta ve Linux'ta yanıp sönecek bir görev çubuğu düğmesi gerekir: gizli pencere
 * küçültülmüş görünür. Onay bitince kullanıcı açmadıysa yeniden gizlenir.
 */
function prepareApprovalWindow(): () => void {
  if (!app.isReady() || endToEnd) return () => {};
  if (!window || window.isDestroyed()) window = createWindow(false);
  else if (window.webContents.isCrashed()) window.webContents.reload();
  const win = window;
  if (mac || win.isVisible() || win.isMinimized()) return () => {};
  // Bu küçültme kullanıcının çıkışı değildir (windowLeave.ts › programmatic): kasa kilitlenmez
  approvalMinimized.mark(win);
  win.minimize();
  return () => {
    approvalMinimized.clear(win);
    if (!win.isDestroyed() && win.isMinimized()) win.hide();
  };
}

/** Dikkat isteği: Mac'te Dock simgesi zıplar (uygulama öndeyse sistem yok sayar), Windows'ta ve Linux'ta pencere yanıp söner. */
function attractAttention(): () => void {
  const dock = app.dock;
  if (mac && dock) {
    // Gizli çalışan uygulamada Dock simgesi onay için görünür, onay bitince kullanıcı pencereyi açmadıysa yeniden gizlenir
    return dockAttention(
      { isVisible: () => dock.isVisible(), show: () => dock.show(), hide: () => dock.hide(), bounce: () => dock.bounce('critical'), cancelBounce: (id) => dock.cancelBounce(id) },
      () => !!window && !window.isDestroyed() && (window.isVisible() || window.isMinimized())
    );
  }
  if (mac) return () => {};
  const win = window && !window.isDestroyed() ? window : null;
  win?.flashFrame(true);
  return () => {
    if (!win?.isDestroyed()) win?.flashFrame(false);
  };
}

/** Onayın sistem bildirimi; tıklanınca pencere öne gelir. Bildirimin nesnesi kapatılana kadar tutulur (tıklama kaybolmasın). */
function showApprovalNotification(body: string, onClick: () => void): (() => void) | undefined {
  if (!Notification.isSupported()) return undefined;
  const notification = new Notification({ title: 'Codeyzer Pass', body });
  notification.on('click', onClick);
  notification.show();
  return () => notification.close();
}

/** Pencere var ve yüklendi (vaultWindow); en çok timeoutMs beklenir. */
async function rendererReady(timeoutMs: number): Promise<boolean> {
  const until = Date.now() + timeoutMs;
  while (!vaultWindow()) {
    if (Date.now() >= until) return false;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return true;
}

function trusted(event: IpcMainInvokeEvent | IpcMainEvent): boolean {
  return isAppUrl(event.senderFrame?.url ?? '');
}

/**
 * IPC işleyicisi: sadece uygulamanın kendi sayfası çağırabilir. Hata düz nesne olarak döner (`failureOf`): iletisi, kodu
 * (iCloud'un ve Google Drive'ın reddi: arayüz durumu Ayarlar › İzinler'de gösterir) ve kullanıcı için yazılmış mı.
 */
function handle(channel: string, work: (...args: any[]) => unknown): void {
  ipcMain.handle(channel, async (event, ...args: unknown[]): Promise<BridgeResult<unknown>> => {
    if (!trusted(event)) {
      return { ok: false, message: 'Yetkisiz istek.' };
    }
    try {
      return { ok: true, value: await work(...args) };
    } catch (error) {
      return failureOf(error);
    }
  });
}

function checkBackgroundSecret(key: string): string {
  if (typeof key !== 'string' || !key.endsWith('.ag-sirlari')) {
    throw new Error('Bu sır doğrulamasız okunamaz.');
  }
  return key;
}

/** iCloud posta kutusu sadece macOS'ta, ağ yardımcısı üzerinden. */
function cloud(): NativePeerNetwork {
  // Uçtan uca testte kapalı: kullanıcının iCloud'una posta bölgesi açılmasın
  if (endToEnd || !(network instanceof NativePeerNetwork)) {
    throw new UserError('iCloud bu sistemde kullanılamıyor.');
  }
  return network;
}

function registerIpc(): void {
  handle('cihaz:ad', () => computerName());
  // Arayüzün dili: menüler ve sistem pencerelerinin metinleri (AGENTS.md 16.3)
  handle('dil:ayarla', (locale: unknown) => {
    if (!isLocale(locale)) return;
    setLocale(locale);
    applyMenus();
    // Bulunmuş sürümün notları yeni dilde
    updates.localeChanged();
  });
  // Güncelleme (updater.ts): ağ istekleri yalnız burada; arayüz durumu sorar ve kullanıcının isteğini iletir
  handle('guncelleme:durum', () => updates.state());
  handle('guncelleme:denetle', () => updates.check(true));
  handle('guncelleme:indir', () => updates.download());
  handle('guncelleme:kur', () => updates.install());
  handle('guncelleme:otomatik', (enabled: unknown) => {
    if (typeof enabled !== 'boolean') throw new Error('Geçersiz ayar.');
    updates.setAutoCheck(enabled);
  });
  handle('pano:yaz', (text: unknown, copy: unknown) => secretClipboard().write(...checkCopy(text, copy)));
  handle('pano:sil', () => secretClipboard().clear());
  // Doğrulama kodunun QR'ı: panodaki ekran görüntüsü, kullanıcı istediğinde; temizleme yalnız kullanıcı isteyince ve pano
  // hâlâ okunan görseli taşıyorsa (clipboard.ts › QrClipboard)
  handle('pano:gorsel', () => qrClipboard.read());
  handle('pano:gorsel-sil', () => qrClipboard.clearIfSame());
  handle('depo:al', (key: unknown) => fileStorage.getItem(key));
  handle('depo:yaz', (key: unknown, value: unknown) => fileStorage.setItem(key, value));
  handle('depo:sil', (key: unknown) => fileStorage.removeItem(key));
  handle('simge:sayfa', (url: unknown) => fetchIconPage(url));
  handle('simge:gorsel', (url: unknown) => fetchIconImage(url));
  handle('oneriler:durum', async () => ({ enabled: (await autofillModule()?.status()) ?? false }));
  handle('oneriler:yaz', async (identities: unknown) => Array.isArray(identities) && ((await autofillModule()?.replace(identities)) ?? false));
  handle('oneriler:actir', async () => (await autofillModule()?.requestEnable()) ?? false);
  handle('oneriler:ayarlar', async () => {
    // macOS 13'te sağlayıcının ayar sayfasını açan sistem çağrısı yok
    if (!(await autofillModule()?.openSettings())) await shell.openExternal('x-apple.systempreferences:com.apple.Passwords-Settings.extension');
  });
  // Doğrulama kodu kurulum bağlantısı bir kez verilir
  handle('kod:al', () => {
    const link = pendingCodeLink ?? null;
    pendingCodeLink = undefined;
    return link;
  });
  handle('sir:yontem', () => secrets.unlockMethod());
  handle('sir:hazir', () => secrets.unlockReadiness());
  handle('sir:kurulum', () => secrets.openUnlockSetup());
  // Sırlar arayüze gitmeden önce bekçi bir tarama daha yapar (Windows; memoryGuard.ts): kasa korunan süreçlerde açılır
  handle('sir:oku', async (key: string) => {
    await memoryGuard?.sweep();
    return secrets.load(key);
  });
  // Touch ID sorulmadan sadece ağ sırları okunur; kasa anahtarları bu yoldan istenemez
  handle('sir:arka-oku', async (key: string) => {
    await memoryGuard?.sweep();
    return secrets.load(checkBackgroundSecret(key), { prompt: false });
  });
  handle('sir:yaz', async (key: string, value: string) => {
    await memoryGuard?.sweep();
    return secrets.save(key, value);
  });
  handle('sir:sil', (key: string) => secrets.remove(key));
  handle('ag:baslat', (advertisement: DiscoveryAdvertisement) => network.serve(checkAdvertisement(advertisement)));
  handle('ag:ilan', (advertisement: DiscoveryAdvertisement) => network.updateAdvertisement(checkAdvertisement(advertisement)));
  handle('ag:durdur', () => network.stop());
  handle('ag:tara', (id: string) => network.browse(checkId(id)));
  handle('ag:taramayi-durdur', (id: string) => network.stopBrowse(checkId(id)));
  handle('ag:gonder', (endpoint: PeerEndpoint, envelope: SealedEnvelope) => network.exchange(endpoint, envelope));
  handle('ag:izin', () => network.localNetworkAccess());
  handle('ag:izni-yenile', () => network.recheck());
  handle('izin:durum', (kind: unknown) => permissionStatus(kind, PERMISSION_PATHS));
  handle('izin:iste', (kind: unknown) => requestPermission(kind, PERMISSION_PATHS));
  handle('izin:ayarlar', (page: unknown) => openSettingsPage(page));
  handle('dosya:kaydet', (file: unknown) => saveFile(window, file));
  handle('dosya:ac', (filter: unknown) => openFile(window, filter));
  // Geri bildirim (7.12): sayfa yalnız taslağı verir; adres, sürüm ve sistem bilgisi ana süreçte
  handle('geri-bildirim:gonder', (draft: unknown) => sendFeedback(draft));
  handle('bulut:durum', () => cloud().cloudAccount());
  handle('bulut:gonder', (recipient: string, letters: RawCloudLetter[]) => cloud().cloudSend(recipient, letters));
  handle('bulut:getir', (self: string, have?: string[]) => cloud().cloudFetch(self, have));
  handle('bulut:sil', (self: string, ids: string[]) => cloud().cloudRemove(self, ids));
  handle('bulut:isaretle', (self: string, ids: string[]) => cloud().cloudHold(self, ids));
  handle('bulut:kalan', (recipient: string, ids: string[]) => cloud().cloudLookup(recipient, ids));
  handle('bulut:abone', (self: string) => cloud().cloudSubscribe(self));
  // Google Drive posta kutusu: giriş ve belirteçler burada, arayüze sadece kısa ömürlü erişim belirteci gider
  const drive = new GoogleDrive(path.join(app.getPath('userData'), 'google-drive.bin'), fakeDrive);
  handle('drive:bagla', () => drive.connect());
  handle('drive:kes', () => drive.disconnect());
  handle('drive:belirtec', (refresh: unknown) => drive.token(refresh === true));
  handle('drive:istek', (request: DriveRequest) => drive.request(request));
  handle('pencere:gorunur', () => (window ? shownToUser(window.isVisible(), window.isMinimized()) : false));
  handle('eklenti:istemciler', () => extensionClients.list());
  handle('eklenti:eslesmemis', () => unpairedExtension.seen());
  handle('eklenti:istemciyi-kaldir', (id: unknown) => extensionClients.remove(id));
  // Bu cihazdaki kasa silinince (3.16): onaylı tarayıcılar ve bağlanmamış eklentinin izi
  handle('eklenti:istemcileri-sifirla', async () => {
    await Promise.all([extensionClients.clear(), unpairedExtension.clear()]);
  });
  handle('giris:durum', () => ({
    supported: loginItemSupported(),
    enabled: loginItemSupported() && app.getLoginItemSettings(LOGIN_ITEM).openAtLogin,
  }));
  handle('giris:ayarla', (enabled: boolean) => {
    if (!loginItemSupported()) throw new UserError('Girişte başlatma bu sürümde desteklenmiyor.');
    setLoginItem(enabled === true);
  });

  ipcMain.on('ag:cevap', (event, id: string, reply: SealedEnvelope | null, failed: boolean) =>
    settleReply(event, id, reply, failed ? new Error('İstek işlenemedi.') : undefined)
  );
  // Eklenti istekleri ve tarayıcı onayları aynı kanaldan döner
  ipcMain.on('eklenti:cevap', (event, id: string, reply: unknown) => settleReply(event, id, reply));
  // Kasa açıldı ya da kilitlendi (menü çubuğu simgesi); yalnız uygulamanın kendi sayfası bildirebilir
  ipcMain.on('kasa:durum', (event, unlocked: unknown) => {
    if (trusted(event)) setTrayUnlocked(unlocked === true);
  });
}

function checkAdvertisement(advertisement: DiscoveryAdvertisement): DiscoveryAdvertisement {
  const entries = Object.entries(advertisement?.txt ?? {});
  const valid =
    /^[A-Za-z0-9_-]{1,63}$/.test(advertisement?.instanceName ?? '') &&
    entries.length > 0 &&
    entries.length <= 32 &&
    entries.every(([key, value]) => /^[a-z0-9]{1,9}$/i.test(key) && typeof value === 'string' && value.length <= 250);
  if (!valid) {
    throw new Error('Geçersiz ilan.');
  }
  return advertisement;
}

function checkId(id: string): string {
  if (!/^[0-9a-f-]{36}$/i.test(id ?? '')) {
    throw new Error('Geçersiz tarama kimliği.');
  }
  return id;
}

function registerDeepLink(): void {
  if (process.defaultApp && process.argv[1]) {
    // Geliştirmede Electron ikili dosyası uygulama klasörüyle birlikte kaydedilir
    app.setAsDefaultProtocolClient(DEEP_LINK_SCHEME, process.execPath, [path.resolve(process.argv[1])]);
  } else {
    app.setAsDefaultProtocolClient(DEEP_LINK_SCHEME);
  }
}

/**
 * Uygulama menüsünden elle denetim: sonuç şeritte gösterilecekse (yeni sürüm, indiriliyor, hazır, indirme hatası) pencere
 * öne gelir; güncelse ya da denetlenemediyse sistemin kutusu söyler.
 */
async function checkFromMenu(): Promise<void> {
  const status = await updates.check(true);
  const outcome = menuCheckOutcome(status);
  if (outcome === 'showWindow') {
    showWindow();
    return;
  }
  app.focus({ steal: true });
  await dialog.showMessageBox({
    type: outcome === 'upToDate' ? 'info' : 'warning',
    message: outcome === 'upToDate' ? t('Codeyzer Pass güncel') : t('Güncellemeler kontrol edilemedi'),
    detail: outcome === 'upToDate' ? t('{version} en son sürüm.', { version: app.getVersion() }) : t('İnternet bağlantını kontrol edip yeniden dene.'),
    buttons: [t('Tamam')],
  });
}

/** Menü çubuğu simgesinin menüsü, o anki dilde. */
function trayMenu(): Menu {
  return Menu.buildFromTemplate([
    { label: t("Codeyzer Pass'i aç"), click: () => showWindow() },
    { label: t('Kasayı kilitle'), click: () => requestLock() },
    { type: 'separator' },
    { label: t("Codeyzer Pass'ten çık"), click: () => app.quit() },
  ]);
}

/** Uygulama menüsü ve menü çubuğu simgesinin menüsü: açılışta ve arayüzün dili değişince (AGENTS.md 16.3). */
function applyMenus(): void {
  Menu.setApplicationMenu(buildMenu());
  tray?.setContextMenu(trayMenu());
  tray?.setToolTip(trayToolTip());
}

function buildMenu(): Menu {
  const template: MenuItemConstructorOptions[] = [
    ...(mac
      ? [
          {
            label: 'Codeyzer Pass',
            submenu: [
              { role: 'about', label: t('Codeyzer Pass Hakkında') },
              ...(updates.state().supported
                ? [{ label: t('Güncellemeleri Kontrol Et…'), click: () => void checkFromMenu() } satisfies MenuItemConstructorOptions]
                : []),
              { type: 'separator' },
              { label: t('Kasayı kilitle'), accelerator: 'CmdOrCtrl+L', click: () => requestShortcutLock() },
              { type: 'separator' },
              // Rolü değil kendi tıklaması: Gizle çıkış sayılır (otomatik kilit "Uygulamadan çıkınca"), Electron'da uygulamanın
              // gizlenme olayı yok
              { label: t("Codeyzer Pass'i Gizle"), accelerator: 'Command+H', click: () => hideApp() },
              { role: 'hideOthers', label: t('Diğerlerini Gizle') },
              { role: 'unhide', label: t('Tümünü Göster') },
              { type: 'separator' },
              { role: 'quit', label: t("Codeyzer Pass'ten Çık") },
            ],
          } satisfies MenuItemConstructorOptions,
        ]
      : []),
    {
      label: t('Düzen'),
      submenu: [
        { role: 'undo', label: t('Geri Al') },
        { role: 'redo', label: t('Yinele') },
        { type: 'separator' },
        { role: 'cut', label: t('Kes') },
        { role: 'copy', label: t('Kopyala') },
        { role: 'paste', label: t('Yapıştır') },
        { role: 'selectAll', label: t('Tümünü Seç') },
      ],
    },
    {
      label: t('Pencere'),
      submenu: [
        { role: 'minimize', label: t('Küçült') },
        { role: 'close', label: t('Kapat') },
        ...(development
          ? [
              { type: 'separator' } satisfies MenuItemConstructorOptions,
              { role: 'reload', label: t('Yeniden Yükle') } satisfies MenuItemConstructorOptions,
              { role: 'toggleDevTools', label: t('Geliştirici Araçları') } satisfies MenuItemConstructorOptions,
            ]
          : []),
      ],
    },
  ];
  return Menu.buildFromTemplate(template);
}
