import type { ParolaData, ParolaMetadata } from '../types/Parola';

/** Çekirdeği kullanan platformlar. Chrome eklentisi masaüstü uygulamasına native messaging ile bağlanır. */
export type DevicePlatform = 'android' | 'ios' | 'macos' | 'windows' | 'linux';

/** Bir cihazın paylaşılabilir (gizli olmayan) kimlik bilgisi. QR ile ve imzalı işlemlerle dağıtılır. */
export interface DevicePublicInfo {
  /** Açık anahtarların SHA-256 özetinden türetilir; anahtarlar değişmeden değiştirilemez. */
  deviceId: string;
  name: string;
  platform: DevicePlatform;
  /** ECDH P-256 açık anahtarı (ham, base64url). */
  ecdhPublicKey: string;
  /** ECDSA P-256 açık anahtarı (ham, base64url). */
  signingPublicKey: string;
  /**
   * ML-KEM-1024 açık anahtarı (ham, 1568 bayt, base64url; AGENTS.md 3.14): varsa mektuplar karma mühürle gider.
   * Cihaz kendi imzaladığı ekleme işlemiyle duyurur; cihaz kimliğine katılmaz, eşleştirmede ve zarfın gönderen
   * bilgisinde yoktur.
   */
  kemPublicKey?: string;
  /**
   * ML-DSA-87 açık anahtarı (ham, 2592 bayt, base64url; AGENTS.md 3.14): biliniyorsa cihazın her cihaz listesi işlemi ve
   * mektubu bu anahtarla da imzalı olmalı. Cihaz kendi duyurusunda verir, duyuru bu anahtarla da imzalıdır (sahip olduğunun
   * kanıtı); cihaz kimliğine katılmaz, eşleştirmede ve zarfın gönderen bilgisinde yoktur. Doğrulayan cihazda listede ilk
   * kanıtlı duyurudaki anahtardır: kaldırılamaz, değiştirilemez. Aralık 2026'dan önceki cihaz listesi işlemlerinde iki
   * anahtar da eski boyuttadır (ML-KEM-768, ML-DSA-65): liste onları yokmuş gibi okur (DeviceRegistry › LEGACY_*).
   */
  dsaPublicKey?: string;
  /**
   * Sadece cihazın kendi duyurusunda: ML-DSA'dan önce yalnız klasik anahtarla imzaladığı cihaz listesi işlemlerinin
   * özetleri (imzalanan gövdenin SHA-256'sı, base64url). Anahtarı bilinen cihazın ML-DSA imzası olmayan işlemi ancak bu
   * listedeyse geçerlidir: duyurudan önceye tarihlenen uydurma işlem listede yoktur.
   */
  dsaPriorOps?: string[];
}

/**
 * Cihaz kimliğinin dışa aktarılmış hali. Özel anahtarları içerir:
 * platform katmanı bunu işletim sistemi anahtar deposuyla (Keychain, Keystore, safeStorage) sararak saklar.
 */
export interface ExportedDeviceIdentity {
  v: 1;
  name: string;
  platform: DevicePlatform;
  ecdhPublicKey: string;
  ecdhPrivateKey: JsonWebKey;
  signingPublicKey: string;
  signingPrivateKey: JsonWebKey;
}

/** Kasada saklanan parola kaydının içeriği. */
export interface RecordPayload {
  data: ParolaData;
  metadata: ParolaMetadata;
}

/** Eşitleme meta verisiyle birlikte açık (deşifre edilmiş) kayıt. */
export interface VaultRecord<P = RecordPayload> {
  id: string;
  /** Son değişikliğin HLC damgası; değişikliği yapan cihazın kimliğini de içerir. */
  hlc: string;
  /** Silme işareti (tombstone); silinen kayıt diğer cihazlardan geri gelmesin diye saklanır. */
  deleted: boolean;
  payload?: P;
}

/**
 * Cihazın kendi yerel anahtarıyla şifrelenmiş kayıt.
 * id, hlc ve deleted eşitleme özeti için açıktır ama AAD ile şifreli içeriğe bağlıdır.
 */
export interface StoredRecord {
  v: 1;
  id: string;
  hlc: string;
  deleted: boolean;
  iv: string;
  ciphertext: string;
  /**
   * Kaydın liste bilgisi (özet; gizli alan taşımaz), tam içerikten ayrı şifreli (AAD: id, hlc, deleted ve iv; mimari 4.2).
   * İsteğe bağlı: önceki sürüm yazmaz ve kaydı yeniden yazınca düşer; yoksa tam içerikten çıkarılır. Silme işaretinde yoktur.
   */
  summaryIv?: string;
  summary?: string;
}

export type RegistryOpKind = 'add' | 'remove';

/** Güvenilir cihaz listesindeki imzalı değişiklik. */
export interface RegistryOp {
  v: 1;
  /** İmzalanan gövdenin özetinden türetilir. */
  opId: string;
  kind: RegistryOpKind;
  /** İşlemi yapan ve imzalayan cihaz. */
  actor: DevicePublicInfo;
  /** Sadece eklemede: eklenen cihazın bilgisi. */
  target?: DevicePublicInfo;
  targetId: string;
  hlc: string;
  /** ECDSA P-256 imzası (imzalanan gövde: v, kind, actor, target, targetId, hlc). */
  signature: string;
  /**
   * ML-DSA-87 imzası (base64url, AGENTS.md 3.14): aynı gövdenin, bağlamıyla. İşlemi yapan cihazın ML-DSA anahtarı varsa
   * hep vardır; işlem kimliğine ve klasik imzaya girmez (önceki sürüm onları doğrulayabilsin, alanı korur). Aralık 2026'dan
   * önceki işlemlerde ML-DSA-65 imzasıdır: liste onu yokmuş gibi okur (DeviceRegistry › LEGACY_*).
   */
  dsaSignature?: string;
}

/**
 * Alıcı cihazın açık anahtarına mühürlenmiş mesaj. Üzerinde cihaz kimliği veya kalıcı tanımlayıcı yoktur.
 * - epk: tek kullanımlık geçici ECDH açık anahtarı
 * - kct: karma mühürde (alıcı ML-KEM anahtarını duyurduysa) alıcının ML-KEM anahtarına kapsüllenmiş sır (1568 bayt)
 * - sid: şifrelenmiş gönderen bilgisi (iv + şifreli metin)
 * - ct: şifrelenmiş içerik (iv + şifreli metin)
 * - sg: gönderenin ML-DSA anahtarı varsa onun imzası, içeriğin anahtarıyla şifreli (iv + şifreli metin; AGENTS.md 3.14)
 */
export interface SealedEnvelope {
  v: 1;
  epk: string;
  kct?: string;
  sid: string;
  ct: string;
  sg?: string;
}
