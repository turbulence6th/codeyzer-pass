import { conflictKey } from '../core';
import type { ConflictStore, RecordConflict, RecordStore, RegistryOp, RegistryStore, StoredRecord } from '../core';
import type { StorageService } from '../services/storage/StorageService';

/**
 * Çekirdeğin depo arayüzlerini platformun anahtar-değer deposu üzerinde gerçekler (Preferences, App Group,
 * localStorage). Kayıtlar yerel anahtarla şifrelidir; depoya sadece şifreli metin ve imzalı işlemler yazılır.
 * Liste tek değer olarak yazılır: kişisel kasa boyutları için yeterli ve her yazma atomiktir.
 */
class StorageListStore<T> {
  private cache?: Promise<Map<string, T>>;

  constructor(
    private readonly storage: StorageService,
    private readonly key: string,
    private readonly idOf: (item: T) => string
  ) {}

  async values(): Promise<T[]> {
    return Array.from((await this.load()).values());
  }

  async find(id: string): Promise<T | undefined> {
    return (await this.load()).get(id);
  }

  async put(items: T[]): Promise<void> {
    const next = new Map(await this.load());
    items.forEach((item) => next.set(this.idOf(item), item));
    await this.storage.setItem(this.key, JSON.stringify(Array.from(next.values())));
    this.cache = Promise.resolve(next);
  }

  async remove(ids: string[]): Promise<void> {
    const next = new Map(await this.load());
    const removed = ids.filter((id) => next.delete(id));
    if (removed.length === 0) return;
    await this.storage.setItem(this.key, JSON.stringify(Array.from(next.values())));
    this.cache = Promise.resolve(next);
  }

  private load(): Promise<Map<string, T>> {
    this.cache ??= this.storage.getItem(this.key).then((raw) => {
      if (raw === null) return new Map();
      // Bozuk veri sessizce boş liste sayılmaz; sayılsaydı ilk yazma bütün kasayı silerdi
      const items: unknown = JSON.parse(raw);
      if (!Array.isArray(items)) {
        throw new Error(`Depodaki ${this.key} verisi okunamadı.`);
      }
      return new Map(items.map((item: T) => [this.idOf(item), item]));
    });
    return this.cache;
  }
}

export class StorageRecordStore implements RecordStore {
  private readonly list: StorageListStore<StoredRecord>;

  constructor(storage: StorageService, key: string) {
    this.list = new StorageListStore(storage, key, (record) => record.id);
  }

  getAll(): Promise<StoredRecord[]> {
    return this.list.values();
  }

  get(id: string): Promise<StoredRecord | undefined> {
    return this.list.find(id);
  }

  putMany(records: StoredRecord[]): Promise<void> {
    return this.list.put(records);
  }
}

export class StorageRegistryStore implements RegistryStore {
  private readonly list: StorageListStore<RegistryOp>;

  constructor(storage: StorageService, key: string) {
    this.list = new StorageListStore(storage, key, (op) => op.opId);
  }

  getAll(): Promise<RegistryOp[]> {
    return this.list.values();
  }

  putMany(ops: RegistryOp[]): Promise<void> {
    return this.list.put(ops);
  }

  removeMany(opIds: string[]): Promise<void> {
    return this.list.remove(opIds);
  }
}

/** Bu cihazda ezilen değişiklikler (inceleme bulgusu S7): ezilen hal yerel anahtarla şifreli, eşitlenmez. */
export class StorageConflictStore implements ConflictStore {
  private readonly list: StorageListStore<RecordConflict>;

  constructor(storage: StorageService, key: string) {
    this.list = new StorageListStore(storage, key, conflictKey);
  }

  getAll(): Promise<RecordConflict[]> {
    return this.list.values();
  }

  putMany(conflicts: RecordConflict[]): Promise<void> {
    return this.list.put(conflicts);
  }

  removeMany(keys: string[]): Promise<void> {
    return this.list.remove(keys);
  }
}
