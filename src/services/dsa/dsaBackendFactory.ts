import type { DsaBackend, DsaBackendSource } from '../../core/crypto/dsa';
import { getPlatformType, PlatformType } from '../../utils/platformUtil';
import { CapacitorDsaBackend } from './CapacitorDsaBackend';

/**
 * Platformun kendi imza algoritmaları, algoritma başına (AGENTS.md 3.14): yalnız iPhone'da, WebKit WebCrypto'da
 * desteklemezken (CryptoKit). Android'in web görünümü ve masaüstünün Electron'u Chromium'dur, WebCrypto'yu kullanır; çekirdek
 * önce onu dener. Algoritma başına tek nesne: denemesi (dsaSupported) bir kez yapılır.
 */
export function getPlatformDsaBackends(): DsaBackendSource | undefined {
  if (getPlatformType() !== PlatformType.IOS) return undefined;
  const backends = new Map<string, DsaBackend>();
  return (alg) => {
    let backend = backends.get(alg);
    if (!backend) {
      backend = new CapacitorDsaBackend(alg);
      backends.set(alg, backend);
    }
    return backend;
  };
}
