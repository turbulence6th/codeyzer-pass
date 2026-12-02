import type { BrowserAutofillSettingsService } from './BrowserAutofillSettingsService';
import { ChromeBrowserAutofillSettingsService } from './ChromeBrowserAutofillSettingsService';
import { getPlatformType, PlatformType } from '../../utils/platformUtil';

/** Tarayıcının kendi doldurma özellikleri sadece tarayıcı eklentisinde vardır. */
class NoBrowserAutofillSettingsService implements BrowserAutofillSettingsService {
  async status() {
    return null;
  }

  async turnOff() {
    return 'bilinmiyor' as const;
  }

  async turnOn() {
    return 'bilinmiyor' as const;
  }

  async dismiss() {}

  async openSaved() {}
}

export function getBrowserAutofillSettingsService(): BrowserAutofillSettingsService {
  return getPlatformType() === PlatformType.CHROME_EXTENSION ? new ChromeBrowserAutofillSettingsService() : new NoBrowserAutofillSettingsService();
}
