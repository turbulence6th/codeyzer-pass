import { UserError } from '../../core/errors';
import { QrScanOptions, QrScannerService } from './QrScannerService';

interface Detector {
  detect(source: HTMLVideoElement | ImageBitmap): Promise<Array<{ rawValue: string }>>;
}

interface DetectorClass {
  new (options: { formats: string[] }): Detector;
  getSupportedFormats(): Promise<string[]>;
}

const SCAN_INTERVAL_MS = 200;

const detectorClass = (): DetectorClass | undefined =>
  (window as unknown as { BarcodeDetector?: DetectorClass }).BarcodeDetector;

/** Tarayıcıdaki geliştirme sürümü: BarcodeDetector destekleyen Chromium sürümlerinde kamerayla okur (masaüstünde kullanılmaz). */
export class WebQrScannerService implements QrScannerService {
  readonly usesPreview = true;

  async isSupported(): Promise<boolean> {
    const Detector = detectorClass();
    if (!Detector || !navigator.mediaDevices?.getUserMedia) return false;
    try {
      return (await Detector.getSupportedFormats()).includes('qr_code');
    } catch {
      return false;
    }
  }

  async canReadImages(): Promise<boolean> {
    const Detector = detectorClass();
    if (!Detector || typeof createImageBitmap !== 'function') return false;
    try {
      return (await Detector.getSupportedFormats()).includes('qr_code');
    } catch {
      return false;
    }
  }

  async readImage(image: Blob): Promise<string[]> {
    const Detector = detectorClass();
    if (!Detector) throw new UserError('Bu ortamda görüntüden QR okunamıyor.');
    const bitmap = await createImageBitmap(image);
    try {
      return (await new Detector({ formats: ['qr_code'] }).detect(bitmap)).map((code) => code.rawValue);
    } finally {
      bitmap.close();
    }
  }

  /** Geliştirme sürümü panoyu okumaz (tarayıcı izin sorar); görsel dosyadan seçilir. */
  async canReadClipboard(): Promise<boolean> {
    return false;
  }

  async readClipboardImage(): Promise<string[] | null> {
    throw new UserError('Bu ortamda görüntüden QR okunamıyor.');
  }

  screenshotTip(): string | undefined {
    return undefined;
  }

  async scan({ video, signal }: QrScanOptions): Promise<string | null> {
    const Detector = detectorClass();
    if (!Detector || !video) {
      throw new UserError('Bu ortamda kamerayla QR okunamıyor.');
    }
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    try {
      video.srcObject = stream;
      await video.play();
      const detector = new Detector({ formats: ['qr_code'] });
      while (!signal.aborted) {
        const codes = await detector.detect(video).catch(() => []);
        if (codes.length > 0) return codes[0].rawValue;
        await wait(SCAN_INTERVAL_MS, signal);
      }
      return null;
    } finally {
      stream.getTracks().forEach((track) => track.stop());
      video.srcObject = null;
    }
  }
}

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true }
    );
  });
}
