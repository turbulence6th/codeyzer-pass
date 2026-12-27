import { StorageService } from './storage/StorageService';
import { getStorageService } from './storage/storageServiceFactory';
import { SecretStore } from './secretStore/SecretStore';
import { getSecretStore } from './secretStore/secretStoreFactory';
import { ClipboardService } from './clipboard/ClipboardService';
import { getClipboardService } from './clipboard/clipboardServiceFactory';
import { DeviceInfoService } from './deviceInfo/DeviceInfoService';
import { getDeviceInfoService } from './deviceInfo/deviceInfoServiceFactory';
import { PeerNetworkService } from './peerNetwork/PeerNetworkService';
import { getPeerNetworkService } from './peerNetwork/peerNetworkServiceFactory';
import { QrScannerService } from './qrScanner/QrScannerService';
import { getQrScannerService } from './qrScanner/qrScannerServiceFactory';
import { ExtensionLinkService } from './extensionLink/ExtensionLinkService';
import { getExtensionLinkService } from './extensionLink/extensionLinkServiceFactory';
import { LoginItemService } from './loginItem/LoginItemService';
import { getLoginItemService } from './loginItem/loginItemServiceFactory';
import type { UpdateService } from './update/UpdateService';
import { getUpdateService } from './update/updateServiceFactory';
import { CodeLinkService } from './codeLink/CodeLinkService';
import { getCodeLinkService } from './codeLink/codeLinkServiceFactory';
import { LockSignalService } from './lockSignal/LockSignalService';
import { getLockSignalService } from './lockSignal/lockSignalServiceFactory';
import { VisibilityService } from './visibility/VisibilityService';
import { getVisibilityService } from './visibility/visibilityServiceFactory';
import { AutofillService } from './autofill/AutofillService';
import { getAutofillService } from './autofill/autofillServiceFactory';
import type { SiteIconService } from './siteIcon/SiteIconService';
import { getSiteIconService } from './siteIcon/siteIconServiceFactory';
import { CloudPostService } from './cloudPost/CloudPostService';
import { getCloudPostService } from './cloudPost/cloudPostServiceFactory';
import type { DriveTransport } from './cloudPost/DriveCloudPostService';
import { getDriveTransport } from './cloudPost/driveTransportFactory';
import type { PermissionService } from './permissions/PermissionService';
import type { FileService } from './files/FileService';
import { getFileService } from './files/fileServiceFactory';
import { getPermissionService } from './permissions/permissionServiceFactory';
import type { ScreenCaptureService } from './screenCapture/ScreenCaptureService';
import { getScreenCaptureService } from './screenCapture/screenCaptureServiceFactory';
import type { FeedbackService } from './feedback/FeedbackService';
import type { ReviewService } from './review/ReviewService';
import { getReviewService } from './review/reviewServiceFactory';
import { getFeedbackService } from './feedback/feedbackServiceFactory';
import type { KemBackendSource } from '../core/crypto/kem';
import { getPlatformKemBackends } from './kem/kemBackendFactory';
import type { DsaBackendSource } from '../core/crypto/dsa';
import { getPlatformDsaBackends } from './dsa/dsaBackendFactory';
import { getUiPlatform, UiPlatform } from './uiPlatform';
import { devProfileSuffix } from './devProfile';

/**
 * Uygulamanın kullandığı platforma özgü servislerin tamamı. Her servis kendi fabrikasında,
 * çalışılan platforma göre seçilir; gerekirse o implementasyon yerel koda (Capacitor eklentisi,
 * Electron köprüsü) bağlanır. Testler bu yapının bellek içi bir karşılığını verir.
 */
