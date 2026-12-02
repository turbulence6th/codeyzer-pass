import { ClipboardService } from './ClipboardService';
import { WebClipboardService } from './WebClipboardService';
import { DesktopClipboardService } from './DesktopClipboardService';
import { SecureClipboardService } from './SecureClipboardService';
import { getPlatformType, PlatformType } from '../../utils/platformUtil';

export function getClipboardService(): ClipboardService {
  switch (getPlatformType()) {
    case PlatformType.IOS:
    case PlatformType.ANDROID:
      return new SecureClipboardService();
    case PlatformType.DESKTOP:
      return new DesktopClipboardService();
    default:
      return new WebClipboardService();
  }
}
