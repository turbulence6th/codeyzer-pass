import type { DeviceIdentity } from '../../core/crypto/DeviceIdentity';
import { sha256 } from '../../core/crypto/primitives';
import { bytesToBase64Url, canonicalJson, utf8ToBytes } from '../../core/encoding';
import type { DevicePublicInfo, RegistryOp } from '../../core/types';

/**
 * Aralık 2026'dan önceki sürümün cihazı (ML-KEM-768 ve ML-DSA-65; KARMA_MUHUR.md 3.14): cihaz listesi işlemlerini o sürüm
 * nasıl imzaladıysa öyle üretir, Node'un WebCrypto'suyla. Bugünkü kod bu boyutları üretmez; geliştiricinin gerçek kasasındaki
 * eski işlemler böyledir (DeviceRegistry › LEGACY_*).
 */
export interface EskiCihaz {
  kimlik: DeviceIdentity;
  /** ML-KEM-768 anahtar çifti: tohum (64 bayt) ve açık anahtar (1184 bayt), base64url (VaultApp'in saklama biçimi). */
  kem: { seed: string; publicKey: string };
  /** O sürümün duyurduğu bilgi: 1184 baytlık ML-KEM ve 1952 baytlık ML-DSA açık anahtarıyla. */
  listedInfo: DevicePublicInfo;
  /** ML-DSA-65 imzası (3309 bayt). */
  imzala(mesaj: Uint8Array): Promise<Uint8Array>;
}

/** TypeScript'in WebCrypto tiplerinde henüz olmayan biçimler. */
interface YeniSubtle {
  generateKey(algorithm: Algorithm, extractable: boolean, usages: string[]): Promise<CryptoKeyPair>;
  importKey(format: string, data: Uint8Array, algorithm: Algorithm, extractable: boolean, usages: string[]): Promise<CryptoKey>;
  exportKey(format: string, key: CryptoKey): Promise<ArrayBuffer & JsonWebKey & { pub?: string }>;
  sign(algorithm: Algorithm, key: CryptoKey, data: Uint8Array): Promise<ArrayBuffer>;
}

const subtle = (): YeniSubtle => globalThis.crypto.subtle as unknown as YeniSubtle;
const ML_KEM_768: Algorithm = { name: 'ML-KEM-768' };
const ML_DSA_65: Algorithm = { name: 'ML-DSA-65' };

export async function eskiCihaz(kimlik: DeviceIdentity): Promise<EskiCihaz> {
  const kemCifti = await subtle().generateKey(ML_KEM_768, true, ['encapsulateBits', 'decapsulateBits']);
  const kem = {
    seed: bytesToBase64Url(new Uint8Array(await subtle().exportKey('raw-seed', kemCifti.privateKey))),
    publicKey: bytesToBase64Url(new Uint8Array(await subtle().exportKey('raw-public', kemCifti.publicKey))),
  };
  const dsa = await subtle().importKey('raw-seed', globalThis.crypto.getRandomValues(new Uint8Array(32)), ML_DSA_65, true, ['sign']);
  const { pub } = await subtle().exportKey('jwk', dsa);
  return {
    kimlik,
    kem,
    listedInfo: { ...kimlik.publicInfo, kemPublicKey: kem.publicKey, dsaPublicKey: pub as string },
    imzala: async (mesaj) => new Uint8Array(await subtle().sign(ML_DSA_65, dsa, mesaj)),
  };
}

/**
 * O sürümün imzaladığı cihaz listesi işlemi: işlem kimliği gövdenin SHA-256'sının ilk 16 baytı, ECDSA gövdeyi, ML-DSA-65
 * ["codeyzer-cihaz-listesi-mldsa-v1", gövde]'yi imzalar. dsa: false, ML-DSA'dan önceki (Kasım 2026 öncesi) klasik işlem.
 */
export async function eskiIslem(
  yapan: EskiCihaz,
  islem: { kind: 'add' | 'remove'; target?: DevicePublicInfo; targetId: string; hlc: string },
  { dsa = true }: { dsa?: boolean } = {}
): Promise<RegistryOp> {
  const govde = {
    v: 1 as const,
    kind: islem.kind,
    actor: yapan.kimlik.publicInfo,
    ...(islem.target && { target: islem.target }),
    targetId: islem.targetId,
    hlc: islem.hlc,
  };
  const baytlar = utf8ToBytes(canonicalJson(govde));
  return {
    ...govde,
    opId: bytesToBase64Url((await sha256(baytlar)).subarray(0, 16)),
    signature: bytesToBase64Url(await yapan.kimlik.sign(baytlar)),
    ...(dsa && {
      dsaSignature: bytesToBase64Url(await yapan.imzala(utf8ToBytes(canonicalJson(['codeyzer-cihaz-listesi-mldsa-v1', govde])))),
    }),
  };
}

/** İmzalanan gövdenin SHA-256'sı (base64url): o sürümün duyurusundaki önceki işlem listesi (dsaPriorOps) için. */
export async function eskiOzet(islem: RegistryOp): Promise<string> {
  const { v, kind, actor, target, targetId, hlc } = islem;
  return bytesToBase64Url(await sha256(utf8ToBytes(canonicalJson({ v, kind, actor, target, targetId, hlc }))));
}
