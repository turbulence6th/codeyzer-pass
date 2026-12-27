import {
  AWAY_REQUEST,
  DISCOVERY_EPOCH_MS,
  EngineClosedError,
  EnvelopeError,
  HybridLogicalClock,
  isPostFrame,
  isRecordId,
  knowledgeDigest,
  openPostReply,
  openPostRequest,
  PeerDiscovery,
  probeKind,
  sealPostReply,
  sealPostRequest,
  SyncProtocolError,
  UntrustedDeviceError,
} from '../core';
import type {
  DeviceIdentity,
  DevicePublicInfo,
  DiscoveryAdvertisement,
  EngineChange,
  InboxReport,
  Knowledge,
  LetterStatus,
  PairingReceipt,
  PairingSession,
  PostFrame,
  PostReply,
  PostRequest,
  RecordArrival,
  RegistryOp,
  SealedEnvelope,
  SeenClaim,
  SyncEngine,
} from '../core';
import type { PeerEndpoint, PeerMessage, PeerNetworkService } from '../services/peerNetwork/PeerNetworkService';
import { CLOUD_SEND_LIMITS, cloudIssueOf } from '../services/cloudPost/CloudPostService';
import type { CloudIssue, CloudKind, CloudPostService } from '../services/cloudPost/CloudPostService';
import { debugLog, endpointKind, shortId } from '../services/debugLog';
import { changeFor, cloudBatches, splitChange } from './letterBatches';
import { PeerRetries } from './peerRetry';
import { PeerTalks } from './peerTalks';
import type { NetworkSecrets, PeerSecret } from './networkSecrets';
import { inboxVia, takenFrom } from './postOffice';
import type { InboxLetter, PostOffice } from './postOffice';
import type { TransitiveEvidence } from './seen';
import { partsKey, shortHash, tellParts } from './seen';
import { TellQueue } from './tellQueue';
import { LiveTracker } from './liveTracker';
import { repairCandidates, REPAIR_MAX_BYTES } from './repair';
import type { RepairInput } from './repair';
import { limitSeen, listedInbox, listedSeen, parseBoxes, tableFields, withOrigin } from '../core/sync/table';

const TICK_MS = 30_000;
/**
 * Bilgi tablosunda eşe yazılmış iddialar (seen) değişmedikçe bu süre yeniden yazılmaz: her konuşmada aynısı taşınmasın. Biri
 * değişince hepsi yeniden yazılır (eşin o an tanımadığı bir özet sonra tanınır), süre dolunca da (kaybolan bilgi en geç bu
 * sürede yerine gelir). Okunan kutular her konuşmada gider (birkaç bayt).
 */
const TABLE_REFRESH_MS = 30 * 60_000;
/**
 * Eşin okunan kutularını söylediği anın payı (POSTA_VE_BULUT.md 3.12 › Okunan kutular): an, bu cihazın saati ile eşin bilinen
 * saat farkının (bilinmiyorsa sıfır) bu kadar ötesine geçemez. Saati ileri eşin anı sonraki söyleyişlerini durdurmasın; durdursa
 * da en çok bu kadar.
 */
const SAID_SLACK_MS = 5 * 60_000;
/**
 * Eşin önceki söyleyiş anı, bu cihaza vardığı andan (bu cihazın saatiyle) en çok bu kadar sonra varan söyleyişleri sıralar. Daha
 * sonra varan söyleyişte sıralamaz (yeni saat dönemi): ölçülen saat farkı eş uzaktayken bayatlasa ya da eşin saati geri alınsa
 * da onun sözleri en çok bu kadar atılır, kalıcı kör nokta kalmaz. Varış, mektubun bu cihaza geldiği andır: kasa kilitliyken
 * gelen kutusunda bekleyen mektubun alındığı an (receivedAt; bekleme sayılmaz), buluttan doğrudan okunan mektubun okunduğu an.
 * Geç gelen eski mektup çoğunlukla kutuya bakma aralığında gelir (iCloud en çok 10, Drive en çok 5 dakika); bu cihaz buluta
 * yarım saatten uzun ulaşamazsa (ağ yok, uygulama kapalı) kutuda bekleyen eski mektup kabul edilir, eşin sonraki söyleyişi
 * düzeltir (bulut kaydının oluşma anı bulutun saatidir, kullanılmaz).
 */
const SAID_ORDER_MS = 30 * 60_000;
/**
 * Yakındaki eşle değişiklik olmasa da kısa özetler bu aralıkla karşılaştırılır (güvenlik yoklaması): kaybolan bir mektup
 * ya da onarılacak bir kayıt varsa fark böyle bulunur. Çiftin küçük kimliklisi yoklar; öbürü ancak o bu kadar susarsa.
 */
const CHECK_MS = 5 * 60_000;
const FOLLOWER_CHECK_MS = 7 * 60_000;
/** Bu süre konuşulmayan eş yakından düşer (ilanı değişmez; yoklamalar arasında yakında kalır). */
const NEARBY_TTL_MS = 10 * 60_000;
const MAX_ROUNDS = 50;
const MAX_FETCH_ROUNDS = 10;
const DELIVERY_BATCH = 100;
/**
 * Kendi kutusuna bakma aralığı (fetchInterval), son etkinlikten (yerel değişiklik, gelen mektup, açılış ya da öne gelme,
 * kullanıcının dokunuşu) bu yana geçen süreyle uzar; bırakma, değişiklikten hemen sonra yapılır. iCloud yeni mektubu
 * bildirir, aralık yedektir (iOS sessiz bildirimleri kısabilir): bir saate kadar 2, sonra 10 dakikada bir (inceleme bulgusu
 * S31: Mac'te bildirim çalışırken de 7/24 2 dakikada bir, günde 720 istek). Google Drive'ın bildirimi yok (bir sunucu adresi
 * ister): sonraki 10 dakikada yarım dakikada bir, bir saate kadar 2, sonra 5 dakikada bir (inceleme bulgusu E7: masaüstü
 * bildirim alanında 7/24 yarım dakikada bir, günde ~2 900 istek atıyordu).
 */
const ICLOUD_FETCH_STEPS: ReadonlyArray<{ idle: number; every: number }> = [
  { idle: 60 * 60_000, every: 2 * 60_000 },
  { idle: Infinity, every: 10 * 60_000 },
];
const DRIVE_FETCH_STEPS: ReadonlyArray<{ idle: number; every: number }> = [
  { idle: 10 * 60_000, every: 30_000 },
  { idle: 60 * 60_000, every: 2 * 60_000 },
  { idle: Infinity, every: 5 * 60_000 },
];
/** Drive'dan okuyan cihazların listesi bu aralıkla tazelenir (Drive'a bağlanan ya da bağlantıyı kesen cihaz). */
const READERS_MS = 5 * 60_000;
/** Eş aynı ağdaysa mektup önce yerel ağdan denenir; bu sürede gitmezse buluta bırakılır. */
const LAN_FIRST_MS = 60_000;
/** Yeni bırakılan mektubun alınıp alınmadığına ve mektubu alınan gönderenin kendi kutusuna bakma aralığı. */
const TAKEN_CHECK_MS = 30_000;
/**
 * Bulut bildirimine abonelik bu aralıkla yeniden kurulur (tekrarı zararsızdır; inceleme bulgusu S20): kullanıcı Ayarlar'dan
 * uygulamanın iCloud verisini silerse kutu da abonelik de gider, bildirim uygulama yeniden başlayana kadar gelmezdi.
 */
const SUBSCRIBE_MS = 6 * 60 * 60_000;
/**
 * Bir bulutla bir turun en uzun süresi (inceleme bulgusu S14): takılan bir istek (ağ değişirken) o bulutun gönderimini ve
 * alımını uygulama yeniden başlayana kadar durdurmasın. Yerel katmanların istekleri de ayrıca sürelidir; geç biten tur
 * zararsızdır (gönderim tekrarlanabilir, alınan mektup bir kez işlenir).
 */
const CLOUD_PUMP_MS = 5 * 60_000;
/**
 * Buluta bırakılan mektubun alınıp alınmadığına bakma aralığı, en yeni bekleyen mektubun yaşına göre: yeni mektup varken
 * sık, sonra seyrek; kutusuna hiç bakmayan cihaz için bir günden sonra saatte bir (inceleme bulgusu E7: süresiz 5 dakikada
 * bir bakılıyordu).
 */
const TAKEN_CHECK_STEPS: ReadonlyArray<{ age: number; every: number }> = [
  { age: 10 * 60_000, every: TAKEN_CHECK_MS },
  { age: 60 * 60_000, every: 5 * 60_000 },
  { age: 24 * 60 * 60_000, every: 15 * 60_000 },
  { age: Infinity, every: 60 * 60_000 },
];
/**
 * Mektubunun alındığını gören gönderen bu süre boyunca kendi kutusuna yarım dakikada bir bakar: kasası açık alıcı mektubu
 * işleyip durum mektubu bırakır, gönderen onu bildirim beklemeden görür (iOS sessiz bildirimleri kısıyor; inceleme bulgusu
 * E12). Ulaştı bilgisinin durum mektubu beklemeden gider (söyleme kuyruğu): iki dakika onu görmeye yeter. Alıcı kilitliyse durum mektubu gelmez,
 * gösterge "Gidecek değişiklik yok · an" kalır (bulutta alındığı bilinir, işlendiği bilinmez; reach.ts); süre bitince olağan
 * aralığa (fetchInterval) dönülür.
 */
const STATUS_WATCH_MS = 2 * 60_000;
/** Kendini çıkarmanın beklemesinde mektupların durumuna bakma ve ulaşılamayanları yeniden deneme aralıkları (leave). */
const LEAVE_POLL_MS = 100;
const LEAVE_RETRY_MS = 2_000;
/**
 * Kendini çıkarmada en az bir eşe ulaşıldıysa kalanlar için beklemenin alt sınırı: kalanlara o an hiçbir yol yoksa (aynı
 * ağda görünmüyor, bulut kutusu yok) bundan sonra beklenmez, ulaşılan eş aktarır. Ağ taramasına tanınan pay.
 */
const LEAVE_GRACE_MS = 3_000;
/** Kendini çıkarırken eşin isteğine verilen mektuplar: hiçbiri (handlePost). */
const nothingToGive = (): { letters: SealedEnvelope[]; more: boolean } => ({ letters: [], more: false });
/**
 * Cevaplanan posta isteklerinin kimlikleri, eş başına en yenileri (inceleme bulgusu S22): aynı ağda kaydedilen bir istek
 * yeniden gönderilirse reddedilir. Yoksa kasa kilitliyken gelen kutusu eski (ama gerçek) mektuplarla dolar, açıkken her
 * tekrar 500'e kadar mektubun çözülmesini ve imzasının doğrulanmasını yaptırırdı. Her istemci (JS, Swift, Kotlin) her
 * isteği yeni rastgele kimlikle mühürler ve aynı çerçeveyi yeniden göndermez: gerçek istek reddedilmez; biçim değişmez,
 * önceki sürümlerin istekleri de korunur. Denetim aralığıyla (5–7 dk) 256 istek yaklaşık bir gündür: daha eski bir istek
 * ve uygulama yeniden başladıktan sonra her istek bir kez daha cevaplanabilir. Gönderim anıyla pencere seçilmedi: saati
 * geri alınan eşin mektuplarını da durdururdu (G6'da posta bu yüzden pencereden muaf).
 */
const REMEMBERED_REQUESTS = 256;
/** Bulutta aynı eşe en sık bu aralıkla onarım bakılır (Z1; yerel ağda beklemeden). */
const REPAIR_MS = 5 * 60_000;
/**
 * Onarım bir şey yolladıktan sonra eşin ilerlemesi (doğrudan sırası, yoksa damga sınırı) değişmediyse (eş almıyor: ör. saati
 * bir günden fazla geride, mektubu reddediyor) yollananlar bu kadar beklenir, her seferinde iki katı, en çok
 * REPAIR_BACKOFF_MAX_MS ("ilerlemeyen tur açılmaz" gibi; döngü olmasın). Beklerken yeni aday yine gider; ilerleme hiç
 * ölçülmüyorsa (sıra da damga sınırı da yok) bekleme katlanmaz.
 */
const REPAIR_BACKOFF_MS = 60 * 60_000;
const REPAIR_BACKOFF_MAX_MS = 24 * 60 * 60_000;
/**
 * Yeni olduğu için bekletilen aday (repair.ts › REPAIR_SETTLE_MS) en geç bu kadar sonra yeniden denenir: saati ileri bir
 * cihazın gelecek tarihli damgası tıkta sürekli bulutun listesini okutmasın.
 */
const REPAIR_DUE_MAX_MS = 60 * 60_000;
/** Eşle özetler bu kadar süredir tutmuyorsa bu cihaz bütün listesini bir kez yollar (eş tam farkı onarır; Z1). */
const FULL_LIST_MS = 24 * 60 * 60_000;


/**
 * Eşe söylenecek gelen kutusu olguları (seen.ts inboxFacts; table.ts InboxReport): tabloda ve mektupta giden (inbox: bu cihazın
 * bıraktıkları ve başkalarından duydukları birlikte) ve aciliyet için yalnız bu cihazın kendi gözlemi (own; gitmez).
 */
export interface InboxTable {
  inbox?: InboxReport;
  own?: InboxReport;
}

/**
 * Bir eşle yapılan son eşitleme. Geçişli sıra (seqVia, viaDevice, viaOrigin, viaAt; seen.ts) başka bir cihazın mektubundan öğrenilir:
 * eşle hiç doğrudan konuşulmadıysa yalnız o vardır, son eşitleme anı (at) yoktur.
 */
export interface PeerSyncInfo extends TransitiveEvidence {
  /** Eşten son doğrudan haber (eşitleme, mektup); yalnız geçişli bilgi varsa yok. */
  at?: number;
  /** Bu cihazdaki kayıtların bu HLC'ye kadar olanlarının hepsi karşı tarafa ulaştı (eşin sırası yokken geçerli; reach.ts). */
  through?: string;
  /** Eşten en son hangi yoldan haber alındı. */
  via?: Route;
  /**
   * Eşin sırası (arrivals.ts; POSTA_VE_BULUT.md 3.8 › Ulaştığı bilinmiyor): bu cihazda geliş sırası bundan büyük olmayan her
   * kayıt sürümü onda. İsteğe bağlı: önceki sürüm yazmaz, eşitleme bilgisini güncellerken korur.
   */
  seq?: number;
  /** Eşin bildirdiği ve bu cihazın özet halkasında bulunan kısa özetler: [özet, o anki sayaç], yeniden eskiye, en çok 4. */
  anchors?: Array<[string, number]>;
  /**
   * Bulut yolunun kanıtı (Z4; POSTA_VE_BULUT.md 3.8 › Bulut yolunun kanıtı): eşin bu kutudan bu cihazın mektubunu en son
   * aldığı ya da bu cihaza o buluttan mektup bıraktığı an. Birleştirirken kutu başına büyüğü kalır; önceki sürüm korur.
   */
  boxes?: Partial<Record<CloudKind, number>>;
  /**
   * Eşin kendi söylediği, okuduğu bulut kutuları (POSTA_VE_BULUT.md 3.12 › Okunan kutular; 26 Aralık 2026): yalnız eşin kendi
   * doğrulanmış mesajından (posta çerçevesi ya da mektup), söylendiği anla (readsAt: bu cihazın saatiyle varış; geç gelen eski
   * mektup yenisini ezmez, onu eşin saatiyle mühürlendiği an sıralar: SyncCoordinator.noteBoxes).
   * Varsa listede olmayan kutunun kanıtı (boxes) silinir, o kutu eşin yolu sayılmaz (okur işareti dursa da). Yoksa (önceki
   * sürüm) bugünkü kural.
   */
  reads?: CloudKind[];
  readsAt?: number;
  /**
   * Bu söyleyişin (ya da sonraki aynı söyleyişin) eşin kendi saatiyle anı (mektubun sentAt'ı, çerçevenin at'ı; inceleme, 26 Aralık
   * 2026): geç gelen eski mektup daha yeni söyleyişi uygulama yeniden açılınca da ezmesin. Eşin bilinen saat farkı ve payla
   * sınırlı yazılır, sınırı aşan an okunurken geçersizdir (SyncCoordinator.noteBoxes). Önceki sürüm yazmaz, korur.
   */
  readsSaidAt?: number;
  /**
   * readsSaidAt'ın bu cihaza vardığı an (bu cihazın saatiyle): an yalnız bundan SAID_ORDER_MS sonrasına kadar sıralar (yeni saat
   * dönemi; SyncCoordinator.noteBoxes). Yoksa readsAt sayılır.
   */
  readsHeardAt?: number;
  /**
   * Eşin okumadığını söylediği halde okur işareti duran kutular (izni düştü: işaret Drive'da kaldı). Söyleyiş anında bu
   * cihazın gördüğü işarete göre; kutunun kanıtı silinir, kutu eşin yolu sayılmaz. İşareti hiç olmayan kutu (eş bağlanmadı)
   * girmez: eş sonradan bağlanınca beliren işaret geçerli olur.
   */
  denies?: CloudKind[];
  /** Eşin özeti bu cihazınkiyle bu andan beri tutmuyor (onarım, Z1); tutunca kalkar. */
  diffAt?: number;
  /** Bu cihazın bütün listesi (önceki biçimdeki durum mektubu) bu eşe en son bu anda yollandı (Z1). */
  fullAt?: number;
  /**
   * Bu cihazı ekleyen mektup eşin gelen ya da bulut kutusuna bırakılmıştı (ekleyenin ayrılış mektubu söyledi; introduced): eş bu
   * cihazı uyanınca tanıyacak, takılma yok (introductions.strandedStatus). Varış anı; önceki sürüm yazmaz, korur.
   */
  introducedAt?: number;
}

/** Okur işareti olmayan bulutta eşin okuduğu varsayılır mı (karar bulutun servisinde: CloudPostService.presumedReader). */
function presumedReader(cloud: CloudPostService, peer: DevicePublicInfo): boolean {
  return !cloud.readers && cloud.presumedReader?.(peer.platform) === true;
}

/** Bulut yolu bu kadar süre kanıtsız kalırsa eş o kutudan okuyor sayılmaz (aktarma ve "sadece bu cihazda" için; Z4). */
export const BOX_EVIDENCE_MS = 7 * 24 * 60 * 60_000;

/** İki kutu kümesi aynı mı (sırasız); bilinmeyen küme hiçbiriyle aynı değil. */
function sameBoxes(a: readonly CloudKind[] | undefined, b: readonly CloudKind[]): boolean {
  return a !== undefined && a.length === b.length && b.every((kind) => a.includes(kind));
}

/** Aynı ilan mı: adres ve ilan metni (keşif dönemi değişince örnek adı ve metin değişir, adres aynı kalabilir). */
function sameEndpoint(a: PeerEndpoint, b: PeerEndpoint): boolean {
  const keys = Object.keys(a.txt);
  return a.address === b.address && keys.length === Object.keys(b.txt).length && keys.every((key) => a.txt[key] === b.txt[key]);
}

/** Eşin söylediği kutulardan bu sürümün bildikleri (PeerSyncInfo.reads; bilinmeyen yeni kutu bu cihazın yolu olamaz). */
export function knownBoxes(boxes: readonly unknown[]): CloudKind[] {
  return boxes.filter((box): box is CloudKind => box === 'icloud' || box === 'drive');
}

/** İki kanıtın kutu başına büyüğü; ikisi de yoksa undefined. */
export function mergeBoxes(
  previous: PeerSyncInfo['boxes'],
  next: PeerSyncInfo['boxes']
): PeerSyncInfo['boxes'] {
  if (!previous && !next) return undefined;
  const merged: Partial<Record<CloudKind, number>> = {};
  for (const source of [previous, next]) {
    for (const [kind, at] of Object.entries(source ?? {}) as Array<[CloudKind, unknown]>) {
      if (typeof at !== 'number' || !Number.isFinite(at)) continue;
      merged[kind] = Math.max(merged[kind] ?? -Infinity, at);
    }
  }
  return merged;
}

type Route = 'lan' | CloudKind;

/** Eş başına onarımın durumu (Z1; repairPeer). */
interface RepairState {
  /** Son bakış: bulutta sıklık sınırı (REPAIR_MS). */
  checkedAt: number;
  /** Son gönderim (beklemenin başı), o andaki eş ilerlemesi ve yollananlar (kayıt sürümleri ve işlemler). */
  sentAt?: number;
  progress?: string;
  sent: Set<string>;
  /** İlerlemeyen eşe yollananların beklemesi (REPAIR_BACKOFF_MS'den iki katına). */
  wait: number;
}

/** Kasa açıkken: etkileşimli eşitleme ve mektup mühürleme için anahtarlar. */
export interface UnlockedVault {
  identity: DeviceIdentity;
  engine: SyncEngine;
}

