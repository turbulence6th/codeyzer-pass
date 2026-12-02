import { UserError } from '../../core/errors';
import { DesktopLinkService, DesktopStatus } from './DesktopLinkService';
import { ChromeDesktopLinkService } from './ChromeDesktopLinkService';
import { getPlatformType, PlatformType } from '../../utils/platformUtil';

/** Eklenti dışındaki platformlar masaüstüne bağlanmaz; kasa kendi cihazlarındadır. */
class NoDesktopLinkService implements DesktopLinkService {
  async status(): Promise<DesktopStatus> {
    return { connected: false, paired: false, unlocked: false };
  }

  async pairingCode(): Promise<string> {
    return '';
  }

  async pair(): Promise<never> {
    throw new UserError('Masaüstü bağlantısı yok.');
  }

  async unlock(): Promise<never> {
    throw new UserError('Masaüstü bağlantısı yok.');
  }

  async siteAccounts(): Promise<never[]> {
    return [];
  }

  async search(): Promise<never[]> {
    return [];
  }

  async credential(): Promise<never> {
    throw new UserError('Masaüstü bağlantısı yok.');
  }

  async oneTimeCode(): Promise<never> {
    throw new UserError('Masaüstü bağlantısı yok.');
  }

  async record(): Promise<never> {
    throw new UserError('Masaüstü bağlantısı yok.');
  }

  async save(): Promise<never> {
    throw new UserError('Masaüstü bağlantısı yok.');
  }

  async remove(): Promise<never> {
    throw new UserError('Masaüstü bağlantısı yok.');
  }

  async lock(): Promise<void> {}

  async copy(): Promise<never> {
    throw new UserError('Masaüstü bağlantısı yok.');
  }

  async generateAndCopy(): Promise<never> {
    throw new UserError('Masaüstü bağlantısı yok.');
  }

  async saveDecision(): Promise<never> {
    throw new UserError('Masaüstü bağlantısı yok.');
  }

  async updatePassword(): Promise<never> {
    throw new UserError('Masaüstü bağlantısı yok.');
  }

  async undoUpdate(): Promise<never> {
    throw new UserError('Masaüstü bağlantısı yok.');
  }
}

export function getDesktopLinkService(): DesktopLinkService {
  return getPlatformType() === PlatformType.CHROME_EXTENSION ? new ChromeDesktopLinkService() : new NoDesktopLinkService();
}
