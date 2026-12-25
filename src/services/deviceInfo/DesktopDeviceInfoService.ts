import type { DevicePlatform } from '../../core';
import { getDesktopBridge } from '../desktop/desktopBridge';
import type { Locale } from '../../i18n';
import { computerExportGuide, type BrowserExportGuide, type DeviceInfoService } from './DeviceInfoService';

/** Masaüstü: işletim sistemi ve bilgisayar adı ana süreçten gelir. */
export class DesktopDeviceInfoService implements DeviceInfoService {
  platform(): DevicePlatform {
    return getDesktopBridge().os;
  }

  defaultName(): Promise<string> {
    return getDesktopBridge().deviceName();
  }

  applyLocale(locale: Locale): Promise<void> {
    return getDesktopBridge().setLocale(locale);
  }

  browserExportGuide(): BrowserExportGuide {
    return computerExportGuide(getDesktopBridge().os === 'macos');
  }
}
