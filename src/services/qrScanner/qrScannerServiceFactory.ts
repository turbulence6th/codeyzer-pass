import { QrScannerService } from './QrScannerService';
import { WebQrScannerService } from './WebQrScannerService';
import { UnsupportedQrScannerService } from './UnsupportedQrScannerService';
import { CapacitorQrScannerService } from './CapacitorQrScannerService';
import { getPlatformType, PlatformType } from '../../utils/platformUtil';

export function getQrScannerService(): QrScannerService {
  switch (getPlatformType()) {
    case PlatformType.WEB:
      return new WebQrScannerService();
    // Bilgisayarda kamera yok (30 Kasım 2026 kararı): QR'ı bilgisayar gösterir, telefon okur; görüntüden de okunmaz
    case PlatformType.DESKTOP:
      return new UnsupportedQrScannerService();
    case PlatformType.IOS:
    case PlatformType.ANDROID:
      return new CapacitorQrScannerService();
    default:
      return new UnsupportedQrScannerService();
  }
}
