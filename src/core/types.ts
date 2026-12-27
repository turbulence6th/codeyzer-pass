import type { ParolaData, ParolaMetadata } from '../types/Parola';

/** Çekirdeği kullanan platformlar. Chrome eklentisi masaüstü uygulamasına native messaging ile bağlanır. */
export type DevicePlatform = 'android' | 'ios' | 'macos' | 'windows' | 'linux';

/** Bir algoritmadaki açık anahtar (ham, base64url). */
export interface AlgKey {
  alg: string;
  key: string;
}

/** Duyurunun bir algoritma için önceki işlem listesi. */
export interface PriorOps {
  alg: string;
  ops: string[];
}

/** Bir algoritmadaki imza (cihaz listesi işleminde imzanın kendisi; zarfta içeriğin anahtarıyla şifreli imza), base64url. */
export interface AlgSignature {
  alg: string;
  sig: string;
}

/** Zarfta alıcının bir KEM anahtarına kapsüllenmiş sır: şifreli metin, base64url. */
export interface KemCiphertext {
  alg: string;
  ct: string;
}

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
   * Cihazın kuantuma dayanıklı açık anahtarları (KEM ve imza; AGENTS.md 3.14 › Algoritma çevikliği), algoritma adına göre
   * sıralı, bu sürümün bilmediği algoritmalarınkiler dahil (yok sayılır ve korunur). Cihaz kendi imzaladığı duyuruda verir,
   * imza anahtarları duyuruda o anahtarla da imzalıdır (sahip olduğunun kanıtı); eşleşmede de doğrulanıp eşleşme işlemine
   * girer. Cihaz kimliğine katılmaz, zarfın gönderen bilgisinde yoktur. Cihaz listesinin üye görünümünde yalnız bilinen
   * algoritmaların etkin anahtarları (DeviceRegistry).
   */
  algKeys?: AlgKey[];
  /**
   * Yalnız cihazın kendi duyurusunda anlamlı: algoritma başına, o algoritmanın imzası olmadan imzaladığı kendi cihaz listesi
   * işlemlerinin özetleri (imzalanan gövdenin SHA-256'sı, base64url). Anahtarı sabitlenmiş cihazın o algoritmanın imzası
   * olmayan işlemi ancak bu listedeyse geçerlidir: duyurudan önceye tarihlenen uydurma işlem listede yoktur.
   */
  priorOps?: PriorOps[];
  /**
   * Cihazdaki Codeyzer Pass'in sürümü (noktalı sayılar, isAppVersion; KASA_VE_ANAHTARLAR.md 3.1 › Codeyzer Pass sürümü, 27 Aralık
   * 2026). Cihaz kendi duyurusunda verir, sürümü değişince bir kez yeniden duyurur; üye görünümüne yalnız cihazın kendi en son
   * duyurusundan girer. Önceki sürümler vermez; alanı bilmeyen sürüm işlemi olduğu gibi saklar ve aktarır. Yalnız gösterim ve
   * kuantum notunun sebebi (quantum.ts): güvenlik kararına girmez.
   */
  appVersion?: string;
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
  /**
   * Saklanan cihaz kimliği (isteğe bağlı; bu sürüm yazmaz). Varsa anahtarlardan türeyenle aynı olmalı, yoksa kimlik geri
   * yüklenmez (DeviceIdentity.restore, iPhone'un uzantısı Posta.swift): anahtarları değişmiş cihazın kimliği anahtarlarından
   * türemez (anahtar değişimi, 4.1.0'da kapalı; KARMA_MUHUR.md 3.14).
   */
  deviceId?: string;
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
  /**
   * Halin geçmişi (sync/history.ts; inceleme bulgusu S7): üstüne kurulduğu değişiklikler, cihaz başına en son damga,
   * kendi damgası dahil. İsteğe bağlı: önceki sürüm yazmaz ve sakladığı kayıtta düşürür; yoksa gelen hal için çakışma
   * bildirilmez.
   */
  history?: string[];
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
  /**
   * Halin geçmişi (VaultRecord.history), tam içerikten ayrı şifreli (AAD: id, hlc, deleted ve iv). İsteğe bağlı: önceki
   * sürüm yazmaz ve kaydı yeniden yazınca düşer; yoksa ya da açılmıyorsa hal yalnız kendi damgasıyla sayılır.
   */
  historyIv?: string;
  history?: string;
  /**
   * Geliş sırası (sync/arrival.ts; POSTA_VE_BULUT.md 3.8 › Ulaştığı bilinmiyor): bu sürüm bu cihazda kaçıncı yazmada saklandı
   * (kendi değişikliği ya da gelen). Yalnız bu cihazın sayacıdır: mektuba, özete, yedeğe ve eklentiye girmez (gönderilen
   * kayıt tam içerikten yeniden kurulur), şifreli içeriğe bağlı değildir. İsteğe bağlı: önceki sürüm yazmaz ve kaydı yeniden
   * yazınca düşer; yoksa ya da geçersizse 0 sayılır (sıradan önce saklanmış).
   */
  n?: number;
  /**
   * Bu sürümü bu cihaza getiren eş (mektup ya da etkileşimli tur; POSTA_VE_BULUT.md 3.8 › Kaynak, 25 Aralık 2026): sürüm o
   * eşte de vardır. Bu cihazın kendi yazmasında yok. Yalnız bu cihazda: mektuba, özete, yedeğe girmez. İsteğe bağlı: önceki
   * sürüm yazmaz ve kaydı yeniden yazınca düşer; yoksa bilinmez (eşin sırası geçerli).
   */
  src?: string;
}