export interface SyncCoordinatorOptions {
  network: PeerNetworkService;
  /** Bulut posta kutuları: iCloud (iPhone ve Mac) ve Google Drive (kullanıcı açarsa); desteklenmeyen hiçbir şey yapmaz. */
  clouds: CloudPostService[];
  /** Bu bulutla eşitleme bu cihazda açık mı (Ayarlar › Eşitleme). */
  cloudSync(kind: CloudKind): boolean;
  post: PostOffice;
  /** Bu cihazın kimliği; kasa kilitliyken de bilinir. */
  selfId: string;
  /** Kayıt deposundaki [kimlik, hlc] özeti ve cihaz listesi işlemleri: ikisi de açık durur, anahtarsız okunur. */
  knowledge(): Promise<Knowledge>;
  latestHlc(): Promise<string | undefined>;
  autoSync(): boolean;
  /** Eşle konuşuldu; verilen alanlar eşin eşitleme bilgisine eklenir. */
  onSynced(peerId: string, info: PeerSyncInfo): Promise<void>;
  /**
   * Eşin bulut kutularının kanıtı (PeerSyncInfo.boxes). Verilirse bulut yolu ancak son BOX_EVIDENCE_MS içinde kanıtlıysa
   * "ulaşılır" sayılır (aktarmanın "yolda" listesi); mektup yine o kutuya bırakılır. Verilmezse önceki kural.
   */
  boxEvidence?(peerId: string): PeerSyncInfo['boxes'];
  /** Eşin kendi söylediği okunan kutular (PeerSyncInfo.reads): verilirse listede olmayan kutu eşin yolu sayılmaz. */
  readsOf?(peerId: string): Pick<PeerSyncInfo, 'reads' | 'readsAt' | 'readsSaidAt' | 'readsHeardAt' | 'denies' | 'seenKey'> | undefined;
  /**
   * Bu cihazın son duyurduğu (mektuplarında ve tablosunda söylediği) okunan kutular, diskten; yoksa undefined (ilk açılış ya da
   * önceki sürüm). Açılışta küme bundan farklıysa yeniden giren kutu o kutudan duyurulur (POSTA_VE_BULUT.md 3.12 › Okunan kutular).
   */
  announcedBoxes?(): Promise<unknown>;
  saveAnnouncedBoxes?(boxes: CloudKind[]): Promise<void>;
  /**
   * Geliş sırası sayacı (sync/arrival.ts): bildiklerinden önce okunur (sonra okunsaydı eş sonradan gelen sürümü de taşıyor
   * sayılırdı). Yoksa eşin sırası ölçülmez, damga sınırı geçerli kalır.
   */
  arrival?(): number | undefined;
  /** Bu cihazın hesapladığı kısa özet ve ondan önce okunan sayaç (özet halkası; arrivals.ts). */
  noteDigest?(digest: string, n: number): void;
  /** Eşin bildirdiği kısa özet bu cihazın halkasında (ya da eşin önceki özetlerinde) mı: o anki sayaç; değilse undefined. */
  seenAt?(peerId: string, digest: string): number | undefined;
  /** Kayıtların sürümü ve geliş sırası (kasa açıksa motordan, kilitliyse depodan): önceki sürümün bütün listeli durum mektubu için. */
  arrivals?(): Promise<RecordArrival[]>;
  /** Eşe giden mektubun geçişli bilgisi (seen.ts deriveSeen); yoksa undefined (mektup bugünkü biçimde gider). */
  seenFor?(peerId: string): SeenClaim[] | undefined;
  /** Bilgisi bu eşin kendisinden gelen cihazlar (geçişli sırasının aracısı o): tabloyla ona geri yazılmaz (seen.ts tellParts). */
  echoOf?(peerId: string): ReadonlySet<string>;
  /**
   * Eşe giden gelen kutusu olguları (seen.ts inboxFacts; POSTA_VE_BULUT.md 3.8 › Gelen kutusu, geçişli): bu cihazın kilitli
   * eşlerin gelen kutusuna bıraktığı, henüz açılmayan kayıtlar ve başkalarından duyduğu aynısı. Yoksa undefined (alan yazılmaz).
   */
  inboxFor?(peerId: string): InboxTable | undefined;
  /**
   * Eşin mektubundaki ya da tablosundaki gelen kutusu olguları (listede olmayanlar, bu cihaz ve gönderenin kendisi çıkarıldı).
   * Yalnız göstergeler.
   */
  onInbox?(sender: string, inbox: InboxReport): Promise<void>;
  /** Ayrılış mektubunun introduced'ı: bu cihazı ekleyen mektup bu eşlerin gelen ya da bulut kutusunda (onlar bu cihazı tanıyacak). */
  onIntroduced?(peerIds: string[]): Promise<void>;
  /**
   * Onarımın girdisi (Z1; repair.ts): eşin doğrudan sırası ya da damga sınırı, kayıt sürümleri ve cihaz listesi işlemleri
   * geliş sıraları ve kaynaklarıyla. Kasa açıkken; yoksa onarım yok.
   */
  repairInput?(peerId: string): Promise<Pick<RepairInput, 'seq' | 'through' | 'versions' | 'ops'> | undefined>;
  /** Eşle özetlerin tutmadığı ilk an ve bütün listenin en son yollandığı an (PeerSyncInfo.diffAt, fullAt). */
  diffInfo?(peerId: string): Pick<PeerSyncInfo, 'diffAt' | 'fullAt'> | undefined;
  /** Mektupla gelen geçişli bilgi (mektup uygulandıktan sonra; listede olmayanlar motorca çıkarıldı). */
  onSeen?(sender: string, claims: SeenClaim[]): Promise<void>;
  onChange(): void;
  /**
   * Bulut mektupları reddediyor (depolama dolu, hesap yok) ya da artık reddetmiyor (undefined). Gönderim ya da kutuya
   * bakış geçince kalkar; depolama dolu uyarısı bırakılacak mektup kalmayınca da kalkar (okumayı engellemez).
   */
  onCloudIssue?(kind: CloudKind, issue: CloudIssue | undefined): void;
  now?: () => number;
  /** Tur aralığı (varsayılan yarım dakika). Testler kısaltır, saati `now` ile ilerletir. */
  tickMs?: number;
  /** Acil olmayan bilginin bulut aralığı (varsayılan tellQueue.ts LAZY_MS); testler kısaltır (toplama süresi de en çok bu kadar). */
  lazyMs?: number;
  /** Cihazın bu cihazda bilinen sırası (doğrudan ya da geçişli; seen.reachSeqOf): borç, aktarılanı kapsayınca kapanır. */
  knownSeq?(deviceId: string): number | undefined;
  /** Kullanıcının son etkinliği (dokunuş, tuş, kilit açma): Drive kutusuna bakma aralığı buna göre kısalır. */
  userActiveAt?(): number;
  /** Uygulama kullanıcının önünde mi: yakındaki eşlere yoklama (probeNearby) yalnız öndeyken. Verilmezse yoklama yok. */
  foreground?(): boolean;
}

/** Posta alışverişinin sonucu: kısa özetler aynı mı, eşin kasası açık mı (öğrenilemediyse undefined). */
interface PostOutcome {
  same: boolean;
  unlocked?: boolean;
}

/** Bildiklerdeki en yeni kaydın HLC'si (ulaşılan HLC: kısa özetler aynıysa kayıtların hepsi buna kadar). */
function latestOf(knowledge: Knowledge): string | undefined {
  let latest: string | undefined;
  for (const [, hlc] of knowledge.records) {
    if (latest === undefined || HybridLogicalClock.compare(hlc, latest) > 0) latest = hlc;
  }
  return latest;
}

/**
 * Mektup bir daha denense de açılmaz: zarf bozuk ya da bu cihaza değil, gönderen listede değil, içerik beklenen yapıda değil
 * (inceleme bulgusu S15). Gerisi geçicidir (imza doğrulayıcısı çalışmadı, 3.14; kasa kilitlendi, S11; depo yazılamadı):
 * mektup yerinde kalır, sonra yeniden denenir. Önceden her hata mektubu alınmış saydırıyordu: gönderen onu bir daha
 * göndermiyordu.
 */
function isPermanent(error: unknown): boolean {
  return error instanceof EnvelopeError || error instanceof UntrustedDeviceError || error instanceof SyncProtocolError;
}

/** Kasası açık cihazın açık daveti: QR'ı gösteriyor ya da ters yönde yeni cihazın QR'ını okudu. */
export interface InviteHandlers {
  /** İstek geldi: kullanıcıya güvenlik kodunu (oturumun hesapladığı) gösterip onay ister. */
  decide(joiner: DevicePublicInfo, code: string): Promise<boolean>;
  /**
   * Ters yön: güvenlik kodu artık gösterilebilir: klasik eşleşmede selam gelince (inceleme bulgusu H19), taahhütlü
   * eşleşmede yeni cihaz değerini açınca (3.14).
   */
  greeted?(joiner: DevicePublicInfo, code: string): void;
}

interface Invite extends InviteHandlers {
  session: PairingSession;
}

/**
 * Ağ işlerinin zamanlaması: kendini gizli keşif ilanıyla duyurur, aynı ağdaki eşleri tanır, onlarla eşitler.
 * Kasa kilitliyken de çalışır: ilan ve tanıma ağ sırlarındaki anahtarlarla yapılır, mektuplar posta çerçevesiyle alınıp
 * verilir (mimari bölüm 13). Kasa açıkken buna etkileşimli eşitleme ve mektup mühürleme eklenir. Güven kararlarının
 * hepsi çekirdekte; burada sadece kiminle ne zaman konuşulacağı.
 */
export class SyncCoordinator {
  private readonly discovery: PeerDiscovery;
  private readonly nearby = new Map<string, { endpoint: PeerEndpoint; seenAt: number }>();
  /**
   * Ulaşılamadığı ya da uzun süre duyulmadığı için yakından düşen eşlerin son adresi. İlan bir dönem boyunca değişmez,
   * eş yeniden duyulmaz: bu cihaza ulaşınca (posta isteği) aynı dönemde bu adresle geri gelir. İlanını geri çeken eş
   * (onLost) buraya girmez.
   */
  private readonly dropped = new Map<string, { endpoint: PeerEndpoint; epoch: number }>();
  /** Düşen eşler aynı dönemde son adresleriyle, aralığı uzayarak yeniden denenir (peerRetry.ts; 25 Aralık 2026). */
  private readonly retries = new PeerRetries();
  /**
   * Cevap vermediği için taraması yenilenen adresler (eş → adres; staleAddress). Aynı adres için bir kez, eşe yeniden ulaşılana
   * dek: gerçekten susan eş (uyuyan tablet) taramayı durmadan yenilemesin.
   */
  private readonly rescanned = new Map<string, string>();
  /**
   * Tanınmakta olan ilanlar (adres → son bildirilen ilan; onFound). Tanıma (keşif anahtarlarıyla çözmek) sürerken ilan
   * kaybolursa (onLost) ya da yerine yenisi gelirse geç biten tanıma eşi yakına koymaz: koysaydı ağdan çıkan eş yakında kalır,
   * ilk denemede aynı adresle düşenlere girerdi; aynı ilan yeniden bildirilince yok sayıldığı için döndüğünde de geri gelmezdi
   * (27 Aralık 2026, yük altında `VaultApp.seen.test.ts`).
   */
  private readonly identifying = new Map<string, PeerEndpoint>();
  /** Bu cihazın başlattığı konuşmalar: aynı eşle tek konuşma; kartın "Eşitleniyor…"su eş cevap verince (peerTalks.ts). */
  private readonly talks = new PeerTalks();
  private readonly now: () => number;
  private secrets: NetworkSecrets;
  private vault?: UnlockedVault;
  private stopWatching?: () => void;
  private sealing: Promise<void> = Promise.resolve();
  /**
   * Gelen kutusunun açılışı (openInbox) sırayla; yerel ağdaki konuşma sürmekte olanı bekler (syncWith). Kasa açılınca kilitliyken
   * gelen tablo bekleyen tabloyu hemen yollatıyordu (talkTable): konuşma gelen kutusu birleşmeden başlayınca özetler tutmuyor,
   * gereksiz etkileşimli tur açılıyordu (değişiklik beklemeden gidince görüldü, syncLoad.test.ts; 26 Aralık 2026).
   */
  private inboxWork: Promise<void> = Promise.resolve();
  /**
   * İşlenip gelen kutusundan çıkan, "alındı" diye işaretli bulut kopyası henüz silinmeyen mektuplar (bulut başına; POSTA_VE_BULUT.md
   * 3.12 › Alındı işareti): kutuya bakış onları yeniden indirmez, sonraki bulut turu silmeyi yeniden dener.
   */
  private readonly heldDone = new Map<CloudKind, Set<string>>();
  /** Kasa açıldıktan sonra listede olmayan alıcıların işaretli mektuplarını silen bulutlar (clearUnlisted; açılışta bir kez). */
  private readonly unlistedCleared = new Set<CloudKind>();
  private invite?: Invite;
  private stopBrowsing?: () => void;
  private tickTimer?: ReturnType<typeof setInterval>;
  /**
   * Aynı ağda hemen konuşma (talkSoon): bu cihazın değişikliği (deliverDue: bütün yakın eşler, sonra bulut), aktarılan mektup
   * (relayDue) ve bekleyen tablo (tableDue) aynı sıfır beklemeli zamanlayıcıyla başlar; aynı olay turunda gelenler birleşir.
   */
  private talkTimer?: ReturnType<typeof setTimeout>;
  private deliverDue = false;
  private epoch = -1;
  /** Eşle yerel ağda son konuşma (bu cihazın ya da eşin isteği): güvenlik yoklaması buna göre. */
  private readonly lastContact = new Map<string, number>();
  /**
   * Eşle son başarılı yerel ağ alışverişi: eşin cevap verdiği istek ya da ondan gelen doğrulanmış istek (yoklama dahil; ilan
   * sayılmaz) ve "ayrılıyorum" diyen eşler (liveTracker.ts). isConnected buna göre (LIVE_MS).
   */
  private readonly live = new LiveTracker(() => this.now());
  private readonly liveAt = this.live.at;
  /**
   * Bu cihaz eşlerine "ayrılıyorum" dedi (announceAway): öne dönünce kasa kilitli olsa da bir kez yoklanır, eşler bu cihazın
   * döndüğünü öğrensin (onu yoklamazlar).
   */
  private awayAnnounced = false;
  /**
   * Arayüzün en son çizdiği bağlı eşler (connectedForView; bildirilip henüz çizilmeyenler de): bağlantı bundan farklıysa arayüz
   * yenilenir (refreshLive). Çizilenden tutulur, bildirilenden değil: arka planda çizim yok, öne gelince çizilen ölçüye göre.
   */
  private shownLive = new Set<string>();
  /** Yoklaması süren eşler: cevap gecikirse (arka plandaki telefon) aynı eşe ikinci yoklama atılmaz. */
  private readonly probing = new Set<string>();
  /** Eşin saat farkı (ms, pozitif: eş ileride), posta cevabındaki saatinden ölçülür (yalnız gösterim; S15). */
  private readonly clockOffsets = new Map<string, number>();
  /** Eşten gelip cevaplanan posta isteklerinin kimlikleri, eklenme sırasıyla (REMEMBERED_REQUESTS; S22). */
  private readonly answeredRequests = new Map<string, Set<string>>();
  /** Eşin durum mektubundaki kısa özet bizimkiyle tutmadı: eşten yeni değişiklik gelince yeniden karşılaştırılır. */
  private readonly peerDigests = new Map<string, { digest: string; via?: Route }>();
  /**
   * Söyleme kuyruğu ve borçlar (tellQueue.ts; POSTA_VE_BULUT.md 3.8 › Söyleme kuyruğu): tek zamanlayıcı en erken zamana, turda
   * yedek bakış; zamanlayıcı varken gelen iş yutulmaz (26 Aralık 2026'nın yutulan zamanlayıcı hatası). Ateşleme sırayla
   * (telling); kasa kilitliyken girdiler bekler.
   */
  private readonly tells: TellQueue;
  private tellTimer?: ReturnType<typeof setTimeout>;
  private telling: Promise<void> = Promise.resolve();
  /** Bilgi değişti: bakış sıfır beklemeyle, aynı olay turundaki değişiklikler tek bakışta (scanSoon). */
  private scanTimer?: ReturnType<typeof setTimeout>;
  /**
   * Eşe en son söylenen bilginin izi (tellKey; tablo, durum mektubu ya da güncelleme mektubunun tablosu), cihaz başına parçaları
   * ve anı. Tek iz: söylenmiş mi, tablo yeniden yazılsın mı (TABLE_REFRESH_MS), hangi cihazın bilgisi değişti (borç). Diskte
   * kısa izi (PeerSyncInfo.seenKey): uygulama yeniden açılınca aynısı gitmez. İz bilgi gidince yazılır (markTold): istek eşe
   * ulaşınca, mektup giden kutusuna ya da buluta girince. frame: tabloyla (çerçeve) söylendi; yalnız o tablonun yeniden yazılmasını
   * bekletir (mektupla söylenen bilgiyi tablo yine taşır: tablo konuşan eş dönünce durum mektubu atılır, noteTable).
   */
  private readonly told = new Map<string, { key: string; parts: ReadonlyMap<string, string>; at: number; frame: boolean }>();
  /** Eş başına onarımın durumu (Z1): son bakış (bulutta sıklık sınırı), son gönderim ve ilerlemeyince bekleme. */
  private readonly repairs = new Map<string, RepairState>();
  /** Bulutta yeni olduğu için bekletilen adayı olan eşler: tıkta, at gelince yeniden onarılır (settle siler). */
  private readonly repairDue = new Map<string, { kind: CloudKind; at: number }>();
  /**
   * Ulaştı bilgisi aynı ağdan, kısa yoklamayla gidecek eşler (yoklamanın yolu bilinmez). Yoklama eşe ulaşınca düşer;
   * ulaşamazsa (eş haber vermeden ağdan çıktı) bilgi buluttan, durum mektubuyla gider.
   */
  private readonly lanConfirms = new Map<string, CloudKind | undefined>();
  private readonly lastCloudFetch = new Map<CloudKind, number>();
  private readonly lastTakenCheck = new Map<CloudKind, number>();
  /** Mektubu alınan gönderen kendi kutusuna bu ana kadar sık bakar (STATUS_WATCH_MS). */
  private readonly statusWatch = new Map<CloudKind, number>();
  /** Son eşitleme etkinliği: yerel değişiklik, gelen mektup, zorlanan bakış (açılış, öne gelme, bildirim). */
  private activityAt = 0;
  private cloudRunning = false;
  /** Kontrol sürerken yeni istek geldi (ör. iCloud bildirimi): bitince bir tur daha atılır, kaçırılmaz. */
  private cloudAgain?: { fetch: boolean };
  /** Bulut → abone olunan cihaz ve an. */
  private readonly subscribed = new Map<CloudKind, { selfId: string; at: number }>();
  private readonly cloudIssues = new Map<CloudKind, CloudIssue>();
  /**
   * Bilgi tablosu (POSTA_VE_BULUT.md 3.8 › Geçişli bilgi): tabloyu hemen bekleyen yakın eşler (acil söyleme; konuşma isteğin
   * tablosunu taşır) ve tablo konuşan eşler (çerçevesinde okunan kutular olan: bu sürüm ve sonrası; yakındaysa bilgi onlara durum
   * mektubuyla gitmez). Kilitliyken gelen eşin geçişli bilgisi kasa açılınca işlenir (lockedTables).
   */
  private readonly tableDue = new Set<string>();
  private readonly tablePeers = new Set<string>();
  private readonly lockedTables = new Map<string, { seen?: SeenClaim[]; inbox?: InboxReport }>();
  /** Bu oturumda beliren okur işaretlerinin anı (`tür:cihaz`; cloudReaders): eşin söylediği okunan kutulardan yeniyse geçerli. */
  private readonly markerAt = new Map<string, number>();
  /**
   * Eşin okunan kutularını en son söylediği an (aynı söyleyiş de; noteBoxes): bu cihazın saatiyle varış (boxesHeardAt) ve
   * eşin kendi saatiyle mühürlendiği an (boxesSaidAt; mektubun ve cevap çerçevesinin anı). İki saat karşılaştırılmaz.
   */
  private readonly boxesHeardAt = new Map<string, number>();
  private readonly boxesSaidAt = new Map<string, number>();
  /** Eşin kabul edilen son söyleyişinin sırası: okur işaretine bakarken daha yenisi gelirse eskisi yazılmaz (noteBoxes). */
  private readonly boxesGen = new Map<string, number>();
  /**
   * Bu cihazın son duyurduğu okunan kutular (diskte; announcedBoxes) ve açılıştaki ilk bulut turunun bittiği (boxesSettled: hesap
   * sorunları öğrenildi, küme artık güvenilir). Açılışta küme son duyurulandan farklıysa yeniden giren kutu duyurulur
   * (reconcileBoxes).
   */
  private announced?: CloudKind[];
  /** Son duyurulan küme diskten okundu (announced yoksa diskte de yoktu): ağ başlayınca ya da kasa açılınca okunur. */
  private announcedLoaded = false;
  private announcedLoad?: Promise<void>;
  private boxesSettled = false;
  /** Bildirilen bulut sorunlarının sayacı: sorundan önce başlamış başarılı istek sorunu kaldırmasın (gidip gelmesin). */
  private issueCount = 0;
  /**
   * Hemen konuşulacak aynı ağdaki eşler (relaySoon, deliverSoon): aktarılan mektup ya da bu cihazın değişikliği o eşle konuşma
   * sürerken yazıldı. Eşitleme turunu (TICK_MS) beklemez; konuşma sürüyorsa bitince bir kez daha konuşulur (o konuşmadan sonra
   * yazılmış olabilir), arada gelen bütün değişiklikler o tek takip konuşmasında gider.
   */
  private readonly relayDue = new Set<string>();
  /** Bu cihazın en son söylediği okunan kutular (boxesChanged): değişince yakın eşlere hemen söylenir. */
  private boxesKey?: string;
  /** Açık olup hesabı reddettiği için okunmayan kutular (izin düştü): izin dönünce duyurulur (boxesChanged). */
  private withheld = new Set<CloudKind>();
  /**
   * Bu cihazın önceden okuduğu kutular (bu oturumda okunan ya da işareti bağlanırken zaten duran; readAgain): bırakılıp
   * yeniden okununca duyurulur (boxesChanged).
   */
  private readonly readBefore = new Set<CloudKind>();
  /** Duyurusu sürmekte olan kutular (announceNow): ikinci kez duyurulmaz, kümeye duyurusu gidince girer. */
  private readonly announcing = new Set<CloudKind>();
  /** Mektuplardan gelen okunan kutular sırayla işlenir (noteLetterBoxes). */
  private boxesWork: Promise<void> = Promise.resolve();
  /** Bulut kutusundan okuyan cihazlar (Drive'a bağlananlar kendini duyurur); okuyucusu bilinmeyen bulutta yok. */
  private readers?: { ids: Map<CloudKind, Set<string>>; at: number };
  private stopIncoming: Array<() => void> = [];
  private started = false;
  /** Kendini çıkarma sürüyor (leave): mektup aynı ağdaki eşe de beklemeden buluttan gider. */
  private leaving = false;

  constructor(
    private readonly options: SyncCoordinatorOptions,
    secrets: NetworkSecrets
  ) {
    this.now = options.now ?? Date.now;
    this.secrets = secrets;
    this.tells = new TellQueue(options.lazyMs);
    this.discovery = new PeerDiscovery(
      () => this.secrets.peers.map((peer) => ({ info: peer.info, key: peer.discovery })),
      { now: this.now }
    );
  }

  get supported(): boolean {
    return this.options.network.isSupported();
  }

  get isStarted(): boolean {
    return this.started;
  }

  /** Eşleşmiş cihaz var mı (kasa kilitliyken ağ ancak o zaman açılır). */
  get hasPeers(): boolean {
    return this.secrets.peers.length > 0;
  }

  async start(): Promise<void> {
    if (!this.supported || this.started) return;
    this.started = true;
    this.epoch = this.currentEpoch();
    await this.loadAnnounced();
    // Okunan kutuların ilk hali: sonraki değişiklik (bağlandı, izin düştü) eşlere söylenir (boxesChanged)
    this.boxesChanged();
    await this.options.network.serve(await this.advertisement(), (message) => this.handle(message));
    this.stopBrowsing = await this.options.network.browse(
      (endpoint) => void this.onFound(endpoint),
      (address) => this.onLost(address)
    );
    this.tickTimer = setInterval(() => void this.tick(), this.options.tickMs ?? TICK_MS);
    this.stopIncoming = this.options.clouds.map((cloud) => cloud.onIncoming(() => void this.pumpCloud(true)));
    // İlk tur hesap sorunlarını öğrenir: okunan kutular ondan sonra son duyurulanla karşılaştırılır
    void this.pumpCloud(true)
      .catch((error: unknown) => debugLog('ilk bulut turu düştü', error))
      .then(() => {
        this.boxesSettled = true;
        return this.reconcileBoxes();
      })
      .catch((error: unknown) => debugLog('okunan kutular yerleşemedi', error));
  }

  async stop(): Promise<void> {
    if (!this.started) return;
    this.started = false;
    clearInterval(this.tickTimer);
    clearTimeout(this.talkTimer);
    this.talkTimer = undefined;
    this.deliverDue = false;
    this.tableDue.clear();
    this.relayDue.clear();
    clearTimeout(this.tellTimer);
    this.tellTimer = undefined;
    clearTimeout(this.scanTimer);
    this.scanTimer = undefined;
    this.stopBrowsing?.();
    this.stopBrowsing = undefined;
    this.stopIncoming.forEach((stopListening) => stopListening());
    this.stopIncoming = [];
    this.invite = undefined;
    this.nearby.clear();
    this.dropped.clear();
    this.retries.clear();
    this.rescanned.clear();
    this.identifying.clear();
    this.lastContact.clear();
    this.live.clear();
    this.awayAnnounced = false;
    this.shownLive.clear();
    if (this.supported) await this.options.network.stop();
  }

  /**
   * Bilgisayar uykudan uyandı (inceleme bulgusu S3): uykuda ağ gider, yakındaki eşler süresi dolunca düşer ve yalnız yeni
   * bir "bulundu" olayıyla ya da eşin isteğiyle geri gelirdi. Keşif dönemine göre ilan yenilenir, süresi dolan eşler düşer;
   * tarama yeniden kurulur (ağ katmanı bildiği eşleri yeniden bildirir, bekleyen mektup gider) ve bulut kutusuna bakılır.
   * Kasa kilitliyken de çalışır. Ağ katmanı da kendini yeniler (masaüstünün ana süreci, DesktopNetwork.wake). Düşen eşlerin
   * yeniden deneme aralıkları uykudan öncesinin: sıfırlanır, eşler son adresleriyle hemen denenir (yeniden bildirilen aynı
   * ilan onları geri getirmez; onFound).
   */
  async wake(): Promise<void> {
    if (!this.started) return;
    this.activityAt = this.now();
    this.retries.clear();
    await this.tick();
    if (!this.started) return;
    await this.rescan();
    await this.pumpCloud(true);
  }

