import type { ExtensionRequestHandler } from '../desktopLink/protocol';
import { getDesktopBridge } from '../desktop/desktopBridge';
import { ExtensionApproval, ExtensionConnection, ExtensionLinkService } from './ExtensionLinkService';

/** Masaüstü: istekler Electron ana sürecindeki yerel soketten köprü üzerinden gelir. */
export class DesktopExtensionLinkService implements ExtensionLinkService {
  listen(handler: ExtensionRequestHandler | undefined): void {
    getDesktopBridge().extension.listen(handler);
  }

  onApproval(handler: ((approval: ExtensionApproval) => Promise<boolean>) | undefined): void {
    getDesktopBridge().extension.onApproval(handler);
  }

  clients(): Promise<ExtensionConnection[]> {
    return getDesktopBridge().extension.clients();
  }

  removeClient(id: string): Promise<void> {
    return getDesktopBridge().extension.removeClient(id);
  }

  resetClients(): Promise<void> {
    return getDesktopBridge().extension.resetClients();
  }
}
