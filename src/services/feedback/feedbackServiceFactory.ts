import type { FeedbackDraft } from '../../app/feedback';
import { getDesktopBridge } from '../desktop/desktopBridge';
import { getPlatformType, PlatformType } from '../../utils/platformUtil';
import type { FeedbackService } from './FeedbackService';

/** Masaüstü: ana süreç gönderir (desktop/src/feedback.ts); adresi, sürümü ve sistem bilgisini o ekler. */
class DesktopFeedbackService implements FeedbackService {
  isSupported(): boolean {
    return true;
  }

  send(draft: FeedbackDraft): Promise<void> {
    return getDesktopBridge().feedback.send(draft);
  }
}

/** Telefonlarda, eklentide ve tarayıcıdaki geliştirme sürümünde yok: Ayarlar › Destek görünmez. */
export class UnsupportedFeedbackService implements FeedbackService {
  isSupported(): boolean {
    return false;
  }

  async send(): Promise<void> {
    throw new Error('Geri bildirim bu platformda yok.');
  }
}

export function getFeedbackService(): FeedbackService {
  return getPlatformType() === PlatformType.DESKTOP ? new DesktopFeedbackService() : new UnsupportedFeedbackService();
}
