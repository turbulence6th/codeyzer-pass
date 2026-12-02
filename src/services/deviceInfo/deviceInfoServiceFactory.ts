import { DeviceInfoService } from './DeviceInfoService';
import { WebDeviceInfoService } from './WebDeviceInfoService';
import { CapacitorDeviceInfoService } from './CapacitorDeviceInfoService';
import { DesktopDeviceInfoService } from './DesktopDeviceInfoService';
import { getPlatformType, PlatformType } from '../../utils/platformUtil';

export function getDeviceInfoService(): DeviceInfoService {
  switch (getPlatformType()) {
    case PlatformType.ANDROID:
      return new CapacitorDeviceInfoService('android');
    case PlatformType.IOS:
      return new CapacitorDeviceInfoService('ios');
    case PlatformType.DESKTOP:
      return new DesktopDeviceInfoService();
    default:
      return new WebDeviceInfoService();
  }
}
