// ML-DSA-87 imzasının ve imzalı mektubun örneklerini üretir: node test-verileri/ml-dsa/uret.mjs (Node 24.7 ve sonrası)
//
// Örnekler uygulamanın kodundan bağımsız hesaplanır (node:crypto ve Node'un WebCrypto'su): çekirdek (src/core/crypto/dsa.ts,
// envelope.ts) ve iPhone'un otomatik doldurma uzantısı (apple/Sources/CodeyzerKasa/Posta.swift, MlDsa.swift) bu dosyaya
// uymak zorundadır (KARMA_MUHUR.md 3.14, TEST_STRATEJISI.md 9.5). CryptoKit'in ürettiği örnek ayrı dosyadadır
// (cryptokit.json, uret.swift). Yeniden çalıştırmak yeni anahtarlar üretir ve dosyayı baştan yazar: iki tarafın testleri
// yine geçmelidir.
import { createCipheriv, createHash, createPublicKey, diffieHellman, generateKeyPairSync, hkdfSync, randomBytes, verify } from 'node:crypto';
import { writeFileSync } from 'node:fs';

const subtle = globalThis.crypto.subtle;
const ENVELOPE = 'codeyzer-envelope-v1';
const SEED = 'codeyzer-mldsa-v1';
const b64url = (bytes) => Buffer.from(bytes).toString('base64url');
const sha256 = (bytes) => createHash('sha256').update(bytes).digest();
const utf8 = (text) => Buffer.from(text, 'utf8');
// Uygulamanın canonicalJson'u: dizideki sıra korunur, nesnenin anahtarları sıralanır (burada yalnız sıralı yazılmış nesne var)
const json = (value) => JSON.stringify(value);

/** P-256 anahtar çifti: ham açık anahtar (65 bayt, 0x04 ‖ x ‖ y) ve JWK. */
function p256() {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const jwk = privateKey.export({ format: 'jwk' });
  const raw = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]);
  return { privateKey, publicKey, jwk, raw: b64url(raw) };
}

const deviceId = (ecdh, signing) =>
  b64url(sha256(Buffer.concat([Buffer.from(ecdh.raw, 'base64url'), Buffer.from(signing.raw, 'base64url')])).subarray(0, 16));

/** ML-DSA-87: tohumdan (FIPS 204'ün ξ'si, 32 bayt) açık anahtar ve imza; WebCrypto'nun 'raw-seed' biçimi. */
async function dsa(seed) {
  const key = await subtle.importKey('raw-seed', seed, { name: 'ML-DSA-87' }, true, ['sign']);
  const publicKey = Buffer.from((await subtle.exportKey('jwk', key)).pub, 'base64url');
  return {
    seed: b64url(seed),
    publicKey: b64url(publicKey),
    sign: async (message) => Buffer.from(await subtle.sign({ name: 'ML-DSA-87' }, key, message)),
  };
}

/** ML-KEM-1024 (karma mühür, 3.14): tohum (64 bayt) ve açık anahtar; kapsülleme WebCrypto'yla. */
async function kem() {
  const pair = await subtle.generateKey({ name: 'ML-KEM-1024' }, true, ['encapsulateBits', 'decapsulateBits']);
  const publicKey = Buffer.from(await subtle.exportKey('raw-public', pair.publicKey));
  return {
    seed: b64url(Buffer.from(await subtle.exportKey('raw-seed', pair.privateKey))),
    publicKey: b64url(publicKey),
    async encapsulate() {
      const key = await subtle.importKey('raw-public', publicKey, { name: 'ML-KEM-1024' }, true, ['encapsulateBits']);
      const { sharedKey, ciphertext } = await subtle.encapsulateBits({ name: 'ML-KEM-1024' }, key);
      return { secret: Buffer.from(sharedKey), ciphertext: Buffer.from(ciphertext) };
    },
  };
}

function gcm(key, plaintext, aad, iv = randomBytes(12)) {
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(aad);
  return b64url(Buffer.concat([iv, cipher.update(plaintext), cipher.final(), cipher.getAuthTag()]));
}

const hkdf = (ikm, info) => Buffer.from(hkdfSync('sha256', ikm, Buffer.alloc(0), info, 32));

/**
 * Zarf (src/core/crypto/envelope.ts): sid gönderen bilgisini, ct içeriği taşır; karma mühürde kct. İmzalı zarfta ayrıca sg:
 * gönderenin ML-DSA-87 imzası, içeriğin anahtarıyla şifreli. İmzalanan metin:
 *   UTF-8 JSON ["codeyzer-envelope-v1", "sg", epk, (kct özeti), gönderen kimliği, alıcı kimliği, alıcının ECDH anahtarı,
 *   (alıcının ML-KEM anahtarının özeti), SHA-256(düz metin)]; özetler base64url.
 * sg = base64url(iv ‖ AES-256-GCM(içerik anahtarı, imza, aad = JSON ["codeyzer-envelope-v1", 1, epk, (kct özeti), sid, "sg"])).
 * imza(...): imzanın yerine başka bir imza koymak için (geçersiz örnekler).
 */