  /** Tarama yeniden kurulur: ağ katmanı gördüğü ilanları yeniden bildirir (onFound; adresi değişen eşin yeni adresi de). */
  private async rescan(): Promise<void> {
    if (!this.started) return;
    this.stopBrowsing?.();
    this.stopBrowsing = undefined;
    const stop = await this.options.network.browse(
      (endpoint) => void this.onFound(endpoint),
      (address) => this.onLost(address)
    );
    if (this.started && !this.stopBrowsing) this.stopBrowsing = stop;
    else stop();
  }

  /**
   * Eşin bilinen adresi cevap vermedi (yoklama) ya da bu cihazın ulaşamadığı eş kendisi ulaştı: eş başka bir adreste olabilir.
   * Canlı deneme, 27 Aralık 2026: iPhone'un Wi-Fi'ı kapalıyken Mac'in uygulaması yeniden kuruldu (yeni port, yeni örnek adı);
   * iPhone eski adreste kaldı, yoklamaları sessizce düştü, Mac'in istekleri eski kaydı taze tuttu (markSeen), Mac öne gelip
   * yoklayana dek kart "Eşitlendi" olmadı. Tarama yenilenir; ağ katmanı yeni adresi bildirir, onFound eskisinin yerine koyar.
   * Aynı adres için eşe yeniden ulaşılana dek bir kez (rescanned).
   */
  private staleAddress(peerId: string, endpoint: PeerEndpoint): void {
    if (this.rescanned.get(peerId) === endpoint.address) return;
    this.rescanned.set(peerId, endpoint.address);
    debugLog('eşin adresi cevap vermedi, tarama yenileniyor', shortId(peerId), endpointKind(endpoint.address));
    void this.rescan().catch((error: unknown) => debugLog('tarama yenilenemedi', error));
  }

  /** Kasa açıldı: değişiklikler eşlere mühürlenip giden kutusuna konur, etkileşimli eşitleme mümkün olur. */
  attach(vault: UnlockedVault): void {
    this.stopWatching?.();
    this.vault = vault;
    this.unlistedCleared.clear();
    vault.engine.setBoxes(this.ownBoxes());
    this.stopWatching = vault.engine.onChange((change) => this.queueLetters(vault, change));
    // Kilitliyken aynı ağda gelen geçişli bilgi
    const locked = Array.from(this.lockedTables);
    this.lockedTables.clear();
    for (const [peerId, table] of locked) {
      void (async () => {
        if (table.seen) await this.noteTableSeen(peerId, table.seen);
        if (table.inbox) await this.noteTableInbox(peerId, table.inbox);
      })();
    }
    // Kilitliyken bekleyen söylemeler (ulaştı bilgisi) artık mühürlenebilir
    this.scheduleTells();
    // Kilitliyken buluta gelen mektuplar artık hemen açılabilir
    void this.pumpCloud(true);
    // Kilitliyken (açılışta ya da izin geri gelince) değişen okunan kutular artık duyurulabilir
    void this.loadAnnounced().then(() => this.reconcileBoxes());
  }

  /** Son duyurulan kümeyi diskten bir kez okur (ağ başlamasa da kasa açılınca; noteBoxesTold ancak ondan sonra yazar). */
  private loadAnnounced(): Promise<void> {
    this.announcedLoad ??= (async () => {
      const stored = await this.options.announcedBoxes?.().catch(() => undefined);
      if (Array.isArray(stored)) this.announced ??= knownBoxes(stored);
      this.announcedLoaded = true;
    })();
    return this.announcedLoad;
  }

  /**
   * Kasa kilitlendi: gelen mektup artık gelen kutusuna gider, tur başlamaz; motor kapanır, sürmekte olan işi biter
   * (inceleme bulgusu S11). O işin getirdiği değişiklik de mühürlenir, sonra anahtarlar bırakılır. Ağ kilitli kipte sürer.
   * Bu sürerken kasa yeniden açılırsa yeni kasanın izlenmesi durmaz: durdurulan, bu kasanınkidir.
   */
  async detach(): Promise<void> {
    const vault = this.vault;
    const stopWatching = this.stopWatching;
    this.vault = undefined;
    this.stopWatching = undefined;
    this.invite = undefined;
    await vault?.engine.close();
    stopWatching?.();
    await this.sealing;
  }

  /** Cihaz listesi değişti: yeni eşin anahtarları gelir, çıkarılan eş artık tanınmaz. */
  async updateSecrets(secrets: NetworkSecrets): Promise<void> {
    this.secrets = secrets;
    const trusted = new Set(secrets.peers.map((peer) => peer.info.deviceId));
    for (const peerId of Array.from(this.nearby.keys())) {
      if (!trusted.has(peerId)) this.nearby.delete(peerId);
    }
    for (const peerId of Array.from(this.dropped.keys())) {
      if (!trusted.has(peerId)) this.retries.forget(peerId);
    }
    for (const map of [this.dropped, this.rescanned, this.lastContact, this.peerDigests, this.repairDue, this.told, this.lanConfirms, this.clockOffsets]) {
      for (const peerId of Array.from(map.keys())) {
        if (!trusted.has(peerId)) map.delete(peerId);
      }
    }
    this.live.keepOnly(trusted);
    this.tells.keepOnly(trusted);
    await this.refreshAdvertisement();
  }

  isNearby(deviceId: string): boolean {
    return this.nearby.has(deviceId);
  }

  /**
   * Eş şu an doğrudan bağlı: yakında ve son LIVE_MS içinde yerel ağda cevap verdi ya da bu cihaza ulaştı (liveAt). Değişiklik ona
   * anında gider. Arka plana geçip cevap vermeyen telefon ilanı duyuldukça yakında kalır, bağlı sayılmaz; "ayrılıyorum" diyen
   * telefon hemen düşer (liveTracker.ts).
   */
  isConnected(deviceId: string): boolean {
    return this.nearby.has(deviceId) && this.live.isLive(deviceId);
  }

  /**
   * Arayüzün çizdiği bağlantı (DeviceView.connected): isConnected, çizilen olarak da tutulur (shownLive). Arka planda değişen
   * bağlantı bildirilmez; çizilenden tutulmasaydı öne gelince çizilen "bağlı değil"den sonra gelen bağlantı, önceden bildirilmiş
   * sayılıp hiç çizilmezdi (connected.test.ts, iki cihaz; 26 Aralık 2026).
   */
  connectedForView(deviceId: string): boolean {
    const connected = this.isConnected(deviceId);
    if (connected) this.shownLive.add(deviceId);
    else this.shownLive.delete(deviceId);
    return connected;
  }

  /** Eşle konuşma sürüyor ve eş bu konuşmada cevap verdi (kartın ve şeridin "Eşitleniyor…"su; peerTalks.ts). */
  isSyncing(deviceId: string): boolean {
    return this.talks.talking(deviceId);
  }

  /**
   * Eşin saatinin bu cihazınkinden farkı (ms, pozitif: eş ileride): yerel ağdaki son posta alışverişinin cevabından, kasa
   * kilitliyken de ölçülür (inceleme bulgusu S15). Önceki sürümün eşinde yok (etkileşimli tur ölçer, motor).
   */
  clockOffsetWith(deviceId: string): number | undefined {
    return this.clockOffsets.get(deviceId);
  }

  /**
   * Yerel değişiklik veya cihaz listesi değişikliğinden sonra beklemeden eşitler (deliverSoon). İlan değişmez: yalnız eş listesi
   * (updateSecrets), keşif dönemi ve eşleştirme daveti değiştirir.
   */
  changed(): void {
    this.activityAt = this.now();
    this.deliverSoon();
  }

  /** Eş aynı ağda ve tablo konuşuyor (otomatik eşitleme açık): bilgi ona konuşmanın tablosuyla gider. */
  sharesTable(peerId: string): boolean {
    return this.options.autoSync() && this.nearby.has(peerId) && this.tablePeers.has(peerId);
  }

  /**
   * Eşlerin bilgisi değişti (VaultApp: eşin sırası, geçişli sırası, özetleri, gelen kutusu olguları): söylenecek olan söyleme
   * kuyruğuna girer (scan). Sıfır beklemeyle: aynı olay turundaki değişiklikler tek bakışta.
   */
  knowledgeChanged(): void {
    if (this.scanTimer) return;
    this.scanTimer = setTimeout(() => {
      this.scanTimer = undefined;
      this.scan();
    }, 0);
  }

  /**
   * Her eşe söylenecek bilginin izi son söylenenden farklıysa eş kuyruğa girer. Acil: değişen cihazlardan birine bu cihaz eşin
   * değişikliğini götürdü (borç), ya da bu cihazın kendi gözlemi (kilitli eşin gelen kutusuna bıraktığı) değişti. Söylenecek bir
   * şey yoksa (boş iz) girmez: boş bilgi değildir.
   */
  private scan(): void {
    const vault = this.vault;
    if (!vault) return;
    for (const peer of vault.engine.registry.trustedPeers()) {
      const { key, parts } = this.tellKey(peer.deviceId);
      if (key === '' || this.isTold(peer.deviceId, key)) continue;
      const urgent = this.tells.urgentFor(peer.deviceId, parts, this.told.get(peer.deviceId)?.parts, this.now());
      this.queueTell(peer.deviceId, { urgent });
    }
  }

  /** Kuyruğa ekler (zaman ve birleşme kuralı: TellQueue.add). */
  private queueTell(peerId: string, tell: { urgent?: boolean; confirm?: boolean; via?: CloudKind }): void {
    const now = this.now();
    const next = this.tells.add(peerId, tell, { now, nearby: this.sharesTable(peerId), ...(this.told.has(peerId) && { toldAt: this.told.get(peerId)?.at }) });
    this.scheduleTells();
    // Zamanı gelmiş girdi zamanlayıcı beklemeden (sıfır beklemeli zamanlayıcının içinden kurulan sıfır beklemeli zamanlayıcı bir
    // sonraki tura kalır); zamanlayıcı yine kurulu, ateşlenince bir şey bulmazsa geçer
    if (next.due <= now) void this.fireTells();
  }

  /** Tek zamanlayıcı, kuyruğun en erken zamanına (bekleyen girdi tekrar kurulur; zamanlayıcı varken iş yutulmaz). */
  private scheduleTells(): void {
    clearTimeout(this.tellTimer);
    this.tellTimer = undefined;
    const due = this.tells.nextDue();
    if (!Number.isFinite(due) || !this.vault) return;
    this.tellTimer = setTimeout(() => {
      this.tellTimer = undefined;
      void this.fireTells();
    }, Math.max(0, due - this.now()));
  }

  /** Zamanı gelen girdiler sırayla (turda da: yedek bakış). */
  private fireTells(): Promise<void> {
    const run = this.telling.then(() => this.fireNow());
    this.telling = run.catch(() => undefined);
    return run;
  }

  private async fireNow(): Promise<void> {
    const vault = this.vault;
    if (!vault) return;
    for (let entry = this.tells.takeDue(this.now()); entry && this.vault === vault; entry = this.vault === vault ? this.tells.takeDue(this.now()) : undefined) {
      const [peerId, tell] = entry;
      if (!vault.engine.registry.isTrusted(peerId)) continue;
      // Aynı ağda: konuşma (isteğin tablosu ve kısa özeti bilgiyi taşır). Konuşulamazsa ulaştı bilgisi durum mektubuyla gider
      if (this.options.autoSync() && this.nearby.has(peerId) && (tell.confirm || this.tablePeers.has(peerId))) {
        if (tell.confirm) this.lanConfirms.set(peerId, tell.via ?? this.lanConfirms.get(peerId));
        this.talkTable(peerId);
        continue;
      }
      const { key } = this.tellKey(peerId);
      const fresh = key !== '' && !this.isTold(peerId, key);
      if (!tell.confirm && !fresh) continue;
      let sent: 'sent' | 'none' | 'failed' = tell.confirm ? await this.sendStatus(vault, peerId, tell.via) : 'none';
      if (sent === 'none' && fresh) sent = await this.postStatusTell(vault, peerId);
      // Gidemedi: bilgi aralık sonra (ya da bir sonraki mektupla) yeniden denenir
      if (sent === 'failed') this.tells.retry(peerId, this.now(), tell);
    }
    this.scheduleTells();
  }

  /**
   * Bilginin durum mektubu giden kutusuna (postOffice.postStatus; eşe ait öncekinin yerine): yerel ağda bırakılır ya da bulut
   * kutusuna yüklenir. Eşe hiçbir yol yoksa (yakında değil, düşmedi, bulut yolu yok) yazılmaz ('none'): bir sonraki konuşma ya da
   * bilgi değişikliği taşır.
   */
  private async postStatusTell(vault: UnlockedVault, peerId: string): Promise<'sent' | 'none' | 'failed'> {
    if (!this.nearby.has(peerId) && !this.droppedNow(peerId) && this.cloudRoute(peerId) === undefined) return 'none';
    const sealing = this.sealing.then(async () => {
      if (this.vault !== vault) return false;
      const { table, told } = this.letterTable(peerId);
      const envelope = await vault.engine.sealStatus(peerId, table);
      await this.options.post.postStatus(peerId, envelope);
      told();
      return true;
    });
    this.sealing = sealing.then(() => undefined, () => undefined);
    if (!(await sealing.catch(() => false))) return 'failed';
    if (!this.nearby.has(peerId)) void this.pumpCloud();
    return 'sent';
  }

  /** Eş ağdan çıktı (konuşulmadan): bir sonraki konuşmayı bekleyen ya da tabloyu hemen bekleyen bilgi bulut kuralına geçer. */
  private dropTable(peerId: string): void {
    const waiting = this.tableDue.delete(peerId);
    if (this.tells.drop(peerId, this.now(), waiting)) this.scheduleTells();
  }

  /**
   * Eşe söylenecek bilginin izi (söyleme kuyruğu ve tablonun yeniden yazılması aynı izden): cihaz başına parçalar. Geçişli bilgide
   * yalnız üçüncü cihazlar (bu cihaz ve bilgisi eşin kendisinden gelenler hariç: yankı olmasın; seen.ts tellParts), gelen kutusu
   * olgularında bu cihazın kendi gözlemi (o:) ve başkalarından duyduğu (i:). Kasa kilitliyse boş.
   */
  private tellKey(peerId: string): { key: string; parts: Map<string, string> } {
    if (!this.vault) return { key: '', parts: new Map() };
    const inbox = this.options.inboxFor?.(peerId);
    const parts = tellParts(this.options.seenFor?.(peerId), this.options.selfId, this.options.echoOf?.(peerId), inbox?.own, inbox?.inbox);
    return { key: partsKey(parts), parts };
  }

  /** Bu iz eşe söylendi mi: bellekteki son söylenen, yoksa (uygulama yeniden açıldı) diskteki kısa izi. */
  private isTold(peerId: string, key: string): boolean {
    const told = this.told.get(peerId);
    return told ? told.key === key : this.options.readsOf?.(peerId)?.seenKey === shortHash(key);
  }

  /**
   * Bilgi eşe gitti (tablolu istek ulaştı ya da cevap verildi, durum ya da güncelleme mektubu giden kutusuna ya da buluta girdi):
   * iz, tablo kurulurken alınan haliyle güncellenir (diskte de), söyleme kuyruğundaki girdi (ulaştı değilse) düşer, aktarılanı alan
   * cihazların borcu kapanır. Gidemeyen bilgi söylenmiş sayılmaz (27 Aralık 2026 incelemesi: iz mühürlerken yazılıyordu, istek
   * ulaşmayınca tablo yarım saat, durum mektubu bir sonraki değişikliğe kadar gitmiyordu). Arada bilgi değiştiyse yeniden bakılır.
   */
  private markTold(peerId: string, frame: boolean, sent: { key: string; parts: ReadonlyMap<string, string> }): void {
    const { key, parts } = sent;
    if (key === '') return;
    const now = this.now();
    const previous = this.told.get(peerId);
    const changed = previous?.key !== key;
    this.told.set(peerId, { key, parts, at: now, frame: frame || (!changed && previous.frame) });
    this.tells.told(peerId, frame, now, (deviceId) => this.options.knownSeq?.(deviceId));
    const hash = shortHash(key);
    if (changed && this.options.readsOf?.(peerId)?.seenKey !== hash) void this.options.onSynced(peerId, { seenKey: hash }).catch(() => undefined);
    if (this.tellKey(peerId).key !== key) this.knowledgeChanged();
  }

  /** Acil söyleme aynı ağda: beklemeden konuşulur (talkSoon), tablo isteğin içinde gider. */
  private talkTable(peerId: string): void {
    this.tableDue.add(peerId);
    this.talkSoon();
  }

  /**
   * Başka cihazdan gelen değişiklik aynı ağdaki eşlere aktarıldı: mektuplar beklemeden bırakılır (talkSoon; aynı olay turunda
   * aktarılanlar tek konuşmada, konuşma sürerken aktarılanlar bitince tek takip konuşmasında). Önceden sıradaki eşitleme turunu
   * (30 sn), sonra 1,5 sn bekliyordu: A–B–C zincirinde A'nın değişikliği B'ye anında, C'ye 15–20 sn sonra ulaşıyordu (cihazlarda
   * görüldü, 26 Aralık 2026). Konuşma turun yapacağı konuşmanın aynısıdır, yalnız erkendir (ağ yükü artmaz; hepsi aynı ağdayken
   * aktarma yoktur).
   */
  private relaySoon(peerIds: readonly string[]): void {
    for (const peerId of peerIds) if (this.options.autoSync() && this.nearby.has(peerId)) this.relayDue.add(peerId);
    if (this.relayDue.size > 0) this.talkSoon();
  }

  /**
   * Bekleyen konuşmalar sıfır beklemeli zamanlayıcıyla başlar (baştan tetik; kullanıcı, 26 Aralık 2026: "bağlı görünenlerde
   * anında göndersin"): aynı olay turunda gelen değişiklikler ve aktarmalar tek konuşmada birleşir. Önceden üçü de 1,5 sn
   * bekliyordu, bu cihazın değişikliğinde her yeni değişiklik beklemeyi baştan başlatıyordu (art arda değişiklikte gecikme
   * uzuyordu). Konuşma sayısı artmaz: o eşle konuşma sürüyorsa yeni konuşma açılmaz, eş relayDue'da kalır, konuşma bitince
   * bir kez daha konuşulur (arada gelen bütün değişiklikler o konuşmada).
   */
  private talkSoon(): void {
    if (this.talkTimer) return;
    this.talkTimer = setTimeout(() => {
      this.talkTimer = undefined;
      this.talkNow();
    }, 0);
  }

  private talkNow(): void {
    const deliver = this.deliverDue;
    this.deliverDue = false;
    // Tablo bekleyen eş syncWith'te tableDue'dan çıkar; konuşma sürüyorsa o konuşmanın sonunda yeniden sıraya girer
    const peers = new Set([...this.relayDue, ...this.tableDue, ...(deliver ? this.nearby.keys() : [])]);
    const talks: Array<Promise<void>> = [];
    for (const peerId of peers) {
      if (this.talks.running(peerId)) {
        // Konuşma sürüyor: bitince bir kez daha (syncWith'in finally'si), mektup o konuşmadan sonra yazılmış olabilir
        if (deliver && this.options.autoSync()) this.relayDue.add(peerId);
        continue;
      }
      this.relayDue.delete(peerId);
      talks.push(this.syncWith(peerId, false));
    }
    if (!deliver) return;
    // Bu cihazın değişikliği: önce yerel ağ; ulaşılamayan eş yakından düşer ve mektubu hemen buluta bırakılır (düşen eşi
    // denemek buluta bırakmayı geciktirmesin: yeniden deneme zamanı gelince denenir)
    void Promise.all(talks).then(() => this.pumpCloud());
  }

  /**
   * Bu cihazın okuduğu bulut kutuları (POSTA_VE_BULUT.md 3.12 › Okunan kutular): açık olan ve hesabı reddetmeyen kutular
   * (Drive izni düştü ya da bağlantı kesildi: Drive yok; depolama dolu okumayı engellemez).
   */
  private ownBoxes(): CloudKind[] {
    return this.activeClouds()
      .filter((cloud) => this.cloudIssues.get(cloud.kind) !== 'account')
      .map((cloud) => cloud.kind);
  }

  /**
   * Okunan kutular değiştiyse (bağlandı, bağlantı kesildi, izin düştü ya da geri geldi; ayar değişince ve her turda) mektuplara
   * yazılır, tablo konuşan yakın eşlere hemen söylenir. Yeniden okunan kutu o kutudan da duyurulur (POSTA_VE_BULUT.md 3.12 ›
   * Okunan kutular): izni geri gelen, bu oturumda önceden okunan, işareti bağlanırken zaten duran (readAgain) ve işaretsiz kutu
   * (iCloud). Eşler bu cihazı oradan okumuyor biliyor olabilir (bıraktığını söylemişti), işaret yeniden belirmez, mektuplarını
   * oraya bırakmazlardı. İlk kez bağlanan işaretli kutu (Drive) duyurulmaz: işareti yeni belirir, eşler onu okur sayar (routeFor).
   */
  boxesChanged(): void {
    const boxes = this.ownBoxes();
    const key = boxes.join(',');
    const withheld = this.withheld;
    this.withheld = new Set(this.activeClouds().map((cloud) => cloud.kind).filter((kind) => !boxes.includes(kind)));
    const previous = this.boxesKey?.split(',') ?? [];
    const again = boxes.filter((kind) => !previous.includes(kind) && (withheld.has(kind) || this.readBefore.has(kind) || !this.activeClouds().find((cloud) => cloud.kind === kind)?.readers));
    boxes.forEach((kind) => this.readBefore.add(kind));
    if (key === this.boxesKey) return;
    const first = this.boxesKey === undefined;
    this.boxesKey = key;
    this.vault?.engine.setBoxes(boxes);
    const heard = !first && this.started;
    const told = heard && this.vault ? again : [];
    // İlk kez bağlanan kutu duyurulmaz: kümeye de duyurulmuş gibi girer (ilk tur bitince reconcileBoxes onu duyurmasın)
    const quiet = first ? [] : boxes.filter((kind) => !previous.includes(kind) && !again.includes(kind));
    this.noteBoxesTold(boxes, told, quiet, heard);
    if (first || !this.started) return;
    for (const peerId of this.nearby.keys()) {
      if (this.sharesTable(peerId)) this.talkTable(peerId);
    }
    if (told.length > 0) void this.announceNow(told);
  }

  /**
   * Son duyurulan küme (açılışta, kasa açılınca ve her bulut turundan sonra karşılaştırılır; reconcileBoxes). Ağ açık, kasa açık
   * ve ilk tur bitmişse bugünkü küme yazılır (heard: değişiklik eşlere söylendi), duyurulacak kutu (told) hariç: o duyurusu
   * gidince girer (announceNow). Değilse küme yalnız küçülür (bırakılan kutu çıkar: kilitliyken de tablodan söylenmiş olabilir,
   * geri gelince yeniden duyurulmalı) ve ilk kez bağlanan kutu (quiet: duyurulmaz) girer. Açılıştaki ilk küme hesap sorunları
   * öğrenilmeden yazılmaz: yazılsaydı uygulama kapalıyken geri gelen kutu duyurulmazdı. Küme diskte yoksa bugünkü küme başlangıç
   * olur (duyuru yok). Kimse duymadıysa en çok bir fazla durum mektubu gider.
   */
  private noteBoxesTold(boxes: CloudKind[], told: CloudKind[], quiet: CloudKind[], heard: boolean): void {
    if (heard && this.vault && this.boxesSettled) {
      const next = boxes.filter((kind) => !told.includes(kind) || this.announced?.includes(kind));
      if (!sameBoxes(this.announced, next)) this.noteAnnounced(next);
      return;
    }
    const before = this.announced;
    // Küme diskte yok (ilk açılış, önceki sürüm): bugünkü küme başlangıç olur, duyuru yok; sonraki düşüş ondan çıkar
    if (!before) {
      if (this.announcedLoaded) this.noteAnnounced(boxes);
      return;
    }
    const next = boxes.filter((kind) => before.includes(kind) || quiet.includes(kind));
    if (!sameBoxes(before, next)) this.noteAnnounced(next);
  }

