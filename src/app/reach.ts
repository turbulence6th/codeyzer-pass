import { HybridLogicalClock } from '../core';
import type { CloudKind } from '../services/cloudPost/CloudPostService';
import type { InTransit } from './postOffice';

const CLOUD_KINDS: CloudKind[] = ['icloud', 'drive'];

/** Bir eş hakkında bilinen: kimliği, bu cihazdaki kayıtların ona ulaştığı sınır ve ona giden yoldaki kayıtlar. */
export interface PeerReach {
  info: { deviceId: string };
  /** Bu cihaz: kendi değişikliği eşe mektubu olmasa da bu cihazda bekler. */
  selfId: string;
  /**
   * Bu cihazdaki kayıtların bu HLC'ye kadar olanlarının hepsi eşe ulaştı (sınırın ölçüldüğü anda bu cihazda olanlar). Yalnız
   * eşin sırası (seq) yokken kullanılır: önceki sürümün eşitleme bilgisi, eşle bu sürümde henüz eşitlenilmedi.
   */
  through?: string;
  /**
   * Eşin bu cihazın geliş sırasına göre neye kadar sahip olduğu (sync/arrival.ts; POSTA_VE_BULUT.md 3.8 › Ulaştığı
   * bilinmiyor): geliş sırası bundan büyük olmayan her sürüm onda. Yoksa through geçerli.
   */
  seq?: number;
  /** seq'ten sonra gelen sürümler (kimlik → damga; lateVersions): eşte oldukları bilinmez. Yoksa hiçbiri. */
  late?: Readonly<Record<string, string>>;
  /**
   * Geçişli sıra (seen.ts; POSTA_VE_BULUT.md 3.8 › Geçişli bilgi): başka bir cihazın mektubundan, doğrudan sıradan ileride.
   * Yalnız göstergeler sayar (direct verilmeyen reachOf); late o sıradan sonra gelen sürümler. Yoksa yok.
   */
  transitive?: { seq: number; late?: Readonly<Record<string, string>> };
  /**
   * Başka cihazların bildirdiği, eşin gelen kutusunda bekleyen kayıtlar (kimlik → en yeni hlc; seen.ts inboxFactsOf; POSTA_VE_BULUT.md
   * 3.8 › Geçişli bilgi, 26 Aralık 2026): A ile C hiç konuşmazken B, kilitli C'nin gelen kutusuna bıraktığını A'ya söyler. Yalnız
   * göstergeler sayar (direct verilmeyen reachOf): mektup budanmaz, "sadece bu cihazda" kalkmaz. Yoksa yok.
   */
  relayedInbox?: Readonly<Record<string, string>>;
  waiting: InTransit;
  /**
   * Eşin son yedi günde okuduğu (bu cihazın mektubunu aldı) ya da mektup bıraktığı bulut kutuları (Z4; POSTA_VE_BULUT.md 3.8 ›
   * Bulut yolunun kanıtı). Verilirse onlyHere yalnız bu kutularda bekleyeni güvende sayar; yoksa her kutuyu (önceki kural).
   */
  readsBoxes?: readonly CloudKind[];
}

export interface RecordVersion {
  id: string;
  hlc: string;
  /**
   * Bu sürümü bu cihaza getiren eş (StoredRecord.src; POSTA_VE_BULUT.md 3.8 › Kaynak): sürüm o eşte de var, sırası ne olursa
   * olsun. Kendi yazmasında ve önceki sürümün sakladığında yok.
   */
  src?: string;
}

/**
 * Eşin sırasından (seq) sonra bu cihaza gelen sürümler; yoksa undefined. Geliş sırası bilinmeyen (sayaç doldu) de geç. peerId:
 * o eşin getirdiği sürüm geç sayılmaz (kaynak; taşıyan eşin kartı "ulaştığı bilinmiyor" demesin).
 */
export function lateVersions(versions: ReadonlyArray<RecordVersion & { n: number }>, seq: number, peerId?: string): Record<string, string> | undefined {
  const late = versions.filter((version) => !(version.n <= seq) && (peerId === undefined || version.src !== peerId));
  return late.length > 0 ? Object.fromEntries(late.map((version) => [version.id, version.hlc])) : undefined;
}

