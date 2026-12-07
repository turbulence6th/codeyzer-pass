import {
  deriveSharedSecret,
  exportPrivateKeyJwk,
  exportPublicKey,
  generateEcdhKeyPair,
  generateEcdsaKeyPair,
  importEcdhPrivateKeyJwk,
  importEcdhPublicKey,
  importEcdsaPrivateKeyJwk,
  importEcdsaPublicKey,
  sha256,
  sign,
  verify,
} from './primitives';
import {
  KEM_PUBLIC_KEY_BYTES,
  KemBackend,
  KemEncapsulation,
  KemKeyPair,
  KemPrivateKey,
  importKemPrivateKey,
  kemDecapsulate,
  kemEncapsulate,
  kemPairMatches,
  webCryptoKem,
} from './kem';
import {
  DSA_PUBLIC_KEY_BYTES,
  DsaBackend,
  DsaPrivateKey,
  dsaPublicKey,
  dsaSign,
  dsaVerify,
  importDsaPrivateKey,
  webCryptoDsa,
} from './dsa';
import { base64UrlToBytes, bytesToBase64Url, canonicalJson, concatBytes, utf8ToBytes } from '../encoding';
import { IdentityError } from '../errors';
import type { DevicePlatform, DevicePublicInfo, ExportedDeviceIdentity } from '../types';

const DEVICE_ID_BYTES = 16;
const PUBLIC_KEY_BYTES = 65;
const PLATFORMS: readonly DevicePlatform[] = ['android', 'ios', 'macos', 'windows', 'linux'];
const SELF_CHECK_MESSAGE = utf8ToBytes('codeyzer-identity-self-check-v1');
/** Duyurudaki önceki işlem özeti: SHA-256, base64url (43 karakter). Liste için üst sınır. */
const PRIOR_OP_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const MAX_PRIOR_OPS = 4096;
/** Kuantuma dayanıklı açık anahtarların özetinin bağlamı (eşleştirme QR'ı, güvenlik kodu; AGENTS.md 3.14). */
const QUANTUM_KEYS_CONTEXT = 'codeyzer-kuantum-anahtarlari-v1';

interface KemPart {
  privateKey: KemPrivateKey;
  publicKey: string;
  backend: KemBackend;
}

interface DsaPart {
  privateKey: DsaPrivateKey;
  publicKey: string;
  backend: DsaBackend;
}

/**
 * Cihazın kalıcı kimliği: anahtar anlaşması (ECDH P-256) ve imza (ECDSA P-256) anahtar çiftleri.
 * Özel anahtarlar bellekte dışa aktarılamaz tutulur. create() kalıcı saklama için dışa aktarılmış hali
 * bir kez döndürür; platform katmanı bunu işletim sistemi anahtar deposuyla sararak saklar.
 * Çalışma ortamı destekliyorsa bir de ML-KEM-1024 anahtar çifti taşır (withKem, AGENTS.md 3.14): cihaz kimliğine
 * katılmaz (kimlik değişseydi eşleşmeler bozulurdu), cihaz listesinde duyurulur (listedInfo). Anahtarı çalıştıran arka
 * uç (WebCrypto ya da platformunki) da kimlikle taşınır: bu cihazın mühürlerindeki kapsülleme de onunla yapılır.
 * ML-DSA-87 anahtarı da öyle (withDsa): kimliğe katılmaz, duyurulur; varsa cihazın her cihaz listesi işlemi ve zarfı onunla
 * da imzalanır. ML-DSA anahtarı olan kimlik başkalarının ML-DSA imzalarını da doğrular (canVerifyDsa): çalışma ortamı
 * desteklemiyorsa ikisi de yoktur, cihaz klasik imzayla sürer.
 */
export class DeviceIdentity {
  private constructor(
    readonly publicInfo: DevicePublicInfo,
    private readonly ecdhPrivateKey: CryptoKey,
    private readonly signingPrivateKey: CryptoKey,
    private readonly kem?: KemPart,
    private readonly dsa?: DsaPart,
    /**
     * ML-KEM ve ML-DSA açık anahtarlarının özeti (quantumKeysDigest; 32 bayt): eşleştirme QR'ı bunu taşır. Anahtar
     * eklenirken hesaplanır ki QR'ın içeriği eşzamanlı üretilebilsin. Anahtarı yoksa yok.
     */
    readonly quantumKeyDigest?: Uint8Array
  ) {}

