import type { DsaBackend } from '../../core/crypto/dsa';
import { getPlatformType, PlatformType } from '../../utils/platformUtil';
import { CapacitorDsaBackend } from './CapacitorDsaBackend';

/**
 * Platformun kendi ML-DSA-87'si (AGENTS.md 3.14): yalnız iPhone'da, WebKit WebCrypto'da desteklemezken (CryptoKit).
 * Android'in web görünümü ve masaüstünün Electron'u Chromium'dur, WebCrypto'yu kullanır; çekirdek önce onu dener.
 */
export function getPlatformDsaBackend(): DsaBackend | undefined {
  return getPlatformType() === PlatformType.IOS ? new CapacitorDsaBackend() : undefined;
}
