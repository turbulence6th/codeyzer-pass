/**
 * Kuantuma dayanıklı imza (karma imza, AGENTS.md 3.14), algoritma başına (algorithms.ts; bugün ML-DSA-87, FIPS 204).
 * Varsayılan arka uç WebCrypto'nun yeni algoritmalarıdır (WICG "Modern Algorithms in the Web Cryptography API": 'raw-seed',
 * 'raw-public' ve JWK'nin 'pub' alanı): algoritmanın adıyla kurulur, ML-DSA'nın bütün parametre kümelerinde biçim aynıdır.
 * Tarayıcı motoru desteklemiyorsa platform kendi kütüphanesini verebilir (DsaBackend; iPhone'da WebKit gelene kadar Apple'ın
 * CryptoKit'i, src/services/dsa): üçüncü taraf kütüphane yoktur. Hiçbiri yoksa cihaz o algoritmanın anahtarını duyurmaz,
 * imzalarını da doğrulamaz. Kasım 2026: Chromium 156 (Electron 45, Android WebView) ve Node 24.7 destekliyor, WebKit
 * desteklemiyor (Aralık 2026: Node 26.14 ve Electron 45.4.1'de ML-DSA-87 'raw-seed' dahil denendi).
 *
 * Seçim her açılışta, algoritma başına yapılır ve WebCrypto önce denenir (chooseDsaBackend): motor desteği gelince cihaz
 * kendiliğinden WebCrypto'ya geçer. Anahtar arka uçtan bağımsızdır: tohum (ML-DSA'da FIPS 204'ün ξ'si; WebCrypto'nun
 * 'raw-seed'i, CryptoKit'in seedRepresentation'ı aynı biçimdir). Tohum saklanmaz, kasa anahtarından türetilir
 * (deriveSignatureSeed): kasa anahtarlarıyla aynı yerde ve korumadadır, ayrı kaybolamaz. Boyutlar arka uçtan bağımsız,
 * tablodan burada denetlenir. İmzalar bağlamsızdır (FIPS 204'ün ctx'i boş): hangi amaçla imzalandığı imzalanan metnin
 * kendisindedir.
 */
import { hkdfSha256 } from './primitives';
import type { SignatureSpec } from './algorithms';
import { base64UrlToBytes, canonicalJson, utf8ToBytes } from '../encoding';
import { DsaUnavailableError } from '../errors';

const VAULT_KEY_BYTES = 32;
const SEED_CONTEXT = 'codeyzer-imza-tohumu-v1';

/** İçe alınmış özel anahtar: yalnız imzalamayı bilir (WebCrypto'da dışa aktarılamaz anahtar, yerel arka uçta tohum). */
export interface DsaPrivateKey {
  sign(message: Uint8Array): Promise<Uint8Array>;
}

/** Bir imza algoritmasını çalıştıran yer: WebCrypto ya da platformun kendi kütüphanesi. Baytlarla konuşur. */
export interface DsaBackend {
  /** Tohumdan açık anahtar. */
  publicKey(seed: Uint8Array): Promise<Uint8Array>;
  /** Açık anahtar da verilir: arka uç çiftin uyuştuğunu kendisi de denetleyebilir (CryptoKit denetler). */
  importPrivateKey(seed: Uint8Array, publicKey: Uint8Array): Promise<DsaPrivateKey>;
  /**
   * İmza geçersizse false; doğrulayıcının kendisi çalışmadıysa (köprünün hatası) hata fırlatır: ikisi ayrıdır, hata imzanın
   * geçersiz olduğu anlamına gelmez (dsaVerify).
   */
  verify(publicKey: Uint8Array, signature: Uint8Array, message: Uint8Array): Promise<boolean>;
}

/** Platformun algoritma başına arka uçları (iPhone'da CryptoKit eklentisi); bilmediği algoritmada yok. */
export type DsaBackendSource = (alg: string) => DsaBackend | undefined;

