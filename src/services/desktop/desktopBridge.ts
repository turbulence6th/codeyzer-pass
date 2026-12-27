import type { Locale } from '../../i18n';
import type { SecretStore } from '../secretStore/SecretStore';
import type { RawImage } from '../siteIcon/SiteIconService';
import type { StorageService } from '../storage/StorageService';
import type { PeerNetworkService } from '../peerNetwork/PeerNetworkService';
import type { ExtensionLinkService } from '../extensionLink/ExtensionLinkService';
import type { LoginItemService } from '../loginItem/LoginItemService';
import type { LockSignalService } from '../lockSignal/LockSignalService';
import type { VisibilityService } from '../visibility/VisibilityService';
import type { CloudAccount, CloudBoxState, RawCloudLetter } from '../cloudPost/CloudPostService';
import type { DriveRequest, DriveResponse } from '../cloudPost/DriveCloudPostService';
import type { CodeLinkService } from '../codeLink/CodeLinkService';
import type { AutofillIdentity } from '../autofill/AutofillService';
import type { PermissionService } from '../permissions/PermissionService';
import type { FileFilter, OpenedFile, SavedFile } from '../files/FileService';
import type { UpdateService } from '../update/UpdateService';
import type { FeedbackDraft } from '../../app/feedback';
import { withPageErrors } from './bridgeErrors';
import type { ClipboardClearResult } from '../qrScanner/QrScannerService';

export type DesktopOs = 'macos' | 'windows' | 'linux';

/**
 * Electron preload betiğinin contextBridge ile window.codeyzerDesktop altında sunduğu API.
 * Arayüz Node ve işletim sistemi API'lerine doğrudan erişmez. İşletim sistemine özgü işler ana süreçte,
 * macOS / Windows / Linux implementasyonlarıyla yapılır:
 * - secrets: safeStorage (Keychain, DPAPI, libsecret); macOS'ta Touch ID ya da Mac parolası
 * - network: mDNS ilanı ve taraması, TCP ile zarf alışverişi; yerel ağ izni (macOS: ağ yardımcısı taramadan öğrenir)
 * - extension: Chrome eklentisinin native messaging istekleri ve bağlanma onayları
 * - loginItem: oturum açılışında başlatma; lockSignal: ekran kilidi, uyku ve menü çubuğundan kilit istekleri
 * - visibility: pencere gerçekten görünüyor mu (gizli başlayan pencerede sayfa bunu kendisi bilemez)
 * - cloudPost: iCloud posta kutusu (sadece macOS; iCloud'a ağ yardımcısı erişir)
 * - drive: Google Drive posta kutusu (isteğe bağlı; giriş, belirteçler ve HTTP ana süreçte: desktop/src/googleDrive.ts)
 * - codeLinks: macOS'un bu uygulamaya açtırdığı doğrulama kodu kurulum bağlantıları (otpauth)
 * - autofill: macOS otomatik doldurması; önerileri ana süreçteki yerel modül sisteme yazar (desktop/mac/oneriler)
 * - storage: kasanın kalıcı deposu (dosyalar; tarayıcı deposunun birkaç MB'lık sınırı yok)
 * - siteIcons: site simgesi istekleri (ana süreç; sayfa kaynaklar arası kısıtla kendisi okuyamaz)
 * - permissions: güvenlik duvarı ve Sistem Ayarları'nın izin sayfaları (Ayarlar › İzinler; bilgisayarda kamera yok)
 * - files: sistemin kaydetme ve açma pencereleriyle kullanıcının seçtiği dosya (şifreli yedek)
 * - clipboard: parola ve kodun panosu; ana süreç yazar ve siler (desktop/src/clipboard.ts, inceleme bulgusu H6); QR'ın
 *   ekran görüntüsü panodan okunur
 * - updates: GitHub Releases'tan güncelleme; denetim, indirme ve kurulum ana süreçte (desktop/src/updater.ts, 7.11)
 * - feedback: kullanıcının geri bildirimi; ana süreç sabit adrese gönderir, sürüm ve sistem bilgisini ekler
 *   (desktop/src/feedback.ts, 7.12)
 */
