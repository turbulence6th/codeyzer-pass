import { counterOf, HybridLogicalClock } from '../core';
import type { InboxReport, SeenClaim } from '../core';
import { MAX_INBOX_RECORDS } from '../core/sync/table';
import { anchorsOf, seqOf } from './arrivals';
import type { ArrivalEvidence } from './arrivals';

/**
 * Geçişli bilgi (POSTA_VE_BULUT.md 3.8 › Geçişli bilgi; 2. aşama, 25 Aralık 2026; 1. aşama: arrivals.ts). Bir cihaz yalnız
 * kendi konuştuğu eşin neyi aldığını bilir: Redmi ile Samsung hiç konuşmuyorsa Fedora'nın aktardığı değişikliğin Samsung'a
 * ulaştığını Redmi bilemezdi. Mektuplar (güncelleme, durum, ayrılış) bunu isteğe bağlı `seen` ile taşır (core SeenClaim):
 * "`by`'daki her cihaz senin kısa özeti `d` olan halini (ya da fazlasını) taşıyor".
 *
 * Kurulması (deriveSeen): X, P'ye yazarken P'nin özetlerinden (`anchors`: P'nin bildirdiği, X'in halkasında bulunan kısa
 * özetler, X'in o anki sayacıyla; P'nin o anki hali X'in o sayaçtaki haline eşitti) yeniden eskiye yürür. Sırası (doğrudan
 * `seq` ya da geçişli `seqVia`) o sayaca ulaşan her Q o hali taşır; X kendini de yazar. Başkasının iddiası olduğu gibi
 * aktarılmaz: hep X'in sıralarından kurulur, zincirler (Redmi–Fedora–X–Samsung) böyle kendiliğinden birleşir. Yalnız geçişli
 * sırasıyla yazılan Q'nun kaynağı da yazılır (SeenClaim.origin: bilgiyi ilk söyleyen); kaynağı ya da aracısı P olan bilgi P'ye
 * geri yazılmaz (VaultApp.echoOf; birkaç adımda dönen yankı, POSTA_VE_BULUT.md 3.8 › Bilgi tablosu). Sayaç ve bildikler aynı adımda
 * okunduğu için (kasa açıkken eşzamanlı; kilitliyken kayıtlar değişmez) özetin hali o sayaca kadar saklananlardır: şişmez.
 *
 * Alınması (receiveSeen): `d` bu cihazın halkasındaysa (ya da bir eşin özetlerinde: hepsi bu cihazın kendi özetleri) o anki
 * sayaç n'dir. Gönderenin kendisi için bu doğrudan bilgidir (onun kendi doğrulanmış sözü, aynı özetin durum mektubuyla
 * gelmesi gibi): `seq` ilerler, giden kutusu budanır. Diğer her Q için geçişlidir: `seqVia` ilerler, aracısı gönderen, kaynağı
 * girdide yazılan (yoksa gönderen).
 *
 * Güven kuralı (25 Aralık 2026, zincir): geçişli bilgi göstergeyi değiştirir; mektubu yalnız veriyi tuttuğu doğrudan bilinen
 * bir taşıyıcının iddiasıyla budar (taşıyanın doğrudan sırası iddia edilen sırayı kapsıyorsa; postOffice.pruneRelayed). Kayıp
 * uyarılarını ("sadece bu cihazda", silmeden önceki uyarılar) yalnız doğrudan bilgi kapatır: onlyHere, "Yeniden bağlan"ın
 * kaybolacakları (unacknowledged), "Önce eşitle" ve ayrılışın beklemesi doğrudan bilgiyle kalır; takılma kararını azaltmak
 * (introductions.knowsMe) güvenli yöndür. Taşıyan iddiadan önce ayrıldıysa hiçbir şey budanmaz; budanan veri yine de
 * onarımla (repair.ts) yerine ulaşır.
 *
 * Gelen kutusu (26 Aralık 2026; POSTA_VE_BULUT.md 3.8 › Gelen kutusu, geçişli): geçişli sıra yalnız eşin açıp işlediğini taşır.
 * A–B–C zincirinde B kilitli C'nin gelen kutusuna bıraktığında A, C'yi "Son eşitleme" ya da "Değişiklikler yolda" gösteriyordu.
 * Tablo isteğe bağlı `inbox`'la olgular taşır: "bu kayıt bu sürümüyle Q'nun gelen kutusunda" (inboxFacts). Olgular yalnız büyür
 * (27 Aralık 2026; kayıt başına en yeni hlc, mergeInboxFacts): alan onları Q'nun eşitleme bilgisinde saklar
 * (PeerSyncInfo.inboxHas), göstergede "gelen kutusunda" sayar (inboxFactsOf → reach.ts relayedInbox) ve kendi bıraktıklarıyla
 * birlikte başkalarına söyler; zincir böylece kendiliğinden çok adımlı olur, sıra ve damga gerekmez, yankı zararsızdır (aynı
 * olgu ikinci kez gelince bir şey değişmez). Olgu, Q kaydın o sürümünü (ya da yenisini) taşıdığı bilinince (sırası ya da
 * geçişli sırası kapsayınca) düşer (VaultApp.pruneInboxFacts): Q açınca bilgi geçişli sırayla zaten yayılır. Boş rapor
 * bilgi değildir, gitmez. Yalnız gösterge: mektup budanmaz, aktarma değişmez, kayıp uyarıları kalkmaz. 26 Aralık'ın damgalı
 * zinciri (inboxRelay, inboxBy, inboxT) kalktı: eski eşitleme bilgisindeki alanlar okunmaz, ilk yazmada düşer.
 */

