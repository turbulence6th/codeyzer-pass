import { base64UrlToBytes, bytesToBase64Url, deriveDiscoveryKey, derivePostKey } from '../core';
import type { DeviceIdentity, DevicePublicInfo } from '../core';

/** Bir eşle kasa kilitliyken de konuşmak için gerekenler: açık bilgisi, keşif ve posta anahtarları. */
export interface PeerSecret {
  info: DevicePublicInfo;
  discovery: Uint8Array;
  post: Uint8Array;
}

/**
 * Ağ sırları: kasa açıkken cihaz anahtarlarından türetilir, kullanıcı doğrulaması istemeyen depoda saklanır
 * (SecretStore.saveBackground). Kasa kilitliyken ilan, eş tanıma ve mektup alışverişi bunlarla yapılır; hiçbir mektubu
 * açmaya ya da kayıt şifrelemeye yetmez.
 */
export interface NetworkSecrets {
  self: string;
  peers: PeerSecret[];
}

interface StoredSecrets {
  v: 1;
  self: string;
  peers: Array<{ info: DevicePublicInfo; discovery: string; post: string }>;
}

export const emptySecrets = (self: string): NetworkSecrets => ({ self, peers: [] });

export async function deriveNetworkSecrets(identity: DeviceIdentity, peers: DevicePublicInfo[]): Promise<NetworkSecrets> {
  return {
    self: identity.deviceId,
    peers: await Promise.all(
      peers.map(async (info) => ({
        info,
        discovery: await deriveDiscoveryKey(identity, info),
        post: await derivePostKey(identity, info),
      }))
    ),
  };
}

export function serializeSecrets(secrets: NetworkSecrets): string {
  const stored: StoredSecrets = {
    v: 1,
    self: secrets.self,
    peers: secrets.peers.map(({ info, discovery, post }) => ({
      info,
      discovery: bytesToBase64Url(discovery),
      post: bytesToBase64Url(post),
    })),
  };
  return JSON.stringify(stored);
}

/** Okunamayan ya da başka cihaza ait kayıt yok sayılır: kasa açılınca yeniden türetilir. */
export function parseSecrets(raw: string | null, self: string): NetworkSecrets | undefined {
  if (!raw) return undefined;
  try {
    const stored = JSON.parse(raw) as StoredSecrets;
    if (stored?.v !== 1 || stored.self !== self || !Array.isArray(stored.peers)) return undefined;
    return {
      self,
      peers: stored.peers.map(({ info, discovery, post }) => ({
        info,
        discovery: base64UrlToBytes(discovery),
        post: base64UrlToBytes(post),
      })),
    };
  } catch {
    return undefined;
  }
}
