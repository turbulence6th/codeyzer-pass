import type { DiscoveryAdvertisement } from '../../core';
import { getDesktopBridge } from '../desktop/desktopBridge';
import { EnvelopeHandler, LocalNetworkAccess, PeerEndpoint, PeerMessage, PeerNetworkService } from './PeerNetworkService';

/** Masaüstü: mDNS ve TCP, Electron ana sürecinde (Node) çalışır; arayüz köprü üzerinden kullanır. */
export class DesktopPeerNetworkService implements PeerNetworkService {
  isSupported(): boolean {
    return true;
  }

  serve(advertisement: DiscoveryAdvertisement, handler: EnvelopeHandler): Promise<void> {
    return getDesktopBridge().network.serve(advertisement, handler);
  }

  updateAdvertisement(advertisement: DiscoveryAdvertisement): Promise<void> {
    return getDesktopBridge().network.updateAdvertisement(advertisement);
  }

  stop(): Promise<void> {
    return getDesktopBridge().network.stop();
  }

  browse(onFound: (endpoint: PeerEndpoint) => void, onLost?: (address: string) => void): Promise<() => void> {
    return getDesktopBridge().network.browse(onFound, onLost);
  }

  exchange(endpoint: PeerEndpoint, envelope: PeerMessage): Promise<PeerMessage | null> {
    return getDesktopBridge().network.exchange(endpoint, envelope);
  }

  localNetworkAccess(): Promise<LocalNetworkAccess> {
    return getDesktopBridge().network.localNetworkAccess();
  }

  onLocalNetworkAccess(handler: (access: LocalNetworkAccess) => void): () => void {
    return getDesktopBridge().network.onLocalNetworkAccess(handler);
  }

  recheckLocalNetwork(): Promise<void> {
    return getDesktopBridge().network.recheckLocalNetwork();
  }
}
