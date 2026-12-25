import { UserError } from '../../core/errors';
import { bytesToBase64Url } from '../../core/encoding';
import type { UnlockMethod } from '../secretStore/SecretStore';
import { DesktopLinkService, DesktopStatus, LinkError, OneTimeCode, SiteAccount } from './DesktopLinkService';
import {
  CapturedCredentials,
  EditableRecord,
  ExtensionClient,
  ExtensionReply,
  ExtensionRequest,
  NATIVE_HOST_NAME,
  pageOrigin,
  pairingCode,
  PasswordUpdate,
  SaveDecision,
  UndoOutcome,
} from './protocol';
import type { MsgId } from '../../i18n';
import { cleanParams } from '../../i18n/text';

const CLIENT_STORAGE_KEY = 'codeyzer.eklenti.istemci';
const DEFAULT_TIMEOUT_MS = 15_000;
/** Boşta kalan bağlantı kapatılır: köprü programı kapanır, arka plan çalışanı uyuyabilir. */
const IDLE_DISCONNECT_MS = 30_000;
/** Eşleştirme ve kilit açma kullanıcıyı bekler: Mac'te onay veya Touch ID. */
const WAITING_TIMEOUTS: Partial<Record<ExtensionRequest['type'], number>> = {
  eslestir: 150_000,
  'kilit-ac': 120_000,
};

interface Waiting {
  resolve(result: unknown): void;
  reject(error: Error): void;
  timer: ReturnType<typeof setTimeout>;
}

interface StoredClient {
  id: string;
  key: string;
}

export interface ChromeDesktopLinkOptions {
  /**
   * İstemci kimliği yoksa üretilsin mi. Sadece açılır pencere üretir: arka plan çalışanı da üretseydi, açılır
   * pencere önceki sürümün kimliğini taşımadan önce yeni bir kimlik yazılabilir ve Mac'teki onay boşa giderdi.
   * Üretmeyen taraf kimlik yokken eşleştirilmemiş sayılır.
   */
  createClient?: boolean;
}

/**
 * Chrome native messaging: Chrome, masaüstü uygulamasının kaydettiği köprü programını sadece izinli eklenti
 * kimliği için başlatır. Tek bağlantı kullanılır, istekler kimlikle eşleştirilir; bağlantı boşta kalınca kapanır.
 * Açılır pencere ve arka plan çalışanı ayrı bağlantı kurar (köprü her isteği ayrı soketle taşır).
 * Her mesaj bu tarayıcının istemci kimliğini taşır; masaüstü onaylamadığı istemciye cevap vermez.
 */
export class ChromeDesktopLinkService implements DesktopLinkService {
  private port?: chrome.runtime.Port;
  private sequence = 0;
  private readonly waiting = new Map<number, Waiting>();
  private idleTimer?: ReturnType<typeof setTimeout>;
  private stored?: Promise<StoredClient | undefined>;

  constructor(private readonly options: ChromeDesktopLinkOptions = {}) {}

  async status(): Promise<DesktopStatus> {
    try {
      const result = await this.request<{ unlocked: boolean; deviceName?: string; unlockMethod?: UnlockMethod; noVault?: boolean }>({ type: 'durum' });
      return { connected: true, paired: true, ...result };
    } catch (error) {
      const unpaired = error instanceof LinkError && error.code === 'eslesmemis';
      return { connected: unpaired, paired: false, unlocked: false };
    }
  }

  async pairingCode(): Promise<string> {
    return pairingCode((await this.client()).key);
  }

  async pair(): Promise<void> {
    await this.request({ type: 'eslestir' });
  }

  async unlock(): Promise<void> {
    await this.request({ type: 'kilit-ac' });
  }

  async siteAccounts(url: string, options: { icons?: boolean } = {}): Promise<SiteAccount[]> {
    // Bağlı sitelerin hesapları da istenir (CHROME_EKLENTISI.md 6.15); önceki sürüm masaüstü alanı tanımaz, yok sayar
    if (options.icons === false) return this.request({ type: 'site-hesaplari', url: pageOrigin(url), simgesiz: true, bagli: true });
    // Sitenin kendi hesaplarının hepsi aynı sitenin: masaüstü simgeyi yalnız ilk hesapta gönderir (C11). Bağlı sitenin
    // hesabı kendi simgesiyle gelir, sayfanın sitesininkini almaz.
    const accounts = await this.request<SiteAccount[]>({ type: 'site-hesaplari', url: pageOrigin(url), bagli: true });
    const icon = accounts.find((account) => account.icon && !account.linkedSite)?.icon;
    return icon ? accounts.map((account) => (account.icon || account.linkedSite ? account : { ...account, icon })) : accounts;
  }