async function seal({ sender, recipient, plaintext, hybrid, sign = true, signature }) {
  const ephemeral = p256();
  const es = diffieHellman({ privateKey: ephemeral.privateKey, publicKey: recipient.ecdh.publicKey });
  const exchanged = [ephemeral.raw];
  const recipientKeys = [recipient.ecdh.raw];
  let kss = Buffer.alloc(0);
  let kct;
  if (hybrid) {
    const sealed = await recipient.kem.encapsulate();
    kss = sealed.secret;
    kct = b64url(sealed.ciphertext);
    exchanged.push(b64url(sha256(sealed.ciphertext)));
    recipientKeys.push(b64url(sha256(Buffer.from(recipient.kem.publicKey, 'base64url'))));
  }
  const senderKey = hkdf(Buffer.concat([es, kss]), utf8(json([ENVELOPE, 'sender', ...exchanged, ...recipientKeys])));
  const sid = gcm(senderKey, utf8(json(sender.publicInfo)), utf8(json([ENVELOPE, 1, ...exchanged])));
  const ss = diffieHellman({ privateKey: sender.ecdh.privateKey, publicKey: recipient.ecdh.publicKey });
  const payloadKey = hkdf(
    Buffer.concat([es, ss, kss]),
    utf8(json([ENVELOPE, 'payload', ...exchanged, sender.publicInfo.deviceId, sender.publicInfo.ecdhPublicKey, recipient.deviceId, ...recipientKeys]))
  );
  const ct = gcm(payloadKey, plaintext, utf8(json([ENVELOPE, 1, ...exchanged, sid])));
  const envelope = { v: 1, epk: ephemeral.raw, ...(kct && { kct }), sid, ct };
  if (!sign) return envelope;
  const transcript = (text, to = recipient) =>
    utf8(json([ENVELOPE, 'sg', ...exchanged, sender.publicInfo.deviceId, to.deviceId, ...[to.ecdh.raw, ...recipientKeys.slice(1)], b64url(sha256(text))]));
  const bytes = signature ? await signature(transcript) : await sender.dsa.sign(transcript(plaintext));
  return { ...envelope, sg: gcm(payloadKey, bytes, utf8(json([ENVELOPE, 1, ...exchanged, sid, 'sg']))) };
}

function device(name, platform) {
  const ecdh = p256();
  const signing = p256();
  const id = deviceId(ecdh, signing);
  return {
    ecdh,
    signing,
    deviceId: id,
    // canonicalJson'un sırası: anahtarlar alfabetik
    publicInfo: { deviceId: id, ecdhPublicKey: ecdh.raw, name, platform, signingPublicKey: signing.raw },
  };
}

// --- Tohum ve anahtar ---

// Tohum, kasa anahtarından türetilir (VaultApp; dsa.ts › deriveDsaSeed): HKDF-SHA256(kasa anahtarı, tuz boş,
// bağlam = UTF-8 JSON ["codeyzer-mldsa-v1", "seed", cihaz kimliği], 32 bayt)
const vaultKey = randomBytes(32);
const seedDevice = device('iPhone', 'ios');
const derivedSeed = hkdf(vaultKey, utf8(json([SEED, 'seed', seedDevice.deviceId])));
const derived = await dsa(derivedSeed);

const signer = await dsa(randomBytes(32));
const message = 'Codeyzer Pass: kuantuma dayanıklı imza örneği (ğüşıöç)';
const signature = await signer.sign(utf8(message));

// --- İmzalı mektup: Mac (ML-DSA anahtarını duyurmuş) → iPhone ---

const mac = device('MacBook', 'macos');
mac.dsa = await dsa(randomBytes(32));
const iphone = device('iPhone', 'ios');
iphone.kem = await kem();
const attacker = await dsa(randomBytes(32));
const plaintext = utf8(
  JSON.stringify({
    type: 'update',
    records: [
      {
        id: 'imzali-kayit',
        hlc: `001790000000000:000001:${mac.deviceId}`,
        deleted: false,
        payload: { data: { kullaniciAdi: 'deniz@ornek.com', parola: 'kuantum-imzali-1' }, metadata: { serviceName: 'GitHub', url: 'https://github.com' } },
      },
    ],
    ops: [],
    sentAt: 1790000000000,
  })
);

const classical = await seal({ sender: mac, recipient: iphone, plaintext, hybrid: false });
const hybrid = await seal({ sender: mac, recipient: iphone, plaintext, hybrid: true });
const unsigned = await seal({ sender: mac, recipient: iphone, plaintext, hybrid: true, sign: false });
const flipped = Buffer.from(hybrid.sg, 'base64url');
flipped[flipped.length - 20] ^= 0x01;
const other = device('Tablet', 'android');
other.ecdh = p256();