  get deviceId(): string {
    return this.publicInfo.deviceId;
  }

  /** ML-KEM-1024 açık anahtarı (base64url); çalışma ortamı desteklemiyorsa yok. */
  get kemPublicKey(): string | undefined {
    return this.kem?.publicKey;
  }

  /** ML-DSA-87 açık anahtarı (base64url); çalışma ortamı desteklemiyorsa yok. */
  get dsaPublicKey(): string | undefined {
    return this.dsa?.publicKey;
  }

  /** Bu cihaz ML-DSA imzalarını doğrulayabilir mi (çalışma ortamı destekliyor; kendi anahtarı da vardır). */
  get canVerifyDsa(): boolean {
    return this.dsa !== undefined;
  }

  /** Cihaz listesinde duyurulan bilgi: açık bilgi ve varsa ML-KEM ve ML-DSA açık anahtarları. */
  get listedInfo(): DevicePublicInfo {
    return {
      ...this.publicInfo,
      ...(this.kem && { kemPublicKey: this.kem.publicKey }),
      ...(this.dsa && { dsaPublicKey: this.dsa.publicKey }),
    };
  }

  static async create(
    name: string,
    platform: DevicePlatform
  ): Promise<{ identity: DeviceIdentity; exported: ExportedDeviceIdentity }> {
    const ecdh = await generateEcdhKeyPair();
    const signing = await generateEcdsaKeyPair();
    const exported: ExportedDeviceIdentity = {
      v: 1,
      name,
      platform,
      ecdhPublicKey: bytesToBase64Url(await exportPublicKey(ecdh.publicKey)),
      ecdhPrivateKey: await exportPrivateKeyJwk(ecdh.privateKey),
      signingPublicKey: bytesToBase64Url(await exportPublicKey(signing.publicKey)),
      signingPrivateKey: await exportPrivateKeyJwk(signing.privateKey),
    };
    return { identity: await DeviceIdentity.restore(exported), exported };
  }

  /** Dışa aktarılmış kimliği geri yükler; özel ve açık anahtarların uyuştuğunu doğrular. */
  static async restore(exported: ExportedDeviceIdentity): Promise<DeviceIdentity> {
    let identity: DeviceIdentity;
    try {
      const publicInfo: DevicePublicInfo = {
        deviceId: await DeviceIdentity.computeDeviceId(
          base64UrlToBytes(exported.ecdhPublicKey),
          base64UrlToBytes(exported.signingPublicKey)
        ),
        name: exported.name,
        platform: exported.platform,
        ecdhPublicKey: exported.ecdhPublicKey,
        signingPublicKey: exported.signingPublicKey,
      };
      identity = new DeviceIdentity(
        publicInfo,
        await importEcdhPrivateKeyJwk(exported.ecdhPrivateKey),
        await importEcdsaPrivateKeyJwk(exported.signingPrivateKey)
      );
    } catch {
      throw new IdentityError('Cihaz kimliği geri yüklenemedi.');
    }
    if (!(await DeviceIdentity.verifyPublicInfo(identity.publicInfo)) || !(await identity.keysMatch())) {
      throw new IdentityError('Cihaz kimliğinin özel ve açık anahtarları uyuşmuyor.');
    }
    return identity;
  }

  /** Aynı anahtarlar, yeni ad. Ad kimliğin parçası değildir: cihaz kimliği açık anahtarlardan türer. */
  withName(name: string): DeviceIdentity {
    return new DeviceIdentity(
      { ...this.publicInfo, name },
      this.ecdhPrivateKey,
      this.signingPrivateKey,
      this.kem,
      this.dsa,
      this.quantumKeyDigest
    );
  }

  /** Aynı kimlik, ML-KEM-1024 anahtar çiftiyle; çiftin uyuştuğu bir kapsülleme ile doğrulanır. */
  async withKem(pair: KemKeyPair, backend: KemBackend = webCryptoKem): Promise<DeviceIdentity> {
    let privateKey: KemPrivateKey;
    try {
      privateKey = await importKemPrivateKey(pair, backend);
      if (!(await kemPairMatches(privateKey, pair.publicKey, backend))) throw new Error('Uyuşmuyor.');
    } catch {
      throw new IdentityError('ML-KEM anahtar çifti geçersiz ya da uyuşmuyor.');
    }
    const kem: KemPart = { privateKey, publicKey: bytesToBase64Url(pair.publicKey), backend };
    const digest = await DeviceIdentity.quantumKeysDigest(kem.publicKey, this.dsa?.publicKey);
    return new DeviceIdentity(this.publicInfo, this.ecdhPrivateKey, this.signingPrivateKey, kem, this.dsa, digest);
  }

