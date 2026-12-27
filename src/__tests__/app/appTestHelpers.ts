import type { DevicePlatform, DiscoveryAdvertisement, DsaBackend, KemBackend, RecordPayload } from '../../core';
import type { StorageService } from '../../services/storage/StorageService';
import { SecretAccessDeniedError, SecretStore, UNLOCK_READY, UnlockMethod, UnlockReadiness } from '../../services/secretStore/SecretStore';
import type { ClipboardService, CopyOptions } from '../../services/clipboard/ClipboardService';
import type { EnvelopeHandler, PeerEndpoint, PeerNetworkService } from '../../services/peerNetwork/PeerNetworkService';
import { UnsupportedPeerNetworkService } from '../../services/peerNetwork/UnsupportedPeerNetworkService';
import { icloudReads } from '../../services/cloudPost/CloudPostService';
import type { CloudLetter, CloudPostService } from '../../services/cloudPost/CloudPostService';
import { NoCloudPostService } from '../../services/cloudPost/cloudPostServiceFactory';
import type { DriveRequest, DriveResponse, DriveTransport } from '../../services/cloudPost/DriveCloudPostService';
import { NoDriveTransport } from '../../services/cloudPost/driveTransportFactory';
import type { ScreenCaptureService } from '../../services/screenCapture/ScreenCaptureService';
import type { ReviewService } from '../../services/review/ReviewService';
import type { VaultApp, VaultPlatform } from '../../app/VaultApp';

export class MemoryStorage implements StorageService {
  readonly items = new Map<string, string>();

  async getItem(key: string): Promise<string | null> {
    return this.items.get(key) ?? null;
  }

  async setItem(key: string, value: string): Promise<void> {
    this.items.set(key, value);
  }

  async removeItem(key: string): Promise<void> {
    this.items.delete(key);
  }
}

export class MemorySecrets implements SecretStore {
  readonly items = new Map<string, string>();
  deny = false;
  /** Anahtar deposunun kendi hatası (yerel katmanın, sistemin iletisi): doğrulamalı okuma onu atar. */
  failure?: unknown;
  /** Doğrulamasız okumanın hatası (masaüstünde ağ sırları kasa anahtarlarıyla aynı anahtarla şifreli). */
  backgroundFailure?: unknown;
  /** Kilidi açacak doğrulama kurulu mu (ör. Windows Hello'suz bilgisayar). */
  readiness: UnlockReadiness = UNLOCK_READY;
  setupOpened = 0;
  /** Doğrulamalı okumaların sebepleri, sırayla: sistemin sorduğu her doğrulama penceresi. */
  readonly reasons: string[] = [];
  /** Verilirse doğrulamalı okuma bu bitene dek sürer (sistemin penceresi açık). */
  hold?: Promise<void>;

  async unlockMethod(): Promise<UnlockMethod> {
    return 'face';
  }

  async unlockReadiness(): Promise<UnlockReadiness> {
    return this.readiness;
  }

  async openUnlockSetup(): Promise<void> {
    this.setupOpened++;
  }

  async load(key: string, reason: string): Promise<string | null> {
    this.reasons.push(reason);
    await this.hold;
    if (this.deny) throw new SecretAccessDeniedError();
    if (this.failure !== undefined) throw this.failure;
    return this.items.get(key) ?? null;
  }

  async save(key: string, value: string): Promise<void> {
    this.items.set(key, value);
  }

  /** Doğrulama istemez: reddedilen kilit açmadan etkilenmez. */
  async loadBackground(key: string): Promise<string | null> {
    if (this.backgroundFailure !== undefined) throw this.backgroundFailure;
    return this.items.get(key) ?? null;
  }

  async saveBackground(key: string, value: string): Promise<void> {
    this.items.set(key, value);
  }

  async remove(key: string): Promise<void> {
    this.items.delete(key);
  }
}