  private noteAnnounced(boxes: CloudKind[]): void {
    this.announced = boxes;
    void this.options.saveAnnouncedBoxes?.(boxes).catch(() => undefined);
  }

  /**
   * Okunan kutular son duyurulandan farklıysa (açılışta, kasa açılınca, her bulut turundan sonra): bırakılan kutu kümeden hemen
   * çıkar, yeniden giren kutu o kutudan duyurulur ve duyurusu gidince kümeye girer (gitmezse sonraki turda yeniden denenir).
   * Uygulama kapalıyken izin geri geldiyse eşler bu cihazı o kutudan okumuyor biliyordu (bıraktığını söylemişti), işaret yeniden
   * belirmez. Son duyurulan bilinmiyorsa (ilk açılış, önceki sürüm) duyuru yok; değişiklik yoksa da yok.
   */
  private async reconcileBoxes(): Promise<void> {
    const vault = this.vault;
    if (!this.boxesSettled || !vault || !this.started) return;
    const boxes = this.ownBoxes();
    const before = this.announced;
    if (sameBoxes(before, boxes)) return;
    if (!before) {
      this.noteAnnounced(boxes);
      return;
    }
    // Bırakılan kutu hemen çıkar; yeniden giren kutu ancak duyurusu gidince girer (announceNow)
    const kept = boxes.filter((kind) => before.includes(kind));
    if (!sameBoxes(before, kept)) this.noteAnnounced(kept);
    const again = boxes.filter((kind) => !before.includes(kind));
    if (again.length > 0) await this.announceNow(again);
  }

  /**
   * Yeniden okunan kutuyu duyurur; duyurusu bütün okuyan eşlere gidince kutu son duyurulan kümeye girer. Gitmezse girmez:
   * sonraki bulut turunda (reconcileBoxes) yeniden denenir. Duyurusu sürmekte olan kutu ikinci kez duyurulmaz.
   */
  private async announceNow(kinds: CloudKind[]): Promise<void> {
    const fresh = kinds.filter((kind) => !this.announcing.has(kind));
    if (fresh.length === 0) return;
    fresh.forEach((kind) => this.announcing.add(kind));
    try {
      const failed = await this.announceBoxes(fresh);
      const done = fresh.filter((kind) => !failed.includes(kind) && this.ownBoxes().includes(kind));
      const before = this.announced;
      if (!this.announcedLoaded || !before || done.length === 0) return;
      const next = [...before, ...done.filter((kind) => !before.includes(kind))];
      if (!sameBoxes(before, next)) this.noteAnnounced(next);
    } finally {
      fresh.forEach((kind) => this.announcing.delete(kind));
    }
  }

  /** Bu cihaz kutuyu önceden okuyordu (bağlanırken işareti zaten duruyordu): yeniden okununca duyurulur (boxesChanged). */
  readAgain(kind: CloudKind): void {
    this.readBefore.add(kind);
  }

  /**
   * Yeniden okunan kutudan, o kutudan okuyan ve aynı ağda tablo konuşmayan eşlere kısa durum mektubu (okunan kutuları taşır);
   * kasa kilitliyse sonraki mektuplar söyler.
   */
  private async announceBoxes(kinds: CloudKind[]): Promise<CloudKind[]> {
    const vault = this.vault;
    if (!vault) return kinds;
    const readers = await this.cloudReaders(true).catch((error: unknown) => {
      debugLog('okur listesi alınamadı', error);
      return undefined;
    });
    const failed: CloudKind[] = [];
    for (const kind of kinds) {
      const cloud = this.activeClouds().find((candidate) => candidate.kind === kind);
      if (!cloud) continue;
      // Okuyucusu bilinen bulutun listesi alınamadı: kime gideceği bilinmiyor, sonraki turda yeniden denenir
      if (!readers && cloud.readers) {
        failed.push(kind);
        continue;
      }
      for (const peer of vault.engine.registry.trustedPeers()) {
        const known = readers?.get(kind);
        const reads = known ? known.has(peer.deviceId) : presumedReader(cloud, peer);
        // Aynı ağda tablo konuşan eş bunu tablodan öğrendi
        if (!reads || this.sharesTable(peer.deviceId)) continue;
        if (this.vault !== vault || (await this.sendStatus(vault, peer.deviceId, kind)) === 'failed') {
          if (!failed.includes(kind)) failed.push(kind);
        }
      }
    }
    return failed;
  }

  /**
   * Bu cihazın eşe tablosu: geçişli bilgi ve gelen kutusu olguları (kasa açıksa; seen.ts) ve okunan kutular. Tablo konuşan eşe
   * tabloyla söylenmiş bilgi (söyleme izi, tellKey) TABLE_REFRESH_MS dolana kadar yeniden yazılmaz: alan yoksa eş bildiğini korur.
   * told: tablo gidince çağrılır (istekte cevap gelince, cevapta hemen); yalnız tablo konuşan eşe ve bilgi yazıldıysa. Tablosuz
   * isteğin cevabı (Android'in arka plan alıcısı cevabın tablosunu okumaz) söylenmiş sayılmaz, bilgi sonra yine gider.
   */
  private tableFor(peerId: string): { fields: { seen?: SeenClaim[]; boxes?: string[]; inbox?: InboxReport }; told?: () => void } {
    if (!this.vault) return { fields: tableFields(undefined, this.ownBoxes()) };
    // Bu cihazın kendi hali iddiaya yazılmaz: çerçevenin kısa özeti onu zaten söyler (compare). Bilgisi eşin kendisinden gelen
    // cihaz da yazılmaz: eş zaten biliyor; geri yazılsa eşin sonradan yolladığını (onarım) kendi eski sözüyle budardı
    const { selfId } = this.options;
    const echo = this.options.echoOf?.(peerId);
    const claims = limitSeen(
      this.options
        .seenFor?.(peerId)
        ?.map((claim) => withOrigin(claim.d, claim.by.filter((id) => id !== selfId && !echo?.has(id)), claim.origin))
        .filter((claim) => claim.by.length > 0)
    );
    const inbox = this.options.inboxFor?.(peerId);
    const told = this.told.get(peerId);
    const sent = this.tellKey(peerId);
    const table = this.tablePeers.has(peerId);
    if (sent.key !== '' && told?.key === sent.key && told.frame && this.now() - told.at < TABLE_REFRESH_MS && table) return { fields: tableFields(undefined, this.ownBoxes()) };
    return { fields: tableFields(claims, this.ownBoxes(), inbox?.inbox), ...(table && { told: () => this.markTold(peerId, true, sent) }) };
  }

  /** Cevabın tablosu: cevap verilince söylenmiş sayılır (read: eş tabloyu okur; tablosuz isteğin cevabı sayılmaz). */
  private replyTable(peerId: string, read: boolean): { seen?: SeenClaim[]; boxes?: string[]; inbox?: InboxReport } {
    const { fields, told } = this.tableFor(peerId);
    if (read) told?.();
    return fields;
  }

  /**
   * Mektubun tablosu: geçişli bilgi, gelen kutularında bekleyenler ve zinciri (verilmeyen alan yazılmaz). Mektup bilgiyi eşe
   * söyler: mektup giden kutusuna ya da buluta girince told çağrılır (söyleme izi), o eşe aynı bilgi ayrıca gitmez.
   */
  private letterTable(peerId: string): { table: { seen?: SeenClaim[]; inbox?: InboxReport }; told: () => void } {
    const claims = this.options.seenFor?.(peerId);
    const inbox = this.options.inboxFor?.(peerId)?.inbox;
    const sent = this.tellKey(peerId);
    return { table: { ...(claims && { seen: claims }), ...(inbox && { inbox }) }, told: () => this.markTold(peerId, false, sent) };
  }

  /**
   * Eşin posta çerçevesindeki tablosu: çerçeve iki eşin posta anahtarıyla doğrulandı, tablo onundur. Okunan kutular eşin
   * kendisi hakkındadır (kilitliyken de yazılır); geçişli bilgi kasa açıkken, bu cihaz ve listede olmayanlar çıkarılarak
   * mektuptaki gibi işlenir (seen.ts). answering: eşin isteği, cevap bekliyor: okunan kutuların işlenmesi (söyleyiş değiştiyse
   * okur işaretine bakmak bir bulut listesidir) cevabı bekletmez, arkada sürer (sırayı ve eskiyen bakışı boxesGen tutar).
   */
  private async noteTable(
    peerId: string,
    table: { seen?: SeenClaim[]; boxes?: string[]; inbox?: InboxReport; at?: number },
    answering = false
  ): Promise<void> {
    if (table.boxes === undefined) return;
    this.tablePeers.add(peerId);
    // Eş tablo konuşuyor: geçişli bilgisi bu konuşmada (istek ya da cevap) bu cihazın tablosuyla gider, bekleyen durum mektubu
    // gereksiz (cevap kaybolsa da sonraki konuşma yeni tabloyu taşır)
    await this.options.post.dropStatus(peerId).catch(() => undefined);
    // Çerçevenin (istek ya da cevap) anı eşin saatiyle: eşin mektuplarıyla sıralanır. Önceki sürümün isteğinde an yok
    const boxes = this.noteBoxes(peerId, table.boxes, table.at);
    if (answering) void boxes.catch(() => undefined);
    else await boxes;
    if (!table.seen && !table.inbox) return;
    // Kasa kilitli: eşin geçişli bilgisi kasa açılınca işlenir (eş aynı iddiaları TABLE_REFRESH_MS dolana kadar yeniden yazmaz).
    // Gelen kutusu olguları yalnız büyür: kilitliyken gelenler birleşir
    if (!this.vault) {
      const previous = this.lockedTables.get(peerId);
      const inbox = table.inbox && previous?.inbox ? { ...previous.inbox, ...table.inbox } : (table.inbox ?? previous?.inbox);
      this.lockedTables.set(peerId, { seen: table.seen ?? previous?.seen, ...(inbox && { inbox }) });
      return;
    }
    if (table.seen) await this.noteTableSeen(peerId, table.seen);
    if (table.inbox) await this.noteTableInbox(peerId, table.inbox);
  }

  /** Tablonun gelen kutusu olguları mektuptaki gibi: bu cihaz, eşin kendisi ve listede olmayanlar çıkar (table.ts listedInbox). */
  private async noteTableInbox(peerId: string, report: InboxReport): Promise<void> {
    const vault = this.vault;
    if (!vault || !vault.engine.registry.isTrusted(peerId)) return;
    const { registry } = vault.engine;
    const inbox = listedInbox(report, this.options.selfId, (id) => registry.isTrusted(id), peerId);
    if (inbox) await this.options.onInbox?.(peerId, inbox).catch(() => undefined);
  }

  /**
   * Tablonun geçişli bilgisi mektuptaki gibi: bu cihaz ve listede olmayanlar çıkar, listede olmayan kaynak düşer, boş kalan girdi
   * düşer (table.ts listedSeen).
   */
  private async noteTableSeen(peerId: string, claims: SeenClaim[]): Promise<void> {
    const vault = this.vault;
    if (!vault || !vault.engine.registry.isTrusted(peerId)) return;
    const { registry } = vault.engine;
    const seen = listedSeen(claims, this.options.selfId, (id) => registry.isTrusted(id));
    if (seen) await this.options.onSeen?.(peerId, seen).catch(() => undefined);
  }

  /** Giden kutusundakiler beklemeden aynı ağdaki eşlere, sonra bulut kutularına (talkSoon). */
  private deliverSoon(): void {
    this.deliverDue = true;
    this.talkSoon();
  }

  /** Bulutların listesi değişti (Drive'a bağlanıldı ya da bağlantı kesildi): okuyucular yeniden öğrenilir. */
  cloudsChanged(): void {
    this.readers = undefined;
    void this.pumpCloud(true);
  }

  /** Listeden çıkarılan cihaz: okur işareti ve kutusu silinir (Drive; mektupları her gönderen kendisi de siler). */
  async forget(deviceId: string): Promise<void> {
    for (const cloud of this.activeClouds()) {
      await cloud.clear?.(deviceId).catch(() => undefined);
    }
    this.readers = undefined;
  }

  /**
   * Kendini çıkarma (KASA_VE_ANAHTARLAR.md 3.16): cihazın ayrılış mektupları (SyncEngine.sealLeave) giden kutusuna girer
   * ve var olan yollarla hemen gönderilir: aynı ağdaki eşe doğrudan, bulut kutusundan okuyana oraya (aynı ağda olsa da
   * beklemeden; ikisi birden giderse ikincisi etkisizdir). Mektup eşin gelen ya da bulut kutusuna bırakılınca ulaşmış
   * sayılır (handedOver). Hepsi ulaşana ya da waitMs dolana kadar beklenir; ağ açık değilse (desteklenmiyor ya da
   * başlamadı) beklenmez. Bu arada yakına gelen eşe de gider: kesilen alışveriş ve yükleme aralıkla yeniden denenir; bu
   * dönemde düşen eş de son adresiyle denenir ve denenebildikçe ulaşılamaz sayılmaz. Dönen:
   * mektubu bırakılamayan eşler. Kasa önce bırakılmalı (detach): ayrılış bu cihazda uygulanmadığı için etkileşimli tur
   * onu geri getirirdi; eşten gelen mektup gelen kutusuna girer, kasayla silinir. `strangers`: kalanlar bu cihazı henüz
   * tanımıyor (takılan yeni cihaz; introductions.strandedStatus): yerel ağda kabul etmezler, yalnız bulut kutusuna bırakma
   * beklenir; bulut yolu olan eş kalmayınca hemen döner.
   */
  async leave(letters: Array<{ peerId: string; envelope: SealedEnvelope }>, opId: string, waitMs: number, strangers = false): Promise<string[]> {
    const { post } = this.options;
    // Geçişli bilginin durum mektupları ayrılışın önünde gitmesin: ayrılış mektubu bilgiyi kendisi taşır (postStatus)
    await post.dropStatus().catch(() => undefined);
    await post.postMany(letters.map(({ peerId, envelope }) => ({ peerId, letter: { envelope, records: [], ops: [opId], removals: [opId] } })));
    const pending = new Map(letters.map(({ peerId, envelope }) => [peerId, envelope.epk]));
    if (!this.started) return Array.from(pending.keys());
    this.leaving = true;
    try {
      // Bu dönemde düşen eş de son adresiyle denenir (syncNearby gibi): ilanı yeniden duyulmaz
      const send = () => {
        for (const peerId of pending.keys()) void (this.droppedNow(peerId) ? this.retry(peerId, true) : this.syncWith(peerId, true));
        void this.pumpCloud();
      };
      send();
      for (let waited = 0; ; waited += LEAVE_POLL_MS) {
        for (const [peerId, id] of Array.from(pending)) {
          if (await post.handedOver(peerId, id)) pending.delete(peerId);
        }
        if (pending.size === 0 || waited >= waitMs || !this.started) break;
        // Bir eşe ulaşıldıysa o, ayrılışı diğerlerine aktarır: kalanlara şu an hiçbir yol yoksa beklemek bir şey kazandırmaz
        // (1 Aralık 2026: Windows'ta uyuyan telefon ve tablet için ~20 sn beklendi). Hiçbirine ulaşılmadıysa süre dolar.
        const unreachable = (peerId: string) =>
          (strangers || (!this.nearby.has(peerId) && !this.droppedNow(peerId))) && this.cloudRoute(peerId) === undefined;
        const hopeless = Array.from(pending.keys()).every(unreachable);
        if (hopeless && (strangers || (pending.size < letters.length && waited >= LEAVE_GRACE_MS))) break;
        await new Promise((resolve) => setTimeout(resolve, LEAVE_POLL_MS));
        if ((waited + LEAVE_POLL_MS) % LEAVE_RETRY_MS === 0) send();
      }
    } finally {
      this.leaving = false;
    }
    return Array.from(pending.keys());
  }

  /** Eşe şu an hangi bulut kutusundan ulaşılır (son bilinen okuyucularla); hiçbirinden ulaşılmıyorsa undefined. */
  cloudRoute(deviceId: string): CloudKind | undefined {
    const peer = this.secrets.peers.find((entry) => entry.info.deviceId === deviceId);
    return peer && this.routeFor(peer.info, this.readers?.ids ?? new Map())?.kind;
  }

  /**
   * Bulut kutuları: bu cihazın mektupları, yerel ağdan ulaşılamayan eşlerin kutusuna bırakılır (aynı ağdaki eşe önce
   * yerel ağ denenir, bir dakikada gitmezse bulut). Eşin kutusu: iki Apple cihazı arasında iCloud, Google Drive'dan okuyan
   * eşe Drive. Kendi kutusundakiler alınır (kasa açıksa hemen birleşir, kilitliyse gelen kutusuna) ve silinir. Kendi
   * kutusuna `fetch` true ise (bildirim, açılış, öne gelme) ya da aralık dolunca bakılır. Buluta ulaşılamazsa (giriş yok,
   * ağ yok) bir sonraki turda yeniden denenir.
   */
  async pumpCloud(fetch = false): Promise<void> {
    if (!this.started || this.activeClouds().length === 0) return;
    if (fetch) this.activityAt = this.now();
    if (this.cloudRunning) {
      this.cloudAgain = { fetch: fetch || this.cloudAgain?.fetch === true };
      return;
    }
    this.cloudRunning = true;
    try {
      await this.sealing;
      // Kutudan kaybolup alıcının hâlâ onaylamadığı mektuplar yeniden bırakılır (inceleme bulgusu H7)
      // Giden kutusu okunamazsa tur yine sürer (sonraki turda yeniden denenir): ilk tur okunan kutuları yerleştirir (start)
      const retried = await this.options.post.retryTaken().catch((error: unknown) => {
        debugLog('giden kutusu okunamadı', error);
        return 0;
      });
      if (retried > 0) this.options.onChange();
      const readers = await this.cloudReaders(fetch);
      for (const cloud of this.activeClouds()) {
        // Bir bulutun hatası diğerini durdurmaz; bir sonraki turda yeniden denenir
        await within(this.pumpOne(cloud, readers, fetch), CLOUD_PUMP_MS).catch(() => undefined);
      }
      // Gönderilemeyen okunan kutu duyurusu yeniden denenir (kutu son duyurulan kümeye girmemişti)
      if (this.boxesSettled) void this.reconcileBoxes();
    } finally {
      this.cloudRunning = false;
      const again = this.cloudAgain;
      this.cloudAgain = undefined;
      if (again) void this.pumpCloud(again.fetch);
    }
  }

  private activeClouds(): CloudPostService[] {
    return this.options.clouds.filter((cloud) => cloud.isSupported() && this.options.cloudSync(cloud.kind));
  }

  /** Eşin mektupları hangi buluttan gider: okuyucusu bilinen bulutta eş listede olmalı, bilinmeyende bulutun varsayımı (presumedReader). */
  private routeFor(peer: DevicePublicInfo, readers: Map<CloudKind, Set<string>>): CloudPostService | undefined {
    const told = this.options.readsOf?.(peer.deviceId);
    return this.activeClouds().find((cloud) => {
      // Eş bu kutudan okumadığını kendisi söyledi, işareti duruyordu (izni düştü): işaret kalsa da yolu değil. Sonradan beliren
      // işaret (eş yeniden bağlandı) bu söyleyişten yenidir
      if (told?.denies?.includes(cloud.kind) && !((this.markerAt.get(`${cloud.kind}:${peer.deviceId}`) ?? -Infinity) > (told.readsAt ?? -Infinity))) return false;
      const known = readers.get(cloud.kind);
      if (known) return known.has(peer.deviceId);
      return presumedReader(cloud, peer);
    });
  }

  /** Kutulardan okuyan cihazlar; aralıkla ya da zorlanınca tazelenir, öğrenilemezse son bilinen kullanılır. */
  private async cloudReaders(force: boolean): Promise<Map<CloudKind, Set<string>>> {
    if (!force && this.readers && this.now() - this.readers.at < READERS_MS) return this.readers.ids;
    const ids = new Map<CloudKind, Set<string>>();
    for (const cloud of this.activeClouds()) {
      if (!cloud.readers) continue;
      try {
        const found = new Set(await this.watchIssue(cloud.kind, () => (cloud.readers as () => Promise<string[]>)()));
        // Bu cihazın işareti kaybolduysa (silindi) yeniden konur: yoksa gönderenler bu kutuya mektup bırakmayı sessizce
        // bırakırdı (inceleme bulgusu H7). Bağlantı kesilirken ayar önce kapanır, işaret geri gelmez.
        const { selfId } = this.options;
        if (!found.has(selfId) && cloud.announce && this.options.cloudSync(cloud.kind)) {
          await cloud.announce(selfId);
          found.add(selfId);
        }
        // Bu oturumda yeni beliren okur işareti (eş bağlandı): eşin daha önce "okumuyorum" demesinden yenidir (routeFor)
        const before = this.readers?.ids.get(cloud.kind);
        if (before) for (const id of found) if (!before.has(id)) this.markerAt.set(`${cloud.kind}:${id}`, this.now());
        ids.set(cloud.kind, found);
      } catch {
        const previous = this.readers?.ids.get(cloud.kind);
        if (previous) ids.set(cloud.kind, previous);
      }
    }
    this.readers = { ids, at: this.now() };
    return ids;
  }

