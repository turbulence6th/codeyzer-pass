import { HybridLogicalClock } from '../core';
import type { CloudKind } from '../services/cloudPost/CloudPostService';
import type { InTransit } from './postOffice';

const CLOUD_KINDS: CloudKind[] = ['icloud', 'drive'];

/** Bir eş hakkında bilinen: kimliği, bu cihazdaki kayıtların ona ulaştığı sınır ve ona giden yoldaki kayıtlar. */
export interface PeerReach {
  info: { deviceId: string };
  /** Bu cihaz: kendi değişikliği eşe mektubu olmasa da bu cihazda bekler. */
  selfId: string;
  /** Bu cihazdaki kayıtların bu HLC'ye kadar olanlarının hepsi eşe ulaştı. */
  through?: string;
  waiting: InTransit;
}

export interface RecordVersion {
  id: string;
  hlc: string;
}

const covers = (have: string | undefined, hlc: string) => have !== undefined && HybridLogicalClock.compare(have, hlc) >= 0;

function writerOf(hlc: string): string | undefined {
  try {
    return HybridLogicalClock.parse(hlc).nodeId;
  } catch {
    return undefined;
  }
}

/**
 * Kaydın bu sürümünün eşteki durumu: değişikliği o yaptı, ulaştığı bilinen sınırın içinde, gelen kutusunda bekliyor
 * (kilitli eş kasası açılınca işler), bulut kutusunda bekliyor (eş alınca ulaşır), bu cihazdan hiç çıkmadı (aynı ağda ya
 * da açılacak bir bulutla gider) ya da başka cihazdan gidiyor: değişikliği başka cihaz yaptı ve eşe o (ya da önceki
 * aktaran) götürür; bu cihazın eşe mektubu yok, ulaştığını da henüz bilmiyor.
 */
export type ReachState = 'wrote' | 'reached' | 'inbox' | CloudKind | 'missing' | 'elsewhere';

export function reachOf(peer: PeerReach, record: RecordVersion): ReachState {
  const writer = writerOf(record.hlc);
  if (writer === peer.info.deviceId) return 'wrote';
  if (covers(peer.through, record.hlc)) return 'reached';
  if (covers(peer.waiting.inbox[record.id], record.hlc)) return 'inbox';
  const cloud = CLOUD_KINDS.find((kind) => covers(peer.waiting.cloud[kind]?.[record.id], record.hlc));
  if (cloud) return cloud;
  const mine = writer === undefined || writer === peer.selfId || covers(peer.waiting.outbox[record.id], record.hlc);
  return mine ? 'missing' : 'elsewhere';
}

/** Kaydın bu sürümü eşte mi: değişikliği o yaptı, ulaştı ya da gelen kutusunda bekliyor. */
export function peerHas(peer: PeerReach, record: RecordVersion): boolean {
  const state = reachOf(peer, record);
  return state === 'wrote' || state === 'reached' || state === 'inbox';
}

/** Eşin bu cihazdaki kayıtlara göre geride kaldığı: bulut kutusunda bekleyen (eş alınca ulaşır) ve hiçbir yere gitmemiş. */
export interface PeerBehind {
  cloud: number;
  missing: number;
}

/**
 * Bu cihazdaki kayıtların (silinenler dahil) eşe ulaşmayan sürümleri; ikisi de sıfırsa eş güncel. Başka cihazdan giden
 * değişiklik sayılmaz: onu yapan cihaz götürür, bekliyorsa onun kartı gösterir.
 */
export function peerBehind(peer: PeerReach, records: readonly RecordVersion[]): PeerBehind {
  const behind: PeerBehind = { cloud: 0, missing: 0 };
  for (const record of records) {
    const state = reachOf(peer, record);
    if (state === 'missing') behind.missing += 1;
    else if (state === 'icloud' || state === 'drive') behind.cloud += 1;
  }
  return behind;
}

/**
 * Sadece bu cihazda duran kendi değişiklikleri: değişikliği bu cihaz yaptı, hiçbir eşe ulaşmadı, kilitli eşin gelen
 * kutusuna ya da bir bulut kutusuna da bırakılmadı (bu cihaz kaybolursa kaybolur). Silinen kayıtlar da verilir: silme de
 * eşe ulaşmalı. Başka cihazın değişikliği sayılmaz: onu yapan cihazda da vardır. Kasa ekranının "henüz sadece bu cihazda"
 * sayısı ve anahtarları kaybolan kasayı silmeden önceki uyarı (kayıtlar anahtarsız sayılır: kimlik ve HLC açıktır).
 */
export function onlyHere(selfId: string, peers: readonly PeerReach[], records: readonly RecordVersion[]): number {
  return records.filter(
    (record) => writerOf(record.hlc) === selfId && !peers.some((peer) => peerHas(peer, record) || waitsInCloud(peer, record) !== undefined)
  ).length;
}

/** Kaydın bu sürümü eşin hangi bulut kutusunda bekliyor (eş alınca ulaşır); beklemiyorsa undefined. */
export function waitsInCloud(peer: PeerReach, record: RecordVersion): CloudKind | undefined {
  const state = reachOf(peer, record);
  return state === 'icloud' || state === 'drive' ? state : undefined;
}
