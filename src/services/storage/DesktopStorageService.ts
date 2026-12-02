import { UserError } from '../../core/errors';
import type { StorageService } from './StorageService';

type LegacyStorage = Pick<Storage, 'getItem' | 'removeItem'>;

/**
 * Masaüstü: kasa kullanıcı veri klasöründe dosyalarda (ana süreç, desktop/src/fileStorage.ts); tarayıcı deposunun
 * (localStorage) birkaç MB'lık sınırı yok. Eski sürüm tarayıcı deposuna yazıyordu: bir anahtar dosyada yoksa oradan bir
 * kez taşınır. Sıra: dosyaya yazılır, geri okunup aynı olduğu doğrulanır, ancak sonra tarayıcı deposundan silinir;
 * doğrulanamazsa hata verilir ve veri tarayıcı deposunda kalır (kasa "okunamadı" der, kurulum ekranına düşmez). Aynı
 * anahtarın işlemleri sıraya girer: taşıma sırasında gelen yazma eski değerle ezilmez.
 */
export class DesktopStorageService implements StorageService {
  private readonly queues = new Map<string, Promise<unknown>>();

  constructor(
    private readonly files: StorageService,
    private readonly legacy: LegacyStorage | undefined = globalThis.localStorage
  ) {}

  getItem(key: string): Promise<string | null> {
    return this.serialize(key, async () => {
      const value = await this.files.getItem(key);
      if (value !== null || !this.legacy) return value;
      const old = this.legacy.getItem(key);
      if (old === null) return null;
      await this.files.setItem(key, old);
      if ((await this.files.getItem(key)) !== old) throw new UserError('Kasa dosyaya taşınamadı.');
      this.legacy.removeItem(key);
      return old;
    });
  }

  setItem(key: string, value: string): Promise<void> {
    return this.serialize(key, async () => {
      await this.files.setItem(key, value);
      this.legacy?.removeItem(key);
    });
  }

  removeItem(key: string): Promise<void> {
    return this.serialize(key, async () => {
      await this.files.removeItem(key);
      this.legacy?.removeItem(key);
    });
  }

  private serialize<T>(key: string, work: () => Promise<T>): Promise<T> {
    const previous = this.queues.get(key) ?? Promise.resolve();
    const next = previous.catch(() => undefined).then(work);
    this.queues.set(key, next);
    void next
      .finally(() => {
        if (this.queues.get(key) === next) this.queues.delete(key);
      })
      .catch(() => undefined);
    return next;
  }
}
