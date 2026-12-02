import { registerPlugin } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';
import type { DiscoveryAdvertisement } from '../../core';
import type { EnvelopeHandler, LocalNetworkAccess, PeerEndpoint, PeerMessage, PeerNetworkService } from './PeerNetworkService';

/**
 * Yerel eklentinin sözleşmesi (iOS: ios/App/App/Plugins/PeerNetworkPlugin.swift, Android:
 * android/.../plugins/PeerNetworkPlugin.kt). Zarflar JSON metni olarak taşınır.
 */
export interface PeerNetworkPlugin {
  serve(options: { advertisement: DiscoveryAdvertisement }): Promise<void>;
  updateAdvertisement(options: { advertisement: DiscoveryAdvertisement }): Promise<void>;
  stop(): Promise<void>;
  browse(options: { id: string }): Promise<void>;
  stopBrowse(options: { id: string }): Promise<void>;
  exchange(options: { address: string; envelope: string }): Promise<{ reply: string }>;
  reply(options: { id: string; reply: string }): Promise<void>;
  localNetwork(): Promise<{ state: LocalNetworkAccess }>;
  recheck(): Promise<void>;
  addListener(event: 'istek', listener: (event: { id: string; envelope: string }) => void): Promise<PluginListenerHandle>;
  addListener(
    event: 'bulundu',
    listener: (event: { browseId: string; address: string; txt: Record<string, string> }) => void
  ): Promise<PluginListenerHandle>;
  addListener(event: 'kayboldu', listener: (event: { browseId: string; address: string }) => void): Promise<PluginListenerHandle>;
  addListener(event: 'yerelAg', listener: (event: { state: LocalNetworkAccess }) => void): Promise<PluginListenerHandle>;
}

interface Browser {
  found(endpoint: PeerEndpoint): void;
  lost?(address: string): void;
}

/** Karşı tarafa giden cevap; masaüstündeki biçimin aynısı (desktop/src/network.ts). */
interface Reply {
  envelope: PeerMessage | null;
  failed: boolean;
}

/**
 * iOS ve Android: ilan/tarama (iOS'ta Bonjour, Android'de NSD) ve TCP zarf alışverişi yerel eklentide yapılır, masaüstüyle
 * aynı protokolle. Bu sınıf eklentinin olaylarını PeerNetworkService sözleşmesine çevirir.
 */
export class CapacitorPeerNetworkService implements PeerNetworkService {
  private handler?: EnvelopeHandler;
  private readonly browsers = new Map<string, Browser>();
  private listening?: Promise<unknown>;
  private browseSeq = 0;

  constructor(private readonly plugin: PeerNetworkPlugin = registerPlugin<PeerNetworkPlugin>('PeerNetwork')) {}

  isSupported(): boolean {
    return true;
  }

  async serve(advertisement: DiscoveryAdvertisement, handler: EnvelopeHandler): Promise<void> {
    this.handler = handler;
    await this.listen();
    await this.plugin.serve({ advertisement });
  }

  updateAdvertisement(advertisement: DiscoveryAdvertisement): Promise<void> {
    return this.plugin.updateAdvertisement({ advertisement });
  }

  async stop(): Promise<void> {
    this.handler = undefined;
    this.browsers.clear();
    await this.plugin.stop();
  }

  async browse(onFound: (endpoint: PeerEndpoint) => void, onLost?: (address: string) => void): Promise<() => void> {
    await this.listen();
    // Dinleyici taramadan önce kaydedilir ki ilk bulunanlar kaçmasın
    const id = `tarama-${++this.browseSeq}`;
    this.browsers.set(id, { found: onFound, lost: onLost });
    await this.plugin.browse({ id });
    return () => {
      this.browsers.delete(id);
      void this.plugin.stopBrowse({ id });
    };
  }

  async exchange(endpoint: PeerEndpoint, envelope: PeerMessage): Promise<PeerMessage | null> {
    const { reply } = await this.plugin.exchange({ address: endpoint.address, envelope: JSON.stringify(envelope) });
    const parsed = JSON.parse(reply) as Partial<Reply> | null;
    if (parsed?.failed) throw new Error('Karşı cihaz isteği işleyemedi.');
    return parsed?.envelope ?? null;
  }

  async localNetworkAccess(): Promise<LocalNetworkAccess> {
    try {
      return (await this.plugin.localNetwork()).state;
    } catch {
      return 'unknown';
    }
  }

  onLocalNetworkAccess(handler: (access: LocalNetworkAccess) => void): () => void {
    const listening = this.plugin.addListener('yerelAg', ({ state }) => handler(state));
    return () => void listening.then((listener) => listener.remove());
  }

  async recheckLocalNetwork(): Promise<void> {
    await this.plugin.recheck().catch(() => undefined);
  }

  private listen(): Promise<unknown> {
    this.listening ??= Promise.all([
      this.plugin.addListener('istek', ({ id, envelope }) => void this.answer(id, envelope)),
      this.plugin.addListener('bulundu', ({ browseId, address, txt }) => this.browsers.get(browseId)?.found({ address, txt })),
      this.plugin.addListener('kayboldu', ({ browseId, address }) => this.browsers.get(browseId)?.lost?.(address)),
    ]);
    return this.listening;
  }

  private async answer(id: string, body: string): Promise<void> {
    let reply: Reply;
    try {
      const handler = this.handler;
      if (!handler) throw new Error('Kasa açık değil.');
      reply = { envelope: await handler(JSON.parse(body) as PeerMessage), failed: false };
    } catch {
      // Hata ayrıntısı karşı tarafa gönderilmez
      reply = { envelope: null, failed: true };
    }
    await this.plugin.reply({ id, reply: JSON.stringify(reply) }).catch(() => undefined);
  }
}
