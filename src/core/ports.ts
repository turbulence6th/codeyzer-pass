import type { RegistryOp, StoredRecord } from './types';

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
