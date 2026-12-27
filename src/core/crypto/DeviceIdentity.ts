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
  ALGORITHMS,
  AlgorithmTable,
  KemSpec,
  SignatureSpec,
  byAlg,
  isPriorOpsList,
  specOf,
  validAlgKeys,
} from './algorithms';
import {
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
import { DsaBackend, DsaPrivateKey, dsaPublicKey, dsaSign, dsaVerify, importDsaPrivateKey, webCryptoDsa } from './dsa';
import { base64UrlToBytes, bytesToBase64Url, canonicalJson, concatBytes, utf8ToBytes } from '../encoding';
import { IdentityError } from '../errors';
import type { AlgKey, DevicePlatform, DevicePublicInfo, ExportedDeviceIdentity } from '../types';

const DEVICE_ID_BYTES = 16;
const PUBLIC_KEY_BYTES = 65;
const PLATFORMS: readonly DevicePlatform[] = ['android', 'ios', 'macos', 'windows', 'linux'];
const SELF_CHECK_MESSAGE = utf8ToBytes('codeyzer-identity-self-check-v1');
/** Kuantuma dayanıklı açık anahtarların özetinin bağlamı (eşleştirme QR'ı, güvenlik kodu; AGENTS.md 3.14). */
const KEYS_DIGEST_CONTEXT = 'codeyzer-algoritma-anahtarlari-v1';

interface KemPart {
  spec: KemSpec;
  privateKey: KemPrivateKey;
  publicKey: string;
  backend: KemBackend;
}

interface SignaturePart {
  spec: SignatureSpec;
  privateKey: DsaPrivateKey;
  publicKey: string;
  backend: DsaBackend;
}

/** Kimliğin kuantuma dayanıklı parçaları, algoritma adıyla. */
interface Parts {
  kems: ReadonlyMap<string, KemPart>;
  signers: ReadonlyMap<string, SignaturePart>;
}

/**
 * Cihazın kalıcı kimliği: anahtar anlaşması (ECDH P-256) ve imza (ECDSA P-256) anahtar çiftleri.
 * Özel anahtarlar bellekte dışa aktarılamaz tutulur. create() kalıcı saklama için dışa aktarılmış hali
 * bir kez döndürür; platform katmanı bunu işletim sistemi anahtar deposuyla sararak saklar.
 *
 * Kuantuma dayanıklı anahtarlar algoritma başınadır (AGENTS.md 3.14 › Algoritma çevikliği): çalışma ortamının çalıştırdığı
 * her KEM algoritması için bir anahtar çifti (withKem) ve her imza algoritması için bir anahtar (withSignature). Cihaz
 * kimliğine katılmazlar (kimlik değişseydi eşleşmeler bozulurdu), cihaz listesinde duyurulurlar (listedInfo, algKeys).
 * Anahtarı çalıştıran arka uç (WebCrypto ya da platformunki) da kimlikle taşınır: bu cihazın kapsüllemesi, imzası ve başka
 * cihazların imzalarının doğrulanması onunla yapılır. Bir imza algoritmasının anahtarı olan kimlik o algoritmanın imzalarını
 * doğrular (canVerify); olmayan doğrulamaz. Kimlik bildiği algoritmaların tablosunu da taşır (algorithms): cihaz bilgisinin
 * doğrulanması, cihaz listesi ve zarf bilinen algoritmayı ve boyutlarını ondan sorar.
 */
export class DeviceIdentity {
  /** Bu cihazın kuantuma dayanıklı açık anahtarları, algoritma adına göre sıralı; hiç yoksa yok. */
  readonly algKeys?: AlgKey[];

  private constructor(
    readonly publicInfo: DevicePublicInfo,
    private readonly ecdhPrivateKey: CryptoKey,
    private readonly signingPrivateKey: CryptoKey,
    /** Bu cihazın (bu sürümün) bildiği algoritmalar. */
    readonly algorithms: AlgorithmTable,
    private readonly parts: Parts = { kems: new Map(), signers: new Map() },
    /**
     * Açık anahtarların özeti (keysDigest; 32 bayt): eşleştirme QR'ı bunu taşır. Anahtar eklenirken hesaplanır ki QR'ın
     * içeriği eşzamanlı üretilebilsin. Anahtarı yoksa yok.
     */
    readonly keyDigest?: Uint8Array
  ) {
    const keys = [...parts.kems.values(), ...parts.signers.values()].map(({ spec, publicKey }) => ({ alg: spec.id, key: publicKey }));
    if (keys.length > 0) this.algKeys = keys.sort(byAlg);
  }

  get deviceId(): string {
    return this.publicInfo.deviceId;
  }

  /** Bu cihazın KEM algoritmaları (anahtarı olanlar), adına göre sıralı. */
  get kemAlgorithms(): string[] {
    return Array.from(this.parts.kems.keys()).sort();
  }

  /** Bu cihazın imza algoritmaları (anahtarı olanlar; doğrulayabildikleri), adına göre sıralı. */
  get signatureAlgorithms(): string[] {
    return Array.from(this.parts.signers.keys()).sort();
  }

  /** Bu cihazın imza algoritmalarındaki açık anahtarları, adına göre sıralı. */
  get signatureKeys(): AlgKey[] {
    return (this.algKeys ?? []).filter((entry) => this.parts.signers.has(entry.alg));
  }

  /** Bu cihazın bir algoritmadaki açık anahtarı (base64url); yoksa yok. */
  publicKeyOf(alg: string): string | undefined {
    return (this.parts.kems.get(alg) ?? this.parts.signers.get(alg))?.publicKey;
  }

  /** Bu cihaz bu algoritmanın imzalarını doğrulayabilir mi (çalışma ortamı destekliyor; kendi anahtarı da vardır). */
  canVerify(alg: string): boolean {
    return this.parts.signers.has(alg);
  }

  /** Cihaz listesinde duyurulan bilgi: açık bilgi ve varsa kuantuma dayanıklı açık anahtarlar. */
  get listedInfo(): DevicePublicInfo {
    return this.algKeys ? { ...this.publicInfo, algKeys: this.algKeys } : this.publicInfo;
  }

  static async create(
    name: string,
    platform: DevicePlatform,
    algorithms: AlgorithmTable = ALGORITHMS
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
    return { identity: await DeviceIdentity.restore(exported, algorithms), exported };
  }

  /**
   * Dışa aktarılmış kimliği geri yükler; özel ve açık anahtarların uyuştuğunu doğrular. Saklanan kimlik (deviceId) varsa
   * anahtarlardan türeyenle aynı olmalı (verifyPublicInfo): anahtarları değişmiş cihazın kimliği (anahtar değişimi, 4.1.0'da
   * kapalı; KARMA_MUHUR.md 3.14) geri yüklenmez, cihaz başka bir kimlikle açılmaz. null yok demektir.
   */
  static async restore(exported: ExportedDeviceIdentity, algorithms: AlgorithmTable = ALGORITHMS): Promise<DeviceIdentity> {
    let identity: DeviceIdentity;
    try {
      const publicInfo: DevicePublicInfo = {
        deviceId:
          exported.deviceId ??
          (await DeviceIdentity.computeDeviceId(base64UrlToBytes(exported.ecdhPublicKey), base64UrlToBytes(exported.signingPublicKey))),
        name: exported.name,
        platform: exported.platform,
        ecdhPublicKey: exported.ecdhPublicKey,
        signingPublicKey: exported.signingPublicKey,
      };
      identity = new DeviceIdentity(
        publicInfo,
        await importEcdhPrivateKeyJwk(exported.ecdhPrivateKey),
        await importEcdsaPrivateKeyJwk(exported.signingPrivateKey),
        algorithms
      );
    } catch {
      throw new IdentityError('Cihaz kimliği geri yüklenemedi.');
    }
    if (!(await DeviceIdentity.verifyPublicInfo(identity.publicInfo, algorithms)) || !(await identity.keysMatch())) {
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
      this.algorithms,
      this.parts,
      this.keyDigest
    );
  }

  /**
   * Aynı kimlik, bir KEM algoritmasının anahtar çiftiyle (o algoritmada varsa eskisinin yerine); çiftin uyuştuğu bir
   * kapsüllemeyle doğrulanır.
   */
  async withKem(alg: string, pair: KemKeyPair, backend: KemBackend = webCryptoKem(alg)): Promise<DeviceIdentity> {
    const spec = specOf(this.algorithms, alg);
    if (spec?.kind !== 'kem') throw new IdentityError(`${alg} bu cihazın bildiği bir KEM algoritması değil.`);
    let privateKey: KemPrivateKey;
    try {
      privateKey = await importKemPrivateKey(spec, pair, backend);
      if (!(await kemPairMatches(spec, privateKey, pair.publicKey, backend))) throw new Error('Uyuşmuyor.');
    } catch {
      throw new IdentityError(`${alg} anahtar çifti geçersiz ya da uyuşmuyor.`);
    }
    const kems = new Map(this.parts.kems).set(alg, { spec, privateKey, publicKey: bytesToBase64Url(pair.publicKey), backend });
    return this.withParts({ kems, signers: this.parts.signers });
  }

  /**
   * Aynı kimlik, bir imza algoritmasının anahtarıyla (tohumdan; VaultApp kasa anahtarından türetir, deriveSignatureSeed).
   * Açık anahtar tohumdan çıkar; bir imza atılıp doğrulanarak çalıştığı denenir. Cihaz kimliği değişmez.
   */
  async withSignature(alg: string, seed: Uint8Array, backend: DsaBackend = webCryptoDsa(alg)): Promise<DeviceIdentity> {
    const spec = specOf(this.algorithms, alg);
    if (spec?.kind !== 'sig') throw new IdentityError(`${alg} bu cihazın bildiği bir imza algoritması değil.`);
    let part: SignaturePart;
    try {
      const publicKey = await dsaPublicKey(spec, seed, backend);
      const privateKey = await importDsaPrivateKey(spec, seed, publicKey, backend);
      const signature = await dsaSign(spec, privateKey, SELF_CHECK_MESSAGE);
      if (!(await dsaVerify(spec, publicKey, signature, SELF_CHECK_MESSAGE, backend))) throw new Error('Uyuşmuyor.');
      part = { spec, privateKey, publicKey: bytesToBase64Url(publicKey), backend };
    } catch {
      throw new IdentityError(`${alg} anahtarı geçersiz ya da çalıştırılamıyor.`);
    }
    return this.withParts({ kems: this.parts.kems, signers: new Map(this.parts.signers).set(alg, part) });
  }

  private async withParts(parts: Parts): Promise<DeviceIdentity> {
    const unhashed = new DeviceIdentity(this.publicInfo, this.ecdhPrivateKey, this.signingPrivateKey, this.algorithms, parts);
    const digest = await DeviceIdentity.keysDigest(unhashed.algKeys);
    return new DeviceIdentity(this.publicInfo, this.ecdhPrivateKey, this.signingPrivateKey, this.algorithms, parts, digest);
  }

  async sign(data: Uint8Array): Promise<Uint8Array> {
    return sign(this.signingPrivateKey, data);
  }

  /** Bir imza algoritmasıyla imza; bu cihazın o algoritmada anahtarı yoksa hata. */
  async signWith(alg: string, message: Uint8Array): Promise<Uint8Array> {
    const part = this.parts.signers.get(alg);
    if (!part) throw new IdentityError(`Bu cihazın ${alg} anahtarı yok.`);
    return dsaSign(part.spec, part.privateKey, message);
  }

  /**
   * Başka bir cihazın imzasını bu cihazın o algoritmadaki arka ucuyla doğrular. Doğrulayamayan cihazda (canVerify değil),
   * bozuk anahtarda ya da yanlış boyutta hayır; doğrulayıcının kendi hatası DsaUnavailableError'dır (dsaVerify).
   */
  async verifyWith(alg: string, publicKey: string, signature: Uint8Array, message: Uint8Array): Promise<boolean> {
    const part = this.parts.signers.get(alg);
    if (!part) return false;
    let key: Uint8Array;
    try {
      key = base64UrlToBytes(publicKey);
    } catch {
      return false;
    }
    return dsaVerify(part.spec, key, signature, message, part.backend);
  }

  async deriveSharedSecret(peerEcdhPublicKey: string): Promise<Uint8Array> {
    const peerKey = await importEcdhPublicKey(base64UrlToBytes(peerEcdhPublicKey));
    return deriveSharedSecret(this.ecdhPrivateKey, peerKey);
  }

  /** Karma mühürde gönderenin payı: alıcının bu algoritmadaki anahtarına bu cihazın arka ucuyla yeni bir sır kapsüller. */
  async encapsulateTo(alg: string, recipientPublicKey: Uint8Array): Promise<KemEncapsulation> {
    const part = this.parts.kems.get(alg);
    if (!part) throw new IdentityError(`Bu cihazın ${alg} anahtarı yok.`);
    return kemEncapsulate(part.spec, recipientPublicKey, part.backend);
  }

  /** Karma mühürde alıcının payı: bu cihazın o algoritmadaki anahtarına kapsüllenmiş sırrı açar. */
  async decapsulate(alg: string, ciphertext: Uint8Array): Promise<Uint8Array> {
    const part = this.parts.kems.get(alg);
    if (!part) throw new IdentityError(`Bu cihazın ${alg} anahtarı yok.`);
    return kemDecapsulate(part.spec, part.privateKey, ciphertext);
  }

  /**
   * Kuantuma dayanıklı açık anahtarların özeti: SHA-256(UTF-8 JSON ["codeyzer-algoritma-anahtarlari-v1", algKeys]), 32 bayt.
   * Liste olduğu gibi girer: bilinmeyen algoritmaların öğeleri ve öğelerin bilinmeyen alanları dahil (canonicalJson nesne
   * anahtarlarını sıralar). Liste yoksa ya da boşsa yok. Eşleştirme QR'ı QR sahibininkini taşır, güvenlik koduna iki
   * tarafınki girer (AGENTS.md 3.14).
   */
  static async keysDigest(algKeys: readonly unknown[] | undefined): Promise<Uint8Array | undefined> {
    if (!Array.isArray(algKeys) || algKeys.length === 0) return undefined;
    return sha256(utf8ToBytes(canonicalJson([KEYS_DIGEST_CONTEXT, algKeys])));
  }

  static async computeDeviceId(ecdhPublicKey: Uint8Array, signingPublicKey: Uint8Array): Promise<string> {
    const digest = await sha256(concatBytes(ecdhPublicKey, signingPublicKey));
    return bytesToBase64Url(digest.subarray(0, DEVICE_ID_BYTES));
  }

  /**
   * Bilginin biçimini, anahtarların eğri üzerinde olduğunu ve cihaz kimliğinin anahtarlara bağlılığını doğrular. Kuantuma
   * dayanıklı anahtarlar ve önceki işlem listesi algoritma listesi biçiminde olmalı (algorithms.ts); verilen tablonun bildiği
   * algoritmaların anahtarları tam boyunda (içe alınmaz: kullanılırken alınır), bilinmeyenlerinki serbest. Bilinmeyen alanlar
   * denetlenmez.
   */
  static async verifyPublicInfo(info: DevicePublicInfo, algorithms: AlgorithmTable = ALGORITHMS): Promise<boolean> {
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
      if (info.algKeys !== undefined && !validAlgKeys(info.algKeys, algorithms)) return false;
      if (info.priorOps !== undefined && !isPriorOpsList(info.priorOps)) return false;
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