/** Eşin sırası sürümü kapsıyor mu: sırası var ve sürüm ondan sonra gelmedi. Kaydın başka bir sürümü geç geldiyse kapsamaz. */
const bySeq = (peer: PeerReach, record: RecordVersion) => peer.seq !== undefined && !(peer.late !== undefined && record.id in peer.late);

/** Geçişli sıra sürümü kapsıyor mu (yalnız göstergeler; seen.ts). */
const byTransitive = (peer: PeerReach, record: RecordVersion) =>
  peer.transitive !== undefined && !(peer.transitive.late !== undefined && record.id in peer.transitive.late);

const covers = (have: string | undefined, hlc: string) => have !== undefined && HybridLogicalClock.compare(have, hlc) >= 0;

function writerOf(hlc: string): string | undefined {
  try {
    return HybridLogicalClock.parse(hlc).nodeId;
  } catch {
    return undefined;
  }
}

/**
 * Kaydın bu sürümünün eşteki durumu: değişikliği o yaptı, ulaştığı biliniyor, gelen kutusunda bekliyor (kilitli eş kasası
 * açılınca işler), bulut kutusunda bekliyor (eş alınca ulaşır), bu cihazdan hiç çıkmadı (aynı ağda ya da açılacak bir
 * bulutla gider) ya da ulaştığı bilinmiyor (elsewhere): değişikliği başka cihaz yaptı ve eşe o (ya da önceki aktaran)
 * götürür, ya da eş onu bu cihazla sonraki eşitlemede alır; bu cihazın eşe mektubu yok, ulaştığını da bilmiyor.
 *
 * Ulaştığını geliş sırası söyler (25 Aralık 2026; sync/arrival.ts): sürüm eşin sırasından (seq) önce bu cihaza geldiyse
 * eştedir; yolda olsa da (mektubu henüz atılmadı). Sonra geldiyse damgası ne olursa olsun bilinmez: Redmi'nin değişikliği
 * Samsung'un Drive kutusunda beklerken Fedora onu Samsung'la son eşitlemesinden sonra aldı, damgası Samsung'un sınırının
 * (through) içindeydi, Fedora "Eşitlendi" diyordu.
 *
 * Eşin sırası yoksa (önceki sürümün eşitleme bilgisi) damga sınırı geçerlidir; yolda olan (bulutta, giden kutusunda) ondan
 * önce denetlenir (inceleme bulgusu S15): sınır ölçüldüğü andaki en yeni damgadır, sonradan gelen eski damgalı kayıt
 * sınırın içinde kalır ama eşe henüz gitmemiştir.
 *
 * Geçişli sıra (2. aşama, seen.ts) göstergede doğrudan sıra gibi sayılır: eşe ulaştığını başka bir cihaz söyledi, mektubu
 * bulutta dursa da (teslim sürer). Başka bir cihazın bildirdiği gelen kutusu da (relayedInbox) göstergede doğrudan gelen kutusu
 * gibi sayılır, bu cihazın mektubunun yerinden önce. direct: yalnız doğrudan bilgi (onlyHere, unacknowledged; güven kuralı).
 *
 * Bulut kutusundan alınan, eşin işlediğini henüz söylemediği sürüm (InTransit.taken) göstergede ulaştığı bilinmeyendir
 * (elsewhere): eş kasası açıkken onu işleyip durum mektubu yollar, kilitliyse gelen kutusunda bekletir; hangisi olduğu bilinmez.
 * Doğrudan bilgide (direct) gelen kutusu gibi: bu cihazdan çıktı.
 */
export type ReachState = 'wrote' | 'reached' | 'inbox' | CloudKind | 'missing' | 'elsewhere';