export class MemoryClipboard implements ClipboardService {
  value = '';
  /** Son kopyalamanın seçenekleri: sadece bu cihazda mı, kaç saniye sonra silinecek. */
  options?: CopyOptions;
  /** Yazma bununla reddedilir (ör. tarayıcının odak hatası). */
  failure?: unknown;

  async write(text: string, options?: CopyOptions): Promise<void> {
    if (this.failure !== undefined) throw this.failure;
    this.value = text;
    this.options = options;
  }

  async clearIfUnchanged(text: string): Promise<void> {
    if (this.value === text) this.value = '';
  }
}

/**
 * Ekran koruması (Android'deki ScreenGuard'ın yerine): uygulama korumalı açılır, izin bildirilince kalkar. supported false:
 * ekranını koruyamayan platform (varsayılan; iPhone, masaüstü).
 */
export class MemoryScreenCapture implements ScreenCaptureService {
  /** Ekran görüntüsüne ve kaydına izin var mı; uygulama korumalı açılır. */
  allowed = false;
  /** Bildirilen izinler, sırayla. */
  readonly calls: boolean[] = [];
  /** Bildirim bununla reddedilir (yerel katmanın hatası). */
  failure?: unknown;

  constructor(readonly supported = false) {}

  isSupported(): boolean {
    return this.supported;
  }

  async setAllowed(allowed: boolean): Promise<void> {
    if (this.failure !== undefined) throw this.failure;
    this.calls.push(allowed);
    this.allowed = allowed;
  }
}

/** Mağazanın değerlendirme penceresi (iPhone'da StoreKit, Android'de Play ya da AppGallery yerine): istekleri sayar. */
export class MemoryReview implements ReviewService {
  requests = 0;
  /** false: bu kurulumda istenemedi (elle kurulan Android). */
  requested = true;

  constructor(readonly appVersion = '4.1.0') {}

  isSupported(): boolean {
    return true;
  }

  async request(): Promise<boolean> {
    this.requests++;
    return this.requested;
  }

  async version(): Promise<string> {
    return this.appVersion;
  }
}

interface HubNode {
  advertisement?: DiscoveryAdvertisement;
  handler?: EnvelopeHandler;
}

/** Aynı süreçteki uygulamaları birbirine bağlayan sahte ağ (mDNS + TCP yerine). */
export class NetworkHub {
  private readonly nodes = new Map<string, HubNode>();
  private readonly browsers = new Set<{
    owner: string;
    onFound: (endpoint: PeerEndpoint) => void;
    onLost?: (address: string) => void;
    /** Takılan tarama (stall): ilanların gelip gitmesini duymaz. */
    stuck?: boolean;
  }>();
  /** Düğümün adresini değiştiren (restart): ağ nesnesi kendi adresini bilir. */
  private readonly moves = new Map<string, (next: string) => void>();
  private counter = 0;
  /** Artık dinlemeyen uca bağlanma denemesi bu kadar sürüp düşer (gerçekte bağlantı zaman aşımı). */
  unreachableDelayMs = 0;
  /** İlanı geri çekilen uç eşlere bildirilir; Wi-Fi'ı kapanan cihaz bildirmeden kaybolur. */
  goodbye = true;
  /** false: cihazlar birbirini göremez ve ulaşamaz (ör. telefon evden çıktı). */
  connected = true;
  /** Yerel ağ izni (macOS 15+, iOS): 'denied' ise cihazlar birbirini göremez. */
  access: 'granted' | 'denied' = 'granted';
  /** İlanı değişip ağda yeniden yayınlanan ilanlar (ilk yayın sayılmaz). */
  republished = 0;
  /** Bu adreslere bağlanılamaz, onlar başkalarına bağlanabilir (ör. Wi-Fi güç tasarrufundaki telefon bir an cevap vermez). */
  readonly unanswered = new Set<string>();
  /** Evden çıkan cihazlar: yerel ağda kimseyi görmez, kimseye ulaşamaz, onlar da ona (bulut sürer). */
  private readonly away = new Set<string>();
  private readonly accessListeners = new Set<(access: 'granted' | 'denied') => void>();