/** Geçişli sıra, eşitleme bilgisinde (isteğe bağlı alanlar; önceki sürüm yazmaz ama birleştirirken korur). */
export interface TransitiveEvidence extends ArrivalEvidence {
  /** Eş, bu cihazda geliş sırası bundan büyük olmayan her sürümü taşıyor; başka bir cihazın mektubundan öğrenildi. */
  seqVia?: number;
  /** Geçişli sırayı en son ilerleten mektubun göndereni (aracı). */
  viaDevice?: string;
  /**
   * Geçişli sıranın kaynağı: aracı da başkasından duymuşsa onu ilk söyleyen cihaz (SeenClaim.origin); aracının kendi sözüyse
   * yok. Kaynağı bir eş olan bilgi o eşe geri yazılmaz (VaultApp.echoOf).
   */
  viaOrigin?: string;
  /** Geçişli sıranın en son ilerlediği an (bu cihazın saatiyle). */
  viaAt?: number;
  /** Bu eşe en son söylenen bilginin izi (SyncCoordinator söyleme kuyruğu; partsKey'in shortHash'i): aynısı yeniden gönderilmez. */
  seenKey?: string;
  /**
   * Bu eşten en son geçişli bilgi (seen) gelen an. Yoksa eş önceki sürümdür ya da henüz yollamadı: taşıdığını ulaştırdığı
   * bu cihaza hiç bildirilmez, kart onu taşıyan saymaz (PeerStatus "Değişiklikler yolda").
   */
  claimsAt?: number;
  /**
   * Bu eşin gelen kutusunda olduğu başka cihazlardan bilinen kayıtlar (27 Aralık 2026; yukarıda › Gelen kutusu): [kayıt kimliği,
   * hlc] çiftleri, kayıt başına en yeni hlc, yalnız büyür (mergeInboxFacts), eş kaydı taşıyınca düşer. Yalnız göstergeler (reach.ts
   * relayedInbox); önceki sürüm yazmaz, eşitleme bilgisini birleştirirken korur.
   */
  inboxHas?: Array<[string, string]>;
}

/** 26 Aralık'ın damgalı zincirinin eşitleme bilgisindeki alanları: okunmaz, ilk yazmada düşer (VaultApp.recordSync). */
export const RETIRED_INBOX_FIELDS = ['inboxBy', 'inboxT', 'inboxFrom', 'inboxAt'] as const;

/** Geçişli sıra; yoksa ya da bozuksa undefined. */
export const seqViaOf = (info: TransitiveEvidence | undefined): number | undefined => counterOf(info?.seqVia);

/** Eşte olduğu bilinen sıra (göstergeler için): doğrudan ve geçişli sıranın büyüğü. */
export function reachSeqOf(info: TransitiveEvidence | undefined): number | undefined {
  const values = [seqOf(info), seqViaOf(info)].filter((value): value is number => value !== undefined);
  return values.length > 0 ? Math.max(...values) : undefined;
}

