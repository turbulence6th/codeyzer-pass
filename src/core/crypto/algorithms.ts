/**
 * Algoritma çevikliği (KARMA_MUHUR.md 3.14): kuantuma dayanıklı anahtarlar, imzalar ve KEM şifreli metinleri algoritmanın
 * adıyla listelenir (cihaz bilgisinin algKeys'i, işlemin algSignatures'ı, zarfın kem ve sg'si). Yeni bir algoritmaya biçim
 * değişmeden, bu tabloya bir satır ve arka ucu eklenerek geçilir: eski sürüm bilmediği algoritmayı yok sayar ve korur, yeni
 * sürüm onu kullanır. Klasik katman (P-256, cihaz kimliği) ve simetrik katman (AES-256-GCM, HKDF-SHA256) bunun dışındadır.
 *
 * Tablo cihaza özeldir: DeviceIdentity onu taşır; cihaz bilgisinin doğrulanması, cihaz listesi ve zarf bilinen algoritmayı ve
 * boyutlarını o tablodan sorar. Üretimde ALGORITHMS'tir; testler sahte bir algoritmayla genişletip "yeni sürümün cihazını"
 * kurar.
 *
 * Aşağıdaki biçim kuralları bilinmeyen algoritmalar için de geçerlidir: gelecekteki sürümler bunların içinde kalır, bugünkü
 * sürüm onların işlemlerini ve mektuplarını bunlarla okur.
 */
import { base64UrlToBytes } from '../encoding';

/** Bütün algoritmalarda ortak. */
interface SpecBase {
  /** Algoritmanın adı; WebCrypto'daki adı da budur. */
  id: string;
  /**
   * Algoritmanın geldiği ilk Codeyzer Pass sürümü (bütün platformlarda): sürümünü duyurmuş eşte anahtarı eksikse sebep bundan
   * eskiyse uygulama, değilse sistemdir (quantum.ts; KARMA_MUHUR.md 3.14 › gösterge).
   */
  since: string;
}

/** Anahtar kapsülleme (KEM; karma mühür). */
export interface KemSpec extends SpecBase {
  kind: 'kem';
  /** Mühürlerken iki tarafın ortak KEM'lerinden büyük sıralı olan seçilir. */
  rank: number;
  publicKeyBytes: number;
  ciphertextBytes: number;
  /** Saklanan özel anahtarın tohumu. */
  seedBytes: number;
  sharedSecretBytes: number;
}

/** İmza (karma imza). */
export interface SignatureSpec extends SpecBase {
  kind: 'sig';
  publicKeyBytes: number;
  signatureBytes: number;
  /** Kasa anahtarından türetilen tohum (deriveSignatureSeed). */
  seedBytes: number;
}

export type AlgorithmSpec = KemSpec | SignatureSpec;
export type AlgorithmTable = readonly AlgorithmSpec[];

/** ML-KEM-1024 (FIPS 203; kategori 5): tohum d ‖ z. */
export const ML_KEM_1024: KemSpec = {
  id: 'ML-KEM-1024',
  since: '4.0.5',
  kind: 'kem',
  rank: 1,
  publicKeyBytes: 1568,
  ciphertextBytes: 1568,
  seedBytes: 64,
  sharedSecretBytes: 32,
};

/** ML-DSA-87 (FIPS 204; kategori 5): tohum ξ. */
export const ML_DSA_87: SignatureSpec = {
  id: 'ML-DSA-87',
  since: '4.0.5',
  kind: 'sig',
  publicKeyBytes: 2592,
  signatureBytes: 4627,
  seedBytes: 32,
};

/** Bu sürümün bildiği algoritmalar. */
export const ALGORITHMS: AlgorithmTable = [ML_KEM_1024, ML_DSA_87];

export const kemSpecs = (table: AlgorithmTable): KemSpec[] => table.filter((spec): spec is KemSpec => spec.kind === 'kem');
export const signatureSpecs = (table: AlgorithmTable): SignatureSpec[] =>
  table.filter((spec): spec is SignatureSpec => spec.kind === 'sig');
export const specOf = (table: AlgorithmTable, alg: string): AlgorithmSpec | undefined => table.find((spec) => spec.id === alg);

/** Algoritmanın adı: 1–24 ASCII karakter. */
const ALG_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,23}$/;
/** Duyurunun önceki işlem listesindeki özet: imzalanan gövdenin SHA-256'sı, base64url. */
const PRIOR_OP = /^[A-Za-z0-9_-]{43}$/;

/**
 * Listelerin üst sınırları (öğe sayısı ve çözülmüş değerin baytı). KEM sınırı ve ad boyu, HKDF'nin bağlam alanı 1024 baytın
 * altında kalsın diye (Node'un sınırı): zarfın kem listesinin her öğesi bağlama adıyla ve özetiyle girer.
 */
