import { getPlatformType, PlatformType } from '../utils/platformUtil';
import { DesktopOs, getDesktopBridge } from './desktop/desktopBridge';

/**
 * Arayüzün uyarlandığı platform. Servis implementasyonu PlatformType ile seçilir (masaüstü tek köprüdür);
 * görünüm farkları (başlık çubuğu, kısayol etiketleri, yüzeyler, renk ayrıntıları) bu değerle yapılır.
 */
export type UiPlatform = 'ios' | 'android' | DesktopOs | 'chrome' | 'web';

const UI_PLATFORMS: readonly UiPlatform[] = ['ios', 'android', 'macos', 'windows', 'linux', 'chrome', 'web'];

export function getUiPlatform(): UiPlatform {
  switch (getPlatformType()) {
    case PlatformType.IOS:
      return 'ios';
    case PlatformType.ANDROID:
      return 'android';
    case PlatformType.DESKTOP:
      return getDesktopBridge().os;
    case PlatformType.CHROME_EXTENSION:
      return 'chrome';
    default:
      return devUiOverride() ?? 'web';
  }
}

export function isDesktopOs(ui: UiPlatform): ui is DesktopOs {
  return ui === 'macos' || ui === 'windows' || ui === 'linux';
}

/** Geliştirmede tarayıcıda başka bir platformun görünümünü denemek için: ?arayuz=windows */
function devUiOverride(): UiPlatform | undefined {
  if (!import.meta.env.DEV) return undefined;
  const value = new URLSearchParams(window.location.search).get('arayuz');
  return UI_PLATFORMS.find((platform) => platform === value);
}
