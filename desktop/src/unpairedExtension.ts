import { promises as fs } from 'node:fs';

const DAY = 24 * 60 * 60 * 1000;
/** Bağlanmamış eklentinin izi bu kadar gün geçerlidir: daha eskisi görülmedi sayılır. */
export const UNPAIRED_REMEMBER_MS = 30 * DAY;
/** İz her istekte yazılmaz: son yazılan an bundan yeniyse dosyaya dokunulmaz. */
const REWRITE_MS = DAY;

/**
 * "Bağlanmamış bir eklenti masaüstüne ulaştı" bilgisi (ARAYUZ_KURALLARI.md 5.14): eklenti kurulu ama bu uygulamaya bağlı
 * değil, kasa şeridi "Eklentiyi kur" yerine "Eklentiyi bağla" der. Uygulama yeniden açılınca ve tarayıcı kapalıyken de
 * bilinsin diye veri klasöründe durur (`eklenti-eslesmemis.json`); dosyada yalnız son görülme anı vardır, tarayıcının ya da
 * eklentinin kimliği yazılmaz. Bir tarayıcı bağlanınca ve bu cihazdaki kasa silinince (3.16) silinir.
 *
 * Okunamayan, bozuk ya da ileri tarihli dosya görülmedi sayılır; okuma, yazma ve silme hata çıkarmaz (yazılamazsa bilgi
 * bellekte kalır). İşler çağrı sırasıyla tek tek yapılır: art arda gelen kaydetme ve silmede son çağrı kazanır.
 * Dosya verilmezse iz yalnız bellekte durur (testler).
 */
export class UnpairedExtensionMark {
  /** Son görülme anı; null: görülmedi; undefined: henüz okunmadı. */
  private seenAt: number | null | undefined;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly file?: string,
    private readonly now: () => number = Date.now
  ) {}

  seen(): Promise<boolean> {
    return this.run(async () => {
      const at = await this.load();
      return at !== null && this.fresh(at, UNPAIRED_REMEMBER_MS);
    });
  }

  /** Bağlanmamış bir eklenti ulaştı. */
  record(): Promise<void> {
    return this.run(async () => {
      const at = await this.load();
      if (at !== null && this.fresh(at, REWRITE_MS)) return;
      const now = this.now();
      this.seenAt = now;
      await this.write(JSON.stringify({ seenAt: now }));
    });
  }

  /** Bir tarayıcı bağlandı ya da bu cihazdaki kasa silindi. */
  clear(): Promise<void> {
    return this.run(async () => {
      this.seenAt = null;
      await this.write(undefined);
    });
  }

  private fresh(at: number, within: number): boolean {
    const age = this.now() - at;
    return age >= 0 && age < within;
  }

  private run<T>(op: () => Promise<T>): Promise<T> {
    const result = this.queue.then(op);
    this.queue = result.catch(() => undefined);
    return result;
  }

  private async load(): Promise<number | null> {
    if (this.seenAt === undefined) this.seenAt = await this.read();
    return this.seenAt;
  }

  private async read(): Promise<number | null> {
    if (!this.file) return null;
    try {
      const parsed: unknown = JSON.parse(await fs.readFile(this.file, 'utf8'));
      const at = (parsed as { seenAt?: unknown } | null)?.seenAt;
      return typeof at === 'number' && Number.isFinite(at) ? at : null;
    } catch {
      return null;
    }
  }

  /** İçerik verilmezse dosya silinir. */
  private async write(content: string | undefined): Promise<void> {
    if (!this.file) return;
    try {
      if (content === undefined) {
        await fs.rm(this.file, { force: true });
        return;
      }
      const temp = `${this.file}.gecici`;
      try {
        await fs.writeFile(temp, content, { mode: 0o600 });
        await fs.rename(temp, this.file);
      } catch (error) {
        await fs.rm(temp, { force: true }).catch(() => undefined);
        throw error;
      }
    } catch (error) {
      console.warn('[eklenti izi]', error);
    }
  }
}