  /**
   * Aynı kimlik, ML-DSA-87 anahtarıyla (32 baytlık tohumdan; VaultApp kasa anahtarından türetir, deriveDsaSeed). Açık
   * anahtar tohumdan çıkar; bir imza atılıp doğrulanarak çalıştığı denenir. Cihaz kimliği değişmez.
   */
  async withDsa(seed: Uint8Array, backend: DsaBackend = webCryptoDsa): Promise<DeviceIdentity> {
    let dsa: DsaPart;
    try {
      const publicKey = await dsaPublicKey(seed, backend);
      const privateKey = await importDsaPrivateKey(seed, publicKey, backend);
      const signature = await dsaSign(privateKey, SELF_CHECK_MESSAGE);
      if (!(await dsaVerify(publicKey, signature, SELF_CHECK_MESSAGE, backend))) throw new Error('Uyuşmuyor.');
      dsa = { privateKey, publicKey: bytesToBase64Url(publicKey), backend };
    } catch {
      throw new IdentityError('ML-DSA anahtarı geçersiz ya da çalıştırılamıyor.');
    }
    const digest = await DeviceIdentity.quantumKeysDigest(this.kem?.publicKey, dsa.publicKey);
    return new DeviceIdentity(this.publicInfo, this.ecdhPrivateKey, this.signingPrivateKey, this.kem, dsa, digest);
  }

  async sign(data: Uint8Array): Promise<Uint8Array> {
    return sign(this.signingPrivateKey, data);
  }

  /** ML-DSA-87 imzası (4627 bayt); bu cihazın ML-DSA anahtarı yoksa hata. */
  async signDsa(message: Uint8Array): Promise<Uint8Array> {
    if (!this.dsa) throw new IdentityError('Bu cihazın ML-DSA anahtarı yok.');
    return dsaSign(this.dsa.privateKey, message);
  }

  /**
   * Başka bir cihazın ML-DSA-87 imzasını bu cihazın arka ucuyla doğrular. Doğrulayamayan cihazda (canVerifyDsa değil),
   * bozuk anahtarda ya da yanlış boyutta hayır.
   */
  async verifyDsa(publicKey: string, signature: Uint8Array, message: Uint8Array): Promise<boolean> {
    if (!this.dsa) return false;
    let key: Uint8Array;
    try {
      key = base64UrlToBytes(publicKey);
    } catch {
      return false;
    }
    return dsaVerify(key, signature, message, this.dsa.backend);
  }

  async deriveSharedSecret(peerEcdhPublicKey: string): Promise<Uint8Array> {
    const peerKey = await importEcdhPublicKey(base64UrlToBytes(peerEcdhPublicKey));
    return deriveSharedSecret(this.ecdhPrivateKey, peerKey);
  }

  /** Karma mühürde gönderenin payı: alıcının ML-KEM anahtarına bu cihazın arka ucuyla yeni bir sır kapsüller. */
  async encapsulateTo(recipientKemPublicKey: Uint8Array): Promise<KemEncapsulation> {
    if (!this.kem) throw new IdentityError('Bu cihazın ML-KEM anahtarı yok.');
    return kemEncapsulate(recipientKemPublicKey, this.kem.backend);
  }

  /** Karma mühürde alıcının payı: bu cihazın ML-KEM anahtarına kapsüllenmiş sırrı açar. */
  async decapsulate(ciphertext: Uint8Array): Promise<Uint8Array> {
    if (!this.kem) throw new IdentityError('Bu cihazın ML-KEM anahtarı yok.');
    return kemDecapsulate(this.kem.privateKey, ciphertext);
  }

