import { ALGORITHMS, type AlgorithmTable, type KemSpec, type SignatureSpec } from '../../core/crypto/algorithms';
import { type DsaBackend, webCryptoDsa } from '../../core/crypto/dsa';
import { type KemBackend, webCryptoKem } from '../../core/crypto/kem';
import { DeviceIdentity } from '../../core/crypto/DeviceIdentity';
import { concatBytes } from '../../core/encoding';
import type { DevicePlatform } from '../../core/types';

/**
 * Algoritma çevikliğinin göç denemesi (AGENTS.md 3.14): tabloya eklenen sahte algoritmalar, yeni bir sürümün geldiğini taklit
 * eder. Ed25519-TEST bir imza, X25519-TEST bir DHKEM'dir (Node'un WebCrypto'sundaki Ed25519 ve X25519 üstünde). Gerçek
 * uygulamada yoktur: "eski sürüm" bugünkü tabloyla (ALGORITHMS), "yeni sürüm" genişletilmiş tabloyla (YENI_TABLO) kurulur.
 */
export const ED25519_TEST: SignatureSpec = { id: 'Ed25519-TEST', since: '9.0.0', kind: 'sig', publicKeyBytes: 32, signatureBytes: 64, seedBytes: 32 };

/** ML-KEM-1024'ten yüksek sıralı: iki taraf da biliyorsa o seçilir. */
export const X25519_TEST: KemSpec = {
  id: 'X25519-TEST',
  since: '9.0.0',
  kind: 'kem',
  rank: 2,
  publicKeyBytes: 32,
  ciphertextBytes: 32,
  seedBytes: 32,
  sharedSecretBytes: 32,
};

/** Yeni sürümün tablosu: bugünkü algoritmalar ve iki sahte algoritma. */
export const YENI_TABLO: AlgorithmTable = [...ALGORITHMS, ED25519_TEST, X25519_TEST];

interface Subtle {
  importKey(format: string, data: Uint8Array | JsonWebKey, algorithm: Algorithm, extractable: boolean, usages: string[]): Promise<CryptoKey>;
  exportKey(format: string, key: CryptoKey): Promise<ArrayBuffer & JsonWebKey>;
  generateKey(algorithm: Algorithm, extractable: boolean, usages: string[]): Promise<CryptoKeyPair>;
  sign(algorithm: Algorithm, key: CryptoKey, data: Uint8Array): Promise<ArrayBuffer>;
  verify(algorithm: Algorithm, key: CryptoKey, signature: Uint8Array, data: Uint8Array): Promise<boolean>;
  deriveBits(algorithm: Algorithm & { public: CryptoKey }, key: CryptoKey, length: number): Promise<ArrayBuffer>;
  digest(algorithm: string, data: Uint8Array): Promise<ArrayBuffer>;
}

const subtle = (): Subtle => globalThis.crypto.subtle as unknown as Subtle;
const ED25519_PKCS8 = Uint8Array.from(Buffer.from('302e020100300506032b657004220420', 'hex'));
const X25519_PKCS8 = Uint8Array.from(Buffer.from('302e020100300506032b656e04220420', 'hex'));
const jwkX = async (key: CryptoKey): Promise<Uint8Array> => Uint8Array.from(Buffer.from((await subtle().exportKey('jwk', key)).x as string, 'base64url'));

/** Ed25519-TEST'in arka ucu: tohum Ed25519'un 32 baytlık özel anahtarıdır. */
export const ed25519Backend: DsaBackend = {
  async publicKey(seed) {
    return jwkX(await subtle().importKey('pkcs8', concatBytes(ED25519_PKCS8, seed), { name: 'Ed25519' }, true, ['sign']));
  },
  async importPrivateKey(seed) {
    const key = await subtle().importKey('pkcs8', concatBytes(ED25519_PKCS8, seed), { name: 'Ed25519' }, false, ['sign']);
    return { sign: async (message) => new Uint8Array(await subtle().sign({ name: 'Ed25519' }, key, message)) };
  },
  async verify(publicKey, signature, message) {
    const key = await subtle().importKey('raw', publicKey, { name: 'Ed25519' }, false, ['verify']);
    return subtle().verify({ name: 'Ed25519' }, key, signature, message);
  },
};