/** Göstergenin geçişli kısmı: geçişli sıra doğrudandan ilerideyse sırası, aracısı, anı ve (varsa) kaynağı; değilse undefined. */
export function transitiveOf(info: TransitiveEvidence | undefined): { seq: number; device: string; at: number; origin?: string } | undefined {
  const via = seqViaOf(info);
  if (via === undefined || typeof info?.viaDevice !== 'string' || info.viaDevice.length === 0) return undefined;
  if (typeof info.viaAt !== 'number' || !Number.isFinite(info.viaAt)) return undefined;
  const direct = seqOf(info);
  if (direct !== undefined && via <= direct) return undefined;
  const origin = typeof info.viaOrigin === 'string' && info.viaOrigin.length > 0 ? info.viaOrigin : undefined;
  return { seq: via, device: info.viaDevice, at: info.viaAt, ...(origin && { origin }) };
}

/**
 * P'ye giden mektubun geçişli bilgisi. members: listedeki eşler (bu cihaz hariç). Her cihaz taşıdığı en yeni özetin
 * girdisinde bir kez yazılır (eski özet yenisinin parçasıdır); yeni cihaz eklemeyen girdi yazılmaz. own: bu cihazın son hali
 * [kısa özet, sayaç] (halkanın başı): eş o hale hiç eşit olduysa onu kendi halkasında tanır. Yalnız bulutla konuşan eşte
 * eşin yeni özeti gelmez (değişikliğini alan cihaz durum mektubu yollar, eş cevap yollamaz); hepsi aynı hale gelince bu
 * girdi yeter. Özetlerin girdilerinden bağımsız kurulur: eş tanımasa da bilgi kaybolmaz.
 */
export function deriveSeen(
  selfId: string,
  peerId: string,
  meta: Readonly<Record<string, TransitiveEvidence | undefined>>,
  members: readonly string[],
  own?: readonly [string, number]
): SeenClaim[] {
  // Bilgisi eşin kendisinden gelen cihaz (geçişli sırasının aracısı ya da kaynağı eş) ona yalnız doğrudan sırasıyla yazılır:
  // eşin sözü ona geri dönmez (mektupta da tabloda da; birkaç adımda dönen yankı, VaultApp.echoOf)
  const reachOf = (deviceId: string) => {
    const via = transitiveOf(meta[deviceId]);
    return via && (via.device === peerId || via.origin === peerId) ? seqOf(meta[deviceId]) : reachSeqOf(meta[deviceId]);
  };
  const qualifying = (n: number) =>
    members.filter((deviceId) => {
      if (deviceId === peerId || deviceId === selfId) return false;
      const reach = reachOf(deviceId);
      return reach !== undefined && reach >= n;
    });
  // Yalnız geçişli sırasıyla yazılan cihazın kaynağı: ilk söyleyen (aracının kendi sözüyse aracı). Doğrudan sırası yeten yazılmaz.
  // Kaynak listede değilse (çıkarıldı) aracı yazılır; o da değilse kaynak yok: listede olmayan kimlik taşınmaz
  const listed = (id: string | undefined) => (id !== undefined && (id === selfId || members.includes(id)) ? id : undefined);
  const claim = (d: string, n: number, by: string[]): SeenClaim => {
    const origin = by.flatMap((deviceId) => {
      const direct = seqOf(meta[deviceId]);
      if (deviceId === selfId || (direct !== undefined && direct >= n)) return [];
      const via = transitiveOf(meta[deviceId]);
      const source = via && (listed(via.origin) ?? listed(via.device));
      return source ? [[deviceId, source] as const] : [];
    });
    return origin.length > 0 ? { d, by, origin: Object.fromEntries(origin) } : { d, by };
  };
  const claims: SeenClaim[] = [];
  const anchors = anchorsOf(meta[peerId]);
  const ownN = own && counterOf(own[1]);
  if (own && ownN !== undefined && !anchors.some(([d]) => d === own[0])) claims.push(claim(own[0], ownN, [selfId, ...qualifying(ownN)]));
  const placed = new Set<string>();
  for (const [d, n] of anchors) {
    const by = [...(placed.has(selfId) ? [] : [selfId]), ...qualifying(n).filter((deviceId) => !placed.has(deviceId))];
    by.forEach((deviceId) => placed.add(deviceId));
    if (by.length > 0) claims.push(claim(d, n, by));
  }
  return claims;
}

/**
 * Eşe söylenecek bilginin cihaz başına parçaları (SyncCoordinator söyleme kuyruğu ve tablonun izi; 27 Aralık 2026): geçişli
 * bilgide cihazın taşıdığı özetler (c:; bu cihaz ve skip'teki cihazlar hariç: bilgisi eşin kendisinden gelenler, yankı olmasın),
 * gelen kutusu olgularında bu cihazın kendi gözlemi (o:; kilitli eşin gelen kutusuna bıraktığı) ve başkalarından duyduğu (i:).
 * Parçası değişen cihaz "değişen cihazdır" (borç ve kendi gözlemi aciliyeti verir). Boş parça yazılmaz.
 */
