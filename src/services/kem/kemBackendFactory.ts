import type { KemBackend, KemBackendSource } from '../../core/crypto/kem';
import { getPlatformType, PlatformType } from '../../utils/platformUtil';
import { CapacitorKemBackend } from './CapacitorKemBackend';

/**
 * Platformun kendi KEM'leri, algoritma başına (AGENTS.md 3.14): yalnız iPhone'da, WebKit WebCrypto'da desteklemezken
 * (CryptoKit). Android'in web görünümü ve masaüstünün Electron'u Chromium'dur, WebCrypto'yu kullanır; çekirdek önce onu
 * dener. Algoritma başına tek nesne: denemesi (kemSupported) bir kez yapılır.
 */
export function getPlatformKemBackends(): KemBackendSource | undefined {
  if (getPlatformType() !== PlatformType.IOS) return undefined;
  const backends = new Map<string, KemBackend>();
  return (alg) => {
    let backend = backends.get(alg);
    if (!backend) {
      backend = new CapacitorKemBackend(alg);
      backends.set(alg, backend);
    }
    return backend;
  };
}
