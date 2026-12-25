import { registerPlugin } from '@capacitor/core';
import type { DevicePlatform } from '../../core';
import { t } from '../../i18n/locale';
import { phoneExportGuide, type BrowserExportGuide, type DeviceInfoService, type RuntimeUpdate } from './DeviceInfoService';

/** Android: cihazın kullanıcıya görünen adı (android/.../plugins/DeviceNamePlugin.kt). */
const DeviceName = registerPlugin<{ get(): Promise<{ name: string }>; webView(): Promise<{ update: RuntimeUpdate }> }>('DeviceName');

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

  async applyLocale(): Promise<void> {}

  /** Android'de web görünümünün güncellenme yolu; eski yerel katman bildirmez (undefined). iOS'ta web görünümü sistemle gelir. */
  async runtimeUpdate(): Promise<RuntimeUpdate | undefined> {
    if (this.os !== 'android') return undefined;
    return DeviceName.webView().then(({ update }) => (update === 'store' || update === 'system' ? update : undefined), () => undefined);
  }

  browserExportGuide(): BrowserExportGuide {
    return phoneExportGuide(this.os === 'ios');
  }
}
