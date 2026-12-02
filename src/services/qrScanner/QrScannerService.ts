export interface QrScanOptions {
  /** usesPreview true ise kamera görüntüsünün gösterileceği öğe. */
  video?: HTMLVideoElement;
  signal: AbortSignal;
  /** Ne okutulacağı, o anki dilde: platformun kendi tarama ekranında başlığın altında görünür (usesPreview false). */
  hint?: string;
}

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
}
