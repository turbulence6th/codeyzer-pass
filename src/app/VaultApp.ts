import {
  ALGORITHMS,
  base64UrlToBytes,
  bytesToBase64Url,
  bytesToUtf8,
  canonicalJson,
  chooseDsaBackend,
  chooseKemBackend,
  conflictKey,
  deriveSignatureSeed,
  DeviceIdentity,
  generateKemKeyPair,
  HybridLogicalClock,
  JoinerCode,
  kemSpecs,
  LocalCipher,
  LocalFingerprint,
  MemoryRecordStore,
  MemoryRegistryStore,
  openBox,
  PAIRING_FAILED,
  PairingSession,
  parseInvitation,
  parseJoinerCode,
  openBackup,
  sealBackup,
  calibrateBackupIterations,
  storedKnowledge,
  arrivalOf,
  knowledgeDigest,
  signatureSpecs,
  specOf,
  SyncEngine,
  UserError,
  parseOtpAuth,
  totp,
  isAppVersion,
} from '../core';
import type { AlgorithmTable, DsaBackend, KemBackend, KemSpec, SignatureSpec } from '../core';
import type { BackupContents, DevicePublicInfo, EngineChange, ExportedDeviceIdentity, Knowledge, MigrationBatch, RecordArrival, RecordPayload, RecordWrite, RemoteRemoval, InboxReport, SeenClaim, StoredBlob, StoredRecord, VaultRecord } from '../core';
import type { AppPlatform } from '../services/appPlatform';
import type { VisibilityService } from '../services/visibility/VisibilityService';
import type { UpdateService } from '../services/update/UpdateService';
import type { AutofillService } from '../services/autofill/AutofillService';
import type { ExtensionApproval, ExtensionLinkService } from '../services/extensionLink/ExtensionLinkService';
import { SecretLostError, UNLOCK_READY } from '../services/secretStore/SecretStore';
import type { UnlockMethod, UnlockReadiness } from '../services/secretStore/SecretStore';
import { cloudIssueOf, DRIVE_CONNECT_FAILED } from '../services/cloudPost/CloudPostService';
import type { CloudIssue, CloudKind } from '../services/cloudPost/CloudPostService';
import { DriveCloudPostService } from '../services/cloudPost/DriveCloudPostService';
import { AppSettings, DEFAULT_SETTINGS, idleLockMinutes, normalizeSettings } from './settings';
import { calmOf, ReviewPrompter } from './reviewPrompt';
import type { ReviewService } from '../services/review/ReviewService';
import { LeaveGuard } from './leaveLock';
import { announcesAway } from './liveTracker';
import { BACKUP_RULE_PARAMS, backupFileName, backupPasswordProblem, RestorePlan, restorePlan } from './backup';
import { StorageConflictStore, StorageRecordStore, StorageRegistryStore } from './storageStores';
import { conflictInfo, type RecordConflictInfo } from './recordConflicts';
import { deletedAtOf, deletedDisplayOf, deletedInfoName, deletedInfoOf, isExpired, readDeletedDisplay, sortDeleted, StorageDeletedStore } from './recentlyDeleted';
import type { DeletedDisplay, DeletedEntry, DeletedRecordInfo } from './recentlyDeleted';
import { BOX_EVIDENCE_MS, mergeBoxes, PeerSyncInfo, SyncCoordinator } from './SyncCoordinator';
import type { InboxTable } from './SyncCoordinator';
import { deriveNetworkSecrets, emptySecrets, NetworkSecrets, parseSecrets, serializeSecrets } from './networkSecrets';
import { peerQuantum, selfQuantum } from './quantum';
import type { QuantumStatus } from './quantum';
import { InTransit, LetterLabel, PostOffice } from './postOffice';
import { lateVersions, onlyHere, PeerBehind, peerBehind, peerHas, reachOf, unacknowledged } from './reach';
import { anchorAt, anchorsOf, arrivalFloor, hasArrivalEvidence, legacyArrival, legacyMark, LegacyTrace, mergeEvidence, noteDigest, noteOps, parseArrivalLog, seenAt, seqOf } from './arrivals';
import { strandedStatus, unannouncedDevices } from './introductions';
import { deriveSeen, inboxFacts, inboxFactsOf, keptInboxFacts, mergeInboxFacts, mergeTransitive, reachSeqOf, receiveSeen, RETIRED_INBOX_FIELDS, seqViaOf, shortHash, transitiveOf } from './seen';
import type { ArrivalLog } from './arrivals';
import type { RepairInput, RepairOp } from './repair';
import { joinShowingCode, joinVault } from './joinVault';
import { siteOf, sortRecords } from './recordView';
import { createRecordSummarizer, PASSWORD_FINGERPRINT, readRecordInfo, summarizeRecord, toRecordSummaries } from './recordSummary';
import type { RecordInfo, RecordSummary } from './recordSummary';
import { ICON_CACHE_VERSION, isIcon, SiteIconCache, SiteIconEntry } from './siteIcons';
import { androidAppsOf, androidCertsOf, isAndroidPackageName, isPasskeyData, isWarningHidden, normalizeParolaPayload, PasskeyData, withAndroidApps, withAndroidCerts, withPasswordCheck, withWarningHidden } from '../types/Parola';
import type { ParolaData, ParolaMetadata } from '../types/Parola';
import { passkeyCandidates, passkeyChanges, passkeyMove } from './passkeys';
import { authenticatorAccounts, vaultOtpKeys } from './authenticatorImport';
import type { AuthenticatorAccount } from './authenticatorImport';
import { chromeCandidates, chromeImportPlan, parseChromePasswords } from './chromeImport';
import type { ChromeEntry, ChromeImportPlan } from './chromeImport';
import {
  parsePendingLogin,
  parsePendingStore,
  PENDING_LOGIN_CONTEXT,
  PENDING_LOGINS,
  pendingLoginCandidates,
  pendingLoginChanges,
  type PendingLoginAnswer,
  type PendingLoginChange,
  type PendingLoginEntry,
  type PendingLoginQuestion,
  SAVE_KEY,
  saveKeyStore,
} from './savedLogins';
import { messageOf } from './errorMessages';
import type { LanguageMode, MsgId } from '../i18n';
import { setLanguage, t } from '../i18n/locale';

export type VaultPlatform = Pick<
  AppPlatform,
  'namespace' | 'storage' | 'secrets' | 'clipboard' | 'device' | 'network' | 'cloudPost' | 'drive' | 'kem' | 'dsa' | 'screenCapture'
> & {
  /** Mağazanın değerlendirme penceresi (iPhone ve Android; reviewPrompt.ts). Yoksa ya da desteklenmiyorsa hiçbir şey sayılmaz. */
  review?: Pick<ReviewService, 'isSupported' | 'request' | 'version'>;
  /** Otomatik doldurma parolayı kaydetmeyi öneriyorsa (Android) servise bu cihazın açık anahtarı bırakılır. */
  autofill?: Pick<AutofillService, 'saveLogins' | 'onLoginsPending'>;
  /** Güncellemeleri kendiliğinden kontrol et ayarı ana sürece bildirilir (masaüstü; ayar cihaza özel, autoUpdateCheck). */
  updates?: Pick<UpdateService, 'setAutoCheck'>;
  /**
   * Masaüstünün onayladığı tarayıcılar: bu cihazdaki kasa silinince unutulur (3.16); yeni tarayıcının onayı uygulamadan
   * geçer, onaylamak kimliği yeniden doğrular (approveExtension). Yoksa platformda tarayıcı bağlantısı yok.
   */
  extensionLink?: Pick<ExtensionLinkService, 'resetClients' | 'onApproval'>;
  /**
   * Uygulama gizliyken eşler ona ulaşabilir mi (masaüstü evet, telefon hayır): değilse uygulamadan çıkınca yakındaki eşlere
   * "ayrılıyorum" denir (onBackground). Yoksa denmez.
   */
  visibility?: Pick<VisibilityService, 'reachableWhenHidden'>;
};

/** Yeni tarayıcının bekleyen onayı: answer cevabı masaüstü köprüsüne verir, result verilen cevaptır (bitince). */
interface ExtensionRequest {
  approval: ExtensionApproval;
  answer(approved: boolean): void;
  result?: boolean;
}

export type AppPhase = 'loading' | 'setup' | 'locked' | 'unlocked' | 'failed';

export interface DeviceView {
  info: DevicePublicInfo;
  isSelf: boolean;
  lastSyncAt?: number;
  /** Bu cihaz (kayıt ekranındaki durum için: kendi değişikliği eşe mektubu olmasa da bu cihazda bekler). */
  selfId: string;
  /** Bu eşe ulaştığı bilinen en yeni HLC (eşin sırası yokken geçerli; reach.ts). */
  through?: string;
  /** Eşin sırası: bu cihazda geliş sırası bundan büyük olmayan her sürüm onda (arrivals.ts; yoksa through). */
  seq?: number;
  /** Eşin sırasından sonra bu cihaza gelen sürümler (kimlik → damga; reach.lateVersions). */
  late?: Readonly<Record<string, string>>;
  /**
   * Geçişli bilgi (seen.ts; POSTA_VE_BULUT.md 3.8 › Geçişli bilgi): eşin bu sıraya kadar her sürümü taşıdığını başka bir cihaz
   * (device, o anki aracı; listeden çıkmış olabilir) at anında söyledi. Yalnız doğrudan sıradan ilerideyse; late o sıradan sonra
   * gelenler. Yalnız göstergeler sayar: mektupları doğrudan bilgi budar.
   */
  transitive?: { seq: number; late?: Readonly<Record<string, string>>; device: string; at: number; deviceName?: string };
  /**
   * Başka cihazların bildirdiği, eşin gelen kutusunda bekleyen kayıtlar (kimlik → en yeni hlc; PeerReach.relayedInbox; POSTA_VE_BULUT.md
   * 3.8 › Geçişli bilgi, 26 Aralık 2026). Yalnız göstergeler; yoksa alan da yok.
   */
  relayedInbox?: Readonly<Record<string, string>>;
  /**
   * Bu cihazı ekleyen mektup eşin gelen ya da bulut kutusunda bekliyordu (ekleyenin ayrılış mektubu söyledi, PeerSyncInfo.introducedAt):
   * eş bu cihazı uyanınca tanıyacak. Yalnız takılma kararında (introductions.strandedStatus).
   */
  introduced?: true;
  /** Son eşitlemenin yolu. */
  via?: PeerSyncInfo['via'];
  /** Eşe evden uzakta hangi bulut kutusundan ulaşılır (iki Apple cihazı arasında iCloud, Drive'dan okuyana Drive). */
  cloudRoute?: CloudKind;
  /**
   * Eşin son yedi günde okuduğu ya da mektup bıraktığı bulut kutuları (Z4; PeerReach.readsBoxes): "sadece bu cihazda" yalnız
   * bunlarda bekleyeni güvende sayar. Bu cihaz için yok.
   */
  readsBoxes?: CloudKind[];
  /** Bulut yolu yoksa onu açacak ayar; değişiklikler o zamana kadar aynı ağda buluşmayı bekler. */
  cloudFix?: CloudFix;
  /** Bu eşe giden yolda duran kayıtlar (gelen kutusunda, bulut kutusunda ya da henüz bu cihazın giden kutusunda). */
  waiting: InTransit;
  /** Bu cihazdaki kayıtlardan eşe henüz ulaşmayanlar; ikisi de sıfırsa eş güncel (bu cihaz için hep sıfır). */
  behind: PeerBehind;
  /**
   * Bu cihazdan bu eşe gidecek değişiklikleri (behind.carried) doğrudan tuttuğu bilinen başka bir cihaz (zincir; 25 Aralık
   * 2026): o, eşe aktarır ("Değişiklikler yolda"). Yalnız gösterilir; yoksa alan da yok.
   */
  carrier?: { deviceId: string; name: string };
  /**
   * Karşı cihazın saat farkı (ms, pozitif: karşı taraf ileride): yerel ağdaki posta alışverişinden ya da etkileşimli turdan
   * (inceleme bulgusu S15). Bulut yolunda ölçülmez (mektubun yolda geçen süresi bilinmez).
   */
  clockOffsetMs?: number;
  /**
   * Bu cihazdan gelen ve saat farkı yüzünden alınamayan girdi sayısı (damgası bu cihazın saatinden bir günden fazla ileride;
   * SyncEngine.clockRejectionsFrom, inceleme bulgusu S4). Sıfırdan büyükse Cihazlar ekranı saatleri denetletir.
   */
  clockRejected: number;
  /** Aynı ağda (ilanı duyuldu ya da yakın zamanda yerel ağda konuşuldu; eşitleme zamanlaması ve ipuçları buna göre). */
  nearby: boolean;
  /**
   * Şu an doğrudan bağlı: aynı ağda ve son dakika içinde yerel ağda cevap verdi ya da bu cihaza ulaştı (SyncCoordinator.isConnected).
   * Kartın "Bağlı" etiketi ve onayı buna göre (POSTA_VE_BULUT.md 3.8 › Kart); arka plana geçip cevap vermeyen telefon nearby kalır, bağlı değildir.
   */
  connected: boolean;
  syncing: boolean;
  /**
   * Bu cihazın listede yalnız bu cihaz üzerinden tanıdığı cihazlar: bu cihaz çıkarılınca da listede kalırlar (çıkarma
   * geriye dönük değil). Çıkarırken gösterilir, seçilenler birlikte çıkarılır (inceleme bulgusu G3). Bu cihaz için boş.
   */
  dependents: string[];
  /**
   * Cihazı kasaya ekleyen cihaz (güncel adıyla; listeden çıkarıldıysa eklediği andaki adıyla) ve zamanı (inceleme bulgusu
   * H1; DeviceRegistry.introducer). Kasayı kuran cihazda yok.
   */
  addedBy?: { deviceId: string; name: string };
  addedAt?: number;
  /**
   * Bu cihazla kuantuma dayanıklı eşitleme (KARMA_MUHUR.md 3.14 › gösterge): eşte cihaz listesindeki duyurusundan, bu
   * cihazda çalışma ortamından (quantum.ts). Hazır değilse Cihazlar ekranı ve Ayarlar sade bir not gösterir.
   */
  quantum: QuantumStatus;
  /**
   * Bu cihaz için sabitlenenden başka bir ML-DSA anahtarı bildirildi (KARMA_MUHUR.md 3.14 › çelişki; DeviceRegistry.keyConflicts):
   * bildiren cihazların adları. Sabitleme değişmez; Cihazlar ekranı sade bir not gösterir. Saldırı yokken yok.
   */
  keyConflict?: { reportedBy: string[] };
  /**
   * Bu cihazın kasaya eklediği, bu eşin henüz bildiğini söylemediği cihazlar (kimlikleri, sıralı; POSTA_VE_BULUT.md 3.8 ›
   * Yeni cihazın duyurusu): eklemenin mektubu giden kutusunda bekliyor, eşin gelen ya da bulut kutusuna da bırakılmadı (bırakılan
   * bu cihaz silinse de ulaşır, InTransit.adds). Yeni cihazı diğerlerine yalnız onu ekleyen tanıtabilir;
   * Cihazlar ekranı hangisinin henüz hiçbir cihaza duyurulmadığını bundan bulur (introductions.ts). Yoksa alan da yok.
   */
  pendingAdds?: string[];
}

/**
 * Bir eşe giden kutusundaki mektup (lettersTo; POSTA_VE_BULUT.md 3.8 › Mektuplar). Zarfı yalnız alıcı açar, bu cihaz da
 * açamaz: içindekiler mektubun üstündeki kayıt kimliklerinden ve sürümlerinden, bu cihazdaki kayıtlara bakılarak verilir.
 * Gizli alan yoktur.
 */
export interface LetterView {
  id: string;
  createdAt: number;
  where: LetterLabel['where'];
  records: LetterRecordView[];
  devices: LetterDeviceView[];
}

/**
 * Mektuptaki kaydın sürümü, bu cihazdaki kayda göre: aynı sürüm (current: kayıt listededir, ayrıntısında okunur), silme
 * (deleted: mektupta yalnız silme işareti var, kaydın adı yok), kayıt sonra yine değişti (older: mektuptaki önceki hali bu
 * cihazda yok, yeni hali ayrı mektupta) ya da bu cihazda yok (unknown).
 */
export interface LetterRecordView {
  id: string;
  version: 'current' | 'deleted' | 'older' | 'unknown';
  /** Değişikliği yapan cihazın kimliği (aktarılan değişiklikte başka cihaz) ve değişikliğin zamanı: kaydın damgasından. */
  writer?: string;
  at?: number;
}

/** Mektuptaki cihaz listesi işlemi: eklenen ya da çıkarılan cihaz (çıkarılanın adı eklendiği andaki adıdır). */
export interface LetterDeviceView {
  kind: 'add' | 'remove';
  deviceId: string;
  name?: string;
  /** Cihaz işlemi kendisi için yaptı: adını ya da anahtarlarını duyurdu, kendini listeden çıkardı. */
  own: boolean;
}

/**
 * Eşe bulut yolunu açacak ayar: iki Apple cihazı arasında bu cihazda iCloud ile eşitleme (icloud); değilse Google Drive,
 * bu cihaz bağlıysa o cihazda (drive-there), değilse bu cihazda (drive-here; o cihazda da açık olmalı, bu cihaz bağlanmadan
 * bilinemez).
 */
export type CloudFix = 'icloud' | 'drive-here' | 'drive-there';

/** synced: bütün eşler güncel. partial: değişiklikler en az bir eşe ulaştı ama güncel olmayan eş var. */
export type SyncKind = 'alone' | 'syncing' | 'pending' | 'synced' | 'partial';

/** Panoya kopyalanan: kullanıcı adı, parola, doğrulama kodu ya da kaydın notu. Kullanıcı adı dışındakiler gizlidir. */
export type CopyKind = 'username' | 'password' | 'otp' | 'note';

/**
 * Kaydın kullanıcının yaptığı değişikliği (saveRecord): data'da verilen alanlar değişir (undefined değer alanı siler),
 * verilmeyenler kayıttaki gibi kalır (gizli ve bilinmeyen alanlar dahil); kayıt motorun sırasında tam içerikten yeniden
 * kurulur. metadata verilirse kaydınkinin yerine geçer (gizli değildir, özette tam durur).
 */
export interface RecordEdit {
  data?: Partial<ParolaData>;
  metadata?: ParolaMetadata;
}

/** O anki doğrulama kodu (currentCode): anahtar arayüze gitmez. */
export interface CurrentCode {
  code: string;
  expiresAt: number;
  period: number;
}

export interface SyncView {
  kind: SyncKind;
  /** Bu cihazda yapılıp henüz sadece bu cihazda duran değişiklik sayısı (ne bir eşe ulaştı ne bir eşe ya da iCloud'a bırakıldı). */
  pendingCount: number;
  /**
   * Bu cihazın kendi değişikliklerinden hiçbir eşin ulaşıldığını söylemediği (through) sayı; sıfırsa alan yok (reach.unacknowledged).
   * Bulut ya da gelen kutusuna bırakılanlar da sayılır: takılan yeni cihazı (introductions.strandedStatus) kalan eşler
   * tanımaz, mektuplarını açamaz. "Yeniden bağlan"ın onayı kaybolacakları bundan söyler (POSTA_VE_BULUT.md 3.8).
   */
  unacknowledged?: number;
  lastSync?: { deviceName: string; at: number };
  /** Güncel olmayan eşlerin adları (partial). */
  behind?: string[];
}

export type PairingView =
  | { role: 'inviter'; stage: 'waiting'; qr: string; expiresAt: number }
  | { role: 'inviter'; stage: 'confirm'; joiner: DevicePublicInfo; code: string }
  /**
   * Ters yön: yeni cihazın QR'ı okundu, onay yeni cihazda bekleniyor. Güvenlik kodu yeni cihaz bu cihazı bulup selam
   * verince gelir (selamın sayısıyla; inceleme bulgusu H19): o zamana kadar yok.
   */
  | { role: 'inviter'; stage: 'scanned'; joiner: DevicePublicInfo; code?: string; expiresAt: number }
  | { role: 'inviter'; stage: 'done'; joiner: DevicePublicInfo }
  /** Ters yön: bu cihaz QR'ını gösteriyor, kasası açık cihazın okutması bekleniyor. */
  | { role: 'joiner'; stage: 'showing'; qr: string; expiresAt: number }
  /** Taahhütlü eşleşmede (3.14) kod QR sahibinin cevabıyla gelir: ararken yok. */
  | { role: 'joiner'; stage: 'searching' | 'waiting'; inviter: DevicePublicInfo; code?: string }
  /** Ters yön: kodu okutan cihaz bulundu, güvenlik kodu bu cihazda onaylanacak. */
  | { role: 'joiner'; stage: 'confirm'; inviter: DevicePublicInfo; code: string }
  | { role: 'joiner'; stage: 'done'; inviter: DevicePublicInfo }
  | { role: 'inviter' | 'joiner'; stage: 'failed'; message: string };

export interface AppState {
  phase: AppPhase;
  /** Bu cihazın açık bilgisi; kasa kilitliyken de bilinir. */
  self?: DevicePublicInfo;
  /** Kilit ekranında gösterilen kayıt sayısı (şifreli depodan, anahtarsız sayılır). */
  recordCount: number;
  unlockMethod: UnlockMethod;
  /** Kilidi açacak doğrulama bu cihazda kurulu mu; değilse kasa kurulmaz ve kilitli kasa açılamaz (recheckUnlock). */
  unlockReadiness: UnlockReadiness;
  /**
   * Bu cihazın anahtarları kayboldu: sistem silmiş (ör. kilit ekranı ya da PIN kaldırıldı) ya da anahtar deposunda yok.
   * Kasa bu cihazda artık açılamaz; değer ne olduğudur (platformun iletisi). Kilit ekranı kasayı silmeyi önerir: silmek
   * için kimlik sorulmaz (resetDevice), önce kasanın nerede durduğu ve kaybolacaklar gösterilir (lostVaultInfo). Kilit
   * açılınca ya da kasa silinince kalkar.
   */
  keysLost?: string;
  /**
   * Kayıtların liste bilgisi (özet), başlığa göre sıralı: gizli alan yoktur (KASA_VE_ANAHTARLAR.md 3.6). Parola, kod
   * anahtarı ve geçiş anahtarının özel anahtarı kullanılacakları an çözülür (revealRecord, copyField, currentCode).
   */
  records: RecordSummary[];
  /**
   * Bu cihazda okunamayan kayıtlar (diskteki kopyası bozulmuş; inceleme bulgusu S17), kimlikleri sıralı: listede ve özette
   * yoktur. Başka cihazda kopyası varsa eşitlemede onarılır; kasa ekranı söyler, kullanıcı silebilir (deleteUnreadable).
   */
  unreadable: string[];
  /** Site → simge (64 px PNG, data adresi); cihazın şifreli önbelleğinden, sadece kasa açıkken (siteIcons.ts). */
  icons: Record<string, string>;
  devices: DeviceView[];
  sync: SyncView;
  settings: AppSettings;
  pairing?: PairingView;
  /** Bağlanmak isteyen yeni tarayıcı (masaüstü): kod eklentidekiyle aynıysa onaylanır (approveExtension), kasa kilitliyken de. */
  extensionApproval?: ExtensionApproval;
  networkSupported: boolean;
  /** Bulut mektupları reddediyor (depolama dolu, hesap yok): Ayarlar › İzinler'de gösterilir. */
  cloudIssues: Partial<Record<CloudKind, CloudIssue>>;
  /** Google Drive ile eşitleme bu cihazda kurulabilir mi (Android, masaüstü). */
  driveSupported: boolean;
  /** Drive'a bağlanılan Google hesabı: bütün cihazlar aynı hesapla bağlanmalı. */
  driveAccount?: string;
  /** Başka bir cihaz bu cihazı kasadan çıkardı: yeni değişiklikler artık buraya gelmez. */
  selfRemoved: boolean;
  /**
   * Kasa bu cihazdan siliniyor, önce diğer cihazlara bildiriliyor (resetDevice, kendini çıkarma; en çok LEAVE_WAIT_MS):
   * arayüz bekleyişi metinle gösterir.
   */
  leaving: boolean;
  /**
   * Kasa bu cihazdan silindi ama ayrılış bazı cihazlara bırakılamadı (KASA_VE_ANAHTARLAR.md 3.16): kurulum ekranı onları
   * adlarıyla söyler, kullanıcı bu cihazı orada elle çıkarır. Yalnız bellekte (cihazda kasadan hiçbir şey kalmaz);
   * dismissLeftBehind kaldırır.
   */
  leftBehind?: LeftBehind;
  /**
   * Listeye giren ama bu cihazda henüz "Tamam" denmemiş cihazlar (inceleme bulgusu H1): ekleyen cihaz dahil her cihazda
   * bildirilir, tanınmıyorsa çıkarılsın (acknowledgeNewDevices). Kimlikler, sıra devices'takiyle aynı.
   */
  newDevices: string[];
  /**
   * Bu cihazda yapılıp başka cihazın aynı anda yaptığı değişiklikle (ya da silmeyle) ezilen değişiklikler (inceleme
   * bulgusu S7), en yeniden eskiye: ezilen hal saklı, kullanıcı karşılaştırıp geri yükler (restoreConflict) ya da
   * kasadakini seçer (keepCurrent). Gizli alan taşımaz.
   */
  conflicts: RecordConflictInfo[];
  /**
   * Son silinenler (KASA_VE_ANAHTARLAR.md 3.6 › Son silinenler): bu cihazda 30 gün saklanan silinmiş kayıtlar, en son
   * silinenden eskiye. Yalnız özetten (gizli alan yok), kasa açıkken; kilitte boşalır.
   */
  deleted: DeletedRecordInfo[];
  /**
   * Otomatik doldurmada kaydedilip kasa açılınca yazılan parolalar (savedLogins.ts): yazılan ve kayıt sonradan değiştiği
   * için yazılmayan kayıtlar, kimlikleriyle (arayüz adlarıyla bildirir; inceleme bulgusu H11). seq her uygulamada artar;
   * arayüz değişince bir kez bildirir.
   */
  savedLogins?: SavedLoginsNotice;
  /**
   * Otomatik doldurmada kaydedilen, nereye yazılacağını kullanıcının seçeceği girişler (inceleme bulgusu H11): uygulama
   * hiçbir kayda sorusuz bağlanmaz. Parola yoktur; giriş cevaba kadar kutuda mühürlü bekler (answerSavedLogin).
   */
  savedLoginQuestions: SavedLoginQuestion[];
  /** Süren işlem sayısı; arayüz merkezi yükleme göstergesini buna bağlar. */
  busy: number;
  error?: string;
}

/**
 * Kendini çıkarmanın ulaşamadığı cihazlar (AppState.leftBehind). Adlar silmeden önce listeden alınır, yalnız göstermek
 * içindir (ad cihazın kendi beyanıdır, 3.17): hiçbir şey adla eşleştirilmez.
 */
export interface LeftBehind {
  /** Silinen kasadaki bu cihazın adı: diğer cihazların listesinde böyle görünür. */
  self: string;
  /** Ayrılışı bırakılamayan cihazların adları, sıralı. */
  devices: string[];
  /** Bazı cihazlara bırakıldı: onlar eşitlenince diğerlerine de iletir. */
  someReached: boolean;
}

/** Otomatik doldurmayla kasaya yazılan kayıtlar (savedLogins.ts › PendingLoginChange): yeni, parolası güncellenen, bağlanan. */
export interface SavedLoginsNotice {
  written: Array<Pick<PendingLoginChange, 'id' | 'change' | 'app'>>;
  /** Kayıt sonradan değiştiği için yazılmayan girişlerin kayıtları. */
  stale: string[];
  seq: number;
}

/** Nereye yazılacağı sorulan bekleyen giriş (savedLogins.ts › PendingLoginQuestion): parolasız. */
export type SavedLoginQuestion = PendingLoginQuestion;

/** Eşleşmekte olan yeni cihaz: anahtarlar ve bellek içi kasa. */
interface JoiningDevice {
  keys: DeviceKeys;
  identity: DeviceIdentity;
  engine: SyncEngine;
  records: MemoryRecordStore;
  registryStore: MemoryRegistryStore;
  cipher: LocalCipher;
  /** Eşleşmeden önce üretilen KEM anahtarları (ilk tur karma mühürle gelsin, 3.14): eşleşme bitince yazılır. */
  kem?: StoredKemKeys;
}

interface DeviceKeys {
  v: 1;
  identity: ExportedDeviceIdentity;
  /** Yerel kasa anahtarı (AES-256, base64url). */
  localKey: string;
}

