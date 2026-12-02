import { UserError } from '../../core/errors';
import { QrScannerService } from './QrScannerService';

/** QR okumayan platformlar (bilgisayar, eklenti): eşleştirmede QR'ı bu cihaz gösterir; arayüz okuma düğmelerini göstermez. */
export class UnsupportedQrScannerService implements QrScannerService {
  readonly usesPreview = false;

  async isSupported(): Promise<boolean> {
    return false;
  }

  async scan(): Promise<string | null> {
    throw new UserError('Bu platformda kamerayla QR okuma henüz desteklenmiyor.');
  }

  async canReadImages(): Promise<boolean> {
    return false;
  }

  async readImage(): Promise<string[]> {
    throw new UserError('Bu platformda görüntüden QR okuma henüz desteklenmiyor.');
  }
}