/**
 * Bu cihazda yapılan ve başka cihazın onu görmeden yaptığı değişiklikle (ya da silmeyle) ezilen kayıt hali (inceleme
 * bulgusu S7): kullanıcı ona bakıp geri yükleyebilsin diye saklanır. Cihaza özeldir, eşitlenmez.
 */
export interface RecordConflict {
  /** Ezilen hal, depodaki gibi bu cihazın yerel anahtarıyla şifreli (özeti ve geçmişi dahil). */
  lost: StoredRecord;
  /** Onun yerine geçen halin damgası (yapan cihazın kimliği içinde). */
  winner: string;
  /** Fark edildiği an (ms). */
  at: number;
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
   * Kuantuma dayanıklı imzalar (AGENTS.md 3.14), algoritma adına göre sıralı: yapan cihazın sahip olduğu her imza
   * algoritmasıyla aynı gövdenin imzası (imzalanan metin ["codeyzer-cihaz-listesi-imza-v1", algoritma, gövde]). İşlem
   * kimliğine ve klasik imzaya girmez: önceki sürüm işlemi doğrular, bilmediği algoritmanın imzasını saklayıp aktarır.
   */
  algSignatures?: AlgSignature[];
}

/**
 * Alıcı cihazın açık anahtarına mühürlenmiş mesaj. Üzerinde cihaz kimliği veya kalıcı tanımlayıcı yoktur.
 * - epk: tek kullanımlık geçici ECDH açık anahtarı
 * - kem: karma mühürde alıcının KEM anahtarlarına kapsüllenmiş sırlar (bugün iki tarafın ortak, en yüksek sıralı tek KEM'i)
 * - sid: şifrelenmiş gönderen bilgisi (iv + şifreli metin)
 * - ct: şifrelenmiş içerik (iv + şifreli metin)
 * - sg: gönderenin her imza algoritmasıyla imzası, içeriğin anahtarıyla şifreli (iv + şifreli metin; AGENTS.md 3.14)
 * Listeler algoritma adına göre sıralıdır (algorithms.ts); biçim ve baytlar test-verileri/ml-dsa/uret.mjs › seal.
 */
export interface SealedEnvelope {
  v: 1;
  epk: string;
  kem?: KemCiphertext[];
  sid: string;
  ct: string;
  sg?: AlgSignature[];
}
