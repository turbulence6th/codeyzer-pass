import {
  DISCOVERY_EPOCH_MS,
  EngineClosedError,
  EnvelopeError,
  HybridLogicalClock,
  isPostFrame,
  knowledgeDigest,
  openPostReply,
  openPostRequest,
  PeerDiscovery,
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
  Knowledge,
  LetterStatus,
  PairingReceipt,
  PairingSession,
  PostFrame,
  PostReply,
  PostRequest,
  RegistryOp,
  SealedEnvelope,
  SyncEngine,
} from '../core';
import type { PeerEndpoint, PeerMessage, PeerNetworkService } from '../services/peerNetwork/PeerNetworkService';
import { CLOUD_SEND_LIMITS, cloudIssueOf } from '../services/cloudPost/CloudPostService';
import type { CloudIssue, CloudKind, CloudPostService } from '../services/cloudPost/CloudPostService';
import { changeFor, cloudBatches, splitChange } from './letterBatches';
import type { NetworkSecrets, PeerSecret } from './networkSecrets';
import type { InboxLetter, PostOffice } from './postOffice';

const TICK_MS = 30_000;
const CHANGE_DEBOUNCE_MS = 1_500;
/**
 * Yakındaki eşle değişiklik olmasa da kısa özetler bu aralıkla karşılaştırılır (güvenlik yoklaması): kaybolan bir mektup
 * ya da onarılacak bir kayıt varsa fark böyle bulunur. Çiftin küçük kimliklisi yoklar; öbürü ancak o bu kadar susarsa.
 */
const CHECK_MS = 5 * 60_000;
const FOLLOWER_CHECK_MS = 7 * 60_000;
/** Bu süre konuşulmayan eş yakından düşer (ilanı değişmez; yoklamalar arasında yakında kalır). */
const NEARBY_TTL_MS = 10 * 60_000;
/** Aynı eşe en sık bu aralıkla durum mektubu gider (ilki beklemeden): art arda gelen değişikliklere tek mektup. */
const STATUS_MS = 60_000;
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
 * E12). Durum mektubu aynı eşe dakikada birden sık gitmez (STATUS_MS): iki dakika en az iki fırsat. Alıcı kilitliyse durum
 * mektubu gelmez, gösterge "kasası açılınca işlenecek" kalır; süre bitince olağan aralığa (fetchInterval) dönülür.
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

/** Bir eşle yapılan son eşitleme. */
export interface PeerSyncInfo {
  at: number;
  /** Bu cihazdaki kayıtların bu HLC'ye kadar olanlarının hepsi karşı tarafa ulaştı. */
  through?: string;
  /** Eşten en son hangi yoldan haber alındı. */
  via?: Route;
}