export function reachOf(peer: PeerReach, record: RecordVersion, direct = false): ReachState {
  const writer = writerOf(record.hlc);
  if (writer === peer.info.deviceId) return 'wrote';
  // Sürümü bu cihaza o eş getirdi: onda da var (kaynak; doğrudan bilgi)
  if (record.src !== undefined && record.src === peer.info.deviceId) return 'reached';
  if (bySeq(peer, record)) return 'reached';
  if (!direct && byTransitive(peer, record)) return 'reached';
  // Başka bir cihaz onu eşin gelen kutusuna bıraktı (geçişli): bu cihazın mektubu giden ya da bulut kutusunda dursa da eşte;
  // kasası açılınca işlenir (damga sınırı kapsıyorsa ulaştı, aşağıdaki kural). Bu sürümden yenisi kapsanmaz
  if (!direct && covers(peer.relayedInbox?.[record.id], record.hlc)) {
    return (peer.seq === undefined || writer === peer.selfId) && covers(peer.through, record.hlc) ? 'reached' : 'inbox';
  }
  const cloud = CLOUD_KINDS.find((kind) => covers(peer.waiting.cloud[kind]?.[record.id], record.hlc));
  if (cloud) return cloud;
  if (covers(peer.waiting.outbox[record.id], record.hlc)) return 'missing';
  // Damga sınırı: eşin sırası yoksa; bu cihazın kendi değişikliğinde sıra olsa da (aktarılmamış değişiklik sorunu, S15, yalnız
  // başka cihazın değişikliğindedir; sıra deposu bozulup sırasız kayıtlar geç sayılınca kendi kayıtları "sadece bu cihazda"
  // görünmesin, 4960d21 incelemesi)
  if ((peer.seq === undefined || writer === peer.selfId) && covers(peer.through, record.hlc)) return 'reached';
  if (covers(peer.waiting.inbox[record.id], record.hlc)) return 'inbox';
  // Bulut kutusundan alındı, eş işlediğini henüz söylemedi (26 Aralık 2026): kilitli olduğu bilinmez, "kasası açılınca güncellenecek"
  // denmez; ulaştığı bilinmiyor (kart "Gidecek değişiklik yok · an"). Doğrudan bilgi isteyenler (onlyHere) için eskisi gibi bu
  // cihazdan çıkmış: kayıp uyarısı yalnız kutu kanıtıyla kalkar, alıcı bildiğini söylemezse yeniden bırakılır (retryTaken)
  if (covers(peer.waiting.taken?.[record.id], record.hlc)) return direct ? 'inbox' : 'elsewhere';
  return writer === undefined || writer === peer.selfId ? 'missing' : 'elsewhere';
}

/** Kaydın bu sürümü eşte mi: değişikliği o yaptı, ulaştı ya da gelen kutusunda bekliyor. */
export function peerHas(peer: PeerReach, record: RecordVersion, direct = false): boolean {
  const state = reachOf(peer, record, direct);
  return state === 'wrote' || state === 'reached' || state === 'inbox';
}

/**
 * Eşin bu cihazdaki kayıtlara göre geride kaldığı: bulut kutusunda bekleyen (eş alınca ulaşır), hiçbir yere gitmemiş ve
 * ulaştığı bilinmeyen başka cihaz değişikliği (elsewhere: bu cihaz götürmez; onu yapan cihaz ya da eşle sonraki eşitleme) ve
 * bulut kutusundan alınan, eşin işlediğini henüz söylemediği değişiklik (elsewhere: bu cihazdan gidecek bir şey kalmadı).
 */
export interface PeerBehind {
  cloud: number;
  missing: number;
  elsewhere: number;
  /**
   * missing'den, başka bir cihazın doğrudan tuttuğu bilinenler (DeviceView.carrier; zincir, 25 Aralık 2026): o cihaz eşe
   * aktarır. Yoksa hiçbiri.
   */
  carried?: number;
  /**
   * Eşin gelen kutusunda bekleyenler (doğrudan ya da başka bir cihazın bildirdiği; kasası açılınca işlenir); yoksa alan da yok.
   * Kart, bu cihazdan gidecek bir şey ve ulaştığı bilinmeyen değişiklik yokken "Ulaştı · kasası açılınca güncellenecek" der.
   */
  inbox?: number;
}

