import { registerPlugin } from '@capacitor/core';
import { UserError } from '../../core/errors';
import { QrScannerService, QrScanOptions } from './QrScannerService';
import { isMsgId } from '../../i18n';
import { t } from '../../i18n/locale';

/** Yerel tarama ekranının metinleri (her platform kendinde olanı gösterir; tip dokunarak odaklanan ekranda). */
export interface ScanTexts {
  title: string;
  hint: string;
  tip: string;
  cancel: string;
}

interface QrScannerPlugin {
  isSupported(): Promise<{ supported: boolean }>;
  scan(texts: ScanTexts): Promise<{ value?: string | null }>;
  cancel(): Promise<void>;
  readImage(options: { data: string }): Promise<{ values: string[] }>;
}

const QrScanner = registerPlugin<QrScannerPlugin>('QrScanner');

/**
 * iOS ve Android: tam ekran yerel tarayıcı (iOS'ta AVFoundation ve Vision, ios/App/App/Plugins/QrScannerPlugin.swift;
 * Android'de CameraX ve ML Kit, android/.../plugins/QrScannerPlugin.kt).
 */
export class CapacitorQrScannerService implements QrScannerService {
  readonly usesPreview = false;

  constructor(private readonly plugin: QrScannerPlugin = QrScanner) {}

  async isSupported(): Promise<boolean> {
    try {
      return (await this.plugin.isSupported()).supported;
    } catch {
      return false;
    }
  }

  async canReadImages(): Promise<boolean> {
    return true;
  }

  /** Görüntü cihazda okunur: iOS'ta Vision, Android'de ML Kit (QrScannerPlugin.readImage). */
  async readImage(image: Blob): Promise<string[]> {
    const data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ''));
      reader.onerror = () => reject(new UserError('Görüntü okunamadı.', { cause: reader.error }));
      reader.readAsDataURL(image);
    });
    try {
      return (await this.plugin.readImage({ data })).values ?? [];
    } catch (cause) {
      throw new UserError('Görüntüdeki QR okunamadı.', { cause });
    }
  }

  /** Telefon QR'ı kamerayla okur; ekran görüntüsü dosya olarak seçilir (Google Authenticator aktarması). */
  async canReadClipboard(): Promise<boolean> {
    return false;
  }

  async readClipboardImage(): Promise<string[] | null> {
    throw new UserError('Bu ortamda görüntüden QR okunamıyor.');
  }

  screenshotTip(): string | undefined {
    return undefined;
  }

  /** Kamera izni yoksa yerel katmanın iletisi ayarın yolunu söyler; diğer hatanın sebebi günlüğe gider (inceleme bulgusu A7). */
  async scan({ signal, hint }: QrScanOptions): Promise<string | null> {
    const cancel = () => void this.plugin.cancel();
    signal.addEventListener('abort', cancel, { once: true });
    try {
      return (await this.plugin.scan(scanTexts(hint))).value ?? null;
    } catch (error) {
      const failure = error as { code?: unknown; message?: unknown } | null;
      // Yerel katmanın iletisi (ayarın yolu iOS'ta ve Android'de farklı) kataloğun anahtarıdır: o anki dilde gösterilir
      if (failure?.code === 'kamera-izni' && isMsgId(failure.message)) throw new UserError(failure.message, { cause: error });
      throw new UserError('Kamera açılamadı.', { cause: error });
    } finally {
      signal.removeEventListener('abort', cancel);
    }
  }
}

/**
 * Tarama ekranının metinleri uygulamanın o anki dilinde buradan gider: yerel katman sistemin dilini değil kullanıcının
 * seçtiği dili göstersin (AGENTS.md 16).
 */
export function scanTexts(hint = ''): ScanTexts {
  return { title: t('QR kodunu okut'), hint, tip: t('Bulanıksa biraz uzaklaştır ya da dokunarak odakla.'), cancel: t('Vazgeç') };
}