interface DeviceProfile {
  v: 1;
  self: DevicePublicInfo;
}

/** Bu cihazın tanıdığı cihazların kimlikleri (KNOWN_DEVICES). */
interface KnownDevices {
  v: 1;
  ids: string[];
}

/**
 * KEM anahtarlarının deposu (KEM_STORE): algoritma başına tohum ve açık anahtar (base64url), algoritma adına göre sıralı. Bu
 * sürümün bilmediği ya da çalışma ortamının desteklemediği algoritmaların öğeleri depo yeniden yazılırken korunur.
 */
interface StoredKemKeys {
  v: 1;
  keys: StoredKemKey[];
}

interface StoredKemKey {
  alg: string;
  seed: string;
  publicKey: string;
}

/** Son silinenler listesinin öğesi: arayüzün bilgisi ve geçiş anahtarının kimliği (taşınmışsa öğe gösterilmez). */
interface DeletedView {
  hlc: string;
  info: DeletedRecordInfo;
  passkey?: string;
}

interface Session {
  identity: DeviceIdentity;
  engine: SyncEngine<RecordPayload, RecordInfo>;
  coordinator: SyncCoordinator;
  /** Bu cihazın tanıdığı (bildirimi görülmüş) cihazlar; diskte KNOWN_DEVICES (inceleme bulgusu H1). */
  known: Set<string>;
  /** Cihaza özel şifreli veriler için (simge önbelleği). */
  cipher: LocalCipher;
  /** Bu cihazdaki Codeyzer Pass'in sürümü (platformdan); duyurulur, bu cihazın ayrıntısında görünür. Bilinmiyorsa yok. */
  appVersion?: string;
  /** Arayüzün sıralı listesi (motorun özetlerinden); kayıtlar değişince yeniden kurulur (aynı liste aynı nesnedir). */
  sorted?: RecordSummary[];
}

/** Simge önbelleğinin deposu (cihaza özel, eşitlenmez) ve şifrelemedeki adı. */
const ICON_STORE = 'simgeler';
/**
 * Android'in otomatik doldurmasında uygulamalara bağlanan hesaplar (kayıt kimliği → paket adları; önceki sürümde tek paket
 * adı): servis kasa anahtarıyla şifreli bekletir (android/…/autofill/AppLinks.kt), kilit açılınca kayda eklenir. Depo ve
 * şifrelemedeki adı.
 */
const APP_LINKS = 'android-baglantilari';
/**
 * KEM anahtar çiftleri (karma mühür, AGENTS.md 3.14; StoredKemKeys): kasa anahtarıyla şifreli, cihaza özel. Anahtar deposu
 * (`anahtarlar`) bunun için yeniden yazılmaz: cihaz anahtarlarını taşıyan öğeye dokunmak gereksiz risk olurdu. Biçimi
 * iPhone'un otomatik doldurma uzantısı da okur (apple/Sources/CodeyzerKasa); ortak örnek test-verileri/ml-dsa/ornekler.json ›
 * mektup.alici.kemAnahtarlari.
 */
const KEM_STORE = 'kem-anahtarlari';
/** Aralık 2026'dan önceki tek ML-KEM anahtarının deposu: okunmaz, yeni depo ilk kez yazılınca silinir. */
const OLD_KEM_STORE = 'mlkem-anahtari';
/**
 * iPhone'un otomatik doldurma uzantısının oluşturduğu, henüz kayda yazılmamış geçiş anahtarları: kasa anahtarıyla şifreli
 * (apple/Sources/CodeyzerKasa/Passkey.swift › PendingPasskeys). Uzantı kasaya yazmaz; uygulama kilit açılınca kayda yazar.
 */
const IOS_PASSKEYS = 'ios-gecis-anahtarlari';
/**
 * Android'in otomatik doldurmasında kullanıcının güvendiği ikinci kat tarayıcılar (inceleme bulgusu H22; yerel katman yazar
 * ve okur: android/…/autofill/BrowserApprovals.kt). Bu cihazdaki kasa silinince onlar da silinir (kullanıcının kararı, 29
 * Kasım 2026): cihaz başkasına verilirken yeni kasa önceki sahibinin güvenleriyle başlamasın.
 */
const BROWSER_APPROVALS = 'guvenilen-tarayicilar';

/** Bekleyen bağlantılar: paket adı ya da imza özetleriyle { package, certs } (AppLinks.kt), tek ya da liste; geçersiz ad atılır. */
function appLinksOf(value: unknown): Array<{ app: string; certs: string[] }> {
  return [value].flat().flatMap((entry) => {
    if (typeof entry === 'string') return isAndroidPackageName(entry) ? [{ app: entry, certs: [] }] : [];
    if (typeof entry !== 'object' || entry === null) return [];
    const { package: app, certs } = entry as { package?: unknown; certs?: unknown };
    if (typeof app !== 'string' || !isAndroidPackageName(app)) return [];
    return [{ app, certs: Array.isArray(certs) ? certs.filter((cert): cert is string => typeof cert === 'string') : [] }];
  });
}

const IDLE_CHECK_MS = 15_000;
/**
 * Eşitleme bilgisi (son eşitleme, ulaşılan HLC, yol) bellekte güncellenir, depoya seyrek yazılır: ulaşılan HLC ya da yol
 * değişince en sık dakikada bir, yalnız zamanı değişince (boşta yoklama) en sık on dakikada bir. Kilitlenince yazılır.
 */
const SYNC_INFO_MS = 60_000;
const SYNC_INFO_IDLE_MS = 10 * 60_000;
const PAIRING_DECISION_MS = 2 * 60_000;
/**
 * Dışarıdan gelen güncellemenin geri alınabildiği süre (inceleme bulguları H11, H16): Chrome eklentisinin "Güncelle"si,
 * Android'de otomatik doldurmanın kaydetmesi. Kullanıcının kararı: eski parola kasada saklanmaz, yalnız bu süre bellekte.
 */
export const UNDO_WINDOW_MS = 5 * 60_000;

/** Chrome'dan aktarmada tek yazmadaki kayıt sayısı (importChromePasswords): aralarda arayüz çizilir. */
const CHROME_IMPORT_CHUNK = 250;
const MAX_DEVICE_NAME = 40;
/** Sistemin doğrulama penceresindeki sebep (Touch ID, Face ID, Android'in biyometri penceresi): o anki dilde verilir. */
const UNLOCK_REASON: MsgId = 'Kasanı açmak için kimliğini doğrula';
const BACKUP_REASON: MsgId = 'Şifreli yedek almak için kimliğini doğrula';
const PAIRING_REASON: MsgId = 'Yeni cihaz eklemek için kimliğini doğrula';
const RESET_REASON: MsgId = 'Bu cihazdaki kasayı silmek için kimliğini doğrula';
const REMOVE_REASON: MsgId = 'Cihazı listeden çıkarmak için kimliğini doğrula';
const EXTENSION_REASON: MsgId = 'Yeni tarayıcıyı bağlamak için kimliğini doğrula';
/**
 * Kasayı silen cihaz, silmeden önce diğer cihazlara kendini çıkaran işlemi bu süre içinde bırakmaya çalışır (3.16). Hepsine
 * bırakılınca beklemeden silinir (aynı ağda ya da bulutta genelde bir iki saniye). Süre, yerel ağda cevap vermeyen eşin
 * bağlantı zaman aşımını (masaüstünde 5 sn) ve ardından bulut kutusuna yüklemeyi (iCloud ya da Drive, birkaç saniye) içine
 * alır; ekran açıkken bu arada aynı ağa gelen eşe de gider. Daha uzun bekleyiş, geri dönüşü olmayan bir işte kullanıcıyı
 * tutar: ulaşılamayanlar sonra adlarıyla söylenir, ulaşılan eşler de onlara aktarır.
 */
const LEAVE_WAIT_MS = 15_000;
/** Bu cihazın bulut kutusunun silinmesi (Drive'daki okur işareti dahil) en çok bu kadar beklenir; olmazsa kalır. */
const LEAVE_CLEANUP_MS = 3_000;
/** Anahtar deposunda bu cihazın anahtarları yok (iPhone'da cihaz parolası kaldırılınca öğe silinir). */
const KEYS_MISSING: MsgId =
  'Bu cihazın anahtarları bulunamadı: kasa bu cihazda artık açılamaz. Bu cihazdaki kasayı sil; sonra kasası açık başka bir cihazın varsa ondan yeniden bağlan, yoksa şifreli yedekten geri yükle.';
/** Bu cihazın tanıdığı cihazlar (yeni cihaz bildirimi, inceleme bulgusu H1): { v: 1, ids }. */
const KNOWN_DEVICES = 'bilinen-cihazlar';
/**
 * Bu cihazda yapılıp başka cihazın aynı anda yaptığı değişiklikle ezilen kayıt halleri (inceleme bulgusu S7): RecordConflict
 * listesi, ezilen hal yerel anahtarla şifreli. Kullanıcı geri yükleyene ya da kasadakini seçene kadar durur.
 */
const CONFLICTS = 'cakismalar';
/** Son silinenler (cihaza özel, eşitlenmez; recentlyDeleted.ts). */
const DELETED = 'silinenler';
/** Geliş sırası sayacı ve özet halkası (cihaza özel, eşitlenmez; arrivals.ts, POSTA_VE_BULUT.md 3.8 › Ulaştığı bilinmiyor). */
const ARRIVALS = 'gelis-sirasi';
/** Bu cihazın son duyurduğu okunan bulut kutuları (cihaza özel; SyncCoordinator.reconcileBoxes, POSTA_VE_BULUT.md 3.12). */
const ANNOUNCED_BOXES = 'okunan-kutular';
/** Sıra deposu okunmadan uygulanan işlem gruplarından en çok bu kadarı bekler (VaultApp.pendingOpArrivals). */
const MAX_PENDING_OP_ARRIVALS = 64;
const STORAGE_NAMES = [
  'cihaz',
  KNOWN_DEVICES,
  'kayitlar',
  CONFLICTS,
  DELETED,
  'cihaz-listesi',
  'esitleme',
  ARRIVALS,
  ANNOUNCED_BOXES,
  'giden',
  'gelen',
  ICON_STORE,
  APP_LINKS,
  KEM_STORE,
  OLD_KEM_STORE,
  IOS_PASSKEYS,
  BROWSER_APPROVALS,
  PENDING_LOGINS,
  SAVE_KEY,
] as const;
/** Ağ sırları: doğrulamasız okunan depoda (kasa kilitliyken eşitleme için). */
const NETWORK_SECRETS = 'ag-sirlari';

const INITIAL_STATE: AppState = {
  phase: 'loading',
  recordCount: 0,
  unlockMethod: 'none',
  unlockReadiness: UNLOCK_READY,
  records: [],
  unreadable: [],
  deleted: [],
  icons: {},
  devices: [],
  newDevices: [],
  conflicts: [],
  savedLoginQuestions: [],
  sync: { kind: 'alone', pendingCount: 0 },
  settings: DEFAULT_SETTINGS,
  networkSupported: false,
  cloudIssues: {},
  driveSupported: false,
  selfRemoved: false,
  leaving: false,
  busy: 0,
};

/**
 * Uygulamanın tek giriş noktası: kasa kurulumu, kilit, kayıtlar, cihazlar, eşleştirme ve eşitleme.
 * Açık (deşifre edilmiş) veri sadece bellekte durur; kilitlenince bırakılır. Arayüz durumu subscribe/getState
 * ile izler (useSyncExternalStore) ve sadece bu sınıfın metotlarını çağırır.
 */
export class VaultApp {
  private state: AppState = INITIAL_STATE;
  private readonly listeners = new Set<() => void>();
  private readonly now: () => number;
  private records: StorageRecordStore;
  private registry: StorageRegistryStore;
  /** Bu cihazda ezilen değişiklikler (inceleme bulgusu S7). */
  private conflicts: StorageConflictStore;
  private conflictQueue: Promise<void> = Promise.resolve();
  private session?: Session;
  /** Kilitlenen kasanın motorunun kapanışı (inceleme bulgusu S11): sonraki açılış bunu bekler. */
  private engineClosing: Promise<void> = Promise.resolve();
  /**
   * Geri alınabilen güncellemeler (inceleme bulguları H11, H16): kaydın önceki hali şifreli (yerel anahtarla, depodaki
   * gibi) ve yeni halin damgası, yalnız bellekte ve UNDO_WINDOW_MS boyunca; kilitte silinir. Kullanıcının kararı: eski
   * parola kasada saklanmaz.
   */
  private readonly undoable = new Map<string, { before: StoredRecord; afterHlc: string; until: number }>();
  /** Son silinenler: silinen kayıtların önceki hali, yerel anahtarla şifreli, 30 gün (recentlyDeleted.ts). */
  private deletedBin: StorageDeletedStore;
  /** Son silinenlerin arayüz bilgisi, kaydın damgasıyla (özet bir kez çözülür); kilitte bırakılır. */
  private readonly deletedInfos = new Map<string, DeletedView>();
  private deletedQueue: Promise<void> = Promise.resolve();
  /**
   * Bekleyen girişlerin sorularına kullanıcının cevapları, kutudaki öğenin kimliğiyle (inceleme bulgusu H11): yalnız
   * bellekte, kilitte silinir. Giriş kasaya yazılınca kutudan çıkar; uygulama arada kapanırsa kutuda kalır, yeniden sorulur.
   */
  private readonly loginAnswers = new Map<string, PendingLoginAnswer>();
  /** "Şimdi değil" denen sorular: bu kilit açılışında yeniden sorulmaz; giriş kutuda bekler, sonraki açılışta sorulur. */
  private readonly postponedLogins = new Set<string>();
  /** Ağ: kasa kilitliyken de çalışır (mektup alışverişi), kasa açılınca oturuma bağlanır. */
  private link?: SyncCoordinator;
  private post: PostOffice;
  private secretsQueue: Promise<void> = Promise.resolve();
  /** Bekleyen geçiş anahtarları sırayla işlenir: kilit açılışı ve öne gelme aynı anahtarı iki kez kayda yazmasın. */
  private passkeyQueue: Promise<void> = Promise.resolve();
  private loginQueue: Promise<void> = Promise.resolve();
  private stopEngineWatch?: () => void;
  /** Eşlerle son eşitleme: ilk gerektiğinde depodan okunur (kasa kilitliyken de), seyrek yazılır. */
  private syncMeta?: Record<string, PeerSyncInfo>;
  private syncMetaDirty = false;
  /** Yazılmamış bilgide yeni eş, ulaşılan HLC ya da yol değişikliği var: en geç SYNC_INFO_MS içinde yazılır. */
  private syncMetaUrgent = false;
  private syncMetaWrittenAt = -Infinity;
  private syncMetaTimer?: ReturnType<typeof setTimeout>;
  /**
   * Geliş sırası sayacı ve özet halkası (arrivals.ts): ilk gerektiğinde depodan okunur (kasa kilitliyken de), değişince
   * sırayla yazılır. Kaybolması yalnız bilgi kaybıdır (eşlerin sırası yeniden ölçülür): sayaç dışarıda kullanılmış
   * değerlerden geri başlamaz.
   */
  private arrivals?: ArrivalLog;
  private arrivalsLoading?: Promise<ArrivalLog>;
  /** Kasa silinince artar: süren okumanın sonucu (eski kasanınki) atılır. */
  private arrivalsEpoch = 0;
  /** Sırasız kayıtların izi (arrivals.LegacyTrace): sıra deposu okununca diskten bir kez kurulur, değişikliklerle küçülür. */
  private legacyTrace?: LegacyTrace;
  private arrivalsQueue: Promise<void> = Promise.resolve();
  private arrivalsDirty = false;
  /** Sıra deposu okunmadan uygulanan cihaz listesi işlemleri: okununca sırasıyla girer (noteOpArrivals; yoksa hiç onarılmazdı). */
  private pendingOpArrivals: Array<{ opIds: string[]; n: number; src?: string; current: ReadonlySet<string> }> = [];
  private stopArrivalWatch?: () => void;
  /**
   * Bu cihazın kilitli eşlerin gelen kutusuna bıraktığı, eşlerin henüz açtığını bildirmediği kayıtlar (son çizimdeki
   * InTransit.inbox; eş → kimlik → hlc): diğer eşlere tabloyla gider (seen.ts inboxFacts; POSTA_VE_BULUT.md 3.8 › Gelen kutusu,
   * geçişli). Çizilmeden önce yok: olgu yazılmaz.
   */
  private inboxes?: Record<string, Record<string, string>>;
  /** Arayüz yenilemeleri sırayla çalışır: geç başlayan erken bitip eski durumu yazmaz. */
  private renderQueue: Promise<void> = Promise.resolve();
  private renderRequested = false;
  private lastActivity: number;
  /**
   * Uygulama kullanıcının önünde mi (onVisible, onForeground; onBackground'da kalkar): yakındaki eşlere yoklama yalnız öndeyken
   * (SyncCoordinator.probeNearby; kartın "Bağlı" etiketi). Başlangıçta bilinmez: arayüz görünürlüğü bildirene kadar yoklama yok.
   */
  private visible = false;
  private idleTimer?: ReturnType<typeof setInterval>;
  private clipboardTimer?: ReturnType<typeof setTimeout>;
  /** Panoda silinmeyi bekleyen parola ya da kod (süre dolunca ya da kilitte silinir, sonra bırakılır). */
  private copied?: string;
  private pairingTimer?: ReturnType<typeof setTimeout>;
  /** Davet girişimi: eşleştirme durunca artar; doğrulama bitince yalnız en son girişim daveti açar. */
  private pairingAttempt = 0;
  /** Süren kimlik doğrulaması: aynı anda gelen davet çağrıları tek pencereyi paylaşır. */
  private pairingAuth?: Promise<void>;
  private decision?: (accept: boolean) => void;
  private joinAbort?: AbortController;
  /** Yeni tarayıcının bekleyen onayı: cevap masaüstü köprüsüne gider; result verilen cevaptır (bitince). */
  private extensionRequest?: ExtensionRequest;
  /** Süren tarayıcı onayı doğrulaması: art arda basışlar tek pencereyi paylaşır. */
  private extensionAuth?: Promise<void>;
  /** Kasa açıkken bellekte; kilitlenince bırakılır. */
  private iconEntries: SiteIconCache = {};
  /** Platformdan bir kez okunan sürüm (readAppVersion). */
  private appVersion?: Promise<string | undefined>;
  /** Google Drive posta kutusu (isteğe bağlı; kullanıcı bağlanınca açılır). */
  private readonly drive: DriveCloudPostService;
  /** Eşitleme turunun aralığı; testler kısaltır (SyncCoordinatorOptions.tickMs). */
  private readonly tickMs?: number;
  /** Kendini çıkarmanın en uzun beklemesi (LEAVE_WAIT_MS); testler kısaltır. */
  private readonly leaveWaitMs: number;
  /** Acil olmayan bilginin bulut aralığı (SyncCoordinator LAZY_MS); testler kısaltır. */
  private readonly lazyMs?: number;
  /** Yedeğin tur sayısı (testte sabit); verilmezse cihazda ölçülür (calibrateBackupIterations). */
  private readonly backupIterations?: () => Promise<number>;
  /** Bu sürümün bildiği algoritmalar (algorithms.ts); testler sahte bir algoritmayla genişletip yeni sürümü kurar. */
  private readonly algorithms: AlgorithmTable;
  /** Çalışma ortamının desteklemediği sayılan algoritmalar: testler desteklemeyen cihazı taklit eder. */
  private readonly unsupported: ReadonlySet<string>;
  /** WebCrypto arka uçlarının yerine geçenler: testler desteklemeyen WebCrypto'yu taklit eder. */
  private readonly webKem?: (alg: string) => KemBackend;
  private readonly webDsa?: (alg: string) => DsaBackend;
  /** "Uygulamadan çıkınca" kilidinin kararı (leaveLock.ts); platform aynı bekçiyle sarılır (guardLeaving). */
  private readonly leaveGuard: LeaveGuard;
  /** Mağaza değerlendirmesi (reviewPrompt.ts): yalnız penceresi olan platformda (iPhone, Android). */
  private readonly review?: ReviewPrompter;

  constructor(
    private readonly platform: VaultPlatform,
    options: {
      now?: () => number;
      algorithms?: AlgorithmTable;
      unsupported?: readonly string[];
      tickMs?: number;
      webKem?: (alg: string) => KemBackend;
      webDsa?: (alg: string) => DsaBackend;
      backupIterations?: () => Promise<number>;
      leaveWaitMs?: number;
      /** Acil olmayan bilginin bulut aralığı (SyncCoordinator LAZY_MS); testler kısaltır. */
      lazyMs?: number;
      leaveGuard?: LeaveGuard;
      /** Mutlu andan mağaza isteğine kadarki bekleme (testler 0 verir; reviewPrompt.ts › REVIEW_RULES.delayMs). */
      reviewDelayMs?: number;
      /**
       * Arayüz sakin mi (mağaza değerlendirmesi, reviewPrompt.ts › calmOf): kendi penceresi açık değil, sayfa görünüyor.
       * VaultApp arayüzün pencerelerini bilmez; istek anında sorulur. Verilmezse sakin sayılır.
       */
      isCalm?: () => boolean;
    } = {}
  ) {
    this.now = options.now ?? Date.now;
    this.tickMs = options.tickMs;
    this.leaveWaitMs = options.leaveWaitMs ?? LEAVE_WAIT_MS;
    this.lazyMs = options.lazyMs;
    this.backupIterations = options.backupIterations;
    this.algorithms = options.algorithms ?? ALGORITHMS;
    this.unsupported = new Set(options.unsupported ?? []);
    this.webKem = options.webKem;
    this.webDsa = options.webDsa;
    this.leaveGuard = options.leaveGuard ?? new LeaveGuard(this.now);
    if (platform.review?.isSupported()) {
      this.review = new ReviewPrompter({
        service: platform.review,
        now: this.now,
        history: () => this.state.settings.review,
        save: (review) => this.updateSettings({ review }),
        calm: () => calmOf(this.state, options.isCalm?.() ?? true),
        ...(options.reviewDelayMs !== undefined && { delayMs: options.reviewDelayMs }),
      });
    }
    this.lastActivity = this.now();
    this.records = new StorageRecordStore(platform.storage, this.key('kayitlar'));
    this.registry = new StorageRegistryStore(platform.storage, this.key('cihaz-listesi'));
    this.conflicts = new StorageConflictStore(platform.storage, this.key(CONFLICTS));
    this.deletedBin = new StorageDeletedStore(platform.storage, this.key(DELETED));
    this.post = new PostOffice(platform.storage, this.key('giden'), this.key('gelen'), this.now);
    this.drive = new DriveCloudPostService(platform.drive);
    // Servis bekleyen kayıt ekledi: kasa açıksa hemen yazılır, kilitliyse kilit açılınca
    platform.autofill?.onLoginsPending?.(() => void this.applyPendingLogins());
    // Yeni tarayıcının onayı arayüzden değil buradan geçer: onay kimlik doğrulamasını atlayamaz (approveExtension)
    platform.extensionLink?.onApproval((approval, ended) => this.askExtensionApproval(approval, ended));
  }

  readonly getState = (): AppState => this.state;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  // --- Açılış, kurulum ve kilit ---

  async start(): Promise<void> {
    let autoUpdateCheck: boolean | undefined;
    try {
      // Dil önce: kilidin hazır olmama sebebini masaüstünün ana süreci bu dilde yazar (AGENTS.md 16.3)
      const settings = normalizeSettings(await this.readJson<AppSettings>('ayarlar'));
      autoUpdateCheck = settings.autoUpdateCheck;
      // Ekran koruması (Android; inceleme bulgusu H21): uygulama korumalı açılır, ayar izin veriyorsa kasa kilitliyken de
      // kalkar. Bildirilemezse korumalı kalır
      if (this.platform.screenCapture.isSupported()) void this.platform.screenCapture.setAllowed(settings.allowScreenCapture).catch(() => undefined);
      await this.applyLanguage(settings.language);
      const [profile, unlockMethod, unlockReadiness] = await Promise.all([
        this.readJson<DeviceProfile>('cihaz'),
        this.platform.secrets.unlockMethod().catch((): UnlockMethod => 'none'),
        this.readUnlockReadiness(),
      ]);
      const base = { settings, unlockMethod, unlockReadiness, networkSupported: this.platform.network.isSupported(), error: undefined };
      if (!profile) {
        // Karşılama ekranı: güncelleme denetimi ve Google Play hizmetlerinin sorulması kasa kurulunca başlar (vaultServices)
        this.setState({ ...base, phase: 'setup' });
        return;
      }
      // Süresi dolan son silinenler kasa kilitliyken de gider: silinme anı açık yazılı, çözmek gerekmez
      await this.purgeExpiredDeleted();
      this.setState({ ...base, ...(await this.vaultServices(settings)), phase: 'locked', self: profile.self, recordCount: await this.countRecords() });
      await this.startLockedNetwork(profile.self.deviceId);
      if (base.settings.driveSync) void this.refreshDriveAccount();
    } catch (error) {
      // Okunamayan depo kurulum ekranına düşürülmez: düşseydi yeni kasa eskisinin üstüne yazılırdı
      this.setState({ phase: 'failed', error: messageOf(error, t('Bu cihazdaki kasa okunamadı.')) });
      // Kasa vardı: güncelleme yine kendiliğinden denetlenir, düzeltmesi yeni sürümde olabilir
      if (autoUpdateCheck !== undefined) this.applyUpdateCheck(autoUpdateCheck);
    }
  }

  /**
   * Kasa var: açılışta ya da kurulum ekranından ilk açılışta (openSession). Karşılama ekranında, gizlilik onayından önce
   * uygulama hiçbir yere bağlanmaz ve yüklü uygulamalara bakmaz (AppGallery'nin gizlilik etiketi, magaza/appgallery.md):
   * güncellemenin kendiliğinden denetlenmesi ve Google Play hizmetlerinin sorulması buradan başlar.
   */
  private async vaultServices(settings: AppSettings): Promise<Pick<AppState, 'driveSupported'>> {
    // Ana süreç (masaüstü) ve telefonun mağaza denetimi bu bildirilene kadar GitHub'a kendiliğinden bağlanmaz
    this.applyUpdateCheck(settings.autoUpdateCheck);
    // Drive'ın istediği sistem hizmeti yoksa ayar hiç görünmez (DriveTransport.isAvailable)
    const driveAvailable = this.platform.drive.isSupported() ? await this.platform.drive.isAvailable().catch(() => true) : false;
    return { driveSupported: this.platform.network.isSupported() && driveAvailable };
  }

  /**
   * Ayarın dili: arayüz (`src/i18n/locale.ts`) ve platformun yerel parçaları (masaüstünde ana sürecin menüleri ve sistem
   * pencereleri). Yerel parçaya bildirilemezse arayüz yine o dildedir.
   */
  private async applyLanguage(mode: LanguageMode): Promise<void> {
    const locale = setLanguage(mode);
    await this.platform.device.applyLocale(locale).catch(() => undefined);
  }

  /** Güncellemeyi kendiliğinden denetleme ayarı ana sürece; bildirilemezse kendiliğinden denetlenmez. */
  private applyUpdateCheck(enabled: boolean): void {
    void this.platform.updates?.setAutoCheck(enabled).catch(() => undefined);
  }

  defaultDeviceName(): Promise<string> {
    return this.platform.device.defaultName();
  }

  /**
   * Kilidi açacak doğrulamanın durumunu yeniden sorar: kurulum ve kilit ekranı açılınca, kullanıcı sistem ayarından
   * dönünce. Değişmediyse durum yayınlanmaz.
   */
  async recheckUnlock(): Promise<UnlockReadiness> {
    const unlockReadiness = await this.readUnlockReadiness();
    if (JSON.stringify(unlockReadiness) !== JSON.stringify(this.state.unlockReadiness)) this.setState({ unlockReadiness });
    return unlockReadiness;
  }

  /** Doğrulamanın kurulduğu sistem ayarı (UnlockReadiness.setupAction). */
  openUnlockSetup(): Promise<void> {
    return this.platform.secrets.openUnlockSetup();
  }

  private readUnlockReadiness(): Promise<UnlockReadiness> {
    // Sorulamadıysa kurulum engellenmez: kilit açılırken platform sebebini söyler
    return this.platform.secrets.unlockReadiness().catch(() => UNLOCK_READY);
  }

