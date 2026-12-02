import { UserError } from '../../core/errors';
import type { LocalNetworkAccess, PeerMessage } from './PeerNetworkService';
import { PeerNetworkService } from './PeerNetworkService';

/** Ağ eklentisi henüz yazılmamış platformlar: kasa bu cihazda çalışır, eşitleme yapılmaz. */
export class UnsupportedPeerNetworkService implements PeerNetworkService {
  isSupported(): boolean {
    return false;
  }

  async serve(): Promise<void> {}

  async updateAdvertisement(): Promise<void> {}

  async stop(): Promise<void> {}

  async browse(): Promise<() => void> {
    return () => undefined;
  }

  async exchange(): Promise<PeerMessage | null> {
    throw new UserError('Bu platformda cihazlar arası bağlantı henüz desteklenmiyor.');
  }

  async localNetworkAccess(): Promise<LocalNetworkAccess> {
    return 'unknown';
  }

  onLocalNetworkAccess(): () => void {
    return () => undefined;
  }

  async recheckLocalNetwork(): Promise<void> {}
}