export interface AppPlatform {
  ui: UiPlatform;
  /** Kalıcı depo anahtarlarının öneki; geliştirmede ?profil= ile sekmeler ayrılır. */
  namespace: string;
  storage: StorageService;
  secrets: SecretStore;
  clipboard: ClipboardService;
  device: DeviceInfoService;
  network: PeerNetworkService;
  qrScanner: QrScannerService;
  /** Masaüstünde Chrome eklentisinin istekleri. */
  extensionLink: ExtensionLinkService;
  /** Masaüstünde oturum açılışında başlatma. */
  loginItem: LoginItemService;
  /** Masaüstünün GitHub Releases'tan güncellenmesi (diğer platformlarda mağaza günceller: desteklenmez). */
  updates: UpdateService;
  /** Ekran kilidi, uyku ve menü çubuğundan gelen kilit istekleri. */
  lockSignals: LockSignalService;
  /** Uygulama kullanıcının önünde mi; kilit ekranı doğrulamayı buna göre ister. */
  visibility: VisibilityService;
  /** İşletim sisteminin otomatik doldurması (iOS uzantısı). */
  autofill: AutofillService;
  /** iCloud posta kutusu (iPhone ve Mac): mühürlü mektuplar evden uzakta da taşınır. */
  cloudPost: CloudPostService;
  /** Google Drive bağlantısı (Android ve masaüstü; isteğe bağlı posta kutusu, kullanıcı açar). */
  drive: DriveTransport;
  /** İşletim sisteminin açtırdığı doğrulama kodu kurulum bağlantıları (Mac). */
  codeLinks: CodeLinkService;
  siteIcons: SiteIconService;
  /** Sistem izinleri (kamera, Face ID, arka planda yenileme) ve ilgili sistem ayarını açmak (Ayarlar › İzinler). */
  permissions: PermissionService;
  /** Kullanıcının seçtiği yere dosya kaydetme ve seçtiği dosyayı açma (şifreli yedek). */
  files: FileService;
  /** Uygulamanın ekranının ekran görüntüsüne ve kaydına kapatılması (Android; Ayarlar › Güvenlik). */
  screenCapture: ScreenCaptureService;
  /** Kullanıcının geri bildirimi (Ayarlar › Destek; şimdilik masaüstünde, MASAUSTU_UYGULAMASI.md 7.12). */
  feedback: FeedbackService;
  /** Mağazanın kendi değerlendirme penceresi (iPhone ve Android; ne zaman isteneceği src/app/reviewPrompt.ts). */
  review: ReviewService;
  /**
   * Platformun kendi KEM'leri, algoritma başına: tarayıcı motoru WebCrypto'da desteklemezken (iPhone'da CryptoKit, iOS 26 ve
   * sonrası); yoksa yok. Çekirdek her algoritmada önce WebCrypto'yu dener (kem.ts › chooseKemBackend).
   */
  kem?: KemBackendSource;
  /**
   * Platformun kendi imza algoritmaları, algoritma başına: tarayıcı motoru WebCrypto'da desteklemezken (iPhone'da CryptoKit,
   * iOS 26 ve sonrası); yoksa yok. Çekirdek her algoritmada önce WebCrypto'yu dener (dsa.ts › chooseDsaBackend).
   */
  dsa?: DsaBackendSource;
}

export function createAppPlatform(): AppPlatform {
  return {
    ui: getUiPlatform(),
    namespace: `codeyzer${devProfileSuffix()}`,
    storage: getStorageService(),
    secrets: getSecretStore(),
    clipboard: getClipboardService(),
    device: getDeviceInfoService(),
    network: getPeerNetworkService(),
    qrScanner: getQrScannerService(),
    extensionLink: getExtensionLinkService(),
    loginItem: getLoginItemService(),
    updates: getUpdateService(),
    lockSignals: getLockSignalService(),
    visibility: getVisibilityService(),
    autofill: getAutofillService(),
    cloudPost: getCloudPostService(),
    drive: getDriveTransport(),
    codeLinks: getCodeLinkService(),
    siteIcons: getSiteIconService(),
    permissions: getPermissionService(),
    files: getFileService(),
    screenCapture: getScreenCaptureService(),
    feedback: getFeedbackService(),
    review: getReviewService(),
    kem: getPlatformKemBackends(),
    dsa: getPlatformDsaBackends(),
  };
}
