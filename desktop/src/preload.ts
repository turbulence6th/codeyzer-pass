import { contextBridge, ipcRenderer } from 'electron';
import type { CodeyzerDesktopBridge } from '../../src/services/desktop/desktopBridge';
import { BridgeResult, valueOf } from '../../src/services/desktop/bridgeErrors';
import { GOOGLE_DESKTOP_CLIENT } from './googleConfig';
import { errorReply, errorReplyOf } from '../../src/services/desktopLink/protocol';
import type { ExtensionRequest, ExtensionRequestHandler } from '../../src/services/desktopLink/protocol';
import type { ExtensionApproval } from '../../src/services/extensionLink/ExtensionLinkService';
import type { LoginItemStatus } from '../../src/services/loginItem/LoginItemService';
import type { EnvelopeHandler, LocalNetworkAccess, PeerEndpoint, PeerMessage } from '../../src/services/peerNetwork/PeerNetworkService';
import type { UpdateStatus } from '../../src/services/update/UpdateService';

/**
 * Arayüze window.codeyzerDesktop olarak açılan köprü. Arayüz Node'a erişemez; her istek ana sürece IPC ile gider. Ana
 * süreç hatayı { ok: false, message, code, user } olarak döner, burada olduğu gibi reddedilir: contextBridge Error'ın
 * yalnız iletisini geçirir, kodu (iCloud'un ve Google Drive'ın reddi) ve sınıfı düşerdi (inceleme bulgusu E10). Sayfa
 * onu yeniden Error'a çevirir (`getDesktopBridge` › `withPageErrors`).
 */
async function call<T>(channel: string, ...args: unknown[]): Promise<T> {
  return valueOf((await ipcRenderer.invoke(channel, ...args)) as BridgeResult<T>);
}

let envelopeHandler: EnvelopeHandler | undefined;
const browsers = new Map<string, { found(endpoint: PeerEndpoint): void; lost?(address: string): void }>();

// Ağdan gelen zarf arayüzdeki çekirdeğe verilir, cevabı ana sürece döner
ipcRenderer.on('ag:istek', (_event, id: string, envelope: PeerMessage) => {
  const handler = envelopeHandler;
  if (!handler) {
    ipcRenderer.send('ag:cevap', id, null, true);
    return;
  }
  handler(envelope).then(
    (reply) => ipcRenderer.send('ag:cevap', id, reply ?? null, false),
    () => ipcRenderer.send('ag:cevap', id, null, true)
  );
});

ipcRenderer.on('ag:bulundu', (_event, browseId: string, endpoint: PeerEndpoint) => browsers.get(browseId)?.found(endpoint));
ipcRenderer.on('ag:kayboldu', (_event, browseId: string, address: string) => browsers.get(browseId)?.lost?.(address));

const accessListeners = new Set<(access: LocalNetworkAccess) => void>();

// Yerel ağ izni öğrenildi ya da değişti (ağ yardımcısı taramadan öğrenir)
ipcRenderer.on('ag:izin', (_event, access: LocalNetworkAccess) => accessListeners.forEach((onAccess) => onAccess(access)));

let extensionHandler: ExtensionRequestHandler | undefined;

// Chrome eklentisinin istekleri açık kasaya sorulur
ipcRenderer.on('eklenti:istek', (_event, id: string, request: ExtensionRequest) => {
  const handler = extensionHandler;
  if (!handler) {
    ipcRenderer.send('eklenti:cevap', id, errorReply('Kasa hazır değil.'));
    return;
  }
  handler(request).then(
    (reply) => ipcRenderer.send('eklenti:cevap', id, reply),
    (error: unknown) => ipcRenderer.send('eklenti:cevap', id, errorReplyOf(error, 'İstek işlenemedi.'))
  );
});

let approvalHandler: ((approval: ExtensionApproval) => Promise<boolean>) | undefined;

