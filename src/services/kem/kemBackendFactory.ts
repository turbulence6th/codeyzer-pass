import type { KemBackend } from '../../core/crypto/kem';
import { getPlatformType, PlatformType } from '../../utils/platformUtil';
import { CapacitorKemBackend } from './CapacitorKemBackend';

/**
 * Platformun kendi ML-KEM-1024'ü (AGENTS.md 3.14): yalnız iPhone'da, WebKit WebCrypto'da desteklemezken (CryptoKit).
 * Android'in web görünümü ve masaüstünün Electron'u Chromium'dur, WebCrypto'yu kullanır; çekirdek önce onu dener.
 */
export function getPlatformKemBackend(): KemBackend | undefined {
  return getPlatformType() === PlatformType.IOS ? new CapacitorKemBackend() : undefined;
}