export interface CodeyzerDesktopBridge {
  /** Ana süreçteki process.platform'dan gelir; tema ve etiketler buna göre uyarlanır. */
  readonly os: DesktopOs;
  deviceName(): Promise<string>;
  /** Arayüzün dili: ana süreç menüleri ve sistem pencerelerinin metinlerini bu dilde yazar (AGENTS.md 16.3). */
  setLocale(locale: Locale): Promise<void>;
  secrets: SecretStore;
  network: Omit<PeerNetworkService, 'isSupported'>;
  extension: Omit<ExtensionLinkService, 'isSupported'>;
  loginItem: LoginItemService;
  updates: UpdateService;
  lockSignal: LockSignalService;
  visibility: Omit<VisibilityService, 'reachableWhenHidden'>;
  codeLinks: CodeLinkService;
  autofill: {
    status(): Promise<{ enabled: boolean }>;
    /** Otomatik doldurma kapalıyken ya da modül yokken (geliştirme sürümü) false. */
    updateIdentities(identities: AutofillIdentity[]): Promise<boolean>;
    requestEnable(): Promise<boolean>;
    openSettings(): Promise<void>;
  };
  /**
   * Pano: ana süreç yazar ve siler (odak istemez). concealed: parola ve kod (bu cihazda kalır, pano geçmişine ve pano
   * yöneticilerine gitmez); clearAfterSeconds: dolunca pano hâlâ yazılanı taşıyorsa silinir. clear: kilitte, hemen.
   * readImage: panodaki görselin baytları (doğrulama kodunun QR'ı, DOGRULAMA_KODLARI.md 3.10); görsel yoksa null.
   * clearImage: pano hâlâ okunan görseli taşıyorsa temizler (kullanıcı isteyince) ve yeniden okuyarak sonucu söyler.
   */
  clipboard: {
    write(text: string, copy: { concealed: boolean; clearAfterSeconds?: number }): Promise<void>;
    clear(): Promise<void>;
    readImage(): Promise<Uint8Array | null>;
    clearImage(): Promise<ClipboardClearResult>;
  };
  /** Kalıcı depo: kullanıcı veri klasöründe dosyalar (ana süreç, desktop/src/fileStorage.ts). */
  storage: StorageService;
  siteIcons: {
    page(url: string): Promise<{ url: string; html: string } | null>;
    image(url: string): Promise<RawImage | null>;
  };
  permissions: Pick<PermissionService, 'status' | 'request' | 'openSettings'>;
  files: {
    /** Kullanıcı pencereden vazgeçerse false. */
    save(file: SavedFile): Promise<boolean>;
    /** Kullanıcı pencereden vazgeçerse null. */
    open(filter: FileFilter): Promise<OpenedFile | null>;
  };
  /** Geri bildirim: sayfa yalnız taslağı verir (metin, cevap adresi, ekran görüntüsü); sunucunun reddi kullanıcı hatasıdır. */
  feedback: {
    send(draft: FeedbackDraft): Promise<void>;
  };
  cloudPost: {
    accountStatus(): Promise<CloudAccount>;
    /** Reddedilen gönderimin hatası kodunu taşır (icloud-dolu, icloud-hesap). */
    send(recipient: string, letters: RawCloudLetter[]): Promise<void>;
    /** have: gelen kutusundakiler; "alındı" diye işaretli olanlardan bunlar verilmez (POSTA_VE_BULUT.md 3.12 › Alındı işareti). */
    fetch(self: string, have?: string[]): Promise<RawCloudLetter[]>;
    remove(self: string, ids: string[]): Promise<void>;
    /** Gelen kutusuna alınan mektuplar "alındı" diye işaretlenir. */
    hold(self: string, ids: string[]): Promise<void>;
    /** Alıcının kutusunda bekleyenler ve işaretliler. */
    lookup(recipient: string, ids: string[]): Promise<CloudBoxState>;
    subscribe(self: string): Promise<void>;
    /** iCloud yeni mektup bildirdi; dönen fonksiyon dinlemeyi bırakır. */
    onIncoming(handler: () => void): () => void;
  };
  drive: {
    /** Bu sürümde Google istemcisi tanımlı mı (desktop/src/googleConfig.ts). */
    readonly supported: boolean;
    /** Google'ın sayfası sistem tarayıcısında açılır; izin verilince biter. */
    connect(): Promise<void>;
    disconnect(): Promise<void>;
    /** Kısa ömürlü erişim belirteci; bağlı değilse 'drive-hesap' kodlu hata. */
    token(refresh: boolean): Promise<string>;
    /** Sadece Google'ın adreslerine. */
    request(request: DriveRequest): Promise<DriveResponse>;
  };
}

declare global {
  interface Window {
    codeyzerDesktop?: CodeyzerDesktopBridge;
  }
}

/** Köprü; ana sürecin hataları kodlarıyla yeniden Error olur (`bridgeErrors.ts`, inceleme bulgusu E10). */
export function getDesktopBridge(): CodeyzerDesktopBridge {
  const bridge = window.codeyzerDesktop;
  if (!bridge) {
    throw new Error('Masaüstü köprüsü bulunamadı.');
  }
  return withPageErrors(bridge);
}
