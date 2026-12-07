/**
 * ML-KEM-1024 (FIPS 203; NIST'in en yüksek seviyesi, kategori 5; Aralık 2026'ya kadar ML-KEM-768). Varsayılan arka uç
 * WebCrypto'nun yeni algoritmalarıdır (WICG "Modern Algorithms in the Web Cryptography API": encapsulateBits /
 * decapsulateBits, 'raw-public' ve 'raw-seed' biçimleri). Tarayıcı motoru desteklemiyorsa platform kendi kütüphanesini
 * verebilir (KemBackend; iPhone'da WebKit gelene kadar Apple'ın CryptoKit'i, src/services/kem): üçüncü taraf kütüphane
 * yoktur (AGENTS.md 3.14). Hiçbiri yoksa cihaz ML-KEM anahtarı üretmez, mektuplar bugünkü mühürle (ECDH P-256) gider.
 * Kasım 2026: Chromium 156 ve Node destekliyor, WebKit desteklemiyor (Aralık 2026: Node 26.14 ve Electron 45.4.1'de
 * ML-KEM-1024 'raw-seed' dahil denendi).
 *
 * Seçim her açılışta yapılır ve WebCrypto önce denenir (chooseKemBackend): motor desteği gelince cihaz kendiliğinden
 * WebCrypto'ya geçer. Saklanan anahtar arka uçtan bağımsızdır (tohum ve açık anahtar; CryptoKit'in tohumu WebCrypto'nun
 * 'raw-seed' biçimiyle aynıdır): geçişte anahtar değişmez, yeniden duyurulmaz. Boyutlar arka uçtan bağımsız burada
 * denetlenir.
 */

export const KEM_PUBLIC_KEY_BYTES = 1568;
export const KEM_SEED_BYTES = 64;
export const KEM_CIPHERTEXT_BYTES = 1568;
const SHARED_SECRET_BYTES = 32;

/** Saklanan anahtar çifti: özel anahtarın tohumu (d ‖ z, 64 bayt) ve açık anahtar (1568 bayt). */
export interface KemKeyPair {
  seed: Uint8Array;
  publicKey: Uint8Array;
}

/** Alıcının açık anahtarına kapsüllenen sır: ortak sır (32 bayt) ve şifreli metin (1568 bayt). */
export interface KemEncapsulation {
  sharedSecret: Uint8Array;
  ciphertext: Uint8Array;
}

/** İçe alınmış özel anahtar: yalnız açmayı bilir (WebCrypto'da dışa aktarılamaz anahtar, yerel arka uçta tohum). */
export interface KemPrivateKey {
  decapsulate(ciphertext: Uint8Array): Promise<Uint8Array>;
}

/** ML-KEM-1024'ü çalıştıran yer: WebCrypto ya da platformun kendi kütüphanesi. Baytlarla konuşur. */
export interface KemBackend {
  generate(): Promise<KemKeyPair>;
  /** Açık anahtar da verilir: arka uç çiftin uyuştuğunu kendisi de denetleyebilir (CryptoKit denetler). */
  importPrivateKey(pair: KemKeyPair): Promise<KemPrivateKey>;
  encapsulate(publicKey: Uint8Array): Promise<KemEncapsulation>;
}

const ALGORITHM: Algorithm = { name: 'ML-KEM-1024' };

/** TypeScript'in WebCrypto tiplerinde henüz olmayan yöntemler ve biçimler. */
interface KemSubtle {
  generateKey(algorithm: Algorithm, extractable: boolean, usages: string[]): Promise<CryptoKeyPair>;
  importKey(format: string, data: Uint8Array, algorithm: Algorithm, extractable: boolean, usages: string[]): Promise<CryptoKey>;
  exportKey(format: string, key: CryptoKey): Promise<ArrayBuffer>;
  encapsulateBits?(algorithm: Algorithm, key: CryptoKey): Promise<{ sharedKey: ArrayBuffer; ciphertext: ArrayBuffer }>;
  decapsulateBits?(algorithm: Algorithm, key: CryptoKey, ciphertext: Uint8Array): Promise<ArrayBuffer>;
}

const subtle = (): KemSubtle => globalThis.crypto.subtle as unknown as KemSubtle;

/** WebCrypto: tohum dışa aktarılabilsin diye özel anahtar bir kez dışa aktarılabilir üretilir; kullanımda dışa aktarılamaz içe alınır. */
export const webCryptoKem: KemBackend = {
  async generate() {
    const pair = await subtle().generateKey(ALGORITHM, true, ['encapsulateBits', 'decapsulateBits']);
    return {
      seed: new Uint8Array(await subtle().exportKey('raw-seed', pair.privateKey)),
      publicKey: new Uint8Array(await subtle().exportKey('raw-public', pair.publicKey)),
    };
  },

  async importPrivateKey({ seed }) {
    const key = await subtle().importKey('raw-seed', seed, ALGORITHM, false, ['decapsulateBits']);
    return {
      async decapsulate(ciphertext) {
        const s = subtle();
        if (!s.decapsulateBits) throw new Error('ML-KEM desteklenmiyor.');
        return new Uint8Array(await s.decapsulateBits(ALGORITHM, key, ciphertext));
      },
    };
  },

  async encapsulate(publicKey) {
    const s = subtle();
    if (!s.encapsulateBits) throw new Error('ML-KEM desteklenmiyor.');
    const key = await s.importKey('raw-public', publicKey, ALGORITHM, true, ['encapsulateBits']);
    const { sharedKey, ciphertext } = await s.encapsulateBits(ALGORITHM, key);
    return { sharedSecret: new Uint8Array(sharedKey), ciphertext: new Uint8Array(ciphertext) };
  },
};

