import { arrivalOf, counterOf, isDigest, knowledgeDigest } from '../core';

/**
 * Geliş sırasının bu cihazdaki kaydı (POSTA_VE_BULUT.md 3.8 › Ulaştığı bilinmiyor; 25 Aralık 2026; çekirdekte
 * sync/arrival.ts). Kayıt sürümleri saklandıkları yazmanın sırasını taşır (`StoredRecord.n`); burada sayacın kendisi ve bu
 * cihazın son hesapladığı kısa özetlerin o anki sayaç değeri (halka) durur. Eş bir kısa özet bildirince (posta cevabı, durum
 * mektubu) halkada aranır: bu cihazın v anındaki özetiyse eş o hali taşır, geliş sırası v'den büyük olmayan her sürüm ondadır
 * (eşin sırası, `PeerSyncInfo.seq`). Bugünkü özetle aynı olması bunun özel halidir; eşin bu cihazın daha eski bir haline eşit
 * olması da sayılır.
 *
 * Yalnız bu cihazda (`codeyzer.gelis-sirasi`), eşitlenmez; kayıt, mektup ve zarf biçimi değişmez. Önceki sürüm bu depoyu
 * bilmez, dokunmaz; kaydı yeniden yazınca sırasını düşürür. Sırasız kayıtlar `legacyN` sırasında sayılır: ilk açılışta 0
 * (sıradan önce saklanmışlar; eşin ilk sırası onları kapsar). Bunu tanımak için sırasız kayıtların [kimlik, damga] özeti de
 * tutulur (legacy): açılışta tutmuyorsa (ya da depo bozuk, ya da yok ama eşlerin sırası var) arada önceki sürüm kayıt
 * yazmıştır; sırasız kayıtlar yeni bir sıra alır (sayacın bir fazlası, depoya yazılır, kayda yazılmaz): eşlerin bugünkü
 * sırası onları kapsamaz, sonraki eşitleme kapsar. Kayıtlar yalnız bunun için yeniden yazılmaz.
 */
export interface ArrivalLog {
  v: 1;
  /** Sayacın son bilinen değeri (motorunki ondan ve diskteki sıralardan devam eder). */
  n: number;
  /** Son hesaplanan kısa özetler, yeniden eskiye: [özet, o anki sayaç]. */
  ring: Array<[string, number]>;
  /** Sırasız kayıtların [kimlik, damga] listesinin kısa özeti (legacyMark); yazılmadıysa yok. */
  legacy?: string;
  /** Sırasız kayıtların sayıldığı sıra: ilk açılışta 0, önceki sürüm arada kayıt yazdıysa o açılıştaki yeni sıra. */
  legacyN?: number;
  /**
   * Cihaz listesi işlemlerinin geliş sırası (onarım, Z1; repair.ts): [işlem kimliği, sayaç, getiren eş]. İşlem kayıt gibi
   * diske sırasıyla yazılmaz; burada tutulur. Yalnız listedeki işlemler; önceki sürümün getirdiği işlem yok (sıradan önce
   * sayılır). İsteğe bağlı: önceki sürüm bilmez, depoyu yeniden yazmaz.
   */
  ops?: Array<[string, number] | [string, number, string]>;
}

/** Saklanan işlem sırası en çok (cihaz listesi küçüktür; aşarsa en eskiler düşer). */
export const MAX_OP_ARRIVALS = 4096;

/** Halkadaki özet sayısı (~4 KB). */
export const RING_SIZE = 64;
/** Eş başına saklanan, eşin bildirdiği ve halkada bulunan özetler (PeerSyncInfo.anchors). */
export const MAX_ANCHORS = 4;

export const emptyArrivalLog = (): ArrivalLog => ({ v: 1, n: 0, ring: [] });

/** Depodaki kayıt: yoksa absent, okunamıyorsa corrupt (önceki davranışa dönülür). */
export function parseArrivalLog(raw: string | null): { log: ArrivalLog; status: 'ok' | 'absent' | 'corrupt' } {
  if (raw === null) return { log: emptyArrivalLog(), status: 'absent' };
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return { log: emptyArrivalLog(), status: 'corrupt' };
  }
  if (!isObject(value) || value.v !== 1 || counterOf(value.n) === undefined || !Array.isArray(value.ring)) {
    return { log: emptyArrivalLog(), status: 'corrupt' };
  }
  const ring = value.ring.filter(isAnchor).slice(0, RING_SIZE);
  const legacyN = counterOf(value.legacyN);
  const ops = Array.isArray(value.ops) ? value.ops.filter(isOpArrival).slice(-MAX_OP_ARRIVALS) : undefined;
  return {
    log: {
      v: 1,
      n: value.n as number,
      ring,
      ...(isDigest(value.legacy) && { legacy: value.legacy }),
      ...(legacyN !== undefined && { legacyN }),
      ...(ops && { ops }),
    },
    status: 'ok',
  };
}