  private async pumpOne(cloud: CloudPostService, readers: Map<CloudKind, Set<string>>, fetch: boolean): Promise<void> {
    const { post, selfId } = this.options;
    // Kutuya mektup gelince bulut haber verir (iCloud). Abonelik aralıkla yeniden kurulur (silinen kutu, S20); hata olursa
    // bir sonraki turda yeniden denenir. Abone olunamaması kutuya bakmayı durdurmaz: bildirim gelmese de aralıkla bakılır.
    const subscribed = this.subscribed.get(cloud.kind);
    if (subscribed?.selfId !== selfId || this.now() - subscribed.at >= SUBSCRIBE_MS) {
      await this.watchIssue(cloud.kind, () => cloud.subscribe(selfId)).then(
        () => this.subscribed.set(cloud.kind, { selfId, at: this.now() }),
        () => undefined
      );
    }
    let waiting = false;
    for (const peer of this.secrets.peers) {
      if (this.routeFor(peer.info, readers) !== cloud) continue;
      const peerId = peer.info.deviceId;
      // Önce yerel ağ: eş aynı ağdaysa mektup oradan gider. Kilitli eşe bırakılan mektup zaten onun gelen kutusunda.
      const viaLan = !this.leaving && this.options.autoSync() && this.nearby.has(peerId);
      const pending = (await post.notUploaded(peerId)).filter(
        (letter) => !letter.delivered && (!viaLan || this.now() - letter.createdAt >= LAN_FIRST_MS)
      );
      // Partiler halinde; bulutun sınırını aşan mektup buluta gitmez, ötekileri tıkamaz (inceleme bulguları S5 ve S14)
      const batches = cloudBatches(pending, CLOUD_SEND_LIMITS[cloud.kind]);
      if (batches.length === 0) continue;
      waiting = true;
      for (const batch of batches) {
        const issued = this.issueCount;
        try {
          await this.watchIssue(cloud.kind, () =>
            cloud.send(peerId, batch.map((letter) => ({ id: letter.envelope.epk, envelope: letter.envelope, from: selfId })))
          );
        } catch {
          // Bir eşe bırakamamak (depolama dolu, ağ) o eşin kalan partilerini bu turda durdurur; diğer eşleri ve kendi kutusuna
          // bakmayı durdurmaz (inceleme bulgusu S2: iCloud doluyken Mac kendi kutusuna da bakmıyordu)
          break;
        }
        // Bırakılan parti hemen işaretlenir: yarıda kesilen gönderim onu yeniden yüklemez (S14)
        await post.markUploaded(peerId, batch.map((letter) => letter.envelope.epk), cloud.kind);
        // Sorun bu gönderim sürerken bildirildiyse (başka bir istek reddedildi) kalkmaz: gönderim ondan önce başlamıştı
        if (issued === this.issueCount) this.reportCloudIssue(cloud.kind, undefined);
        // Değişiklik artık sadece bu cihazda değil
        this.options.onChange();
      }
    }
    // Depolama dolu yalnız bırakmayı engeller: bırakılacak mektup kalmadıysa uyarı da kalkar
    if (!waiting && this.cloudIssues.get(cloud.kind) === 'full') this.reportCloudIssue(cloud.kind, undefined);
    // Giden kutusundan düşen (taşma, listeden çıkarılan eş) ama eşin kutusunda kalan mektuplar silinir: kutular sınırlı
    // kalır. Silinemezse bir sonraki turda yeniden denenir, kendi kutusuna bakmayı engellemez.
    for (const [peerId, ids] of Object.entries(await post.expired(cloud.kind))) {
      await cloud.remove(peerId, ids).then(() => post.forgetExpired(peerId, ids), () => undefined);
    }
    const taken = await this.checkTaken(cloud, fetch).catch(() => false);
    // Mektup alındı: kasası açık alıcının durum mektubu kendi kutusundadır, bu tur ve iki dakika boyunca sık bakılır
    if (taken) this.statusWatch.set(cloud.kind, this.now() + STATUS_WATCH_MS);
    const watching = this.now() < (this.statusWatch.get(cloud.kind) ?? 0);
    const interval = watching ? TAKEN_CHECK_MS : this.fetchInterval(cloud.kind);
    if (!fetch && !taken && this.now() - (this.lastCloudFetch.get(cloud.kind) ?? 0) < interval) return;
    this.lastCloudFetch.set(cloud.kind, this.now());
    const issued = this.issueCount;
    // Gelen kutusundakiler ve işlenip bulut kopyası henüz silinemeyenler: "alındı" diye işaretli olanlardan bunlar yeniden
    // indirilmez (POSTA_VE_BULUT.md 3.12 › Alındı işareti)
    await this.removeHeldDone(cloud).catch(() => undefined);
    // Listeden önceki sürümün çıkardığı cihazın kutusunda kalan işaretli mektuplar (CloudPostService.clearUnlisted): kasa açıkken,
    // liste günceldir
    if (cloud.clearUnlisted && this.vault && !this.unlistedCleared.has(cloud.kind)) {
      this.unlistedCleared.add(cloud.kind);
      const listed = [selfId, ...this.secrets.peers.map((peer) => peer.info.deviceId)];
      await cloud.clearUnlisted(listed).catch(() => this.unlistedCleared.delete(cloud.kind));
    }
    const have = cloud.hold ? new Set([...(await post.inboxIds()), ...(this.heldDone.get(cloud.kind) ?? [])]) : undefined;
    const letters = await this.watchIssue(cloud.kind, () => cloud.fetch(selfId, have));
    // Kutuya bakılabildi: hesap sorunu yok (bakış sürerken bildirilen sorun kalır: bakış ondan önce başlamıştı)
    if (this.cloudIssues.get(cloud.kind) === 'account' && issued === this.issueCount) this.reportCloudIssue(cloud.kind, undefined);
    if (letters.length === 0) return;
    this.activityAt = this.now();
    const bySender = new Map<string, typeof letters>();
    letters.forEach((letter) => bySender.set(letter.from, [...(bySender.get(letter.from) ?? []), letter]));
    // Listede olan göndericiler önce: yeni cihazın mektubu, onu listeye ekleyen işlemden sonra açılsın (inceleme bulgusu
    // S16; gönderen bilgisi buluttan, yalnız sıra için: zarf açılırken ayrıca doğrulanır)
    const listed = new Set(this.secrets.peers.map((peer) => peer.info.deviceId));
    const groups = [...bySender].sort(([a], [b]) => Number(!listed.has(a)) - Number(!listed.has(b)));
    // Kilitli kasanın gelen kutusu doluysa alınmayan mektup bulutta kalır (inceleme bulgusu H7): kasa açılınca gelir
    const received: string[] = [];
    const held: string[] = [];
    for (const [from, group] of groups) {
      // Kasa kilitliyse mektup gelen kutusuna girer (accept aynı anda bakar)
      const locked = !this.vault;
      const count = await this.accept(group.map((letter) => letter.envelope), from, cloud.kind);
      const taken = group.slice(0, count);
      // Gelen kutusuna alınan silinmez, "alındı" diye işaretlenir: gönderen gelen kutusunda beklediğini görür. Zaten işaretli
      // olan (gelen kutusunda yoktu, yeniden alındı) bir daha işaretlenmez
      if (locked && cloud.hold) held.push(...taken.filter((letter) => !letter.held).map((letter) => letter.id));
      else received.push(...taken.map((letter) => letter.id));
    }
    // Kalıcı olarak işaretlenemeyeni (ör. iCloud'un şeması alanı henüz bilmiyor) bulutun servisi siler: gönderen alındı (nötr)
    // görür. Geçici hatada (ağ) mektup işaretsiz kalır: sonraki bakış yeniden alır (gelen kutusunda varsa eklenmez) ve işaretler
    if (held.length > 0 && cloud.hold) await cloud.hold(selfId, held).catch(() => undefined);
    if (received.length > 0) await cloud.remove(selfId, received);
  }

  /** Kendi kutusuna bakma aralığı: son etkinlikten bu yana geçen süreyle uzar; bildirimi olan iCloud'da daha seyrek. */
  private fetchInterval(kind: CloudKind): number {
    const steps = kind === 'icloud' ? ICLOUD_FETCH_STEPS : DRIVE_FETCH_STEPS;
    const idle = this.now() - Math.max(this.activityAt, this.options.userActiveAt?.() ?? 0);
    return (steps.find((step) => idle < step.idle) ?? steps[steps.length - 1]).every;
  }