// Yeni tarayıcının bağlanma onayı arayüzde sorulur; arayüz hazır değilse reddedilir
ipcRenderer.on('eklenti:onay', (_event, id: string, approval: ExtensionApproval) => {
  const handler = approvalHandler;
  if (!handler) {
    ipcRenderer.send('eklenti:cevap', id, false);
    return;
  }
  handler(approval).then(
    (approved) => ipcRenderer.send('eklenti:cevap', id, approved === true),
    () => ipcRenderer.send('eklenti:cevap', id, false)
  );
});

const lockListeners = new Set<() => void>();

// Ekran kilidi, uyku, menü çubuğu veya kısayoldan gelen kilit isteği
ipcRenderer.on('kasa:kilitle', () => lockListeners.forEach((onLock) => onLock()));

const wakeListeners = new Set<() => void>();

// Bilgisayar uykudan uyandı
ipcRenderer.on('sistem:uyandi', () => wakeListeners.forEach((onWake) => onWake()));

const visibleListeners = new Set<() => void>();
const cloudListeners = new Set<() => void>();

// iCloud yeni mektup bildirdi (ağ yardımcısı CloudKit bildirimini aldı)
ipcRenderer.on('bulut:yeni', () => cloudListeners.forEach((onIncoming) => onIncoming()));

// Pencere gösterildi (menü çubuğu, Dock, eklenti onayı); gizli açılan pencerede sayfa bunu kendisi bilemez
ipcRenderer.on('pencere:gosterildi', () => visibleListeners.forEach((onVisible) => onVisible()));

const codeLinkListeners = new Set<() => void>();

// macOS bir doğrulama kodu kurulum bağlantısını (otpauth) bu uygulamaya açtırdı; bağlantı ana süreçten alınır
ipcRenderer.on('kod:baglanti', () => codeLinkListeners.forEach((take) => take()));

const updateListeners = new Set<(status: UpdateStatus) => void>();

// Güncellemenin durumu değişti (ana süreç denetler, indirir ve kurar: updater.ts)
ipcRenderer.on('guncelleme:olay', (_event, status: UpdateStatus) => updateListeners.forEach((listener) => listener(status)));

