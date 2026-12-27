import { App } from '@capacitor/app';
import { registerPlugin } from '@capacitor/core';
import type { DevicePlatform } from '../../core';
import { t } from '../../i18n/locale';
import { phoneExportGuide, type BrowserExportGuide, type DeviceInfoService } from './DeviceInfoService';

/** Android: cihazın kullanıcıya görünen adı (android/.../plugins/DeviceNamePlugin.kt). */
const DeviceName = registerPlugin<{ get(): Promise<{ name: string }> }>('DeviceName');

/**
 * iOS ve Android. Android'de cihazın Ayarlar'daki adı (ör. "Redmi Pad 2"); okunamazsa tarayıcı kimliğindeki model kodu.
 * iOS kullanıcının verdiği adı uygulamalara vermez: cihaz türü yazılır.
 */
export class CapacitorDeviceInfoService implements DeviceInfoService {
  constructor(private readonly os: 'android' | 'ios') {}

  platform(): DevicePlatform {
    return this.os;
  }

  async defaultName(): Promise<string> {
    const agent = navigator.userAgent;
    if (this.os === 'ios') {
      // iPadOS'ta web görünümü masaüstü sitesi ister, kimlik "Macintosh" der: dokunmatik ekranla birlikte iPad'dir
      const ipad = /iPad/i.test(agent) || (/Macintosh/i.test(agent) && navigator.maxTouchPoints > 1);
      return ipad ? 'iPad' : 'iPhone';
    }
    const named = await DeviceName.get().then(({ name }) => name.trim(), () => '');
    if (named) return named;
    const model = agent.match(/Android [\d.]+; ([^;)]+?)(?: Build|\))/)?.[1]?.trim();
    return model && model !== 'K' ? model : t('Android telefon');
  }

  /** Uygulamanın mağazadaki sürümü (iPhone'da CFBundleShortVersionString, Android'de versionName). */
  async appVersion(): Promise<string | undefined> {
    return (await App.getInfo()).version;
  }

  async applyLocale(): Promise<void> {}

  browserExportGuide(): BrowserExportGuide {
    return phoneExportGuide(this.os === 'ios');
  }
}
