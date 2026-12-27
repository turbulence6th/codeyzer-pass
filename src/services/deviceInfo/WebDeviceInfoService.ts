import type { DevicePlatform } from '../../core';
import { devProfile } from '../devProfile';
import { getUiPlatform } from '../uiPlatform';
import { isMsgId, MsgId } from '../../i18n';
import { t } from '../../i18n/locale';
import { computerExportGuide, phoneExportGuide, type BrowserExportGuide, type DeviceInfoService } from './DeviceInfoService';

const DEVICE_PLATFORMS: readonly DevicePlatform[] = ['android', 'ios', 'macos', 'windows', 'linux'];

const NAMES: Record<DevicePlatform, MsgId | string> = {
  macos: 'Mac',
  windows: 'Windows bilgisayar',
  linux: 'Linux bilgisayar',
  android: 'Android',
  ios: 'iPhone',
};

/**
 * Tarayıcı (geliştirme): platform tarayıcının çalıştığı işletim sisteminden çıkarılır. ?arayuz=ios gibi bir önizleme
 * cihazı da o platform sayar: iki sekmeli denemede iPhone sekmesi cihaz listesinde iPhone olarak görünür.
 */
export class WebDeviceInfoService implements DeviceInfoService {
  platform(): DevicePlatform {
    const preview = getUiPlatform();
    if ((DEVICE_PLATFORMS as readonly string[]).includes(preview)) return preview as DevicePlatform;
    const agent = navigator.userAgent;
    if (/Windows/i.test(agent)) return 'windows';
    if (/Mac OS X|Macintosh/i.test(agent)) return 'macos';
    return 'linux';
  }

  async defaultName(): Promise<string> {
    const profile = devProfile();
    const raw = NAMES[this.platform()];
    const name = isMsgId(raw) ? t(raw) : raw;
    return profile ? `${name} (${profile})` : name;
  }

  /** Tarayıcıdaki geliştirme sürümünün sürümü yok: duyurulmaz. */
  async appVersion(): Promise<string | undefined> {
    return undefined;
  }

  async applyLocale(): Promise<void> {}

  /** ?arayuz=ios gibi önizlemede o cihazın yolu */
  browserExportGuide(): BrowserExportGuide {
    const platform = this.platform();
    if (platform === 'ios' || platform === 'android') return phoneExportGuide(platform === 'ios');
    return computerExportGuide(platform === 'macos');
  }
}