const LIMITS = {
  algKeys: { items: 8, bytes: 16_384 },
  priorOps: { items: 8, ops: 4096 },
  algSignatures: { items: 8, bytes: 65_536 },
  envelopeKem: { items: 4, bytes: 32_768 },
  envelopeSignatures: { items: 8, bytes: 65_600 },
} as const;

/** Algoritma adına göre karşılaştırma (UTF-16 kod birimi sırası; adlar ASCII olduğundan bayt sırasıyla aynı). */
export const byAlg = (a: { alg: string }, b: { alg: string }): number => (a.alg < b.alg ? -1 : a.alg > b.alg ? 1 : 0);

/**
 * Algoritma listesi biçimde mi: dizi, en çok max öğe, her öğe nesne, adı geçerli, liste adına göre kesin artan (aynı ad iki
 * kez yok) ve öğenin kendi alanları (check) tutuyor. Öğenin bilinmeyen alanları serbesttir. Boş liste biçimdedir (okurken
 * yok sayılır).
 */
function isAlgList(value: unknown, max: number, check: (item: Record<string, unknown>) => boolean): boolean {
  if (!Array.isArray(value) || value.length > max) return false;
  let previous: string | undefined;
  for (const item of value) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) return false;
    const entry = item as Record<string, unknown>;
    if (typeof entry.alg !== 'string' || !ALG_NAME.test(entry.alg)) return false;
    if (previous !== undefined && !(previous < entry.alg)) return false;
    previous = entry.alg;
    if (!check(entry)) return false;
  }
  return true;
}

/** Değer base64url (dolgusuz) ve çözülünce en çok max bayt. */
function isEncoded(value: unknown, max: number): boolean {
  // Çözmeden önce boyu: 4 karakter 3 bayt
  if (typeof value !== 'string' || value.length > Math.ceil((max * 4) / 3)) return false;
  try {
    return base64UrlToBytes(value).length <= max;
  } catch {
    return false;
  }
}

/** Cihaz bilgisinin algKeys'i: [{ alg, key }]. */
export const isAlgKeyList = (value: unknown): boolean =>
  isAlgList(value, LIMITS.algKeys.items, (entry) => isEncoded(entry.key, LIMITS.algKeys.bytes));

/** Duyurunun priorOps'u: [{ alg, ops: özetler }]. */
export const isPriorOpsList = (value: unknown): boolean =>
  isAlgList(
    value,
    LIMITS.priorOps.items,
    (entry) =>
      Array.isArray(entry.ops) &&
      entry.ops.length <= LIMITS.priorOps.ops &&
      entry.ops.every((digest) => typeof digest === 'string' && PRIOR_OP.test(digest))
  );

/** İşlemin algSignatures'ı: [{ alg, sig }]. */
export const isAlgSignatureList = (value: unknown): boolean =>
  isAlgList(value, LIMITS.algSignatures.items, (entry) => isEncoded(entry.sig, LIMITS.algSignatures.bytes));

/** Zarfın kem'i: [{ alg, ct }]. */
export const isEnvelopeKemList = (value: unknown): boolean =>
  isAlgList(value, LIMITS.envelopeKem.items, (entry) => isEncoded(entry.ct, LIMITS.envelopeKem.bytes));

/** Zarfın sg'si: [{ alg, sig }], şifreli imza (iv ‖ şifreli ‖ etiket). */
export const isEnvelopeSignatureList = (value: unknown): boolean =>
  isAlgList(value, LIMITS.envelopeSignatures.items, (entry) => isEncoded(entry.sig, LIMITS.envelopeSignatures.bytes));

/**
 * algKeys biçimde ve bilinen algoritmaların anahtarları tam boyunda mı (bilinmeyenlerin boyutu serbest, yalnız üst sınır).
 * Yanlış boyutlu bilinen anahtar cihaz bilgisini geçersiz kılar.
 */
export function validAlgKeys(value: unknown, table: AlgorithmTable): boolean {
  if (!isAlgKeyList(value)) return false;
  return (value as Array<{ alg: string; key: string }>).every((entry) => {
    const spec = specOf(table, entry.alg);
    return !spec || base64UrlToBytes(entry.key).length === spec.publicKeyBytes;
  });
}

/** Listenin verilen algoritmalı öğesi; liste yoksa ya da öğe yoksa yok. */
export function entryOf<T extends { alg: string }>(list: readonly T[] | undefined, alg: string): T | undefined {
  return Array.isArray(list) ? list.find((entry) => entry.alg === alg) : undefined;
}