  search(query: string): Promise<SiteAccount[]> {
    return this.request({ type: 'ara', query });
  }

  credential(accountId: string): Promise<{ username: string; password: string }> {
    return this.request({ type: 'kimlik-bilgisi', accountId });
  }

  oneTimeCode(accountId: string): Promise<OneTimeCode> {
    return this.request({ type: 'dogrulama-kodu', accountId });
  }

  record(accountId: string): Promise<EditableRecord> {
    return this.request({ type: 'kayit-getir', accountId });
  }

  async save(record: EditableRecord, accountId?: string): Promise<string> {
    const { id } = await this.request<{ id: string }>({ type: 'kaydet', accountId, record });
    return id;
  }

  async remove(accountId: string): Promise<void> {
    await this.request({ type: 'sil', accountId });
  }

  async lock(): Promise<void> {
    await this.request({ type: 'kilitle' });
  }

  copy(accountId: string, field: 'parola' | 'kod'): Promise<boolean> {
    return this.supported({ type: 'kopyala', accountId, field });
  }

  generateAndCopy(): Promise<boolean> {
    return this.supported({ type: 'uret-kopyala' });
  }

  saveDecision(login: CapturedCredentials): Promise<SaveDecision | undefined> {
    return this.unlessUnknown({ type: 'kaydetme-karari', login });
  }

  updatePassword(accountId: string, login: CapturedCredentials): Promise<PasswordUpdate> {
    return this.request({ type: 'parola-guncelle', accountId, login });
  }

  undoUpdate(accountId: string): Promise<UndoOutcome | undefined> {
    return this.unlessUnknown({ type: 'geri-al', accountId });
  }

  /** Masaüstü isteği yaptıysa true; bilmiyorsa (önceki sürüm: 'gecersiz') false, eklenti eski yoldan yapar. */
  private async supported(request: ExtensionRequest): Promise<boolean> {
    try {
      await this.request(request);
      return true;
    } catch (error) {
      if (error instanceof LinkError && error.code === 'gecersiz') return false;
      throw error;
    }
  }

  /** İsteğin sonucu; masaüstü isteği bilmiyorsa (önceki sürüm: 'gecersiz') undefined. */
  private async unlessUnknown<T>(request: ExtensionRequest): Promise<T | undefined> {
    try {
      return await this.request<T>(request);
    } catch (error) {
      if (error instanceof LinkError && error.code === 'gecersiz') return undefined;
      throw error;
    }
  }

  /**
   * İlk kullanımda üretilip eklentinin deposunda (chrome.storage.local) saklanır; Mac'te bir kez onaylanır.
   * Açılır pencere de arka plan çalışanı da aynı kimliği kullanır.
   */
  private async client(): Promise<ExtensionClient> {
    this.stored ??= loadClient(this.options.createClient ?? true);
    const stored = await this.stored;
    if (!stored) {
      this.stored = undefined;
      throw new LinkError("Bu tarayıcı Codeyzer Pass'e bağlanmamış.", 'eslesmemis');
    }
    return { ...stored, name: browserName() };
  }