/** DHKEM: şifreli metin geçici X25519 açık anahtarı, sır SHA-256(dh ‖ şifreli metin ‖ alıcının açık anahtarı). */
const x25519Secret = async (dh: ArrayBuffer, ciphertext: Uint8Array, publicKey: Uint8Array): Promise<Uint8Array> =>
  new Uint8Array(await subtle().digest('SHA-256', concatBytes(new Uint8Array(dh), ciphertext, publicKey)));

const importX25519Private = (seed: Uint8Array, extractable: boolean) =>
  subtle().importKey('pkcs8', concatBytes(X25519_PKCS8, seed), { name: 'X25519' }, extractable, ['deriveBits']);

/** X25519-TEST'in arka ucu. */
export const x25519Backend: KemBackend = {
  async generate() {
    const seed = globalThis.crypto.getRandomValues(new Uint8Array(32));
    return { seed, publicKey: await jwkX(await importX25519Private(seed, true)) };
  },
  async importPrivateKey({ seed, publicKey }) {
    const key = await importX25519Private(seed, false);
    return {
      async decapsulate(ciphertext) {
        const ephemeral = await subtle().importKey('raw', ciphertext, { name: 'X25519' }, true, []);
        return x25519Secret(await subtle().deriveBits({ name: 'X25519', public: ephemeral }, key, 256), ciphertext, publicKey);
      },
    };
  },
  async encapsulate(publicKey) {
    const recipient = await subtle().importKey('raw', publicKey, { name: 'X25519' }, true, []);
    const ephemeral = await subtle().generateKey({ name: 'X25519' }, true, ['deriveBits']);
    const ciphertext = new Uint8Array(await subtle().exportKey('raw', ephemeral.publicKey));
    const dh = await subtle().deriveBits({ name: 'X25519', public: recipient }, ephemeral.privateKey, 256);
    return { sharedSecret: await x25519Secret(dh, ciphertext, publicKey), ciphertext };
  },
};

/** Yeni sürümün WebCrypto'su: sahte algoritmalarda onların arka ucu, gerisinde gerçek WebCrypto (VaultApp › webKem, webDsa). */
export const yeniWebKem = (alg: string): KemBackend => (alg === X25519_TEST.id ? x25519Backend : webCryptoKem(alg));
export const yeniWebDsa = (alg: string): DsaBackend => (alg === ED25519_TEST.id ? ed25519Backend : webCryptoDsa(alg));

/** Rastgele tohumlu imza anahtarı ekler (testte kasa anahtarı yok). */
const tohum = (bayt: number) => globalThis.crypto.getRandomValues(new Uint8Array(bayt));

export interface SurumSecenekleri {
  /** Sahte algoritmalar dahil mi (yeni sürüm). */
  yeni?: boolean;
  /** Eklenmeyecek algoritmalar (çalışma ortamı desteklemiyor). */
  eksik?: readonly string[];
}

/**
 * Bir cihaz: eski sürüm (bugünkü tablo, ML-KEM-1024 ve ML-DSA-87) ya da yeni sürüm (YENI_TABLO, sahte algoritmalar dahil).
 * Tablodaki her algoritmanın anahtarı eklenir (eksik olanlar hariç).
 */
export async function surumCihazi(ad: string, platform: DevicePlatform, { yeni = false, eksik = [] }: SurumSecenekleri = {}): Promise<DeviceIdentity> {
  const tablo = yeni ? YENI_TABLO : ALGORITHMS;
  const kimlik = (await DeviceIdentity.create(ad, platform, tablo)).identity;
  return algoritmaEkle(kimlik, tablo.filter((spec) => !eksik.includes(spec.id)).map((spec) => spec.id));
}

/** Kimliğe verilen algoritmaların anahtarlarını ekler (imzada rastgele tohum). */
export async function algoritmaEkle(kimlik: DeviceIdentity, algoritmalar: readonly string[]): Promise<DeviceIdentity> {
  let sonuc = kimlik;
  for (const spec of kimlik.algorithms) {
    if (!algoritmalar.includes(spec.id)) continue;
    if (spec.kind === 'kem') {
      const arka = yeniWebKem(spec.id);
      sonuc = await sonuc.withKem(spec.id, await arka.generate(), arka);
    } else {
      sonuc = await sonuc.withSignature(spec.id, tohum(spec.seedBytes), yeniWebDsa(spec.id));
    }
  }
  return sonuc;
}