  /**
   * Kasa kurulmadan ve bir kasaya katılmadan önce: doğrulama kurulu değilse durur, cihaza bir şey yazılmaz. Kurulsaydı
   * ilk kilitten sonra açılamazdı (ana parola yok, sırlar doğrulamasız verilmez).
   */
  private async requireUnlockReady(): Promise<void> {
    const readiness = await this.recheckUnlock();
    // Hazır olmama sebebi platformun metnidir, o anki dilde (masaüstünde ana süreç çevirir)
    if (!readiness.ready) throw readiness.message ? UserError.text(readiness.message) : new UserError('Bu cihazda kilidi açacak doğrulama kurulu değil.');
  }

  /** backup: bütün cihazlar kaybolduysa kasa şifreli yedekten kurulur (readBackup ile açılmış içerik). */
  createVault(name: string, backup?: BackupContents): Promise<void> {
    return this.track(async () => {
      this.requirePhase('setup');
      await this.requireUnlockReady();
      const keys = await createKeys(cleanName(name), this.platform.device.platform());
      await this.saveKeys(keys);
      await this.openSession(keys);
      if (backup) await this.writeBackup(backup);
    });
  }

  /**
   * Kullanıcıyı doğrular (biyometri / cihaz parolası) ve kasayı açar. Anahtarlar kaybolduysa (SecretLostError ya da
   * depoda yok) bu durumda yazılır (keysLost): kilit ekranı ne olduğunu söyler ve kasayı silmeyi önerir.
   */
  unlock(): Promise<void> {
    return this.track(async () => {
      this.requirePhase('locked');
      let raw: string | null;
      try {
        raw = await this.platform.secrets.load(this.key('anahtarlar'), t(UNLOCK_REASON));
      } catch (error) {
        // Platformun iletisi kataloğun anahtarıysa o anki dilde (masaüstünde ana süreç anahtarı gönderir); değilse olduğu gibi
        if (error instanceof SecretLostError) this.setState({ keysLost: messageOf(error) });
        throw error;
      }
      if (!raw) {
        this.setState({ keysLost: t(KEYS_MISSING) });
        throw new SecretLostError(KEYS_MISSING);
      }
      await this.openSession(parseKeys(raw));
    });
  }

  lock(): void {
    const session = this.session;
    if (!session) return;
    this.session = undefined;
    // Motor kapanır: sürmekte olan işi biter, yenisi başlamaz (inceleme bulgusu S11). Önceden eski motor kilitten sonra da
    // turları sürdürüp kayıt çözebiliyor, diske yazabiliyordu
    this.engineClosing = session.engine.close();
    // Panoda bekleyen parola ve kod kilitte silinir (inceleme bulgusu H6); kullanıcı arada başka bir şey kopyaladıysa kalır
    this.clearClipboard();
    this.stopEngineWatch?.();
    this.stopEngineWatch = undefined;
    session.sorted = undefined;
    // Geri alınabilen güncellemelerin ve silinen kayıtların önceki halleri de (şifreli) bellekten çıkar
    this.undoable.clear();
    this.deletedInfos.clear();
    // Bekleyen girişlerin cevapları da: girişler kutuda mühürlü kalır, sonraki açılışta yeniden sorulur
    this.loginAnswers.clear();
    this.postponedLogins.clear();
    void this.flushSyncInfo();
    clearInterval(this.idleTimer);
    this.stopPairing();
    void this.afterLock(session.coordinator);
    this.iconEntries = {};
    this.setState({
      phase: 'locked',
      records: [],
      unreadable: [],
      icons: {},
      devices: [],
      newDevices: [],
      conflicts: [],
      deleted: [],
      savedLoginQuestions: [],
      pairing: undefined,
      sync: { kind: 'alone', pendingCount: 0 },
    });
  }

  /**
   * Uygulama öne geldi: arka planda gelen mektuplar ve iCloud kutusu beklemeden işlenir. Kasa kilitliyken de bulut kutusuna
   * bakılır (inceleme bulgusu S3): mektuplar gelen kutusuna alınır, kasa açılınca birleşir.
   */
  onForeground(): void {
    this.onVisible();
    // "Uygulamadan çıkınca": beklenen çıkış (sistem ayarı) uzun sürdüyse dönüşte kilitlenir. Bekçi her dönüşte sıfırlanır
    const late = this.leaveGuard.visible();
    if (this.session && this.state.settings.lockOnLeave && late) this.lock();
    this.checkIdle();
    if (!this.session) {
      void this.link?.pumpCloud(true);
      return;
    }
    void this.link?.openInbox();
    void this.link?.pumpCloud(true);
    // Uygulama arka plandayken başka bir uygulamada oluşturulan geçiş anahtarı ya da kaydedilen parola
    void this.applyPendingPasskeys();
    void this.applyPendingLogins();
  }

  /**
   * Uygulama kullanıcıya göründü (açılışta görünürse, masaüstünde pencere gösterildi, telefonda öne geldi): yakındaki eşler
   * beklemeden yoklanır, kart "Bağlı"yı hemen gösterir; sonra öndeyken yarım dakikada bir (SyncCoordinator.probeNearby).
   */
  onVisible(): void {
    if (this.visible) return;
    this.visible = true;
    // Arka planda süresi dolan bağlantılar arayüze bildirilmedi (SyncCoordinator.refreshLive)
    if (this.session) this.requestRefresh();
    void this.link?.probeNearby();
  }

  /**
   * Bilgisayar uykudan uyandı (masaüstü; inceleme bulgusu S3): eşitleme taramayı yeniden kurar, eşleri yeniden bulur ve
   * bulut kutusuna bakar. Kasa kilitliyken de: kilitli Mac'in bekleyen mektubu uyanınca gider.
   */
  onWake(): void {
    void this.link?.wake();
  }

  /**
   * Uygulama arka plana geçti, masaüstünde pencere küçültüldü ya da gizlendi (LockSignalService.onLeave). Otomatik kilit
   * "Uygulamadan çıkınca"ysa kilitler; uygulamadan çıkaran iş sürerken (dosya seçici, doğrulama, kamera) ve QR gösterilirken
   * kilitlemez (leaveLock.ts). Platform gizliyken ulaşılamıyorsa (telefon) yakındaki eşlere "ayrılıyorum" denir: kartlarındaki
   * "Bağlı" hemen kalkar (POSTA_VE_BULUT.md 3.8 › Kart); masaüstü bildirim alanından eşitlemeye devam eder, demez.
   */
  onBackground(): void {
    const wasVisible = this.visible;
    this.visible = false;
    if (wasVisible && announcesAway(this.platform.visibility)) void this.link?.announceAway();
    if (!this.session || !this.state.settings.lockOnLeave || this.pairingLive()) return;
    if (this.leaveGuard.hidden()) this.lock();
  }

  /** Arayüz dışarıda bir şey açtı (bağlantı, dosya kutusu): hemen ardından gelen çıkış kilitlemez (leaveLock.ts). */
  expectLeave(): void {
    this.leaveGuard.expect();
  }

  /** Kullanıcı etkinliği: otomatik kilit sayacını sıfırlar. */
  touch(): void {
    this.lastActivity = this.now();
  }

  /**
   * Hareketsizlik süresi dolduysa kilitler (zamanlayıcıdan ve uygulama öne gelince çağrılır). "Uygulamadan çıkınca"
   * seçiliyken süre LEAVE_IDLE_MINUTES'tır (idleLockMinutes) ve beklenen çıkıştan sonra dışarıda uzun kalınınca da kilitler
   * (LeaveGuard.overdue). Uygulamadan çıkaran iş (dosya seçici, Google girişi) sürerken hareketsizlik sayılmaz, bitişi
   * etkinlik sayılır: uzun dosya seçimi dönüşte kilitlemez.
   */
  checkIdle(): void {
    // QR gösterilirken veya onay beklenirken kilitlenmez: kullanıcı ekrana bakıyor ama dokunmuyor
    if (!this.session || this.pairingLive()) return;
    if (this.state.settings.lockOnLeave && this.leaveGuard.overdue()) {
      this.lock();
      return;
    }
    const minutes = idleLockMinutes(this.state.settings);
    if (minutes === 0 || this.leaveGuard.busy()) return;
    const since = Math.max(this.lastActivity, this.leaveGuard.lastFlowEnd() ?? -Infinity);
    if (this.now() - since >= minutes * 60_000) {
      this.lock();
    }
  }

  /**
   * Eşleşme sürüyor mu (QR gösteriliyor, karşı cihaz bekleniyor ya da onay bekleniyor): otomatik kilit yalnız o sırada
   * muaftır. Biten eşleşme ('done') ve süresi dolan ya da reddedilen ('failed') ekran kapanana dek durumda kalır, muaf değildir.
   */
  private pairingLive(): boolean {
    const stage = this.state.pairing?.stage;
    return stage !== undefined && stage !== 'done' && stage !== 'failed';
  }

  /**
   * Bu cihazdaki kasayı ve anahtarları siler. Diğer cihazlardaki kasaya dokunmaz. Geri dönüşü yoktur (kasa yalnız bu
   * cihazdaysa bütün kayıtlar gider): kasa açıkken de kimlik yeniden doğrulanır (anahtar deposunun okunması sorar),
   * reddedilirse bir şey gönderilmez, bir şey silinmez. Kasa başka cihazlardaysa önce kendini onların listesinden çıkarır
   * (leave; KASA_VE_ANAHTARLAR.md 3.16): ulaşamadıkları silmeden sonra adlarıyla söylenir (leftBehind). Anahtarlar zaten
   * yoksa ya da sistem onları silmişse (SecretLostError) sorulacak bir şey de yoktur: kasa bu cihazda zaten açılamaz
   * (kilit ekranından çıkış yolu, keysLost); imzalayamaz, kendini çıkarmaz. Silmeden sonra cihazda kasadan hiçbir şey
   * kalmaz (cihaz ayarları kalır): geç biten ağ işi de silinen depoları yeniden yazamaz.
   */
  resetDevice(): Promise<void> {
    return this.track(async () => {
      const keys = await this.platform.secrets.load(this.key('anahtarlar'), t(RESET_REASON)).catch((error: unknown) => {
        if (!(error instanceof SecretLostError)) throw error;
        return null;
      });
      const leftBehind = keys && this.session ? await this.leave(this.session) : undefined;
      // Bekleyen eşitleme bilgisi yazılmasın: silinen depo yeniden oluşurdu
      this.syncMetaDirty = false;
      this.lock();
      const link = this.link;
      this.link = undefined;
      // Sıradaki mektuplar mühürlenip kutuya girsin: silinen kutu sonradan yeniden yazılmasın
      await link?.detach();
      await link?.stop();
      // Yolda kalan ağ işi (yavaş cevap veren eş) kutuları ve ağ sırlarını silindikten sonra yeniden yazmasın
      await this.post.close();
      await this.secretsQueue;
      // Kapanan motorun süren turu (kayıtlar, başka cihazın silmesi) ve son silinenlerin süren yazması silinen depoları eski
      // kasanın şifreli içeriğiyle yeniden yazmasın: önce biterler
      await this.engineClosing.catch(() => undefined);
      await this.deletedQueue;
      // Geliş sırasının süren yazması ve okuması silinen depoyu yeniden oluşturmasın, eski kasanın sayacını ve halkasını geri
      // getirmesin (dönem değişti: süren okumanın sonucu atılır; 4960d21 incelemesi, bulgu 3)
      this.arrivalsEpoch++;
      this.arrivals = undefined;
      this.arrivalsLoading = undefined;
      this.pendingOpArrivals = [];
      this.legacyTrace = undefined;
      this.inboxes = undefined;
      this.stopArrivalWatch?.();
      this.stopArrivalWatch = undefined;
      this.arrivalsDirty = false;
      await this.arrivalsQueue;
      await this.platform.secrets.remove(this.key('anahtarlar'));
      await this.platform.secrets.remove(this.key(NETWORK_SECRETS)).catch(() => undefined);
      await Promise.all(STORAGE_NAMES.map((name) => this.platform.storage.removeItem(this.key(name))));
      // Cihaz başkasına verilebilir: bu cihazın Google Drive belirteci silinir (Drive'ı kullanma ayarı da kapanır), onaylı
      // tarayıcılar unutulur; yeni kasa önceki sahibinin hesabıyla ve tarayıcı güvenleriyle başlamaz (1 Aralık 2026'da Windows'ta
      // ikisi de kalmıştı). İzin Google hesabında kalır: geri almak aynı hesaptaki diğer cihazların da bağlantısını keserdi (26
      // Aralık 2026); cihazı başkasına veren izni Google hesabından kaldırır. Ağ yoksa ya da takılırsa silme beklemez. Son yedeğin
      // zamanı silinen kasanındır: kalsaydı yeni kasa eski tarihi gösterir, yedek şeridi çıkmazdı (3.16)
      await this.updateSettings({ driveSync: false, lastBackupAt: undefined }).catch(() => undefined);
      await Promise.race([
        Promise.all([this.platform.drive.disconnect().catch(() => undefined), this.platform.extensionLink?.resetClients().catch(() => undefined)]),
        new Promise((resolve) => setTimeout(resolve, LEAVE_CLEANUP_MS)),
      ]);
      this.records = new StorageRecordStore(this.platform.storage, this.key('kayitlar'));
      this.registry = new StorageRegistryStore(this.platform.storage, this.key('cihaz-listesi'));
      this.conflicts = new StorageConflictStore(this.platform.storage, this.key(CONFLICTS));
      this.deletedBin = new StorageDeletedStore(this.platform.storage, this.key(DELETED));
      this.post = new PostOffice(this.platform.storage, this.key('giden'), this.key('gelen'), this.now);
      clearTimeout(this.syncMetaTimer);
      this.syncMetaTimer = undefined;
      this.syncMeta = undefined;
      this.syncMetaDirty = false;
      this.syncMetaUrgent = false;
      this.syncMetaWrittenAt = -Infinity;
      this.setState({
        phase: 'setup',
        self: undefined,
        recordCount: 0,
        selfRemoved: false,
        cloudIssues: {},
        driveAccount: undefined,
        keysLost: undefined,
        leftBehind,
      });
    });
  }

  /** Kurulum ekranındaki "şu cihazlara bildirilemedi" notu kapatıldı. */
  dismissLeftBehind(): void {
    this.setState({ leftBehind: undefined });
  }

  /**
   * Kendini çıkarma (KASA_VE_ANAHTARLAR.md 3.16): silmeden önce diğer cihazlara bu cihazı listeden çıkaran imzalı işlem
   * gider (SyncEngine.sealLeave, SyncCoordinator.leave). Kasa önce ağdan bırakılır: ayrılış bu cihazda uygulanmaz, tur onu
   * geri getirmesin. Ulaşılamayan cihazlar adlarıyla döner; adlar şimdi alınır (silince liste de gider), yalnız gösterilir.
   * Listede başka cihaz yoksa ya da bu cihaz zaten çıkarılmışsa bir şey gönderilmez. Takılan yeni cihaz da ayrılışını bırakır
   * ("Sil ve yeniden bağlan"; strandedStatus yalnız yerel bir tahmin: ekleyen eklemeyi kilitli bir eşin kutusuna bırakmış
   * olabilir, önceki sürümün ekleyeni bunu söylemez; o eş eklemeyi sonra işler, ayrılış gelmeseydi silinen cihazı listede
   * tutardı) ama kalanların cevabı beklenmez, not da çıkmaz: onu tanımayanlar yerel ağda kabul etmez, mektup yalnız bulut
   * kutularına bırakılır (27 Aralık 2026 incelemesi; önceden 15 sn bekleyip yanlış "bildirilemedi" notu çıkıyordu).
   */
  private async leave(session: Session): Promise<LeftBehind | undefined> {
    const { engine, coordinator, identity } = session;
    if (engine.registry.isSelfRemoved()) return undefined;
    const stranded = strandedStatus(this.state.devices, this.now()) !== undefined;
    const peers = engine.registry.trustedPeers();
    if (peers.length === 0) return undefined;
    this.setState({ leaving: true });
    let unreached: string[];
    try {
      // Ayrılış mektubu da geçişli bilgiyi taşır: takılan yeni cihaz kalanlardan kimin onu tanıdığını böyle öğrenir (seen.ts).
      // Bu cihazın eklediği cihaza, eklemesi gelen ya da bulut kutusuna bırakılmış eşler de yazılır (introduced): onlar onu
      // uyanınca tanıyacak, yeni cihaz takıldı sanmasın
      const introduced = await this.handedIntroductions(engine);
      const { op, letters } = await engine.sealLeave((peerId) => ({ seen: this.seenFor(peerId), introduced: introduced.get(peerId) }));
      await coordinator.detach();
      unreached = await coordinator.leave(letters, op.opId, this.leaveWaitMs, stranded);
      // Bu cihazın bulut kutusu (Drive'daki okur işareti dahil) da silinir; olmazsa kalır, mektuplar zaten açılamaz
      await Promise.race([coordinator.forget(identity.deviceId), new Promise((resolve) => setTimeout(resolve, LEAVE_CLEANUP_MS))]);
    } catch {
      unreached = peers.map((peer) => peer.deviceId);
    } finally {
      this.setState({ leaving: false });
    }
    if (unreached.length === 0 || stranded) return undefined;
    const missing = new Set(unreached);
    return {
      self: identity.publicInfo.name,
      devices: peers
        .filter((peer) => missing.has(peer.deviceId))
        .map((peer) => peer.name)
        .sort((a, b) => a.localeCompare(b, 'tr')),
      someReached: missing.size < peers.length,
    };
  }

  /** Eklenen cihaz → eklemesi gelen ya da bulut kutusuna bırakılmış eşler (postOffice.handedAdds; okunamazsa boş). */
  private async handedIntroductions(engine: Session['engine']): Promise<Map<string, string[]>> {
    const result = new Map<string, string[]>();
    const handed = await this.post.handedAdds().catch((): Record<string, string[]> => ({}));
    for (const [peerId, opIds] of Object.entries(handed)) {
      for (const op of engine.registry.getOpsByIds(opIds)) {
        if (op.kind !== 'add' || op.targetId === peerId) continue;
        result.set(op.targetId, [...(result.get(op.targetId) ?? []), peerId]);
      }
    }
    return result;
  }

  /**
   * Anahtarları kaybolan kasa (keysLost), silmeden önce: kasanın durduğu diğer cihazlar (ağ sırlarındaki eşler) ve bu
   * cihazın kendi değişikliklerinden henüz hiçbir yere gitmemiş olanlar. Anahtar gerekmez: kayıtların kimliği ve HLC'si,
   * giden kutusu ve eşitleme bilgisi açıktır, ağ sırları doğrulamasız okunur. Kayıtlar bu cihazda zaten açılamaz; silmek
   * yalnız giden kutusundaki, diğer cihazlara mühürlü mektupları götürür (kilitli ağ onları yine bırakabilir).
   * Diğer cihazlar ancak ağ sırlarından bilinir: açılamıyorsa (masaüstünde kasa anahtarlarıyla aynı anahtarla şifreli:
   * anahtar zinciri, DPAPI ya da anahtarlık sıfırlandı), yoksa ya da bozuksa devices yoktur (bilinmiyor; kasa kurulunca
   * yazılırlar). O zaman mektuplar da gidemez: eşleri bulacak anahtarlar yok.
   */
  async lostVaultInfo(): Promise<{ devices?: string[]; unsent: number }> {
    const selfId = this.state.self?.deviceId;
    if (!selfId) return { unsent: 0 };
    const raw = await this.platform.secrets.loadBackground(this.key(NETWORK_SECRETS)).catch(() => null);
    const secrets = parseSecrets(raw, selfId);
    if (!secrets) return { unsent: 0 };
    const peers = secrets.peers.map((peer) => peer.info);
    if (peers.length === 0) return { devices: [], unsent: 0 };
    const [stored, transit, meta] = await Promise.all([this.records.getAll(), this.post.inTransit(), this.syncInfo()]);
    const reaches = peers.map((info) => ({
      info,
      selfId,
      through: meta[info.deviceId]?.through,
      waiting: transit[info.deviceId] ?? { inbox: {}, cloud: {}, outbox: {} },
    }));
    return {
      devices: peers.map((info) => info.name).sort((a, b) => a.localeCompare(b, 'tr')),
      unsent: onlyHere(selfId, reaches, stored),
    };
  }

  // --- Kayıtlar ---

  /**
   * Kaydın tam içeriği (ayrıntıda parolayı göstermek, düzenleme formu, eklentinin doldurması): yalnız o kayıt çözülür.
   * Çağıran içeriği kısa süre tutar (form kapanınca bırakır); bellekte duran liste bilgisidir (state.records).
   */
  async revealRecord(id: string): Promise<RecordPayload> {
    return this.readRecord(this.requireSession(), id);
  }

  /**
   * Kayıtların tam içeriği, yalnız istenenler (Chrome eklentisinin kaydetme kararı: sitenin kayıtlarının parolası formdaki
   * parolayla karşılaştırılır). Olmayan ya da okunamayan kayıt sonuçta yoktur.
   */
  async revealRecords(ids: readonly string[]): Promise<Map<string, RecordPayload>> {
    const session = this.requireSession();
    const result = new Map<string, RecordPayload>();
    for (const id of new Set(ids)) {
      const payload = await this.readRecord(session, id).catch(() => undefined);
      if (payload) result.set(id, payload);
    }
    return result;
  }

  /**
   * Kaydın alanını panoya kopyalar (copy): yalnız o kayıt çözülür, parola ve kod anahtarı arayüze gitmez. Doğrulama
   * kodunda o anki kod kopyalanır.
   */
  async copyField(id: string, field: CopyKind): Promise<void> {
    const { data } = await this.readRecord(this.requireSession(), id);
    const text =
      field === 'otp' ? (await this.codeOf(data)).code : field === 'username' ? data.kullaniciAdi : field === 'note' ? data.not : data.parola;
    if (!text) throw new UserError(field === 'password' ? 'Bu hesapta parola yok.' : field === 'note' ? 'Bu kayıtta not yok.' : 'Kayıt bulunamadı.');
    await this.copy(text, field);
  }

  /** Kaydın o anki doğrulama kodu (Kodlar ekranı, ayrıntı, eklenti): anahtar VaultApp'ten çıkmaz. */
  async currentCode(id: string): Promise<CurrentCode> {
    return this.codeOf((await this.readRecord(this.requireSession(), id)).data);
  }

  /**
   * Kaydı yazar: id yoksa yeni kayıt; varsa değişiklik (RecordEdit) kaydın tam içeriği üzerine motorun sırasında uygulanır,
   * kayıt arada silindiyse yazılmaz (Kayıt bulunamadı). undoable: güncellemenin önceki hali birkaç dakika geri alınabilir
   * (undoUpdate). Dışarıdan gelen güncellemeler içindir: Chrome eklentisinin "Güncelle"si, Android'de otomatik doldurmanın
   * kaydetmesi (inceleme bulguları H11, H16). Yeni kayıtta geri alınacak bir şey yoktur. external: kayıt formdan değil
   * dışarıdan geldi (eklentinin "Kaydet"i): mağaza değerlendirmesinin mutlu anı sayılmaz (reviewPrompt.ts).
   */
  saveRecord(edit: RecordEdit, id?: string, options: { undoable?: boolean; external?: boolean } = {}): Promise<string> {
    return this.track(async () => {
      const session = this.requireSession();
      const lastUpdated = new Date(this.now()).toISOString();
      const { records, previous } = await this.rewrite(session, id === undefined ? [] : [id], (current) => {
        const full = id === undefined ? undefined : current.get(id)?.payload;
        if (id !== undefined && !full) throw new UserError('Kayıt bulunamadı.');
        // v4 simgeyi kayıtta tutmaz (siteIcons.ts): v3'ün simge alanı kaydedilirken atılır
        const { favicon: _legacy, ...metadata } = edit.metadata ?? full?.metadata ?? {};
        const data = { ...(full?.data ?? { kullaniciAdi: '', parola: '' }), ...edit.data } as ParolaData;
        // Parola değiştiyse gizlenen uyarı kalkar: yeni parola yeniden denetlenir (ARAYUZ_KURALLARI.md 5.16)
        return [{ ...(id !== undefined && { id }), payload: withPasswordCheck(full, { data, metadata: { ...metadata, lastUpdated } }) }];
      });
      await this.refresh();
      const [record] = records;
      const before = previous.get(record.id);
      if (options.undoable && before) this.rememberUndo(record.id, before, record.hlc);
      session.coordinator.changed();
      // Formdan kaydedilen kayıt mutlu andır; eklentinin ve otomatik doldurmanın kaydı ya da güncellemesi değil
      if (!options.undoable && !options.external) this.review?.happy('recordSaved');
      return record.id;
    });
  }

  /**
   * Kaydın parola uyarısını (zayıf, tekrar eden) gizler ya da yeniden gösterir (ARAYUZ_KURALLARI.md 5.16): bayrak
   * metadata'dadır (uyariGizli), kullanıcının değişikliği olarak yazılır ve eşitlenir. Hesap değişmediği için son
   * değişiklik zamanı (lastUpdated) korunur; bayrak zaten öyleyse bir şey yazılmaz.
   */
  setWarningHidden(id: string, hidden: boolean): Promise<void> {
    return this.track(async () => {
      const session = this.requireSession();
      const { records } = await this.rewrite(session, [id], (current) => {
        const full = current.get(id)?.payload;
        if (!full) throw new UserError('Kayıt bulunamadı.');
        if (isWarningHidden(full.metadata) === hidden) return [];
        const { favicon: _legacy, ...metadata } = full.metadata;
        return [{ id, payload: { data: full.data, metadata: withWarningHidden(metadata, hidden) } }];
      });
      if (records.length === 0) return;
      await this.refresh();
      session.coordinator.changed();
    });
  }

  /** Güncellemenin önceki hali (şifreli) ve yeni halin damgası, geri almak için (saveRecord › undoable). */
  private rememberUndo(id: string, before: StoredRecord, afterHlc: string): void {
    this.undoable.set(id, { before, afterHlc, until: this.now() + UNDO_WINDOW_MS });
  }

  /** Kaydın son güncellemesi hâlâ geri alınabilir mi: süre dolmadı ve kayıt o günden beri değişmedi. */
  canUndoUpdate(id: string): boolean {
    const entry = this.undoable.get(id);
    return entry !== undefined && entry.until > this.now() && this.session?.engine.summaryOf(id)?.hlc === entry.afterHlc;
  }

  /**
   * Son güncellemeyi geri alır: kaydın önceki hali yeni bir değişiklik olarak yazılır, bütün cihazlara eşitlenir. Süre
   * dolduysa (expired) ya da kayıt o günden beri değiştiyse (changed; başka bir cihazdan da) bir şey yazılmaz: sonraki
   * değişiklik ezilmez.
   */
  undoUpdate(id: string): Promise<'undone' | 'expired' | 'changed'> {
    return this.track(async () => {
      const session = this.requireSession();
      const entry = this.undoable.get(id);
      this.undoable.delete(id);
      if (!entry || entry.until <= this.now()) return 'expired';
      let outcome = 'undone' as 'undone' | 'changed';
      await this.rewrite(session, [id], async (current) => {
        if (current.get(id)?.hlc !== entry.afterHlc) {
          outcome = 'changed';
          return [];
        }
        const before = normalizeParolaPayload((await session.cipher.decryptRecord<RecordPayload>(entry.before)).payload as RecordPayload);
        const { favicon: _legacy, ...metadata } = before.metadata;
        return [{ id, payload: { data: before.data, metadata: { ...metadata, lastUpdated: new Date(this.now()).toISOString() } } }];
      });
      if (outcome === 'changed') return outcome;
      await this.refresh();
      session.coordinator.changed();
      return outcome;
    });
  }

  // --- Aynı anda düzenleme (inceleme bulgusu S7) ---

  /**
   * Bu cihazdaki (ezilen) hali geri yükler: kasadakinin üstüne yeni bir değişiklik olarak yazılır, bütün cihazlara
   * eşitlenir; kasadaki hal birkaç dakika geri alınabilir (undoUpdate). Kayıt başka cihazda silindiyse geri gelir.
   */
  restoreConflict(key: string): Promise<void> {
    return this.track(async () => {
      const session = this.requireSession();
      const conflict = await this.findConflict(session, key);
      const lost = normalizeParolaPayload((await session.engine.openConflict(conflict))?.payload);
      if (!lost) throw new UserError('Bu cihazdaki hali okunamadı.');
      const { favicon: _legacy, ...metadata } = lost.metadata ?? {};
      const id = conflict.lost.id;
      const { records, previous } = await this.rewrite(session, [id], () => [
        { id, payload: { data: lost.data, metadata: { ...metadata, lastUpdated: new Date(this.now()).toISOString() } } },
      ]);
      await session.engine.dropConflicts([key]);
      await this.refresh();
      const before = previous.get(id);
      if (before) this.rememberUndo(id, before, records[0].hlc);
      session.coordinator.changed();
      await this.refreshConflicts();
    });
  }