  private async request<T>(request: ExtensionRequest): Promise<T> {
    if (!chrome.runtime?.connectNative) {
      throw new Error('Eklentinin native messaging izni yok.');
    }
    const client = await this.client();
    const id = ++this.sequence;
    clearTimeout(this.idleTimer);
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiting.delete(id);
        this.scheduleIdleDisconnect();
        reject(new UserError('Masaüstü uygulaması cevap vermedi.'));
      }, WAITING_TIMEOUTS[request.type] ?? DEFAULT_TIMEOUT_MS);
      this.waiting.set(id, { resolve: resolve as (result: unknown) => void, reject, timer });
      this.connect().postMessage({ id, client, request });
    });
  }

  private scheduleIdleDisconnect(): void {
    clearTimeout(this.idleTimer);
    if (this.waiting.size > 0) return;
    this.idleTimer = setTimeout(() => {
      this.port?.disconnect();
      this.port = undefined;
    }, IDLE_DISCONNECT_MS);
  }

  private connect(): chrome.runtime.Port {
    if (this.port) return this.port;
    const port = chrome.runtime.connectNative(NATIVE_HOST_NAME);
    port.onMessage.addListener((message: ExtensionReply & { id?: number }) => {
      const waiting = message.id !== undefined ? this.waiting.get(message.id) : undefined;
      if (!waiting) return;
      this.waiting.delete(message.id as number);
      clearTimeout(waiting.timer);
      this.scheduleIdleDisconnect();
      // Masaüstü hatanın anahtarını da gönderir: eklenti iletiyi tarayıcının dilinde gösterir. Anahtarı bu sürümün
      // kataloğunda yoksa (eklenti ile uygulama ayrı güncellenir) masaüstünün metni gösterilir (messageOf).
      if (message.error) waiting.reject(new LinkError((message.key ?? message.error) as MsgId, message.code, { params: cleanParams(message.params) }));
      else waiting.resolve(message.result);
    });
    port.onDisconnect.addListener(() => {
      // Köprü kurulu değilse ya da masaüstü kapalıysa Chrome bağlantıyı hemen kapatır ve sebebi lastError'a yazar
      // (İngilizce: "Native host has exited."): sebep günlüğe, kullanıcıya Türkçe ileti (inceleme bulgusu A7)
      const reason = chrome.runtime.lastError?.message;
      this.port = undefined;
      clearTimeout(this.idleTimer);
      this.waiting.forEach(({ reject, timer }) => {
        clearTimeout(timer);
        reject(reason ? new UserError('Masaüstü uygulamasına ulaşılamadı.', { cause: reason }) : new UserError('Masaüstü bağlantısı kapandı.'));
      });
      this.waiting.clear();
    });
    this.port = port;
    return port;
  }
}

function isStoredClient(value: unknown): value is StoredClient {
  const client = value as Partial<StoredClient> | null;
  return typeof client?.id === 'string' && client.id.length > 0 && typeof client.key === 'string' && client.key.length > 0;
}

/** Önceki sürüm kimliği açılır pencerenin localStorage'ında tutuyordu; arka plan çalışanının localStorage'ı yok. */
function legacyClient(): StoredClient | undefined {
  try {
    const value = JSON.parse(globalThis.localStorage?.getItem(CLIENT_STORAGE_KEY) ?? 'null');
    return isStoredClient(value) ? { id: value.id, key: value.key } : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Kimlik eklentinin sayfaları arasında kilitle üretilir (Web Locks): kurulunca açılan karşılama sekmesi ve açılır pencere aynı
 * anda açılabilir; ikisi de boş depo görüp ayrı kimlik yazsaydı Mac'te onaylanan kimlik sonradan yazılanla ezilirdi.
 */
async function loadClient(create: boolean): Promise<StoredClient | undefined> {
  const locks = (globalThis.navigator as Navigator | undefined)?.locks;
  if (!create || !locks) return readOrCreateClient(create);
  return locks.request(CLIENT_STORAGE_KEY, () => readOrCreateClient(create));
}

async function readOrCreateClient(create: boolean): Promise<StoredClient | undefined> {
  const stored = (await chrome.storage.local.get(CLIENT_STORAGE_KEY))[CLIENT_STORAGE_KEY];
  if (isStoredClient(stored)) return stored;
  if (!create) return undefined;
  // Önceki sürümün kimliği taşınır: Mac'teki onay boşa gitmez, tarayıcı yeniden eşleştirilmez
  const legacy = legacyClient();
  const client = legacy ?? { id: crypto.randomUUID(), key: bytesToBase64Url(crypto.getRandomValues(new Uint8Array(32))) };
  await chrome.storage.local.set({ [CLIENT_STORAGE_KEY]: client });
  if (legacy) globalThis.localStorage?.removeItem(CLIENT_STORAGE_KEY);
  return client;
}

/** Mac'teki onay ekranında görünen ad. */
function browserName(): string {
  if ((navigator as Navigator & { brave?: unknown }).brave) return 'Brave';
  if (/\bEdg\//.test(navigator.userAgent)) return 'Edge';
  if (/\bOPR\//.test(navigator.userAgent)) return 'Opera';
  return 'Chrome';
}
