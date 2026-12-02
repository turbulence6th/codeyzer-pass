import type { DiscoveryAdvertisement } from '../../core';
import { EnvelopeHandler, LocalNetworkAccess, PeerEndpoint, PeerMessage, PeerNetworkService } from './PeerNetworkService';

const CHANNEL = 'codeyzer-gelistirme-agi';
const EXCHANGE_TIMEOUT_MS = 3 * 60 * 1000;

type Message =
  | { type: 'ilan'; address: string; txt: Record<string, string> }
  | { type: 'tara' }
  | { type: 'istek'; id: string; from: string; to: string; envelope: PeerMessage }
  | { type: 'cevap'; id: string; to: string; envelope: PeerMessage | null; failed: boolean };

interface Waiting {
  resolve(envelope: PeerMessage | null): void;
  reject(error: Error): void;
  timer: ReturnType<typeof setTimeout>;
}

/**
 * Sadece geliştirme: aynı tarayıcıdaki sekmeleri ayrı cihazlar gibi birbirine bağlar (BroadcastChannel).
 * ?profil=2 ile açılan sekme ayrı depo kullanır; QR kodu sekmeler arasında kopyalanarak eşleştirme ve
 * eşitleme gerçek çekirdekle denenebilir. Gerçek ağ katmanını (mDNS + TCP) taklit eder: hata ayrıntısı taşımaz.
 */
export class BroadcastChannelPeerNetworkService implements PeerNetworkService {
  private readonly channel = new BroadcastChannel(CHANNEL);
  private readonly address = `sekme-${crypto.randomUUID()}`;
  private readonly browsers = new Set<(endpoint: PeerEndpoint) => void>();
  private readonly waiting = new Map<string, Waiting>();
  private advertisement?: DiscoveryAdvertisement;
  private handler?: EnvelopeHandler;

  constructor() {
    this.channel.onmessage = (event: MessageEvent<Message>) => void this.onMessage(event.data);
  }

  isSupported(): boolean {
    return true;
  }

  async serve(advertisement: DiscoveryAdvertisement, handler: EnvelopeHandler): Promise<void> {
    this.advertisement = advertisement;
    this.handler = handler;
    this.announce();
  }

  async updateAdvertisement(advertisement: DiscoveryAdvertisement): Promise<void> {
    this.advertisement = advertisement;
    this.announce();
  }

  async stop(): Promise<void> {
    this.advertisement = undefined;
    this.handler = undefined;
  }

  async browse(onFound: (endpoint: PeerEndpoint) => void): Promise<() => void> {
    this.browsers.add(onFound);
    this.post({ type: 'tara' });
    return () => this.browsers.delete(onFound);
  }

  exchange(endpoint: PeerEndpoint, envelope: PeerMessage): Promise<PeerMessage | null> {
    const id = crypto.randomUUID();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiting.delete(id);
        reject(new Error('Karşı cihaz cevap vermedi.'));
      }, EXCHANGE_TIMEOUT_MS);
      this.waiting.set(id, { resolve, reject, timer });
      this.post({ type: 'istek', id, from: this.address, to: endpoint.address, envelope });
    });
  }

  private async onMessage(message: Message): Promise<void> {
    switch (message.type) {
      case 'ilan':
        this.browsers.forEach((onFound) => onFound({ address: message.address, txt: message.txt }));
        return;
      case 'tara':
        this.announce();
        return;
      case 'istek': {
        const handler = this.handler;
        if (message.to !== this.address || !handler) return;
        try {
          const reply = await handler(message.envelope);
          this.post({ type: 'cevap', id: message.id, to: message.from, envelope: reply, failed: false });
        } catch {
          this.post({ type: 'cevap', id: message.id, to: message.from, envelope: null, failed: true });
        }
        return;
      }
      case 'cevap': {
        const waiting = message.to === this.address ? this.waiting.get(message.id) : undefined;
        if (!waiting) return;
        clearTimeout(waiting.timer);
        this.waiting.delete(message.id);
        if (message.failed) waiting.reject(new Error('Karşı cihaz isteği işleyemedi.'));
        else waiting.resolve(message.envelope);
      }
    }
  }

  /** Sekmeler arasında izin sorulmaz. */
  async localNetworkAccess(): Promise<LocalNetworkAccess> {
    return 'granted';
  }

  onLocalNetworkAccess(): () => void {
    return () => undefined;
  }

  async recheckLocalNetwork(): Promise<void> {}

  private announce(): void {
    if (this.advertisement) this.post({ type: 'ilan', address: this.address, txt: this.advertisement.txt });
  }

  private post(message: Message): void {
    this.channel.postMessage(message);
  }
}
