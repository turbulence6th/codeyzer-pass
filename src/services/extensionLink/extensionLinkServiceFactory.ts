import { ExtensionConnection, ExtensionLinkService } from './ExtensionLinkService';
import { DesktopExtensionLinkService } from './DesktopExtensionLinkService';
import { getPlatformType, PlatformType } from '../../utils/platformUtil';

/** Eklentiye sadece masaüstü uygulaması hizmet verir; diğer platformlarda dinleyici yoktur. */
class NoExtensionLinkService implements ExtensionLinkService {
  isSupported(): boolean {
    return false;
  }

  listen(): void {}

  onApproval(): void {}

  async clients(): Promise<ExtensionConnection[]> {
    return [];
  }

  async unpairedSeen(): Promise<boolean> {
    return false;
  }

  async removeClient(): Promise<void> {}

  async resetClients(): Promise<void> {}
}

export function getExtensionLinkService(): ExtensionLinkService {
  return getPlatformType() === PlatformType.DESKTOP ? new DesktopExtensionLinkService() : new NoExtensionLinkService();
}