  /** Kasadaki hal kalır: bu cihazdaki (ezilen) hal silinir. */
  keepCurrent(key: string): Promise<void> {
    return this.track(async () => {
      const session = this.requireSession();
      await session.engine.dropConflicts([key]);
      await this.refreshConflicts();
    });
  }

  /**
   * Karşılaştırmada iki halin parolası ("Göster"e basınca): ezilen halin ve kasadakinin (yoksa undefined). Arayüz
   * gizleyince bırakır.
   */
  async conflictPasswords(key: string): Promise<{ lost?: string; current?: string }> {
    const session = this.requireSession();
    const conflict = await this.findConflict(session, key);
    const lost = normalizeParolaPayload((await session.engine.openConflict(conflict))?.payload);
    const current = normalizeParolaPayload((await session.engine.get(conflict.lost.id))?.payload);
    return { lost: lost?.data.parola || undefined, current: current?.data.parola || undefined };
  }

  private async findConflict(session: Session, key: string) {
    const conflict = (await session.engine.conflicts()).find((candidate) => conflictKey(candidate) === key);
    if (!conflict) {
      void this.refreshConflicts();
      throw new UserError('Bu değişiklik artık saklı değil.');
    }
    return conflict;
  }

  private refreshConflicts(): Promise<void> {
    this.conflictQueue = this.conflictQueue.then(() => this.loadConflicts()).catch(() => undefined);
    return this.conflictQueue;
  }

  /**
   * Saklanan çakışmalar arayüz için çözülür; durumda yalnız gizli alansız bilgi kalır. İçeriği kasadakiyle aynı olan
   * (aynı değişiklik iki cihazda yapıldı ya da kullanıcı elle birleştirdi) sessizce atılır. Açılamayan ezilen hal ve
   * okunamayan kayıt gösterilmez, saklı kalır.
   */
  private async loadConflicts(): Promise<void> {
    const session = this.session;
    if (!session) return;
    const infos: RecordConflictInfo[] = [];
    const same: string[] = [];
    const unreadable = new Set(session.engine.unreadableRecordIds());
    for (const conflict of await session.engine.conflicts()) {
      const lost = normalizeParolaPayload((await session.engine.openConflict(conflict))?.payload);
      if (!lost || unreadable.has(conflict.lost.id)) continue;
      const current = normalizeParolaPayload((await session.engine.get(conflict.lost.id))?.payload);
      const info = conflictInfo(conflictKey(conflict), conflict, lost, current);
      if (info) infos.push(info);
      else same.push(conflictKey(conflict));
    }
    if (same.length > 0) await session.engine.dropConflicts(same);
    if (this.session !== session || JSON.stringify(infos) === JSON.stringify(this.state.conflicts)) return;
    this.setState({ conflicts: infos });
  }

  /**
   * Dışarıdan gelen kayıtları (Google Authenticator aktarması, tanıtım sitesinin örnek kasası) kimlikleriyle tek
   * seferde yazar; aynı kimlik varsa günceller. Gelen son değişiklik zamanı korunur: içe aktarmak parolayı değiştirmiş
   * sayılmaz.
   */
  importRecords(entries: Array<{ id: string; data: Partial<ParolaData>; metadata?: ParolaMetadata }>): Promise<void> {
    return this.track(async () => {
      const session = this.requireSession();
      const now = new Date(this.now()).toISOString();
      // Gelen kayıtta olmayan alanlar (parola, doğrulama kodu, geçiş anahtarı, bilinmeyen gizli alanlar) kasadaki kayıtta kalır
      await this.rewrite(
        session,
        entries.map((entry) => entry.id),
        (current) =>
          entries.map(({ id, data, metadata: given }) => {
            const full = current.get(id)?.payload;
            const { favicon: _legacy, ...metadata } = given ?? full?.metadata ?? {};
            return {
              id,
              payload: {
                data: { ...(full?.data ?? { kullaniciAdi: '', parola: '' }), ...data } as ParolaData,
                metadata: { ...metadata, lastUpdated: metadata.lastUpdated ?? now },
              },
            };
          })
      );
      await this.refresh();
      session.coordinator.changed();
      if (entries.length > 0) this.review?.happy('importDone');
    });
  }

  /**
   * Tarayıcının parola dosyasının (CSV) bu kasaya ne yapacağı (chromeImport.ts, YEDEK_VE_KURTARMA.md 3.19); kasaya bir şey
   * yazılmaz. Dosya yalnız bellekte okunur. Karşılaştırma için yalnız dosyadaki bir satırla aynı site ve kullanıcı adlı
   * kayıtlar çözülür. Okunamayan dosya anlaşılır bir UserError'la reddedilir.
   */
  chromeImportPlan(text: string): Promise<ChromeImportPlan> {
    return this.track(async () => {
      this.requireSession();
      const rows = parseChromePasswords(text);
      const records = this.state.records;
      const revealed = await this.revealRecords(chromeCandidates(rows, records));
      const vault = [...revealed].map(([id, { data, metadata }]) => ({
        id,
        metadata: metadata as ParolaMetadata,
        kullaniciAdi: (data as ParolaData).kullaniciAdi ?? '',
        parola: (data as ParolaData).parola ?? '',
      }));
      return chromeImportPlan(rows, vault);
    });
  }

  /**
   * Tarayıcıdan aktarılan kayıtları (chromeImportEntries) kullanıcının değişikliği olarak yeni kayıt olarak yazar; var olan
   * kayıtlar değişmez. Büyük dosyada arayüz donmasın diye parça parça yazılır, aralarda arayüze sıra verilir. Yazılan
   * kayıtlar diğer cihazlara eşitlenir. Bir parça yazılamazsa (ya da kasa arada kilitlenirse) yazılan parçalar kalır:
   * liste yine yenilenir ve eşitleme başlar, arayüz aynı dosyadan planı yeniden çıkarınca onlar "zaten kasada" sayılır
   * (ikinci tıklama çift kayıt eklemez). Dönen: yazılan kayıt sayısı.
   */
  importChromePasswords(entries: readonly ChromeEntry[]): Promise<number> {
    return this.track(async () => {
      const session = this.requireSession();
      const lastUpdated = new Date(this.now()).toISOString();
      let written = 0;
      try {
        for (let start = 0; start < entries.length; start += CHROME_IMPORT_CHUNK) {
          if (this.session !== session) throw new UserError('Kasa kilitli.');
          const chunk = entries.slice(start, start + CHROME_IMPORT_CHUNK);
          await session.engine.saveMany(chunk.map(({ payload: { data, metadata } }) => ({ payload: { data: { ...data }, metadata: { ...metadata, lastUpdated } } })));
          written += chunk.length;
          if (start + CHROME_IMPORT_CHUNK < entries.length) await new Promise((resolve) => setTimeout(resolve, 0));
        }
        if (written > 0) this.review?.happy('importDone');
      } finally {
        if (written > 0 && this.session === session) {
          session.coordinator.changed();
          await this.refresh();
        }
      }
      return written;
    });
  }

  /**
   * Google Authenticator'dan okunan hesaplar, kasaya göre işaretli (authenticatorImport.ts): aynı anahtar kasada varsa
   * hangi kayıtta olduğu. Bunun için yalnız doğrulama kodu olan kayıtlar çözülür; anahtarlar buradan çıkmaz.
   */
  async authenticatorAccounts(batches: MigrationBatch[]): Promise<AuthenticatorAccount[]> {
    const records = this.state.records;
    const withCodes = await this.revealRecords(records.filter((record) => record.otp).map((record) => record.id));
    const keys = vaultOtpKeys([...withCodes].map(([id, payload]) => ({ id, otp: payload.data.otp })));
    return authenticatorAccounts(batches, records, keys);
  }

  /**
   * Şifreli yedek (AGENTS.md 3.13): silinmemiş kayıtlar kullanıcının seçtiği parolayla şifreli tek dosyada. Bütün kasa
   * birden dışarı çıktığı için kasa açıkken de kimlik yeniden doğrulanır (anahtar deposunun okunması sorar). Dosyayı
   * arayüz kaydettirir; açık içerik bu fonksiyondan çıkmaz.
   */
  createBackup(password: string): Promise<{ fileName: string; text: string; count: number }> {
    return this.track(async () => {
      const problem = backupPasswordProblem(password);
      if (problem) throw new UserError(problem, { params: BACKUP_RULE_PARAMS });
      this.requireSession();
      await this.confirmIdentity(BACKUP_REASON);
      const { engine, identity } = this.requireSession();
      const records = (await listRecords(engine)).flatMap(({ id, hlc, deleted, payload }) => (deleted || !payload ? [] : [{ id, hlc, payload }]));
      const at = this.now();
      const { name, platform } = identity.publicInfo;
      // Tur sayısı bu cihazda ölçülür (inceleme bulgusu H9); testler sabit, kısa bir değer verir
      const iterations = await (this.backupIterations?.() ?? calibrateBackupIterations());
      const text = await sealBackup({ createdAt: at, device: { name, platform }, records }, password, { iterations });
      return { fileName: backupFileName(at), text, count: records.length };
    });
  }

  /**
   * Yedek dosyası kullanıcının seçtiği yere kaydedildi: zamanı cihazın ayarına yazılır (AppSettings.lastBackupAt; Ayarlar ›
   * Yedekleme "Son yedek", tek cihazlı kasanın güvence şeridi). Vazgeçilen kaydetme penceresi yazmaz.
   */
  noteBackupSaved(): Promise<void> {
    return this.updateSettings({ lastBackupAt: this.now() });
  }

  /** Yedek dosyasını açar (parolanın yavaş türetilmesi sürerken meşgul gösterilir); kasaya bir şey yazılmaz. */
  readBackup(text: string, password: string): Promise<BackupContents> {
    return this.track(() => openBackup(text, password));
  }

  /**
   * Yedeğin bu kasaya ne yapacağı; geri yüklemeden önce gösterilir. Kasa henüz kurulmadıysa her kayıt eklenir. Aynı içerik
   * tam içeriklerle karşılaştırılır: kasa bunun için çözülür (yedek de bütün kasayı açık taşır), sonuç parola taşımaz.
   */
  async restorePlan(contents: BackupContents): Promise<RestorePlan> {
    return restorePlan(contents, this.session ? await listRecords(this.session.engine) : []);
  }

  /**
   * Yedeği kasaya katar (restorePlan): kasada olmayan kayıtlar eklenir, kasadaki daha yeni değişiklik ezilmez. Yazılan
   * kayıtlar yeni değişiklik olarak diğer cihazlara eşitlenir; son değişiklik zamanı yedekteki gibi kalır.
   */
  restoreBackup(contents: BackupContents): Promise<{ added: number; updated: number }> {
    return this.track(() => this.writeBackup(contents));
  }

  /** Cihazın simge önbelleği (site → simge ve son kontrol); kasa kilitliyken boş. */
  iconCache(): SiteIconCache {
    return { ...this.iconEntries };
  }

  /**
   * Simgeleri yazar (null: siteyi önbellekten siler); önbellek kasa anahtarıyla şifreli saklanır, eşitlenmez. Site
   * simgeleri kapalıyken (settings.siteIcons, 3.11) hiçbir şey yazılmaz: Chrome eklentisinin gönderdiği simge de.
   */
  async saveIcons(updates: Record<string, SiteIconEntry | null>): Promise<void> {
    const session = this.session;
    if (!session || !this.state.settings.siteIcons) return;
    const next = { ...this.iconEntries };
    for (const [site, entry] of Object.entries(updates)) {
      if (entry === null) delete next[site];
      else next[site] = { checkedAt: entry.checkedAt, ...(isIcon(entry.icon) && { icon: entry.icon }) };
    }
    const blob = await session.cipher.encryptBlob(ICON_STORE, { v: ICON_CACHE_VERSION, sites: next });
    if (this.session !== session || !this.state.settings.siteIcons) return;
    this.iconEntries = next;
    await this.writeJson(ICON_STORE, blob);
    // Yazılırken simgeler kapatıldıysa (forgetIcons) bu yazma da geri alınır
    if (!this.state.settings.siteIcons) {
      await this.platform.storage.removeItem(this.key(ICON_STORE));
      return;
    }
    this.setState({ icons: iconsOf(next) });
  }

  /**
   * Site simgeleri kapatıldı (3.11): bu cihazın simge önbelleği bellekten ve depodan silinir, kayıtlarda baş harf görünür.
   * Açılınca simgeler sitelerden yeniden alınır (siteIcons.ts › connectSiteIcons).
   */
  private async forgetIcons(): Promise<void> {
    this.iconEntries = {};
    this.setState({ icons: {} });
    await this.platform.storage.removeItem(this.key(ICON_STORE));
  }

  /**
   * Geçiş anahtarını başka kayda taşır (passkeyMove): hedef anahtarla, kaynak anahtarsız yazılır ya da (anahtardan başka
   * şeyi yoksa) silinir; ikisi de yeni değişiklik olarak eşitlenir. Önce hedef yazılır: arada kalınırsa anahtar iki kayıtta
   * olur, kaybolmaz.
   */
  movePasskey(fromId: string, toId: string): Promise<void> {
    return this.track(async () => {
      const session = this.requireSession();
      if (fromId === toId) throw new UserError('Geçiş anahtarı aynı kayda taşınamaz.');
      const lastUpdated = new Date(this.now()).toISOString();
      const stamp = (payload: RecordPayload) => ({ data: payload.data, metadata: { ...payload.metadata, lastUpdated } });
      await this.rewrite(session, [fromId, toId], (current) => {
        const from = current.get(fromId)?.payload;
        const to = current.get(toId)?.payload;
        if (!from || !to) throw new UserError('Kayıt bulunamadı.');
        const { target, source } = passkeyMove(from, to);
        return [{ id: toId, payload: stamp(target) }, source ? { id: fromId, payload: stamp(source) } : { id: fromId, deleted: true as const }];
      });
      await this.refresh();
      session.coordinator.changed();
    });
  }

  /**
   * Geçiş anahtarı taşınınca kaynak kayıt silinecek mi (anahtardan başka bir şeyi yok: passkeyMove): pencere önceden
   * söyler. İki kaydın tam içeriği yalnız bunun için çözülür, arayüze yalnız sonuç gider.
   */
  async movePasskeyRemovesSource(fromId: string, toId: string): Promise<boolean> {
    const session = this.requireSession();
    const [from, to] = [await this.readRecord(session, fromId), await this.readRecord(session, toId)];
    return passkeyMove(from, to).source === undefined;
  }

  /**
   * Kaydı siler. Önceki hali şifreli olarak bu cihazın son silinenlerine girer (30 gün; KASA_VE_ANAHTARLAR.md 3.6 › Son
   * silinenler): silme geri alınabilir (restoreRecord). Okunamayan (bozulmuş) kayıt da silinir, son silinenlere girmez.
   * Kopya silme işaretinden önce, motorun sırasında yazılır: arada kapanan uygulama onu kaybettirmez; silme işareti
   * yazılamazsa kopya geri alınır (kayıt kasada durur).
   */
  deleteRecord(id: string): Promise<void> {
    return this.track(async () => {
      const session = this.requireSession();
      this.undoable.delete(id);
      let kept: DeletedEntry | undefined;
      let records: VaultRecord[];
      try {
        ({ records } = await this.rewrite(session, [id], async (current, stored) => {
          const record = current.get(id);
          const before = stored.get(id);
          if (!record?.payload || !before) return [];
          // Saklanamazsa silme yine olur; geri alınamaz
          await this.deletedEntry(session.cipher, before, this.now(), summarizeRecord(record.payload))
            .then(async (entry) => {
              await this.deletedBin.put([entry]);
              kept = entry;
            })
            .catch((error) => console.warn('Silinen kayıt saklanamadı', error));
          return [{ id, deleted: true as const }];
        }));
      } catch (error) {
        if (kept) await this.deletedBin.discard([kept]).catch(() => undefined);
        throw error;
      }
      if (records.length === 0) await session.engine.remove(id);
      await this.refresh();
      await this.refreshDeleted(session);
      session.coordinator.changed();
    });
  }

  /**
   * Okunamayan kayıtları siler (inceleme bulgusu S17): silme işareti diğer cihazlara da gider, oradaki kopya da silinir
   * (arayüz önce sorar). Geri alınamaz: içerik okunamıyor.
   */
  deleteUnreadable(): Promise<void> {
    return this.track(async () => {
      const session = this.requireSession();
      for (const id of session.engine.unreadableRecordIds()) await session.engine.remove(id);
      await this.refresh();
      session.coordinator.changed();
    });
  }

  /**
   * Silinen kaydı geri yükler (kayıt ayrıntısındaki "Geri al" ve Son silinenler › Geri yükle): kayıt aynı kimlikle, silmeden
   * yeni bir değişiklik olarak yazılır; silme başka cihazlara ulaştıysa onlarda da geri gelir ("son yazan kazanır"; önceki
   * sürüm de onu sıradan bir değişiklik olarak alır). İçerik silinmeden önceki halidir (son silinenlerde şifreli duran),
   * son değişiklik zamanı da: parola değişmedi. Kayıt arada başka yoldan geri geldiyse yazılmaz.
   */
  restoreRecord(id: string): Promise<void> {
    return this.track(async () => {
      const session = this.requireSession();
      const entry = (await this.deletedBin.all()).find((candidate) => candidate.record.id === id);
      if (!entry || isExpired(entry, this.now())) throw new UserError('Kayıt bulunamadı.');
      const payload = normalizeParolaPayload((await session.cipher.decryptRecord<RecordPayload>(entry.record)).payload as RecordPayload);
      // Geçiş anahtarı başka kayda taşındı (kaynak taşınırken silindi): geri gelirse anahtar iki kayıtta olurdu
      if (isPasskeyData(payload.data.passkey) && this.livePasskeys(session).has(payload.data.passkey.credentialId)) {
        await this.deletedBin.discard([entry]);
        await this.refreshDeleted(session);
        throw new UserError('Kayıt bulunamadı.');
      }
      const { favicon: _legacy, ...metadata } = payload.metadata;
      await this.rewrite(session, [id], (current) => (current.has(id) ? [] : [{ id, payload: { data: payload.data, metadata } }]));
      await this.deletedBin.discard([entry]);
      await this.refresh();
      await this.refreshDeleted(session);
      session.coordinator.changed();
    });
  }

  /** Son silinenlerden kalıcı siler (arayüz önce sorar); kasaya ve diğer cihazlara dokunmaz. */
  purgeDeleted(id: string): Promise<void> {
    return this.track(async () => {
      const session = this.requireSession();
      await this.deletedBin.remove([id]);
      await this.refreshDeleted(session);
    });
  }

  /** Son silinenleri boşaltır (arayüz önce sorar). */
  emptyDeleted(): Promise<void> {
    return this.track(async () => {
      const session = this.requireSession();
      await this.deletedBin.clear();
      await this.refreshDeleted(session);
    });
  }

  /**
   * Başka cihazdan gelen silmenin ezdiği kayıtlar (SyncEngine.onRemoteRemovals) bu cihazın son silinenlerine girer: kayıt
   * hangi cihazda silinirse silinsin her cihazda 30 gün geri yüklenebilir. Motorun sırasında çalışır, motoru çağırmaz.
   * Saklanamazsa eşitleme durmaz.
   */
  private async keepRemoteRemovals(cipher: LocalCipher, removed: RemoteRemoval[]): Promise<void> {
    try {
      const now = this.now();
      const entries: DeletedEntry[] = [];
      for (const { lost, by } of removed) {
        const deletedAt = deletedAtOf(by, now);
        if (isExpired({ v: 1, record: lost, deletedAt }, now)) continue;
        // Liste bilgisi özetten (gizli alan çözülmez); özet okunmuyorsa ilk listelenişte çıkarılır
        const summary = readRecordInfo(await cipher.decryptSummary(lost).catch(() => undefined));
        entries.push(await this.deletedEntry(cipher, lost, deletedAt, summary));
      }
      await this.deletedBin.put(entries);
    } catch (error) {
      // Hata motorun turuna dönmez: silme işareti yine yazılır, eşitleme durmaz
      console.warn('Silinen kayıt saklanamadı', error);
    }
  }

  /**
   * Bu cihazda silinmiş kayıt başka cihazda geri gelip (geri yükleme, değişiklik) yeniden silindi, bu cihaz aradaki halleri
   * görmedi (SyncEngine.onSupersededRemovals): saklanan hal son içerik değil, sunulursa değişiklikten önceki hal geri
   * gelirdi. Öğe bırakılır; son içerik silen cihazın son silinenlerinde durur.
   */
  private async dropSupersededDeleted(ids: string[]): Promise<void> {
    await this.deletedBin.remove(ids).catch((error) => console.warn('Son silinenler güncellenemedi', error));
  }

  /** Son silinenlerin öğesi; liste bilgisi (summary verildiyse) yerel anahtarla şifreli öğeye girer. */
  private async deletedEntry(cipher: LocalCipher, record: StoredRecord, deletedAt: number, summary?: RecordInfo): Promise<DeletedEntry> {
    // Bilgi şifrelenemezse öğe bilgisiz saklanır: ilk listelenişte özetten çıkarılır (önceki sürümün öğesi gibi)
    const info = summary
      ? await cipher.encryptBlob(deletedInfoName(record), deletedDisplayOf(summary)).catch((error: unknown) => {
          console.warn('Silinen kaydın bilgisi şifrelenemedi', error);
          return undefined;
        })
      : undefined;
    return { v: 1, record, deletedAt, ...(info && { info }) };
  }

  /** Kayıt son silinenlerden birinin geçiş anahtarını taşıyor mu (taşınan anahtarın yeni kaydı). */
  private carriesDeletedPasskey(session: Session, id: string): boolean {
    const credentialId = session.engine.summaryOf(id)?.summary.passkey?.credentialId;
    return credentialId !== undefined && [...this.deletedInfos.values()].some((view) => view.passkey === credentialId);
  }

  /** Kasadaki kayıtların geçiş anahtarı kimlikleri (özetlerden). */
  private livePasskeys(session: Session): Set<string> {
    return new Set(session.engine.summaries().flatMap(({ summary }) => (summary.passkey ? [summary.passkey.credentialId] : [])));
  }

  /** Süresi (30 gün) dolan son silinenler: kasa kilitliyken de silinir (silinme anı açık yazılı). */
  private async purgeExpiredDeleted(): Promise<void> {
    try {
      const now = this.now();
      const expired = (await this.deletedBin.all()).filter((entry) => isExpired(entry, now));
      if (expired.length > 0) await this.deletedBin.discard(expired);
    } catch (error) {
      console.warn('Son silinenler temizlenemedi', error);
    }
  }

  /**
   * Arayüzün son silinenler listesi. Yeniden kasada olan (başka cihazda ya da yoldan geri yüklenen: kasadaki hal öğeninkinden
   * farklı; aynıysa silme işareti henüz yazılıyor, öğe kalır ve listelenmez), süresi dolan, geçiş
   * anahtarı başka bir kayıtta yaşayan (taşındı) ve bu cihazın anahtarıyla açılmayan (önceki bir kasadan kalan) öğeler
   * depodan da çıkar: yalnız listelendiği haliyle (arada aynı kaydın yeni silinişi girdiyse o kalır). Yalnız öğenin liste
   * bilgisi çözülür (AGENTS.md 1.4); bilgisi olmayan (önceki sürümün yazdığı) öğede bir kez özetten, o da yoksa tam
   * içerikten çıkarılıp öğeye eklenir, içerik tutulmaz.
   */
  private refreshDeleted(session: Session): Promise<void> {
    this.deletedQueue = this.deletedQueue
      .then(async () => {
        if (this.session !== session) return;
        const now = this.now();
        const stale: DeletedEntry[] = [];
        const shown = new Map<string, DeletedView>();
        const passkeys = this.livePasskeys(session);
        for (const entry of await this.deletedBin.all().catch((): DeletedEntry[] => [])) {
          const live = session.engine.summaryOf(entry.record.id);
          // Kasadaki hal öğenin kendisi: silme işareti henüz yazılmadı (yerel silme ya da başka cihazın silmesi motorun
          // sırasında sürüyor). Öğe kalır, listelenmez; işaret yazılınca motorun değişikliği listeyi yeniden kurar
          if (live?.hlc === entry.record.hlc && !isExpired(entry, now)) continue;
          // Kasada yeni bir hal var (başka cihazda ya da yoldan geri yüklendi): öğe eskidi
          const view = isExpired(entry, now) || live ? undefined : await this.deletedViewOf(session, entry);
          if (view && !(view.passkey && passkeys.has(view.passkey))) shown.set(entry.record.id, view);
          else stale.push(entry);
        }
        if (this.session !== session) return;
        this.deletedInfos.clear();
        shown.forEach((value, id) => this.deletedInfos.set(id, value));
        // Durum beklemeden yazılır: depo yazılırken kilitlenen kasaya liste geri gelmesin (1.4)
        this.setState({ deleted: sortDeleted([...shown.values()].map(({ info }) => info)) });
        if (stale.length > 0) await this.deletedBin.discard(stale).catch(() => undefined);
      })
      .catch((error) => console.warn('Son silinenler okunamadı', error));
    return this.deletedQueue;
  }

  /** Öğenin arayüz bilgisi; aynı hal için bilgi bir kez çözülür. Açılmayan öğede undefined. */
  private async deletedViewOf(session: Session, entry: DeletedEntry): Promise<DeletedView | undefined> {
    const cached = this.deletedInfos.get(entry.record.id);
    if (cached?.hlc === entry.record.hlc && cached.info.deletedAt === entry.deletedAt) return cached;
    try {
      const display = await this.deletedDisplay(session, entry);
      return display && { hlc: entry.record.hlc, info: deletedInfoOf(entry, display), ...(display.passkey && { passkey: display.passkey }) };
    } catch {
      return undefined;
    }
  }

  private async deletedDisplay(session: Session, entry: DeletedEntry): Promise<DeletedDisplay | undefined> {
    const name = deletedInfoName(entry.record);
    if (entry.info) {
      const display = readDeletedDisplay(await session.cipher.decryptBlob(name, entry.info).catch(() => undefined));
      if (display) return display;
    }
    // Önceki öğe: bilgi bir kez çıkarılır ve öğeye eklenir
    let summary = readRecordInfo(await session.cipher.decryptSummary(entry.record).catch(() => undefined));
    if (!summary) {
      const full = await session.cipher.decryptRecord<RecordPayload>(entry.record);
      if (!full.payload) return undefined;
      summary = summarizeRecord(normalizeParolaPayload(full.payload));
    }
    const display = deletedDisplayOf(summary);
    // Eklenemezse öğe yine gösterilir: bilgi sonraki listelenişte yeniden çıkarılır
    await session.cipher
      .encryptBlob(name, display)
      .then((info) => this.deletedBin.annotate(entry, info))
      .catch((error) => console.warn('Son silinenler güncellenemedi', error));
    return display;
  }

  /**
   * Panoya kopyalar. Parola ve doğrulama kodu ayarlardaki süre dolunca panodan silinir; süre platforma da verilir: iPhone'da
   * uygulama arka plandayken sayaç durur, pano süresi dolunca işletim sistemi siler. İkisi diğer cihazların panosuna geçmez.
   */
  async copy(text: string, kind: CopyKind): Promise<void> {
    const seconds = this.state.settings.clipboardClearSeconds;
    const clearAfterSeconds = kind !== 'username' && seconds > 0 ? seconds : undefined;
    try {
      await this.platform.clipboard.write(text, { localOnly: kind !== 'username', clearAfterSeconds });
    } catch (cause) {
      // Sebep (tarayıcının, yerel katmanın İngilizce iletisi) günlüğe gider (inceleme bulgusu A7)
      throw new UserError('Panoya kopyalanamadı.', { cause });
    }
    // Kullanıcı yeni bir işe başladı: bekleyen mağaza değerlendirmesi istenmez (reviewPrompt.ts)
    this.review?.cancel();
    clearTimeout(this.clipboardTimer);
    this.copied = clearAfterSeconds ? text : undefined;
    if (clearAfterSeconds) {
      this.clipboardTimer = setTimeout(() => this.clearClipboard(), clearAfterSeconds * 1000);
    }
  }

