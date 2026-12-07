/**
 * ML-DSA-87 (FIPS 204; NIST'in en yüksek seviyesi, kategori 5; Aralık 2026'ya kadar ML-DSA-65), kuantuma dayanıklı imza
 * (AGENTS.md 3.14). Varsayılan arka uç WebCrypto'nun yeni algoritmalarıdır (WICG "Modern Algorithms in the Web Cryptography
 * API": 'raw-seed', 'raw-public' ve JWK'nin 'pub' alanı). Tarayıcı motoru desteklemiyorsa platform kendi kütüphanesini
 * verebilir (DsaBackend; iPhone'da WebKit gelene kadar Apple'ın CryptoKit'i, src/services/dsa): üçüncü taraf kütüphane
 * yoktur. Hiçbiri yoksa cihaz ML-DSA anahtarı duyurmaz, klasik imzayla (ECDSA, zarfta ECDH) sürer. Kasım 2026: Chromium 156
 * (Electron 45, Android WebView) ve Node 24.7 destekliyor, WebKit desteklemiyor (Aralık 2026: Node 26.14 ve Electron 45.4.1'de
 * ML-DSA-87 'raw-seed' dahil denendi).
 *
 * Seçim her açılışta yapılır ve WebCrypto önce denenir (chooseDsaBackend): motor desteği gelince cihaz kendiliğinden
 * WebCrypto'ya geçer. Anahtar arka uçtan bağımsızdır: 32 baytlık tohum (FIPS 204'ün ξ'si; WebCrypto'nun 'raw-seed'i,
 * CryptoKit'in seedRepresentation'ı aynı biçimdir). Tohum saklanmaz, kasa anahtarından türetilir (deriveDsaSeed): kasa
 * anahtarlarıyla aynı yerde ve korumadadır, ayrı kaybolamaz. Boyutlar arka uçtan bağımsız burada denetlenir. İmzalar
 * bağlamsızdır (FIPS 204'ün ctx'i boş): hangi amaçla imzalandığı imzalanan metnin kendisindedir.
 */
import { hkdfSha256 } from './primitives';
import { base64UrlToBytes, canonicalJson, utf8ToBytes } from '../encoding';
import { DsaUnavailableError } from '../errors';

export const DSA_SEED_BYTES = 32;
export const DSA_PUBLIC_KEY_BYTES = 2592;
export const DSA_SIGNATURE_BYTES = 4627;
const VAULT_KEY_BYTES = 32;
const SEED_CONTEXT = 'codeyzer-mldsa-v1';

/** İçe alınmış özel anahtar: yalnız imzalamayı bilir (WebCrypto'da dışa aktarılamaz anahtar, yerel arka uçta tohum). */
export interface DsaPrivateKey {
  sign(message: Uint8Array): Promise<Uint8Array>;
}

/** ML-DSA-87'yi çalıştıran yer: WebCrypto ya da platformun kendi kütüphanesi. Baytlarla konuşur. */
export interface DsaBackend {
  /** Tohumdan açık anahtar (2592 bayt). */
  publicKey(seed: Uint8Array): Promise<Uint8Array>;
  /** Açık anahtar da verilir: arka uç çiftin uyuştuğunu kendisi de denetleyebilir (CryptoKit denetler). */
  importPrivateKey(seed: Uint8Array, publicKey: Uint8Array): Promise<DsaPrivateKey>;
  /**
   * İmza geçersizse false; doğrulayıcının kendisi çalışmadıysa (köprünün hatası) hata fırlatır: ikisi ayrıdır, hata imzanın
   * geçersiz olduğu anlamına gelmez (dsaVerify).
   */
  verify(publicKey: Uint8Array, signature: Uint8Array, message: Uint8Array): Promise<boolean>;
}

const ALGORITHM: Algorithm = { name: 'ML-DSA-87' };

