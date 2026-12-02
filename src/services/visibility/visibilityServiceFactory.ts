import { VisibilityService } from './VisibilityService';
import { getDesktopBridge } from '../desktop/desktopBridge';
import { getPlatformType, PlatformType } from '../../utils/platformUtil';

/** Masaüstü: pencerenin gerçek durumu ana süreçten gelir; gizli açılan pencerede sayfa kendini görünür sanır. */
class DesktopVisibilityService implements VisibilityService {
  isVisible(): Promise<boolean> {
    return getDesktopBridge().visibility.isVisible();
  }

  onVisible(handler: () => void): () => void {
    return getDesktopBridge().visibility.onVisible(handler);
  }
}

/** Web ve mobil: sayfa görünürlüğü uygulamanın ön planda olduğunu gösterir. */
class DocumentVisibilityService implements VisibilityService {
  isVisible(): Promise<boolean> {
    return Promise.resolve(document.visibilityState === 'visible');
  }

  onVisible(handler: () => void): () => void {
    const listener = () => {
      if (document.visibilityState === 'visible') handler();
    };
    document.addEventListener('visibilitychange', listener);
    return () => document.removeEventListener('visibilitychange', listener);
  }
}

export function getVisibilityService(): VisibilityService {
  return getPlatformType() === PlatformType.DESKTOP ? new DesktopVisibilityService() : new DocumentVisibilityService();
}
