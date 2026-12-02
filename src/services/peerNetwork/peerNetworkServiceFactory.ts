import { PeerNetworkService } from './PeerNetworkService';
import { UnsupportedPeerNetworkService } from './UnsupportedPeerNetworkService';
import { DesktopPeerNetworkService } from './DesktopPeerNetworkService';
import { BroadcastChannelPeerNetworkService } from './BroadcastChannelPeerNetworkService';
import { CapacitorPeerNetworkService } from './CapacitorPeerNetworkService';
import { getPlatformType, PlatformType } from '../../utils/platformUtil';

export function getPeerNetworkService(): PeerNetworkService {
  switch (getPlatformType()) {
    case PlatformType.DESKTOP:
      return new DesktopPeerNetworkService();
    case PlatformType.IOS:
    case PlatformType.ANDROID:
      return new CapacitorPeerNetworkService();
    case PlatformType.WEB:
      // Geliştirmede sekmeler arası deneme ağı; üretimde tarayıcı cihaz değildir
      return import.meta.env.DEV ? new BroadcastChannelPeerNetworkService() : new UnsupportedPeerNetworkService();
    default:
      return new UnsupportedPeerNetworkService();
  }
}
