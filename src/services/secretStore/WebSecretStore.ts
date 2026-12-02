import { SecretStore, UNLOCK_READY, UnlockMethod, UnlockReadiness } from './SecretStore';

const STORE = 'gizli';
const WRAP_KEY_ID = '__sarma-anahtari';

interface SealedSecret {
  iv: Uint8Array<ArrayBuffer>;
  data: ArrayBuffer;
}

/**
 * Tarayıcı (geliştirme ortamı): sırlar IndexedDB'de, dışa aktarılamayan bir AES-GCM anahtarıyla şifreli durur.
 * Anahtar da IndexedDB'de CryptoKey olarak saklanır ve ham hali okunamaz. Bu, diske kopyalanan dosyaya karşı
 * korur ama aynı kökende çalışan betiğe karşı korumaz; gerçek platformlarda işletim sistemi deposu kullanılır.
 */
export class WebSecretStore implements SecretStore {
  private db?: Promise<IDBDatabase>;

  constructor(private readonly dbName = 'codeyzer-pass') {}

  async unlockMethod(): Promise<UnlockMethod> {
    return 'none';
  }

  async unlockReadiness(): Promise<UnlockReadiness> {
    return UNLOCK_READY;
  }

  async openUnlockSetup(): Promise<void> {}

  async load(key: string): Promise<string | null> {
    const db = await this.open();
    const sealed = await request<SealedSecret | undefined>(db.transaction(STORE).objectStore(STORE).get(key));
    if (!sealed) return null;
    const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: sealed.iv }, await this.wrapKey(db), sealed.data);
    return new TextDecoder().decode(plaintext);
  }

  async save(key: string, value: string): Promise<void> {
    const db = await this.open();
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await this.wrapKey(db), new TextEncoder().encode(value));
    await request(db.transaction(STORE, 'readwrite').objectStore(STORE).put({ iv, data } satisfies SealedSecret, key));
  }

  /** Tarayıcıda zaten doğrulama yok. */
  loadBackground(key: string): Promise<string | null> {
    return this.load(key);
  }

  saveBackground(key: string, value: string): Promise<void> {
    return this.save(key, value);
  }

  async remove(key: string): Promise<void> {
    const db = await this.open();
    await request(db.transaction(STORE, 'readwrite').objectStore(STORE).delete(key));
  }

  private open(): Promise<IDBDatabase> {
    this.db ??= new Promise((resolve, reject) => {
      const opening = indexedDB.open(this.dbName, 1);
      opening.onupgradeneeded = () => opening.result.createObjectStore(STORE);
      opening.onsuccess = () => resolve(opening.result);
      opening.onerror = () => reject(opening.error);
    });
    return this.db;
  }

  private async wrapKey(db: IDBDatabase): Promise<CryptoKey> {
    const existing = await request<CryptoKey | undefined>(db.transaction(STORE).objectStore(STORE).get(WRAP_KEY_ID));
    if (existing) return existing;
    const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    // Aynı anda iki sekme anahtar üretirse ilk yazılan kalır
    const tx = db.transaction(STORE, 'readwrite');
    const stored = await request<CryptoKey | undefined>(tx.objectStore(STORE).get(WRAP_KEY_ID));
    if (stored) return stored;
    await request(tx.objectStore(STORE).put(key, WRAP_KEY_ID));
    return key;
  }
}

function request<T>(req: IDBRequest): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result as T);
    req.onerror = () => reject(req.error);
  });
}