export function tellParts(
  claims: readonly SeenClaim[] | undefined,
  selfId: string,
  skip: ReadonlySet<string> = new Set(),
  own?: InboxReport,
  heard?: InboxReport
): Map<string, string> {
  const segments = new Map<string, { c: string[]; o: string[]; i: string[] }>();
  const of = (deviceId: string) => {
    let entry = segments.get(deviceId);
    if (!entry) segments.set(deviceId, (entry = { c: [], o: [], i: [] }));
    return entry;
  };
  for (const claim of claims ?? []) {
    for (const deviceId of claim.by) if (deviceId !== selfId && !skip.has(deviceId)) of(deviceId).c.push(claim.d);
  }
  for (const [kind, report] of [['o', own], ['i', heard]] as const) {
    for (const [deviceId, pairs] of Object.entries(report ?? {})) {
      if (deviceId === selfId || pairs.length === 0) continue;
      of(deviceId)[kind].push(...pairs.map(([id, hlc]) => `${id}@${hlc}`));
    }
  }
  const parts = new Map<string, string>();
  for (const [deviceId, { c, o, i }] of segments) {
    const part = [['c', c], ['o', o], ['i', i]]
      .filter(([, values]) => values.length > 0)
      .map(([kind, values]) => `${kind as string}:${[...new Set(values as string[])].sort().join(',')}`)
      .join('|');
    if (part !== '') parts.set(deviceId, part);
  }
  return parts;
}

/** Parçaların izi (cihaz sırasıyla); boşsa boş metin (söylenecek bir şey yok). */
export function partsKey(parts: ReadonlyMap<string, string>): string {
  return [...parts.keys()]
    .sort()
    .map((deviceId) => `${deviceId}=${parts.get(deviceId) ?? ''}`)
    .join(';');
}

/** Parçanın bu cihazın kendi gözlemi (o:) kısmı; yoksa boş. */
export function ownPart(part: string | undefined): string {
  return part?.split('|').find((segment) => segment.startsWith('o:')) ?? '';
}

/**
 * Gelen geçişli bilgi: digestAt bu cihazın kısa özetinin o anki sayacını verir (halka ya da eşlerin özetleri). Gönderenin
 * kendisi doğrudan (direct), diğerleri geçişli (cihaz → sıra); bu cihaz ve bilinmeyen özet atlanır; cihaz başına en büyüğü.
 * Listede olmayanlar motor tarafından zaten çıkarıldı (SyncEngine.receiveLetter).
 */
export function receiveSeen(
  selfId: string,
  sender: string,
  claims: readonly SeenClaim[],
  digestAt: (digest: string) => number | undefined
): { direct?: number; transitive: Map<string, number>; origins: Map<string, string> } {
  let direct: number | undefined;
  const transitive = new Map<string, number>();
  // Geçişli bilginin kaynağı (SeenClaim.origin; yazılmamışsa gönderenin kendi sözü), en büyük sıranın girdisinden
  const origins = new Map<string, string>();
  for (const claim of claims) {
    const n = counterOf(digestAt(claim.d));
    if (n === undefined) continue;
    for (const deviceId of claim.by) {
      if (deviceId === selfId) continue;
      if (deviceId === sender) direct = Math.max(direct ?? 0, n);
      else if (n > (transitive.get(deviceId) ?? -1)) {
        transitive.set(deviceId, n);
        origins.set(deviceId, claim.origin?.[deviceId] ?? sender);
      }
    }
  }
  return { ...(direct !== undefined && { direct }), transitive, origins };
}

/**
 * Geçişli sıra yalnız ilerler; ilerlemiyorsa undefined (eşitleme bilgisi değişmez). origin: bilgiyi ilk söyleyen; aracıdan
 * başkaysa saklanır, değilse eski kaynak silinir (undefined).
 */
export function mergeTransitive(
  previous: TransitiveEvidence | undefined,
  n: number,
  via: string,
  at: number,
  origin?: string
): (Required<Pick<TransitiveEvidence, 'seqVia' | 'viaDevice' | 'viaAt'>> & Pick<TransitiveEvidence, 'viaOrigin'>) | undefined {
  const current = seqViaOf(previous);
  if (current !== undefined && n <= current) return undefined;
  if (origin !== undefined) return { seqVia: n, viaDevice: via, viaAt: at, viaOrigin: origin !== via ? origin : undefined };
  return previous?.viaOrigin !== undefined ? { seqVia: n, viaDevice: via, viaAt: at, viaOrigin: undefined } : { seqVia: n, viaDevice: via, viaAt: at };
}

