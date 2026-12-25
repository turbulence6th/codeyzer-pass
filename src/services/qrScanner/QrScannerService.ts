export interface QrScanOptions {
  /** usesPreview true ise kamera görüntüsünün gösterileceği öğe. */
  video?: HTMLVideoElement;
  signal: AbortSignal;
  /** Ne okutulacağı, o anki dilde: platformun kendi tarama ekranında başlığın altında görünür (usesPreview false). */
  hint?: string;
}

/**
 * "Panoyu temizle"nin sonucu. cleared: temizlendi. changed: panoda artık başka bir şey var (ya da okunan görsel yok),
 * dokunulmadı. remained: temizlemeye çalışıldı, yeniden okununca görsel hâlâ panodaydı (pano geçmişi geri koymuş ya da
 * sistem silmeye izin vermemiş olabilir).
 */
export type ClipboardClearResult = 'cleared' | 'changed' | 'remained';

export interface QrScannerService {
  /** true: kamera görüntüsü arayüzdeki video öğesinde gösterilir. false: platform kendi tarama ekranını açar. */
  readonly usesPreview: boolean;
  isSupported(): Promise<boolean>;
  /** İlk okunan QR içeriğini döner; iptal edilirse null. */
  scan(options: QrScanOptions): Promise<string | null>;
  /** Görüntüden (ekran görüntüsü) QR okunabiliyor mu. */
  canReadImages(): Promise<boolean>;
  /** Görüntüdeki QR kodlarının içerikleri; görüntü cihazda işlenir. */
  readImage(image: Blob): Promise<string[]>;
  /** Panodaki görselden QR okunabiliyor mu (bilgisayar: kullanıcı QR'ın ekran görüntüsünü panoya alır). */
  canReadClipboard(): Promise<boolean>;
  /**
   * Panodaki görseldeki QR kodlarının içerikleri; panoda görsel yoksa null. Kullanıcı istediğinde bir kez okunur, görsel
   * okuduktan sonra tutulmaz.
   */
  readClipboardImage(): Promise<string[] | null>;
  /**
   * Panoyu, ancak hâlâ okunan görseli taşıyorsa temizler (kullanıcı "Panoyu temizle"ye basınca; pano sessizce silinmez).
   * Panodan okumayan platformda yok.
   */
  clearClipboardImage?(): Promise<ClipboardClearResult>;
  /** Bu sistemde QR'ın ekran görüntüsünün nasıl alınacağı, o anki dilde; görselden okumayan platformda undefined. */
  screenshotTip(): string | undefined;
}