const support = new WeakMap<KemBackend, Promise<boolean>>();

/** Arka uç ML-KEM-1024'ü çalıştırıyor mu: anahtar üretilip bir kez kapsüllenip açılarak denenir, sonuç saklanır. */
export function kemSupported(backend: KemBackend = webCryptoKem): Promise<boolean> {
  let result = support.get(backend);
  if (!result) {
    result = probe(backend);
    support.set(backend, result);
  }
  return result;
}

async function probe(backend: KemBackend): Promise<boolean> {
  try {
    const pair = await generateKemKeyPair(backend);
    return await kemPairMatches(await importKemPrivateKey(pair, backend), pair.publicKey, backend);
  } catch {
    return false;
  }
}

/**
 * Kullanılacak arka uç: WebCrypto çalışıyorsa o (motor desteği gelince yerel arka uç kendiliğinden bırakılır), değilse
 * platformunki; ikisi de çalışmıyorsa yok. Yalnız denemesi geçen arka uç seçilir.
 */
export async function chooseKemBackend(platform?: KemBackend, web: KemBackend = webCryptoKem): Promise<KemBackend | undefined> {
  if (await kemSupported(web)) return web;
  if (platform && (await kemSupported(platform))) return platform;
  return undefined;
}

export async function generateKemKeyPair(backend: KemBackend = webCryptoKem): Promise<KemKeyPair> {
  const pair = await backend.generate();
  if (pair.seed.length !== KEM_SEED_BYTES || pair.publicKey.length !== KEM_PUBLIC_KEY_BYTES) {
    throw new Error('ML-KEM anahtar çifti beklenen boyutta değil.');
  }
  return pair;
}

export async function importKemPrivateKey(pair: KemKeyPair, backend: KemBackend = webCryptoKem): Promise<KemPrivateKey> {
  if (pair.seed.length !== KEM_SEED_BYTES) throw new Error('ML-KEM tohumu 64 bayt olmalı.');
  if (pair.publicKey.length !== KEM_PUBLIC_KEY_BYTES) throw new Error('ML-KEM açık anahtarı 1568 bayt olmalı.');
  return backend.importPrivateKey(pair);
}

/** Alıcının açık anahtarına yeni bir sır kapsüller: { ortak sır (32 bayt), şifreli metin (1568 bayt) }. */
export async function kemEncapsulate(publicKey: Uint8Array, backend: KemBackend = webCryptoKem): Promise<KemEncapsulation> {
  if (publicKey.length !== KEM_PUBLIC_KEY_BYTES) throw new Error('ML-KEM açık anahtarı 1568 bayt olmalı.');
  const result = await backend.encapsulate(publicKey);
  if (result.sharedSecret.length !== SHARED_SECRET_BYTES || result.ciphertext.length !== KEM_CIPHERTEXT_BYTES) {
    throw new Error('ML-KEM kapsülü beklenen boyutta değil.');
  }
  return result;
}

/**
 * Kapsüllenmiş sırrı açar. Başka bir anahtara kapsüllenmiş ya da kurcalanmış şifreli metin hata vermez, rastgele
 * görünen başka bir sır verir (FIPS 203'ün örtük reddi): sonucu ondan türeyen AES-GCM anahtarı doğrular.
 */
export async function kemDecapsulate(privateKey: KemPrivateKey, ciphertext: Uint8Array): Promise<Uint8Array> {
  if (ciphertext.length !== KEM_CIPHERTEXT_BYTES) throw new Error('ML-KEM şifreli metni 1568 bayt olmalı.');
  const secret = await privateKey.decapsulate(ciphertext);
  if (secret.length !== SHARED_SECRET_BYTES) throw new Error('ML-KEM ortak sırrı 32 bayt olmalı.');
  return secret;
}

/** Özel anahtar bu açık anahtarın çifti mi: açık anahtara kapsüllenen sır özel anahtarla aynı açılmalı. */
export async function kemPairMatches(
  privateKey: KemPrivateKey,
  publicKey: Uint8Array,
  backend: KemBackend = webCryptoKem
): Promise<boolean> {
  const { sharedSecret, ciphertext } = await kemEncapsulate(publicKey, backend);
  const opened = await kemDecapsulate(privateKey, ciphertext);
  return opened.length === sharedSecret.length && opened.every((byte, index) => byte === sharedSecret[index]);
}
