// Platform tespit fonksiyonu ve enumu

export enum PlatformType {
  ANDROID = 'android',
  IOS = 'ios',
  DESKTOP = 'desktop',
  CHROME_EXTENSION = 'chrome_extension',
  WEB = 'web',
}

export function getPlatformType(): PlatformType {
  if (typeof window !== 'undefined' && (window as any).Capacitor?.isNativePlatform) {
    const platform = (window as any).Capacitor.getPlatform();
    if (platform === 'android') return PlatformType.ANDROID;
    if (platform === 'ios') return PlatformType.IOS;
  }
  // Electron preload betiği bu köprüyü sadece masaüstü uygulamasında tanımlar
  if (typeof window !== 'undefined' && (window as any).codeyzerDesktop) {
    return PlatformType.DESKTOP;
  }
  if (typeof chrome !== 'undefined' && !!chrome.runtime && !!chrome.runtime.id) {
    return PlatformType.CHROME_EXTENSION;
  }
  return PlatformType.WEB;
} 