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

  /** Pencere gizliyken uygulama bildirim alanında (menü çubuğunda) çalışır, eşitlemeye devam eder. */
  reachableWhenHidden(): boolean {
    return true;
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

  /** Telefonda arka plandaki uygulama cevap vermez (kısa arka plan işi yalnız kendisi sorar); tarayıcıda gizli sekme yavaşlar. */
  reachableWhenHidden(): boolean {
    return false;
  }
}

export function getVisibilityService(): VisibilityService {
  return getPlatformType() === PlatformType.DESKTOP ? new DesktopVisibilityService() : new DocumentVisibilityService();
}