  /** Panoda bekleyen parola ya da kod hâlâ duruyorsa silinir; metin bellekten bırakılır. */
  private clearClipboard(): void {
    clearTimeout(this.clipboardTimer);
    const text = this.copied;
    this.copied = undefined;
    if (text !== undefined) void this.platform.clipboard.clearIfUnchanged(text).catch(() => undefined);
  }

  // --- Cihazlar ve eşitleme ---

  /**
   * Cihazı listeden çıkarır. together: onunla birlikte çıkarılacaklar (çıkarma penceresinde seçilen, yalnız onun
   * üzerinden gelen cihazlar: DeviceView.dependents); bu cihaz ve listede olmayan sayılmaz. Hepsi tek değişikliktir.
   */
  removeDevice(deviceId: string, together: readonly string[] = []): Promise<void> {
    return this.track(async () => {
      if (deviceId === this.requireSession().engine.deviceId) {
        throw new UserError('Bu cihaz kendini listeden çıkaramaz.');
      }
      // Geri dönüşü yok (çıkarılan cihaz aynı kimlikle eklenemez): kasa açıkken de kimlik yeniden doğrulanır, reddedilirse
      // bir şey olmaz (inceleme bulgusu S8)
      await this.confirmIdentity(REMOVE_REASON);
      const { engine, coordinator } = this.requireSession();
      const others = together.filter((id) => id !== engine.deviceId && id !== deviceId && engine.registry.isTrusted(id));
      const removed = [deviceId, ...new Set(others)];
      await engine.removeDevices(removed);
      // Çıkarılan cihazların bulut kutusu kalmasın (Drive'daki okur işareti dahil)
      for (const id of removed) await coordinator.forget(id);
      await this.refresh();
      coordinator.changed();
    });
  }

  /**
   * Google Drive'a bağlanır (kullanıcı açınca; Google'ın hesap ve izin ekranı ancak o zaman çıkar). Bu cihaz Drive
   * kutusundan okuduğunu duyurur: diğer cihazlar evden uzaktayken mektuplarını oraya da bırakır. Bütün cihazlar aynı
   * Google hesabıyla bağlanmalı (kutu o hesabın Drive'ındaki gizli uygulama klasöründe).
   */
  connectDrive(): Promise<void> {
    return this.track(async () => {
      const selfId = this.requireSelfId();
      await this.platform.drive.connect();
      const left = await this.drive.announce(selfId).catch((cause: unknown) => {
        throw driveConnectError(cause);
      });
      // İşaret duruyordu (bağlantı kesilirken silinemedi): eşler bu cihazı Drive'dan okumuyor biliyor olabilir, duyurulur
      if (left) this.link?.readAgain('drive');
      this.setCloudIssue('drive', undefined);
      // Eşler bu cihazın Drive'dan okuduğunu hemen öğrenir (aynı ağda tablo, uzaktakilere Drive'dan; 3.12)
      await this.updateSettings({ driveSync: true });
      await this.refreshDriveAccount();
    });
  }

  /**
   * Google Drive bağlantısını keser: bu cihazın işareti, Drive kutusu ve belirteci silinir; izin Google'da kalır (diğer cihazlar bağlı kalır). Gönderenler
   * mektuplarını giden kutularında tutar; aynı ağda buluşunca yine gelir.
   */
  disconnectDrive(): Promise<void> {
    return this.track(async () => {
      const selfId = this.requireSelfId();
      // Önce ayar: eşitleme Drive'ı bırakır, kaybolan işareti yeniden koymaz (SyncCoordinator.cloudReaders); eşler bırakıldığını hemen öğrenir
      await this.updateSettings({ driveSync: false });
      // Bağlantı zaten kopmuşsa (izin Google hesabından kaldırıldı) kutu silinemez; yerel belirteç yine silinir (izin Google'da
      // kalır: hesap ve uygulama başınadır, diğer cihazlar bağlı kalır)
      await this.drive.clear(selfId).catch(() => undefined);
      await this.platform.drive.disconnect();
      await this.post.forgetCloud('drive');
      this.setCloudIssue('drive', undefined);
      this.setState({ driveAccount: undefined });
    });
  }

  /**
   * Bağlanmak isteyen yeni tarayıcıyı onaylar (CHROME_EKLENTISI.md 6.6). Onaylanan tarayıcı bundan sonra kasa açıkken bütün
   * hesapları alabilir: yeni cihaz eklemek gibi kimlik yeniden doğrulanır, kasa kilitliyken de açıkken de (anahtar
   * deposunun okunması sorar; kilitli kasa açılmaz, okunan anahtarlar bırakılır; kullanıcının kararı, 25 Aralık 2026).
   * Reddedilirse platformun hatası yükselir, onaylanmaz, istek süresi dolana dek bekler. Kasa yokken (karşılama ekranı)
   * sorulmaz: doğrulanacak anahtar da kasada bir şey de yoktur, kurulacak kasa zaten kilidi açacak doğrulamayı ister (3.2).
   * İstek bu arada reddedildiyse, süresi dolduysa ya da yenisi geldiyse false: yenisi onaylanmaz.
   */
  async approveExtension(): Promise<boolean> {
    const request = this.extensionRequest;
    if (!request) return false;
    if (this.state.phase !== 'setup') {
      this.extensionAuth ??= this.track(() => this.confirmIdentity(EXTENSION_REASON)).finally(() => {
        this.extensionAuth = undefined;
      });
      await this.extensionAuth;
    }
    if (this.extensionRequest !== request) return request.result === true;
    request.answer(true);
    return true;
  }

  /** Yeni tarayıcının isteğini reddeder; kimlik sorulmaz. */
  rejectExtension(): void {
    this.extensionRequest?.answer(false);
  }

  /** Masaüstü köprüsünden gelen onay isteği: durumda görünür, cevabı approveExtension ya da rejectExtension verir. */
  private askExtensionApproval(approval: ExtensionApproval, ended: (listener: () => void) => void): Promise<boolean> {
    // Aynı anda tek onay sorulur (masaüstü sağlar); yine de yenisi gelirse eskisi reddedilir
    this.extensionRequest?.answer(false);
    return new Promise<boolean>((resolve) => {
      const request: ExtensionRequest = {
        approval: { name: approval.name, code: approval.code },
        answer: (approved) => {
          if (this.extensionRequest !== request) return;
          request.result = approved;
          this.extensionRequest = undefined;
          this.setState({ extensionApproval: undefined });
          resolve(approved);
        },
      };
      this.extensionRequest = request;
      this.setState({ extensionApproval: request.approval });
      // Süresi doldu (masaüstü beklemeyi bıraktı): pencere kapanır, sonradan onaylamak bir şey yapmaz
      ended(() => request.answer(false));
    });
  }

  /** Bu cihazın adını değiştirir; yeni ad eşitlemeyle diğer cihazlara gider. Ad kimlik değildir. */
  renameDevice(name: string): Promise<void> {
    return this.track(async () => {
      const session = this.requireSession();
      const identity = session.identity.withName(cleanName(name));
      if (identity.publicInfo.name === session.identity.publicInfo.name) return;
      // Güncel ad cihaz profilindedir (anahtar deposundaki ad kurulumdaki addır)
      await this.writeJson('cihaz', { v: 1, self: identity.publicInfo } satisfies DeviceProfile);
      try {
        await session.engine.announce(identity);
      } catch (error) {
        await this.writeJson('cihaz', { v: 1, self: session.identity.publicInfo } satisfies DeviceProfile).catch(() => undefined);
        throw error;
      }
      // Oturum kopyalanmaz, yerinde güncellenir: motorun değişiklik dinleyicisi (openSession) bu oturum nesnesinin listesini
      // siler; kopyada liste kilitlenip açılana kadar donuyordu (8 Aralık 2026'da bulundu)
      session.identity = identity;
      session.coordinator.attach({ identity, engine: session.engine });
      await this.refresh({ self: identity.publicInfo });
      session.coordinator.changed();
    });
  }

  /**
   * Elle eşitleme (Cihazlar'daki "Eşitle", silme onayındaki "Önce eşitle"): aynı ağdaki eşlerle hemen, bulut kutularına da
   * bakılır ve bekleyen mektuplar bırakılır. Eşitlemeden sonra ulaşılabilen eş (aynı ağda ya da bulut yolu olan) yoksa false:
   * arayüz bunu söyler. Önceden bakılmaz: bu dönemde düşen eş de yeniden denenir, ulaşılırsa yine aynı ağdadır.
   */
  async syncNow(): Promise<boolean> {
    const { coordinator, engine } = this.requireSession();
    await Promise.all([coordinator.syncNearby(true), coordinator.pumpCloud(true)]);
    // Duyurulmamış yeni cihazın kendisi sayılmaz: ona ulaşmak eklemeyi diğer cihazlara götürmez ("Önce eşitle"; 27 Aralık 2026)
    const unannounced = new Set(unannouncedDevices(this.state.devices).map((device) => device.deviceId));
    return engine.registry
      .trustedPeers()
      .some((peer) => !unannounced.has(peer.deviceId) && (coordinator.isNearby(peer.deviceId) || coordinator.cloudRoute(peer.deviceId) !== undefined));
  }

  /**
   * Bu eşe giden kutusundaki mektuplar, yeniden eskiye (Cihazlar › cihaz › Mektuplar; POSTA_VE_BULUT.md 3.8 › Mektuplar).
   * Zarflar açılmaz: kayıtlar mektubun üstündeki sürümleriyle bu cihazdaki kayıtlara bakılarak verilir.
   */
  async lettersTo(deviceId: string): Promise<LetterView[]> {
    const { engine } = this.requireSession();
    const [letters, stored] = await Promise.all([this.post.lettersFor(deviceId), this.records.getAll()]);
    const local = new Map(stored.map((record) => [record.id, record]));
    const allOps = engine.registry.getOps();
    const ops = new Map(allOps.map((op) => [op.opId, op]));
    // Çıkarılan cihaz listede yok: adı onu ekleyen son işlemden
    const addedName = (deviceId: string) => allOps.filter((op) => op.kind === 'add' && op.targetId === deviceId).pop()?.target?.name;
    return letters.reverse().map((letter) => ({
      id: letter.id,
      createdAt: letter.createdAt,
      where: letter.where,
      records: letter.records.map(([id, hlc]) => ({ id, version: letterVersion(local.get(id), hlc), ...stampOf(hlc) })),
      devices: letter.ops.flatMap((opId) => {
        const op = ops.get(opId);
        if (!op) return [];
        const name = op.target?.name ?? engine.registry.getDevice(op.targetId)?.name ?? addedName(op.targetId);
        return [{ kind: op.kind, deviceId: op.targetId, ...(name !== undefined && { name }), own: op.actor.deviceId === op.targetId }];
      }),
    }));
  }

  async updateSettings(patch: Partial<AppSettings>): Promise<void> {
    const settings = normalizeSettings({ ...this.state.settings, ...patch });
    const capture = patch.allowScreenCapture !== undefined && this.platform.screenCapture.isSupported() ? settings.allowScreenCapture : undefined;
    // Ekran koruması (H21): korunurken önce bayrak, izin verilirken önce ayar; yarıda kalan iş ekranı korumasız bırakmaz
    if (capture === false) await this.platform.screenCapture.setAllowed(false);
    await this.writeJson('ayarlar', settings);
    if (capture === true) await this.platform.screenCapture.setAllowed(true);
    if (patch.language !== undefined) {
      await this.applyLanguage(settings.language);
      // Kilidin hazır olmama sebebi yeni dilde
      if (!this.state.unlockReadiness.ready) this.setState({ unlockReadiness: await this.readUnlockReadiness() });
    }
    this.setState({ settings });
    // Site simgeleri kapatıldı: istekler durur (siteIcons.ts ayarı her istekten önce okur), önbellek silinir
    if (patch.siteIcons === false) await this.forgetIcons();
    if (patch.autoUpdateCheck !== undefined) this.applyUpdateCheck(settings.autoUpdateCheck);
    if (patch.autoSync) {
      void this.session?.coordinator.syncNearby();
    }
    if (patch.icloudSync) {
      void this.link?.pumpCloud(true);
    }
    if (patch.driveSync !== undefined) {
      this.link?.cloudsChanged();
    }
    // Okunan kutular değişti: eşler turu beklemeden öğrenir. Turda hesaplanınca kapatıp iki tur arasında yeniden açmak hiç
    // söylenmiyordu (tablo kapalıyı söylemişti; eş o kutuyu reddedilmiş sayıyordu)
    if (patch.icloudSync !== undefined || patch.driveSync !== undefined) this.link?.boxesChanged();
    // Kasa kilitliyken ağ sadece otomatik eşitleme açıksa çalışır
    if (patch.autoSync !== undefined && !this.session && this.link) {
      if (settings.autoSync && this.link.hasPeers) void this.link.start().catch(() => undefined);
      else void this.link.stop();
    }
  }

  // --- Eşleştirme: QR'ı gösteren cihaz ---

  /**
   * Yeni cihaz eklemek bütün kasayı o cihaza verir: kasa açıkken de kimlik yeniden doğrulanır (yedek almak gibi; inceleme
   * bulgusu H1). Reddedilirse davet açılmaz. Bu ekranda okutulan ters yön kodu için yeniden sorulmaz (addDeviceFromCode).
   */
  async startInvite(): Promise<void> {
    const { identity, coordinator } = this.requireSession();
    if (!coordinator.supported) {
      throw new UserError('Bu platformda cihaz eşleştirme henüz desteklenmiyor.');
    }
    this.stopPairing();
    this.setState({ pairing: undefined });
    if (!(await this.authorizePairing(identity))) return;
    const attempt = this.pairingAttempt;
    // QR anahtarların özetini taşır: yeni cihaz bu cihazın işlemlerini ML-DSA imzasıyla ister, duyurusu yerinde olsun (3.14)
    await this.announceKeys();
    if (attempt !== this.pairingAttempt) return;
    const session = PairingSession.create(identity, { now: this.now });
    await coordinator.openInvite(session, { decide: (joiner, code) => this.askDecision(joiner, code) });
    // Davet açılırken ekrandan çıkıldı ("Değiştir") ya da yeni bir girişim başladı: bu davet kapanır, kod gösterilmez
    if (attempt !== this.pairingAttempt) {
      if (this.session?.coordinator === coordinator) void coordinator.closeInvite();
      return;
    }
    this.setState({ pairing: { role: 'inviter', stage: 'waiting', qr: session.qrPayload, expiresAt: session.expiresAt } });
    this.pairingTimer = setTimeout(() => {
      const pairing = this.state.pairing;
      if (pairing?.role === 'inviter' && pairing.stage === 'waiting') {
        void coordinator.closeInvite();
        this.setState({ pairing: { role: 'inviter', stage: 'failed', message: t('Kodun süresi doldu.') } });
      }
    }, Math.max(0, session.expiresAt - this.now()));
  }

  /**
   * Ters yön: yeni cihazın gösterdiği QR okundu (kamerası olmayan bilgisayar). Yeni cihaza QR'dan güvenilir; güvenlik kodu
   * önce yeni cihazda onaylanır, isteği gelince bu cihaz da adını ve kodu gösterip onay ister (inceleme bulgusu H1).
   * Kod ancak yeni cihaz bu cihazı bulup selam verince gösterilir: selamın sayısı koda girer, QR'ı gören biri kodu
   * önceden hesaplayıp tutturamaz (inceleme bulgusu H19). Yeni cihaz başka bir teklifi seçtiyse burada kod çıkmaz.
   * Kimlik, kod cihaz ekleme ekranında (davet açıkken, startInvite doğruladı) okutulduysa yeniden sorulmaz; değilse sorulur.
   */
  async addDeviceFromCode(qr: string): Promise<void> {
    const { identity, coordinator } = this.requireSession();
    if (!coordinator.supported) {
      throw new UserError('Bu platformda cihaz eşleştirme henüz desteklenmiyor.');
    }
    const joinerCode = await parseJoinerCode(qr.trim(), { now: this.now });
    const pairing = this.state.pairing;
    const authorized = pairing?.role === 'inviter' && pairing.stage === 'waiting';
    this.stopPairing();
    if (!authorized) {
      this.setState({ pairing: undefined });
      if (!(await this.authorizePairing(identity))) return;
    }
    // Girişim duyurudan önce alınır: anahtarlar duyurulurken ekrandan çıkılırsa davet açılmaz (startInvite gibi)
    const attempt = this.pairingAttempt;
    await this.announceKeys();
    if (attempt !== this.pairingAttempt) return;
    const session = PairingSession.forJoiner(identity, joinerCode, { now: this.now });
    // Selam davet açılır açılmaz gelebilir: kod, aşama gösterilmeden geldiyse aşamayla birlikte gösterilir
    let code: string | undefined;
    const greeted = (joiner: DevicePublicInfo, shown: string) => {
      code = shown;
      const current = this.state.pairing;
      if (attempt === this.pairingAttempt && current?.role === 'inviter' && current.stage === 'scanned' && current.code !== code) {
        this.setState({ pairing: { ...current, code } });
      }
    };
    // Selam ve istek sadece okunan QR'ın sahibinden kabul edilir (PairingSession.forJoiner)
    await coordinator.openInvite(session, {
      decide: (joiner, shown) => this.askDecision(joiner, shown),
      greeted,
    });
    // Davet açılırken ekrandan çıkıldı ya da yeni bir girişim başladı
    if (attempt !== this.pairingAttempt) return;
    this.setState({
      pairing: { role: 'inviter', stage: 'scanned', joiner: joinerCode.device, expiresAt: joinerCode.expiresAt, ...(code && { code }) },
    });
    this.pairingTimer = setTimeout(() => {
      if (this.state.pairing?.role === 'inviter' && this.state.pairing.stage === 'scanned') {
        void coordinator.closeInvite();
        this.setState({ pairing: { role: 'inviter', stage: 'failed', message: t('Kodun süresi doldu.') } });
      }
    }, Math.max(0, joinerCode.expiresAt - this.now()));
  }

  /**
   * Yeni cihaz bildirimine "Tamam" (inceleme bulgusu H1): gösterilen cihazlar bu cihazda tanınmış sayılır, bildirim bir
   * daha çıkmaz. Yalnız gösterilenler: bu arada gelen yeni bir cihaz bildirilmeye devam eder.
   */
  async acknowledgeNewDevices(deviceIds: readonly string[]): Promise<void> {
    const session = this.requireSession();
    const added = deviceIds.filter((deviceId) => !session.known.has(deviceId));
    if (added.length === 0) return;
    added.forEach((deviceId) => session.known.add(deviceId));
    await this.writeJson(KNOWN_DEVICES, { v: 1, ids: [...session.known] } satisfies KnownDevices);
    await this.render({});
    // Bu cihazın eklediği cihaz tanındı: ikinci cihaz bağlandı, eşleştirme bitti (bildirim kalktıysa sakin an;
    // reviewPrompt.ts). Başka bir cihazın eklediği cihazın bildirimi güvenlik içindir, mutlu an değildir
    const selfId = session.identity.deviceId;
    if (added.some((deviceId) => session.engine.registry.introducer(deviceId)?.by.deviceId === selfId)) this.review?.happy('deviceAdded');
  }

  /** Güvenlik kodları aynıysa true ile onaylanır. */
  confirmPairing(accept: boolean): void {
    this.decision?.(accept);
  }

  /** Eşleştirme ekranından çıkılınca: açık davet kapanır, bekleyen onay reddedilir. */
  closePairing(): void {
    this.stopPairing();
    this.setState({ pairing: undefined });
  }

  // --- Eşleştirme: yeni cihaz ---

  /** Yeni cihazı QR kodundaki kasaya katar. Başarısız olursa cihaza hiçbir şey yazılmamış olur. */
  async joinWithCode(name: string, code: string): Promise<void> {
    this.requirePhase('setup');
    if (!this.platform.network.isSupported()) {
      throw new UserError('Bu platformda cihaz bağlantısı henüz desteklenmiyor.');
    }
    await this.requireUnlockReady();
    const invitation = await parseInvitation(code.trim(), { now: this.now });
    const device = await this.newDevice(name);
    // Kod klasik eşleşmede hemen, taahhütlü eşleşmede (QR anahtar özeti taşıyor, 3.14) QR sahibinin cevabıyla gelir
    await this.join(device, (signal) =>
      joinVault({
        network: this.platform.network,
        identity: device.identity,
        engine: device.engine,
        invitation,
        signal,
        onStage: (stage, code6) => this.setState({ pairing: { role: 'joiner', stage, inviter: invitation.device, ...(code6 && { code: code6 }) } }),
      }).then(() => invitation.device)
    );
  }

  /**
   * Ters yön (kamerası olmayan yeni cihaz, bilgisayar): QR'ı bu cihaz gösterir, kasası açık cihaz okutur. Okutan cihaz
   * bulunup selama cevap verince iki ekrandaki güvenlik kodu (selamın sayısıyla) burada onaylanır (confirmPairing).
   * Başarısız olursa cihaza hiçbir şey yazılmaz.
   */
  async joinShowingCode(name: string): Promise<void> {
    this.requirePhase('setup');
    if (!this.platform.network.isSupported()) {
      throw new UserError('Bu platformda cihaz bağlantısı henüz desteklenmiyor.');
    }
    await this.requireUnlockReady();
    const device = await this.newDevice(name);
    const code = JoinerCode.create(device.identity, { now: this.now });
    let inviter: DevicePublicInfo | undefined;
    let code6 = '';
    await this.join(device, async (signal) => {
      this.setState({ pairing: { role: 'joiner', stage: 'showing', qr: code.qrPayload, expiresAt: code.expiresAt } });
      await joinShowingCode({
        network: this.platform.network,
        identity: device.identity,
        engine: device.engine,
        code,
        signal,
        searchTimeoutMs: Math.max(0, code.expiresAt - this.now()),
        confirm: async (found, shown) => {
          inviter = found;
          code6 = shown;
          return this.askJoinDecision(found, code6);
        },
        onStage: (stage) => inviter && this.setState({ pairing: { role: 'joiner', stage, inviter, code: code6 } }),
      });
      return inviter as DevicePublicInfo;
    });
  }

  // --- İç işler ---

  private async openSession(keys: DeviceKeys): Promise<void> {
    // Kurulum ekranından ilk açılış (yeni kasa, katılım ya da yedek): kasa varken başlayanlar şimdi başlar
    if (this.state.phase === 'setup') this.setState(await this.vaultServices(this.state.settings));
    const restored = await DeviceIdentity.restore(keys.identity, this.algorithms);
    // Ad sonradan değişebilir: güncel ad cihaz profilinde, anahtar deposundaki ad kurulumdaki addır
    const profile = await this.readJson<DeviceProfile>('cihaz');
    const named = profile?.self.deviceId === restored.deviceId ? restored.withName(profile.self.name) : restored;
    const vaultKey = base64UrlToBytes(keys.localKey);
    const cipher = await LocalCipher.fromRawKey(vaultKey);
    // Parolanın yerel izi (tekrar eden parolalar): anahtarı kasa anahtarından türer, dışa aktarılamaz, kilitte bırakılır
    const fingerprint = await LocalFingerprint.fromVaultKey(vaultKey, PASSWORD_FINGERPRINT);
    vaultKey.fill(0);
    // Mektupları açabilsin diye KEM anahtarları motordan önce yüklenir (gelen kutusunda karma mühürlü mektup olabilir); imza
    // anahtarları da (imzaları doğrulamak ve işlemleri imzalamak için)
    const { identity: kemmed, settled } = await this.withKems(named, cipher);
    const identity = await this.withSignatures(kemmed, keys.localKey);
    // Önceki kilidin motoru kapanmadan açılmaz: yeni motorun saati onun son yazdıklarını görsün, düzenleme eşlerde
    // reddedilecek küçük bir damga almasın (inceleme bulgusu S11)
    await this.engineClosing;
    // Geliş sırası sayacı dışarıda kullanılmış değerlerden geri başlamaz (arrivals.ts). Okunamazsa kilit yine açılır (sıra yalnız
    // bilgidir; 4960d21 incelemesi, bulgu 2), ama bu açılışta sıra kullanılmaz: sayaç dolmuş gibi (arrival.ts) sürümler
    // sırasız yazılır, eşlerin sırası ölçülmez. Diskteki en büyük sıradan devam etmek yetmezdi: sayaç onu geçmiş olabilir (cihaz
    // listesi işlemleri de sayar), yeni sürüm eşin eski sırasının içinde kalıp yanlışlıkla "Eşitlendi" görünürdü. Sonraki
    // açılışta sırasız kayıtlar sayacın bir fazlasında sayılır (legacyArrival)
    const arrivals = await this.arrivalInfo().catch(() => undefined);
    const appVersion = await this.readAppVersion();
    // Kasa açılınca yalnız kayıtların özetleri (liste bilgisi) çözülür; gizli alanlar kullanılacakları an
    const engine = await SyncEngine.open<RecordPayload, RecordInfo>({
      identity,
      appVersion,
      cipher,
      records: this.records,
      registryStore: this.registry,
      conflicts: this.conflicts,
      arrivalFloor: arrivals ? arrivals.n : Number.MAX_SAFE_INTEGER,
      legacyArrival: arrivals?.legacyN,
      now: this.now,
      summarizer: createRecordSummarizer(fingerprint),
      onRemoteRemovals: (removed) => this.keepRemoteRemovals(cipher, removed),
      onSupersededRemovals: (ids) => this.dropSupersededDeleted(ids),
    });
    // Gelen kutusu açılmadan: kilitliyken gelen mektuptaki yeni cihaz da bildirilsin
    const known = await this.loadKnownDevices(engine);
    await this.syncInfo();
    const coordinator = this.link ?? this.createLink(identity.deviceId, emptySecrets(identity.deviceId));
    this.link = coordinator;
    const session: Session = { identity, engine, coordinator, known, cipher, appVersion };
    this.session = session;
    // Sayaç motorla birlikte, kilitten sonra da (kapanan motorun süren turu): kasa kilitliyken özet halkası bunu kullanır.
    // Her değişiklikten sonraki hal özet halkasına girer (sayaç ve bildikler aynı anda okunur): eş sonradan bu hale eşit
    // olduğunu bildirirse (durum mektubu, posta cevabı) bu cihaz o arada değişmiş olsa da tanınır
    this.stopArrivalWatch?.();
    const noteState = (change?: EngineChange<RecordPayload>) => {
      // Bu sürümün yazdığı kayıtlar sıra aldı: sırasız kayıtların izinden çıkar (artımlı; bulgu 5)
      if (change) this.legacyTrace?.written(change.records.map((record) => record.id));
      const n = engine.arrivalCount();
      const knowledge = engine.knowledge();
      this.noteArrival(n);
      // Cihaz listesi işlemlerinin geliş sırası (onarım, repair.ts): motor işlemleri uygularken sayacı artırdı
      if (change && (change.ops.length > 0 || (change.removedOps?.length ?? 0) > 0)) {
        this.noteOpArrivals(change.ops.map((op) => op.opId), n, change.from, new Set(knowledge.ops));
      }
      if (liveCounter(n) !== undefined) void knowledgeDigest(knowledge).then((digest) => this.noteSeenDigest(digest, n), () => undefined);
    };
    this.stopArrivalWatch = engine.onChange(noteState);
    noteState();
    this.stopEngineWatch?.();
    this.stopEngineWatch = engine.onChange((change) => {
      // Motor özetleri kendisi tutar: liste bir sonraki yenilemede onlardan kurulur
      if (change.records.length > 0) session.sorted = undefined;
      // Silinen ya da geri gelen kayıt: son silinenler yenilenir (geri gelen kayıt listeden çıkar)
      // Geçiş anahtarı taşındı: anahtarın yeni kaydı gelince taşınan kaynak listeden çıkar
      if (change.records.some((record) => record.deleted || this.deletedInfos.has(record.id) || this.carriesDeletedPasskey(session, record.id))) {
        void this.refreshDeleted(session);
      }
      // Yeni çakışma ya da çakışması olan kayıt değişti (aynı hale geldiyse çakışma atılır)
      if (change.conflicts || change.records.some((record) => this.state.conflicts.some((conflict) => conflict.id === record.id))) {
        void this.refreshConflicts();
      }
      // Ağ sırları kasa açıkken türetilir; cihaz listesi değişince yenilenir (geçersiz kalan işlem atılınca da)
      if (change.ops.length > 0 || (change.removedOps?.length ?? 0) > 0) void this.refreshSecrets(identity, engine);
    });
    this.iconEntries = await this.loadIcons(cipher);
    this.lastActivity = this.now();
    clearInterval(this.idleTimer);
    this.idleTimer = setInterval(() => this.checkIdle(), IDLE_CHECK_MS);

    await this.refreshSecrets(identity, engine);
    coordinator.attach({ identity, engine });
    // Kasa kilitliyken gelen mektuplar şimdi açılır
    await coordinator.openInbox();
    // Önceki açılışta diske yazılıp mektubu kurulmadan kalan değişiklikler (inceleme bulgusu S18); ağ başlamadan giden
    // kutusunda olsunlar
    await coordinator.resealOwn().catch(() => undefined);
    await this.refresh({ phase: 'unlocked', self: identity.publicInfo, icons: iconsOf(this.iconEntries), keysLost: undefined });
    await this.refreshConflicts();
    await this.purgeExpiredDeleted();
    await this.refreshDeleted(session);
    if (settled) void this.announceKeys();
    void this.applyAppLinks();
    void this.applyPendingPasskeys();
    void this.applyPendingLogins();
    // Mağaza değerlendirmesinin kullanım günü (reviewPrompt.ts; yalnız penceresi olan platformda)
    void this.review?.active();
    // Ağ başlatılamazsa kasa yine açılır; eşitleme yapılmaz
    await coordinator.start().catch(() => undefined);
    void coordinator.syncNearby();
  }

