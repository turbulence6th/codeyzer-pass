import { registerPlugin } from '@capacitor/core';
import { getPlatformType, PlatformType } from '../../utils/platformUtil';
import type { ScreenCaptureService } from './ScreenCaptureService';

export interface ScreenCapturePlugin {
  setAllowed(options: { allowed: boolean }): Promise<void>;
}

/** Android: android/app/src/main/java/com/codeyzer/pass/plugins/ScreenCapturePlugin.kt (bayrak ScreenGuard'da). */
export class NativeScreenCaptureService implements ScreenCaptureService {
  constructor(private readonly plugin: ScreenCapturePlugin = registerPlugin<ScreenCapturePlugin>('ScreenCapture')) {}

  isSupported(): boolean {
    return true;
  }

  setAllowed(allowed: boolean): Promise<void> {
    return this.plugin.setAllowed({ allowed });
  }
}

/**
 * Ekranını koruyamayan platformlar: iPhone ekran görüntüsünü engellemeye izin vermez (son uygulamalarda gizlilik kapağı
 * vardır), masaüstünde ve web'de bu ayar yok.
 */
export class UnsupportedScreenCaptureService implements ScreenCaptureService {
  isSupported(): boolean {
    return false;
  }

  async setAllowed(): Promise<void> {}
}

export function getScreenCaptureService(): ScreenCaptureService {
  return getPlatformType() === PlatformType.ANDROID ? new NativeScreenCaptureService() : new UnsupportedScreenCaptureService();
}
