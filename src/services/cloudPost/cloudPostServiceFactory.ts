import { PluginListenerHandle, registerPlugin } from '@capacitor/core';
import { getDesktopBridge } from '../desktop/desktopBridge';
import { getPlatformType, PlatformType } from '../../utils/platformUtil';
import { CloudAccount, CloudBoxState, CloudLetter, CloudPostService, fromRaw, icloudReads, RawCloudLetter, toRaw } from './CloudPostService';

interface IcloudPostaPlugin {
  status(): Promise<{ state: CloudAccount }>;
  send(options: { recipient: string; letters: RawCloudLetter[] }): Promise<void>;
  fetch(options: { deviceId: string; have?: string[] }): Promise<{ letters: RawCloudLetter[] }>;
  remove(options: { deviceId: string; ids: string[] }): Promise<void>;
  /** ids: işaretsiz bekleyenler; held: alıcının "alındı" diye işaretledikleri (POSTA_VE_BULUT.md 3.12 › Alındı işareti). */
  remaining(options: { recipient: string; ids: string[] }): Promise<{ ids: string[]; held?: string[] }>;
  hold(options: { deviceId: string; ids: string[] }): Promise<void>;
  subscribe(options: { deviceId: string }): Promise<void>;
  addListener(event: 'yeniMektup', handler: () => void): Promise<PluginListenerHandle>;
}

/** iOS: ios/App/App/Plugins/IcloudPostaPlugin.swift (CloudKit). Arka planda aynı işi yerel kod yapar. */
export class IosCloudPostService implements CloudPostService {
  readonly kind = 'icloud' as const;
  readonly presumedReader = icloudReads;

  constructor(private readonly plugin: IcloudPostaPlugin = registerPlugin<IcloudPostaPlugin>('IcloudPosta')) {}

  isSupported(): boolean {
    return true;
  }

  async accountStatus(): Promise<CloudAccount> {
    return (await this.plugin.status()).state;
  }

  send(recipient: string, letters: CloudLetter[]): Promise<void> {
    return this.plugin.send({ recipient, letters: letters.map(toRaw) });
  }

  async fetch(self: string, have?: ReadonlySet<string>): Promise<CloudLetter[]> {
    return fromRaw((await this.plugin.fetch({ deviceId: self, ...(have && { have: [...have] }) })).letters ?? []);
  }

  remove(self: string, ids: string[]): Promise<void> {
    return this.plugin.remove({ deviceId: self, ids });
  }

  async remaining(recipient: string, ids: string[]): Promise<string[]> {
    return (await this.lookup(recipient, ids)).waiting;
  }

  hold(self: string, ids: string[]): Promise<void> {
    return this.plugin.hold({ deviceId: self, ids });
  }

  async lookup(recipient: string, ids: string[]): Promise<CloudBoxState> {
    const found = await this.plugin.remaining({ recipient, ids });
    return { waiting: found.ids ?? [], held: found.held ?? [] };
  }

  subscribe(self: string): Promise<void> {
    return this.plugin.subscribe({ deviceId: self });
  }

  /** Uygulama açıkken gelen iCloud bildirimi (kapalıyken yerel kod mektupları kendisi alır). */
  onIncoming(handler: () => void): () => void {
    const listening = this.plugin.addListener('yeniMektup', handler);
    return () => void listening.then((listener) => listener.remove());
  }
}

/** Mac: iCloud'a ağ yardımcısı erişir (desktop/mac/ag; kendi imza profili vardır). Windows ve Linux'ta iCloud yok. */
class DesktopCloudPostService implements CloudPostService {
  readonly kind = 'icloud' as const;
  readonly presumedReader = icloudReads;

  isSupported(): boolean {
    return getDesktopBridge().os === 'macos';
  }

  accountStatus(): Promise<CloudAccount> {
    return getDesktopBridge().cloudPost.accountStatus();
  }

  send(recipient: string, letters: CloudLetter[]): Promise<void> {
    return getDesktopBridge().cloudPost.send(recipient, letters.map(toRaw));
  }

  async fetch(self: string, have?: ReadonlySet<string>): Promise<CloudLetter[]> {
    return fromRaw(await getDesktopBridge().cloudPost.fetch(self, have ? [...have] : undefined));
  }

  remove(self: string, ids: string[]): Promise<void> {
    return getDesktopBridge().cloudPost.remove(self, ids);
  }

  async remaining(recipient: string, ids: string[]): Promise<string[]> {
    return (await this.lookup(recipient, ids)).waiting;
  }

  hold(self: string, ids: string[]): Promise<void> {
    return getDesktopBridge().cloudPost.hold(self, ids);
  }

  lookup(recipient: string, ids: string[]): Promise<CloudBoxState> {
    return getDesktopBridge().cloudPost.lookup(recipient, ids);
  }

  subscribe(self: string): Promise<void> {
    return getDesktopBridge().cloudPost.subscribe(self);
  }

  onIncoming(handler: () => void): () => void {
    return getDesktopBridge().cloudPost.onIncoming(handler);
  }
}

export class NoCloudPostService implements CloudPostService {
  readonly kind = 'icloud' as const;
  readonly presumedReader = icloudReads;

  isSupported(): boolean {
    return false;
  }

  async accountStatus(): Promise<CloudAccount> {
    return 'unknown';
  }

  async send(): Promise<void> {}

  async fetch(): Promise<CloudLetter[]> {
    return [];
  }

  async remove(): Promise<void> {}

  async remaining(): Promise<string[]> {
    return [];
  }

  async subscribe(): Promise<void> {}

  onIncoming(): () => void {
    return () => undefined;
  }
}

export function getCloudPostService(): CloudPostService {
  switch (getPlatformType()) {
    case PlatformType.IOS:
      return new IosCloudPostService();
    case PlatformType.DESKTOP:
      return new DesktopCloudPostService();
    default:
      return new NoCloudPostService();
  }
}