  /** Ağa çıkılabiliyor mu: bağlı ve yerel ağ izni var. */
  get reachable(): boolean {
    return this.connected && this.access === 'granted';
  }

  /** Cihaz evden çıktı: ilanı diğerlerinde, diğerlerininki onda kaybolur (uygulama ilanını geri çekmiş gibi). */
  leave(address: string): void {
    if (this.away.has(address)) return;
    this.away.add(address);
    this.listening().forEach(({ owner, onLost }) => {
      if (owner !== address) {
        if (this.nodes.get(address)?.advertisement) onLost?.(address);
        return;
      }
      this.nodes.forEach((node, other) => {
        if (other !== address && node.advertisement) onLost?.(other);
      });
    });
  }

  /** Cihaz eve döndü: ilanlar iki yönde yeniden duyulur. */
  arrive(address: string): void {
    if (!this.away.delete(address)) return;
    this.announce(address);
    this.listening().forEach(({ owner, onFound }) => {
      if (owner !== address || !this.reachable) return;
      this.nodes.forEach((node, other) => {
        if (other !== address && node.advertisement && this.together(address, other)) onFound({ address: other, txt: node.advertisement.txt });
      });
    });
  }

  /** İlan değişikliklerini duyan taramalar (takılanlar hariç). */
  private listening() {
    return [...this.browsers].filter((entry) => !entry.stuck);
  }

  /**
   * Cihazın o anki taramaları takıldı: ilanların gelip gitmesini duymaz (ör. Wi-Fi kapanıp açılırken ilan değişikliğini kaçıran
   * tarayıcı). Yeniden kurulan tarama ağdaki ilanları bildirir.
   */
  stall(address: string): void {
    this.browsers.forEach((entry) => {
      if (entry.owner === address) entry.stuck = true;
    });
  }

  /**
   * Cihazın uygulaması yeniden başladı: yeni adreste dinler (yeni port, yeni örnek adı), eski adrese bağlanılamaz. Eski ilanın
   * kalkması ve yenisi tarayan eşlere bildirilir (takılan tarama duymaz). Yeni adres döner; ağ nesnesinin `address`'i de değişir.
   */
  restart(address: string): string {
    const node = this.nodes.get(address);
    if (!node) throw new Error('Düğüm yok.');
    const next = `dugum-${++this.counter}`;
    this.nodes.delete(address);
    this.nodes.set(next, node);
    this.browsers.forEach((entry) => {
      if (entry.owner === address) entry.owner = next;
    });
    const move = this.moves.get(address);
    this.moves.delete(address);
    if (move) {
      this.moves.set(next, move);
      move(next);
    }
    if (node.advertisement && this.goodbye) {
      this.listening().forEach(({ owner, onLost }) => {
        if (owner !== next) onLost?.(address);
      });
    }
    this.announce(next);
    return next;
  }

  /** Birbirini hiç göremeyen çiftler (zincir: A–B ve B–C konuşur, A–C hiç; ör. farklı ağlarda ya da istemci yalıtımı). */
  private readonly apart = new Set<string>();

  /**
   * Bütün ilanlar yeniden duyulur (gerçek mDNS'te ilanlar aralıkla yeniden yayınlanır, tarayıcılar sorgu yollar): eşleşmeden
   * önce duyulan, o an tanınmayan ilan da tanınır.
   */
  reannounce(): void {
    this.nodes.forEach((_, address) => this.announce(address));
  }

  /** İki uç birbirini göremez ve ulaşamaz olur; diğerleriyle ağ sürer. İlanlar ikisinde de kaybolur. */
  split(a: string, b: string): void {
    const key = [a, b].sort().join('|');
    if (this.apart.has(key)) return;
    this.apart.add(key);
    this.listening().forEach(({ owner, onLost }) => {
      const other = owner === a ? b : owner === b ? a : undefined;
      if (other !== undefined && this.nodes.get(other)?.advertisement) onLost?.(other);
    });
  }

