import { LockSignalService } from './LockSignalService';
import { getDesktopBridge } from '../desktop/desktopBridge';
import { getPlatformType, PlatformType } from '../../utils/platformUtil';

/** Masaüstü: Electron ana süreci powerMonitor ve menü çubuğundan gelen istekleri iletir. */
class DesktopLockSignalService implements LockSignalService {
  subscribe(onLock: () => void): () => void {
    return getDesktopBridge().lockSignal.subscribe(onLock);
  }
}

/** Mobilde uygulama arka plana geçince hareketsizlik süresi uygulanır; ayrıca sinyal yoktur. */
class NoLockSignalService implements LockSignalService {
  subscribe(): () => void {
    return () => undefined;
  }
}

export function getLockSignalService(): LockSignalService {
  return getPlatformType() === PlatformType.DESKTOP ? new DesktopLockSignalService() : new NoLockSignalService();
}