/**
 * P'ye söylenecek gelen kutusu olguları (27 Aralık 2026): Q'nun gelen kutusunda olduğu bilinen kayıtlar, bu cihazın kendi
 * bıraktıkları (own: eş → kimlik → hlc; PostOffice.inTransit'in `inbox`u) ve başkalarından duyduğu (heard: eş → olgular;
 * PeerSyncInfo.inboxHas) birlikte, kayıt başına en yeni hlc. P'nin kendisi (onu kendi bilir), bu cihaz ve listede olmayan
 * yazılmaz; çiftler sıralı, bütün cihazlarda en çok MAX_INBOX_RECORDS (fazlası bugünkü gibi gösterilir). Yoksa boş nesne.
 */
export function inboxFacts(
  selfId: string,
  peerId: string,
  own: Readonly<Record<string, Readonly<Record<string, string>>>>,
  heard: Readonly<Record<string, readonly (readonly [string, string])[] | undefined>>,
  members: readonly string[]
): InboxReport {
  const report: InboxReport = {};
  let room = MAX_INBOX_RECORDS;
  for (const deviceId of [...new Set([...Object.keys(own), ...Object.keys(heard)])].sort()) {
    if (room <= 0) break;
    if (deviceId === peerId || deviceId === selfId || !members.includes(deviceId)) continue;
    const pairs = (mergeInboxFacts(Object.entries(own[deviceId] ?? {}), heard[deviceId]) ?? []).slice(0, room);
    if (pairs.length === 0) continue;
    report[deviceId] = pairs;
    room -= pairs.length;
  }
  return report;
}

/**
 * Gelen kutusu olgularının birleşimi (yalnız büyür): kayıt başına en yeni hlc, kimliğe göre sıralı. Bozuk çift atlanır; kalmazsa
 * undefined. Sıra, tekrar ve yankı sonucu değiştirmez.
 */
export function mergeInboxFacts(
  previous: readonly (readonly [string, string])[] | undefined,
  update: readonly (readonly [string, string])[] | undefined
): Array<[string, string]> | undefined {
  const merged = new Map<string, string>();
  for (const pair of [...(Array.isArray(previous) ? previous : []), ...(Array.isArray(update) ? update : [])]) {
    if (!Array.isArray(pair) || typeof pair[0] !== 'string' || !HybridLogicalClock.isValid(pair[1])) continue;
    const [id, hlc] = pair;
    const current = merged.get(id);
    if (current === undefined || HybridLogicalClock.compare(hlc, current) > 0) merged.set(id, hlc);
  }
  if (merged.size === 0) return undefined;
  return [...merged.keys()].sort().map((id): [string, string] => [id, merged.get(id) as string]);
}

/**
 * Gelen kutusu olgularından kalanlar: eş kaydın o sürümünü (ya da yenisini) taşıdığı bilinince (carries: sırası, geçişli sırası
 * ya da damga sınırı; reach.ts) olgu düşer. Kayıt bu cihaza henüz gelmediyse (localHlc yok) ya da burada olgudakinden eski
 * sürümü varsa olgu kalır: o sürüm gelince ölçülür (silinen kaydın da izi vardır).
 */
export function keptInboxFacts(
  facts: readonly (readonly [string, string])[],
  localHlc: (id: string) => string | undefined,
  carries: (id: string) => boolean
): Array<[string, string]> {
  return facts
    .filter(([id, hlc]) => {
      const local = localHlc(id);
      return local === undefined || HybridLogicalClock.compare(local, hlc) < 0 || !carries(id);
    })
    .map(([id, hlc]): [string, string] => [id, hlc]);
}

/** Eşin gelen kutusunda olduğu başka cihazlardan bilinen kayıtlar (göstergeler; reach.ts relayedInbox): kimlik → hlc; yoksa undefined. */
export function inboxFactsOf(info: TransitiveEvidence | undefined): Record<string, string> | undefined {
  const facts = mergeInboxFacts(info?.inboxHas, undefined);
  return facts ? Object.fromEntries(facts) : undefined;
}

/** Kısa iz (FNV-1a, 32 bit, onaltılı): yalnız "aynısı mı gitti" karşılaştırması için, gizlilik ya da güvenlik taşımaz. */
export function shortHash(value: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}
