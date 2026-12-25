import { QrScannerService } from './QrScannerService';
import { WebQrScannerService } from './WebQrScannerService';
import { UnsupportedQrScannerService } from './UnsupportedQrScannerService';
import { CapacitorQrScannerService } from './CapacitorQrScannerService';
import { DesktopQrScannerService } from './DesktopQrScannerService';
import { getPlatformType, PlatformType } from '../../utils/platformUtil';

export function getQrScannerService(): QrScannerService {
  switch (getPlatformType()) {
    case PlatformType.WEB:
      return new WebQrScannerService();
    // Bilgisayarda kamera yok (30 Kasım 2026 kararı): eşleştirmede QR'ı bilgisayar gösterir, telefon okur. Doğrulama
    // kodunun QR'ı seçilen ya da panodaki görselden okunur (DOGRULAMA_KODLARI.md 3.10)
    case PlatformType.DESKTOP:
      return new DesktopQrScannerService();
    case PlatformType.IOS:
    case PlatformType.ANDROID:
      return new CapacitorQrScannerService();
    default:
      return new UnsupportedQrScannerService();
  }
}
