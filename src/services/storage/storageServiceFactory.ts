import { StorageService } from './StorageService';
import { WebStorageService } from './WebStorageService';
import { NativeStorageService } from './NativeStorageService';
import { DesktopStorageService } from './DesktopStorageService';
import { getDesktopBridge } from '../desktop/desktopBridge';
import { getPlatformType, PlatformType } from '../../utils/platformUtil';

export function getStorageService(): StorageService {
  const platform = getPlatformType();
  if (platform === PlatformType.ANDROID || platform === PlatformType.IOS) {
    return new NativeStorageService();
  }
  if (platform === PlatformType.DESKTOP) {
    return new DesktopStorageService(getDesktopBridge().storage);
  }
  return new WebStorageService();
} 