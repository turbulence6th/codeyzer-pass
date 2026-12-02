/** Kopyalanan metnin panoda nasıl tutulacağı. */
export interface CopyOptions {
  /** Sadece bu cihazın panosunda kalsın (iPhone: Evrensel Pano'yla Mac'e, iPad'e geçmez). */
  localOnly?: boolean;
  /** Bu süre dolunca panodan silinsin; iPhone'da uygulama arka plandayken de (işletim sistemi siler). */
  clearAfterSeconds?: number;
}

/**
 * Pano (inceleme bulgusu H6): telefonlarda yerel eklenti (SecureClipboardService), masaüstünde ana süreç
 * (DesktopClipboardService), tarayıcıda (geliştirme) web API'si. Parola ve kod gizli işaretlenir, süresi dolunca ve kilitte
 * silinir.
 */
export interface ClipboardService {
  write(text: string, options?: CopyOptions): Promise<void>;
  /**
   * Panoda hâlâ son yazılan duruyorsa temizler (süre dolunca, kilitte). iPhone panoyu okumadan (iOS kullanıcıya sorardı)
   * değişiklik sayacından, Mac ve Windows sistemin sayacından anlar; Android uygulama arkadayken okuyamaz, siler.
   * Tarayıcı okuyamadığı için koşulsuz temizler.
   */
  clearIfUnchanged(text: string): Promise<void>;
}
