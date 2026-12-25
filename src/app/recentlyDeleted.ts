import { HybridLogicalClock } from '../core';
import type { StoredBlob, StoredRecord } from '../core';
import type { StorageService } from '../services/storage/StorageService';
import type { RecordInfo } from './recordSummary';
import { recordTitle } from './recordView';

/**
 * Son silinenler (KASA_VE_ANAHTARLAR.md 3.6 › Son silinenler; Aralık 2026): silinen kaydın son hali bu cihazda 30 gün
 * saklanır, kullanıcı geri yükler ya da kalıcı siler. Silme eşitlemede değişmez (silme işareti her cihaza gider); saklanan
 * hal cihaza özeldir, eşitlenmez, yedeğe girmez. Depodaki hal kayıtlar gibi bu cihazın yerel anahtarıyla şifrelidir.
 */
export const RECENTLY_DELETED_DAYS = 30;
export const RECENTLY_DELETED_MS = RECENTLY_DELETED_DAYS * 24 * 60 * 60 * 1000;

/** Depodaki öğe (codeyzer.silinenler): kaydın silinmeden önceki hali ve silinme anı. */
export interface DeletedEntry {
  v: 1;
  /** Silinmeden önceki hal, depodaki gibi yerel anahtarla şifreli (özeti ve geçmişi dahil). */
  record: StoredRecord;
  /** Silindiği an (ms): bu cihazda silindiyse silme anı, başka cihazdan geldiyse silme damgasından. */
  deletedAt: number;
  /**
   * Listenin bilgisi (DeletedDisplay: başlık, kullanıcı adı, adres, geçiş anahtarının kimliği), yerel anahtarla şifreli
   * (deletedInfoName). İsteğe bağlı: önceki sürümün öğesinde yok, ilk listelenişte bir kez çıkarılıp eklenir. Liste her
   * açılışta yalnız bunu çözer, kaydın içeriğini değil (AGENTS.md 1.4).
   */
  info?: StoredBlob;
}

/** Arayüzün bilgisi: özetten, gizli alan yok. */
export interface DeletedRecordInfo {
  id: string;
  title: string;
  kullaniciAdi: string;
  url?: string;
  deletedAt: number;
  /** Bu andan sonra açılışta kalıcı silinir. */
  expiresAt: number;
}

/** 30 gün doldu mu; ileri tarihli silme (saat geri alındı) dolmamış sayılır. */
export function isExpired(entry: DeletedEntry, now: number): boolean {
  return now - entry.deletedAt >= RECENTLY_DELETED_MS;
}

/** Başka cihazdan gelen silmenin anı: silme damgasından, bu cihazın saatini geçmeden (damga ileri tarihli olabilir). */
export function deletedAtOf(tombstoneHlc: string, now: number): number {
  try {
    return Math.min(HybridLogicalClock.parse(tombstoneHlc).wallMs, now);
  } catch {
    return now;
  }
}

/**
 * Listenin öğede şifreli duran bilgisi (DeletedEntry.info): özetten, gizli alan yok. passkey: geçiş anahtarının kimliği;
 * anahtar başka bir kayıtta yaşıyorsa (taşındı) öğe geri yüklenmez, anahtar iki kayıtta olurdu.
 */
export interface DeletedDisplay {
  title: string;
  kullaniciAdi: string;
  url?: string;
  passkey?: string;
}

export function deletedDisplayOf(summary: RecordInfo): DeletedDisplay {
  const url = summary.metadata?.url?.trim();
  const passkey = summary.passkey?.credentialId;
  return { title: recordTitle(summary), kullaniciAdi: summary.kullaniciAdi, ...(url && { url }), ...(passkey && { passkey }) };
}

/** Çözülen bilginin biçimi tutmuyorsa undefined (öğe yeniden çıkarılır). */
export function readDeletedDisplay(value: unknown): DeletedDisplay | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const { title, kullaniciAdi, url, passkey } = value as Partial<DeletedDisplay>;
  if (typeof title !== 'string' || typeof kullaniciAdi !== 'string') return undefined;
  if ((url !== undefined && typeof url !== 'string') || (passkey !== undefined && typeof passkey !== 'string')) return undefined;
  return { title, kullaniciAdi, ...(url && { url }), ...(passkey && { passkey }) };
}

/** Bilginin şifresindeki ad: kaydın kimliğine ve haline bağlı, başka öğeye taşınamaz. */
export function deletedInfoName(record: StoredRecord): string {
  return `silinenler:${record.id}:${record.hlc}`;
}

export function deletedInfoOf(entry: DeletedEntry, display: DeletedDisplay): DeletedRecordInfo {
  return {
    id: entry.record.id,
    title: display.title,
    kullaniciAdi: display.kullaniciAdi,
    ...(display.url && { url: display.url }),
    deletedAt: entry.deletedAt,
    expiresAt: entry.deletedAt + RECENTLY_DELETED_MS,
  };
}

/** En son silinenden eskiye. */
export function sortDeleted(list: DeletedRecordInfo[]): DeletedRecordInfo[] {
  return [...list].sort((a, b) => b.deletedAt - a.deletedAt || a.title.localeCompare(b.title, 'tr'));
}