/** TypeScript'in WebCrypto tiplerinde henüz olmayan biçimler ('raw-seed', 'raw-public'). */
interface DsaSubtle {
  importKey(format: string, data: Uint8Array | JsonWebKey, algorithm: Algorithm, extractable: boolean, usages: string[]): Promise<CryptoKey>;
  exportKey(format: 'jwk', key: CryptoKey): Promise<JsonWebKey & { pub?: string }>;
  sign(algorithm: Algorithm, key: CryptoKey, data: Uint8Array): Promise<ArrayBuffer>;
  verify(algorithm: Algorithm, key: CryptoKey, signature: Uint8Array, data: Uint8Array): Promise<boolean>;
}

const subtle = (): DsaSubtle => globalThis.crypto.subtle as unknown as DsaSubtle;

/**
 * WebCrypto: açık anahtar, tohumdan bir kez dışa aktarılabilir içe alınan anahtarın JWK'sinden ('pub') okunur; imzalayan
 * anahtar dışa aktarılamaz içe alınır.
 */
export const webCryptoDsa: DsaBackend = {
  async publicKey(seed) {
    const key = await subtle().importKey('raw-seed', seed, ALGORITHM, true, ['sign']);
    const { pub } = await subtle().exportKey('jwk', key);
    if (typeof pub !== 'string') throw new Error('ML-DSA açık anahtarı okunamadı.');
    return base64UrlToBytes(pub);
  },

  async importPrivateKey(seed) {
    const key = await subtle().importKey('raw-seed', seed, ALGORITHM, false, ['sign']);
    return {
      sign: async (message) => new Uint8Array(await subtle().sign(ALGORITHM, key, message)),
    };
  },

  async verify(publicKey, signature, message) {
    let key: CryptoKey;
    try {
      key = await subtle().importKey('raw-public', publicKey, ALGORITHM, true, ['verify']);
    } catch (error) {
      // Bozuk açık anahtar (DataError) geçersiz imzadır; başka hata doğrulayıcının hatasıdır
      if (error instanceof Error && error.name === 'DataError') return false;
      throw error;
    }
    return subtle().verify(ALGORITHM, key, signature, message);
  },
};

const support = new WeakMap<DsaBackend, Promise<boolean>>();

/** Arka uç ML-DSA-87'yi çalıştırıyor mu: rastgele bir tohumla imzalanıp doğrulanarak denenir, sonuç saklanır. */
export function dsaSupported(backend: DsaBackend = webCryptoDsa): Promise<boolean> {
  let result = support.get(backend);
  if (!result) {
    result = probe(backend);
    support.set(backend, result);
  }
  return result;
}

async function probe(backend: DsaBackend): Promise<boolean> {
  try {
    const seed = globalThis.crypto.getRandomValues(new Uint8Array(DSA_SEED_BYTES));
    const publicKey = await dsaPublicKey(seed, backend);
    const message = utf8ToBytes(canonicalJson([SEED_CONTEXT, 'probe']));
    const signature = await dsaSign(await importDsaPrivateKey(seed, publicKey, backend), message);
    const other = utf8ToBytes(canonicalJson([SEED_CONTEXT, 'probe', 'other']));
    return (await backend.verify(publicKey, signature, message)) && !(await backend.verify(publicKey, signature, other));
  } catch {
    return false;
  }
}

/**
 * Kullanılacak arka uç: WebCrypto çalışıyorsa o (motor desteği gelince yerel arka uç kendiliğinden bırakılır), değilse
 * platformunki; ikisi de çalışmıyorsa yok. Yalnız denemesi geçen arka uç seçilir.
 */
export async function chooseDsaBackend(platform?: DsaBackend, web: DsaBackend = webCryptoDsa): Promise<DsaBackend | undefined> {
  if (await dsaSupported(web)) return web;
  if (platform && (await dsaSupported(platform))) return platform;
  return undefined;
}