/**
 * Hesaplanan kısa özet ve o anki sayaç (sayaç özetin bildiklerinden önce okunmuş olmalı: büyük okunsaydı eş sonradan gelen
 * sürümü de taşıyor sayılırdı). Aynı özet önceden daha küçük sayaçla görüldüyse o kalır, öne alınır. Değişmediyse aynı nesne.
 */
export function noteDigest(log: ArrivalLog, digest: string, n: number): ArrivalLog {
  const known = log.ring.find(([seen]) => seen === digest);
  const value = known ? Math.min(known[1], n) : n;
  if (log.ring[0]?.[0] === digest && log.ring[0][1] === value) return log;
  return { ...log, ring: [[digest, value] as [string, number], ...log.ring.filter(([seen]) => seen !== digest)].slice(0, RING_SIZE) };
}

/**
 * Uygulanan cihaz listesi işlemleri o anki sayaçla (motor işlemleri uygularken sayacı artırır) ve getiren eşle girer; zaten
 * olanın sırası değişmez, listede olmayanlar (current) düşer. Değişmediyse aynı nesne.
 */
export function noteOps(log: ArrivalLog, opIds: readonly string[], n: number, src: string | undefined, current: ReadonlySet<string>): ArrivalLog {
  const known = new Set((log.ops ?? []).map(([opId]) => opId));
  const fresh = opIds.filter((opId) => !known.has(opId) && current.has(opId));
  const kept = (log.ops ?? []).filter(([opId]) => current.has(opId));
  if (fresh.length === 0 && kept.length === (log.ops ?? []).length) return log;
  const added = fresh.map((opId): [string, number] | [string, number, string] => (src !== undefined ? [opId, n, src] : [opId, n]));
  return { ...log, ops: [...kept, ...added].slice(-MAX_OP_ARRIVALS) };
}

function isOpArrival(value: unknown): value is [string, number] | [string, number, string] {
  return (
    Array.isArray(value) &&
    (value.length === 2 || value.length === 3) &&
    typeof value[0] === 'string' &&
    value[0].length > 0 &&
    counterOf(value[1]) !== undefined &&
    (value.length === 2 || (typeof value[2] === 'string' && value[2].length > 0))
  );
}

/** Özet bu cihazın halkasında mı: o anki sayaç; değilse undefined. */
export function seenAt(log: ArrivalLog, digest: string): number | undefined {
  return log.ring.find(([seen]) => seen === digest)?.[1];
}

/** Eşin sırası ve özetleri, eşitleme bilgisinde (isteğe bağlı alanlar; önceki sürüm korur ama yazmaz). */
export interface ArrivalEvidence {
  seq?: number;
  anchors?: Array<[string, number]>;
  /** Geçişli sıra (seen.ts › TransitiveEvidence): burada yalnız sayacın alt sınırı ve kanıt olarak okunur. */
  seqVia?: number;
}

/** Eşin sırası; yoksa ya da bozuksa (güvenli tamsayı değil) undefined: damga sınırı geçerli. */
export const seqOf = (info: ArrivalEvidence | undefined): number | undefined => counterOf(info?.seq);

/** Eşin bildirdiği, halkada bulunmuş özetler; bozuk girdi atlanır. */
export const anchorsOf = (info: ArrivalEvidence | undefined): Array<[string, number]> =>
  Array.isArray(info?.anchors) ? info.anchors.filter(isAnchor).slice(0, MAX_ANCHORS) : [];

/** Eşin bu özeti daha önce bildirip halkada bulunmuşsa o anki sayaç (halka dönse de tanınır). */
export const anchorAt = (info: ArrivalEvidence | undefined, digest: string): number | undefined =>
  anchorsOf(info).find(([seen]) => seen === digest)?.[1];

/**
 * Yeni bilgiyle eşin sırası ve özetleri: sıra yalnız ilerler (eşin elindekiler azalmaz; gecikmiş özet onu geri çekmez),
 * yeni özet öne girer, en çok MAX_ANCHORS kalır. Geçersiz değer yok sayılır.
 */
export function mergeEvidence(previous: ArrivalEvidence | undefined, next: ArrivalEvidence): ArrivalEvidence {
  const seqs = [seqOf(previous), seqOf(next)].filter((seq): seq is number => seq !== undefined);
  const fresh = anchorsOf(next);
  const anchors = [...fresh, ...anchorsOf(previous).filter(([seen]) => !fresh.some(([digest]) => digest === seen))].slice(0, MAX_ANCHORS);
  return { ...(seqs.length > 0 && { seq: Math.max(...seqs) }), ...(anchors.length > 0 && { anchors }) };
}

