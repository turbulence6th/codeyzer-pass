import { LockSignalService } from './LockSignalService';
import { getDesktopBridge } from '../desktop/desktopBridge';
import { getPlatformType, PlatformType } from '../../utils/platformUtil';

/** Masaüstü: Electron ana süreci powerMonitor ve menü çubuğundan gelen istekleri iletir. */
class DesktopLockSignalService implements LockSignalService {
  subscribe(onLock: () => void): () => void {
    return getDesktopBridge().lockSignal.subscribe(onLock);
  }

  onShortcutLock(handler: () => void): () => void {
    return getDesktopBridge().lockSignal.onShortcutLock(handler);
  }

  onWake(handler: () => void): () => void {
    return getDesktopBridge().lockSignal.onWake(handler);
  }

  onLeave(handler: () => void): () => void {
    return getDesktopBridge().lockSignal.onLeave(handler);
  }

  reportUnlocked(unlocked: boolean): void {
    getDesktopBridge().lockSignal.reportUnlocked(unlocked);
  }
}

/**
 * Telefon ve web: sistemin kilit isteği yoktur, uygulama arka plana geçince hareketsizlik süresi öne gelince uygulanır.
 * Uygulamadan çıkmayı sayfanın görünürlüğü söyler (Capacitor'da uygulama arka plana geçince sayfa gizlenir).
 */
class DocumentLockSignalService implements LockSignalService {
  subscribe(): () => void {
    return () => undefined;
  }

  onShortcutLock(): () => void {
    return () => undefined;
  }

  onWake(): () => void {
    return () => undefined;
  }

  onLeave(handler: () => void): () => void {
    const listener = () => {
      if (document.visibilityState === 'hidden') handler();
    };
    document.addEventListener('visibilitychange', listener);
    return () => document.removeEventListener('visibilitychange', listener);
  }

  reportUnlocked(): void {}
}

export function getLockSignalService(): LockSignalService {
  return getPlatformType() === PlatformType.DESKTOP ? new DesktopLockSignalService() : new DocumentLockSignalService();
}
