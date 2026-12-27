import type { VisibilityService } from '../services/visibility/VisibilityService';

/**
 * Yakındaki eş bu süre içinde yerel ağda cevap verdiyse ya da bu cihaza ulaştıysa "bağlı" sayılır (SyncCoordinator.isConnected;
 * kartın "Bağlı" etiketi, POSTA_VE_BULUT.md 3.8 › Kart). İlanı duymak sayılmaz: arka plandaki telefonun ilanını işletim sistemi
 * cevaplamaya devam edebilir, uygulaması cevap vermez. Yalnız gösterge: eşitleme zamanlaması yakınlığa bakar. "Ayrılıyorum"
 * bildirimi kaybolursa bağlantı en geç bu sürede düşer.
 */
export const LIVE_MS = 60_000;
/**
 * Uygulama öndeyken ve kasa açıkken yakındaki eşlere bu aralıkla "orada mısın" sorulur (probe): mektupsuz, kısa özetsiz `birak`
 * isteği. Eşle bu sürenin yarısında başka bir alışveriş olduysa sorulmaz (tur aralığı yarım dakika: her turda en çok bir yoklama).
 */
export const PROBE_MS = 30_000;

/**
 * Bağlı sayılan eşler (saf; saat verilir): son başarılı yerel ağ alışverişi (live, heard) ve "ayrılıyorum" diyen eşler (left;
 * 27 Aralık 2026). Ayrılan eş hemen düşer ve kendisi yeniden ulaşana dek (öne gelince yoklar, arka plan işi ister: heard) bağlı
 * sayılmaz, yoklanmaz: arka plandaki Android uygulaması bir süre daha cevap verebilir, yoklansaydı etiket geri gelirdi.
 * Yakınlığı ve arayüze bildirimi SyncCoordinator tutar.
 */
export class LiveTracker {
  /** Eşle son başarılı alışveriş (connected.test.ts okur). */
  readonly at = new Map<string, number>();
  private readonly away = new Set<string>();

  constructor(private readonly now: () => number) {}

  /** Bu cihazın isteğine eş cevap verdi (konuşma, yoklama): ayrılan eş için sayılmaz. */
  live(peerId: string): void {
    if (!this.away.has(peerId)) this.at.set(peerId, this.now());
  }

  /** Eş kendi isteğiyle bu cihaza ulaştı (ayrılıyorum değil): bağlı, artık ayrılmış sayılmaz. */
  heard(peerId: string): void {
    this.away.delete(peerId);
    this.at.set(peerId, this.now());
  }

  /** Eş "ayrılıyorum" dedi: hemen düşer. */
  left(peerId: string): void {
    this.at.delete(peerId);
    this.away.add(peerId);
  }

  isLive(peerId: string): boolean {
    const at = this.at.get(peerId);
    return at !== undefined && this.now() - at <= LIVE_MS;
  }

  isAway(peerId: string): boolean {
    return this.away.has(peerId);
  }

  /** Yoklama zamanı: ayrılmamış ve son alışverişten bu yana PROBE_MS'in yarısı geçmiş. */
  probeDue(peerId: string): boolean {
    return !this.away.has(peerId) && this.now() - (this.at.get(peerId) ?? -Infinity) >= PROBE_MS / 2;
  }

  /**
   * Bu cihaz ayrılıyor: bilinen bağlantılar unutulur, öne dönünce eşlerin hepsi hemen yoklanır (eş bu cihazın döndüğünü ancak
   * kendisine gelen istekten öğrenir). Ayrılan eşler ayrılmış kalır.
   */
  forgetLive(): void {
    this.at.clear();
  }

  forget(peerId: string): void {
    this.at.delete(peerId);
    this.away.delete(peerId);
  }

  /** Listede kalan eşler dışındakiler unutulur (cihaz listeden çıktı). */
  keepOnly(peers: Set<string>): void {
    for (const peerId of [...this.at.keys(), ...this.away]) {
      if (!peers.has(peerId)) this.forget(peerId);
    }
  }

  clear(): void {
    this.at.clear();
    this.away.clear();
  }
}

/**
 * Uygulamadan çıkınca yakındaki eşlere "ayrılıyorum" denir mi: yalnız platform gizliyken ulaşılamaz oluyorsa (telefon arka
 * planda cevap vermez). Masaüstü bildirim alanından eşitlemeye devam eder, demez. Platform bildirmezse denmez (önceki davranış;
 * testlerin platformu).
 */
export function announcesAway(visibility: Pick<VisibilityService, 'reachableWhenHidden'> | undefined): boolean {
  return visibility?.reachableWhenHidden() === false;
}
