import { HybridLogicalClock } from '../hlc';

export interface Versioned {
  id: string;
  hlc: string;
}

/**
 * Aday sürüm, mevcut sürümden daha yeni mi?
 * Eşit damga aynı olay demektir (HLC cihaz kimliği ve sayaç içerir), bu yüzden eşitlik "daha yeni" sayılmaz.
 */
export const isNewer = (candidate: { hlc: string }, current?: { hlc: string }): boolean =>
  !current || HybridLogicalClock.compare(candidate.hlc, current.hlc) > 0;

/**
 * Gelen sürümlerden mevcut durumdakinden daha yeni olanları seçer ("son yazan kazanır").
 * Aynı kayıt birden fazla gelirse en yenisi seçilir. Mevcut durumu değiştirmez.
 * İşlem değişmeli, birleşmeli ve tekrara dayanıklıdır: sıra ve tekrar ne olursa olsun sonuç aynıdır.
 */
export function selectNewer<T extends Versioned>(
  current: ReadonlyMap<string, { hlc: string }>,
  incoming: Iterable<T>
): T[] {
  const winners = new Map<string, T>();
  for (const record of incoming) {
    const best = winners.get(record.id);
    if (best && !isNewer(record, best)) continue;
    if (!isNewer(record, current.get(record.id))) continue;
    winners.set(record.id, record);
  }
  return Array.from(winners.values());
}

/** selectNewer sonucunu duruma uygular; kabul edilen sürümleri döner. */
export function mergeInto<T extends Versioned>(state: Map<string, T>, incoming: Iterable<T>): T[] {
  const accepted = selectNewer(state, incoming);
  for (const record of accepted) {
    state.set(record.id, record);
  }
  return accepted;
}