/** TypeScript'in WebCrypto tiplerinde henüz olmayan biçimler ('raw-seed', 'raw-public'). */
interface DsaSubtle {
  importKey(format: string, data: Uint8Array | JsonWebKey, algorithm: Algorithm, extractable: boolean, usages: string[]): Promise<CryptoKey>;
  exportKey(format: 'jwk', key: CryptoKey): Promise<JsonWebKey & { pub?: string }>;
  sign(algorithm: Algorithm, key: CryptoKey, data: Uint8Array): Promise<ArrayBuffer>;
  verify(algorithm: Algorithm, key: CryptoKey, signature: Uint8Array, data: Uint8Array): Promise<boolean>;
}

const subtle = (): DsaSubtle => globalThis.crypto.subtle as unknown as DsaSubtle;

const webBackends = new Map<string, DsaBackend>();

/**
 * Algoritmanın WebCrypto arka ucu (adıyla; algoritma başına tek nesne, denemesi bir kez yapılsın). Açık anahtar, tohumdan
 * bir kez dışa aktarılabilir içe alınan anahtarın JWK'sinden ('pub') okunur; imzalayan anahtar dışa aktarılamaz içe alınır.
 */
export function webCryptoDsa(alg: string): DsaBackend {
  let backend = webBackends.get(alg);
  if (!backend) {
    backend = webCryptoBackend({ name: alg });
    webBackends.set(alg, backend);
  }
  return backend;
}

function webCryptoBackend(algorithm: Algorithm): DsaBackend {
  return {
    async publicKey(seed) {
      const key = await subtle().importKey('raw-seed', seed, algorithm, true, ['sign']);
      const { pub } = await subtle().exportKey('jwk', key);
      if (typeof pub !== 'string') throw new Error('Açık anahtar okunamadı.');
      return base64UrlToBytes(pub);
    },

    async importPrivateKey(seed) {
      const key = await subtle().importKey('raw-seed', seed, algorithm, false, ['sign']);
      return {
        sign: async (message) => new Uint8Array(await subtle().sign(algorithm, key, message)),
      };
    },

    async verify(publicKey, signature, message) {
      let key: CryptoKey;
      try {
        key = await subtle().importKey('raw-public', publicKey, algorithm, true, ['verify']);
      } catch (error) {
        // Bozuk açık anahtar (DataError) geçersiz imzadır; başka hata doğrulayıcının hatasıdır
        if (error instanceof Error && error.name === 'DataError') return false;
        throw error;
      }
      return subtle().verify(algorithm, key, signature, message);
    },
  };
}

const support = new WeakMap<DsaBackend, Map<string, Promise<boolean>>>();

/** Arka uç algoritmayı çalıştırıyor mu: rastgele bir tohumla imzalanıp doğrulanarak denenir, sonuç arka uç ve algoritma başına saklanır. */
export function dsaSupported(spec: SignatureSpec, backend: DsaBackend = webCryptoDsa(spec.id)): Promise<boolean> {
  const results = support.get(backend) ?? new Map<string, Promise<boolean>>();
  support.set(backend, results);
  let result = results.get(spec.id);
  if (!result) {
    result = probe(spec, backend);
    results.set(spec.id, result);
  }
  return result;
}

async function probe(spec: SignatureSpec, backend: DsaBackend): Promise<boolean> {
  try {
    const seed = globalThis.crypto.getRandomValues(new Uint8Array(spec.seedBytes));
    const publicKey = await dsaPublicKey(spec, seed, backend);
    const message = utf8ToBytes(canonicalJson([SEED_CONTEXT, spec.id, 'probe']));
    const signature = await dsaSign(spec, await importDsaPrivateKey(spec, seed, publicKey, backend), message);
    const other = utf8ToBytes(canonicalJson([SEED_CONTEXT, spec.id, 'probe', 'other']));
    return (await backend.verify(publicKey, signature, message)) && !(await backend.verify(publicKey, signature, other));
  } catch {
    return false;
  }
}

/**
 * Algoritmanın kullanılacak arka ucu: WebCrypto çalışıyorsa o (motor desteği gelince yerel arka uç kendiliğinden bırakılır),
 * değilse platformunki; ikisi de çalışmıyorsa yok. Yalnız denemesi geçen arka uç seçilir.
 */