  /** İki uç yerel ağda birbirine ulaşabilir mi. */
  private together(a: string, b: string): boolean {
    return this.reachable && !this.away.has(a) && !this.away.has(b) && !this.apart.has([a, b].sort().join('|'));
  }

  /** Kullanıcı sistem ayarından izni değiştirdi: ağ katmanı taramadan öğrenip bildirir. */
  setAccess(access: 'granted' | 'denied'): void {
    this.access = access;
    this.accessListeners.forEach((listener) => listener(access));
  }

  join(): PeerNetworkService & { readonly address: string } {
    let address = `dugum-${++this.counter}`;
    const hub = this;
    this.moves.set(address, (next) => (address = next));
    return {
      get address() {
        return address;
      },
      isSupported: () => true,
      async serve(advertisement, handler) {
        hub.nodes.set(address, { advertisement, handler });
        hub.announce(address);
      },
      async updateAdvertisement(advertisement) {
        const node = hub.nodes.get(address);
        if (!node) return;
        // Gerçek ağ katmanları gibi (Bonjour, NSD, masaüstünün mDNS'i): aynı ilan yeniden yayınlanmaz, eşler yeniden duymaz
        if (JSON.stringify(node.advertisement) === JSON.stringify(advertisement)) return;
        node.advertisement = advertisement;
        hub.republished++;
        hub.announce(address);
      },
      async stop() {
        const node = hub.nodes.get(address);
        hub.nodes.delete(address);
        if (node?.advertisement && hub.goodbye) {
          hub.listening().forEach(({ owner, onLost }) => {
            if (owner !== address) onLost?.(address);
          });
        }
      },
      async browse(onFound, onLost) {
        const entry = { owner: address, onFound, onLost };
        hub.browsers.add(entry);
        hub.nodes.forEach((node, nodeAddress) => {
          if (nodeAddress !== address && node.advertisement && hub.together(address, nodeAddress)) {
            onFound({ address: nodeAddress, txt: node.advertisement.txt });
          }
        });
        return () => {
          hub.browsers.delete(entry);
        };
      },
      async localNetworkAccess() {
        return hub.access;
      },
      onLocalNetworkAccess(handler) {
        hub.accessListeners.add(handler);
        return () => hub.accessListeners.delete(handler);
      },
      async recheckLocalNetwork() {},
      async exchange(endpoint, envelope) {
        const target =
          hub.together(address, endpoint.address) && !hub.unanswered.has(endpoint.address) ? hub.nodes.get(endpoint.address) : undefined;
        if (!target?.handler) {
          if (hub.unreachableDelayMs > 0) await new Promise((resolve) => setTimeout(resolve, hub.unreachableDelayMs));
          throw new Error('Uç noktaya ulaşılamadı.');
        }
        return target.handler(structuredClone(envelope));
      },
    };
  }

  private announce(address: string): void {
    const advertisement = this.nodes.get(address)?.advertisement;
    if (!advertisement) return;
    this.listening().forEach(({ owner, onFound }) => {
      if (owner !== address && this.together(owner, address)) onFound({ address, txt: advertisement.txt });
    });
  }
}

