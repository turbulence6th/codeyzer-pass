import { conflictKey } from './ports';
import type { ConflictStore, RecordStore, RegistryStore } from './ports';
import type { RecordConflict, RegistryOp, StoredRecord } from './types';

/** Kalıcı depoyu taklit etmek için değerler kopyalanarak saklanır (paylaşılan referans kalmaz). */
const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value));

/** Bellek içi kayıt deposu (testler ve geliştirme için). */
export class MemoryRecordStore implements RecordStore {
  private readonly records = new Map<string, StoredRecord>();

  async getAll(): Promise<StoredRecord[]> {
    return Array.from(this.records.values()).map(copy);
  }

  async get(id: string): Promise<StoredRecord | undefined> {
    const record = this.records.get(id);
    return record ? copy(record) : undefined;
  }

  async putMany(records: StoredRecord[]): Promise<void> {
    for (const record of records) {
      this.records.set(record.id, copy(record));
    }
  }
}

/** Bellek içi cihaz listesi işlem deposu (testler ve geliştirme için). */
export class MemoryRegistryStore implements RegistryStore {
  private readonly ops = new Map<string, RegistryOp>();

  async getAll(): Promise<RegistryOp[]> {
    return Array.from(this.ops.values()).map(copy);
  }

  async putMany(ops: RegistryOp[]): Promise<void> {
    for (const op of ops) {
      this.ops.set(op.opId, copy(op));
    }
  }

  async removeMany(opIds: string[]): Promise<void> {
    opIds.forEach((opId) => this.ops.delete(opId));
  }
}

/** Bellek içi çakışma deposu (testler ve geliştirme için). */
export class MemoryConflictStore implements ConflictStore {
  private readonly conflicts = new Map<string, RecordConflict>();

  async getAll(): Promise<RecordConflict[]> {
    return Array.from(this.conflicts.values()).map(copy);
  }

  async putMany(conflicts: RecordConflict[]): Promise<void> {
    conflicts.forEach((conflict) => this.conflicts.set(conflictKey(conflict), copy(conflict)));
  }

  async removeMany(keys: string[]): Promise<void> {
    keys.forEach((key) => this.conflicts.delete(key));
  }
}
