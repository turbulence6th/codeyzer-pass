import { App } from '@capacitor/app';
import type { FeedbackDraft } from '../../app/feedback';
import type { SupportMailContext } from '../../app/supportMail';
import { getDesktopBridge } from '../desktop/desktopBridge';
import { getPlatformType, PlatformType } from '../../utils/platformUtil';
import type { FeedbackService } from './FeedbackService';

/** Masaüstü: ana süreç gönderir (desktop/src/feedback.ts); adresi, sürümü ve sistem bilgisini o ekler. E-posta satırı yok. */
class DesktopFeedbackService implements FeedbackService {
  isSupported(): boolean {
    return true;
  }

  send(draft: FeedbackDraft): Promise<void> {
    return getDesktopBridge().feedback.send(draft);
  }

  supportsMail(): boolean {
    return false;
  }

  async mailContext(): Promise<SupportMailContext> {
    throw new Error('Masaüstünde destek e-postası yok.');
  }
}

/**
 * Telefonlar: form yok, destek e-postayla (`supportMailUrl`). Sürüm uygulamadan (`App.getInfo`), alınamazsa boş; sistemin
 * yalnız adı (sürümünü veren yerel yöntem yok, tarayıcı kimliği kısaltılmış olabilir).
 */
export class MobileFeedbackService implements FeedbackService {
  constructor(
    private readonly system: string,
    private readonly appVersion: () => Promise<string>,
  ) {}

  isSupported(): boolean {
    return false;
  }

  async send(): Promise<void> {
    throw new Error('Telefonda uygulama içi geri bildirim yok.');
  }

  supportsMail(): boolean {
    return true;
  }

  async mailContext(): Promise<SupportMailContext> {
    const version = await this.appVersion().catch(() => '');
    return { version, system: this.system };
  }
}

/** Eklentide ve tarayıcıdaki geliştirme sürümünde yok: Ayarlar › Destek görünmez. */
export class UnsupportedFeedbackService implements FeedbackService {
  isSupported(): boolean {
    return false;
  }

  async send(): Promise<void> {
    throw new Error('Geri bildirim bu platformda yok.');
  }

  supportsMail(): boolean {
    return false;
  }

  async mailContext(): Promise<SupportMailContext> {
    throw new Error('Destek e-postası bu platformda yok.');
  }
}

const appVersion = async () => (await App.getInfo()).version;

export function getFeedbackService(): FeedbackService {
  switch (getPlatformType()) {
    case PlatformType.DESKTOP:
      return new DesktopFeedbackService();
    case PlatformType.ANDROID:
      return new MobileFeedbackService('Android', appVersion);
    case PlatformType.IOS:
      return new MobileFeedbackService('iOS', appVersion);
    default:
      return new UnsupportedFeedbackService();
  }
}