/** Kullanıcının iCloud'u: aynı hesaptaki cihazlar paylaşır (CloudKit özel veritabanı yerine). */
export class MemoryCloud {
  readonly boxes = new Map<string, Map<string, CloudLetter>>();
  /** Kutuya şimdiye kadar bırakılan mektup sayısı (alınıp silinenler dahil). */
  readonly sent = new Map<string, number>();
  available = true;
  /** Depolama alanı dolu: iCloud mektupları reddeder (CloudKit quotaExceeded), okumaya izin verir. */
  full = false;
  account: 'available' | 'noAccount' = 'available';
  /** iCloud bildirimi gelir mi (iOS sessiz bildirimleri kısabilir). */
  notify = true;
  /** Bildirimi gelmeyen cihazlar (yalnız onlar; ör. evden uzaktaki iPhone). */
  readonly muted = new Set<string>();
  /** Cihazın kendi kutusuna kaç kez baktığı. */
  readonly fetches = new Map<string, number>();
  /** Alıcının kutusunda mektup kaldı mı diye kaç kez sorulduğu (gönderenler). */
  readonly remainingCalls = new Map<string, number>();
  /** Kendi kutusuna bakışı hiç bitmeyen cihazlar (ağ değişirken takılan istek). */
  readonly hanging = new Set<string>();
  /** Cihazın bildirime kaç kez abone olduğu (aynı aboneliği yeniden kurmak zararsızdır). */
  readonly subscribes = new Map<string, number>();
  /** iCloud bildirimi: kutusuna abone olan cihazın dinleyicileri. */
  private readonly listeners = new Map<string, Set<() => void>>();

  join(): CloudPostService {
    const cloud = this;
    const handlers = new Set<() => void>();
    const box = (id: string) => {
      if (!cloud.boxes.has(id)) cloud.boxes.set(id, new Map());
      return cloud.boxes.get(id) as Map<string, CloudLetter>;
    };
    const check = () => {
      if (!cloud.available) throw new Error('iCloud kullanılamıyor.');
    };
    // CloudKit gibi: aynı abonelik yeniden kaydedilince bildirim çoğalmaz
    const notifyHandlers = () => handlers.forEach((handler) => handler());
    return {
      kind: 'icloud',
      presumedReader: icloudReads,
      isSupported: () => true,
      async accountStatus() {
        return cloud.account;
      },
      async send(recipient, letters) {
        check();
        if (cloud.full) throw Object.assign(new Error('Quota exceeded'), { code: 'icloud-dolu' });
        letters.forEach((letter) => box(recipient).set(letter.id, structuredClone(letter)));
        cloud.sent.set(recipient, (cloud.sent.get(recipient) ?? 0) + letters.length);
        if (cloud.notify && !cloud.muted.has(recipient)) cloud.listeners.get(recipient)?.forEach((notify) => setTimeout(notify, 0));
      },
      async fetch(self) {
        check();
        if (cloud.hanging.has(self)) return new Promise<never>(() => undefined);
        cloud.fetches.set(self, (cloud.fetches.get(self) ?? 0) + 1);
        return Array.from(box(self).values()).map((letter) => structuredClone(letter));
      },
      async remove(self, ids) {
        check();
        ids.forEach((id) => box(self).delete(id));
      },
      async remaining(recipient, ids) {
        check();
        cloud.remainingCalls.set(recipient, (cloud.remainingCalls.get(recipient) ?? 0) + 1);
        return ids.filter((id) => box(recipient).has(id));
      },
      async subscribe(self) {
        check();
        cloud.subscribes.set(self, (cloud.subscribes.get(self) ?? 0) + 1);
        if (!cloud.listeners.has(self)) cloud.listeners.set(self, new Set());
        cloud.listeners.get(self)?.add(notifyHandlers);
      },
      onIncoming(handler) {
        handlers.add(handler);
        return () => handlers.delete(handler);
      },
    };
  }

  count(deviceId: string): number {
    return this.boxes.get(deviceId)?.size ?? 0;
  }
}

interface DriveFile {
  appProperties: Record<string, string>;
  content: string;
}

/**
 * Bellek içi Google Drive (gizli uygulama klasörü): DriveCloudPostService'in gerçek REST isteklerini karşılar (listeleme
 * ve appProperties sorgusu, çok parçalı yükleme, indirme, silme, hesap bilgisi). Aynı nesneye katılan cihazlar aynı
 * Google hesabındadır.
 */
