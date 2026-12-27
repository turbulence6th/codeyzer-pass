import { HybridLogicalClock } from '../core';

/**
 * Onarım (Z1; POSTA_VE_BULUT.md 3.8 › Onarım; 25 Aralık 2026). Zincirde (A–B ve B–C konuşur, A ile C hiç) A'nın değişikliğini
 * C'ye yalnız B götürebilir. Aktarma, mektubun "yolda" listesine (covered) güvenir: liste yanıldıysa (A C'ye ulaşabildiğini
 * sandı, C'nin kutusu okunmuyordu; aktarma mektubu taşmada düştü; mektup bozuldu) değişiklik C'ye hiç gitmezdi. Onarımda B,
 * C'nin hali hakkında doğrudan bilgisi olunca (yerel ağda posta, C'nin durum mektubu ya da kendi özetini taşıyan güncelleme
 * mektubu) ve C'nin özeti kendisininkiyle tutmayınca, C'de olduğu doğrudan bilinmeyen sürümleri sıradan bir güncelleme mektubuyla
 * yollar. "Yolda" listesi böylece yalnız bir iyileştirme olur: yanılsa da veri yerine ulaşır.
 *
 * Adaylar: bu cihazdaki sürümler ve cihaz listesi işlemlerinden geliş sırası C'nin doğrudan sırasından büyük olanlar (sıra
 * yoksa damga sınırı: önceki sürümün eşitleme bilgisi); C'nin yazdığı ve C'den gelen (kaynak) sürümler ve işlemler, bu cihazın
 * giden kutusunda C'ye zaten bekleyenler, bulutta yazanın mektubu C'nin (okuduğu kanıtlı) kutusunda hâlâ duruyorsa o yazanın
 * sürümleri hariç. C bütün listesini yollamışsa (bir gündür özetler tutmuyor) adaylar tam farktır.
 */

/**
 * Yeni değişiklik onarılmaz (damgası bu kadar yeniyse): yazanın kendi mektubu, aktarma mektubu yolda olabilir; alıcının bir
 * önceki hali (durum mektubu) onlar gelmeden yazılmış olabilir. Yoksa evden uzakta her değişiklik her alıcıdan yeniden giderdi
 * (inceleme bulgusu E3, syncLoad.test.ts). Bütün listeyle (exact) bekleme yok.
 */
export const REPAIR_SETTLE_MS = 5 * 60_000;

/** Onarımın bir turda yolladığı en çok kayıt (üstü sonraki onarımda; mektuplar ayrıca boyutla bölünür). */
export const REPAIR_MAX_RECORDS = 2000;
/** Onarımın bir turda yolladığı en çok bayt (kayıtların JSON boyutu; şifreli kayıt yaklaşık bu kadar). */
export const REPAIR_MAX_BYTES = 4 * 1024 * 1024;

export interface RepairVersion {
  id: string;
  hlc: string;
  /** Bu cihazdaki geliş sırası (sırasız saklanmış 0). */
  n: number;
  /** Sürümü getiren eş (StoredRecord.src). */
  src?: string;
}

export interface RepairOp {
  opId: string;
  /** İşlemi yapan cihaz. */
  actor: string;
  /** Bu cihazdaki geliş sırası; bilinmiyorsa (önceki sürümün işlemi) yok. */
  n?: number;
  /** İşlemi getiren eş; yoksa bu cihazın kendi işlemi ya da bilinmiyor. */
  src?: string;
  /** İşlemin damgası (yeni işlem beklenir, REPAIR_SETTLE_MS). */
  hlc?: string;
}

export interface RepairInput {
  peerId: string;
  /** Eşin doğrudan sırası (arrivals.ts; geçişli değil). */
  seq?: number;
  /** Sıra yoksa eşe ulaştığı bilinen en yeni damga. */
  through?: string;
  versions: readonly RepairVersion[];
  ops: readonly RepairOp[];
  /** Giden kutusunda bu eşe bekleyen kayıt sürümleri (kimlik → damga) ve işlemler. */
  queued: { records: ReadonlyMap<string, string>; ops: ReadonlySet<string> };
  /** Yazanın mektubu eşin okuduğu kanıtlı bulut kutusunda hâlâ duruyor mu (yalnız bulutta; yoksa hiçbiri). */
  waiting?: (writer: string) => boolean;
  /** Şimdi (bu cihazın saati): damgası REPAIR_SETTLE_MS'den yeni sürüm ve işlem yollanmaz. Verilmezse beklenmez. */
  now?: number;
  /** Eşin bütün listesi (önceki biçimdeki durum mektubu): verilirse adaylar tam farktır. */
  exact?: { records: ReadonlyMap<string, string>; ops: ReadonlySet<string> };
}

/**
 * Onarımın yollayacağı kayıt kimlikleri (geliş sırasına göre, en çok REPAIR_MAX_RECORDS) ve işlem kimlikleri. settling: yeni
 * olduğu için bekletilen aday var (sonra yeniden denenir); settleUntil: en erken bekletilenin beklemesinin dolduğu an.
 */
export function repairCandidates(input: RepairInput): { records: string[]; ops: string[]; settling: boolean; settleUntil?: number } {
  const { peerId, seq, through, queued, exact, now } = input;
  let settleUntil: number | undefined;
  const settling = (hlc: string) => {
    if (exact || now === undefined) return false;
    const until = HybridLogicalClock.parse(hlc).wallMs + REPAIR_SETTLE_MS;
    if (until <= now) return false;
    settleUntil = settleUntil === undefined ? until : Math.min(settleUntil, until);
    return true;
  };
  const unknownAt = (n: number | undefined, hlc: string) =>
    seq !== undefined ? n !== undefined && n > seq : through === undefined || HybridLogicalClock.compare(through, hlc) < 0;
  const records = input.versions
    .filter((version) => {
      const writer = HybridLogicalClock.nodeIdOf(version.hlc);
      if (writer === peerId || version.src === peerId) return false;
      const waitingHlc = queued.records.get(version.id);
      if (waitingHlc !== undefined && HybridLogicalClock.compare(waitingHlc, version.hlc) >= 0) return false;
      if (exact) {
        const theirs = exact.records.get(version.id);
        if (theirs !== undefined && HybridLogicalClock.compare(theirs, version.hlc) >= 0) return false;
      } else if (!unknownAt(version.n, version.hlc)) {
        return false;
      }
      if (writer !== undefined && input.waiting?.(writer)) return false;
      return !settling(version.hlc);
    })
    .sort((a, b) => a.n - b.n)
    .slice(0, REPAIR_MAX_RECORDS)
    .map((version) => version.id);
  const ops = input.ops
    .filter((op) => {
      if (op.actor === peerId || op.src === peerId || queued.ops.has(op.opId)) return false;
      if (exact) return !exact.ops.has(op.opId);
      // İşlemin damgası sınırla karşılaştırılmaz (işlemler azdır): sıra yoksa hepsi. Sırası bilinmeyen işlem (önceki sürümde
      // geldi) sıradan önce sayılır: eşin ilk sırası onu kapsar (sırasız kayıtlar gibi; yoksa her onarımda yeniden giderdi)
      if (!(seq === undefined || (op.n !== undefined && op.n > seq))) return false;
      return !(op.hlc !== undefined && settling(op.hlc));
    })
    .map((op) => op.opId);
  return { records, ops, settling: settleUntil !== undefined, ...(settleUntil !== undefined && { settleUntil }) };
}
