import { SecretStore } from './SecretStore';
import { WebSecretStore } from './WebSecretStore';
import { DesktopSecretStore } from './DesktopSecretStore';
import { NativeSecretStore } from './NativeSecretStore';
import { getPlatformType, PlatformType } from '../../utils/platformUtil';
import { devProfileSuffix } from '../devProfile';

export function getSecretStore(): SecretStore {
  switch (getPlatformType()) {
    case PlatformType.ANDROID:
    case PlatformType.IOS:
      return new NativeSecretStore();
    case PlatformType.DESKTOP:
      return new DesktopSecretStore();
    default:
      return new WebSecretStore(`codeyzer-pass${devProfileSuffix()}`);
  }
}
