/**
 * Arayüz sürecinin (kasa onda) yeniden yüklenme sınırı (main.ts › recoverRenderer). Süreç çökünce ya da sistem onu
 * kapatınca pencere yeniden yüklenir, kasa kilitli açılır. Yükler yüklemez çöken bir sayfa döngüye girmesin diye kısa
 * sürede en çok `limit` kez; sınır dolunca pencere ölü kalır ama eklentinin ve ağın istekleri yine hemen cevap alır
 * (kasa açık değil), zaman aşımını beklemez.
 */
export class RestartBudget {
  private readonly restarts: number[] = [];

  constructor(
    private readonly limit = 3,
    private readonly windowMs = 60_000,
  ) {}

  /** Şimdi yeniden yüklenebilir mi; izin verirse bu yükleme sayılır, reddedilen deneme sayılmaz. */
  allow(now: number): boolean {
    while (this.restarts.length > 0 && now - this.restarts[0] >= this.windowMs) this.restarts.shift();
    if (this.restarts.length >= this.limit) return false;
    this.restarts.push(now);
    return true;
  }
}
