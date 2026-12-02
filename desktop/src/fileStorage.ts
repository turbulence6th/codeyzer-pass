import { randomBytes } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';

/** Anahtar dosya adı olur: klasör dışına çıkamaz, gizli dosya olamaz. */
const KEY = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const EXTENSION = '.depo';
const TEMPORARY = '.yaziliyor';
/** Giden kutusu sekiz milyon karaktere kadar büyüyebilir (src/app/postOffice.ts); bol pay. */
export const MAX_VALUE_CHARS = 64 * 1024 * 1024;

/**
 * Masaüstünün kalıcı deposu (StorageService): her anahtar kullanıcı veri klasöründe ayrı bir dosya, iPhone'daki gibi.
 * Tarayıcı deposunun (localStorage) birkaç MB'lık sınırı yoktur. Klasör ve dosyalar sadece bu kullanıcıya açık; yazma
 * geçici dosyaya yapılır, diske zorlanır ve yeniden adlandırılır: çökmede yarım dosya kalmaz. Aynı anahtarın okuma ve
 * yazmaları sıraya girer: yazdıktan hemen sonra okuyan eski değeri görmez. İçerik zaten şifrelidir (kayıtlar, simge
 * önbelleği).
 */
export class FileStorage {
  private readonly queues = new Map<string, Promise<unknown>>();

  constructor(private readonly directory: string) {}

  /** Çöken bir yazmadan kalan geçici dosyalar silinir. */
  async cleanup(): Promise<void> {
    const names = await fs.readdir(this.directory).catch(() => [] as string[]);
    await Promise.all(names.filter((name) => name.endsWith(TEMPORARY)).map((name) => fs.rm(path.join(this.directory, name), { force: true })));
  }

  getItem(key: unknown): Promise<string | null> {
    return this.serialize(key, async (file) => {
      try {
        return await fs.readFile(file, 'utf8');
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
        throw error;
      }
    });
  }

  setItem(key: unknown, value: unknown): Promise<void> {
    if (typeof value !== 'string' || value.length > MAX_VALUE_CHARS) return Promise.reject(new Error('Geçersiz değer.'));
    return this.serialize(key, async (file) => {
      await fs.mkdir(this.directory, { recursive: true, mode: 0o700 });
      const temporary = `${file}.${randomBytes(6).toString('hex')}${TEMPORARY}`;
      try {
        const handle = await fs.open(temporary, 'w', 0o600);
        try {
          await handle.writeFile(value, 'utf8');
          await handle.sync();
        } finally {
          await handle.close();
        }
        await fs.rename(temporary, file);
      } catch (error) {
        await fs.rm(temporary, { force: true });
        throw error;
      }
    });
  }

  removeItem(key: unknown): Promise<void> {
    return this.serialize(key, (file) => fs.rm(file, { force: true }));
  }

  private fileOf(key: unknown): string {
    if (typeof key !== 'string' || !KEY.test(key) || key.includes('..')) throw new Error('Geçersiz anahtar.');
    return path.join(this.directory, `${key}${EXTENSION}`);
  }

  private serialize<T>(key: unknown, work: (file: string) => Promise<T>): Promise<T> {
    let file: string;
    try {
      file = this.fileOf(key);
    } catch (error) {
      return Promise.reject(error);
    }
    const previous = this.queues.get(file) ?? Promise.resolve();
    const next = previous.catch(() => undefined).then(() => work(file));
    this.queues.set(file, next);
    void next.finally(() => {
      if (this.queues.get(file) === next) this.queues.delete(file);
    }).catch(() => undefined);
    return next;
  }
}