export class MemoryDrive {
  readonly files = new Map<string, DriveFile>();
  /** Kutusu kaç kez listelendi (alıcıya göre): boşta yalnız kutunun sahibi bakar. */
  readonly listed = new Map<string, number>();
  /** İçeriği indirilen dosyalar (sırayla). */
  readonly downloaded: string[] = [];
  /** Depolama alanı dolu: yükleme reddedilir (403 storageQuotaExceeded), okuma ve silme sürer. */
  full = false;
  /** İzin Google hesabından kaldırıldı: belirteç alınamaz. */
  revoked = false;
  /** Google'a ulaşılamıyor (ağ yok). */
  available = true;
  /** Cihazda Google Drive kullanılabilir mi (Google Play hizmetleri yoksa false: ayar görünmez). */
  usable = true;
  /**
   * Alındı işareti reddedilir: kilitli alıcı mektubu işaretleyemeyince siler (SyncCoordinator; önceki sürümün alıcısı da
   * kilitliyken alıp siler). Gönderen mektubun kaybolduğunu görür (InTransit.taken).
   */
  holdRefused = false;
  /** Alındı işareti geçici hatayla düşer (503): mektup işaretsiz kalır, silinmez. */
  holdFailing = false;
  /** Bu kadar yüklemeden sonra ağ kopar: sonraki yükleme hata verir (bir kez). */
  failUploadAfter?: number;
  private nextId = 1;

  join(): DriveTransport {
    const drive = this;
    let connected = false;
    const notConnected = () => Object.assign(new Error('Google Drive bağlı değil.'), { code: 'drive-hesap' });
    return {
      isSupported: () => true,
      isAvailable: async () => drive.usable,
      async connect() {
        drive.revoked = false;
        connected = true;
      },
      async disconnect() {
        connected = false;
      },
      async token() {
        if (!connected || drive.revoked) throw notConnected();
        return 'belirtec';
      },
      async request(request) {
        if (!drive.available) throw new Error('Google Drive kullanılamıyor.');
        return drive.handle(request);
      },
    };
  }

  /** Cihazın Drive kutusundaki mektup sayısı. */
  letters(deviceId: string): number {
    return this.letterIds(deviceId).length;
  }

  /** Cihazın Drive kutusundaki (işaretsiz) mektupların kimlikleri. */
  letterIds(deviceId: string): string[] {
    return Array.from(this.files.values())
      .filter((file) => file.appProperties.tur === 'mektup' && file.appProperties.alici === deviceId)
      .map((file) => file.appProperties.kimlik);
  }

  /** Drive'dan okuduğunu duyuran cihazlar. */
  readers(): string[] {
    return Array.from(this.files.values())
      .filter((file) => file.appProperties.tur === 'okur')
      .map((file) => file.appProperties.cihaz);
  }