  /** Bulut işlemi kalıcı bir sebeple reddedildiyse (depolama dolu, hesap yok) bildirilir; hata yine yukarı gider. */
  private async watchIssue<T>(kind: CloudKind, work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      const issue = cloudIssueOf(error);
      if (issue) this.reportCloudIssue(kind, issue);
      throw error;
    }
  }

  private reportCloudIssue(kind: CloudKind, issue: CloudIssue | undefined): void {
    if (issue) this.issueCount++;
    if (this.cloudIssues.get(kind) === issue) return;
    if (issue) this.cloudIssues.set(kind, issue);
    else this.cloudIssues.delete(kind);
    this.options.onCloudIssue?.(kind, issue);
    this.boxesChanged();
  }

  /**
   * Buluta bırakılan mektuplar alıcının kutusunda hâlâ duruyor mu. Alıcı aldığı mektubu siler; kasası kilitliyken ya da
   * iPhone uygulaması arka plandayken de alır ama o zaman durum mektubu gönderemez (anahtarı doğrulama ister). Kutudan
   * kaybolan mektup alıcıdadır: gelen kutusuna bırakılmış gibi sayılır. force: bildirim, açılış ya da öne gelme. Bu turda
   * alınmış mektup görüldüyse true.
   */
  private async checkTaken(cloud: CloudPostService, force: boolean): Promise<boolean> {
    const { post } = this.options;
    const waiting = (
      await Promise.all(
        this.secrets.peers.map(async (peer) => ({ peerId: peer.info.deviceId, letters: await post.inCloud(peer.info.deviceId, cloud.kind) }))
      )
    ).filter((entry) => entry.letters.length > 0);
    if (waiting.length === 0) return false;
    const newest = Math.max(...waiting.flatMap((entry) => entry.letters.map((letter) => letter.createdAt)));
    const age = this.now() - newest;
    const interval = (TAKEN_CHECK_STEPS.find((step) => age < step.age) ?? TAKEN_CHECK_STEPS[TAKEN_CHECK_STEPS.length - 1]).every;
    if (!force && this.now() - (this.lastTakenCheck.get(cloud.kind) ?? 0) < interval) return false;
    this.lastTakenCheck.set(cloud.kind, this.now());
    let taken = false;
    let changed = false;
    for (const { peerId, letters } of waiting) {
      const ids = letters.map((letter) => letter.envelope.epk);
      const { gone, held } = takenFrom(letters, cloud.lookup ? await cloud.lookup(peerId, ids) : { waiting: await cloud.remaining(peerId, ids), held: [] });
      if (gone.length === 0 && held.length === 0) continue;
      // Alıcının kasası kilitli, mektubu gelen kutusunda (POSTA_VE_BULUT.md 3.12 › Alındı işareti): "kasası açılınca güncellenecek".
      // Durum mektubu gelmez (kasa kilitli): kendi kutusuna sık bakılmaz
      if (held.length > 0) await post.markHeld(peerId, held);
      // Yalnız ipucu (inceleme bulgusu H7): kutuya erişen biri de silebilir; alıcı bildiğini söylemezse yeniden bırakılır
      if (gone.length > 0) await post.markTaken(peerId, gone);
      // Eş bu kutudan okuyor (Z4)
      await this.options.onSynced(peerId, { boxes: { [cloud.kind]: this.now() } }).catch(() => undefined);
      changed = true;
      if (gone.length > 0) taken = true;
    }
    if (changed) this.options.onChange();
    return taken;
  }

  /**
   * Yakındaki bütün eşlerle eşitler (değişiklik, kilit açılışı, elle eşitleme). manual true ise otomatik eşitleme kapalı
   * olsa da çalışır. Değişiklik yoksa bu bir kısa yoklamadır.
   */
  async syncNearby(manual = false): Promise<void> {
    await Promise.all([
      this.syncListed(manual),
      // Bu dönemde düşen eşler de beklemeden denenir (kilit açılışı, elle eşitleme): ilanları yeniden duyulmaz
      ...this.droppedThisEpoch().map((peerId) => this.retry(peerId, manual)),
    ]);
  }

  /** Yalnız yakında sayılan eşlerle eşitler. */
  private async syncListed(manual: boolean): Promise<void> {
    await Promise.all(Array.from(this.nearby.keys()).map((peerId) => this.syncWith(peerId, manual)));
  }

  async openInvite(session: PairingSession, handlers: InviteHandlers): Promise<void> {
    this.invite = { ...handlers, session };
    await this.refreshAdvertisement();
  }

  async closeInvite(): Promise<void> {
    if (!this.invite) return;
    this.invite = undefined;
    await this.refreshAdvertisement();
  }

  // --- Gelen bağlantılar ---

  private async handle(message: PeerMessage): Promise<PeerMessage | null> {
    if (isPostFrame(message)) return this.handlePost(message);
    const vault = this.vault;
    if (!vault) {
      // Kasa kilitliyken zarf açılamaz; karşı taraf mektupla devam eder
      throw new Error('Kasa kilitli.');
    }
    try {
      const reply = await vault.engine.receive(message);
      // Karşı taraftan kayıt veya cihaz değişikliği gelmiş olabilir
      this.options.onChange();
      return reply;
    } catch (error) {
      // Güvenilir bir eşten gelmeyen zarf, açık bir davet varsa eşleştirme isteği (ters yönde önce selam) olabilir
      const invite = this.invite;
      if (!invite) throw error;
      let receipt: PairingReceipt;
      try {
        receipt = await invite.session.receive(message);
      } catch {
        throw error;
      }
      if (receipt.type === 'hello' || receipt.type === 'reveal') {
        // Davet bu arada kapandıysa yeni cihaz kod göstermesin: cevap verilmez
        if (this.invite !== invite) throw error;
        if (receipt.code !== undefined) invite.greeted?.(receipt.joiner, receipt.code);
        return receipt.reply;
      }
      const { joiner, code } = receipt;
      // Oturum tek kullanımlık: ilan etiketi hemen kaldırılır
      if (this.invite === invite) this.invite = undefined;
      await this.refreshAdvertisement();
      if (!(await invite.decide(joiner, code))) return null;
      await vault.engine.pairWith(joiner);
      this.changed();
      this.options.onChange();
      // Cevap olarak eşitlemeyi QR sahibi başlatır; yeni cihaz kasayı bu turla alır
      return vault.engine.startSync(joiner.deviceId);
    }
  }

  /**
   * Posta isteği: kasa kilitli olsa da cevaplanır, anahtar gerekmez. Kısa özetli istekte iki cihazın özeti karşılaştırılır:
   * aynıysa bu cihaz da eşle eşitlenmiş sayılır; cevap bu cihazın kısa özetini taşır. Kısa özetsiz istek önceki sürümden.
   */
  private async handlePost(frame: PostFrame): Promise<PostFrame> {
    const keys = this.secrets.peers.map((peer) => ({ peerId: peer.info.deviceId, key: peer.post }));
    const { peerId, id, request } = await openPostRequest(keys, this.options.selfId, frame);
    if (!this.firstAnswer(peerId, id)) throw new SyncProtocolError('Posta isteği yeniden gönderildi.');
    const key = keys.find((entry) => entry.peerId === peerId)?.key as Uint8Array;
    // Yoklama (probe): mektupsuz, kısa özetsiz birak. Eş bağlı sayılır; konuşma sayılmaz (güvenlik yoklamasının zamanı değişmez).
    // "Ayrılıyorum" (away): eş arka plana geçti ya da arka plan işini bitirdi, hemen bağlı sayılmaz (POSTA_VE_BULUT.md 3.8 › Kart)
    const kind = probeKind(request);
    if (kind === 'away') {
      this.markAway(peerId);
      return sealPostReply(key, id, { type: 'birak', accepted: 0, at: this.now() });
    }
    this.markSeen(peerId, kind === undefined, this.options.foreground?.() === true);
    if (kind === 'probe') return sealPostReply(key, id, { type: 'birak', accepted: 0, at: this.now() });
    const unlocked = this.vault !== undefined;
    if (request.type === 'getir') {
      // Kendini çıkarırken (leave) mektuplar eşin isteğiyle verilmez: bu cihaz kendisi bırakır, ulaştığını bırakmanın cevabından
      // öğrenir. İstekle verilen ayrılışı eş uygulayınca bu cihazı tanımaz oluyor, bırakma reddediliyordu: ayrılış ulaştığı
      // halde eş "bildirilemedi" sayılıyor, süre sonuna dek bekleniyordu (değişiklik beklemeden gidince sık görüldü, 26 Aralık 2026)
      // Mühürlenmekte olan mektuplar da bu cevaba girsin
      await this.sealing;
      if (request.digest !== undefined) {
        const { digest, same } = await this.compare(peerId, request.digest);
        // Özetler aynıyken de bekleyen durum mektubu (geçişli bilgi) verilir: yoksa bu cihazı aynı ağda görmeyen eş (yalnız o
        // bu cihaza bağlanıyor) onu hiç almazdı (zincir, 25 Aralık 2026)
        const { letters, more } = this.leaving
          ? nothingToGive()
          : same
            ? { letters: await this.options.post.takeStatus(peerId), more: false }
            : await this.options.post.collectUndelivered(peerId, request.have);
        await this.noteTable(peerId, request, true);
        return sealPostReply(key, id, { type: 'getir', letters, more, unlocked, digest, at: this.now(), ...this.replyTable(peerId, request.boxes !== undefined) });
      }
      const { letters, more } = this.leaving ? nothingToGive() : await this.options.post.collect(peerId, request);
      // Gelen bağlantı yerel ağdan
      await this.noteReached(peerId, request, 'lan');
      return sealPostReply(key, id, { type: 'getir', letters, more, unlocked, at: this.now() });
    }
    const accepted = await this.accept(request.letters, peerId, 'lan');
    if (request.digest === undefined) return sealPostReply(key, id, { type: 'birak', accepted, at: this.now() });
    // Bırakılan mektupların yol açtığı aktarmalar mühürlensin: bekleyen mektup bilgisi doğru olsun
    await this.sealing;
    const { digest, same } = await this.compare(peerId, request.digest);
    await this.noteTable(peerId, request, true);
    const pending = !same && (await this.options.post.undelivered(peerId)).length > 0;
    return sealPostReply(key, id, { type: 'birak', accepted, digest, unlocked, pending, at: this.now(), ...this.replyTable(peerId, request.boxes !== undefined) });
  }

  /** İstek bu eşten ilk kez mi geliyor (S22): ilkse kimliği hatırlanır, en eskisi unutulur. */
  private firstAnswer(peerId: string, id: string): boolean {
    let answered = this.answeredRequests.get(peerId);
    if (!answered) this.answeredRequests.set(peerId, (answered = new Set()));
    if (answered.has(id)) return false;
    answered.add(id);
    if (answered.size > REMEMBERED_REQUESTS) answered.delete(answered.values().next().value as string);
    return true;
  }

  /** Bu cihazın bildikleri: kasa açıksa motorun dizininden (okunamayan kayıt sayılmaz, tur onu onarır), kilitliyse depodan. */
  private knowledge(): Promise<Knowledge> {
    const vault = this.vault;
    return vault ? Promise.resolve(vault.engine.knowledge()) : this.options.knowledge();
  }

  /** Eşin kısa özeti bu cihazınkiyle karşılaştırılır; aynıysa eşle eşitlenmiş sayılır. */
  private async compare(peerId: string, theirs: string): Promise<{ digest: string; same: boolean }> {
    const { mine, digest, n } = await this.snapshot();
    const same = digest === theirs;
    if (same) await this.settle(peerId, mine, 'lan', n, digest);
    else await this.noteOlder(peerId, theirs, 'lan');
    return { digest, same };
  }

  /**
   * Bu cihazın bildikleri ve kısa özeti; özetten önce okunan geliş sırası sayacıyla (n), özet halkaya girer (arrivals.ts).
   * Sayaç önce okunur: arada saklanan sürüm özete girse de sayaca girmez, eş onu taşıyor sayılmaz.
   */
  private async snapshot(): Promise<{ mine: Knowledge; digest: string; n?: number }> {
    const n = this.options.arrival?.();
    const mine = await this.knowledge();
    const digest = await knowledgeDigest(mine);
    if (n !== undefined) this.options.noteDigest?.(digest, n);
    return { mine, digest, n };
  }

  /**
   * Kısa özetler aynı: eş bu cihazın bildiği her şeyi biliyor. Ona giden mektupların hepsi eskidi, kayıtların hepsi ona
   * ulaştı (en yeni HLC'ye kadar; geliş sırası n'ye kadar).
   */
  private async settle(peerId: string, mine: Knowledge, via?: Route, n?: number, digest?: string): Promise<void> {
    await this.options.post.prune(peerId, mine);
    if (n !== undefined) await this.options.post.pruneArrived(peerId, n);
    this.peerDigests.delete(peerId);
    this.repairDue.delete(peerId);
    const through = latestOf(mine);
    // Eşin bu anki hali bu cihazınkine eşit: özeti eşin özetlerine girer (geçişli bilgi onlardan kurulur; seen.ts)
    const anchors: Array<[string, number]> | undefined = n !== undefined && digest !== undefined ? [[digest, n]] : undefined;
    await this.options.onSynced(peerId, {
      at: this.now(),
      ...(through && { through }),
      ...(via && { via }),
      ...(n !== undefined && { seq: n }),
      ...(anchors && { anchors }),
      diffAt: undefined,
    });
    // "Henüz sadece bu cihazda" göstergesi güncellensin
    this.options.onChange();
  }

  /**
   * Eşin bildirdiği kısa özet bu cihazınkiyle tutmadı: bu cihazın daha eski bir haliyse (özet halkası; arrivals.ts) eş o hali
   * taşır. Geliş sırası o anki sayaçtan büyük olmayan sürümler ondadır, o ana kadar mühürlenen mektuplar eskidi. Bulunamazsa
   * bir şey değişmez.
   */
  private async olderEvidence(peerId: string, digest: string): Promise<Pick<PeerSyncInfo, 'seq' | 'anchors'>> {
    const n = this.options.seenAt?.(peerId, digest);
    if (n === undefined) return {};
    await this.options.post.pruneArrived(peerId, n);
    return { seq: n, anchors: [[digest, n]] };
  }

  /** olderEvidence, bulunduysa eşin eşitleme bilgisine yazılır. */
  private async noteOlder(peerId: string, digest: string | undefined, via?: Route): Promise<void> {
    if (digest === undefined) return;
    const evidence = await this.olderEvidence(peerId, digest);
    if (evidence.seq === undefined) return;
    await this.options.onSynced(peerId, { at: this.now(), ...(via && { via }), ...evidence });
    this.options.onChange();
  }

  // --- Eşitleme ---

  private async onFound(endpoint: PeerEndpoint): Promise<void> {
    this.identifying.set(endpoint.address, endpoint);
    const peer = await this.discovery.identify(endpoint.txt);
    // Tanınırken ilan kayboldu ya da yerine yenisi geldi: bu bildirim eskidi
    if (this.identifying.get(endpoint.address) !== endpoint) return;
    this.identifying.delete(endpoint.address);
    if (!peer || !this.started) return;
    // Düşen eşin bilinen ilanı yeniden bildirildi (tarama yenilendi; uyuyan tabletin ilanı önbellekte kalır): yeni bir şey
    // söylemez, yeniden denemesi aralığıyla sürer. Aralık sıfırlanıp hemen denenseydi her yenilemede kart değişirdi (27 Aralık
    // 2026 incelemesi). Yalnız değişen ilan ya da ilk kez duyulan eş sayılır
    const dropped = this.dropped.get(peer.deviceId);
    if (dropped && sameEndpoint(dropped.endpoint, endpoint)) return;
    const known = this.nearby.has(peer.deviceId);
    debugLog('bulundu', shortId(peer.deviceId), endpointKind(endpoint.address), known ? 'biliniyordu' : 'yeni');
    this.nearby.set(peer.deviceId, { endpoint, seenAt: this.now() });
    this.dropped.delete(peer.deviceId);
    this.retries.forget(peer.deviceId);
    if (!known) {
      this.options.onChange();
      void this.syncWith(peer.deviceId, false);
    }
  }

  /**
   * İlanı geri çekilen eş (ör. iPhone uygulaması arka plana geçti) artık yakında sayılmaz: ona bağlanmak boşuna beklemek
   * olur, mektupları iCloud'dan gider. Keşif dönemi değişince örnek adı da değişir; eşin yeni adı zaten bulunduysa eski
   * adın kaybolması yok sayılır.
   */
  private onLost(address: string): void {
    this.identifying.delete(address);
    for (const [peerId, entry] of this.nearby) {
      if (entry.endpoint.address !== address) continue;
      this.nearby.delete(peerId);
      this.dropTable(peerId);
      this.options.onChange();
    }
    for (const [peerId, entry] of this.dropped) {
      if (entry.endpoint.address !== address) continue;
      this.dropped.delete(peerId);
      this.retries.forget(peerId);
    }
  }

  /**
   * Eş bu cihaza ulaştı (doğrulanmış posta isteği): yakındaysa görüldü sayılır. Ulaşılamadığı ya da uzun süre
   * duyulmadığı için düştüyse aynı keşif döneminde son adresiyle geri gelir; ilanı değişmediği için yeniden duyulmazdı.
   * Son adresi değişmiş olabilir (uygulaması yeniden başladı): tarama da yenilenir (staleAddress).
   */
  private markSeen(peerId: string, contact = true, notify = false): void {
    if (contact) this.lastContact.set(peerId, this.now());
    // Eş kendisi ulaştı: "ayrılıyorum" dediyse artık geri döndü
    this.live.heard(peerId);
    this.refreshLive(notify);
    const entry = this.nearby.get(peerId);
    if (entry) {
      entry.seenAt = this.now();
      return;
    }
    const dropped = this.dropped.get(peerId);
    if (!dropped) return;
    this.dropped.delete(peerId);
    this.retries.forget(peerId);
    if (!this.started || dropped.epoch !== this.currentEpoch()) return;
    debugLog('eş ulaştı, yine aynı ağda', shortId(peerId));
    this.nearby.set(peerId, { endpoint: dropped.endpoint, seenAt: this.now() });
    // Son adresi düştüğünde cevap vermemiş olabilir: eş yeni adresteyse tarama onu bildirir
    this.staleAddress(peerId, dropped.endpoint);
    this.options.onChange();
  }

  private async tick(): Promise<void> {
    const epoch = this.currentEpoch();
    if (epoch !== this.epoch) {
      this.epoch = epoch;
      this.retries.clear();
      // Önceki dönemde düşen eşlerin adresleri artık geçersiz (ilanları değişti): yeniden denenmezler
      for (const [peerId, entry] of Array.from(this.dropped)) {
        if (entry.epoch !== epoch) this.dropped.delete(peerId);
      }
      await this.refreshAdvertisement();
    }
    const now = this.now();
    let expired = false;
    this.nearby.forEach((entry, peerId) => {
      if (now - entry.seenAt > NEARBY_TTL_MS && !this.talks.running(peerId)) {
        this.nearby.delete(peerId);
        this.dropped.set(peerId, { endpoint: entry.endpoint, epoch });
        this.retries.failed(peerId, now);
        this.dropTable(peerId);
        debugLog('uzun süre duyulmadı, düştü', shortId(peerId));
        expired = true;
      }
    });
    if (expired) this.options.onChange();
    // Öndeyse süresi dolan bağlantı arayüzde düşsün, yakındaki eşlere "orada mısın"
    this.refreshLive(this.options.foreground?.() === true);
    void this.probeNearby();
    // Bulut ayarı değişti (bağlandı, kesildi): okunan kutular
    this.boxesChanged();
    await this.syncDue();
    await this.pumpCloud();
    // Uygulama açıkken arka planda (iPhone: bildirim, otomatik doldurma) gelen kutusuna giren mektuplar
    await this.openInbox();
    // Söyleme kuyruğuna yedek bakış (zamanlayıcının yanında; kasa kilitliyken bekleyenler de)
    await this.fireTells();
    for (const [peerId, due] of Array.from(this.repairDue)) {
      if (this.now() >= due.at) await this.repairPeer(peerId, due.kind).catch(() => 0);
    }
  }

  /**
   * Zamanı gelen yakın eşlerle eşitler: bırakılmamış mektubu olanlar (aktarılan değişiklik, bir an ulaşılamayan eş) ve
   * uzun süredir konuşulmayanlar (güvenlik yoklaması). Değişiklik yoksa konuşulmaz; yoklama kısa özettir. Bu dönemde düşen
   * eşler de yeniden denenme zamanı gelince (peerRetry.ts) son adresleriyle denenir.
   */
  private async syncDue(): Promise<void> {
    // Yakında ve bu dönemde düşen eş yoksa giden kutusu okunmaz (öndeki kilitli telefonda her yarım dakika)
    if (!this.options.autoSync() || (this.nearby.size === 0 && this.droppedThisEpoch().length === 0)) return;
    const waiting = new Set(await this.options.post.waitingPeers());
    const now = this.now();
    const due = Array.from(this.nearby.keys()).filter((peerId) => {
      if (waiting.has(peerId) || this.tableDue.has(peerId)) return true;
      const interval = this.options.selfId < peerId ? CHECK_MS : FOLLOWER_CHECK_MS;
      return now - (this.lastContact.get(peerId) ?? -Infinity) >= interval;
    });
    const retry = this.retries.due(this.droppedThisEpoch(), now, waiting);
    await Promise.all([...due.map((peerId) => this.syncWith(peerId, false)), ...retry.map((peerId) => this.retry(peerId, false))]);
  }

  /** Bu keşif döneminde düşen, şu an eşitlenmeyen eşler: ilanları değişmedi, son adresleri geçerli. */
  private droppedThisEpoch(): string[] {
    return Array.from(this.dropped.keys()).filter((peerId) => this.droppedNow(peerId) && !this.talks.running(peerId));
  }

  /** Eş bu keşif döneminde düştü (denenmekte olsa da): son adresi geçerli, yeniden denenebilir. */
  private droppedNow(peerId: string): boolean {
    return this.dropped.get(peerId)?.epoch === this.currentEpoch();
  }

  /** Düşen eşi son adresiyle dener; ulaşılırsa yine yakında sayılır (contacted), ulaşılamazsa aralık uzar. */
  private async retry(peerId: string, manual: boolean): Promise<void> {
    const dropped = this.dropped.get(peerId);
    if (!dropped || this.nearby.has(peerId)) return;
    debugLog('düşen eş yeniden deneniyor', shortId(peerId), endpointKind(dropped.endpoint.address));
    await this.syncWith(peerId, manual, dropped.endpoint);
  }

  /**
   * Kasa açıkken gelen kutusundaki mektupları açıp birleştirir (kilitliyken gelenler, ya da iPhone'da uygulama açıkken
   * arka planda gelenler). Yeni bir şey getiren mektupların göndericileri değişikliklerinin ulaştığını öğrenir (confirm).
   */
  openInbox(): Promise<void> {
    const work = this.inboxWork.then(() => this.openInboxNow());
    this.inboxWork = work.catch(() => undefined);
    return work;
  }

  private async openInboxNow(): Promise<void> {
    const vault = this.vault;
    if (!vault) return;
    const letters = await this.options.post.inbox();
    if (letters.length === 0) return;
    const fresh = new Set<string>();
    const kept = new Set<string>();
    let accepted = 0;
    const untrusted: InboxLetter[] = [];
    // Eş başına en son hali (durum mektubu ya da kendi halini taşıyan güncelleme mektubu): kutu bitince bir kez işlenir. Biriken
    // eski durum mektubu, arkasındaki mektuplar uygulanmadan onarım açmasın (gereksiz yükleme). Bütün liste (günde bir, tam fark)
    // yalnız daha yeni bir bütün listeyle düşer
    type Latest = { status: LetterStatus; stored?: Route; route?: Route } | { digest: string; route: CloudKind };
    const latest = new Map<string, Latest>();
    const fullLists = new Map<string, Latest>();
    const placed = new Map<string, { kind: CloudKind; at: number }>();
    const open = async (letter: InboxLetter): Promise<void> => {
      try {
        const { sender, status, changed, seen, boxes, inbox, introduced, sentAt } = await vault.engine.receiveLetter(letter.envelope);
        await this.noteSeenClaims(sender, seen, changed, inbox);
        if (introduced) await this.options.onIntroduced?.(introduced).catch(() => undefined);
        // Pencere mektubun varış anıyla ölçülür (gelen kutusunda beklediği süre sayılmaz; SAID_ORDER_MS)
        this.noteLetterBoxes(sender, boxes, sentAt, letter.receivedAt);
        // Kilitliyken gelen mektup da eşin halini doğrudan söyler: onarım mektubun saklı yoluna (yoksa eşten türetilen yola) göre
        // (Z1; önceden yol bilinmediği için gelen kutusundan okunan hal onarımı hiç açmıyordu)
        const stored = inboxVia(letter);
        const route = await this.inboxRoute(sender, stored);
        // Eş bu kutuya mektup bırakabiliyor (Z4): yalnız saklı yol kanıttır, mektubun geldiği anla
        if (stored !== undefined && stored !== 'lan') placed.set(sender, { kind: stored, at: Math.min(letter.receivedAt, this.now()) });
        if (status) {
          const previous = latest.get(sender);
          if (status.digest === undefined) fullLists.delete(sender);
          else if (previous && 'status' in previous && previous.status.digest === undefined) fullLists.set(sender, previous);
          latest.delete(sender);
          latest.set(sender, { status, ...(stored !== undefined && { stored }), ...(route !== undefined && { route }) });
          return;
        }
        const own = seen?.find((claim) => claim.by.includes(sender));
        if (own) {
          const previous = latest.get(sender);
          if (previous && 'status' in previous && previous.status.digest === undefined) fullLists.set(sender, previous);
          latest.delete(sender);
          if (route !== undefined && route !== 'lan') latest.set(sender, { digest: own.d, route });
        }
        accepted++;
        if (changed) fresh.add(sender);
      } catch (error) {
        // Açılamayan ya da artık güvenilmeyen göndericinin mektubu atılır. Geçici hatada (imza doğrulayıcısı, köprünün
        // hatası, KARMA_MUHUR.md 3.14; kasa kilitlendi; depo yazılamadı) kalır, bir sonraki bakışta yeniden açılır (S15)
        if (error instanceof UntrustedDeviceError) untrusted.push(letter);
        else if (!isPermanent(error)) kept.add(letter.envelope.epk);
      }
    };
    for (const letter of letters) await open(letter);
    // Yeni cihazın mektubu onu listeye ekleyen işlemden önce açıldıysa: işlem geldi, bir kez daha denenir (inceleme bulgusu
    // S16; kilitliyken farklı bakışlarda gelen mektuplar gelen kutusunda geliş sırasıyla durur)
    if (untrusted.length > 0 && fresh.size > 0) {
      for (const letter of untrusted.splice(0)) await open(letter);
    }
    // Kutu yazılamazsa (yerel kod durmadan yazıyor) mektuplar kalır, bir sonraki bakışta yeniden açılır: değişiklikleri
    // zaten kasada, ikinci kez yazılmaz. Kilit açılışı bunun için düşmez.
    const done = letters.map((letter) => letter.envelope.epk).filter((epk) => !kept.has(epk));
    // Buluttan alınıp "alındı" diye işaretlenen mektuplar işlendi (ya da atıldı): bulut kopyası silinir, gönderen mektubun
    // işlendiğini görür (POSTA_VE_BULUT.md 3.12 › Alındı işareti). Kilit açılışını beklemez; silinene dek kutuya bakış onları
    // indirmez (heldDone)
    this.noteHeldDone(letters.filter((letter) => !kept.has(letter.envelope.epk)));
    if (done.length > 0) await this.options.post.removeFromInbox(done).catch(() => undefined);
    void this.removeHeldDone().catch(() => undefined);
    await this.recheck(fresh);
    for (const [sender, box] of placed) await this.options.onSynced(sender, { boxes: { [box.kind]: box.at } });
    for (const [sender, last] of [...fullLists, ...latest]) {
      if ('status' in last) {
        await this.noteStatus(sender, last.status, last.stored, last.route);
      } else if (last.digest !== (await this.snapshot()).digest) {
        await this.repairPeer(sender, last.route);
      }
    }
    if (accepted > 0) this.options.onChange();
    this.confirm(fresh);
  }

  /**
   * Gelen kutusundan çıkan mektupların işaretli bulut kopyaları silinmek üzere bilinir: mektubun saklı yolu buluttaysa o
   * buluttan, yol saklı değilse (yerel kod yazdı: Android'in arka plan işi, iPhone'un alıcıları) işaretleyen her buluttan.
   * Yerel ağdan gelen buluta dokunmaz.
   */
  private noteHeldDone(letters: InboxLetter[]): void {
    for (const cloud of this.options.clouds) {
      if (!cloud.hold) continue;
      const ids = letters.filter((letter) => (inboxVia(letter) ?? cloud.kind) === cloud.kind).map((letter) => letter.envelope.epk);
      if (ids.length === 0) continue;
      const pending = this.heldDone.get(cloud.kind) ?? new Set<string>();
      ids.forEach((id) => pending.add(id));
      this.heldDone.set(cloud.kind, pending);
    }
  }

  /**
   * İşlenen mektupların işaretli bulut kopyaları silinir (yoksa zararsız). Silinemezse (ağ yok) sonraki bulut turu yeniden
   * dener; uygulama arada kapanırsa kutuya bakış onları gelen kutusunda bulamaz, bir kez daha indirip işler (zararsız).
   */
  private async removeHeldDone(only?: CloudPostService): Promise<void> {
    const { selfId } = this.options;
    for (const cloud of only ? [only] : this.activeClouds()) {
      const pending = this.heldDone.get(cloud.kind);
      if (!pending || pending.size === 0) continue;
      const ids = [...pending];
      await cloud.remove(selfId, ids);
      ids.forEach((id) => pending.delete(id));
    }
  }

  /**
   * Gelen kutusundaki mektubun onarım yolu: saklı bulut yolu; yerel ağdan geldiyse ya da yol saklı değilse (önceki sürüm, yerel
   * kod) eş şimdi aynı ağdaysa yerel ağ (etkileşimli tur ve posta yoklaması bakar), değilse eşe giden bulut yolu; o da yoksa
   * undefined (onarım yok: aynı ağda buluşunca tur kapatır).
   */
  private async inboxRoute(peerId: string, stored: Route | undefined): Promise<Route | undefined> {
    if (stored !== undefined && stored !== 'lan') return stored;
    if (this.nearby.has(peerId)) return 'lan';
    const peer = this.secrets.peers.find((candidate) => candidate.info.deviceId === peerId);
    // Okuyucular hiç okunmadıysa (ya da eskidiyse) okunur: önbellekte yoksa bulut yolu hiç bulunmazdı
    return peer ? this.routeFor(peer.info, await this.cloudReaders(false))?.kind : undefined;
  }

  /**
   * Önce posta, kısa özetle (exchange): bu cihazın bırakılmamış mektupları bırakılır, eşinkiler alınır; iki özet aynı
   * olunca biter. Özetler hâlâ farklıysa ve iki kasa da açıksa etkileşimli tur farkı kapatır (kaybolan mektup, onarılacak
   * kayıt). Posta anahtarı olmayan (çok eski sürüm) eşle eskisi gibi doğrudan tur denenir.
   */
  private async syncWith(peerId: string, manual: boolean, retry?: PeerEndpoint): Promise<void> {
    const listed = this.nearby.get(peerId);
    const entry = listed ?? (retry && { endpoint: retry, seenAt: this.now() });
    // Tablo beklerken eş ağdan çıktı: geçişli bilgi durum mektubuyla
    if (!entry) this.dropTable(peerId);
    if (!entry || this.talks.running(peerId) || !this.started) return;
    if (!manual && !this.options.autoSync()) return;
    const secret = this.secrets.peers.find((peer) => peer.info.deviceId === peerId);
    const vault = this.vault;
    if (!secret && !vault?.engine.registry.isTrusted(peerId)) return;

    this.talks.start(peerId);
    let replaced = false;
    // Cevapsız deneme kartı değiştirmez (peerTalks.ts): sonunda arayüz yalnız "Eşitleniyor…" göründüyse ya da yakınlığı değiştiyse
    // (düşen eşe yeniden ulaşıldı da) yenilenir
    let moved = false;
    // Bekleyen tablo bu konuşmanın isteğinde gider; posta alışverişi olmazsa bilgi söyleme kuyruğuna (bulut kuralı) döner
    const due = this.tableDue.delete(peerId);
    let shared = false;
    try {
      await this.inboxWork;
      await this.sealing;
      const startedAt = this.now();
      let outcome: PostOutcome | undefined;
      if (secret) {
        try {
          outcome = await this.exchange(secret, entry.endpoint);
          shared = true;
        } catch {
          outcome = undefined;
        }
      }
      if (outcome?.same) {
        moved = this.contacted(peerId, entry);
        return;
      }
      const peerUnlocked = outcome?.unlocked;
      if (vault && this.vault === vault && peerUnlocked !== false && vault.engine.registry.isTrusted(peerId)) {
        try {
          // Tur uzun sürebilir: eş cevap verince arayüz eşitlendiğini gösterir (syncRounds; posta cevabında zaten gösterdi)
          // Turdan önce: tur bu cihazın o an bildiği her şeyi eşe verir (sayaç da önce okunur)
          const seq = this.options.arrival?.();
          const through = await this.options.latestHlc();
          await this.syncRounds(vault, peerId, entry.endpoint);
          await this.options.post.clear(peerId, startedAt);
          // Tur sınırına takıldıysa (MAX_ROUNDS) eş her şeyi almamış olabilir: sırası ölçülmez
          const complete = seq !== undefined && !vault.engine.needsAnotherRound(peerId);
          // Tur eşe sayaç okunduğu ana kadarki her şeyi verdi: o ana kadar mühürlenen mektuplar da eskidi. Turun başladığı
          // milisaniyede mühürlenen mektup clear'dan kurtuluyordu (createdAt = startedAt); onu özetleri aynı bir sonraki konuşma
          // budayabiliyordu, o konuşma olmayınca kart "Değişiklikler yolda"da kalıyordu (27 Aralık 2026)
          if (complete) await this.options.post.pruneArrived(peerId, seq);
          await this.options.onSynced(peerId, { at: this.now(), through, via: 'lan', ...(complete && { seq }) });
          moved = this.contacted(peerId, entry);
          return;
        } catch (error) {
          // Kasa tur sürerken kilitlendi (inceleme bulgusu S11): eş ulaşılamaz sayılmaz, kasa açılınca yeniden denenir
          if (error instanceof EngineClosedError) return;
          if (peerUnlocked === undefined || !secret) throw error;
        }
      }
      if (!secret || peerUnlocked === undefined) {
        throw new Error('Eşe ulaşılamadı.');
      }
      // Eşin kasası kilitli, özetler tutmuyor: tur yok. Onda olduğu bilinmeyenler mektupla gelen kutusuna (Z1)
      if (vault && this.vault === vault && peerUnlocked === false && (await this.repairPeer(peerId, 'lan')) > 0) {
        await this.exchange(secret, entry.endpoint).catch(() => undefined);
      }
      await this.options.onSynced(peerId, { at: this.now(), via: 'lan' });
      moved = this.contacted(peerId, entry);
    } catch (error) {
      // Ulaşılamayan eş yakında sayılmaz; yeni ilanı duyulunca, bu cihaza ulaşınca ya da yeniden deneme zamanı gelince
      // (peerRetry.ts) yeniden denenir. Bekleyen mektupları ve ona borçlu olunan ulaştı bilgisi buluttan gider. Deneme
      // sürerken eşin kaydı değiştiyse (yeni ilanı duyuldu, ilanını geri çekti, listeden çıkarıldı) bu hata eskidir: yeni
      // kayda dokunulmaz, eski adres düşenlere girmez; yeni adres hemen denenir.
      const current = this.nearby.get(peerId);
      const stale = listed ? current !== listed : current !== undefined || this.dropped.get(peerId)?.endpoint !== retry;
      replaced = stale && current !== undefined && current !== entry;
      // Yakındaki eş düştü ya da kaydı değişti: kart yenilenir. Düşen eşin cevapsız yeniden denemesi (uyuyan tablet) yenilemez
      moved = listed !== undefined || stale;
      debugLog(stale ? 'eşitleme olmadı, eşin kaydı değişmişti' : 'eşitleme olmadı, eş düştü', shortId(peerId), endpointKind(entry.endpoint.address), String(error));
      if (!stale) {
        // Yeniden denenen eşin kaydı yerinde kalır (dönemi de): yalnız aralığı uzar
        if (listed) {
          this.nearby.delete(peerId);
          this.dropped.set(peerId, { endpoint: entry.endpoint, epoch: this.currentEpoch() });
        }
        this.retries.failed(peerId, this.now());
      }
      if (this.lanConfirms.has(peerId)) {
        const via = this.lanConfirms.get(peerId);
        this.lanConfirms.delete(peerId);
        this.queueTell(peerId, { confirm: true, ...(via !== undefined && { via }) });
      }
      void this.pumpCloud();
    } finally {
      const answered = this.talks.end(peerId);
      // Konuşma sürerken eşe mektup yazıldı (aktarma ya da bu cihazın değişikliği): beklemeden bir kez daha konuşulur (erken
      // dönen konuşmada da)
      if (this.relayDue.delete(peerId)) this.relaySoon([peerId]);
      if (answered || moved) this.options.onChange();
      // Takip adımları her çıkışta (başarılı konuşma try içinde döner; 27 Aralık 2026 incelemesi: önceden finally'den sonraydı,
      // başarılı konuşmadan sonra yeniden bekleyen tablo turu bekliyordu)
      if (due && !shared && vault && this.vault === vault && vault.engine.registry.isTrusted(peerId)) this.queueTell(peerId, { urgent: true });
      if (replaced) void this.syncWith(peerId, manual);
      // Konuşma sürerken tablo yeniden bekledi (bilgi değişti): bu konuşmanın isteği eskisini taşıdı
      else if (this.tableDue.has(peerId) && this.nearby.has(peerId) && !this.talks.running(peerId)) this.talkTable(peerId);
    }
  }

  /**
   * Eşe yerel ağda ulaşıldı: alışveriş bu cihazın kısa özetini taşıdı, borçlu olunan ulaştı bilgisi verildi. Yeniden
   * denenen (düşmüş) eşse yine yakında sayılır (true: kart yenilenir); deneme sürerken ilanını geri çektiyse (onLost) sayılmaz.
   */
  private contacted(peerId: string, entry: { endpoint: PeerEndpoint; seenAt: number }): boolean {
    entry.seenAt = this.now();
    this.lastContact.set(peerId, entry.seenAt);
    this.markLive(peerId);
    this.lanConfirms.delete(peerId);
    if (this.started && !this.nearby.has(peerId) && this.dropped.delete(peerId)) {
      this.retries.forget(peerId);
      this.nearby.set(peerId, entry);
      debugLog('düşen eşe ulaşıldı, yine aynı ağda', shortId(peerId));
      return true;
    }
    return false;
  }

  /**
   * Posta alışverişi, kısa özetle. Önce bu cihazın bırakılmamış mektupları bırakılır; eş açıksa birleştirir, kilitliyse
   * gelen kutusuna koyar. Cevaptaki kısa özet bizimkiyle aynıysa biter. Değilse ve eşin bu cihaza verecek mektubu varsa
   * (ya da bırakılacak mektup yoksa) kısa yoklama: eş, bu cihazın gelen kutusunda olmayan mektuplarını verir ve kendi kısa
   * özetini söyler; değişiklik yoksa iki küçük mesajdır, kasanın özeti taşınmaz. Verdiği mektuplar birleşince özetler aynı
   * olduysa bir kez daha sorulur: eş de eşitlendiğini öğrenir (yoksa bir sonraki yoklamaya kadar "kasası açılınca
   * işlenecek" görünürdü). Yayımlanmış her sürüm kısa özetle cevap verir: özetsiz cevabın yolu (bütün özetle getir)
   * kaldırıldı (inceleme bulgusu S29); öyle bir cevap eşitlenmemiş sayılır.
   */
  private async exchange(secret: PeerSecret, endpoint: PeerEndpoint): Promise<PostOutcome> {
    const peerId = secret.info.deviceId;
    let { mine, digest, n } = await this.snapshot();
    let unlocked: boolean | undefined;
    let pending = false;
    // Tablo konuşan eşe durum mektubu bırakılmaz: geçişli bilgi isteğin tablosunda gider (noteTable cevapta atar)
    const outgoing = (await this.options.post.undelivered(peerId)).filter((letter) => !(letter.status && this.tablePeers.has(peerId)));
    for (let start = 0; start < outgoing.length; start += DELIVERY_BATCH) {
      const batch = outgoing.slice(start, start + DELIVERY_BATCH).map((letter) => letter.envelope);
      const reply = await this.ask(secret, endpoint, { type: 'birak', letters: batch, digest });
      if (reply.digest === digest) {
        // Özetler aynı: sıradan mektuplar atılır; kalanlar (durum mektubu, sırasız mektup) alındı, yeniden bırakılmasın
        // (önceden işaretlenmiyordu: durum mektubu her turda yeniden gidiyordu). Önce budanır: atılacak mektup için ayrıca yazılmaz
        await this.settle(peerId, mine, 'lan', n, digest);
        await this.options.post.markDelivered(peerId, batch.slice(0, Math.max(0, reply.accepted)).map((envelope) => envelope.epk));
        return { same: true };
      }
      this.heard(peerId);
      await this.noteOlder(peerId, reply.digest, 'lan');
      // Eşin aldığı (cevaptaki sayı kadar, sırayla) bir daha bırakılmaz, eş isterse yine verilir. Eşin gelen kutusu doluysa
      // gerisi alınmamıştır (inceleme bulgusu H7): giden kutusunda kalır, sonraki partiler de denenmez
      const taken = Math.min(batch.length, Math.max(0, reply.accepted));
      await this.options.post.markDelivered(peerId, batch.slice(0, taken).map((envelope) => envelope.epk));
      unlocked = reply.unlocked;
      pending = reply.pending === true;
      if (taken < batch.length) break;
    }
    if (outgoing.length > 0 && !pending && unlocked !== undefined) return { same: false, unlocked };

    for (let round = 0; round < MAX_FETCH_ROUNDS; round++) {
      const have = await this.options.post.inboxIds();
      const reply = await this.ask(secret, endpoint, { type: 'getir', records: [], ops: [], have, digest });
      unlocked = reply.unlocked;
      if (reply.digest === digest) {
        // Özetler aynıyken eş bekleyen durum mektubunu (geçişli bilgi) verir ve giden kutusundan atar (takeStatus): açılmazsa
        // kaybolurdu, kart "Değişiklikler yolda"da kalırdı (cihazlarda görüldü, 26 Aralık 2026)
        if (reply.letters.length > 0) await this.accept(reply.letters, peerId, 'lan');
        await this.settle(peerId, mine, 'lan', n, digest);
        return { same: true };
      }
      this.heard(peerId);
      await this.noteOlder(peerId, reply.digest, 'lan');
      if (reply.letters.length > 0 && (await this.accept(reply.letters, peerId, 'lan')) > 0) {
        // Kasa açıksa mektuplar birleşti, bildiklerimiz değişti (kilitliyse gelen kutusunda bekler, değişmez)
        ({ mine, digest, n } = await this.snapshot());
        // Eşin cevabı mektuplar birleşmeden önceydi: özetler artık aynıysa eş de öğrensin diye bir kez daha sorulur
        if (digest === reply.digest) continue;
      }
      if (!reply.more) break;
    }
    return { same: false, unlocked };
  }

  /**
   * Eş bu cihazın konuşmasında cevap verdi ve özetler farklı (ya da etkileşimli tur sürüyor): ilk kezse kart "Eşitleniyor…" der
   * (peerTalks.ts). Özetleri aynı bulan konuşma (değişiklik yok) kartı değiştirmez (27 Aralık 2026 incelemesi: boştaki her güvenlik
   * yoklaması kartta kısa bir an "Eşitleniyor…" gösteriyordu).
   */
  private heard(peerId: string): void {
    if (this.talks.heard(peerId)) this.options.onChange();
  }

  /**
   * Posta isteği ve cevabı. Cevap cevaplayanın saatini taşıyorsa saat farkı ölçülür: cevap kurulurken atılan an ile geldiği
   * an (yerel ağda gecikme milisaniyeler; yalnız gösterim).
   */
  private async ask<T extends PostRequest['type']>(
    secret: PeerSecret,
    endpoint: PeerEndpoint,
    request: Extract<PostRequest, { type: T }>
  ): Promise<Extract<PostReply, { type: T }>> {
    const peerId = secret.info.deviceId;
    // Her istek bu cihazın tablosunu taşır, cevap eşinkini (POSTA_VE_BULUT.md 3.8 › Geçişli bilgi)
    // İsteğin anı (bu cihazın saatiyle): eş tablodaki okunan kutuları bu cihazın mektuplarıyla sıralar
    const table = this.tableFor(peerId);
    const { frame, id } = await sealPostRequest(secret.post, this.options.selfId, { ...request, ...table.fields, at: this.now() });
    const reply = await openPostReply(secret.post, id, request.type as T, await this.options.network.exchange(endpoint, frame));
    // Tablo eşe ulaştı (cevap geldi): ancak şimdi söylenmiş sayılır
    table.told?.();
    this.markLive(peerId);
    if (reply.at !== undefined) this.clockOffsets.set(peerId, reply.at - this.now());
    await this.noteTable(peerId, reply);
    return reply;
  }

  /**
   * Eşle başarılı bir yerel ağ alışverişi oldu (cevap verdi ya da bu cihaza ulaştı): bağlı sayılır (isConnected). notify: bağlanan
   * eş arayüze burada bildirilsin (yoklama; öndeyken gelen istek); bu cihazın konuşması arayüzü zaten yeniler (syncWith).
   */
  private markLive(peerId: string, notify = false): void {
    this.rescanned.delete(peerId);
    this.live.live(peerId);
    this.refreshLive(notify);
  }

  /** Eş "ayrılıyorum" dedi: bağlantısı hemen düşer, öndeyse arayüz yenilenir; kendisi yeniden ulaşana dek yoklanmaz. */
  private markAway(peerId: string): void {
    debugLog('eş ayrılıyor', shortId(peerId));
    this.live.left(peerId);
    this.refreshLive(this.options.foreground?.() === true);
  }

  /**
   * Bağlı eşler arayüzün çizdiğinden (shownLive) farklıysa (bağlanan ya da süresi dolan eş) ve notify ise arayüz yenilenir.
   * Uygulama öndeyken süresi dolan bağlantı turda bildirilir; arka planda bildirilmez (görünmeyen arayüz her konuşmadan bir dakika
   * sonra yeniden çizilmesin; E5): öne gelince arayüz yenilenir (VaultApp.onVisible). notify olmayan değişikliği bu cihazın
   * konuşması çizdirir (syncWith); çizim connectedForView'la shownLive'ı günceller.
   */
  private refreshLive(notify: boolean): void {
    if (!notify) return;
    const live = new Set(Array.from(this.nearby.keys()).filter((peerId) => this.isConnected(peerId)));
    if (live.size === this.shownLive.size && Array.from(live).every((peerId) => this.shownLive.has(peerId))) return;
    this.shownLive = live;
    this.options.onChange();
  }

  /**
   * Yoklama (PROBE_MS): uygulama öndeyken (options.foreground), kasa açıkken ve otomatik eşitleme açıkken yakındaki eşlere
   * mektupsuz, kısa özetsiz `birak` isteği; cevap eşi bağlı sayar (liveAt). Eşitleme turu açmaz, tablo taşımaz, güvenlik
   * yoklamasının zamanını (lastContact) değiştirmez, yakınlığa dokunmaz: cevap gelmezse bağlantı süresi dolar, eş yeni bir adreste
   * olabileceği için tarama yenilenir (staleAddress; 27 Aralık 2026). Arka planda ve kilitliyken yoklama yok (pil). Önceki sürüm
   * de cevaplar: kısa özetsiz `birak` her sürümde mektupları alıp sayısını söyler.
   */
  async probeNearby(): Promise<void> {
    if (!this.started || !this.options.autoSync() || !this.options.foreground?.()) return;
    // "Ayrılıyorum" dendiyse dönüşte kasa kilitli olsa da bir kez: eşler bu cihazı yoklamaz, döndüğünü bu istekten öğrenir
    const returning = this.awayAnnounced;
    this.awayAnnounced = false;
    if (!this.vault && !returning) return;
    const due = Array.from(this.nearby.keys()).filter((peerId) => !this.probing.has(peerId) && !this.talks.running(peerId) && this.live.probeDue(peerId));
    await Promise.all(due.map((peerId) => this.probe(peerId)));
  }

  /**
   * Uygulama arka plana geçti ve platform orada ulaşılamaz (telefon; VaultApp.onBackground, liveTracker.ts › announcesAway):
   * yakındaki eşlere "ayrılıyorum" (mektupsuz, kısa özetsiz `birak`, `away: true`). Eşler bu cihazı hemen bağlı saymaz olur;
   * bildirim kaybolursa bağlantı LIVE_MS'te düşer. Bu cihaz da bildiği bağlantıları unutur: öne dönünce hepsini hemen yoklar.
   * Cevap beklenir ama sonucu bir şey değiştirmez. Önceki sürüm isteği yoklama sayar (bağlı gösterir, süresi dolunca düşer).
   */
  async announceAway(): Promise<void> {
    if (!this.started || !this.options.autoSync()) return;
    this.awayAnnounced = true;
    this.live.forgetLive();
    const peers = Array.from(this.nearby).flatMap(([peerId, entry]) => {
      const secret = this.secrets.peers.find((peer) => peer.info.deviceId === peerId);
      return secret ? [{ peerId, endpoint: entry.endpoint, post: secret.post }] : [];
    });
    await Promise.all(
      peers.map(async ({ peerId, endpoint, post }) => {
        try {
          const { frame, id } = await sealPostRequest(post, this.options.selfId, AWAY_REQUEST);
          await openPostReply(post, id, 'birak', await this.options.network.exchange(endpoint, frame));
        } catch (error) {
          debugLog('ayrılıyorum iletilemedi', shortId(peerId), String(error));
        }
      })
    );
  }

  private async probe(peerId: string): Promise<void> {
    const entry = this.nearby.get(peerId);
    const secret = this.secrets.peers.find((peer) => peer.info.deviceId === peerId);
    if (!entry || !secret) return;
    this.probing.add(peerId);
    try {
      const { frame, id } = await sealPostRequest(secret.post, this.options.selfId, { type: 'birak', letters: [] });
      await openPostReply(secret.post, id, 'birak', await this.options.network.exchange(entry.endpoint, frame));
      // Bu arada arka plana geçildiyse (ayrılıyorum dendi) cevap sayılmaz: dönüşte eş yine hemen yoklansın
      if (this.started && this.options.foreground?.() === true) this.markLive(peerId, true);
    } catch (error) {
      // Cevap yok (arka plandaki telefon, ağdan çıkan eş): bağlantı süresi dolar, yakınlığa eşitleme bakar. Eş yeni bir adreste
      // olabilir: tarama yenilenir (staleAddress)
      debugLog('yoklama cevapsız', shortId(peerId), String(error));
      this.staleAddress(peerId, entry.endpoint);
    } finally {
      this.probing.delete(peerId);
    }
  }

  private async syncRounds(vault: UnlockedVault, peerId: string, endpoint: PeerEndpoint): Promise<void> {
    const { engine } = vault;
    let rounds = 0;
    do {
      let outgoing: SealedEnvelope | null = await engine.startSync(peerId);
      while (outgoing) {
        const reply: PeerMessage | null = await this.options.network.exchange(endpoint, outgoing);
        if (reply && isPostFrame(reply)) throw new Error('Eşten beklenmeyen bir cevap geldi.');
        if (reply) this.heard(peerId);
        outgoing = reply ? await engine.receive(reply) : null;
      }
      rounds += 1;
    } while (engine.needsAnotherRound(peerId) && rounds < MAX_ROUNDS);
  }

  /**
   * Gelen mektuplar: kasa açıksa birleştirilir, kilitliyse gelen kutusuna (doluysa alınmaz). Dönen: sırayla alınan mektup
   * sayısı (ilk N alındı, gerisi yerinde kalsın); açık kasada hepsi (açılamayan da düşer, yeniden gelmesin). Geçici hatada
   * (isPermanent; imza doğrulayıcısı, 3.14; kasa kilitlendi, S11; depo yazılamadı, S15) o mektup ve sonrakiler alınmamış
   * sayılır, yerinde kalır: gönderen yeniden bırakır, bulutta kalan kilitliyse gelen kutusuna alınır. Buluttan gelen ve
   * yeni bir şey getiren mektubun göndericisi ulaştığını başka yoldan öğrenemez (confirm).
   */
  private async accept(letters: SealedEnvelope[], from: string, via: Route): Promise<number> {
    const vault = this.vault;
    if (!vault) return this.options.post.receive(letters, from, via);
    const senders = new Set<string>();
    const placed = new Set<string>();
    const ownStates = new Map<string, string>();
    const fresh = new Set<string>();
    let accepted = 0;
    let taken = letters.length;
    for (const [index, letter] of letters.entries()) {
      try {
        const { sender, status, changed, seen, boxes, inbox, introduced, sentAt } = await vault.engine.receiveLetter(letter);
        await this.noteSeenClaims(sender, seen, changed, inbox);
        if (introduced) await this.options.onIntroduced?.(introduced).catch(() => undefined);
        this.noteLetterBoxes(sender, boxes, sentAt);
        // Gönderenin kendi hali (geçişli bilginin kendi girdisi): doğrudan bilgi, onarım ona göre (Z1)
        const own = seen?.find((claim) => claim.by.includes(sender));
        if (own && !status) ownStates.set(sender, own.d);
        // Eş bu kutuya mektup bırakabiliyor (Z4): yalnız doğrulanmış gönderen
        if (via !== undefined && via !== 'lan') placed.add(sender);
        if (status) {
          await this.noteStatus(sender, status, via);
          continue;
        }
        senders.add(sender);
        accepted++;
        if (changed) fresh.add(sender);
      } catch (error) {
        if (!isPermanent(error)) {
          taken = index;
          break;
        }
        // Açılamayan ya da güvenilmeyen göndericinin mektubu düşer
      }
    }
    await this.recheck(fresh);
    for (const sender of placed) {
      if (!senders.has(sender) && via !== undefined && via !== 'lan') await this.options.onSynced(sender, { boxes: { [via]: this.now() } });
    }
    if (via !== 'lan') {
      // Yerel ağda bu bilgiyi kısa yoklama yazar; bulutta eşten en son bu yoldan haber alındı
      for (const sender of senders) await this.options.onSynced(sender, { at: this.now(), via, ...(via !== undefined && { boxes: { [via]: this.now() } }) });
      this.confirm(fresh, via);
      // Bulutta gönderenin kendi hali bu cihazınkiyle tutmuyorsa onda olmayanlar onarılır (Z1; yerel ağda posta yoklaması bakar)
      if (via !== undefined && ownStates.size > 0) {
        const { digest } = await this.snapshot();
        for (const [sender, theirs] of ownStates) if (theirs !== digest) await this.repairPeer(sender, via);
      }
    }
    if (accepted > 0) this.options.onChange();
    return taken;
  }

  /**
   * Durum mektubu: kısa özet bu cihazınkiyle aynıysa eş her şeyi almıştır, giden kutusu boşalır. Değilse (eşte henüz
   * gelmemiş bir değişikliğimiz ya da bize henüz gelmemiş bir değişikliği var) özet saklanır, eşten yeni değişiklik gelince
   * yeniden karşılaştırılır. Önceki sürümün mektubu bütün kasanın listesini taşır: ondan neyin ulaştığı hesaplanır.
   */
  private async noteStatus(peerId: string, status: LetterStatus, via?: Route, repairRoute: Route | undefined = via): Promise<void> {
    if (status.digest === undefined) {
      await this.options.post.prune(peerId, status);
      await this.noteReached(peerId, status, via);
      // Bütün liste: tam fark onarılır (Z1; eşin özetleri bir gündür tutmuyordu ya da önceki sürüm)
      if (repairRoute !== undefined) await this.repairPeer(peerId, repairRoute, { records: new Map(status.records), ops: new Set(status.ops) });
      return;
    }
    const { mine, digest, n } = await this.snapshot();
    if (digest === status.digest) {
      await this.settle(peerId, mine, via, n, digest);
      return;
    }
    this.peerDigests.set(peerId, { digest: status.digest, via });
    // Eşin özeti bu cihazın daha eski bir haliyse onu taşır (arrivals.ts)
    const evidence = await this.olderEvidence(peerId, status.digest);
    const diffAt = this.options.diffInfo?.(peerId)?.diffAt ?? this.now();
    await this.options.onSynced(peerId, { at: this.now(), ...(via && { via }), ...evidence, diffAt });
    this.options.onChange();
    // Eşin hali doğrudan bilindi, tutmuyor: onda olduğu bilinmeyenler onarılır; bir gündür tutmuyorsa bütün liste (Z1)
    if (repairRoute !== undefined && repairRoute !== 'lan') {
      await this.repairPeer(peerId, repairRoute);
      await this.sendFullList(peerId, repairRoute, diffAt);
    }
  }

  /**
   * Onarım (Z1; repair.ts): eşte olduğu doğrudan bilinmeyen sürümler ve işlemler, sıradan bir güncelleme mektubuyla (yolda
   * listesi yalnız bu cihaz ve eş). Bulutta aynı eşe en sık REPAIR_MS'de bir; yazanın mektubu eşin okuduğu kanıtlı kutuda hâlâ
   * duruyorsa (CloudPostService.senders) onun sürümleri yollanmaz. Onarımdan sonra eşin sırası ilerlemediyse beklenir
   * (REPAIR_BACKOFF_MS). Mektuplar giden kutusuna girer (yerel ağda hemen, bulutta sıradaki pompada gider), eşin sırası
   * geçince atılır; giden kutusunda bekleyen yeniden yollanmaz. exact: eşin bütün listesi. Yollanan mektup sayısı.
   */
  private async repairPeer(peerId: string, route: Route, exact?: RepairInput['exact']): Promise<number> {
    const vault = this.vault;
    if (!vault || !this.options.repairInput || !vault.engine.registry.isTrusted(peerId)) return 0;
    const now = this.now();
    const last = this.repairs.get(peerId);
    if (!exact && route !== 'lan' && last && now - last.checkedAt < REPAIR_MS) return 0;
    const input = await this.options.repairInput(peerId);
    if (!input || this.vault !== vault) return 0;
    const state: RepairState = last ? { ...last, checkedAt: now } : { checkedAt: now, sent: new Set(), wait: REPAIR_BACKOFF_MS };
    this.repairs.set(peerId, state);
    // Eşin ilerlemesi: doğrudan sırası, yoksa damga sınırı; ikisi de yoksa ölçülmüyor (bekleme katlanmaz)
    const progress = input.seq !== undefined ? `s${input.seq}` : input.through !== undefined ? `t${input.through}` : undefined;
    const stalled = state.sentAt !== undefined && progress !== undefined && state.progress === progress;
    const holding = !exact && stalled && now - (state.sentAt as number) < state.wait;
    await this.sealing;
    const queuedLetters = await this.options.post.lettersFor(peerId);
    const queued = {
      records: new Map(queuedLetters.flatMap((letter) => letter.records)),
      ops: new Set(queuedLetters.flatMap((letter) => letter.ops)),
    };
    const base: RepairInput = { peerId, ...input, queued, now, ...(exact && { exact }) };
    const versionOf = new Map(input.versions.map((version) => [version.id, version.hlc]));
    const recordKey = (id: string, hlc = versionOf.get(id)) => `r:${id}@${hlc}`;
    // İlerlemeyen eşe yollananlar beklemede yeniden gitmez; yeni adaylar gider
    const unsent = (ids: string[]) => (holding ? ids.filter((id) => !state.sent.has(recordKey(id))) : ids);
    let candidates = repairCandidates(base);
    // Bulutta bekleyen yazanlar yalnız (beklemeden sonra) yollanacak kayıt kaldıysa sorulur (Drive'da bir listeleme isteği)
    if (route !== 'lan' && unsent(candidates.records).length > 0) {
      const waiting = await this.waitingSenders(peerId, route);
      if (waiting) candidates = repairCandidates({ ...base, waiting: (writer) => waiting.has(writer) });
    }
    // Bekletilen aday: bulutta tıkta, beklemesi dolunca yeniden denenir (en erken sıklık sınırında, en geç REPAIR_DUE_MAX_MS)
    if (route !== 'lan') {
      if (candidates.settleUntil !== undefined) {
        this.repairDue.set(peerId, { kind: route, at: Math.min(Math.max(candidates.settleUntil, now + REPAIR_MS), now + REPAIR_DUE_MAX_MS) });
      } else {
        this.repairDue.delete(peerId);
      }
    }
    const recordIds = unsent(candidates.records);
    const opIds = holding ? candidates.ops.filter((opId) => !state.sent.has(`o:${opId}`)) : candidates.ops;
    if (recordIds.length === 0 && opIds.length === 0) return 0;
    const all = await vault.engine.recordsByIds(recordIds);
    let bytes = 0;
    const records = all.filter((record) => (bytes += JSON.stringify(record).length) <= REPAIR_MAX_BYTES);
    const ops = vault.engine.registry.getOpsByIds(opIds);
    const counter = this.options.arrival?.();
    const seq = counter !== undefined && counter < Number.MAX_SAFE_INTEGER ? counter : undefined;
    const covered = [this.options.selfId, peerId];
    const entries = [];
    const { table, told } = this.letterTable(peerId);
    for (const part of splitChange(records, ops)) {
      const envelope = await vault.engine.sealUpdate(peerId, part.records, part.ops, covered, table);
      const removals = part.ops.filter((op) => op.kind === 'remove').map((op) => op.opId);
      entries.push({
        peerId,
        letter: {
          envelope,
          records: part.records.map((record): [string, string] => [record.id, record.hlc]),
          ops: part.ops.map((op) => op.opId),
          ...(removals.length > 0 && { removals }),
          ...(seq !== undefined && { seq }),
        },
      });
    }
    if (await this.options.post.postMany(entries).then(() => true, () => false)) told();
    const sent = [...records.map((record) => recordKey(record.id, record.hlc)), ...ops.map((op) => `o:${op.opId}`)];
    if (holding) {
      // Beklerken giden yeni adaylar: bekleme ve penceresi değişmez
      sent.forEach((key) => state.sent.add(key));
    } else {
      // Gönderdik; eş yine ilerlemediyse (beklemesi doldu) bekleme iki katına çıkar, ilerlediyse baştan
      state.wait = stalled ? Math.min(state.wait * 2, REPAIR_BACKOFF_MAX_MS) : REPAIR_BACKOFF_MS;
      state.sentAt = now;
      state.progress = progress;
      state.sent = new Set(sent);
    }
    debugLog('onarım', shortId(peerId), String(records.length), String(ops.length));
    this.options.onChange();
    if (route !== 'lan') void this.pumpCloud();
    return entries.length;
  }

  /**
   * Eşin bulut kutusunda mektubu bekleyen gönderenler; bulut söyleyemiyorsa (iCloud) ya da eşin o kutudan okuduğu kanıtlı değilse
   * (Z4: mektup orada bekleyebilir ama eş almıyor olabilir) undefined: onarım hepsini yollar.
   */
  private async waitingSenders(peerId: string, kind: CloudKind): Promise<Set<string> | undefined> {
    const cloud = this.activeClouds().find((candidate) => candidate.kind === kind);
    if (!cloud?.senders) return undefined;
    if (this.options.boxEvidence) {
      const at = this.options.boxEvidence(peerId)?.[kind];
      if (at === undefined || this.now() - at > BOX_EVIDENCE_MS) return undefined;
    }
    try {
      return new Set(await cloud.senders(peerId));
    } catch {
      return undefined;
    }
  }

  /**
   * Özetler FULL_LIST_MS'dir tutmuyor: bu cihazın bütün listesi (önceki biçimdeki durum mektubu) eşe bir kez gider, eş tam
   * farkı onarır (noteReached). Sonra bir gün beklenir.
   */
  private async sendFullList(peerId: string, kind: CloudKind, diffAt: number): Promise<void> {
    const vault = this.vault;
    const now = this.now();
    if (!vault || now - diffAt < FULL_LIST_MS) return;
    const fullAt = this.options.diffInfo?.(peerId)?.fullAt;
    if (fullAt !== undefined && now - fullAt < FULL_LIST_MS) return;
    const cloud = this.activeClouds().find((candidate) => candidate.kind === kind);
    if (!cloud) return;
    try {
      const { table, told } = this.letterTable(peerId);
      const envelope = await vault.engine.sealStatus(peerId, table, true);
      if (!this.activeClouds().includes(cloud)) return;
      await cloud.send(peerId, [{ id: envelope.epk, envelope, from: this.options.selfId }]);
      told();
      await this.options.onSynced(peerId, { fullAt: now });
    } catch {
      // Bir sonraki tutmayan özette yeniden denenir
    }
  }

  /**
   * Mektubun geçişli bilgisi (seen.ts). Mektup kasayı değiştirdiyse yeni hal önce özet halkasına girer (snapshot): gönderenin
   * kendi hali çoğu zaman bu cihazın mektuptan sonraki halidir, halka onu henüz bilmezse iddia düşerdi (B3; halka önceden
   * değişiklik olayından sonra, mektup işlendikten sonra yazılıyordu).
   */
  private async noteSeenClaims(sender: string, seen: SeenClaim[] | undefined, changed: boolean, inbox?: InboxReport): Promise<void> {
    if (inbox) await this.options.onInbox?.(sender, inbox).catch(() => undefined);
    if (!seen) return;
    if (changed) await this.snapshot().catch(() => undefined);
    await this.options.onSeen?.(sender, seen).catch(() => undefined);
  }

  /**
   * Mektubun söylediği okunan kutular (POSTA_VE_BULUT.md 3.12 › Okunan kutular): gönderen mektubun mührüyle doğrulandı, bilgi
   * onun kendisi hakkındadır. Mühürlendiği an (gönderenin saati) yalnız onun söyleyişlerini sıralar: geç gelen eski mektup
   * yenisini ezmez. Mektupları almayı bekletmez (okur listesine bakabilir): sırayla, arkadan işlenir.
   */
  private noteLetterBoxes(sender: string, boxes: string[] | undefined, sentAt: number | undefined, receivedAt?: number): void {
    if (boxes === undefined) return;
    this.boxesWork = this.boxesWork.then(() => this.noteBoxes(sender, boxes, sentAt, receivedAt)).catch(() => undefined);
  }

  /**
   * Eşin söylediği okunan kutular (yalnız onun doğrulanmış mesajından). Söyleyiş değiştiyse ve bu cihazın kullandığı bir kutu
   * listede yoksa okur işaretlerine bakılır: işareti duruyorsa eş o kutuyu reddediyor (denies; izni düştü), durmuyorsa eş
   * bağlı değil (işaret belirince yol açılır). İşaretsiz kutu (iCloud) listede yoksa reddedilir. sentAt: söyleyişin eşin saatiyle
   * anı (mektup, çerçeve; önceki sürümün isteğinde yok): yalnız eşin söyleyişleri arasında karşılaştırılır, diskte de saklanır
   * (readsSaidAt: yeniden açılışta geç gelen eski mektup daha yenisini ezmesin). An, eşin bilinen saat farkı ve payla sınırlanır
   * (saidBound); sınırı aşan eski an geçersizdir: saati ileri eşin anı düzelen sonraki söyleyişlerini durdurmaz. Bu söyleyişin
   * varışından (receivedAt: gelen kutusundaki mektubun alındığı an; yoksa şimdi) SAID_ORDER_MS'den daha önce varan an da
   * sıralamaz (yeni saat dönemi: bayat saat farkı, saati geri alınan eş). Söylendiği an
   * (readsAt, okur işaretinin anıyla karşılaştırılır) bu cihazın saatiyle varıştır: iki saat karışmaz. Okur işaretine bakarken
   * daha yeni bir söyleyiş geldiyse eskisi yazılmaz (boxesGen).
   */
  private async noteBoxes(peerId: string, boxes: string[], sentAt?: number, receivedAt?: number): Promise<void> {
    const reads = knownBoxes(boxes);
    const at = this.now();
    // Söyleyişin bu cihaza vardığı an: gelen kutusundaki mektubun alındığı an (kasa kilitliyken bekledi), yoksa şimdi
    const arrived = typeof receivedAt === 'number' && Number.isFinite(receivedAt) ? Math.min(receivedAt, at) : at;
    const bound = this.saidBound(peerId);
    const said = sentAt === undefined ? undefined : Math.min(sentAt, bound);
    const previous = this.options.readsOf?.(peerId);
    // Önceki an sınırı aşmıyorsa ve bu söyleyiş ondan en çok SAID_ORDER_MS sonra vardıysa sıralar (önce vardıysa da); yoksa yeni
    // saat dönemi
    const valid = (value: number | undefined, heard: number | undefined) =>
      typeof value === 'number' && Number.isFinite(value) && value <= bound && typeof heard === 'number' && arrived - heard < SAID_ORDER_MS ? value : -Infinity;
    const saidBefore = Math.max(valid(this.boxesSaidAt.get(peerId), this.boxesHeardAt.get(peerId)), valid(previous?.readsSaidAt, previous?.readsHeardAt ?? previous?.readsAt));
    // Daha eski söyleyiş (geç gelen mektup) yenisini ezmez
    if (at < (this.boxesHeardAt.get(peerId) ?? -Infinity) || (said !== undefined && said < saidBefore)) return;
    const gen = (this.boxesGen.get(peerId) ?? 0) + 1;
    this.boxesGen.set(peerId, gen);
    this.boxesHeardAt.set(peerId, at);
    const latest = said === undefined ? undefined : Math.max(said, saidBefore);
    if (latest !== undefined) this.boxesSaidAt.set(peerId, latest);
    // Aynı söyleyiş yazılmaz (her konuşmada gelir); yalnız anı ilerler (diskte de)
    if (previous?.reads?.join(',') === reads.join(',')) {
      if (latest !== undefined) await this.options.onSynced(peerId, { readsSaidAt: latest, readsHeardAt: at }).catch(() => undefined);
      return;
    }
    const missing = this.activeClouds().filter((cloud) => !reads.includes(cloud.kind));
    const marked = missing.some((cloud) => cloud.readers) ? await this.cloudReaders(true).catch(() => this.readers?.ids ?? new Map<CloudKind, Set<string>>()) : undefined;
    if (this.boxesGen.get(peerId) !== gen) return;
    const denies = missing.filter((cloud) => !cloud.readers || marked?.get(cloud.kind)?.has(peerId)).map((cloud) => cloud.kind);
    // İşaret söyleyiş anında duruyordu: bu bakışta "belirmiş" sayılmaz (söyleyişten yeni değil)
    denies.forEach((kind) => this.markerAt.delete(`${kind}:${peerId}`));
    await this.options.onSynced(peerId, { reads, readsAt: at, denies, ...(latest !== undefined && { readsSaidAt: latest, readsHeardAt: at }) }).catch(() => undefined);
  }

  /** Eşin söyleyiş anının üst sınırı: bu cihazın saati, eşin bilinen saat farkı (posta cevabı ya da etkileşimli tur) ve pay. */
  private saidBound(peerId: string): number {
    const offset = this.clockOffsets.get(peerId) ?? this.vault?.engine.clockOffsetWith(peerId) ?? 0;
    return this.now() + offset + SAID_SLACK_MS;
  }

  /** Eşin daha önce tutmayan kısa özeti, ondan gelen yeni değişikliklerden sonra yeniden karşılaştırılır. */
  private async recheck(peerIds: Set<string>): Promise<void> {
    const waiting = Array.from(peerIds).filter((peerId) => this.peerDigests.has(peerId));
    if (waiting.length === 0) return;
    const { mine, digest, n } = await this.snapshot();
    for (const peerId of waiting) {
      const theirs = this.peerDigests.get(peerId);
      if (theirs?.digest === digest) await this.settle(peerId, mine, theirs.via, n, digest);
    }
  }

  /**
   * Yeni değişiklik getiren mektupların göndericileri, değişikliklerinin ulaştığını öğrenir: aynı ağdaysa kısa yoklamayla
   * (o da bu cihazın kısa özetini görür), değilse buluttan kısa durum mektubuyla. Yakında sayılan eş haber vermeden
   * ağdan çıkmış olabilir (Wi-Fi kapandı): yoklama ulaşamazsa bilgi buluttan gider. Aynı değişikliğin ikinci kopyası
   * (aktarma) ve durum mektubu yanıtlanmaz. via: mektubun geldiği bulut (gelen kutusundakilerin yolu bilinmez).
   */
  private confirm(senders: Set<string>, via?: CloudKind): void {
    for (const sender of senders) {
      if (this.options.autoSync() && this.nearby.has(sender)) {
        this.lanConfirms.set(sender, via ?? this.lanConfirms.get(sender));
        void this.syncWith(sender, false);
      } else this.queueTell(sender, { confirm: true, ...(via !== undefined && { via }) });
    }
  }

  /**
   * Durum mektubu sadece buluttan gider: mektubun geldiği buluttan, yolu bilinmiyorsa eşin bulutundan. Bulut yoksa 'none'
   * (söyleme kuyruğu bilgiyi giden kutusuna yazar), gidemediyse 'failed'.
   */
  private async sendStatus(vault: UnlockedVault, peerId: string, via?: CloudKind): Promise<'sent' | 'none' | 'failed'> {
    const peer = this.secrets.peers.find((entry) => entry.info.deviceId === peerId);
    const cloud = via
      ? this.activeClouds().find((candidate) => candidate.kind === via)
      : peer && this.routeFor(peer.info, this.readers?.ids ?? new Map());
    if (!cloud) return 'none';
    try {
      const { table, told } = this.letterTable(peerId);
      const envelope = await vault.engine.sealStatus(peerId, table);
      // Mühür sırasını beklerken bulut kapatıldıysa mektup ondan gitmez (okunan kutuları mühür anında okunur: kapanan kutuyu
      // söylemeyen mektup kapanan kutudan gidiyordu)
      if (!this.activeClouds().includes(cloud)) return 'none';
      await cloud.send(peerId, [{ id: envelope.epk, envelope, from: this.options.selfId }]);
      told();
      return 'sent';
    } catch (error) {
      // Ulaştı bilgisi bir sonraki mektupta ya da yerel ağda gelir; okunan kutu duyurusu sonraki turda yeniden denenir
      debugLog('durum mektubu gönderilemedi', shortId(peerId), error);
      return 'failed';
    }
  }

  /**
   * Değişiklik her eşe ayrı mühürlenir, giden kutusuna tek yazmayla girer. Başka cihazdan gelen değişiklik yalnız mektubu
   * yolda olmayan eşlere aktarılır (gönderen ve mektubun "yolda" dediği cihazlar atlanır): değişikliği yapan cihaz
   * ulaşabildiği eşlere kendisi gönderir, aktarma ancak onun ulaşamadığı eşe gider (ör. evden uzaktaki iPhone'un değişikliği
   * bulutu olmayan tablete Mac üzerinden). Mektuba bu cihazın ulaşabildiği eşler de yazılır: sonraki cihaz onlara aktarmaz.
   * Önceki sürümün mektubunda ve etkileşimli turda liste yoktur: değişiklik gönderen dışındaki herkese aktarılır.
   * Eşin henüz bildiğini söylemediği cihaz çıkarmaları her mektupla yeniden gider, çıkarılan cihazlar da "yolda" yazılır
   * (inceleme bulgusu S10): çıkarma mektubu bulut kutusundan silinse de eş çıkarmayı sonraki mektupla öğrenir ve çıkarılan
   * cihaza aktarmaz; önceki sürüm de listeye uyar.
   * Eşin kendi yazdığı kayıtlar (damganın düğüm kimliği cihaz kimliğidir) ve kendi yaptığı işlemler ona gitmez (inceleme
   * bulgusu S6): turla gelen değişiklikte "yolda" listesi yoktur, yazana geri dönüyordu. Ona gidecek bir şey kalmayan eşe
   * mektup yazılmaz.
   */
  private queueLetters(vault: UnlockedVault, change: EngineChange): void {
    if (change.records.length === 0 && change.ops.length === 0) return;
    this.sealing = this.sealing.then(async () => {
      // Mühürlendiği andaki geliş sırası (değişiklik saklandı, sayaç onu geçti): eş bu cihazın en az bu sıradaki bir halini
      // taşıdığı doğrudan bilinince mektup atılır (postOffice.pruneArrived). Sayaç dolduysa yazılmaz: bugünkü kurallar
      const counter = this.options.arrival?.();
      const seq = counter !== undefined && counter < Number.MAX_SAFE_INTEGER ? counter : undefined;
      // Kendi değişikliğinin damgası mektuplarla aynı yazmada ilerler (inceleme bulgusu S18; eş olmasa da)
      const sealedThrough = change.from === undefined ? this.ownLatest(change.records, change.ops) : undefined;
      const skip = new Set([this.options.selfId, ...(change.from ? [change.from] : []), ...(change.covered ?? [])]);
      const targets = vault.engine.registry.trustedPeers().filter((peer) => !skip.has(peer.deviceId));
      const reachable = targets.filter((peer) => this.reachable(peer)).map((peer) => peer.deviceId);
      const known = new Set(change.ops.map((op) => op.opId));
      const entries = [];
      // Mektuplar giden kutusuna girince bilgi söylenmiş sayılır
      const tolds: Array<() => void> = [];
      for (const peer of targets) {
        const { records, ops: changeOps } = changeFor(peer.deviceId, change.records, change.ops);
        if (records.length === 0 && changeOps.length === 0) continue;
        // Büyük değişiklik birden çok mektuptur (inceleme bulgusu S5)
        const parts = splitChange(records, changeOps);
        try {
          const pending = (await this.options.post.pendingRemovals(peer.deviceId)).filter((opId) => !known.has(opId));
          // Cihaz çıkarma her mektupta: eş bildiğini söyleyene kadar arayüzde görünür, kaybolursa daha sık yeniden bırakılır (H7)
          const removed = [...changeOps, ...vault.engine.registry.getOpsByIds(pending)].filter(
            (op) => op.kind === 'remove' && op.actor.deviceId !== peer.deviceId
          );
          const covered = [...new Set([...skip, ...removed.map((op) => op.targetId), ...reachable])];
          const { table, told } = this.letterTable(peer.deviceId);
          tolds.push(told);
          for (const part of parts) {
            const ops = [...new Map([...part.ops, ...removed].map((op) => [op.opId, op])).values()];
            const envelope = await vault.engine.sealUpdate(peer.deviceId, part.records, ops, covered, table);
            const removals = ops.filter((op) => op.kind === 'remove').map((op) => op.opId);
            // Bu cihazın başka bir cihazı eklemesi: yeni cihazı diğerlerine yalnız bu cihaz tanıtabilir, eş bildiğini söyleyene
            // kadar arayüzde görünür (POSTA_VE_BULUT.md 3.8 › Yeni cihazın duyurusu). Yalnız giden kutusunda; zarf aynı. Yeni
            // cihazın kendisine giden mektupta sayılmaz: eklemeyi eşleşmede aldı
            const adds = ops
              .filter((op) => op.kind === 'add' && op.actor.deviceId === this.options.selfId && op.targetId !== this.options.selfId && op.targetId !== peer.deviceId)
              .map((op) => op.opId);
            const records = part.records.map((record): [string, string] => [record.id, record.hlc]);
            entries.push({
              peerId: peer.deviceId,
              letter: {
                envelope,
                records,
                ops: ops.map((op) => op.opId),
                ...(removals.length > 0 && { removals }),
                ...(adds.length > 0 && { adds }),
                ...(seq !== undefined && { seq }),
              },
            });
          }
        } catch {
          // Eş bu arada listeden çıkarılmış olabilir
        }
      }
      if (await this.options.post.postMany(entries, sealedThrough).then(() => true, () => false)) tolds.forEach((told) => told());
      if (change.from !== undefined) {
        const relayed = [...new Set(entries.map((entry) => entry.peerId))];
        // Borç: değişikliğin sahibi bu cihazlara ulaşamadı, onlara bu cihaz götürüyor. Durumları değişince sahibine söylemek acil
        if (seq !== undefined) this.tells.owe(change.from, relayed, seq, this.now());
        this.relaySoon(relayed);
      }
      // Yoldaki mektuplar arayüze yansısın (cihaz çıkarma uyarısı; inceleme bulgusu H7): görünüm mühürlemeden önce kurulmuştu
      if (entries.length > 0) this.options.onChange();
    });
  }

  /** Bu cihazın yazdığı kayıtların ve yaptığı işlemlerin en yeni damgası; yoksa undefined. */
  private ownLatest(records: ReadonlyArray<{ hlc: string }>, ops: readonly RegistryOp[]): string | undefined {
    const selfId = this.options.selfId;
    const stamps = [
      ...records.map((record) => record.hlc).filter((hlc) => HybridLogicalClock.nodeIdOf(hlc) === selfId),
      ...ops.filter((op) => op.actor.deviceId === selfId).map((op) => op.hlc),
    ];
    return stamps.reduce<string | undefined>((latest, hlc) => (latest === undefined || HybridLogicalClock.compare(hlc, latest) > 0 ? hlc : latest), undefined);
  }

  /**
   * Diske yazılmış ama mektubu kurulmadan kalan kendi değişiklikleri (inceleme bulgusu S18): kaydedip hemen kapatılan
   * uygulamada (iOS) mühürleme yarıda kalır; değişiklik buluttan eşitlenen eşe, iki kasa aynı ağda açıkken karşılaşana kadar
   * gitmezdi. Kasa açılınca, mektupları kurulan son kendi damgasından yeni kayıtlar (silmeler dahil) ve işlemler yeni
   * yapılmış gibi mühürlenir. Damga yoksa (önceki sürümün kutusu) bugünkü en yeni kendi damgası yazılır, mektup kurulmaz.
   */
  async resealOwn(): Promise<void> {
    const vault = this.vault;
    if (!vault) return;
    const selfId = this.options.selfId;
    const sealed = await this.options.post.sealedThrough();
    const newer = (hlc: string) => sealed === undefined || HybridLogicalClock.compare(hlc, sealed) > 0;
    const own = vault.engine.knowledge().records.filter(([, hlc]) => HybridLogicalClock.nodeIdOf(hlc) === selfId && newer(hlc));
    const ops = vault.engine.registry.getOps().filter((op) => op.actor.deviceId === selfId && newer(op.hlc));
    if (own.length === 0 && ops.length === 0) return;
    if (sealed === undefined) {
      await this.options.post.postMany([], this.ownLatest(own.map(([, hlc]) => ({ hlc })), ops));
      return;
    }
    const records = await vault.engine.recordsByIds(own.map(([id]) => id));
    if (this.vault !== vault) return;
    this.queueLetters(vault, { records, ops });
    // Yeni değişiklik gibi gönderilir: kasa açılırken ağ zaten açıksa (kilitli kipte sürer) açılış turu yoktur. Önceden
    // kilitlenmeden önceki değişikliğin 1,5 sn'lik zamanlayıcısı açılıştan sonra dolup götürüyordu (tesadüfen), yoksa mektup
    // eşitleme turunu (30 sn) bekliyordu
    this.deliverSoon();
  }

  /**
   * Bu cihazın mektubu eşe şu an bir yoldan gider mi: aynı ağda (otomatik eşitleme açık) ya da sorunsuz bir bulut kutusu
   * (iki Apple cihazı arasında iCloud, Drive'dan okuyan eşe Drive; depolama dolu ya da hesap yoksa gitmez). Yolu olmayan
   * eşin mektubu giden kutusunda bekler: o zaman değişikliği alan cihazlar da ona aktarır, ilk ulaşan götürür.
   */
  private reachable(peer: DevicePublicInfo): boolean {
    if (!this.started) return false;
    if (this.options.autoSync() && this.nearby.has(peer.deviceId)) return true;
    const cloud = this.routeFor(peer, this.readers?.ids ?? new Map());
    if (cloud === undefined || this.cloudIssues.has(cloud.kind)) return false;
    // Kanıtsız bulut yolu (Z4): okuyucu işareti ya da "Apple cihazı iCloud okur" varsayımı yetmez; eş son yedi günde bu
    // kutudan almalı ya da buraya bırakmalı. Yoksa değişikliği alan cihazlar da ona aktarır (mektup yine kutuya bırakılır)
    if (!this.options.boxEvidence) return true;
    const at = this.options.boxEvidence(peer.deviceId)?.[cloud.kind];
    return at !== undefined && this.now() - at <= BOX_EVIDENCE_MS;
  }

  /**
   * Eşin bütün listesinden (önceki sürümün durum mektubu, telefonların arka plan alıcılarının kısa özetsiz `getir` isteği)
   * bu cihazdaki kayıtların ona ne kadarının ulaştığı: geliş sırasına göre önek (eşin sırası; eşte olmayan ilk sürüme kadar,
   * aynı yazmada saklananlar birlikte; hepsi ondaysa sayacın listeden önceki değeri) ve önceki sürümün okuduğu damga
   * öneki. Eşin sırası yalnız göstergeler içindir: mektuplar bu bilgiyle değil eşin listesiyle atılır (prune). via: özet
   * hangi yoldan geldi (gelen kutusundaki mektubun yolu bilinmez).
   */
  private async noteReached(peerId: string, theirs: LetterStatus, via?: Route): Promise<void> {
    const known = new Map(theirs.records);
    const has = (id: string, hlc: string) => {
      const their = known.get(id);
      return their !== undefined && HybridLogicalClock.compare(their, hlc) >= 0;
    };
    const counter = this.options.arrival?.();
    const arrivals = counter === undefined ? undefined : await this.options.arrivals?.();
    let seq: number | undefined;
    if (counter !== undefined && arrivals) {
      const sorted = arrivals.filter((record) => isRecordId(record.id)).sort((a, b) => a.n - b.n);
      const missing = sorted.findIndex((record) => !has(record.id, record.hlc));
      if (missing === -1) seq = counter;
      else {
        // Eksik sürümle aynı yazmada saklananlar da önekten çıkar
        const stop = sorted[missing].n;
        const covered = sorted.filter((record) => record.n < stop);
        seq = covered.length > 0 && Number.isSafeInteger(covered[covered.length - 1].n) ? covered[covered.length - 1].n : undefined;
      }
    }
    const mine = (await this.options.knowledge()).records.sort(([, a], [, b]) => HybridLogicalClock.compare(a, b));
    let through: string | undefined;
    for (const [id, hlc] of mine) {
      if (!has(id, hlc)) break;
      through = hlc;
    }
    await this.options.onSynced(peerId, { at: this.now(), ...(through && { through }), ...(via && { via }), ...(seq !== undefined && { seq }) });
    // "Henüz sadece bu cihazda" göstergesi güncellensin
    this.options.onChange();
  }

  private async advertisement(): Promise<DiscoveryAdvertisement> {
    const advertisement = await this.discovery.advertisement();
    if (!this.invite) return advertisement;
    return { ...advertisement, txt: { ...advertisement.txt, ...(await this.invite.session.advertisementTxt()) } };
  }

  private async refreshAdvertisement(): Promise<void> {
    if (this.supported && this.started) {
      await this.options.network.updateAdvertisement(await this.advertisement());
    }
  }

  private currentEpoch(): number {
    return Math.floor(this.now() / DISCOVERY_EPOCH_MS);
  }
}

/** İş verilen sürede bitmezse hata (iş arka planda sürebilir; sonucu atılır). Zamanlayıcı her durumda temizlenir. */
function within<T>(task: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error('Bulut zamanında cevap vermedi.')), ms);
  });
  return Promise.race([task, deadline]).finally(() => clearTimeout(timer));
}
