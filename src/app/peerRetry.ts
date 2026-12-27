/**
 * Ulaşılamadığı için yakından düşen eşi yeniden deneme zamanlaması (mimari bölüm 7, 25 Aralık 2026). Eşin ilanı bir keşif
 * dönemi boyunca değişmez; ağ katmanı aynı ilanı yeniden bildirmez (Android'in NSD'si aynı adı yeniden "bulundu" demez).
 * İki cihaz birbirini aynı anda düşürürse ikisi de yeni bir olay beklerdi: dönem değişene kadar (10 dakikaya kadar)
 * eşitlenmezlerdi. Düşen eş, son adresiyle aralığı her denemede uzayarak yeniden denenir; bekleyen mektubu varsa daha sık.
 * Denemeler sınırlı: gerçekten giden eş durmadan trafik yapmasın. Sayaç eş yeniden duyulunca, ulaşılınca ya da keşif
 * dönemi değişince sıfırlanır. Ağ ve saat bilmeyen düz sınıf: kimin ne zaman deneneceğine yalnız o karar verir.
 */

/** Art arda başarısız denemelerden sonraki bekleme: 30 sn, 1 dk, 2 dk, sonra 5 dakikada bir. */
export const RETRY_STEPS_MS: readonly number[] = [30_000, 60_000, 120_000, 300_000];
/** Bekleyen mektubu olan eş en çok bu aralıkla denenir. */
export const WAITING_RETRY_MS = 60_000;
/** Bir düşüşten sonra en çok bu kadar deneme (sayaç sıfırlanana kadar). */
export const MAX_RETRIES = 5;

export class PeerRetries {
  /** Eş → art arda başarısız deneme sayısı (düşüş dahil) ve sonuncusunun anı. */
  private readonly state = new Map<string, { failures: number; at: number }>();

  /** Eş düştü ya da yeniden denemesi başarısız oldu. */
  failed(peerId: string, now: number): void {
    const failures = (this.state.get(peerId)?.failures ?? 0) + 1;
    this.state.set(peerId, { failures, at: now });
  }

  /** Adaylardan (ör. bu keşif döneminde düşenler) zamanı gelenler. Kaydı olmayan aday hemen denenir. */
  due(candidates: Iterable<string>, now: number, waiting: ReadonlySet<string>): string[] {
    const due: string[] = [];
    for (const peerId of candidates) {
      const entry = this.state.get(peerId);
      if (!entry) {
        due.push(peerId);
        continue;
      }
      if (entry.failures > MAX_RETRIES) continue;
      const step = RETRY_STEPS_MS[Math.min(entry.failures, RETRY_STEPS_MS.length) - 1];
      const delay = waiting.has(peerId) ? Math.min(step, WAITING_RETRY_MS) : step;
      if (now - entry.at >= delay) due.push(peerId);
    }
    return due;
  }

  /** Eş yeniden duyuldu, ulaşıldı ya da ilanını geri çekti. */
  forget(peerId: string): void {
    this.state.delete(peerId);
  }

  /** Keşif dönemi değişti ya da ağ durdu. */
  clear(): void {
    this.state.clear();
  }
}