  private handle(request: DriveRequest): DriveResponse {
    if (request.headers?.Authorization !== 'Bearer belirtec') return json(401, { error: { code: 401, status: 'UNAUTHENTICATED' } });
    const url = new URL(request.url);
    const file = /^\/drive\/v3\/files\/([^/]+)$/.exec(url.pathname)?.[1];
    if (request.method === 'GET' && url.pathname === '/drive/v3/files') {
      const conditions = Array.from((url.searchParams.get('q') ?? '').matchAll(/appProperties has \{ key='([^']*)' and value='([^']*)' \}/g));
      const recipient = conditions.find(([, key]) => key === 'alici')?.[2];
      if (recipient) this.listed.set(recipient, (this.listed.get(recipient) ?? 0) + 1);
      // Drive gibi: sayfa sayfa (pageToken: sıradaki dosyanın yeri), boyut metin olarak. Map eklenme sırasını tutar.
      const size = Number(url.searchParams.get('pageSize') ?? 100);
      const start = Number(url.searchParams.get('pageToken') ?? 0);
      const all = Array.from(this.files.entries())
        .filter(([, entry]) => conditions.every(([, key, value]) => entry.appProperties[key] === value))
        .map(([id, entry]) => ({ id, appProperties: entry.appProperties, size: String(new TextEncoder().encode(entry.content).length) }));
      const files = all.slice(start, start + size);
      return json(200, { files, ...(start + size < all.length && { nextPageToken: String(start + size) }) });
    }
    if (request.method === 'GET' && file && url.searchParams.get('alt') === 'media') {
      const entry = this.files.get(file);
      if (entry) this.downloaded.push(file);
      return entry ? { status: 200, body: entry.content } : json(404, { error: { code: 404 } });
    }
    // Üst bilgiyi değiştirmek (PATCH, POST ve X-HTTP-Method-Override ile): appProperties birleşir, içerik kalır
    if (file && request.method === 'POST' && request.headers?.['X-HTTP-Method-Override'] === 'PATCH') {
      const entry = this.files.get(file);
      if (!entry) return json(404, { error: { code: 404 } });
      if (this.holdRefused) return json(400, { error: { code: 400 } });
      if (this.holdFailing) return json(503, { error: { code: 503 } });
      const changes = (JSON.parse(request.body ?? '{}') as { appProperties?: Record<string, string> }).appProperties ?? {};
      entry.appProperties = { ...entry.appProperties, ...changes };
      return json(200, { id: file });
    }
    if (request.method === 'DELETE' && file) {
      return this.files.delete(file) ? { status: 204, body: '' } : json(404, { error: { code: 404 } });
    }
    if (request.method === 'GET' && url.pathname === '/drive/v3/about') return json(200, { user: { emailAddress: 'deniz@gmail.com' } });
    if (request.method === 'POST' && url.pathname === '/upload/drive/v3/files') {
      if (this.full) return json(403, { error: { code: 403, message: 'Storage quota exceeded', errors: [{ reason: 'storageQuotaExceeded' }] } });
      if (this.failUploadAfter !== undefined && this.failUploadAfter-- <= 0) {
        this.failUploadAfter = undefined;
        throw new Error('Ağ bağlantısı koptu.');
      }
      const boundary = /boundary=(.+)$/.exec(request.headers?.['Content-Type'] ?? '')?.[1];
      const [metadata, content] = (request.body ?? '')
        .split(`--${boundary}`)
        .slice(1, 3)
        .map((part) => part.slice(part.indexOf('\r\n\r\n') + 4, -2));
      const id = `dosya-${this.nextId++}`;
      this.files.set(id, { appProperties: JSON.parse(metadata).appProperties, content });
      return json(200, { id });
    }
    return json(400, { error: { code: 400 } });
  }
}

const json = (status: number, body: unknown): DriveResponse => ({ status, body: JSON.stringify(body) });