  /**
   * ML-KEM ve ML-DSA açık anahtarlarının (base64url) özeti: SHA-256(UTF-8 JSON [bağlam, ML-KEM anahtarı ya da "", ML-DSA
   * anahtarı ya da ""]), 32 bayt. İkisi de yoksa yok. Eşleştirme QR'ı QR sahibininkini taşır, güvenlik koduna iki tarafınki
   * girer (AGENTS.md 3.14).
   */
  static async quantumKeysDigest(kemPublicKey?: string, dsaPublicKey?: string): Promise<Uint8Array | undefined> {
    if (kemPublicKey === undefined && dsaPublicKey === undefined) return undefined;
    return sha256(utf8ToBytes(canonicalJson([QUANTUM_KEYS_CONTEXT, kemPublicKey ?? '', dsaPublicKey ?? ''])));
  }

  static async computeDeviceId(ecdhPublicKey: Uint8Array, signingPublicKey: Uint8Array): Promise<string> {
    const digest = await sha256(concatBytes(ecdhPublicKey, signingPublicKey));
    return bytesToBase64Url(digest.subarray(0, DEVICE_ID_BYTES));
  }

  /** Bilginin biçimini, anahtarların eğri üzerinde olduğunu ve cihaz kimliğinin anahtarlara bağlılığını doğrular. */
  static async verifyPublicInfo(info: DevicePublicInfo): Promise<boolean> {
    try {
      if (
        !info ||
        typeof info.deviceId !== 'string' ||
        typeof info.name !== 'string' ||
        !PLATFORMS.includes(info.platform)
      ) {
        return false;
      }
      const ecdhKey = base64UrlToBytes(info.ecdhPublicKey);
      const signingKey = base64UrlToBytes(info.signingPublicKey);
      if (ecdhKey.length !== PUBLIC_KEY_BYTES || signingKey.length !== PUBLIC_KEY_BYTES) {
        return false;
      }
      // ML-KEM anahtarı sadece boyutundan denetlenir: bu çalışma ortamı ML-KEM'i bilmeyebilir (mühürlerken içe alınır)
      if (
        info.kemPublicKey !== undefined &&
        (typeof info.kemPublicKey !== 'string' || base64UrlToBytes(info.kemPublicKey).length !== KEM_PUBLIC_KEY_BYTES)
      ) {
        return false;
      }
      // ML-DSA anahtarı da (doğrularken içe alınır) ve duyurunun önceki işlem listesi
      if (
        info.dsaPublicKey !== undefined &&
        (typeof info.dsaPublicKey !== 'string' || base64UrlToBytes(info.dsaPublicKey).length !== DSA_PUBLIC_KEY_BYTES)
      ) {
        return false;
      }
      if (
        info.dsaPriorOps !== undefined &&
        (!Array.isArray(info.dsaPriorOps) ||
          info.dsaPriorOps.length > MAX_PRIOR_OPS ||
          !info.dsaPriorOps.every((digest) => typeof digest === 'string' && PRIOR_OP_PATTERN.test(digest)))
      ) {
        return false;
      }
      await importEcdhPublicKey(ecdhKey);
      await importEcdsaPublicKey(signingKey);
      return info.deviceId === (await DeviceIdentity.computeDeviceId(ecdhKey, signingKey));
    } catch {
      return false;
    }
  }

  static async verifySignature(info: DevicePublicInfo, signature: Uint8Array, data: Uint8Array): Promise<boolean> {
    try {
      const key = await importEcdsaPublicKey(base64UrlToBytes(info.signingPublicKey));
      return await verify(key, signature, data);
    } catch {
      return false;
    }
  }

  private async keysMatch(): Promise<boolean> {
    const signature = await this.sign(SELF_CHECK_MESSAGE);
    if (!(await DeviceIdentity.verifySignature(this.publicInfo, signature, SELF_CHECK_MESSAGE))) {
      return false;
    }
    // Geçici bir anahtarla iki yönlü ECDH: ancak açık anahtar bu özel anahtara aitse sonuçlar eşit olur
    const probe = await generateEcdhKeyPair();
    const fromProbe = await deriveSharedSecret(
      probe.privateKey,
      await importEcdhPublicKey(base64UrlToBytes(this.publicInfo.ecdhPublicKey))
    );
    const fromSelf = await deriveSharedSecret(this.ecdhPrivateKey, probe.publicKey);
    return bytesToBase64Url(fromProbe) === bytesToBase64Url(fromSelf);
  }
}
