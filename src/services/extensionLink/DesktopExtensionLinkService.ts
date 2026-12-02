import type { ExtensionRequestHandler } from '../desktopLink/protocol';
import { getDesktopBridge } from '../desktop/desktopBridge';
import { ExtensionApproval, ExtensionLinkService } from './ExtensionLinkService';

/** Masaüstü: istekler Electron ana sürecindeki yerel soketten köprü üzerinden gelir. */
export class DesktopExtensionLinkService implements ExtensionLinkService {
  listen(handler: ExtensionRequestHandler | undefined): void {
    getDesktopBridge().extension.listen(handler);
  }

  onApproval(handler: ((approval: ExtensionApproval) => Promise<boolean>) | undefined): void {
    getDesktopBridge().extension.onApproval(handler);
  }

  clientCount(): Promise<number> {
    return getDesktopBridge().extension.clientCount();
  }

  resetClients(): Promise<void> {
    return getDesktopBridge().extension.resetClients();
  }
}
