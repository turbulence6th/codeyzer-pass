import { connect } from 'node:net';
import { DISCOVERY_SERVICE_TYPE } from '../../src/core/discovery';
import type { DiscoveryAdvertisement } from '../../src/core/discovery';
import type { SealedEnvelope } from '../../src/core/types';
import type { LocalNetworkAccess, PeerEndpoint } from '../../src/services/peerNetwork/PeerNetworkService';
import { EnvelopeServer, EXCHANGE_TIMEOUT_MS } from './envelopeServer';
import { encodeFrame, readFrame } from './framing';
import { Mdns, MdnsFound } from './mdns';

const CONNECT_TIMEOUT_MS = 5_000;
const OWN_NAME_MEMORY = 8;

export interface PeerNetworkEvents {
  /** Gelen zarfı arayüzdeki çekirdeğe verir, cevabı döner. */
  onEnvelope(envelope: SealedEnvelope): Promise<SealedEnvelope | null>;
  /** iCloud yeni mektup bildirdi (sadece macOS yardımcısı). */
  onCloudMail?(): void;
  onFound(browseId: string, endpoint: PeerEndpoint): void;
  /** İlanı geri çekilen uç noktanın adresi. */
  onLost?(browseId: string, address: string): void;
  /** Yerel ağ izni öğrenildi ya da değişti (sadece macOS yardımcısı). */
  onAccess?(access: LocalNetworkAccess): void;
}

/**
 * Masaüstünün ağ katmanı. macOS'ta yerel yardımcı (nativeNetwork.ts, iOS'la ortak Swift çekirdeği), diğer
 * sistemlerde bu dosyadaki sürüm (mDNS'i mdns.ts). İkisi de aynı protokolü konuşur.
 */
export interface DesktopNetwork {
  serve(advertisement: DiscoveryAdvertisement): Promise<void>;
  updateAdvertisement(advertisement: DiscoveryAdvertisement): void;
  stop(): Promise<void>;
  browse(id: string): void;
  stopBrowse(id: string): void;
  exchange(endpoint: PeerEndpoint, envelope: SealedEnvelope): Promise<SealedEnvelope | null>;
  /** Yerel ağ izni (macOS 15+); izni olmayan sistemlerde 'unknown'. */
  localNetworkAccess(): LocalNetworkAccess;
  /** İzin yoksa taramayı hemen yeniden dener. */
  recheck(): void;
  /** Bilgisayar uykudan uyandı: ilan ve tarama yeniden kurulur (inceleme bulgusu S3). */
  wake(): void;
}

interface Reply {
  envelope: SealedEnvelope | null;
  failed: boolean;
}

/**
 * mDNS ilanı ve taraması (mdns.ts), TCP üzerinden tek istek–tek cevap zarf alışverişi. Taşınan her şey çekirdekte
 * mühürlenmiş zarftır: bu katman içeriği göremez ve güven kararı vermez. macOS'ta kullanılmaz: ham multicast
 * soketleri paketlenmiş uygulamada yerel ağ izni sorulmadan engellenir.
 */
export class MdnsPeerNetwork implements DesktopNetwork {
  private lan?: Mdns;
  /** Gelen istekler (ilk çerçeve süresi, adres başına yuva; envelopeServer.ts). */
  private readonly incoming: EnvelopeServer;
  private port = 0;
  private published?: string;
  private readonly browsers = new Set<string>();
  /** Kendi ilanlarımız taramada da görünür; dönem adları bir süre hatırlanıp süzülür. */
  private readonly ownNames = new Set<string>();

  constructor(private readonly events: PeerNetworkEvents) {
    this.incoming = new EnvelopeServer((envelope) => this.events.onEnvelope(envelope));
  }

  /** Windows ve Linux'ta yerel ağ için uygulama izni yok (güvenlik duvarı ayrıca sorabilir). */
  localNetworkAccess(): LocalNetworkAccess {
    return 'unknown';
  }

  recheck(): void {}

  wake(): void {
    this.lan?.wake();
  }

  async serve(advertisement: DiscoveryAdvertisement): Promise<void> {
    if (!this.incoming.listening) this.port = await this.incoming.listen();
    this.publish(advertisement);
  }

  updateAdvertisement(advertisement: DiscoveryAdvertisement): void {
    if (this.incoming.listening) this.publish(advertisement);
  }

  async stop(): Promise<void> {
    const lan = this.lan;
    this.lan = undefined;
    this.published = undefined;
    this.browsers.clear();
    this.incoming.close();
    await lan?.close();
  }

  browse(id: string): void {
    this.browsers.add(id);
    const lan = this.mdns();
    lan.startBrowsing();
    lan.found().forEach((found) => this.report(id, found));
  }

  stopBrowse(id: string): void {
    this.browsers.delete(id);
    if (this.browsers.size === 0) this.lan?.stopBrowsing();
  }

  exchange(endpoint: PeerEndpoint, envelope: SealedEnvelope): Promise<SealedEnvelope | null> {
    const { host, port } = parseAddress(endpoint.address);
    return new Promise((resolve, reject) => {
      const socket = connect({ host, port });
      // Ağdan çıkmış cihaza bağlanma denemesi beklemeden düşer (aynı ağda bağlantı bir saniyeden kısa sürer)
      const connecting = setTimeout(() => socket.destroy(new Error('Karşı cihaza bağlanılamadı.')), CONNECT_TIMEOUT_MS);
      socket.setTimeout(EXCHANGE_TIMEOUT_MS, () => socket.destroy(new Error('Karşı cihaz cevap vermedi.')));
      socket.once('connect', () => {
        clearTimeout(connecting);
        socket.write(encodeFrame(envelope));
      });
      socket.once('close', () => clearTimeout(connecting));
      readFrame(socket).then(
        (message) => {
          socket.end();
          const reply = message as Reply;
          if (reply?.failed) reject(new Error('Karşı cihaz isteği işleyemedi.'));
          else resolve(reply?.envelope ?? null);
        },
        (error: Error) => {
          socket.destroy();
          reject(error);
        }
      );
    });
  }

  private publish(advertisement: DiscoveryAdvertisement): void {
    const signature = JSON.stringify(advertisement);
    if (signature === this.published) return;
    this.ownNames.add(advertisement.instanceName);
    if (this.ownNames.size > OWN_NAME_MEMORY) {
      this.ownNames.delete(this.ownNames.values().next().value as string);
    }
    this.mdns().publish({ name: advertisement.instanceName, port: this.port, txt: advertisement.txt });
    this.published = signature;
  }

  private report(id: string, found: MdnsFound): void {
    if (this.ownNames.has(found.name)) return;
    this.events.onFound(id, { address: `${found.host}:${found.port}`, txt: found.txt });
  }

  private mdns(): Mdns {
    this.lan ??= new Mdns({
      type: DISCOVERY_SERVICE_TYPE,
      onUp: (found) => this.browsers.forEach((id) => this.report(id, found)),
      onDown: (found) => {
        if (!this.ownNames.has(found.name)) this.browsers.forEach((id) => this.events.onLost?.(id, `${found.host}:${found.port}`));
      },
      onError: (error) => console.error('[mDNS]', error.message),
    });
    return this.lan;
  }
}

function parseAddress(address: string): { host: string; port: number } {
  const match = /^\[?([^\]]+?)\]?:(\d{1,5})$/.exec(address);
  const port = Number(match?.[2]);
  if (!match || !(port > 0 && port < 65536)) {
    throw new Error('Geçersiz cihaz adresi.');
  }
  return { host: match[1], port };
}