/**
 * Sayacın alt sınırı: dışarıda kullanılmış her değer (kayıt, eşlerin sırası ve özetleri, mektuplar, halka). Sayaç
 * yazılamadan uygulama kapansa da bir değer iki farklı ana verilmez: verilseydi sonra gelen sürüm eşte sayılabilirdi.
 */
export function arrivalFloor(log: ArrivalLog, peers: readonly (ArrivalEvidence | undefined)[], outbox: number): number {
  const values: unknown[] = [
    log.n,
    log.legacyN,
    outbox,
    ...log.ring.map(([, n]) => n),
    // Geçişli sıra da dışarıda kullanılmış bir değerdir (phase 2 incelemesi, bulgu 3)
    ...peers.flatMap((info) => [seqOf(info) ?? 0, info?.seqVia, ...anchorsOf(info).map(([, n]) => n)]),
  ];
  return values.reduce<number>((max, value) => Math.max(max, counterOf(value) ?? 0), 0);
}

/** Eşlerden biri sıra kullanıyor mu (doğrudan, geçişli ya da özet): depo yokken sırasız kayıtlar sayacın bir fazlasında sayılır. */
export function hasArrivalEvidence(peers: readonly (ArrivalEvidence | undefined)[]): boolean {
  return peers.some((info) => seqOf(info) !== undefined || counterOf(info?.seqVia) !== undefined || anchorsOf(info).length > 0);
}

/**
 * Açılışta sırasız kayıtların sırası: ilk açılışta (depo yok, eşlerin sırası da yok) 0; depo okundu ve sırasız kayıtlar
 * yazılırken bırakıldığı gibiyse depodaki; değilse (önceki sürüm arada kayıt yazdı, depo bozuk ya da kayboldu) sayacın bir
 * fazlası: eşlerin bugünkü sırası ve özet halkası onları kapsamaz.
 */
export function legacyArrival(
  parsed: { log: ArrivalLog; status: 'ok' | 'absent' | 'corrupt' },
  mark: string,
  evidence: boolean,
  floor: number
): number {
  const { log, status } = parsed;
  if (status === 'absent' && !evidence) return 0;
  if (status === 'ok' && log.legacy === mark) return log.legacyN ?? 0;
  return Math.min(floor + 1, Number.MAX_SAFE_INTEGER);
}

/** Sırasız (önceki sürümün yazdığı ya da sıradan önce saklanmış) kayıtların [kimlik, damga] listesinin kısa özeti. */
export function legacyMark(records: ReadonlyArray<{ id: string; hlc: string; n?: unknown }>): Promise<string> {
  return knowledgeDigest({ records: records.filter((record) => arrivalOf(record.n) === undefined).map((record): [string, string] => [record.id, record.hlc]), ops: [] });
}

/**
 * Sırasız kayıtların izi, artımlı (4960d21 incelemesi, bulgu 5): açılışta diskten bir kez kurulur; bu sürümün yazdığı kayıt
 * sıra alır, izden çıkar. Kısa özet yalnız iz değişince yeniden hesaplanır (güncellemeden sonra her değişiklikte bütün
 * kayıtlar yeniden özetleniyordu). Bu sürüm sırasız kayıt yazmaz: iz yalnız küçülür.
 */
export class LegacyTrace {
  private readonly versions: Map<string, string>;
  private dirty = false;

  constructor(records: ReadonlyArray<{ id: string; hlc: string; n?: unknown }>) {
    this.versions = new Map(records.filter((record) => arrivalOf(record.n) === undefined).map((record) => [record.id, record.hlc]));
  }

  get size(): number {
    return this.versions.size;
  }

  /** Bu sürümün yazdığı kayıtlar (sıra aldılar). */
  written(ids: Iterable<string>): void {
    for (const id of ids) if (this.versions.delete(id)) this.dirty = true;
  }

  /** İz değiştiyse yeni kısa özeti (legacyMark), değişmediyse undefined. */
  changedMark(): Promise<string | undefined> {
    if (!this.dirty) return Promise.resolve(undefined);
    this.dirty = false;
    return legacyMark(Array.from(this.versions, ([id, hlc]) => ({ id, hlc })));
  }
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isAnchor = (value: unknown): value is [string, number] =>
  Array.isArray(value) && value.length === 2 && isDigest(value[0]) && counterOf(value[1]) !== undefined;
