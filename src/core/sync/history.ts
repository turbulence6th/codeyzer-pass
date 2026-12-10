import { HybridLogicalClock } from '../hlc';

/**
 * Kayıt halinin geçmişi (inceleme bulgusu S7; mimari 5.1 › Aynı anda düzenleme): halin üstüne kurulduğu değişiklikler,
 * değişiklik yapan her cihazın en son değişikliğinin damgasıyla (damgalı sürüm vektörü). Halin kendi damgası da
 * içindedir. Bir hal, bir cihazın değişikliğini ancak geçmişinde o cihazın o damgası ya da daha yenisi varsa içerir (onun
 * üstüne kurulmuştur); yoksa iki değişiklik birbirini görmeden yapılmıştır. Kayıtla eşitlenir, diskte ayrı şifreli durur.
 *
 * İsteğe bağlıdır: önceki sürüm yazmaz, sakladığı kayıtta düşürür. Geçmişi olmayan gelen hal "bilinmiyor" sayılır,
 * çakışma bildirilmez; geçmişi olmayan halin üstüne yazan cihaz o hali yalnız kendi damgasıyla sayar.
 */

/** Geçmişte tutulan en çok damga (en yenileri): kaydı değiştiren cihaz sayısı bundan küçüktür. */
export const MAX_HISTORY = 16;
/** Bundan uzun gelen geçmiş bozuk sayılır (sonraki sürüm sınırı büyütürse diye MAX_HISTORY'den geniş). */
const MAX_HISTORY_INPUT = 256;

const byNewest = (a: string, b: string): number => HybridLogicalClock.compare(b, a);

/** Cihaz başına en yeni damga, en yeniden eskiye, en çok MAX_HISTORY. */
function compact(hlcs: readonly string[]): string[] {
  const newest = new Map<string, string>();
  for (const hlc of hlcs) {
    const node = HybridLogicalClock.nodeIdOf(hlc);
    if (node === undefined) continue;
    const known = newest.get(node);
    if (known === undefined || HybridLogicalClock.compare(hlc, known) > 0) newest.set(node, hlc);
  }
  return [...newest.values()].sort(byNewest).slice(0, MAX_HISTORY);
}

/**
 * Gelen ya da diskten okunan geçmiş, halin damgasına göre: geçerli damgalar, halin damgasından yeni olmayanlar (sonraki
 * değişiklik geçmişte olamaz), cihaz başına en yenisi. Halin kendi damgası yoksa geçmiş geçersizdir (undefined): başka
 * hale ait ya da bozuk.
 */
export function historyOf(value: unknown, hlc: string): string[] | undefined {
  if (!Array.isArray(value) || value.length > MAX_HISTORY_INPUT || !HybridLogicalClock.isValid(hlc)) return undefined;
  const valid = value.filter((entry): entry is string => HybridLogicalClock.isValid(entry) && HybridLogicalClock.compare(entry, hlc) <= 0);
  const history = compact(valid);
  return history.includes(hlc) ? history : undefined;
}

/**
 * Yerel yazmanın geçmişi: üstüne yazdığı halin geçmişi (base; yeni kayıtta boş), yazan cihazın girdisi yeni damgayla.
 * Önceki sürümün yazdığı, geçmişi olmayan hal için base yalnız onun damgasıdır.
 */
export function nextHistory(base: readonly string[], next: string): string[] {
  const node = HybridLogicalClock.nodeIdOf(next);
  return compact([...base.filter((hlc) => HybridLogicalClock.nodeIdOf(hlc) !== node), next]);
}

/** Geçmiş, damgası verilen değişikliği içeriyor mu: o cihazın aynı ya da daha yeni bir damgası var mı. */
export function covers(history: readonly string[], hlc: string): boolean {
  const node = HybridLogicalClock.nodeIdOf(hlc);
  return node !== undefined && history.some((entry) => HybridLogicalClock.nodeIdOf(entry) === node && HybridLogicalClock.compare(entry, hlc) >= 0);
}
