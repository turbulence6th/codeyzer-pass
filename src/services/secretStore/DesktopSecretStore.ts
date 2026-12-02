import { getDesktopBridge } from '../desktop/desktopBridge';
import { SecretLostError, SecretStore, UnlockMethod, UnlockReadiness } from './SecretStore';
import { UserError } from '../../core/errors';
import type { MsgId } from '../../i18n';

/** Ana sürecin kodu: sırrın bağlı olduğu anahtar sistemde silinmiş (desktop/src/systemAuth.ts › AuthKeyLostError). */
const KEY_LOST = 'anahtar-kayip';

/**
 * Masaüstü: Electron ana süreci sırları safeStorage ile şifreler ve okumadan önce sistemin doğrulamasını sorar (macOS'ta
 * Touch ID ya da Mac parolası, Windows'ta Windows Hello, Linux'ta polkit; desktop/src/secrets.ts).
 */
export class DesktopSecretStore implements SecretStore {
  unlockMethod(): Promise<UnlockMethod> {
    return getDesktopBridge().secrets.unlockMethod();
  }

  /** Ana süreç söyler (Windows'ta Windows Hello'nun PIN'i kurulmamış olabilir: desktop/src/windows/windowsHello.ts). */
  unlockReadiness(): Promise<UnlockReadiness> {
    return getDesktopBridge().secrets.unlockReadiness();
  }

  openUnlockSetup(): Promise<void> {
    return getDesktopBridge().secrets.openUnlockSetup();
  }

  async load(key: string, reason: string): Promise<string | null> {
    try {
      return await getDesktopBridge().secrets.load(key, reason);
    } catch (error) {
      // Ana sürecin iletisi anahtarıyla gelir (bridgeErrors): o anki dilde gösterilir
      if (error instanceof UserError && (error as { code?: unknown }).code === KEY_LOST) {
        throw new SecretLostError(error.key as MsgId, { params: error.params, cause: error });
      }
      throw error;
    }
  }

  save(key: string, value: string): Promise<void> {
    return getDesktopBridge().secrets.save(key, value);
  }

  loadBackground(key: string): Promise<string | null> {
    return getDesktopBridge().secrets.loadBackground(key);
  }

  saveBackground(key: string, value: string): Promise<void> {
    return getDesktopBridge().secrets.saveBackground(key, value);
  }

  remove(key: string): Promise<void> {
    return getDesktopBridge().secrets.remove(key);
  }
}