/**
 * Bu cihazdaki kayıtların (silinenler dahil) eşe ulaşmayan sürümleri; cloud ve missing sıfırsa bu cihazdan gidecek bir şey
 * yok. Başka cihazdan giden değişiklik bekleyen sayılmaz (onu yapan cihaz götürür, bekliyorsa onun kartı gösterir), ayrıca
 * sayılır: kart onu "eşitlendi" göstermez (POSTA_VE_BULUT.md 3.8 › Ulaştığı bilinmiyor).
 */
export function peerBehind(peer: PeerReach, records: readonly RecordVersion[]): PeerBehind {
  const behind: PeerBehind = { cloud: 0, missing: 0, elsewhere: 0 };
  for (const record of records) {
    const state = reachOf(peer, record);
    if (state === 'missing') behind.missing += 1;
    else if (state === 'icloud' || state === 'drive') behind.cloud += 1;
    else if (state === 'elsewhere') behind.elsewhere += 1;
    else if (state === 'inbox') behind.inbox = (behind.inbox ?? 0) + 1;
  }
  return behind;
}

/**
 * Sadece bu cihazda duran kendi değişiklikleri: değişikliği bu cihaz yaptı, hiçbir eşe ulaşmadı, kilitli eşin gelen
 * kutusuna ya da bir bulut kutusuna da bırakılmadı (bu cihaz kaybolursa kaybolur). Yalnız doğrudan bilgi (geçişli sıra
 * sayılmaz: güven kuralı, seen.ts). Silinen kayıtlar da verilir: silme de
 * eşe ulaşmalı. Başka cihazın değişikliği sayılmaz: onu yapan cihazda da vardır. Kasa ekranının "henüz sadece bu cihazda"
 * sayısı ve anahtarları kaybolan kasayı silmeden önceki uyarı (kayıtlar anahtarsız sayılır: kimlik ve HLC açıktır).
 */
export function onlyHere(selfId: string, peers: readonly PeerReach[], records: readonly RecordVersion[]): number {
  return records.filter(
    (record) => writerOf(record.hlc) === selfId && !peers.some((peer) => peerHas(peer, record, true) || readsBox(peer, waitsInCloud(peer, record, true)))
  ).length;
}

/** Eş bu kutudan okuyor mu (kanıtı varsa, readsBoxes; bilgi yoksa okuyor sayılır). */
function readsBox(peer: PeerReach, kind: CloudKind | undefined): boolean {
  return kind !== undefined && (peer.readsBoxes === undefined || peer.readsBoxes.includes(kind));
}

/** Kaydın bu sürümü eşin hangi bulut kutusunda bekliyor (eş alınca ulaşır); beklemiyorsa undefined. direct: reachOf. */
export function waitsInCloud(peer: PeerReach, record: RecordVersion, direct = false): CloudKind | undefined {
  const state = reachOf(peer, record, direct);
  return state === 'icloud' || state === 'drive' ? state : undefined;
}

/**
 * Bu cihazın kendi değişikliklerinden, hiçbir eşin ulaşıldığını söylemediği (doğrudan eşitleme ya da eşin durum mektubu;
 * eşin sırası, yoksa damga sınırı) olanlar. Bulut ve gelen kutusuna bırakılanlar da sayılır: onları ancak bu cihazı tanıyan eş açar.
 * Takılan yeni cihaz (introductions.strandedStatus) yeniden bağlanırken kaybolacakları böyle sayar: kalan eşler onu
 * tanımadığı için mektuplarını hiç açamaz (onlyHere bunları ulaşmış sayardı). Pratikte bu cihazın bütün kendi değişiklikleri.
 */
export function unacknowledged(selfId: string, peers: readonly PeerReach[], records: readonly RecordVersion[]): number {
  // Hepsi bu cihazın kendi değişikliği: damga sınırı sıra olsa da geçerli (reachOf)
  const acknowledged = (peer: PeerReach, record: RecordVersion) => (peer.seq !== undefined && bySeq(peer, record)) || covers(peer.through, record.hlc);
  return records.filter((record) => writerOf(record.hlc) === selfId && !peers.some((peer) => acknowledged(peer, record))).length;
}