const bridge: CodeyzerDesktopBridge = {
  os: process.platform === 'darwin' ? 'macos' : process.platform === 'win32' ? 'windows' : 'linux',
  deviceName: () => call('cihaz:ad'),
  setLocale: (locale) => call('dil:ayarla', locale),
  secrets: {
    unlockMethod: () => call('sir:yontem'),
    unlockReadiness: () => call('sir:hazir'),
    openUnlockSetup: () => call('sir:kurulum'),
    load: (key) => call('sir:oku', key),
    save: (key, value) => call('sir:yaz', key, value),
    loadBackground: (key) => call('sir:arka-oku', key),
    saveBackground: (key, value) => call('sir:yaz', key, value),
    remove: (key) => call('sir:sil', key),
  },
  permissions: {
    status: (kind) => call('izin:durum', kind),
    request: (kind) => call('izin:iste', kind),
    openSettings: (page) => call('izin:ayarlar', page),
  },
  files: {
    save: (file) => call('dosya:kaydet', file),
    open: (filter) => call('dosya:ac', filter),
  },
  feedback: {
    send: (draft) => call('geri-bildirim:gonder', draft),
  },
  drive: {
    supported: Boolean(GOOGLE_DESKTOP_CLIENT.id),
    connect: () => call('drive:bagla'),
    disconnect: () => call('drive:kes'),
    token: (refresh) => call('drive:belirtec', refresh),
    request: (request) => call('drive:istek', request),
  },
  cloudPost: {
    accountStatus: () => call('bulut:durum'),
    send: (recipient, letters) => call('bulut:gonder', recipient, letters),
    fetch: (self) => call('bulut:getir', self),
    remove: (self, ids) => call('bulut:sil', self, ids),
    remaining: (recipient, ids) => call('bulut:kalan', recipient, ids),
    subscribe: (self) => call('bulut:abone', self),
    onIncoming: (handler) => {
      cloudListeners.add(handler);
      return () => cloudListeners.delete(handler);
    },
  },
  network: {
    serve: async (advertisement, handler) => {
      envelopeHandler = handler;
      await call('ag:baslat', advertisement);
    },
    updateAdvertisement: (advertisement) => call('ag:ilan', advertisement),
    stop: async () => {
      envelopeHandler = undefined;
      browsers.clear();
      await call('ag:durdur');
    },
    browse: async (onFound, onLost) => {
      // Dinleyici taramadan önce kaydedilir ki ilk bulunanlar kaçmasın
      const id = crypto.randomUUID();
      browsers.set(id, { found: onFound, lost: onLost });
      await call('ag:tara', id);
      return () => {
        browsers.delete(id);
        void call('ag:taramayi-durdur', id);
      };
    },
    exchange: (endpoint, envelope) => call('ag:gonder', endpoint, envelope),
    localNetworkAccess: () => call('ag:izin'),
    onLocalNetworkAccess: (handler) => {
      accessListeners.add(handler);
      return () => accessListeners.delete(handler);
    },
    recheckLocalNetwork: () => call('ag:izni-yenile'),
  },
  clipboard: {
    write: (text, copy) => call('pano:yaz', text, copy),
    clear: () => call('pano:sil'),
  },
  storage: {
    getItem: (key) => call('depo:al', key),
    setItem: (key, value) => call('depo:yaz', key, value),
    removeItem: (key) => call('depo:sil', key),
  },
  siteIcons: {
    page: (url) => call('simge:sayfa', url),
    image: (url) => call('simge:gorsel', url),
  },
  autofill: {
    status: () => call('oneriler:durum'),
    updateIdentities: (identities) => call('oneriler:yaz', identities),
    requestEnable: () => call('oneriler:actir'),
    openSettings: () => call('oneriler:ayarlar'),
  },
  codeLinks: {
    subscribe: (onLink) => {
      const take = () => void call<string | null>('kod:al').then((link) => link && onLink(link), () => undefined);
      codeLinkListeners.add(take);
      // Uygulama bağlantıyla açıldıysa bağlantı, sayfa yüklenmeden gelmiş ve beklemektedir
      take();
      return () => codeLinkListeners.delete(take);
    },
  },
  extension: {
    listen: (handler) => {
      extensionHandler = handler;
    },
    onApproval: (handler) => {
      approvalHandler = handler;
    },
    clients: () => call('eklenti:istemciler'),
    removeClient: (id) => call('eklenti:istemciyi-kaldir', id),
    resetClients: () => call('eklenti:istemcileri-sifirla'),
  },
  loginItem: {
    status: () => call<LoginItemStatus>('giris:durum'),
    setEnabled: (enabled) => call('giris:ayarla', enabled),
  },
  updates: {
    state: () => call('guncelleme:durum'),
    onStatus: (listener) => {
      updateListeners.add(listener);
      return () => updateListeners.delete(listener);
    },
    check: () => call('guncelleme:denetle'),
    download: () => call('guncelleme:indir'),
    install: () => call('guncelleme:kur'),
    setAutoCheck: (enabled) => call('guncelleme:otomatik', enabled),
  },
  lockSignal: {
    subscribe: (onLock) => {
      lockListeners.add(onLock);
      return () => {
        lockListeners.delete(onLock);
      };
    },
    onWake: (onWake) => {
      wakeListeners.add(onWake);
      return () => {
        wakeListeners.delete(onWake);
      };
    },
  },
  visibility: {
    isVisible: () => call<boolean>('pencere:gorunur'),
    onVisible: (handler) => {
      visibleListeners.add(handler);
      return () => {
        visibleListeners.delete(handler);
      };
    },
  },
};

contextBridge.exposeInMainWorld('codeyzerDesktop', bridge);
