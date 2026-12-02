import type { RecordPayload } from '../../core';
import { summarizeRecord } from '../../app/recordSummary';
import type { RecordSummary } from '../../app/recordSummary';

/** Testlerde tam içerikten listedeki kayıt (VaultApp'in state.records'u gibi): id, damga ve liste bilgisi. */
export function ozet({ id, hlc = '000000000000001:000000:test', payload }: { id: string; hlc?: string; payload?: RecordPayload }): RecordSummary {
  return { ...summarizeRecord(payload ?? { data: { kullaniciAdi: '', parola: '' }, metadata: {} }), id, hlc };
}
