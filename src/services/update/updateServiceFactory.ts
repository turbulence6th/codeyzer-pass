import type { UpdateService, UpdateState, UpdateStatus } from './UpdateService';
import { StoreUpdateService } from './storeUpdateService';
import { getDesktopBridge } from '../desktop/desktopBridge';
import { getPlatformType, PlatformType } from '../../utils/platformUtil';

/** Masaüstü: denetim, indirme ve kurulum ana süreçte (desktop/src/updater.ts); arayüz köprüden ister ve durumu dinler. */
class DesktopUpdateService implements UpdateService {
  state(): Promise<UpdateState> {
    return getDesktopBridge().updates.state();
  }

  onStatus(listener: (status: UpdateStatus) => void): () => void {
    return getDesktopBridge().updates.onStatus(listener);
  }

  check(): Promise<UpdateStatus | null> {
    return getDesktopBridge().updates.check();
  }

  download(): Promise<void> {
    return getDesktopBridge().updates.download();
  }

  install(): Promise<void> {
    return getDesktopBridge().updates.install();
  }

  setAutoCheck(enabled: boolean): Promise<void> {
    return getDesktopBridge().updates.setAutoCheck(enabled);
  }
}

/** Chrome eklentisini Web Store günceller; tarayıcıdaki geliştirme sürümünde güncelleme yok. */
class UnsupportedUpdateService implements UpdateService {
  async state(): Promise<UpdateState> {
    return { supported: false, currentVersion: '', status: null };
  }

  onStatus(): () => void {
    return () => undefined;
  }

  async check(): Promise<UpdateStatus | null> {
    return null;
  }

  async download(): Promise<void> {}

  async install(): Promise<void> {}

  async setAutoCheck(): Promise<void> {}
}

export function getUpdateService(): UpdateService {
  switch (getPlatformType()) {
    case PlatformType.DESKTOP:
      return new DesktopUpdateService();
    case PlatformType.IOS:
    case PlatformType.ANDROID:
      return new StoreUpdateService();
    default:
      return new UnsupportedUpdateService();
  }
}
