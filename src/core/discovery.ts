import { DeviceIdentity } from './crypto/DeviceIdentity';
import { hkdfSha256, hmacSha256, randomBytes } from './crypto/primitives';
import { bytesToBase64Url, canonicalJson, utf8ToBytes } from './encoding';
import type { DevicePublicInfo } from './types';

/** mDNS/Bonjour servis türü (iOS'ta Info.plist NSBonjourServices ile aynı olmalı). */
export const DISCOVERY_SERVICE_TYPE = '_codeyzer._tcp';
export const DISCOVERY_EPOCH_MS = 10 * 60 * 1000;

const CONTEXT = 'codeyzer-discovery-v1';
const TAG_BYTES = 8;
const TAG_LENGTH = 11;
const TAGS_PER_ENTRY = 20;
const TAG_GROUP = 4;
const MAX_TAGS = 64;
const INSTANCE_NAME_BYTES = 9;

export interface DiscoveryAdvertisement {
  /** Her dönem değişen rastgele görünümlü örnek adı (cihaz adı yayınlanmaz). */
  instanceName: string;
  /** mDNS TXT kaydı: v=1 ve etiket grupları (t0, t1, ...). */
  txt: Record<string, string>;
}

/** Keşifte tanınan eş: açık bilgisi ve ortak keşif anahtarı. Kasa kilitliyken anahtar ağ sırlarından gelir. */
export interface DiscoveryPeer {
  info: DevicePublicInfo;
  key: Uint8Array;
}

export interface PeerDiscoveryOptions {
  now?: () => number;
  epochMs?: number;
}

/**
 * mDNS/Bonjour için gizliliği koruyan keşif.
 * İlanda cihaz kimliği, adı, açık anahtarı veya kalıcı bir tanımlayıcı yoktur. Eşleşmiş her cihaz çifti
 * ECDH ile ortak bir keşif anahtarı türetir; ilan, her eş için o döneme ait kısa bir HMAC etiketi taşır.
 * - Yabancılar etiketleri rastgele veriden ayırt edemez ve dönemler arasında ilişkilendiremez.
 * - Sahte etiketler eş sayısını gizler; örnek adı her dönem değişir.
 * - Keşif yalnızca adres ipucudur: bağlantının kendisi zarf katmanında doğrulanır. Sahte veya tekrar
 *   yayınlanan bir ilan en fazla boşa bir bağlantı denemesine yol açar.
 */
export class PeerDiscovery {
  private readonly instanceSecret = randomBytes(32);
  private readonly now: () => number;
  private readonly epochMs: number;

  constructor(
    private readonly peers: () => DiscoveryPeer[] | Promise<DiscoveryPeer[]>,
    options: PeerDiscoveryOptions = {}
  ) {
    this.now = options.now ?? Date.now;
    this.epochMs = options.epochMs ?? DISCOVERY_EPOCH_MS;
  }

  /** Anahtarları cihaz kimliğinden türeterek çalışan keşif (anahtarlar eş başına bir kez türetilir). */
  static forIdentity(
    identity: DeviceIdentity,
    peers: () => DevicePublicInfo[],
    options: PeerDiscoveryOptions = {}
  ): PeerDiscovery {
    const keys = new Map<string, Promise<Uint8Array>>();
    const keyFor = (info: DevicePublicInfo): Promise<Uint8Array> => {
      let key = keys.get(info.deviceId);
      if (!key) {
        key = deriveDiscoveryKey(identity, info);
        keys.set(info.deviceId, key);
      }
      return key;
    };
    return new PeerDiscovery(() => Promise.all(peers().map(async (info) => ({ info, key: await keyFor(info) }))), options);
  }

  /**
   * Aynı dönemde aynı eşlerle hep aynı ilan: ağ katmanları aynı ilanı yeniden yayınlamaz (Android'de yayın NSD kaydını
   * silip yeniden yapmaktır, eşler bunu kaybolup bulunma diye duyar). Sahte etiketler dönemden ve gerçek etiketlerden
   * türer: eş listesi değişince hepsi değişir, hangi etiketin gerçek olduğu anlaşılmaz. Etiketlerin hepsi rastgele
   * görünür; karıştırmak yerine sıralamak gerçek olanları ele vermez.
   */
  async advertisement(): Promise<DiscoveryAdvertisement> {
    const epoch = this.currentEpoch();
    const tags = await Promise.all((await this.peers()).map((peer) => tagFor(peer.key, epoch)));
    const real = tags.slice().sort().join('');
    for (let index = 0; tags.length === 0 || tags.length % TAG_GROUP !== 0; index++) {
      const pad = await hmacSha256(this.instanceSecret, utf8ToBytes(canonicalJson([CONTEXT, 'pad', epoch, real, index])));
      tags.push(bytesToBase64Url(pad.subarray(0, TAG_BYTES)));
    }
    tags.sort();

    const txt: Record<string, string> = { v: '1' };
    for (let group = 0; group * TAGS_PER_ENTRY < tags.length; group++) {
      txt[`t${group}`] = tags.slice(group * TAGS_PER_ENTRY, (group + 1) * TAGS_PER_ENTRY).join('');
    }
    const instance = await hmacSha256(this.instanceSecret, utf8ToBytes(canonicalJson([CONTEXT, 'instance', epoch])));
    return { instanceName: bytesToBase64Url(instance.subarray(0, INSTANCE_NAME_BYTES)), txt };
  }

  /** İlanın hangi güvenilir eşe ait olduğunu bulur; tanınmayan veya bozuk ilanlarda undefined döner. */
  async identify(txt: Record<string, string>): Promise<DevicePublicInfo | undefined> {
    const advertised = parseTags(txt);
    if (advertised.size === 0) return undefined;
    const epoch = this.currentEpoch();
    for (const peer of await this.peers()) {
      // Saat kaymasına karşı komşu dönemler de kabul edilir
      for (const candidate of [epoch, epoch - 1, epoch + 1]) {
        if (advertised.has(await tagFor(peer.key, candidate))) return peer.info;
      }
    }
    return undefined;
  }

  private currentEpoch(): number {
    return Math.floor(this.now() / this.epochMs);
  }
}

/** Eşleşmiş iki cihazın ortak keşif anahtarı; iki taraf da aynı anahtarı türetir. */
export async function deriveDiscoveryKey(self: DeviceIdentity, peer: DevicePublicInfo): Promise<Uint8Array> {
  const shared = await self.deriveSharedSecret(peer.ecdhPublicKey);
  const ids = [self.deviceId, peer.deviceId].sort();
  return hkdfSha256(shared, new Uint8Array(0), utf8ToBytes(canonicalJson([CONTEXT, 'key', ...ids])), 32);
}

async function tagFor(key: Uint8Array, epoch: number): Promise<string> {
  const mac = await hmacSha256(key, utf8ToBytes(canonicalJson([CONTEXT, 'tag', epoch])));
  return bytesToBase64Url(mac.subarray(0, TAG_BYTES));
}

function parseTags(txt: Record<string, string>): Set<string> {
  const tags = new Set<string>();
  if (!txt || typeof txt !== 'object' || txt.v !== '1') return tags;
  for (const [key, value] of Object.entries(txt)) {
    if (!/^t\d{1,2}$/.test(key) || typeof value !== 'string' || value.length % TAG_LENGTH !== 0) continue;
    for (let i = 0; i < value.length && tags.size < MAX_TAGS; i += TAG_LENGTH) {
      tags.add(value.slice(i, i + TAG_LENGTH));
    }
  }
  return tags;
}