  private async writeBackup(contents: BackupContents): Promise<{ added: number; updated: number }> {
    const { engine, coordinator } = this.requireSession();
    const plan = restorePlan(contents, await listRecords(engine));
    // v4 simgeyi kayıtta tutmaz (siteIcons.ts): eski kayıtların simge alanı yazılırken atılır
    const entries = [...plan.add, ...plan.update].map(({ id, payload: { data, metadata: { favicon: _legacy, ...metadata } } }) => ({
      id,
      payload: { data, metadata },
    }));
    if (entries.length > 0) {
      await engine.saveMany(entries);
      await this.refresh();
      coordinator.changed();
    }
    return { added: plan.add.length, updated: plan.update.length };
  }

  /** Kasa kilitli açılış: ağ sırları varsa ve otomatik eşitleme açıksa mektup alışverişi başlar. */
  private async startLockedNetwork(selfId: string): Promise<void> {
    await this.arrivalInfo().catch(() => undefined);
    const raw = await this.platform.secrets.loadBackground(this.key(NETWORK_SECRETS)).catch(() => null);
    const link = this.createLink(selfId, parseSecrets(raw, selfId) ?? emptySecrets(selfId));
    this.link = link;
    if (this.state.settings.autoSync && link.hasPeers) {
      await link.start().catch(() => undefined);
    }
  }

  private createLink(selfId: string, secrets: NetworkSecrets): SyncCoordinator {
    const link: SyncCoordinator = new SyncCoordinator(
      {
        network: this.platform.network,
        clouds: [this.platform.cloudPost, this.drive],
        cloudSync: (kind) => (kind === 'icloud' ? this.state.settings.icloudSync : this.state.settings.driveSync),
        post: this.post,
        selfId,
        now: this.now,
        tickMs: this.tickMs,
        ...(this.lazyMs !== undefined && { lazyMs: this.lazyMs }),
        knownSeq: (deviceId) => reachSeqOf(this.syncMeta?.[deviceId]),
        userActiveAt: () => this.lastActivity,
        foreground: () => this.visible,
        knowledge: () => this.knowledge(),
        latestHlc: () => this.latestHlc(),
        autoSync: () => this.state.settings.autoSync,
        // Bırakılan ağın (kasa silindi) geç biten işi eşitleme bilgisini yeniden yazmasın
        onSynced: (peerId, info) => (this.link === link ? this.recordSync(peerId, info) : Promise.resolve()),
        boxEvidence: (peerId) => this.syncMeta?.[peerId]?.boxes,
        readsOf: (peerId) => this.syncMeta?.[peerId],
        announcedBoxes: () => this.readJson(ANNOUNCED_BOXES),
        saveAnnouncedBoxes: (boxes) => (this.link === link ? this.writeJson(ANNOUNCED_BOXES, boxes) : Promise.resolve()),
        repairInput: (peerId) => this.repairInput(peerId),
        diffInfo: (peerId) => this.syncMeta?.[peerId],
        // Geliş sırası (arrivals.ts): kasa açıksa motorun sayacı, kilitliyse son bilinen; depo okunmadıysa ölçülmez
        arrival: () => (this.arrivals ? liveCounter(this.session?.engine.arrivalCount() ?? this.arrivals.n) : undefined),
        noteDigest: (digest, n) => this.noteSeenDigest(digest, n),
        seenAt: (peerId, digest) => (this.arrivals ? (seenAt(this.arrivals, digest) ?? anchorAt(this.syncMeta?.[peerId], digest)) : undefined),
        seenFor: (peerId) => this.seenFor(peerId),
        inboxFor: (peerId) => this.inboxFor(peerId),
        onInbox: (sender, table) => (this.link === link ? this.noteInbox(sender, table) : Promise.resolve()),
        onIntroduced: (peerIds) => (this.link === link ? this.noteIntroduced(peerIds) : Promise.resolve()),
        echoOf: (peerId) => this.echoOf(peerId),
        onSeen: (sender, claims) => (this.link === link ? this.noteSeen(sender, claims) : Promise.resolve()),
        arrivals: () => this.recordArrivals(),
        onChange: () => this.requestRefresh(),
        onCloudIssue: (kind, issue) => this.setCloudIssue(kind, issue),
      },
      secrets
    );
    return link;
  }

  /** Kilitlenince bekleyen mektuplar mühürlenir; ağ, eş varsa ve otomatik eşitleme açıksa kilitli kipte sürer. */
  private async afterLock(coordinator: SyncCoordinator): Promise<void> {
    // Ağ (otomatik eşitleme kapalıysa ya da eş yoksa) motorun kapanmasını beklemeden durur: sürmekte olan iş ve onun
    // mektupları ağsız biter (inceleme bulgusu S11). Beklese, kilitli cihaz birkaç an daha mektup kabul ederdi
    const detached = coordinator.detach();
    if (!this.session && (!this.state.settings.autoSync || !coordinator.hasPeers)) {
      await coordinator.stop();
    }
    await detached;
  }

  private refreshSecrets(identity: DeviceIdentity, engine: SyncEngine): Promise<void> {
    const run = this.secretsQueue.then(async () => {
      const secrets = await deriveNetworkSecrets(identity, engine.registry.trustedPeers());
      await this.platform.secrets.saveBackground(this.key(NETWORK_SECRETS), serializeSecrets(secrets)).catch(() => undefined);
      await this.post.keepOnly(secrets.peers.map((peer) => peer.info.deviceId));
      await this.link?.updateSecrets(secrets);
    });
    this.secretsQueue = run.catch(() => undefined);
    return run;
  }

  /**
   * Kayıt deposundaki [kimlik, hlc] özeti ve işlem kimlikleri: ikisi de açıkta durur, kasa kilitliyken de okunur. Motorun
   * kuralıyla (storedKnowledge): kilitli cihazın kısa özeti açık kasanınkiyle karşılaştırılabilir.
   */
  private async knowledge(): Promise<Knowledge> {
    const [records, ops] = await Promise.all([this.records.getAll(), this.registry.getAll()]);
    return storedKnowledge(records, ops);
  }

  /** Arayüz durumu kasadan yeniden kurulur. Yenilemeler sırayla çalışır; değişmeyen durum bildirilmez (yeniden çizilmez). */
  private refresh(patch: Partial<AppState> = {}): Promise<void> {
    const run = this.renderQueue.then(() => this.render(patch));
    this.renderQueue = run.catch(() => undefined);
    return run;
  }

  /** Ağın bildirimleri (eşitleme başladı, bitti, mektup geldi): art arda gelenler tek yenilemede toplanır. */
  private requestRefresh(): void {
    if (this.renderRequested) return;
    this.renderRequested = true;
    this.renderQueue = this.renderQueue
      .then(() => {
        this.renderRequested = false;
        return this.render({});
      })
      .catch(() => undefined);
  }

  private async render(patch: Partial<AppState>): Promise<void> {
    const session = this.session;
    if (!session) return;
    const { engine, coordinator, identity } = session;
    this.pruneSyncInfo((deviceId) => engine.registry.isRemoved(deviceId));
    // Sıra deposu okunamadıysa (bulgu 2) sayaç eşlerin eski sırasının altından başlamış olabilir: sıra kullanılmaz
    const counting = this.arrivals !== undefined && liveCounter(engine.arrivalCount()) !== undefined;
    // Geçişli sıranın kapsadığı mektuplar göstergede sayılmaz (teslim sürer; seen.ts)
    const covered = counting ? reachedSeqs(this.syncMeta ?? {}) : {};
    // Başka cihazlardan bilinen gelen kutusu olguları (seen.ts inboxFactsOf)
    const relayed = Object.fromEntries(
      Object.entries(this.syncMeta ?? {}).flatMap(([deviceId, info]) => {
        const inbox = inboxFactsOf(info);
        return inbox && engine.registry.isTrusted(deviceId) ? [[deviceId, inbox] as const] : [];
      })
    );
    const [stored, transit] = await Promise.all([this.records.getAll(), this.post.inTransit(covered, relayed)]);
    if (this.session !== session) return;
    this.noteInboxes(transit);
    // İz listeye çıkmaz: yalnız hangi kayıtların aynı parolayı paylaştığı (reusedWith)
    session.sorted ??= sortRecords(toRecordSummaries(engine.summaries()));
    const records = session.sorted;
    const trusted = engine.registry.trustedDevices();
    const meta = this.syncMeta ?? {};

    // Eşlerinden biri bu sürümün bilmediği bir algoritmayı duyurduysa bu cihazdaki uygulama eski (outdated, 3.14 › gösterge)
    const selfStatus = selfQuantum(
      identity.algKeys?.map((entry) => entry.alg) ?? [],
      engine.registry.announcedSelf(),
      this.algorithms,
      engine.registry.newerPeers().length > 0
    );
    const conflicts = new Map(engine.registry.keyConflicts().map((conflict) => [conflict.deviceId, conflict.reportedBy]));
    // Kayıtların geliş sırası: motorun dizininden (okunamayan kaydınki diskten): eşin sırasından sonra gelenler eşte bilinmez
    // Sayaç dolduysa (2^53) sıra kullanılmaz: önceki kurala (damga sınırı) dönülür
    const versions = arrivalVersions(engine, stored, this.arrivals?.legacyN ?? 0);
    const devices: DeviceView[] = trusted.map((listed) => {
      const isSelf = listed.deviceId === identity.deviceId;
      // Bu cihazın sürümü kendisinden (listedeki kaydı kimliğin açık bilgisidir)
      const info = isSelf && session.appVersion ? { ...listed, appVersion: session.appVersion } : listed;
      const seq = isSelf || !counting ? undefined : seqOf(meta[info.deviceId]);
      // Bu eşin getirdiği sürüm onda da var (kaynak): taşıyanın kartı "ulaştığı bilinmiyor" demez
      const late = seq === undefined ? undefined : lateVersions(versions, seq, info.deviceId);
      const via = isSelf || !counting ? undefined : transitiveOf(meta[info.deviceId]);
      const viaLate = via && lateVersions(versions, via.seq, info.deviceId);
      // Aracının güncel adı (yalnız gösterilir); listeden çıktıysa yok
      const viaName = via && trusted.find((device) => device.deviceId === via.device)?.name;
      const reach = {
        info,
        selfId: identity.deviceId,
        through: meta[info.deviceId]?.through,
        ...(seq !== undefined && { seq }),
        ...(late && { late }),
        ...(via && { transitive: { seq: via.seq, ...(viaLate && { late: viaLate }), device: via.device, at: via.at, ...(viaName && { deviceName: viaName }) } }),
        ...(!isSelf && relayed[info.deviceId] && { relayedInbox: relayed[info.deviceId] }),
        waiting: transit[info.deviceId] ?? { inbox: {}, cloud: {}, outbox: {} },
      };
      const cloudRoute = coordinator.cloudRoute(info.deviceId);
      return {
        ...reach,
        isSelf,
        lastSyncAt: meta[info.deviceId]?.at,
        via: meta[info.deviceId]?.via,
        ...(!isSelf && meta[info.deviceId]?.introducedAt !== undefined && { introduced: true as const }),
        cloudRoute,
        readsBoxes: isSelf ? undefined : provenBoxes(meta[info.deviceId]?.boxes, this.now()),
        cloudFix: isSelf || cloudRoute ? undefined : this.cloudFix(info),
        // Silinen kayıtlar da sayılır: silme de eşe ulaşmalı
        behind: isSelf ? { cloud: 0, missing: 0, elsewhere: 0 } : peerBehind(reach, stored),
        clockOffsetMs: isSelf ? undefined : (coordinator.clockOffsetWith(info.deviceId) ?? engine.clockOffsetWith(info.deviceId)),
        clockRejected: isSelf ? 0 : engine.clockRejectionsFrom(info.deviceId),
        nearby: coordinator.isNearby(info.deviceId),
        connected: !isSelf && coordinator.connectedForView(info.deviceId),
        syncing: coordinator.isSyncing(info.deviceId),
        dependents: engine.registry.dependentsOf(info.deviceId),
        ...introductionOf(engine, info.deviceId),
        quantum: isSelf ? selfStatus : peerQuantum(info, this.algorithms),
        ...keyConflictOf(engine, conflicts.get(info.deviceId)),
        ...(isSelf ? {} : pendingAddsOf(engine, reach.waiting.adds)),
      };
    });
    const peers = devices.filter((device) => !device.isSelf);
    withCarriers(peers, stored);
    this.pruneInboxFacts(peers, stored);
    // Bekleyen: sadece bu cihazda duran kendi değişiklikleri. Bir eşe ulaşan, kilitli eşin gelen kutusuna ya da bir bulut
    // kutusuna bırakılan değişiklik bekleyen sayılmaz (bu cihaz kaybolsa da kaybolmaz).
    const pendingCount = onlyHere(identity.deviceId, peers, stored);
    const unconfirmed = unacknowledged(identity.deviceId, peers, stored);

    const sortedDevices = devices.sort((a, b) => Number(b.isSelf) - Number(a.isSelf) || a.info.name.localeCompare(b.info.name, 'tr'));
    const unreadable = engine.unreadableRecordIds();
    const next = {
      records,
      unreadable: JSON.stringify(unreadable) === JSON.stringify(this.state.unreadable) ? this.state.unreadable : unreadable,
      recordCount: records.length,
      devices: sortedDevices,
      newDevices: sortedDevices.filter((device) => !device.isSelf && !session.known.has(device.info.deviceId)).map((device) => device.info.deviceId),
      selfRemoved: engine.registry.isSelfRemoved(),
      sync: { ...syncView(peers, pendingCount), ...(unconfirmed > 0 && { unacknowledged: unconfirmed }) },
    };
    const { state } = this;
    const unchanged =
      Object.keys(patch).length === 0 &&
      next.records === state.records &&
      next.unreadable === state.unreadable &&
      next.recordCount === state.recordCount &&
      next.selfRemoved === state.selfRemoved &&
      JSON.stringify(next.devices) === JSON.stringify(state.devices) &&
      JSON.stringify(next.newDevices) === JSON.stringify(state.newDevices) &&
      JSON.stringify(next.sync) === JSON.stringify(state.sync);
    if (!unchanged) this.setState({ ...patch, ...next });
  }

  /**
   * Bulut yolu olmayan eşe yolu açacak ayar (SyncCoordinator'ın rotasıyla: iki cihaz da okur işaretsiz bulutu okuyorsa, iki Apple
   * cihazı arasında iCloud, değilse Drive; varsayım bulutun servisinde, CloudPostService.presumedReader).
   */
  private cloudFix(peer: DevicePublicInfo): CloudFix | undefined {
    const reads = (platform: DevicePublicInfo['platform']) => this.platform.cloudPost.presumedReader?.(platform) === true;
    const { icloudSync, driveSync } = this.state.settings;
    if (reads(this.platform.device.platform()) && reads(peer.platform) && this.platform.cloudPost.isSupported()) {
      return icloudSync ? undefined : 'icloud';
    }
    if (!this.state.driveSupported) return undefined;
    return driveSync ? 'drive-there' : 'drive-here';
  }

  /**
   * Yeni cihaz için anahtarlar ve bellek içi kasa: eşleşme bitene kadar diske bir şey yazılmaz. KEM anahtarları da şimdi
   * üretilir: eşleşmede verilir, kasası açık cihaz ilk turu (kasanın tamamı) karma mühürle yazar (3.14).
   */
  private async newDevice(name: string): Promise<JoiningDevice> {
    const keys = await createKeys(cleanName(name), this.platform.device.platform());
    let identity = await DeviceIdentity.restore(keys.identity, this.algorithms);
    const kemKeys: StoredKemKey[] = [];
    for (const spec of kemSpecs(this.algorithms)) {
      try {
        const backend = await this.kemBackend(spec);
        if (!backend) continue;
        const pair = await generateKemKeyPair(spec, backend);
        identity = await identity.withKem(spec.id, pair, backend);
        kemKeys.push({ alg: spec.id, seed: bytesToBase64Url(pair.seed), publicKey: bytesToBase64Url(pair.publicKey) });
      } catch {
        // O algoritma olmadan eşleşilir; kilit açılınca üretilip duyurulur
      }
    }
    // Yeni cihaz eşleşmedeki işlemlerini de imza algoritmalarıyla imzalar (anahtarları kasa anahtarından türer, 3.14)
    identity = await this.withSignatures(identity, keys.localKey);
    const cipher = await LocalCipher.fromRawKey(base64UrlToBytes(keys.localKey));
    const records = new MemoryRecordStore();
    const registryStore = new MemoryRegistryStore();
    const engine = await SyncEngine.open({ identity, cipher, records, registryStore, now: this.now });
    const kem: StoredKemKeys | undefined = kemKeys.length > 0 ? { v: 1, keys: kemKeys.sort(byAlgName) } : undefined;
    return { keys, identity, engine, records, registryStore, cipher, ...(kem && { kem }) };
  }

  /** Eşleşmeyi yürütür; bitince bellekteki kasa diske yazılır ve açılır. Ekrandan çıkılırsa iptal edilir. */
  private async join(device: JoiningDevice, run: (signal: AbortSignal) => Promise<DevicePublicInfo>): Promise<void> {
    this.stopPairing();
    const abort = new AbortController();
    this.joinAbort = abort;
    try {
      const inviter = await run(abort.signal);
      if (abort.signal.aborted) {
        throw new UserError('Bağlantı iptal edildi.');
      }
      await this.records.putMany(await device.records.getAll());
      await this.registry.putMany(await device.registryStore.getAll());
      // Eşleşmede verilen KEM anahtarları: yazılamazsa kilit açılışı yenisini üretip duyurur
      if (device.kem) await this.writeKemKeys(device.cipher, device.kem).catch(() => undefined);
      await this.saveKeys(device.keys);
      await this.openSession(device.keys);
      this.setState({ pairing: { role: 'joiner', stage: 'done', inviter } });
    } catch (error) {
      if (!abort.signal.aborted) {
        this.setState({ pairing: { role: 'joiner', stage: 'failed', message: messageOf(error, t(PAIRING_FAILED)) } });
      }
      throw error;
    } finally {
      if (this.joinAbort === abort) this.joinAbort = undefined;
    }
  }

  /** Ters yön: kodu okutan cihaz ağdan öğrenildi, kullanıcı güvenlik kodunu bu cihazda onaylar. */
  private askJoinDecision(inviter: DevicePublicInfo, code: string): Promise<boolean> {
    return new Promise((resolve) => {
      const finish = (accept: boolean) => {
        if (this.decision !== finish) return;
        this.decision = undefined;
        clearTimeout(timer);
        resolve(accept);
      };
      const timer = setTimeout(() => finish(false), PAIRING_DECISION_MS);
      this.decision = finish;
      this.setState({ pairing: { role: 'joiner', stage: 'confirm', inviter, code } });
    });
  }

  /** İstek geldi: oturumun hesapladığı güvenlik kodu ve yeni cihazın adı gösterilip onay istenir. */
  private askDecision(joiner: DevicePublicInfo, code: string): Promise<boolean> {
    clearTimeout(this.pairingTimer);
    return new Promise((resolve) => {
      const finish = (accept: boolean) => {
        if (this.decision !== finish) return;
        this.decision = undefined;
        clearTimeout(timer);
        resolve(accept);
        this.setState({
          pairing: accept
            ? { role: 'inviter', stage: 'done', joiner }
            : { role: 'inviter', stage: 'failed', message: t('Eşleşme reddedildi.') },
        });
      };
      const timer = setTimeout(() => finish(false), PAIRING_DECISION_MS);
      this.decision = finish;
      this.setState({ pairing: { role: 'inviter', stage: 'confirm', joiner, code } });
    });
  }

  /**
   * Cihaz eklemeden önce kimlik (H1). Aynı anda gelen çağrılar tek doğrulama penceresini paylaşır (React'in geliştirme
   * kipi efekti iki kez çalıştırır). Doğrulama sürerken eşleştirme durduysa (ekrandan çıkıldı, yeni girişim başladı, kasa
   * kilitlendi) false: davet açılmaz. Reddedilirse platformun hatası yükselir.
   */
  private async authorizePairing(identity: DeviceIdentity): Promise<boolean> {
    const attempt = this.pairingAttempt;
    this.pairingAuth ??= this.confirmIdentity(PAIRING_REASON).finally(() => {
      this.pairingAuth = undefined;
    });
    await this.pairingAuth;
    return attempt === this.pairingAttempt && this.session?.identity === identity;
  }

  private stopPairing(): void {
    this.pairingAttempt++;
    clearTimeout(this.pairingTimer);
    this.decision?.(false);
    this.joinAbort?.abort();
    void this.session?.coordinator.closeInvite();
  }

  /**
   * Eşin eşitleme bilgisi güncellenir; verilmeyen alanlar (ör. ulaşılan HLC) korunur. Kasa kilitliyken de güncellenir.
   * Bellekte hemen, depoda seyrek: boşta yoklama her seferinde diske yazmasın. Yeni eş, ulaşılan HLC ya da yol değişince
   * en geç SYNC_INFO_MS içinde (göstergeler uygulama yeniden açılınca da doğru kalsın), yalnız son eşitleme zamanı
   * değiştiyse SYNC_INFO_IDLE_MS'de bir yazılır.
   */
  private async recordSync(peerId: string, info: PeerSyncInfo): Promise<void> {
    // Oku-değiştir-yaz beklemeden: bekleme öncesinde alınan nesne yayılsa eşzamanlı başka bir yazma kaybolurdu
    await this.syncInfo();
    const meta = this.syncMeta ?? {};
    // Ulaşan kayıt geri alınamaz: eski bir özet (gecikmiş durum mektubu) ulaşılan HLC'yi geriye çekmez
    // Eşin sırası da yalnız ilerler (arrivals.ts); geçersiz değer yok sayılır
    const previous = meta[peerId];
    const { seq: _seq, anchors: _anchors, reads: _reads, readsAt: _readsAt, readsSaidAt: _readsSaidAt, readsHeardAt: _readsHeardAt, denies: _denies, seqVia: _seqVia, viaDevice: _viaDevice, viaAt: _viaAt, viaOrigin: _viaOrigin, inboxHas: _inboxHas, ...merged0 } = { ...previous, ...info };
    // 26 Aralık'ın damgalı zinciri (seen.ts RETIRED_INBOX_FIELDS) okunmaz: ilk yazmada düşer
    const rest: Partial<PeerSyncInfo> = Object.fromEntries(Object.entries(merged0).filter(([key]) => !(RETIRED_INBOX_FIELDS as readonly string[]).includes(key)));
    // Gelen kutusu olguları yalnız büyür (seen.ts mergeInboxFacts): eşzamanlı iki bildiren birbirini ezmez, yankı zararsız
    const inboxHas = mergeInboxFacts(previous?.inboxHas, info.inboxHas);
    // Geçişli sıra da yalnız ilerler, aracısı ve kaynağıyla birlikte (eşzamanlı iki geçişli bilgi aynı eski kayda bakmış olabilir)
    const transitive = (seqViaOf(info) ?? -1) > (seqViaOf(previous) ?? -1) ? info : previous;
    // Okunan kutular yalnız daha yeni bir söyleyişle değişir (POSTA_VE_BULUT.md 3.12 › Okunan kutular); eşin reddettiği kutunun
    // kanıtı silinir: eş o kutudan okumuyor, eski kanıt onu orada ulaşılır göstermesin
    const told = info.reads !== undefined && (previous?.readsAt === undefined || (info.readsAt ?? 0) >= previous.readsAt);
    const reads = told ? info.reads : previous?.reads;
    const readsAt = told ? info.readsAt : previous?.readsAt;
    const denies = told ? info.denies : previous?.denies;
    // Söyleyişin eşin saatiyle anı yalnız SyncCoordinator.noteBoxes'tan (sınırlanmış); tek başına da gelir (aynı söyleyiş)
    const saidNow = info.readsSaidAt !== undefined && (info.reads === undefined || told);
    const readsSaidAt = saidNow ? info.readsSaidAt : previous?.readsSaidAt;
    const readsHeardAt = saidNow ? info.readsHeardAt : previous?.readsHeardAt;
    const merged = mergeBoxes(previous?.boxes, info.boxes);
    const boxes = merged && denies?.length ? Object.fromEntries(Object.entries(merged).filter(([kind]) => !denies.includes(kind as CloudKind))) : merged;
    const next: PeerSyncInfo = {
      ...rest,
      ...(transitive?.seqVia !== undefined && { seqVia: transitive.seqVia }),
      ...(transitive?.viaDevice !== undefined && { viaDevice: transitive.viaDevice }),
      ...(transitive?.viaAt !== undefined && { viaAt: transitive.viaAt }),
      ...(transitive?.viaOrigin !== undefined && { viaOrigin: transitive.viaOrigin }),
      through: laterHlc(previous?.through, info.through),
      ...mergeEvidence(previous, info),
      ...(boxes && { boxes }),
      ...(reads && { reads }),
      ...(readsAt !== undefined && { readsAt }),
      ...(readsSaidAt !== undefined && { readsSaidAt }),
      ...(readsHeardAt !== undefined && { readsHeardAt }),
      ...(denies?.length && { denies }),
      ...(inboxHas && { inboxHas }),
    };
    this.syncMeta = { ...meta, [peerId]: next };
    this.syncMetaDirty = true;
    // Yalnız aynı söyleyişin anı ilerledi (her konuşmada gelir): bellekte yeter, sonraki yazmayla diske iner. Yazma aralığını
    // başlatmaz: başlatsa aynı konuşmanın ulaşılan değişikliği diske bir dakika geç inerdi
    if (Object.keys(info).every((key) => key === 'readsSaidAt' || key === 'readsHeardAt')) return;
    if (!previous || next.through !== previous.through || next.via !== previous.via || next.seq !== previous.seq || next.seqVia !== previous.seqVia) {
      this.syncMetaUrgent = true;
    }
    // Eşlerin sırası ya da özetleri değişti: geçişli bilgi de değişmiş olabilir (seen.ts; söyleme kuyruğu)
    if (next.seq !== previous?.seq || next.seqVia !== previous?.seqVia || JSON.stringify(next.anchors) !== JSON.stringify(previous?.anchors)) this.link?.knowledgeChanged();
    // Taşıyanın doğrudan sırası ilerledi: onun daha önceki iddiası artık budayabilir (Z2; iddia sıradan önce gelmiş olabilir:
    // aynı mektupta geçişli bilgi durum özetinden önce okunur)
    const carrierSeq = seqOf(next);
    if (carrierSeq !== undefined && carrierSeq !== seqOf(previous)) await this.pruneVia(peerId, carrierSeq);
    const wait = (this.syncMetaUrgent ? SYNC_INFO_MS : SYNC_INFO_IDLE_MS) - (this.now() - this.syncMetaWrittenAt);
    if (wait <= 0) {
      await this.flushSyncInfo();
    } else if (this.syncMetaUrgent && !this.syncMetaTimer) {
      this.syncMetaTimer = setTimeout(() => void this.flushSyncInfo(), wait);
    }
  }