const recipientKeys = {
  v: 1,
  identity: {
    v: 1,
    name: 'iPhone',
    platform: 'ios',
    ecdhPublicKey: iphone.ecdh.raw,
    ecdhPrivateKey: iphone.ecdh.jwk,
    signingPublicKey: iphone.signing.raw,
    signingPrivateKey: iphone.signing.jwk,
  },
  localKey: b64url(randomBytes(32)),
};

const file = {
  description: [
    'ML-DSA-87 (FIPS 204) ve imzalı mektup (KARMA_MUHUR.md 3.14). Üreteç: test-verileri/ml-dsa/uret.mjs (node:crypto ve',
    "Node'un WebCrypto'su; uygulamanın kodundan bağımsız). CryptoKit'in ürettiği örnek cryptokit.json'da (uret.swift).",
    'anahtar: tohum (32 bayt, WebCrypto raw-seed, CryptoKit seedRepresentation) ve ondan çıkan açık anahtar (2592 bayt).',
    'tohum: kasa anahtarından türetme, HKDF-SHA256(kasa anahtarı, tuz boş, UTF-8 JSON ["codeyzer-mldsa-v1","seed",cihaz kimliği], 32).',
    'imza: mesajın (UTF-8) imzası (4627 bayt, bağlam boş).',
    'mektup: Mac iPhone\'a yazar; zarfın sg alanı gönderenin imzası, içeriğin anahtarıyla şifreli. İmzalanan metin UTF-8 JSON',
    '["codeyzer-envelope-v1","sg",epk,(kct özeti),gönderen kimliği,alıcı kimliği,alıcının ECDH anahtarı,(alıcının ML-KEM',
    'anahtarının özeti),SHA-256(düz metin)]; sg = iv(12) ‖ AES-256-GCM(içerik anahtarı, imza, aad = JSON',
    '["codeyzer-envelope-v1",1,epk,(kct özeti),sid,"sg"]). Göndereni ML-DSA anahtarı bilinen alıcı geçersiz örneklerin',
    'hepsini reddeder; anahtarı bilinmeyen gönderenin (duyurmamış, klasik) imzasız mektubu açılır.',
  ],
  anahtar: { seed: signer.seed, publicKey: signer.publicKey },
  tohum: { kasaAnahtari: b64url(vaultKey), deviceId: seedDevice.deviceId, seed: derived.seed, publicKey: derived.publicKey },
  imza: { publicKey: signer.publicKey, message, signature: b64url(signature) },
  mektup: {
    alici: {
      deviceId: iphone.deviceId,
      anahtarlar: JSON.stringify(recipientKeys),
      kem: { seed: iphone.kem.seed, publicKey: iphone.kem.publicKey },
    },
    gonderen: { ...mac.publicInfo, dsaPublicKey: mac.dsa.publicKey },
    duzMetin: plaintext.toString('utf8'),
    gecerli: [
      { name: 'klasik mühür, imzalı', envelope: classical },
      { name: 'karma mühür, imzalı', envelope: hybrid },
    ],
    imzasiz: { name: 'karma mühür, imzasız (gönderenin anahtarı bilinmiyorsa açılır)', envelope: unsigned },
    gecersiz: [
      { name: 'imza çıkarılmış', envelope: (({ sg, ...rest }) => rest)(hybrid) },
      { name: 'şifreli imzanın bir biti değişmiş', envelope: { ...hybrid, sg: b64url(flipped) } },
      { name: 'başka bir ML-DSA anahtarıyla imzalı', envelope: await seal({ sender: mac, recipient: iphone, plaintext, hybrid: true, signature: (t) => attacker.sign(t(plaintext)) }) },
      {
        name: 'imza başka bir düz metnin',
        envelope: await seal({ sender: mac, recipient: iphone, plaintext, hybrid: true, signature: (t) => mac.dsa.sign(t(utf8('başka içerik'))) }),
      },
      {
        name: 'imza başka bir alıcıya yazılmış mektubun',
        envelope: await seal({ sender: mac, recipient: iphone, plaintext, hybrid: false, signature: (t) => mac.dsa.sign(t(plaintext, other)) }),
      },
      { name: 'imza boş', envelope: await seal({ sender: mac, recipient: iphone, plaintext, hybrid: false, signature: async () => Buffer.alloc(0) }) },
    ],
  },
};

// Bağımsızlık denetimi: node:crypto da imzayı doğrulamalı (WebCrypto ile aynı kütüphane, farklı arayüz)
const spki = createPublicKey({ key: { kty: 'AKP', alg: 'ML-DSA-87', pub: signer.publicKey }, format: 'jwk' });
if (!verify(null, utf8(message), spki, signature)) throw new Error('İmza doğrulanamadı.');

writeFileSync(new URL('./ornekler.json', import.meta.url), JSON.stringify(file, null, 2) + '\n');
console.log('test-verileri/ml-dsa/ornekler.json yazıldı');