/**
 * Cihazın ML-DSA tohumu, kasa anahtarından (32 bayt, AES-256) türetilir: HKDF-SHA256(kasa anahtarı, tuz boş, bağlam = UTF-8
 * JSON ["codeyzer-mldsa-v1", "seed", cihaz kimliği], 32 bayt). Tohum ayrı saklanmaz: kasa anahtarlarıyla aynı yerde ve
 * korumadadır, onlarla birlikte kaybolur, ayrıca silinemez ya da eski haline döndürülemez; anahtar deposu yeniden
 * yazılmaz. Kasa anahtarı simetriktir: kuantum bilgisayar açık anahtardan ona ulaşamaz (Shor ECDSA'nın özel anahtarını
 * bulurdu, tohum ondan türeseydi ML-DSA da düşerdi). Ortak örnek: test-verileri/ml-dsa/ornekler.json › tohum. ML-DSA-65'ten
 * 87'ye geçişte türetme aynı kaldı: FIPS 204'ün anahtar üretimi parametre kümesini tohuma katar, aynı 32 bayttan çıkan
 * ML-DSA-87 anahtarı eskisiyle ilişkisizdir.
 */
export async function deriveDsaSeed(vaultKey: Uint8Array, deviceId: string): Promise<Uint8Array> {
  if (vaultKey.length !== VAULT_KEY_BYTES) throw new Error('Kasa anahtarı 32 bayt olmalı.');
  return hkdfSha256(vaultKey, new Uint8Array(0), utf8ToBytes(canonicalJson([SEED_CONTEXT, 'seed', deviceId])), DSA_SEED_BYTES);
}

export async function dsaPublicKey(seed: Uint8Array, backend: DsaBackend = webCryptoDsa): Promise<Uint8Array> {
  if (seed.length !== DSA_SEED_BYTES) throw new Error('ML-DSA tohumu 32 bayt olmalı.');
  const publicKey = await backend.publicKey(seed);
  if (publicKey.length !== DSA_PUBLIC_KEY_BYTES) throw new Error('ML-DSA açık anahtarı beklenen boyutta değil.');
  return publicKey;
}

export async function importDsaPrivateKey(
  seed: Uint8Array,
  publicKey: Uint8Array,
  backend: DsaBackend = webCryptoDsa
): Promise<DsaPrivateKey> {
  if (seed.length !== DSA_SEED_BYTES) throw new Error('ML-DSA tohumu 32 bayt olmalı.');
  if (publicKey.length !== DSA_PUBLIC_KEY_BYTES) throw new Error('ML-DSA açık anahtarı 2592 bayt olmalı.');
  return backend.importPrivateKey(seed, publicKey);
}

export async function dsaSign(privateKey: DsaPrivateKey, message: Uint8Array): Promise<Uint8Array> {
  const signature = await privateKey.sign(message);
  if (signature.length !== DSA_SIGNATURE_BYTES) throw new Error('ML-DSA imzası beklenen boyutta değil.');
  return signature;
}

/**
 * İmza bu açık anahtarla bu mesajın mı. Yanlış boyutlu girdi hayırdır. Arka ucun hatası (iPhone'da köprü bir kez hata
 * verdi) hayır sayılmaz, DsaUnavailableError fırlatır: "geçersiz imza" sayılsaydı cihaz listesi kanıtlı duyuruyu atar ve
 * depodan silerdi (inceleme bulgusu, Kasım 2026; KARMA_MUHUR.md 3.14). Çağıran işi iptal eder, sonra yeniden dener.
 */
export async function dsaVerify(
  publicKey: Uint8Array,
  signature: Uint8Array,
  message: Uint8Array,
  backend: DsaBackend = webCryptoDsa
): Promise<boolean> {
  if (publicKey.length !== DSA_PUBLIC_KEY_BYTES || signature.length !== DSA_SIGNATURE_BYTES) return false;
  let valid: boolean;
  try {
    valid = await backend.verify(publicKey, signature, message);
  } catch (cause) {
    throw new DsaUnavailableError({ cause });
  }
  return valid === true;
}