  /** Taşıyanın iddia ettiği geçişli sıralar, taşıyanın doğrudan sırasına kadar budar (Z2; postOffice.pruneRelayed). */
  private async pruneVia(carrier: string, carrierSeq: number): Promise<void> {
    const engine = this.session?.engine;
    if (!engine?.registry.isTrusted(carrier) || !this.syncMeta) return;
    for (const [deviceId, info] of Object.entries(this.syncMeta)) {
      const via = seqViaOf(info);
      if (info.viaDevice !== carrier || via === undefined || !engine.registry.isTrusted(deviceId)) continue;
      await this.post.pruneRelayed(deviceId, Math.min(via, carrierSeq)).catch(() => undefined);
    }
  }

  /**
   * Eşe giden mektubun geçişli bilgisi (seen.ts deriveSeen; POSTA_VE_BULUT.md 3.8 › Geçişli bilgi): kasa açıkken, geliş sırası
   * sayılırken; yoksa undefined (mektup bugünkü biçimde gider).
   */
  private seenFor(peerId: string): SeenClaim[] | undefined {
    const engine = this.session?.engine;
    if (!engine || liveCounter(engine.arrivalCount()) === undefined || !this.syncMeta) return undefined;
    const members = engine.registry.trustedPeers().map((peer) => peer.deviceId);
    const claims = deriveSeen(engine.deviceId, peerId, this.syncMeta, members, this.arrivals?.ring[0]);
    return claims.length > 0 ? claims : undefined;
  }

  /**
   * Eşe söylenecek gelen kutusu olguları (seen.ts inboxFacts; POSTA_VE_BULUT.md 3.8 › Gelen kutusu, geçişli): bu cihazın
   * bıraktıkları ve başkalarından duydukları birlikte (inbox), aciliyet için yalnız kendi gözlemi (own). Kasa açıkken ve bir kez
   * çizildikten sonra; söylenecek bir şey yoksa undefined (alan yazılmaz: boş rapor bilgi değildir).
   */
  private inboxFor(peerId: string): InboxTable | undefined {
    const engine = this.session?.engine;
    if (!engine || !this.inboxes) return undefined;
    const members = engine.registry.trustedPeers().map((peer) => peer.deviceId);
    const heard = Object.fromEntries(Object.entries(this.syncMeta ?? {}).map(([deviceId, info]) => [deviceId, info.inboxHas]));
    const inbox = inboxFacts(engine.deviceId, peerId, this.inboxes, heard, members);
    const own = inboxFacts(engine.deviceId, peerId, this.inboxes, {}, members);
    if (Object.keys(inbox).length === 0) return undefined;
    return { inbox, ...(Object.keys(own).length > 0 && { own }) };
  }

  /** Çizimin gelen kutuları (InTransit.inbox): değiştiyse eşlere söylenir (söyleme kuyruğu). */
  private noteInboxes(transit: Readonly<Record<string, InTransit>>): void {
    const next = Object.fromEntries(Object.entries(transit).flatMap(([peerId, entry]) => (Object.keys(entry.inbox).length > 0 ? [[peerId, entry.inbox] as const] : [])));
    const changed = this.inboxes === undefined || JSON.stringify(next) !== JSON.stringify(this.inboxes);
    this.inboxes = next;
    if (changed) this.link?.knowledgeChanged();
  }

  /**
   * Bir eşin söylediği gelen kutusu olguları (mektup ya da tablo; listede olmayanlar, bu cihaz ve gönderenin kendisi motorca
   * çıkarıldı; POSTA_VE_BULUT.md 3.8 › Gelen kutusu, geçişli): her eşin olgularıyla birleşir (yalnız büyür, seen.ts
   * mergeInboxFacts). Yeni bir şey öğrenildiyse eşlere söylenir (söyleme kuyruğu). Yalnız göstergeler (reach.ts relayedInbox):
   * mektup budanmaz, "sadece bu cihazda" kalkmaz (güven kuralı).
   */
  /** Ekleyenin ayrılış mektubu: bu cihazı ekleyen mektup bu eşlerin kutusunda, onlar bu cihazı tanıyacak (strandedStatus). */
  private async noteIntroduced(peerIds: string[]): Promise<void> {
    for (const peerId of peerIds) await this.recordSync(peerId, { introducedAt: this.now() });
    this.requestRefresh();
  }

  private async noteInbox(sender: string, inbox: InboxReport): Promise<void> {
    const engine = this.session?.engine;
    if (!engine || !engine.registry.isTrusted(sender) || sender === engine.deviceId) return;
    await this.syncInfo();
    let changed = false;
    for (const [deviceId, pairs] of Object.entries(inbox)) {
      if (deviceId === sender || deviceId === engine.deviceId || !engine.registry.isTrusted(deviceId)) continue;
      const previous = this.syncMeta?.[deviceId]?.inboxHas;
      if (JSON.stringify(mergeInboxFacts(previous, pairs)) === JSON.stringify(mergeInboxFacts(previous, undefined))) continue;
      await this.recordSync(deviceId, { inboxHas: pairs });
      changed = true;
    }
    if (!changed) return;
    this.requestRefresh();
    this.link?.knowledgeChanged();
  }

  /** Gelen kutusu olguları, eş kaydı taşıyınca düşer (seen.ts keptInboxFacts; bellekte, sonraki yazmayla diske). */
  private pruneInboxFacts(peers: readonly Parameters<typeof reachOf>[0][], stored: readonly StoredRecord[]): void {
    const byId = new Map(stored.map((record) => [record.id, record]));
    for (const peer of peers) {
      const deviceId = peer.info.deviceId;
      const info = this.syncMeta?.[deviceId];
      const facts = info?.inboxHas;
      if (!info || !facts?.length) continue;
      const own = { ...peer, relayedInbox: undefined };
      const kept = keptInboxFacts(
        facts,
        (id) => byId.get(id)?.hlc,
        (id) => {
          const record = byId.get(id);
          const state = record && reachOf(own, record);
          return state === 'wrote' || state === 'reached';
        }
      );
      if (kept.length === facts.length) continue;
      const { inboxHas: _dropped, ...rest } = info;
      this.syncMeta = { ...this.syncMeta, [deviceId]: { ...rest, ...(kept.length > 0 && { inboxHas: kept }) } };
      this.syncMetaDirty = true;
      // Bu çizimin kartı da (bu çizimde kuruldu): düşen olgu bir sonraki çizimi beklemeden görünmesin
      const view = peer as { relayedInbox?: Readonly<Record<string, string>> };
      if (kept.length > 0) view.relayedInbox = Object.fromEntries(kept);
      else delete view.relayedInbox;
    }
  }

  /**
   * Mektupla gelen geçişli bilgi (seen.ts receiveSeen): kısa özet bu cihazın halkasında ya da bir eşin özetlerinde (hepsi bu
   * cihazın kendi halleri) bulunursa o anki sayaç. Gönderenin kendisi doğrudan bilgidir (durum mektubundaki özetin tutması
   * gibi): sırası ilerler, giden kutusu budanır. Diğer cihazların yalnız geçişli sırası ilerler (aracı gönderen): göstergeler
   * değişir, mektuplar teslim edilmeye devam eder (güven kuralı).
   */
  private async noteSeen(sender: string, claims: SeenClaim[]): Promise<void> {
    const engine = this.session?.engine;
    const arrivals = this.arrivals;
    if (!engine || !arrivals || liveCounter(engine.arrivalCount()) === undefined) return;
    const meta = await this.syncInfo();
    const peerAnchor = (digest: string) => Object.values(meta).map((info) => anchorAt(info, digest)).find((n) => n !== undefined);
    const { direct, transitive, origins } = receiveSeen(engine.deviceId, sender, claims, (digest) => seenAt(arrivals, digest) ?? peerAnchor(digest));
    // Aynı ağda her konuşma tabloyu taşır: değişen bir şey yoksa arayüz yeniden çizilmez
    const touched = [sender, ...transitive.keys()];
    const view = () => JSON.stringify(touched.map((deviceId) => {
      const { at: _at, claimsAt: _claimsAt, readsAt: _readsAt, readsSaidAt: _readsSaidAt, readsHeardAt: _readsHeardAt, ...rest } = this.syncMeta?.[deviceId] ?? {};
      return rest;
    }));
    const before = view();
    const revision = this.post.outboxRevision;
    if (engine.registry.isTrusted(sender)) {
      if (direct !== undefined) await this.post.pruneArrived(sender, direct).catch(() => undefined);
      await this.recordSync(sender, { ...(direct !== undefined && { seq: direct }), claimsAt: this.now() });
    }
    // Geçişli budama (Z2): gönderenin verisi doğrudan biliniyorsa (doğrudan sırası) iddiası, o sıraya kadarki mektupları budar.
    // Gönderen iddiadan önce ayrıldıysa hiçbir şey budanmaz; kayıp uyarılarını yalnız doğrudan bilgi kapatır
    const carrierSeq = engine.registry.isTrusted(sender) ? seqOf(this.syncMeta?.[sender]) : undefined;
    for (const [deviceId, n] of transitive) {
      const merged = mergeTransitive(this.syncMeta?.[deviceId], n, sender, this.now(), origins.get(deviceId));
      if (merged) await this.recordSync(deviceId, merged);
      if (carrierSeq !== undefined && engine.registry.isTrusted(deviceId)) {
        await this.post.pruneRelayed(deviceId, Math.min(n, carrierSeq)).catch(() => undefined);
      }
    }
    if (view() !== before || this.post.outboxRevision !== revision) this.requestRefresh();
  }

  /**
   * Geçişli bilgisi bu eşten gelen cihazlar (aracısı ya da kaynağı o; seen.ts SeenClaim.origin): eş zaten biliyor, bilgi ona
   * geri gitmez. Kaynak, birkaç adımda dönen yankıyı da tutar (P'nin sözü A'dan Q'ya, Q'dan P'ye).
   */
  private echoOf(peerId: string): Set<string> {
    return new Set(
      Object.entries(this.syncMeta ?? {})
        .filter(([, info]) => {
          const via = transitiveOf(info);
          return via?.device === peerId || via?.origin === peerId;
        })
        .map(([deviceId]) => deviceId)
    );
  }

  /**
   * Listeden çıkarılan cihazların eşitleme kayıtları silinir (KASA_VE_ANAHTARLAR.md 3.17): kayıt (cihaz kimliği, son
   * eşitleme anı, ulaşılan HLC) yalnız listedeki cihazlar için okunur; çıkarılanınki görünmez ama diskte kalırdı (1 Aralık
   * 2026'da Mac'te ve Windows'ta 9 Kasım'dan kalan bir kayıt bulundu). Önceki sürümün bıraktıkları da açılışta gider.
   * Yalnız çıkarılmış cihazınki: listeye girişi henüz gelmemiş cihazın kaydı kalır (silinseydi ulaşılan HLC kaybolur,
   * değişiklik ona yeniden aktarılırdı).
   */
  private pruneSyncInfo(removed: (deviceId: string) => boolean): void {
    const meta = this.syncMeta;
    if (!meta || !Object.keys(meta).some(removed)) return;
    this.syncMeta = Object.fromEntries(Object.entries(meta).filter(([deviceId]) => !removed(deviceId)));
    this.syncMetaDirty = true;
    this.syncMetaUrgent = true;
    void this.flushSyncInfo();
  }

  private async syncInfo(): Promise<Record<string, PeerSyncInfo>> {
    if (!this.syncMeta) {
      const stored = (await this.readJson<Record<string, PeerSyncInfo>>('esitleme').catch(() => undefined)) ?? {};
      this.syncMeta ??= stored;
    }
    return this.syncMeta;
  }

  /**
   * Geliş sırası sayacı ve özet halkası (arrivals.ts), ilk gerektiğinde. Sayaç dışarıda kullanılmış her değerden (eşlerin
   * sırası ve özetleri, mektuplar, halka) ve diskteki sıralardan devam eder. Arada önceki sürüm kayıt yazdıysa (sırasız
   * kayıtların özeti tutmuyor, depo okunamıyor ya da yok ama eşlerin sırası var) sırasız kayıtlar yeni bir sıra alır
   * (legacyArrival): eşlerin bugünkü sırası onları kapsamaz, sonraki eşitleme kapsar.
   */
  private arrivalInfo(): Promise<ArrivalLog> {
    if (this.arrivals) return Promise.resolve(this.arrivals);
    const epoch = this.arrivalsEpoch;
    this.arrivalsLoading ??= (async () => {
      const parsed = parseArrivalLog(await this.platform.storage.getItem(this.key(ARRIVALS)).catch(() => null));
      const peers = Object.values(await this.syncInfo());
      const records = await this.records.getAll();
      const mark = await legacyMark(records);
      const evidence = hasArrivalEvidence(peers);
      // Giden kutusu okunamazsa mektupların sırası atlanır: mühürlerken sayaç halkaya ve depoya da girdi (bulgu 2)
      const maxSeq = await this.post.maxSeq().catch(() => 0);
      const floor = records.reduce((max, record) => Math.max(max, arrivalOf(record.n) ?? 0), arrivalFloor(parsed.log, peers, maxSeq));
      const legacyN = legacyArrival(parsed, mark, evidence, floor);
      const n = Math.max(floor, legacyN);
      const { log } = parsed;
      // Okuma sürerken kasa silindi: okunan eski kasanındır, atılır; yeni kasa kendi okumasını yapar
      if (epoch !== this.arrivalsEpoch) throw new Error('Kasa silindi.');
      this.legacyTrace ??= new LegacyTrace(records);
      this.arrivals ??= { v: 1, n, ring: log.ring, legacy: mark, ...(legacyN > 0 && { legacyN }), ...(log.ops && { ops: log.ops }) };
      if (parsed.status !== 'ok' || log.n !== n || log.legacy !== mark || (log.legacyN ?? 0) !== legacyN) this.saveArrivals();
      for (const pending of this.pendingOpArrivals.splice(0)) this.noteOpArrivals(pending.opIds, pending.n, pending.src, pending.current);
      return this.arrivals;
    })();
    const loading = this.arrivalsLoading;
    loading.catch(() => {
      if (this.arrivalsLoading === loading) this.arrivalsLoading = undefined;
    });
    return loading;
  }

  /** Motorun sayacı ilerledi: depoya sırayla yazılır. */
  private noteArrival(n: number): void {
    const current = this.arrivals;
    if (!current || n <= current.n) return;
    this.arrivals = { ...current, n };
    this.saveArrivals();
  }

  /** Uygulanan cihaz listesi işlemlerinin geliş sırası (arrivals.noteOps). */
  private noteOpArrivals(opIds: string[], n: number, src: string | undefined, current: ReadonlySet<string>): void {
    if (liveCounter(n) === undefined) return;
    const log = this.arrivals;
    if (!log) {
      // Depo henüz okunmadı: okununca girer (sınırlı; arrivalInfo)
      this.pendingOpArrivals = [...this.pendingOpArrivals, { opIds, n, ...(src !== undefined && { src }), current }].slice(-MAX_PENDING_OP_ARRIVALS);
      void this.arrivalInfo().catch(() => undefined);
      return;
    }
    const next = noteOps(log, opIds, n, src, current);
    if (next === log) return;
    this.arrivals = next;
    this.saveArrivals();
  }

  /**
   * Onarımın girdisi (repair.ts): eşin doğrudan sırası (geçişli değil) ya da damga sınırı, motorun sürümleri (kaynaklarıyla) ve
   * cihaz listesi işlemleri. Sayaç dolduysa sıra kullanılmaz.
   */
  private async repairInput(peerId: string): Promise<Pick<RepairInput, 'seq' | 'through' | 'versions' | 'ops'> | undefined> {
    const engine = this.session?.engine;
    if (!engine) return undefined;
    const info = (await this.syncInfo())[peerId];
    const counting = liveCounter(engine.arrivalCount()) !== undefined;
    const seq = counting ? seqOf(info) : undefined;
    return { ...(seq !== undefined && { seq }), ...(info?.through && { through: info.through }), versions: engine.arrivals(), ops: this.opArrivals() };
  }

  /** Cihaz listesi işlemleri ve geliş sıraları (onarım; repair.ts): sırası bilinmeyende n yok. */
  private opArrivals(): RepairOp[] {
    const engine = this.session?.engine;
    if (!engine) return [];
    const known = new Map((this.arrivals?.ops ?? []).map(([opId, n, src]) => [opId, { n, src }]));
    return engine.registry.getOps().map((op) => {
      const entry = known.get(op.opId);
      return { opId: op.opId, actor: op.actor.deviceId, hlc: op.hlc, ...(entry && { n: entry.n }), ...(entry?.src !== undefined && { src: entry.src }) };
    });
  }

  /** Hesaplanan kısa özet ve ondan önce okunan sayaç halkaya girer (arrivals.ts). */
  private noteSeenDigest(digest: string, n: number): void {
    const current = this.arrivals;
    if (!current) return;
    const next = noteDigest(current, digest, n);
    if (next === current) return;
    this.arrivals = next;
    this.saveArrivals();
  }

  /**
   * Geliş sırası deposu sırayla yazılır; yazma sürerken gelen değişiklik bir sonrakiyle gider. Sırasız kayıtların özeti
   * (legacy) izden (LegacyTrace) yalnız iz değişince yeniden hesaplanır: bu sürümün yazdığı kayıt sıra alır, izden çıkar
   * (önceden her yazmada bütün kayıtlar diskten okunup özetleniyordu; bulgu 5). İz yoksa diskten.
   */
  private saveArrivals(): void {
    if (this.arrivalsDirty) return;
    this.arrivalsDirty = true;
    this.arrivalsQueue = this.arrivalsQueue.then(async () => {
      if (!this.arrivalsDirty) return;
      this.arrivalsDirty = false;
      const trace = this.legacyTrace;
      const legacy = await (trace ? trace.changedMark() : this.records.getAll().then(legacyMark)).catch(() => undefined);
      const value = this.arrivals;
      if (!value) return;
      if (legacy !== undefined && legacy !== value.legacy) this.arrivals = { ...value, legacy };
      await this.writeJson(ARRIVALS, this.arrivals).catch(() => undefined);
    });
  }

  /** Kayıtların sürümü ve geliş sırası: kasa açıksa motorun dizininden, kilitliyse diskten (sırasız legacyN). */
  private async recordArrivals(): Promise<RecordArrival[]> {
    const engine = this.session?.engine;
    if (engine) return engine.arrivals();
    const legacy = this.arrivals?.legacyN ?? 0;
    return (await this.records.getAll()).map((record) => ({ id: record.id, hlc: record.hlc, n: arrivalOf(record.n) ?? legacy, ...(typeof record.src === 'string' && { src: record.src }) }));
  }

  private async flushSyncInfo(): Promise<void> {
    clearTimeout(this.syncMetaTimer);
    this.syncMetaTimer = undefined;
    if (!this.syncMetaDirty || !this.syncMeta) return;
    const urgent = this.syncMetaUrgent;
    this.syncMetaDirty = false;
    this.syncMetaUrgent = false;
    this.syncMetaWrittenAt = this.now();
    await this.writeJson('esitleme', this.syncMeta).catch(() => {
      this.syncMetaDirty = true;
      this.syncMetaUrgent ||= urgent;
    });
  }

  private async latestHlc(): Promise<string | undefined> {
    return (await this.records.getAll()).map((record) => record.hlc).reduce<string | undefined>(laterHlc, undefined);
  }

  private async countRecords(): Promise<number> {
    return (await this.records.getAll()).filter((record) => !record.deleted).length;
  }

  private async saveKeys(keys: DeviceKeys): Promise<void> {
    const identity = await DeviceIdentity.restore(keys.identity);
    await this.platform.secrets.save(this.key('anahtarlar'), JSON.stringify(keys));
    await this.writeJson('cihaz', { v: 1, self: identity.publicInfo } satisfies DeviceProfile);
  }

  /** Algoritmanın arka ucu: WebCrypto, değilse platformunki (iPhone'da CryptoKit), hiçbiri yoksa yok (3.14). */
  private kemBackend(spec: KemSpec): Promise<KemBackend | undefined> {
    if (this.unsupported.has(spec.id)) return Promise.resolve(undefined);
    return chooseKemBackend(spec, this.platform.kem?.(spec.id), this.webKem?.(spec.id));
  }

  private dsaBackend(spec: SignatureSpec): Promise<DsaBackend | undefined> {
    if (this.unsupported.has(spec.id)) return Promise.resolve(undefined);
    return chooseDsaBackend(spec, this.platform.dsa?.(spec.id), this.webDsa?.(spec.id));
  }

  /**
   * KEM anahtar çiftleri, tablodaki ve çalışma ortamının çalıştırdığı her KEM algoritması için (arka uç her açılışta seçilir:
   * motor desteği gelince kendiliğinden WebCrypto'ya geçilir): şifreli depodan okunur; o algoritmanın öğesi yoksa ya da
   * açılamıyorsa yenisi üretilip depo yeniden yazılır (bu sürümün bilmediği ya da desteklemediği öğeler korunur). settled:
   * anahtarların durumu kesin (duyurulabilir). Depo okunamadıysa ya da yeni anahtar yazılamadıysa bu açılışta yalnız okunan
   * anahtarlarla sürülür ve duyuru yapılmaz: yazılmamış anahtarı duyurmak, eşlerin bir sonraki açılışta açılamayacak
   * mektuplar mühürlemesi olurdu.
   */
  private async withKems(identity: DeviceIdentity, cipher: LocalCipher): Promise<{ identity: DeviceIdentity; settled: boolean }> {
    const supported: Array<{ spec: KemSpec; backend: KemBackend }> = [];
    for (const spec of kemSpecs(this.algorithms)) {
      const backend = await this.kemBackend(spec);
      if (backend) supported.push({ spec, backend });
    }
    if (supported.length === 0) return { identity, settled: true };
    let stored: StoredBlob | undefined;
    try {
      stored = await this.readJson<StoredBlob>(KEM_STORE);
    } catch {
      return { identity, settled: false };
    }
    // Depo yeniden yazılırken bu sürümün okuyamadığı öğeler (yeni sürümün başka biçimli öğesi) ve bilinmeyen alanlar korunur
    let store: StoredKemKeys = { v: 1, keys: [] };
    if (stored) {
      try {
        const opened = await cipher.decryptBlob<StoredKemKeys>(KEM_STORE, stored);
        if (opened.v === 1 && Array.isArray(opened.keys)) store = opened;
      } catch {
        // Açılamayan depo yenisiyle değişir; duyurulunca eşler yeni anahtarlara mühürler
      }
    }
    const entries = store.keys.filter(isStoredKemKey);
    let loaded = identity;
    const fresh: Array<{ entry: StoredKemKey; backend: KemBackend }> = [];
    for (const { spec, backend } of supported) {
      const entry = entries.find((key) => key.alg === spec.id);
      if (entry) {
        try {
          loaded = await loaded.withKem(spec.id, pairOf(entry), backend);
          continue;
        } catch {
          // Açılamayan anahtar yenisiyle değişir
        }
      }
      try {
        const pair = await generateKemKeyPair(spec, backend);
        fresh.push({ entry: { alg: spec.id, seed: bytesToBase64Url(pair.seed), publicKey: bytesToBase64Url(pair.publicKey) }, backend });
      } catch {
        return { identity: loaded, settled: false };
      }
    }
    if (fresh.length === 0) return { identity: loaded, settled: true };
    try {
      let next = loaded;
      for (const { entry, backend } of fresh) next = await next.withKem(entry.alg, pairOf(entry), backend);
      const renewed = new Set(fresh.map(({ entry }) => entry.alg));
      const kept = store.keys.filter((entry) => hasAlg(entry) && !renewed.has(entry.alg));
      const keys = [...kept, ...fresh.map(({ entry }) => entry)].sort(byAlgName);
      await this.writeKemKeys(cipher, { ...store, v: 1, keys });
      return { identity: next, settled: true };
    } catch {
      return { identity: loaded, settled: false };
    }
  }

  /** KEM deposunu yazar; Aralık 2026'dan önceki tek anahtarlı depo artık okunmaz, silinir (hata yok sayılır). */
  private async writeKemKeys(cipher: LocalCipher, store: StoredKemKeys): Promise<void> {
    await this.writeJson(KEM_STORE, await cipher.encryptBlob(KEM_STORE, store));
    await this.platform.storage.removeItem(this.key(OLD_KEM_STORE)).catch(() => undefined);
  }

  /** Codeyzer Pass'in sürümü platformdan bir kez (uygulama çalışırken değişmez); okunamazsa ya da sürüm numarası değilse yok. */
  private readAppVersion(): Promise<string | undefined> {
    this.appVersion ??= this.platform.device.appVersion().then(
      (version) => (isAppVersion(version) ? version : undefined),
      () => undefined
    );
    return this.appVersion;
  }

  /**
   * İmza anahtarları (3.14), tablodaki ve çalışma ortamının çalıştırdığı her imza algoritması için: kasa anahtarından türer
   * (deriveSignatureSeed; ayrı saklanmaz, hep aynı anahtar çıkar). Desteklemeyen ya da çalışmayan algoritma atlanır.
   */
  private async withSignatures(identity: DeviceIdentity, localKey: string): Promise<DeviceIdentity> {
    let next = identity;
    for (const spec of signatureSpecs(this.algorithms)) {
      try {
        const backend = await this.dsaBackend(spec);
        if (!backend) continue;
        next = await next.withSignature(spec.id, await deriveSignatureSeed(base64UrlToBytes(localKey), spec, identity.deviceId), backend);
      } catch {
        // O algoritma olmadan sürülür
      }
    }
    return next;
  }

  /**
   * Kuantuma dayanıklı açık anahtarlar cihaz listesinde duyurulandan farklıysa (ilk kez geldi, bir KEM anahtarı yenilendi ya
   * da çalışma ortamı bir KEM'i artık desteklemiyor) ya da bir imza algoritmasının imzası olmadan imzalanıp o algoritmanın
   * hiçbir duyurusunda listelenmemiş kendi işlemi varsa kendine imzalı ekleme işlemiyle duyurulur; eşler bundan sonra bu
   * cihaza karma mühürle (ya da yine ECDH ile) mühürler, işlemlerini ve mektuplarını o imzalarla kabul eder. İmza anahtarı
   * geri çekilmez: duyurduğu bilinen bir imza algoritmasını çalışma ortamı artık çalıştıramıyorsa hiçbir şey duyurulmaz
   * (eşler o imzası olmayan işlemi reddeder). Yalnız bu sürümün bildiği algoritmalar karşılaştırılır. Codeyzer Pass'in sürümü
   * de (platform veriyorsa) en son duyurulandan farklıysa duyurulur: güncellemeden sonraki ilk açılışta bir kez
   * (KASA_VE_ANAHTARLAR.md 3.1 › Codeyzer Pass sürümü).
   */
  private async announceKeys(): Promise<void> {
    const session = this.session;
    if (!session) return;
    const { identity, engine } = session;
    const latest = engine.registry.announcedSelf();
    const announced = (latest?.algKeys ?? [])
      .filter((entry) => specOf(this.algorithms, entry.alg) !== undefined)
      .map(({ alg, key }) => ({ alg, key }));
    if (announced.some((entry) => specOf(this.algorithms, entry.alg)?.kind === 'sig' && !identity.canVerify(entry.alg))) return;
    const differs =
      canonicalJson(announced) !== canonicalJson(identity.algKeys ?? []) || (session.appVersion !== undefined && latest?.appVersion !== session.appVersion);
    try {
      if (!differs && !(await engine.hasUnlistedPriorOps(identity))) return;
      await engine.announce(identity);
      if (this.session === session) session.coordinator.changed();
    } catch {
      // Bir sonraki kilit açılışında yeniden denenir
    }
  }

  private async loadIcons(cipher: LocalCipher): Promise<SiteIconCache> {
    // Site simgeleri kapalıyken önbellek yoktur; kalmış olan (yarıda kalan silme) de silinir
    if (!this.state.settings.siteIcons) {
      await this.platform.storage.removeItem(this.key(ICON_STORE)).catch(() => undefined);
      return {};
    }
    try {
      const blob = await this.readJson<StoredBlob>(ICON_STORE);
      if (!blob) return {};
      const data = await cipher.decryptBlob<{ v: number; sites: SiteIconCache }>(ICON_STORE, blob);
      // Eski biçimdeki simgeler yeniden hazırlanır
      return data.v === ICON_CACHE_VERSION && data.sites && typeof data.sites === 'object' ? data.sites : {};
    } catch {
      // Okunamayan önbellek yeniden doldurulur
      return {};
    }
  }

