import type { RecordConflict, RegistryOp, StoredRecord } from './types';

/**
 * Platform katmanının sağladığı kalıcı depolar. Çekirdek sadece şifreli kayıt ve imzalı işlem saklar;
 * düz metin hiçbir zaman bu arayüzlerden geçmez.
 * Uygulamalar: Capacitor Preferences (iOS/Android), Electron dosya sistemi, testlerde bellek.
 */
export interface RecordStore {
  getAll(): Promise<StoredRecord[]>;
  get(id: string): Promise<StoredRecord | undefined>;
  /** Aynı id'li kayıtların yerine yazar. */
  putMany(records: StoredRecord[]): Promise<void>;
}

export interface RegistryStore {
  /** Kabul sırasıyla (ML-DSA anahtarının sabitlenmesi bu sıraya bağlıdır, AGENTS.md 3.14). */
  getAll(): Promise<RegistryOp[]>;
  /** Aynı opId'li işlemler tekrar yazılabilir (etkisizdir). */
  putMany(ops: RegistryOp[]): Promise<void>;
  /** Geçersiz kalan işlemleri siler (anahtarı sabitlenen cihazın ML-DSA imzasız, onaysız işlemi). */
  removeMany(opIds: string[]): Promise<void>;
}

/**
 * Bu cihazda yapılıp başka cihazdan gelen halle ezilen kayıt halleri (inceleme bulgusu S7): yerel anahtarla şifreli,
 * cihaza özel, eşitlenmez. Anahtarı conflictKey.
 */
export interface ConflictStore {
  getAll(): Promise<RecordConflict[]>;
  /** Aynı anahtarlı çakışmanın yerine yazar. */
  putMany(conflicts: RecordConflict[]): Promise<void>;
  removeMany(keys: string[]): Promise<void>;
}

/** Çakışmanın anahtarı: ezilen halin kaydı ve damgası. */
export const conflictKey = ({ lost }: RecordConflict): string => JSON.stringify([lost.id, lost.hlc]);
