import { UserError } from '../../core/errors';
import { t } from '../../i18n/locale';
import { type CodeyzerDesktopBridge, getDesktopBridge } from '../desktop/desktopBridge';
import { decodeQrPixels, type QrPixels, sourceDecodeSize } from './qrImageDecoder';
import type { ClipboardClearResult, QrScannerService } from './QrScannerService';

/** Köprüden gerekenler (test bellekteki karşılığını verir). */
export type QrBridge = Pick<CodeyzerDesktopBridge, 'os'> & { clipboard: Pick<CodeyzerDesktopBridge['clipboard'], 'readImage' | 'clearImage'> };

/**
 * Bilgisayar (Electron): kamera yok (30 Kasım 2026 kararı; MASAUSTU_UYGULAMASI.md 7.3), QR görselden okunur: kullanıcının
 * seçtiği dosyadan ya da panodaki ekran görüntüsünden (DOGRULAMA_KODLARI.md 3.10). Okuyucu jsQR, arayüz sürecinde ve
 * bellekte (qrImageDecoder.ts); üç sistemde aynı. Pano ana süreçte okunur (desktop/src/clipboard.ts › clipboardImage):
 * tarayıcının pano okuma izni verilmez. Okuduktan sonra kendi tamponlarımız (pano baytları, pikseller) sıfırlanır ve görüntüye
 * başvuru tutulmaz; tarayıcının çözücüsünün iç kopyaları (Blob, çözülmüş görüntü) çöp toplanınca bırakılır. Pano sessizce
 * temizlenmez: kullanıcı isterse "Panoyu temizle" (clearClipboardImage).
 */
export class DesktopQrScannerService implements QrScannerService {
  readonly usesPreview = false;

  constructor(
    private readonly bridge: QrBridge = getDesktopBridge(),
    private readonly toPixels: (image: Blob) => Promise<QrPixels> = blobPixels,
  ) {}

  async isSupported(): Promise<boolean> {
    return false;
  }

  async scan(): Promise<string | null> {
    throw new UserError('Bu platformda kamerayla QR okuma henüz desteklenmiyor.');
  }

  async canReadImages(): Promise<boolean> {
    return true;
  }

  async readImage(image: Blob): Promise<string[]> {
    const pixels = await this.toPixels(image);
    try {
      return await decodeQrPixels(pixels);
    } finally {
      pixels.data.fill(0);
    }
  }

  async canReadClipboard(): Promise<boolean> {
    return true;
  }

  async readClipboardImage(): Promise<string[] | null> {
    const bytes = await this.bridge.clipboard.readImage();
    if (!bytes) return null;
    try {
      return await this.readImage(new Blob([bytes as BlobPart], { type: 'image/png' }));
    } finally {
      bytes.fill(0);
    }
  }

  /** Pano ancak hâlâ okunan görseli taşıyorsa temizlenir (ana süreç: desktop/src/clipboard.ts › QrClipboard). */
  async clearClipboardImage(): Promise<ClipboardClearResult> {
    return this.bridge.clipboard.clearImage();
  }

  /** Sistemin kendi kısayolu; seçilen alan doğrudan panoya gider (Mac'te ⌃ basılıyken, Windows'ta her zaman). */
  screenshotTip(): string {
    switch (this.bridge.os) {
      case 'macos':
        return t("QR kodunu panoya almak için ⌃⇧⌘4'e (Kontrol-Shift-Komut-4) bas ve QR kodunun çevresini seç.");
      case 'windows':
        return t("QR kodunu panoya almak için Windows + Shift + S'ye bas ve QR kodunun çevresini seç (Ekran Alıntısı Aracı).");
      default:
        return t(
          'QR kodunu panoya almak için Print Screen tuşuna bas ve QR kodunun çevresini seç; masaüstün görüntüyü panoya kopyalar ya da Resimler › Ekran Görüntüleri klasörüne kaydeder.',
        );
    }
  }
}

/**
 * Görüntü dosyası (PNG, JPEG) piksellere: tarayıcının çözücüsüyle, ekranda gösterilmeden. Boyut önce dosyanın başından
 * okunur (sourceDecodeSize): piksel sınırını aşan görüntü çözülmez, büyük görüntü çözülürken okunacak boyuta küçültülür.
 * Saydam zemin beyaza boyanır (okuyucu alfaya bakmaz, saydam pikseli siyah görürdü).
 */
async function blobPixels(image: Blob): Promise<QrPixels> {
  // JPEG'de boyut EXIF bölümlerinden sonra gelir: ilk 1 MB yeter
  const header = new Uint8Array(await image.slice(0, 1024 * 1024).arrayBuffer());
  const { width, height } = sourceDecodeSize(header);
  let bitmap: ImageBitmap;
  try {
    // EXIF yönü uygulanır (boyut da ona göre: imageSize)
    bitmap = await createImageBitmap(image, { imageOrientation: 'from-image', resizeWidth: width, resizeHeight: height, resizeQuality: 'high' });
  } catch (cause) {
    throw new UserError('Görüntü okunamadı.', { cause });
  }
  try {
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new UserError('Görüntü okunamadı.');
    context.fillStyle = '#FFFFFF';
    context.fillRect(0, 0, width, height);
    context.drawImage(bitmap, 0, 0, width, height);
    const { data } = context.getImageData(0, 0, width, height);
    context.clearRect(0, 0, width, height);
    return { data, width, height };
  } finally {
    bitmap.close();
  }
}