  /**
   * Android'in otomatik doldurmasında hesap uygulamalara bağlandıysa paket adları kayda eklenir (kayıttakiler kalır: aynı
   * hesap birden çok uygulamada, inceleme bulgusu O4), uygulamanın imza özetleri de (androidCerts, inceleme bulgusu O11);
   * bekleyen bağlantılar silinir, kayıt eşitlemeyle diğer cihazlara gider. Bağlantı kayıt başına paket adı ya da imza
   * özetleriyle { package, certs } listesidir (AppLinks.kt), önceki sürümün tek paket adı da okunur; geçersiz ad atılır,
   * kayıtta zaten olan bağlantı kaydı yeniden yazdırmaz. Son değişiklik zamanı korunur: parola değişmedi. Açılamayan blok
   * atılır.
   */
  private async applyAppLinks(): Promise<void> {
    const session = this.session;
    if (!session) return;
    const stored = await this.readJson<StoredBlob>(APP_LINKS).catch(() => undefined);
    if (!stored) return;
    const links = await session.cipher.decryptBlob<Record<string, unknown>>(APP_LINKS, stored).catch(() => ({}) as Record<string, unknown>);
    const build = (current: ReadonlyMap<string, VaultRecord>) => [...current.values()].flatMap((record): RecordWrite<RecordPayload>[] => {
      const payload = record.payload;
      const linked = appLinksOf(links[record.id]);
      if (!payload || linked.length === 0) return [];
      const current = androidAppsOf(payload.metadata);
      const currentCerts = androidCertsOf(payload.metadata);
      const certs: Record<string, string[]> = { ...currentCerts };
      for (const link of linked) certs[link.app] = [...(certs[link.app] ?? []), ...link.certs];
      const apps = [...current, ...linked.map((link) => link.app).filter((app) => !current.includes(app))];
      const metadata = withAndroidCerts(withAndroidApps(payload.metadata, apps), certs);
      if (apps.length === current.length && JSON.stringify(androidCertsOf(metadata)) === JSON.stringify(currentCerts)) return [];
      return [{ id: record.id, payload: { data: payload.data, metadata } }];
    });
    try {
      const ids = session.engine.summaries().flatMap(({ id }) => (appLinksOf(links[id]).length > 0 ? [id] : []));
      const { records } = ids.length > 0 ? await this.rewrite(session, ids, build) : { records: [] };
      if (records.length > 0) {
        if (this.session !== session) return;
        await this.refresh();
        session.coordinator.changed();
      }
      await this.platform.storage.removeItem(this.key(APP_LINKS));
    } catch {
      // Bir sonraki kilit açılışında yeniden denenir
    }
  }

  /** Kaydın tam içeriği, bugünkü biçimde; okunamazsa liste yenilenir (motor kaydı okunamaz saydı). */
  private async readRecord(session: Session, id: string): Promise<RecordPayload> {
    const record = await session.engine.get(id);
    if (!record?.payload) {
      session.sorted = undefined;
      this.requestRefresh();
      throw new UserError('Kayıt bulunamadı.');
    }
    return normalizeParolaPayload(record.payload);
  }

  /** O anki doğrulama kodu; okunamayan anahtar kullanıcıya söylenir. */
  private async codeOf(data: ParolaData): Promise<CurrentCode> {
    if (!data.otp) throw new UserError('Bu hesapta doğrulama kodu yok.');
    let params;
    try {
      params = parseOtpAuth(data.otp);
    } catch (cause) {
      throw new UserError('Doğrulama kodunun anahtarı okunamadı.', { cause });
    }
    const { code, expiresAt } = await totp(params, this.now());
    return { code, expiresAt, period: params.period };
  }

  /**
   * Kayıtları motorun sırasında tam içeriklerinden yeniden kurar (SyncEngine.update): build kayıtların bugünkü halini, eski
   * biçimi çevrilmiş olarak alır. Var olan kaydı yazan her yol buradan geçer: özetten kurulan kayıt gizli alanlarını
   * kaybederdi.
   */
  private rewrite(
    session: Session,
    ids: readonly string[],
    build: (
      current: ReadonlyMap<string, VaultRecord>,
      stored: ReadonlyMap<string, StoredRecord>
    ) => RecordWrite<RecordPayload>[] | Promise<RecordWrite<RecordPayload>[]>
  ): Promise<{ records: VaultRecord[]; previous: Map<string, StoredRecord> }> {
    return session.engine.update(ids, (current, stored) =>
      build(new Map([...current].map(([id, record]) => [id, { ...record, payload: normalizeParolaPayload(record.payload) }])), stored)
    );
  }

  private applyPendingLogins(): Promise<void> {
    this.loginQueue = this.loginQueue.then(() => this.writePendingLogins()).catch(() => undefined);
    return this.loginQueue;
  }

  /**
   * Android'de otomatik doldurmada "Kaydet" denen parolalar (savedLogins.ts): servis bu cihazın açık anahtarına mühürleyip
   * bekletir (PendingLogins.kt), burada açılır ve Chrome eklentisinin kararıyla kayda yazılır. Servise anahtar burada
   * bırakılır (kurulunca, kilit açılınca). Açılan ya da açılamayan öğe (başka anahtara mühürlü: kasa bu cihazda yeniden
   * kuruldu) kutudan çıkar; servis bu arada yenisini eklediyse o kalır (karşılaştırarak yazma).
   * Uygulama hiçbir kayda sorusuz bağlanmaz (inceleme bulgusu H11): nereye yazılacağı sorulan giriş (ve aynı hesabın
   * ondan sonra gelenleri) kutuda mühürlü kalır, soru arayüzde sorulur (savedLoginQuestions, answerSavedLogin). Cevap
   * yalnız bellekte durur; uygulama cevapsız kapanırsa giriş sonraki açılışta yeniden sorulur. Güncellenen ve bağlanan
   * kayıtların önceki hali birkaç dakika geri alınabilir (rememberUndo): eski parola kasada saklanmaz.
   */
  private async writePendingLogins(): Promise<void> {
    const session = this.session;
    if (!session) return;
    if (this.platform.autofill?.saveLogins) {
      const store = saveKeyStore(session.identity.publicInfo.ecdhPublicKey);
      if ((await this.platform.storage.getItem(this.key(SAVE_KEY))) !== store) await this.platform.storage.setItem(this.key(SAVE_KEY), store);
    }
    const key = this.key(PENDING_LOGINS);
    const raw = await this.platform.storage.getItem(key);
    if (raw === null) {
      if (this.state.savedLoginQuestions.length > 0) this.setState({ savedLoginQuestions: [] });
      return;
    }
    const items = parsePendingStore(raw);
    const entries: PendingLoginEntry[] = [];
    for (const item of items) {
      try {
        const login = parsePendingLogin(JSON.parse(bytesToUtf8(await openBox(session.identity, item, PENDING_LOGIN_CONTEXT))));
        if (login) entries.push({ id: item.epk, login, at: item.at });
      } catch {
        // Açılamayan ya da biçimi tutmayan öğe hiçbir zaman açılmaz: kutudan çıkar
      }
    }
    if (this.session !== session) return;
    // Bu turda okunan cevaplar: tur sürerken gelen yeni cevap sonraki turda uygulanır
    const answers = new Map(this.loginAnswers);
    // Yalnız kararı etkileyebilecek kayıtlar çözülür (sitenin ya da uygulamanın, aynı kullanıcı adlı, cevapta seçilen)
    const candidates = entries.length === 0 ? [] : pendingLoginCandidates(this.state.records, entries, answers);
    let decided: ReturnType<typeof pendingLoginChanges> = { changes: [], outcomes: [], stale: [], questions: [] };
    const { records: rewritten, previous } = await this.rewrite(session, candidates, (current) => {
      decided = pendingLoginChanges([...current.values()], entries, answers);
      return decided.changes.map(({ id, payload }) => ({ id, payload }));
    });
    const { changes, outcomes, stale, questions } = decided;
    if (changes.length > 0) {
      if (this.session !== session) return;
      await this.refresh();
      for (const record of rewritten) {
        const before = previous.get(record.id);
        if (before && changes.some((change) => change.id === record.id && change.change !== 'yeni')) this.rememberUndo(record.id, before, record.hlc);
      }
      session.coordinator.changed();
    }
    // Sorulan ve beklemeye alınan girişler kutuda kalır; gerisi çıkar
    const kept = new Set(entries.filter((_, index) => outcomes[index] === 'soru' || outcomes[index] === 'bekliyor').map((entry) => entry.id));
    const done = new Set(items.map((item) => item.epk).filter((epk) => !kept.has(epk)));
    for (let attempt = 0; attempt < 3; attempt++) {
      const latest = attempt === 0 ? raw : await this.platform.storage.getItem(key);
      const remaining = parsePendingStore(latest).filter((item) => !done.has(item.epk));
      const next = remaining.length > 0 ? JSON.stringify({ v: 1, items: remaining }) : null;
      if (await this.replaceStored(key, next, latest)) break;
    }
    for (const [id, answer] of answers) if (this.loginAnswers.get(id) === answer) this.loginAnswers.delete(id);
    if (this.session !== session) return;
    const asked = questions.filter((question) => !this.postponedLogins.has(question.id));
    const written = changes.map(({ id, change, app }) => ({ id, change, ...(app ? { app } : {}) }));
    const newQuestions = JSON.stringify(asked) !== JSON.stringify(this.state.savedLoginQuestions);
    if (!newQuestions && written.length + stale.length === 0) return;
    this.setState({
      ...(newQuestions && { savedLoginQuestions: asked }),
      ...(written.length + stale.length > 0 && { savedLogins: { written, stale, seq: (this.state.savedLogins?.seq ?? 0) + 1 } }),
    });
  }

  /**
   * Otomatik doldurmada kaydedilen girişin sorusuna cevap (inceleme bulgusu H11): seçilen kayda bağla, yeni kayıt olarak
   * kaydet ya da şimdi değil (giriş kutuda mühürlü kalır, kasa bir sonraki açılışta yeniden sorulur). Cevap yalnız
   * bellekte durur; karar o anki kasaya göre yeniden verilir (seçilen kayıt silindiyse yeniden sorulur).
   */
  answerSavedLogin(id: string, answer: PendingLoginAnswer | 'sonra'): Promise<void> {
    return this.track(async () => {
      this.requireSession();
      this.setState({ savedLoginQuestions: this.state.savedLoginQuestions.filter((question) => question.id !== id) });
      if (answer === 'sonra') {
        this.postponedLogins.add(id);
        return;
      }
      this.loginAnswers.set(id, answer);
      await this.applyPendingLogins();
    });
  }

  /** Karşılaştırarak yazma (Android'de KeyFiles.replace); depoda yoksa (masaüstü, web) dosyayı yalnız uygulama yazar. */
  private async replaceStored(key: string, next: string | null, expected: string | null): Promise<boolean> {
    if (this.platform.storage.replaceItem) return this.platform.storage.replaceItem(key, next, expected);
    if (next === null) await this.platform.storage.removeItem(key);
    else await this.platform.storage.setItem(key, next);
    return true;
  }

  private applyPendingPasskeys(): Promise<void> {
    this.passkeyQueue = this.passkeyQueue.then(() => this.writePendingPasskeys()).catch(() => undefined);
    return this.passkeyQueue;
  }

  /**
   * iPhone'da başka bir uygulamada ya da Safari'de oluşturulan geçiş anahtarları kayda yazılır ve eşitlenir: aynı sitenin
   * aynı kullanıcısının anahtarı yenisiyle değişir, aynı site ve kullanıcı adlı anahtarsız kayda eklenir, yoksa yeni kayıt
   * olur. Kasaya giren anahtar bekleme deposundan çıkar; uzantı bu arada yenisini eklediyse o kalır. Açılamayan depoya
   * dokunulmaz.
   */
  private async writePendingPasskeys(): Promise<void> {
    const session = this.session;
    if (!session) return;
    const key = this.key(IOS_PASSKEYS);
    // { v: 1, passkeys, targets? }: targets uzantıda kullanıcının seçtiği kayıt (anahtar kimliği → kayıt kimliği ya da "yeni")
    type Pending = { passkeys: PasskeyData[]; targets: Record<string, string> };
    const read = async (raw: string | null): Promise<Pending | undefined> => {
      if (!raw) return { passkeys: [], targets: {} };
      try {
        const store = await session.cipher.decryptBlob<{ v?: unknown; passkeys?: unknown; targets?: unknown }>(IOS_PASSKEYS, JSON.parse(raw) as StoredBlob);
        if (store.v !== 1 || !Array.isArray(store.passkeys)) return undefined;
        const targets =
          typeof store.targets === 'object' && store.targets !== null
            ? Object.fromEntries(Object.entries(store.targets).filter((entry): entry is [string, string] => typeof entry[1] === 'string'))
            : {};
        return { passkeys: store.passkeys.filter(isPasskeyData), targets };
      } catch {
        return undefined;
      }
    };
    const raw = await this.platform.storage.getItem(key);
    const pending = await read(raw);
    if (!raw || !pending) return;

    const candidates = pending.passkeys.length === 0 ? [] : passkeyCandidates(this.state.records, pending.passkeys, pending.targets);
    const { records: changes } = await this.rewrite(session, candidates, (current) =>
      passkeyChanges(
        [...current.values()].flatMap((record) => (record.payload ? [[record.id, record.payload] as const] : [])),
        pending.passkeys,
        pending.targets
      )
    );
    if (changes.length > 0) {
      if (this.session !== session) return;
      await this.refresh();
      session.coordinator.changed();
    }
    const done = new Set(pending.passkeys.map((passkey) => passkey.credentialId));
    const latest = await this.platform.storage.getItem(key);
    const later = latest === raw ? { passkeys: [], targets: {} } : await read(latest);
    if (!later) return;
    const remaining = later.passkeys.filter((passkey) => !done.has(passkey.credentialId));
    if (remaining.length === 0) {
      await this.platform.storage.removeItem(key);
      return;
    }
    const targets = Object.fromEntries(Object.entries(later.targets).filter(([id]) => remaining.some((passkey) => passkey.credentialId === id)));
    const store = Object.keys(targets).length > 0 ? { v: 1, passkeys: remaining, targets } : { v: 1, passkeys: remaining };
    await this.writeJson(IOS_PASSKEYS, await session.cipher.encryptBlob(IOS_PASSKEYS, store));
  }

  /** Bağlı Google hesabı (Ayarlar'da gösterilir); öğrenilemezse sorun Ayarlar › İzinler'de görünür. */
  private async refreshDriveAccount(): Promise<void> {
    try {
      this.setState({ driveAccount: await this.drive.account() });
    } catch (error) {
      const issue = cloudIssueOf(error);
      if (issue) this.setCloudIssue('drive', issue);
    }
  }

  private setCloudIssue(kind: CloudKind, issue: CloudIssue | undefined): void {
    const { [kind]: _previous, ...rest } = this.state.cloudIssues;
    this.setState({ cloudIssues: issue ? { ...rest, [kind]: issue } : rest });
  }

  private requireSelfId(): string {
    const selfId = this.state.self?.deviceId;
    if (!selfId) throw new UserError('Önce kasayı oluştur ya da bir cihaza bağlan.');
    return selfId;
  }

  private requireSession(): Session {
    if (!this.session) {
      throw new UserError('Kasa kilitli.');
    }
    return this.session;
  }

  private requirePhase(phase: AppPhase): void {
    if (this.state.phase !== phase) {
      throw new UserError('Bu işlem şu an yapılamaz.');
    }
  }

  private async track<T>(work: () => Promise<T>): Promise<T> {
    this.setState({ busy: this.state.busy + 1 });
    try {
      return await work();
    } catch (error) {
      // Düşen işin hemen ardından mağaza değerlendirmesi istenmez (reviewPrompt.ts)
      this.review?.failed();
      throw error;
    } finally {
      this.setState({ busy: this.state.busy - 1 });
    }
  }

  private key(name: string): string {
    return `${this.platform.namespace}.${name}`;
  }

  /**
   * Bütün kasayı dışarı çıkaran iş için kimlik kasa açıkken de yeniden doğrulanır (anahtar deposunun okunması sorar;
   * AGENTS.md, Kasayı kaybettiren yol açılmaz). Reddedilirse platformun hatası yükselir, iş yapılmaz.
   */
  private async confirmIdentity(reason: MsgId): Promise<void> {
    if (!(await this.platform.secrets.load(this.key('anahtarlar'), t(reason)))) {
      throw new UserError('Bu cihazın anahtarları bulunamadı.');
    }
  }

  /**
   * Bu cihazın tanıdığı cihazlar (inceleme bulgusu H1). Dosya yoksa (kasa yeni kuruldu, bu cihaz yeni katıldı ya da bu
   * sürümden önceki kurulum) bugünkü liste tanınmış sayılır: bildirim yalnız bundan sonra giren cihaz için çıkar.
   */
  private async loadKnownDevices(engine: SyncEngine): Promise<Set<string>> {
    const stored = await this.readJson<KnownDevices>(KNOWN_DEVICES).catch(() => undefined);
    if (stored?.v === 1 && Array.isArray(stored.ids)) return new Set(stored.ids.filter((id) => typeof id === 'string'));
    const known = new Set(engine.registry.trustedDevices().map((device) => device.deviceId));
    await this.writeJson(KNOWN_DEVICES, { v: 1, ids: [...known] } satisfies KnownDevices).catch(() => undefined);
    return known;
  }

  private async readJson<T>(name: string): Promise<T | undefined> {
    const raw = await this.platform.storage.getItem(this.key(name));
    return raw === null ? undefined : (JSON.parse(raw) as T);
  }

  private writeJson(name: string, value: unknown): Promise<void> {
    return this.platform.storage.setItem(this.key(name), JSON.stringify(value));
  }

  private setState(patch: Partial<AppState>): void {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((listener) => listener());
  }
}

/** Cihazı kasaya ekleyen ve zamanı (DeviceView.addedBy, addedAt): ekleyenin adı güncel listeden, yoksa işlemdeki addan. */
function introductionOf(engine: SyncEngine, deviceId: string): Pick<DeviceView, 'addedBy' | 'addedAt'> {
  const introduction = engine.registry.introducer(deviceId);
  if (!introduction) return {};
  const { deviceId: by, name } = introduction.by;
  return { addedBy: { deviceId: by, name: engine.registry.getDevice(by)?.name ?? name }, addedAt: HybridLogicalClock.parse(introduction.hlc).wallMs };
}

/** Eşin son BOX_EVIDENCE_MS içinde okuduğu ya da mektup bıraktığı bulut kutuları (Z4; reach.PeerReach.readsBoxes). */
function provenBoxes(boxes: PeerSyncInfo['boxes'], now: number): CloudKind[] {
  return (Object.entries(boxes ?? {}) as Array<[CloudKind, number]>).filter(([, at]) => typeof at === 'number' && now - at <= BOX_EVIDENCE_MS).map(([kind]) => kind);
}

/**
 * Zincir (25 Aralık 2026): bu cihazdan bir eşe gidecek değişiklikleri doğrudan tuttuğu bilinen başka bir cihaz (DeviceView.carrier,
 * behind.carried; kart "Değişiklikler yolda" der). Yalnız doğrudan bilgi (eşin yazdığı, getirdiği, sırası, gelen kutusu): geçişli
 * bilgi taşıyanı göstermez. Taşıyan, eşin geçişli bilgisinin aracısı tutuyorsa odur, değilse en çoğunu tutan (eşitlikte son
 * eşitlenen). Taşıyan önceki sürümse de (geçişli bilgi yollamaz) aynı: kart yine "Değişiklikler yolda" (27 Aralık 2026). Yerinde
 * değiştirir; her çizimde baştan kurulur: listeden çıkan taşıyan kendiliğinden düşer.
 */
function withCarriers(peers: DeviceView[], records: readonly StoredRecord[]): void {
  for (const peer of peers) {
    if (peer.behind.missing === 0) continue;
    const missing = records.filter((record) => reachOf(peer, record) === 'missing');
    const ranked = peers
      .filter((other) => other !== peer)
      .map((other) => ({ other, held: missing.filter((record) => peerHas(other, record, true)).length }))
      .filter(({ held }) => held > 0)
      .sort(
        (a, b) =>
          Number(b.other.info.deviceId === peer.transitive?.device) - Number(a.other.info.deviceId === peer.transitive?.device) ||
          b.held - a.held ||
          (b.other.lastSyncAt ?? 0) - (a.other.lastSyncAt ?? 0)
      );
    const best = ranked[0];
    if (!best) continue;
    peer.behind = { ...peer.behind, carried: best.held };
    peer.carrier = { deviceId: best.other.info.deviceId, name: best.other.info.name };
  }
}

/** Eş başına göstergede eşte sayılan sıra (doğrudan ve geçişlinin büyüğü; seen.reachSeqOf). */
function reachedSeqs(meta: Readonly<Record<string, PeerSyncInfo>>): Record<string, number> {
  return Object.fromEntries(
    Object.entries(meta)
      .map(([deviceId, info]) => [deviceId, reachSeqOf(info)] as const)
      .filter((entry): entry is readonly [string, number] => entry[1] !== undefined)
  );
}

/**
 * Eşe giden kutusunda bekleyen ekleme işlemlerinin (InTransit.adds) eklediği, hâlâ listede olan cihazlar (DeviceView.pendingAdds).
 * Eklenen cihaz sonra çıkarıldıysa sayılmaz: duyurulacak bir şey kalmadı.
 */

function pendingAddsOf(engine: SyncEngine, opIds: readonly string[] | undefined): Pick<DeviceView, 'pendingAdds'> {
  if (!opIds?.length) return {};
  const targets = engine.registry
    .getOpsByIds(opIds)
    .filter((op) => op.kind === 'add' && engine.registry.isTrusted(op.targetId))
    .map((op) => op.targetId);
  return targets.length > 0 ? { pendingAdds: [...new Set(targets)].sort() } : {};
}

/** Mektuptaki kayıt sürümünün bu cihazdaki kayda göre durumu (LetterRecordView.version). */
function letterVersion(local: Pick<StoredRecord, 'hlc' | 'deleted'> | undefined, hlc: string): LetterRecordView['version'] {
  if (!local) return 'unknown';
  if (local.hlc === hlc) return local.deleted ? 'deleted' : 'current';
  try {
    return HybridLogicalClock.compare(local.hlc, hlc) > 0 ? 'older' : 'unknown';
  } catch {
    return 'unknown';
  }
}

/** Damgadaki cihaz ve zaman; bozuk damgada ikisi de yok. */
function stampOf(hlc: string): Pick<LetterRecordView, 'writer' | 'at'> {
  try {
    const { nodeId, wallMs } = HybridLogicalClock.parse(hlc);
    return { writer: nodeId, at: wallMs };
  } catch {
    return {};
  }
}

/** Anahtar çelişkisi (DeviceView.keyConflict): bildirenlerin güncel adları; listede olmayan bildiren adsız geçer. */
function keyConflictOf(engine: SyncEngine, reportedBy: string[] | undefined): Pick<DeviceView, 'keyConflict'> {
  if (!reportedBy) return {};
  const names = reportedBy.map((deviceId) => engine.registry.getDevice(deviceId)?.name).filter((name): name is string => name !== undefined);
  return { keyConflict: { reportedBy: names } };
}

/** Motordaki kayıtlar bugünkü biçimde: eski kayıtlarda parola `sifre` alanındadır (normalizeParolaPayload). */
async function listRecords(engine: SyncEngine): Promise<VaultRecord[]> {
  return (await engine.list()).map((record) => ({ ...record, payload: normalizeParolaPayload(record.payload) }));
}

/** Depodaki öğenin algoritması var mı (yeniden yazılırken korunur; biçimini yalnız o algoritmayı bilen sürüm bilir). */
function hasAlg(value: unknown): value is { alg: string } {
  return typeof value === 'object' && value !== null && typeof (value as { alg?: unknown }).alg === 'string';
}

/** Depodaki KEM öğesi bu sürümce okunabilir mi (bilinmeyen alanları serbest). */
function isStoredKemKey(value: unknown): value is StoredKemKey {
  const entry = value as StoredKemKey;
  return hasAlg(entry) && typeof entry.seed === 'string' && typeof entry.publicKey === 'string';
}

const pairOf = (entry: StoredKemKey) => ({ seed: base64UrlToBytes(entry.seed), publicKey: base64UrlToBytes(entry.publicKey) });

const byAlgName = (a: { alg: string }, b: { alg: string }): number => (a.alg < b.alg ? -1 : a.alg > b.alg ? 1 : 0);

async function createKeys(name: string, platform: DevicePublicInfo['platform']): Promise<DeviceKeys> {
  const { exported } = await DeviceIdentity.create(name, platform);
  const { rawKey } = await LocalCipher.create();
  return { v: 1, identity: exported, localKey: bytesToBase64Url(rawKey) };
}

function parseKeys(raw: string): DeviceKeys {
  const keys = JSON.parse(raw) as DeviceKeys;
  if (keys?.v !== 1 || !keys.identity || typeof keys.localKey !== 'string') {
    throw new UserError('Cihaz anahtarları okunamadı.');
  }
  return keys;
}

/**
 * Drive'a bağlanıldı ama kutuya yazılamadı (okur işareti): Google'ın iletisi (İngilizce) günlüğe gider, kullanıcıya sebep
 * (inceleme bulgusu A7). Depolama dolu ve hesap sorunu ayrıdır; ağ ve diğer hatalarda genel ileti.
 */
function driveConnectError(cause: unknown): UserError {
  const issue = cloudIssueOf(cause);
  const message: MsgId =
    issue === 'full'
      ? "Google depolama alanın dolu: Drive'a yazılamadı. Yeri genelde Gmail ya da Google Fotoğraflar doldurur; one.google.com/storage'dan bakıp sil."
      : issue === 'account'
        ? 'Google Drive izni alınamadı. Yeniden bağlan.'
        : DRIVE_CONNECT_FAILED;
  return new UserError(message, { cause });
}

function cleanName(name: string): string {
  const trimmed = name.trim().replace(/\s+/g, ' ');
  if (!trimmed) {
    throw new UserError('Cihaza bir ad ver.');
  }
  return Array.from(trimmed).slice(0, MAX_DEVICE_NAME).join('');
}

function syncView(peers: DeviceView[], pendingCount: number): SyncView {
  if (peers.length === 0) return { kind: 'alone', pendingCount };
  const latest = peers
    .filter((peer) => peer.lastSyncAt !== undefined)
    .sort((a, b) => (b.lastSyncAt ?? 0) - (a.lastSyncAt ?? 0))[0];
  const lastSync = latest ? { deviceName: latest.info.name, at: latest.lastSyncAt as number } : undefined;
  if (peers.some((peer) => peer.syncing)) return { kind: 'syncing', pendingCount, lastSync };
  if (pendingCount > 0) return { kind: 'pending', pendingCount, lastSync };
  // Değişiklikler en az bir eşe ulaştı; "Eşitlendi" ancak bütün eşler güncelse
  const behind = peers.filter((peer) => peer.behind.cloud + peer.behind.missing > 0).map((peer) => peer.info.name);
  return behind.length === 0 ? { kind: 'synced', pendingCount, lastSync } : { kind: 'partial', pendingCount, lastSync, behind };
}

/**
 * Sayaç dolmadıysa değeri. Dolunca (Number.MAX_SAFE_INTEGER; saniyede bir milyon yazmayla yaklaşık 285 yıl) yeni sürüm
 * sırasız saklanır ve önceki sürümün sırasız kaydından ayırt edilemez: eşin sırası ölçülmez, kullanılmaz.
 */
function liveCounter(n: number | undefined): number | undefined {
  return n !== undefined && n < Number.MAX_SAFE_INTEGER ? n : undefined;
}

/** Kayıtların sürümü ve geliş sırası: motorun dizininden, dizinde olmayan (okunamayan) kaydınki diskten (sırasız legacy). */
function arrivalVersions(engine: SyncEngine<RecordPayload, RecordInfo>, stored: readonly StoredRecord[], legacy: number): RecordArrival[] {
  const index = new Map(engine.arrivals().map((arrival) => [arrival.id, arrival]));
  return stored.map((record) => {
    const known = index.get(record.id);
    const src = known?.hlc === record.hlc ? known.src : record.src;
    return { id: record.id, hlc: record.hlc, n: known?.hlc === record.hlc ? known.n : (arrivalOf(record.n) ?? legacy), ...(src !== undefined && { src }) };
  });
}

function laterHlc(current: string | undefined, candidate: string | undefined): string | undefined {
  if (!candidate) return current;
  if (!current) return candidate;
  return HybridLogicalClock.compare(candidate, current) > 0 ? candidate : current;
}


function iconsOf(entries: SiteIconCache): Record<string, string> {
  return Object.fromEntries(Object.entries(entries).flatMap(([site, entry]) => (entry.icon ? [[site, entry.icon]] : [])));
}