export async function chooseDsaBackend(
  spec: SignatureSpec,
  platform?: DsaBackend,
  web: DsaBackend = webCryptoDsa(spec.id)
): Promise<DsaBackend | undefined> {
  if (await dsaSupported(spec, web)) return web;
  if (platform && (await dsaSupported(spec, platform))) return platform;
  return undefined;
}

/**
 * Cihazın bir imza algoritmasındaki tohumu, kasa anahtarından (32 bayt, AES-256) türetilir: HKDF-SHA256(kasa anahtarı, tuz
 * boş, bağlam = UTF-8 JSON ["codeyzer-imza-tohumu-v1", algoritma, cihaz kimliği], algoritmanın tohum boyu). Her algoritmanın
 * tohumu ayrıdır. Tohum ayrı saklanmaz: kasa anahtarlarıyla aynı yerde ve korumadadır, onlarla birlikte kaybolur, ayrıca
 * silinemez ya da eski haline döndürülemez; anahtar deposu yeniden yazılmaz. Kasa anahtarı simetriktir: kuantum bilgisayar
 * açık anahtardan ona ulaşamaz (Shor ECDSA'nın özel anahtarını bulurdu, tohum ondan türeseydi imza da düşerdi). Ortak örnek:
 * test-verileri/ml-dsa/ornekler.json › tohum.
 */
export async function deriveSignatureSeed(vaultKey: Uint8Array, spec: SignatureSpec, deviceId: string): Promise<Uint8Array> {
  if (vaultKey.length !== VAULT_KEY_BYTES) throw new Error('Kasa anahtarı 32 bayt olmalı.');
  return hkdfSha256(vaultKey, new Uint8Array(0), utf8ToBytes(canonicalJson([SEED_CONTEXT, spec.id, deviceId])), spec.seedBytes);
}

export async function dsaPublicKey(spec: SignatureSpec, seed: Uint8Array, backend: DsaBackend = webCryptoDsa(spec.id)): Promise<Uint8Array> {
  if (seed.length !== spec.seedBytes) throw new Error(`${spec.id} tohumu beklenen boyutta değil.`);
  const publicKey = await backend.publicKey(seed);
  if (publicKey.length !== spec.publicKeyBytes) throw new Error(`${spec.id} açık anahtarı beklenen boyutta değil.`);
  return publicKey;
}

export async function importDsaPrivateKey(
  spec: SignatureSpec,
  seed: Uint8Array,
  publicKey: Uint8Array,
  backend: DsaBackend = webCryptoDsa(spec.id)
): Promise<DsaPrivateKey> {
  if (seed.length !== spec.seedBytes) throw new Error(`${spec.id} tohumu beklenen boyutta değil.`);
  if (publicKey.length !== spec.publicKeyBytes) throw new Error(`${spec.id} açık anahtarı beklenen boyutta değil.`);
  return backend.importPrivateKey(seed, publicKey);
}

export async function dsaSign(spec: SignatureSpec, privateKey: DsaPrivateKey, message: Uint8Array): Promise<Uint8Array> {
  const signature = await privateKey.sign(message);
  if (signature.length !== spec.signatureBytes) throw new Error(`${spec.id} imzası beklenen boyutta değil.`);
  return signature;
}

/**
 * İmza bu açık anahtarla bu mesajın mı. Yanlış boyutlu girdi hayırdır. Arka ucun hatası (iPhone'da köprü bir kez hata
 * verdi) hayır sayılmaz, DsaUnavailableError fırlatır: "geçersiz imza" sayılsaydı cihaz listesi kanıtlı duyuruyu atar ve
 * depodan silerdi (inceleme bulgusu, Kasım 2026; KARMA_MUHUR.md 3.14). Çağıran işi iptal eder, sonra yeniden dener.
 */
export async function dsaVerify(
  spec: SignatureSpec,
  publicKey: Uint8Array,
  signature: Uint8Array,
  message: Uint8Array,
  backend: DsaBackend = webCryptoDsa(spec.id)
): Promise<boolean> {
  if (publicKey.length !== spec.publicKeyBytes || signature.length !== spec.signatureBytes) return false;
  let valid: boolean;
  try {
    valid = await backend.verify(publicKey, signature, message);
  } catch (cause) {
    throw new DsaUnavailableError({ cause });
  }
  return valid === true;
}
