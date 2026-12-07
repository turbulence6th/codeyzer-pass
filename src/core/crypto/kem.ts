/**
 * Anahtar kapsülleme (KEM; karma mühür, AGENTS.md 3.14), algoritma başına (algorithms.ts; bugün ML-KEM-1024, FIPS 203).
 * Varsayılan arka uç WebCrypto'nun yeni algoritmalarıdır (WICG "Modern Algorithms in the Web Cryptography API":
 * encapsulateBits / decapsulateBits, 'raw-public' ve 'raw-seed' biçimleri): algoritmanın adıyla kurulur, ML-KEM'in bütün
 * parametre kümelerinde biçim aynıdır. Tarayıcı motoru desteklemiyorsa platform kendi kütüphanesini verebilir (KemBackend;
 * iPhone'da WebKit gelene kadar Apple'ın CryptoKit'i, src/services/kem): üçüncü taraf kütüphane yoktur. Hiçbiri yoksa cihaz
 * o algoritmanın anahtarını üretmez; ortak KEM'i olmayan iki cihaz arasında mektuplar klasik mühürle (ECDH P-256) gider.
 * Kasım 2026: Chromium 156 ve Node destekliyor, WebKit desteklemiyor (Aralık 2026: Node 26.14 ve Electron 45.4.1'de
 * ML-KEM-1024 'raw-seed' dahil denendi).
 *
 * Seçim her açılışta, algoritma başına yapılır ve WebCrypto önce denenir (chooseKemBackend): motor desteği gelince cihaz
 * kendiliğinden WebCrypto'ya geçer. Saklanan anahtar arka uçtan bağımsızdır (tohum ve açık anahtar; CryptoKit'in tohumu
 * WebCrypto'nun 'raw-seed' biçimiyle aynıdır): geçişte anahtar değişmez, yeniden duyurulmaz. Boyutlar arka uçtan bağımsız,
 * tablodan burada denetlenir.
 */
import type { KemSpec } from './algorithms';

/** Saklanan anahtar çifti: özel anahtarın tohumu ve açık anahtar. */
export interface KemKeyPair {
  seed: Uint8Array;
  publicKey: Uint8Array;
}

/** Alıcının açık anahtarına kapsüllenen sır: ortak sır ve şifreli metin. */
export interface KemEncapsulation {
  sharedSecret: Uint8Array;
  ciphertext: Uint8Array;
}

/** İçe alınmış özel anahtar: yalnız açmayı bilir (WebCrypto'da dışa aktarılamaz anahtar, yerel arka uçta tohum). */
export interface KemPrivateKey {
  decapsulate(ciphertext: Uint8Array): Promise<Uint8Array>;
}

/** Bir KEM algoritmasını çalıştıran yer: WebCrypto ya da platformun kendi kütüphanesi. Baytlarla konuşur. */
export interface KemBackend {
  generate(): Promise<KemKeyPair>;
  /** Açık anahtar da verilir: arka uç çiftin uyuştuğunu kendisi de denetleyebilir (CryptoKit denetler). */
  importPrivateKey(pair: KemKeyPair): Promise<KemPrivateKey>;
  encapsulate(publicKey: Uint8Array): Promise<KemEncapsulation>;
}

/** Platformun algoritma başına arka uçları (iPhone'da CryptoKit eklentisi); bilmediği algoritmada yok. */
export type KemBackendSource = (alg: string) => KemBackend | undefined;

/** TypeScript'in WebCrypto tiplerinde henüz olmayan yöntemler ve biçimler. */
interface KemSubtle {
  generateKey(algorithm: Algorithm, extractable: boolean, usages: string[]): Promise<CryptoKeyPair>;
  importKey(format: string, data: Uint8Array, algorithm: Algorithm, extractable: boolean, usages: string[]): Promise<CryptoKey>;
  exportKey(format: string, key: CryptoKey): Promise<ArrayBuffer>;
  encapsulateBits?(algorithm: Algorithm, key: CryptoKey): Promise<{ sharedKey: ArrayBuffer; ciphertext: ArrayBuffer }>;
  decapsulateBits?(algorithm: Algorithm, key: CryptoKey, ciphertext: Uint8Array): Promise<ArrayBuffer>;
}

const subtle = (): KemSubtle => globalThis.crypto.subtle as unknown as KemSubtle;

const webBackends = new Map<string, KemBackend>();

/**
 * Algoritmanın WebCrypto arka ucu (adıyla; algoritma başına tek nesne, denemesi bir kez yapılsın). Tohum dışa aktarılabilsin
 * diye özel anahtar bir kez dışa aktarılabilir üretilir; kullanımda dışa aktarılamaz içe alınır.
 */
export function webCryptoKem(alg: string): KemBackend {
  let backend = webBackends.get(alg);
  if (!backend) {
    backend = webCryptoBackend({ name: alg });
    webBackends.set(alg, backend);
  }
  return backend;
}

