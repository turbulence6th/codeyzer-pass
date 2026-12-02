import { ActiveTab, BrowserTabService, FillOutcome } from './BrowserTabService';
import { ChromeBrowserTabService } from './ChromeBrowserTabService';
import { getPlatformType, PlatformType } from '../../utils/platformUtil';

/** Sekme kavramı sadece tarayıcı eklentisinde vardır. */
class NoBrowserTabService implements BrowserTabService {
  async activeTab(): Promise<ActiveTab | null> {
    return null;
  }

  async fillLogin(): Promise<FillOutcome> {
    return 'erisilemiyor';
  }

  async fillOneTimeCode(): Promise<FillOutcome> {
    return 'erisilemiyor';
  }
}

export function getBrowserTabService(): BrowserTabService {
  return getPlatformType() === PlatformType.CHROME_EXTENSION ? new ChromeBrowserTabService() : new NoBrowserTabService();
}