function isStoredBlob(value: unknown): value is StoredBlob {
  if (typeof value !== 'object' || value === null) return false;
  const blob = value as Partial<StoredBlob>;
  return blob.v === 1 && typeof blob.iv === 'string' && typeof blob.ciphertext === 'string';
}

/** Biçimi tutmayan liste bilgisi yok sayılır: öğe kalır, bilgi yeniden çıkarılır. */
function withValidInfo(entry: DeletedEntry): DeletedEntry {
  if (entry.info === undefined || isStoredBlob(entry.info)) return entry;
  const { info: _invalid, ...rest } = entry;
  return rest;
}

function isDeletedEntry(value: unknown): value is DeletedEntry {
  if (typeof value !== 'object' || value === null) return false;
  const entry = value as Partial<DeletedEntry>;
  const record = entry.record as Partial<StoredRecord> | undefined;
  return (
    entry.v === 1 &&
    typeof entry.deletedAt === 'number' &&
    Number.isFinite(entry.deletedAt) &&
    typeof record === 'object' &&
    record !== null &&
    typeof record.id === 'string' &&
    typeof record.hlc === 'string'
  );
}

/**
 * Son silinenlerin deposu: kayıt kimliğiyle tek değer (aynı kaydın yeni silinişi eskisinin yerine geçer). Kasanın deposundan
 * farklı olarak bozuk değer boş sayılır, bozuk öğe atlanır: içindekiler kasanın kendisi değil, silinmiş hallerin kopyası;
 * okunamayan depo silmeyi, kilit açmayı ve eşitlemeyi durdurmamalı. Yazmalar tek sırada yapılır: yerel silme, başka
 * cihazın silmesi ve listenin temizliği aynı anda gelir, biri ötekinin yazdığını ezmemeli. Okunamayan depo saklanmaz,
 * sonraki çağrıda yeniden okunur.
 */
export class StorageDeletedStore {
  private cache?: Promise<Map<string, DeletedEntry>>;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly storage: StorageService,
    private readonly key: string
  ) {}

  /** Yazma sırasındaki işler bittikten sonraki hal. */
  all(): Promise<DeletedEntry[]> {
    return this.enqueue(async () => Array.from((await this.load()).values()));
  }

  put(entries: DeletedEntry[]): Promise<void> {
    return this.mutate((next) => {
      entries.forEach((entry) => next.set(entry.record.id, entry));
      return entries.length > 0;
    });
  }

  remove(ids: readonly string[]): Promise<void> {
    return this.mutate((next) => ids.reduce((changed, id) => next.delete(id) || changed, false));
  }

  /**
   * Verilen öğeleri, depoda hâlâ aynı halleri duruyorsa bırakır (listelenirken eskiyen, süresi dolan): arada aynı kaydın
   * yeni silinişi girdiyse o kalır.
   */
  discard(entries: readonly DeletedEntry[]): Promise<void> {
    return this.mutate((next) =>
      entries.reduce((changed, entry) => {
        const current = next.get(entry.record.id);
        if (!current || current.record.hlc !== entry.record.hlc || current.deletedAt !== entry.deletedAt) return changed;
        next.delete(entry.record.id);
        return true;
      }, false)
    );
  }

  /** Öğeye liste bilgisini ekler (önceki öğenin yükseltilmesi); öğe arada değiştiyse dokunmaz. */
  annotate(entry: DeletedEntry, info: StoredBlob): Promise<void> {
    return this.mutate((next) => {
      const current = next.get(entry.record.id);
      if (!current || current.record.hlc !== entry.record.hlc || current.deletedAt !== entry.deletedAt) return false;
      next.set(entry.record.id, { ...current, info });
      return true;
    });
  }

  clear(): Promise<void> {
    return this.enqueue(async () => {
      await this.storage.removeItem(this.key);
      this.cache = Promise.resolve(new Map());
    });
  }

  /** change değişiklik yaptıysa yeni hal yazılır; önbellek yalnız yazma başarılıysa değişir. */
  private mutate(change: (next: Map<string, DeletedEntry>) => boolean): Promise<void> {
    return this.enqueue(async () => {
      const next = new Map(await this.load());
      if (!change(next)) return;
      if (next.size === 0) await this.storage.removeItem(this.key);
      else await this.storage.setItem(this.key, JSON.stringify(Array.from(next.values())));
      this.cache = Promise.resolve(next);
    });
  }

  private enqueue<T>(work: () => Promise<T>): Promise<T> {
    const result = this.queue.then(work);
    this.queue = result.catch(() => undefined);
    return result;
  }

  private load(): Promise<Map<string, DeletedEntry>> {
    this.cache ??= this.storage.getItem(this.key).then(
      (raw) => {
        let items: unknown;
        try {
          items = raw === null ? [] : JSON.parse(raw);
        } catch {
          items = [];
        }
        const entries = Array.isArray(items) ? items.filter(isDeletedEntry).map(withValidInfo) : [];
        return new Map(entries.map((entry) => [entry.record.id, entry]));
      },
      (error: unknown) => {
        this.cache = undefined;
        throw error;
      }
    );
    return this.cache;
  }
}