type Route = 'lan' | CloudKind;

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
  onChange(): void;
  /**
   * Bulut mektupları reddediyor (depolama dolu, hesap yok) ya da artık reddetmiyor (undefined). Gönderim ya da kutuya
   * bakış geçince kalkar; depolama dolu uyarısı bırakılacak mektup kalmayınca da kalkar (okumayı engellemez).
   */
  onCloudIssue?(kind: CloudKind, issue: CloudIssue | undefined): void;
  now?: () => number;
  /** Tur aralığı (varsayılan yarım dakika). Testler kısaltır, saati `now` ile ilerletir. */
  tickMs?: number;
  /** Kullanıcının son etkinliği (dokunuş, tuş, kilit açma): Drive kutusuna bakma aralığı buna göre kısalır. */
  userActiveAt?(): number;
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
  private readonly running = new Set<string>();
  private readonly now: () => number;
  private secrets: NetworkSecrets;
  private vault?: UnlockedVault;
  private stopWatching?: () => void;
  private sealing: Promise<void> = Promise.resolve();
  private invite?: Invite;
  private stopBrowsing?: () => void;
  private tickTimer?: ReturnType<typeof setInterval>;
  private changeTimer?: ReturnType<typeof setTimeout>;
  private epoch = -1;
  /** Eşle yerel ağda son konuşma (bu cihazın ya da eşin isteği): güvenlik yoklaması buna göre. */
  private readonly lastContact = new Map<string, number>();
  /** Eşin saat farkı (ms, pozitif: eş ileride), posta cevabındaki saatinden ölçülür (yalnız gösterim; S15). */
  private readonly clockOffsets = new Map<string, number>();
  /** Eşten gelip cevaplanan posta isteklerinin kimlikleri, eklenme sırasıyla (REMEMBERED_REQUESTS; S22). */
  private readonly answeredRequests = new Map<string, Set<string>>();
  /** Eşin durum mektubundaki kısa özet bizimkiyle tutmadı: eşten yeni değişiklik gelince yeniden karşılaştırılır. */
  private readonly peerDigests = new Map<string, { digest: string; via?: Route }>();
  /** Gönderilecek durum mektupları (eş → bulut; gelen kutusundaki mektubun yolu bilinmez) ve son gönderilenler. */
  private readonly statusDue = new Map<string, CloudKind | undefined>();
  private readonly lastStatus = new Map<string, number>();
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
    await this.options.network.serve(await this.advertisement(), (message) => this.handle(message));
    this.stopBrowsing = await this.options.network.browse(
      (endpoint) => void this.onFound(endpoint),
      (address) => this.onLost(address)
    );
    this.tickTimer = setInterval(() => void this.tick(), this.options.tickMs ?? TICK_MS);
    this.stopIncoming = this.options.clouds.map((cloud) => cloud.onIncoming(() => void this.pumpCloud(true)));
    void this.pumpCloud(true);
  }

  async stop(): Promise<void> {
    if (!this.started) return;
    this.started = false;
    clearInterval(this.tickTimer);
    clearTimeout(this.changeTimer);
    this.stopBrowsing?.();
    this.stopBrowsing = undefined;
    this.stopIncoming.forEach((stopListening) => stopListening());
    this.stopIncoming = [];
    this.invite = undefined;
    this.nearby.clear();
    this.dropped.clear();
    this.lastContact.clear();
    if (this.supported) await this.options.network.stop();
  }

  /**
   * Bilgisayar uykudan uyandı (inceleme bulgusu S3): uykuda ağ gider, yakındaki eşler süresi dolunca düşer ve yalnız yeni
   * bir "bulundu" olayıyla ya da eşin isteğiyle geri gelirdi. Keşif dönemine göre ilan yenilenir, süresi dolan eşler düşer;
   * tarama yeniden kurulur (ağ katmanı bildiği eşleri yeniden bildirir, bekleyen mektup gider) ve bulut kutusuna bakılır.
   * Kasa kilitliyken de çalışır. Ağ katmanı da kendini yeniler (masaüstünün ana süreci, DesktopNetwork.wake).
   */
  async wake(): Promise<void> {
    if (!this.started) return;
    this.activityAt = this.now();
    await this.tick();
    if (!this.started) return;
    this.stopBrowsing?.();
    this.stopBrowsing = undefined;
    const stop = await this.options.network.browse(
      (endpoint) => void this.onFound(endpoint),
      (address) => this.onLost(address)
    );
    if (this.started && !this.stopBrowsing) this.stopBrowsing = stop;
    else stop();
    await this.pumpCloud(true);
  }

  /** Kasa açıldı: değişiklikler eşlere mühürlenip giden kutusuna konur, etkileşimli eşitleme mümkün olur. */
  attach(vault: UnlockedVault): void {
    this.stopWatching?.();
    this.vault = vault;
    this.stopWatching = vault.engine.onChange((change) => this.queueLetters(vault, change));
    // Kilitliyken buluta gelen mektuplar artık hemen açılabilir
    void this.pumpCloud(true);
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
    for (const map of [this.dropped, this.lastContact, this.peerDigests, this.statusDue, this.lastStatus, this.lanConfirms, this.clockOffsets]) {
      for (const peerId of Array.from(map.keys())) {
        if (!trusted.has(peerId)) map.delete(peerId);
      }
    }
    await this.refreshAdvertisement();
  }

  isNearby(deviceId: string): boolean {
    return this.nearby.has(deviceId);
  }

  isSyncing(deviceId: string): boolean {
    return this.running.has(deviceId);
  }

  /**
   * Eşin saatinin bu cihazınkinden farkı (ms, pozitif: eş ileride): yerel ağdaki son posta alışverişinin cevabından, kasa
   * kilitliyken de ölçülür (inceleme bulgusu S15). Önceki sürümün eşinde yok (etkileşimli tur ölçer, motor).
   */
  clockOffsetWith(deviceId: string): number | undefined {
    return this.clockOffsets.get(deviceId);
  }

  /**
   * Yerel değişiklik veya cihaz listesi değişikliğinden sonra kısa beklemeyle eşitler. İlan değişmez: yalnız eş listesi
   * (updateSecrets), keşif dönemi ve eşleştirme daveti değiştirir.
   */
  changed(): void {
    this.activityAt = this.now();
    clearTimeout(this.changeTimer);
    // Önce yerel ağ; ulaşılamayan eş yakından düşer ve mektubu hemen buluta bırakılır
    this.changeTimer = setTimeout(() => void this.syncNearby().then(() => this.pumpCloud()), CHANGE_DEBOUNCE_MS);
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
   * başlamadı) beklenmez. Bu arada yakına gelen eşe de gider: kesilen alışveriş ve yükleme aralıkla yeniden denenir. Dönen:
   * mektubu bırakılamayan eşler. Kasa önce bırakılmalı (detach): ayrılış bu cihazda uygulanmadığı için etkileşimli tur
   * onu geri getirirdi; eşten gelen mektup gelen kutusuna girer, kasayla silinir.
   */
  async leave(letters: Array<{ peerId: string; envelope: SealedEnvelope }>, opId: string, waitMs: number): Promise<string[]> {
    const { post } = this.options;
    await post.postMany(letters.map(({ peerId, envelope }) => ({ peerId, letter: { envelope, records: [], ops: [opId], removals: [opId] } })));
    const pending = new Map(letters.map(({ peerId, envelope }) => [peerId, envelope.epk]));
    if (!this.started) return Array.from(pending.keys());
    this.leaving = true;
    try {
      const send = () => {
        for (const peerId of pending.keys()) void this.syncWith(peerId, true);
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
        const unreachable = (peerId: string) => !this.nearby.has(peerId) && this.cloudRoute(peerId) === undefined;
        if (pending.size < letters.length && waited >= LEAVE_GRACE_MS && Array.from(pending.keys()).every(unreachable)) break;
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
      if ((await this.options.post.retryTaken()) > 0) this.options.onChange();
      const readers = await this.cloudReaders(fetch);
      for (const cloud of this.activeClouds()) {
        // Bir bulutun hatası diğerini durdurmaz; bir sonraki turda yeniden denenir
        await within(this.pumpOne(cloud, readers, fetch), CLOUD_PUMP_MS).catch(() => undefined);
      }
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

  /** Eşin mektupları hangi buluttan gider: okuyucusu bilinen bulutta eş listede olmalı, iCloud'u Apple cihazları okur. */
  private routeFor(peer: DevicePublicInfo, readers: Map<CloudKind, Set<string>>): CloudPostService | undefined {
    return this.activeClouds().find((cloud) => {
      const known = readers.get(cloud.kind);
      if (known) return known.has(peer.deviceId);
      return !cloud.readers && (peer.platform === 'ios' || peer.platform === 'macos');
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
        this.reportCloudIssue(cloud.kind, undefined);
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
    const letters = await this.watchIssue(cloud.kind, () => cloud.fetch(selfId));
    // Kutuya bakılabildi: hesap sorunu yok
    if (this.cloudIssues.get(cloud.kind) === 'account') this.reportCloudIssue(cloud.kind, undefined);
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
    for (const [from, group] of groups) {
      const count = await this.accept(group.map((letter) => letter.envelope), from, cloud.kind);
      received.push(...group.slice(0, count).map((letter) => letter.id));
    }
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
    if (this.cloudIssues.get(kind) === issue) return;
    if (issue) this.cloudIssues.set(kind, issue);
    else this.cloudIssues.delete(kind);
    this.options.onCloudIssue?.(kind, issue);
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
    for (const { peerId, letters } of waiting) {
      const ids = letters.map((letter) => letter.envelope.epk);
      const left = new Set(await cloud.remaining(peerId, ids));
      const gone = ids.filter((id) => !left.has(id));
      if (gone.length === 0) continue;
      // Yalnız ipucu (inceleme bulgusu H7): kutuya erişen biri de silebilir; alıcı bildiğini söylemezse yeniden bırakılır
      await post.markTaken(peerId, gone);
      taken = true;
    }
    if (taken) this.options.onChange();
    return taken;
  }

  /**
   * Yakındaki bütün eşlerle eşitler (değişiklik, kilit açılışı, elle eşitleme). manual true ise otomatik eşitleme kapalı
   * olsa da çalışır. Değişiklik yoksa bu bir kısa yoklamadır.
   */
  async syncNearby(manual = false): Promise<void> {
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
    this.markSeen(peerId);
    const unlocked = this.vault !== undefined;
    if (request.type === 'getir') {
      // Mühürlenmekte olan mektuplar da bu cevaba girsin
      await this.sealing;
      if (request.digest !== undefined) {
        const { digest, same } = await this.compare(peerId, request.digest);
        const { letters, more } = same ? { letters: [], more: false } : await this.options.post.collectUndelivered(peerId, request.have);
        return sealPostReply(key, id, { type: 'getir', letters, more, unlocked, digest, at: this.now() });
      }
      const { letters, more } = await this.options.post.collect(peerId, request);
      // Gelen bağlantı yerel ağdan
      await this.noteReached(peerId, request, 'lan');
      return sealPostReply(key, id, { type: 'getir', letters, more, unlocked, at: this.now() });
    }
    const accepted = await this.accept(request.letters, peerId, 'lan');
    if (request.digest === undefined) return sealPostReply(key, id, { type: 'birak', accepted, at: this.now() });
    // Bırakılan mektupların yol açtığı aktarmalar mühürlensin: bekleyen mektup bilgisi doğru olsun
    await this.sealing;
    const { digest, same } = await this.compare(peerId, request.digest);
    const pending = !same && (await this.options.post.undelivered(peerId)).length > 0;
    return sealPostReply(key, id, { type: 'birak', accepted, digest, unlocked, pending, at: this.now() });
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
    const mine = await this.knowledge();
    const digest = await knowledgeDigest(mine);
    const same = digest === theirs;
    if (same) await this.settle(peerId, mine, 'lan');
    return { digest, same };
  }

  /**
   * Kısa özetler aynı: eş bu cihazın bildiği her şeyi biliyor. Ona giden mektupların hepsi eskidi, kayıtların hepsi ona
   * ulaştı (en yeni HLC'ye kadar).
   */
  private async settle(peerId: string, mine: Knowledge, via?: Route): Promise<void> {
    await this.options.post.prune(peerId, mine);
    this.peerDigests.delete(peerId);
    const through = latestOf(mine);
    await this.options.onSynced(peerId, { at: this.now(), ...(through && { through }), ...(via && { via }) });
    // "Henüz sadece bu cihazda" göstergesi güncellensin
    this.options.onChange();
  }

  // --- Eşitleme ---

  private async onFound(endpoint: PeerEndpoint): Promise<void> {
    const peer = await this.discovery.identify(endpoint.txt);
    if (!peer || !this.started) return;
    const known = this.nearby.has(peer.deviceId);
    this.nearby.set(peer.deviceId, { endpoint, seenAt: this.now() });
    this.dropped.delete(peer.deviceId);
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
    for (const [peerId, entry] of this.nearby) {
      if (entry.endpoint.address !== address) continue;
      this.nearby.delete(peerId);
      this.options.onChange();
    }
    for (const [peerId, entry] of this.dropped) {
      if (entry.endpoint.address === address) this.dropped.delete(peerId);
    }
  }

  /**
   * Eş bu cihaza ulaştı (doğrulanmış posta isteği): yakındaysa görüldü sayılır. Ulaşılamadığı ya da uzun süre
   * duyulmadığı için düştüyse aynı keşif döneminde son adresiyle geri gelir; ilanı değişmediği için yeniden duyulmazdı.
   */
  private markSeen(peerId: string): void {
    this.lastContact.set(peerId, this.now());
    const entry = this.nearby.get(peerId);
    if (entry) {
      entry.seenAt = this.now();
      return;
    }
    const dropped = this.dropped.get(peerId);
    if (!dropped) return;
    this.dropped.delete(peerId);
    if (!this.started || dropped.epoch !== this.currentEpoch()) return;
    this.nearby.set(peerId, { endpoint: dropped.endpoint, seenAt: this.now() });
    this.options.onChange();
  }

  private async tick(): Promise<void> {
    const epoch = this.currentEpoch();
    if (epoch !== this.epoch) {
      this.epoch = epoch;
      await this.refreshAdvertisement();
    }
    const now = this.now();
    let expired = false;
    this.nearby.forEach((entry, peerId) => {
      if (now - entry.seenAt > NEARBY_TTL_MS && !this.running.has(peerId)) {
        this.nearby.delete(peerId);
        this.dropped.set(peerId, { endpoint: entry.endpoint, epoch });
        expired = true;
      }
    });
    if (expired) this.options.onChange();
    await this.syncDue();
    await this.pumpCloud();
    // Uygulama açıkken arka planda (iPhone: bildirim, otomatik doldurma) gelen kutusuna giren mektuplar
    await this.openInbox();
    await this.sendStatuses();
  }

  /**
   * Zamanı gelen yakın eşlerle eşitler: bırakılmamış mektubu olanlar (aktarılan değişiklik, bir an ulaşılamayan eş) ve
   * uzun süredir konuşulmayanlar (güvenlik yoklaması). Değişiklik yoksa konuşulmaz; yoklama kısa özettir.
   */
  private async syncDue(): Promise<void> {
    if (!this.options.autoSync() || this.nearby.size === 0) return;
    const waiting = new Set(await this.options.post.waitingPeers());
    const now = this.now();
    const due = Array.from(this.nearby.keys()).filter((peerId) => {
      if (waiting.has(peerId)) return true;
      const interval = this.options.selfId < peerId ? CHECK_MS : FOLLOWER_CHECK_MS;
      return now - (this.lastContact.get(peerId) ?? -Infinity) >= interval;
    });
    await Promise.all(due.map((peerId) => this.syncWith(peerId, false)));
  }

  /**
   * Kasa açıkken gelen kutusundaki mektupları açıp birleştirir (kilitliyken gelenler, ya da iPhone'da uygulama açıkken
   * arka planda gelenler). Yeni bir şey getiren mektupların göndericileri değişikliklerinin ulaştığını öğrenir (confirm).
   */
  async openInbox(): Promise<void> {
    const vault = this.vault;
    if (!vault) return;
    const letters = await this.options.post.inbox();
    if (letters.length === 0) return;
    const fresh = new Set<string>();
    const kept = new Set<string>();
    let accepted = 0;
    const untrusted: InboxLetter[] = [];
    const open = async (letter: InboxLetter): Promise<void> => {
      try {
        const { sender, status, changed } = await vault.engine.receiveLetter(letter.envelope);
        if (status) {
          await this.noteStatus(sender, status);
          return;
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
    if (done.length > 0) await this.options.post.removeFromInbox(done).catch(() => undefined);
    await this.recheck(fresh);
    if (accepted > 0) this.options.onChange();
    this.confirm(fresh);
  }

  /**
   * Önce posta, kısa özetle (exchange): bu cihazın bırakılmamış mektupları bırakılır, eşinkiler alınır; iki özet aynı
   * olunca biter. Özetler hâlâ farklıysa ve iki kasa da açıksa etkileşimli tur farkı kapatır (kaybolan mektup, onarılacak
   * kayıt). Posta anahtarı olmayan (çok eski sürüm) eşle eskisi gibi doğrudan tur denenir.
   */
  private async syncWith(peerId: string, manual: boolean): Promise<void> {
    const entry = this.nearby.get(peerId);
    if (!entry || this.running.has(peerId) || !this.started) return;
    if (!manual && !this.options.autoSync()) return;
    const secret = this.secrets.peers.find((peer) => peer.info.deviceId === peerId);
    const vault = this.vault;
    if (!secret && !vault?.engine.registry.isTrusted(peerId)) return;

    this.running.add(peerId);
    try {
      await this.sealing;
      const startedAt = this.now();
      let outcome: PostOutcome | undefined;
      if (secret) {
        try {
          outcome = await this.exchange(secret, entry.endpoint);
        } catch {
          outcome = undefined;
        }
      }
      if (outcome?.same) {
        this.contacted(peerId, entry);
        return;
      }
      const peerUnlocked = outcome?.unlocked;
      if (vault && this.vault === vault && peerUnlocked !== false && vault.engine.registry.isTrusted(peerId)) {
        try {
          // Tur uzun sürebilir: arayüz eşitlendiğini göstersin
          this.options.onChange();
          const through = await this.options.latestHlc();
          await this.syncRounds(vault, peerId, entry.endpoint);
          await this.options.post.clear(peerId, startedAt);
          await this.options.onSynced(peerId, { at: this.now(), through, via: 'lan' });
          this.contacted(peerId, entry);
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
      await this.options.onSynced(peerId, { at: this.now(), via: 'lan' });
      this.contacted(peerId, entry);
    } catch {
      // Ulaşılamayan eş yakında sayılmaz; yeni ilanı duyulunca ya da bu cihaza ulaşınca yeniden denenir. Bekleyen
      // mektupları ve ona borçlu olunan ulaştı bilgisi buluttan gider.
      this.nearby.delete(peerId);
      this.dropped.set(peerId, { endpoint: entry.endpoint, epoch: this.currentEpoch() });
      if (this.lanConfirms.has(peerId)) {
        this.statusDue.set(peerId, this.lanConfirms.get(peerId) ?? this.statusDue.get(peerId));
        this.lanConfirms.delete(peerId);
        void this.sendStatuses();
      }
      void this.pumpCloud();
    } finally {
      this.running.delete(peerId);
      this.options.onChange();
    }
  }

  /** Eşe yerel ağda ulaşıldı: alışveriş bu cihazın kısa özetini taşıdı, borçlu olunan ulaştı bilgisi verildi. */
  private contacted(peerId: string, entry: { seenAt: number }): void {
    entry.seenAt = this.now();
    this.lastContact.set(peerId, entry.seenAt);
    this.lanConfirms.delete(peerId);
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
    let mine = await this.knowledge();
    let digest = await knowledgeDigest(mine);
    let unlocked: boolean | undefined;
    let pending = false;
    const outgoing = await this.options.post.undelivered(peerId);
    for (let start = 0; start < outgoing.length; start += DELIVERY_BATCH) {
      const batch = outgoing.slice(start, start + DELIVERY_BATCH).map((letter) => letter.envelope);
      const reply = await this.ask(secret, endpoint, { type: 'birak', letters: batch, digest });
      if (reply.digest === digest) {
        await this.settle(peerId, mine, 'lan');
        return { same: true };
      }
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
        await this.settle(peerId, mine, 'lan');
        return { same: true };
      }
      if (reply.letters.length > 0 && (await this.accept(reply.letters, peerId, 'lan')) > 0) {
        // Kasa açıksa mektuplar birleşti, bildiklerimiz değişti (kilitliyse gelen kutusunda bekler, değişmez)
        mine = await this.knowledge();
        digest = await knowledgeDigest(mine);
        // Eşin cevabı mektuplar birleşmeden önceydi: özetler artık aynıysa eş de öğrensin diye bir kez daha sorulur
        if (digest === reply.digest) continue;
      }
      if (!reply.more) break;
    }
    return { same: false, unlocked };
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
    const { frame, id } = await sealPostRequest(secret.post, this.options.selfId, request);
    const reply = await openPostReply(secret.post, id, request.type as T, await this.options.network.exchange(endpoint, frame));
    if (reply.at !== undefined) this.clockOffsets.set(secret.info.deviceId, reply.at - this.now());
    return reply;
  }

  private async syncRounds(vault: UnlockedVault, peerId: string, endpoint: PeerEndpoint): Promise<void> {
    const { engine } = vault;
    let rounds = 0;
    do {
      let outgoing: SealedEnvelope | null = await engine.startSync(peerId);
      while (outgoing) {
        const reply: PeerMessage | null = await this.options.network.exchange(endpoint, outgoing);
        if (reply && isPostFrame(reply)) throw new Error('Eşten beklenmeyen bir cevap geldi.');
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
    if (!vault) return this.options.post.receive(letters, from);
    const senders = new Set<string>();
    const fresh = new Set<string>();
    let accepted = 0;
    let taken = letters.length;
    for (const [index, letter] of letters.entries()) {
      try {
        const { sender, status, changed } = await vault.engine.receiveLetter(letter);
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
    if (via !== 'lan') {
      // Yerel ağda bu bilgiyi kısa yoklama yazar; bulutta eşten en son bu yoldan haber alındı
      for (const sender of senders) await this.options.onSynced(sender, { at: this.now(), via });
      this.confirm(fresh, via);
    }
    if (accepted > 0) this.options.onChange();
    return taken;
  }

  /**
   * Durum mektubu: kısa özet bu cihazınkiyle aynıysa eş her şeyi almıştır, giden kutusu boşalır. Değilse (eşte henüz
   * gelmemiş bir değişikliğimiz ya da bize henüz gelmemiş bir değişikliği var) özet saklanır, eşten yeni değişiklik gelince
   * yeniden karşılaştırılır. Önceki sürümün mektubu bütün kasanın listesini taşır: ondan neyin ulaştığı hesaplanır.
   */
  private async noteStatus(peerId: string, status: LetterStatus, via?: Route): Promise<void> {
    if (status.digest === undefined) {
      await this.options.post.prune(peerId, status);
      await this.noteReached(peerId, status, via);
      return;
    }
    const mine = await this.knowledge();
    if ((await knowledgeDigest(mine)) === status.digest) {
      await this.settle(peerId, mine, via);
      return;
    }
    this.peerDigests.set(peerId, { digest: status.digest, via });
    await this.options.onSynced(peerId, { at: this.now(), ...(via && { via }) });
    this.options.onChange();
  }

  /** Eşin daha önce tutmayan kısa özeti, ondan gelen yeni değişikliklerden sonra yeniden karşılaştırılır. */
  private async recheck(peerIds: Set<string>): Promise<void> {
    const waiting = Array.from(peerIds).filter((peerId) => this.peerDigests.has(peerId));
    if (waiting.length === 0) return;
    const mine = await this.knowledge();
    const digest = await knowledgeDigest(mine);
    for (const peerId of waiting) {
      const theirs = this.peerDigests.get(peerId);
      if (theirs?.digest === digest) await this.settle(peerId, mine, theirs.via);
    }
  }

  /**
   * Yeni değişiklik getiren mektupların göndericileri, değişikliklerinin ulaştığını öğrenir: aynı ağdaysa kısa yoklamayla
   * (o da bu cihazın kısa özetini görür), değilse buluttan kısa durum mektubuyla. Yakında sayılan eş haber vermeden
   * ağdan çıkmış olabilir (Wi-Fi kapandı): yoklama ulaşamazsa bilgi buluttan gider. Aynı değişikliğin ikinci kopyası
   * (aktarma) ve durum mektubu yanıtlanmaz. via: mektubun geldiği bulut (gelen kutusundakilerin yolu bilinmez).
   */
  private confirm(senders: Set<string>, via?: CloudKind): void {
    if (senders.size === 0) return;
    for (const sender of senders) {
      if (this.options.autoSync() && this.nearby.has(sender)) {
        this.lanConfirms.set(sender, via ?? this.lanConfirms.get(sender));
        void this.syncWith(sender, false);
      } else this.statusDue.set(sender, via ?? this.statusDue.get(sender));
    }
    void this.sendStatuses();
  }

  /** Sıradaki durum mektupları: aynı eşe en sık dakikada bir (ilki beklemeden). Kasa kilitliyse açılınca gider. */
  private async sendStatuses(): Promise<void> {
    const vault = this.vault;
    if (!vault || this.statusDue.size === 0) return;
    const now = this.now();
    for (const [peerId, via] of Array.from(this.statusDue)) {
      if (now - (this.lastStatus.get(peerId) ?? -Infinity) < STATUS_MS) continue;
      this.statusDue.delete(peerId);
      this.lastStatus.set(peerId, now);
      await this.sendStatus(vault, peerId, via);
    }
  }

  /** Durum mektubu sadece buluttan gider: mektubun geldiği buluttan, yolu bilinmiyorsa eşin bulutundan. */
  private async sendStatus(vault: UnlockedVault, peerId: string, via?: CloudKind): Promise<void> {
    const peer = this.secrets.peers.find((entry) => entry.info.deviceId === peerId);
    const cloud = via
      ? this.activeClouds().find((candidate) => candidate.kind === via)
      : peer && this.routeFor(peer.info, this.readers?.ids ?? new Map());
    if (!cloud) return;
    try {
      const envelope = await vault.engine.sealStatus(peerId);
      await cloud.send(peerId, [{ id: envelope.epk, envelope, from: this.options.selfId }]);
    } catch {
      // Ulaştı bilgisi bir sonraki mektupta ya da yerel ağda gelir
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
      // Kendi değişikliğinin damgası mektuplarla aynı yazmada ilerler (inceleme bulgusu S18; eş olmasa da)
      const sealedThrough = change.from === undefined ? this.ownLatest(change.records, change.ops) : undefined;
      const skip = new Set([this.options.selfId, ...(change.from ? [change.from] : []), ...(change.covered ?? [])]);
      const targets = vault.engine.registry.trustedPeers().filter((peer) => !skip.has(peer.deviceId));
      const reachable = targets.filter((peer) => this.reachable(peer)).map((peer) => peer.deviceId);
      const known = new Set(change.ops.map((op) => op.opId));
      const entries = [];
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
          for (const part of parts) {
            const ops = [...new Map([...part.ops, ...removed].map((op) => [op.opId, op])).values()];
            const envelope = await vault.engine.sealUpdate(peer.deviceId, part.records, ops, covered);
            const removals = ops.filter((op) => op.kind === 'remove').map((op) => op.opId);
            const records = part.records.map((record): [string, string] => [record.id, record.hlc]);
            entries.push({
              peerId: peer.deviceId,
              letter: { envelope, records, ops: ops.map((op) => op.opId), ...(removals.length > 0 && { removals }) },
            });
          }
        } catch {
          // Eş bu arada listeden çıkarılmış olabilir
        }
      }
      await this.options.post.postMany(entries, sealedThrough).catch(() => undefined);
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
    if (this.vault === vault) this.queueLetters(vault, { records, ops });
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
    return cloud !== undefined && !this.cloudIssues.has(cloud.kind);
  }

  /**
   * Eşin özetinden (`getir` isteği ya da durum mektubu), bu cihazdaki kayıtların hangi HLC'ye kadar ona ulaştığını
   * hesaplar. via: özet hangi yoldan geldi (gelen kutusundaki mektubun yolu bilinmez).
   */
  private async noteReached(peerId: string, theirs: LetterStatus, via?: Route): Promise<void> {
    const mine = (await this.options.knowledge()).records.sort(([, a], [, b]) => HybridLogicalClock.compare(a, b));
    const known = new Map(theirs.records);
    let through: string | undefined;
    for (const [id, hlc] of mine) {
      const their = known.get(id);
      if (their === undefined || HybridLogicalClock.compare(their, hlc) < 0) break;
      through = hlc;
    }
    await this.options.onSynced(peerId, { at: this.now(), ...(through && { through }), ...(via && { via }) });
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
