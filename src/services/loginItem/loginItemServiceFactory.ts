import { UserError } from '../../core/errors';
import { LoginItemService, LoginItemStatus } from './LoginItemService';
import { getDesktopBridge } from '../desktop/desktopBridge';
import { getPlatformType, PlatformType } from '../../utils/platformUtil';

/** Masaüstü: Electron ana süreci işletim sisteminin oturum açılış listesini yönetir. */
class DesktopLoginItemService implements LoginItemService {
  status(): Promise<LoginItemStatus> {
    return getDesktopBridge().loginItem.status();
  }

  setEnabled(enabled: boolean): Promise<void> {
    return getDesktopBridge().loginItem.setEnabled(enabled);
  }
}

/** Mobil uygulamalar ve tarayıcı oturum açılışında başlamaz. */
class UnsupportedLoginItemService implements LoginItemService {
  async status(): Promise<LoginItemStatus> {
    return { supported: false, enabled: false };
  }

  async setEnabled(): Promise<void> {
    throw new UserError('Bu platformda desteklenmiyor.');
  }
}

export function getLoginItemService(): LoginItemService {
  return getPlatformType() === PlatformType.DESKTOP ? new DesktopLoginItemService() : new UnsupportedLoginItemService();
}