export function testPlatform(
  options: {
    network?: PeerNetworkService;
    cloud?: CloudPostService;
    drive?: DriveTransport;
    platform?: DevicePlatform;
    name?: string;
    /** Codeyzer Pass'in sürümü (DeviceInfoService.appVersion); verilmezse platform bildirmez (tarayıcı gibi). */
    appVersion?: string;
    /** Platformun yerel ML-KEM-1024'ü (iPhone'da CryptoKit'in taklidi); başka algoritmada yok. */
    kem?: KemBackend;
    /** Platformun yerel ML-DSA-87'si (iPhone'da CryptoKit'in taklidi); başka algoritmada yok. */
    dsa?: DsaBackend;
    /** Otomatik doldurma parolayı kaydetmeyi önerir (Android; AutofillService.saveLogins). */
    autofillSaves?: boolean;
    /** Platform uygulamanın ekranını ekran görüntüsüne kapatabilir (Android; ScreenCaptureService). */
    screenCapture?: boolean;
    /** Platformda mağazanın değerlendirme penceresi var (iPhone, Android; ReviewService). */
    review?: boolean;
    /**
     * Uygulama gizliyken eşler ona ulaşabilir mi (VisibilityService.reachableWhenHidden: masaüstü true, telefon false). Verilmezse
     * platform bildirmez: uygulamadan çıkınca "ayrılıyorum" denmez.
     */
    reachableWhenHidden?: boolean;
  } = {}
) {
  const storage = new MemoryStorage();
  const secrets = new MemorySecrets();
  const clipboard = new MemoryClipboard();
  const screenCapture = new MemoryScreenCapture(options.screenCapture ?? false);
  const loginsPending = new Set<() => void>();
  const review = options.review ? new MemoryReview() : undefined;
  const platform: VaultPlatform = {
    namespace: 'test',
    storage,
    secrets,
    clipboard,
    device: {
      platform: () => options.platform ?? 'macos',
      defaultName: async () => options.name ?? 'Test Mac',
      appVersion: async () => options.appVersion,
      applyLocale: async () => undefined,
      browserExportGuide: () => ({ phoneFallback: false, safari: false }),
    },
    network: options.network ?? new UnsupportedPeerNetworkService(),
    cloudPost: options.cloud ?? new NoCloudPostService(),
    drive: options.drive ?? new NoDriveTransport(),
    screenCapture,
    ...(review && { review }),
    ...(options.reachableWhenHidden !== undefined && { visibility: { reachableWhenHidden: () => options.reachableWhenHidden as boolean } }),
    ...(options.kem && { kem: (alg: string) => (alg === 'ML-KEM-1024' ? options.kem : undefined) }),
    ...(options.dsa && { dsa: (alg: string) => (alg === 'ML-DSA-87' ? options.dsa : undefined) }),
    ...(options.autofillSaves !== undefined && {
      autofill: {
        saveLogins: options.autofillSaves,
        onLoginsPending: (handler: () => void) => {
          loginsPending.add(handler);
          return () => loginsPending.delete(handler);
        },
      },
    }),
  };
  /** Servisin haberi: bekleyen kayıt eklendi (AutofillPlugin › loginsPending). */
  const announceLoginsPending = () => loginsPending.forEach((handler) => handler());
  return { platform, storage, secrets, clipboard, screenCapture, review, announceLoginsPending };
}

export function kayit(serviceName: string, kullaniciAdi: string, parola: string, url?: string): RecordPayload {
  return { data: { kullaniciAdi, parola }, metadata: { serviceName, url } };
}

export async function waitFor(condition: () => boolean, timeoutMs = 5000): Promise<void> {
  const started = Date.now();
  while (!condition()) {
    if (Date.now() - started > timeoutMs) {
      throw new Error('Koşul zamanında sağlanmadı.');
    }
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

const kimlikOf = (app: VaultApp) => app.getState().self?.deviceId;

/**
 * a, b'nin a'daki her kayıt sürümünü taşıdığını doğrudan biliyor: a'nın kartında b'nin sırası var ve ondan sonra a'ya gelen
 * sürüm yok (DeviceView.seq, late; arrivals.ts). Yerel ağdaki konuşmanın bittiği bundan anlaşılır: "Eşitleniyor…" eş ilk kez
 * cevap verince başladığı için (peerTalks.ts, 27 Aralık 2026) syncing'in düşmesi konuşma hiç başlamadan da doğrudur.
 */
export function guncel(a: VaultApp, b: VaultApp): boolean {
  const kart = a.getState().devices.find((device) => device.info.deviceId === kimlikOf(b));
  return kart?.seq !== undefined && kart.late === undefined;
}

/** Her cihaz diğer her cihazın kendindeki her sürümü taşıdığını biliyor (guncel, iki yönde). */
export function hepsiGuncel(apps: readonly VaultApp[]): boolean {
  return apps.every((a) => apps.every((b) => a === b || guncel(a, b)));
}

/**
 * Cihazın yerel ağda başlattığı konuşma yok (SyncCoordinator'ın PeerTalks'u; cevap gelmeden önceki an da sayılır). Ölçümden önce
 * "bu cihaz şimdi kimseyle konuşmuyor" için; konuşmanın sonucu bekleniyorsa guncel.
 */
export function konusmuyor(app: VaultApp): boolean {
  const link = (app as unknown as { link?: { talks: { runningPeers: ReadonlySet<string> } } }).link;
  return !link || link.talks.runningPeers.size === 0;
}