function webCryptoBackend(algorithm: Algorithm): KemBackend {
  return {
    async generate() {
      const pair = await subtle().generateKey(algorithm, true, ['encapsulateBits', 'decapsulateBits']);
      return {
        seed: new Uint8Array(await subtle().exportKey('raw-seed', pair.privateKey)),
        publicKey: new Uint8Array(await subtle().exportKey('raw-public', pair.publicKey)),
      };
    },

    async importPrivateKey({ seed }) {
      const key = await subtle().importKey('raw-seed', seed, algorithm, false, ['decapsulateBits']);
      return {
        async decapsulate(ciphertext) {
          const s = subtle();
          if (!s.decapsulateBits) throw new Error('KEM desteklenmiyor.');
          return new Uint8Array(await s.decapsulateBits(algorithm, key, ciphertext));
        },
      };
    },

    async encapsulate(publicKey) {
      const s = subtle();
      if (!s.encapsulateBits) throw new Error('KEM desteklenmiyor.');
      const key = await s.importKey('raw-public', publicKey, algorithm, true, ['encapsulateBits']);
      const { sharedKey, ciphertext } = await s.encapsulateBits(algorithm, key);
      return { sharedSecret: new Uint8Array(sharedKey), ciphertext: new Uint8Array(ciphertext) };
    },
  };
}

const support = new WeakMap<KemBackend, Map<string, Promise<boolean>>>();

/** Arka uç algoritmayı çalıştırıyor mu: anahtar üretilip bir kez kapsüllenip açılarak denenir, sonuç arka uç ve algoritma başına saklanır. */
export function kemSupported(spec: KemSpec, backend: KemBackend = webCryptoKem(spec.id)): Promise<boolean> {
  const results = support.get(backend) ?? new Map<string, Promise<boolean>>();
  support.set(backend, results);
  let result = results.get(spec.id);
  if (!result) {
    result = probe(spec, backend);
    results.set(spec.id, result);
  }
  return result;
}

async function probe(spec: KemSpec, backend: KemBackend): Promise<boolean> {
  try {
    const pair = await generateKemKeyPair(spec, backend);
    return await kemPairMatches(spec, await importKemPrivateKey(spec, pair, backend), pair.publicKey, backend);
  } catch {
    return false;
  }
}

/**
 * Algoritmanın kullanılacak arka ucu: WebCrypto çalışıyorsa o (motor desteği gelince yerel arka uç kendiliğinden bırakılır),
 * değilse platformunki; ikisi de çalışmıyorsa yok. Yalnız denemesi geçen arka uç seçilir.
 */
export async function chooseKemBackend(
  spec: KemSpec,
  platform?: KemBackend,
  web: KemBackend = webCryptoKem(spec.id)
): Promise<KemBackend | undefined> {
  if (await kemSupported(spec, web)) return web;
  if (platform && (await kemSupported(spec, platform))) return platform;
  return undefined;
}

export async function generateKemKeyPair(spec: KemSpec, backend: KemBackend = webCryptoKem(spec.id)): Promise<KemKeyPair> {
  const pair = await backend.generate();
  if (pair.seed.length !== spec.seedBytes || pair.publicKey.length !== spec.publicKeyBytes) {
    throw new Error(`${spec.id} anahtar çifti beklenen boyutta değil.`);
  }
  return pair;
}

export async function importKemPrivateKey(
  spec: KemSpec,
  pair: KemKeyPair,
  backend: KemBackend = webCryptoKem(spec.id)
): Promise<KemPrivateKey> {
  if (pair.seed.length !== spec.seedBytes || pair.publicKey.length !== spec.publicKeyBytes) {
    throw new Error(`${spec.id} anahtar çifti beklenen boyutta değil.`);
  }
  return backend.importPrivateKey(pair);
}

/** Alıcının açık anahtarına yeni bir sır kapsüller. */
export async function kemEncapsulate(
  spec: KemSpec,
  publicKey: Uint8Array,
  backend: KemBackend = webCryptoKem(spec.id)
): Promise<KemEncapsulation> {
  if (publicKey.length !== spec.publicKeyBytes) throw new Error(`${spec.id} açık anahtarı beklenen boyutta değil.`);
  const result = await backend.encapsulate(publicKey);
  if (result.sharedSecret.length !== spec.sharedSecretBytes || result.ciphertext.length !== spec.ciphertextBytes) {
    throw new Error(`${spec.id} kapsülü beklenen boyutta değil.`);
  }
  return result;
}

/**
 * Kapsüllenmiş sırrı açar. ML-KEM'de başka bir anahtara kapsüllenmiş ya da kurcalanmış şifreli metin hata vermez, rastgele
 * görünen başka bir sır verir (FIPS 203'ün örtük reddi): sonucu ondan türeyen AES-GCM anahtarı doğrular.
 */
export async function kemDecapsulate(spec: KemSpec, privateKey: KemPrivateKey, ciphertext: Uint8Array): Promise<Uint8Array> {
  if (ciphertext.length !== spec.ciphertextBytes) throw new Error(`${spec.id} şifreli metni beklenen boyutta değil.`);
  const secret = await privateKey.decapsulate(ciphertext);
  if (secret.length !== spec.sharedSecretBytes) throw new Error(`${spec.id} ortak sırrı beklenen boyutta değil.`);
  return secret;
}

/** Özel anahtar bu açık anahtarın çifti mi: açık anahtara kapsüllenen sır özel anahtarla aynı açılmalı. */
export async function kemPairMatches(
  spec: KemSpec,
  privateKey: KemPrivateKey,
  publicKey: Uint8Array,
  backend: KemBackend = webCryptoKem(spec.id)
): Promise<boolean> {
  const { sharedSecret, ciphertext } = await kemEncapsulate(spec, publicKey, backend);
  const opened = await kemDecapsulate(spec, privateKey, ciphertext);
  return opened.length === sharedSecret.length && opened.every((byte, index) => byte === sharedSecret[index]);
}
