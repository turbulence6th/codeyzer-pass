// Algoritma çevikliğinin ve ML-DSA-87 imzasının ortak örneklerini üretir: node test-verileri/ml-dsa/uret.mjs (Node 24.7 ve
// sonrası)
//
// Örnekler uygulamanın kodundan bağımsız hesaplanır (node:crypto ve Node'un WebCrypto'su): çekirdek (src/core/crypto/dsa.ts,
// kem.ts, envelope.ts) ve iPhone'un otomatik doldurma uzantısı (apple/Sources/CodeyzerKasa/Posta.swift, MlDsa.swift, MlKem.swift)
// bu dosyaya uymak zorundadır (KARMA_MUHUR.md 3.14 › Algoritma çevikliği, TEST_STRATEJISI.md 9.5). CryptoKit'in ürettiği örnek
// ayrı dosyadadır (cryptokit.json, uret.swift). Yeniden çalıştırmak yeni anahtarlar üretir ve dosyayı baştan yazar: iki tarafın
// testleri yine geçmelidir.
import { createCipheriv, createHash, createPublicKey, diffieHellman, generateKeyPairSync, hkdfSync, randomBytes, verify } from 'node:crypto';
import { writeFileSync } from 'node:fs';

const subtle = globalThis.crypto.subtle;
const ENVELOPE = 'codeyzer-envelope-v1';
/** İmza algoritmasının tohumu kasa anahtarından türer; bağlam algoritmanın adını da taşır (her algoritmanın tohumu ayrı). */
const SIG_SEED = 'codeyzer-imza-tohumu-v1';
const BLOB = 'codeyzer-local-blob-v1';
/** Cihazın KEM anahtarlarının deposu (VaultApp): `codeyzer.kem-anahtarlari`, kasa anahtarıyla şifreli; blob adı bu. */
const KEM_STORE = 'kem-anahtarlari';
const KEM = 'ML-KEM-1024';
const SIG = 'ML-DSA-87';
/** Bu sürümün bilmediği algoritmalar (gelecekteki bir sürümünkiler gibi): imzası yok sayılır, KEM'iyle mühürlü zarf açılmaz. */
const UNKNOWN_SIG = 'ZZ-TEST-SIG';
const UNKNOWN_KEM = 'ZZ-TEST-KEM';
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
  const key = await subtle.importKey('raw-seed', seed, { name: SIG }, true, ['sign']);
  const publicKey = Buffer.from((await subtle.exportKey('jwk', key)).pub, 'base64url');
  return {
    seed: b64url(seed),
    publicKey: b64url(publicKey),
    sign: async (message) => Buffer.from(await subtle.sign({ name: SIG }, key, message)),
  };
}

/** ML-KEM-1024 (karma mühür): tohum (64 bayt) ve açık anahtar; kapsülleme WebCrypto'yla. */
async function kem() {
  const pair = await subtle.generateKey({ name: KEM }, true, ['encapsulateBits', 'decapsulateBits']);
  const publicKey = Buffer.from(await subtle.exportKey('raw-public', pair.publicKey));
  return {
    alg: KEM,
    seed: b64url(Buffer.from(await subtle.exportKey('raw-seed', pair.privateKey))),
    publicKey: b64url(publicKey),
    async encapsulate() {
      const key = await subtle.importKey('raw-public', publicKey, { name: KEM }, true, ['encapsulateBits']);
      const { sharedKey, ciphertext } = await subtle.encapsulateBits({ name: KEM }, key);
      return { secret: Buffer.from(sharedKey), ciphertext: Buffer.from(ciphertext) };
    },
  };
}

function gcm(key, plaintext, aad, iv = randomBytes(12)) {
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(aad);
  return b64url(Buffer.concat([iv, cipher.update(plaintext), cipher.final(), cipher.getAuthTag()]));
}

/** Yerel şifreli blob (src/core/crypto/LocalCipher.ts › encryptBlob): { v, iv, ciphertext }, aad = JSON [bağlam, ad]. */
function blob(key, name, value) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(utf8(json([BLOB, name])));
  const ciphertext = Buffer.concat([cipher.update(utf8(JSON.stringify(value))), cipher.final(), cipher.getAuthTag()]);
  return { v: 1, iv: b64url(iv), ciphertext: b64url(ciphertext) };
}

const hkdf = (ikm, info) => Buffer.from(hkdfSync('sha256', ikm, Buffer.alloc(0), info, 32));

/**
 * Zarf (src/core/crypto/envelope.ts): { v: 1, epk, kem?, sid, ct, sg? }. kem: alıcının KEM anahtarlarına kapsüllenen sırlar,
 * [{ alg, ct }]; sg: gönderenin imzaları, [{ alg, sig }]. İki liste de algoritma adına göre sıralı ve tekrarsızdır.
 *   exchanged = [epk, (her KEM için) alg, SHA-256(ct)]
 *   recipientKeys = [alıcının ECDH anahtarı, (her KEM için) alg, SHA-256(alıcının o algoritmadaki açık anahtarı)]
 *   kss = KEM ortak sırları, listedeki sırayla art arda (KEM yoksa boş)
 *   gönderen anahtarı = HKDF(es ‖ kss, JSON [bağlam, "sender", ...exchanged, ...recipientKeys])
 *   sid = iv ‖ AES-GCM(gönderen anahtarı, gönderen bilgisi, aad = JSON [bağlam, 1, ...exchanged])
 *   içerik anahtarı = HKDF(es ‖ ss ‖ kss, JSON [bağlam, "payload", ...exchanged, gönderen kimliği, gönderenin ECDH anahtarı,
 *     alıcı kimliği, ...recipientKeys])
 *   ct = iv ‖ AES-GCM(içerik anahtarı, düz metin, aad = JSON [bağlam, 1, ...exchanged, sid])
 *   her imza: imzalanan metin JSON [bağlam, "sg", alg, ...exchanged, gönderen kimliği, alıcı kimliği, ...recipientKeys,
 *     SHA-256(düz metin)]; sig = iv ‖ AES-GCM(içerik anahtarı, imza, aad = JSON [bağlam, 1, ...exchanged, sid, "sg", alg])
 * Özetler base64url. kems: [{ alg, publicKey, encapsulate }]; signers: [{ alg, sign(transcript), aadAlg? }], verilen sırayla
 * yazılır (geçersiz örnekler sırayı ve adı bozabilir); transcript(alg, düz metin, alıcı) imzalanan metni verir.
 */
async function seal({ sender, recipient, plaintext, kems = [], signers = [] }) {
  const ephemeral = p256();
  const es = diffieHellman({ privateKey: ephemeral.privateKey, publicKey: recipient.ecdh.publicKey });
  const exchanged = [ephemeral.raw];
  const recipientKeys = [recipient.ecdh.raw];
  const secrets = [];
  const kemEntries = [];
  for (const entry of kems) {
    const sealed = await entry.encapsulate();
    secrets.push(sealed.secret);
    kemEntries.push({ alg: entry.alg, ct: b64url(sealed.ciphertext) });
    exchanged.push(entry.alg, b64url(sha256(sealed.ciphertext)));
    recipientKeys.push(entry.alg, b64url(sha256(Buffer.from(entry.publicKey, 'base64url'))));
  }
  const kss = Buffer.concat(secrets);
  const senderKey = hkdf(Buffer.concat([es, kss]), utf8(json([ENVELOPE, 'sender', ...exchanged, ...recipientKeys])));
  const sid = gcm(senderKey, utf8(json(sender.publicInfo)), utf8(json([ENVELOPE, 1, ...exchanged])));
  const ss = diffieHellman({ privateKey: sender.ecdh.privateKey, publicKey: recipient.ecdh.publicKey });
  const payloadKey = hkdf(
    Buffer.concat([es, ss, kss]),
    utf8(json([ENVELOPE, 'payload', ...exchanged, sender.publicInfo.deviceId, sender.publicInfo.ecdhPublicKey, recipient.deviceId, ...recipientKeys]))
  );
  const ct = gcm(payloadKey, plaintext, utf8(json([ENVELOPE, 1, ...exchanged, sid])));
  const envelope = { v: 1, epk: ephemeral.raw, ...(kemEntries.length > 0 && { kem: kemEntries }), sid, ct };
  if (signers.length === 0) return envelope;
  const transcript = (alg, text = plaintext, to = recipient) =>
    utf8(json([ENVELOPE, 'sg', alg, ...exchanged, sender.publicInfo.deviceId, to.deviceId, to.ecdh.raw, ...recipientKeys.slice(1), b64url(sha256(text))]));
  const sg = [];
  for (const signer of signers) {
    const bytes = await signer.sign(transcript);
    sg.push({ alg: signer.alg, sig: gcm(payloadKey, bytes, utf8(json([ENVELOPE, 1, ...exchanged, sid, 'sg', signer.aadAlg ?? signer.alg]))) });
  }
  return { ...envelope, sg };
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

// Tohum, kasa anahtarından türetilir (VaultApp): HKDF-SHA256(kasa anahtarı, tuz boş, bağlam = UTF-8 JSON
// ["codeyzer-imza-tohumu-v1", algoritma, cihaz kimliği], algoritmanın tohum boyu; ML-DSA-87'de 32 bayt)
const vaultKey = randomBytes(32);
const seedDevice = device('iPhone', 'ios');
const derivedSeed = hkdf(vaultKey, utf8(json([SIG_SEED, SIG, seedDevice.deviceId])));
const derived = await dsa(derivedSeed);

const signer = await dsa(randomBytes(32));
const message = 'Codeyzer Pass: kuantuma dayanıklı imza örneği (ğüşıöç)';
const signature = await signer.sign(utf8(message));

// --- İmzalı mektup: Mac (ML-DSA anahtarını duyurmuş) → iPhone ---

const mac = device('MacBook', 'macos');
mac.dsa = await dsa(randomBytes(32));
mac.kem = await kem();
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

const signed = { alg: SIG, sign: (t) => mac.dsa.sign(t(SIG)) };
const unknownSigned = { alg: UNKNOWN_SIG, sign: async () => randomBytes(96) };
const fakeKem = {
  alg: UNKNOWN_KEM,
  publicKey: b64url(randomBytes(64)),
  encapsulate: async () => ({ secret: randomBytes(32), ciphertext: randomBytes(128) }),
};
const hybridKems = [iphone.kem];

const classical = await seal({ sender: mac, recipient: iphone, plaintext, signers: [signed] });
const hybrid = await seal({ sender: mac, recipient: iphone, plaintext, kems: hybridKems, signers: [signed] });
const withUnknown = await seal({ sender: mac, recipient: iphone, plaintext, kems: hybridKems, signers: [signed, unknownSigned] });
const unsigned = await seal({ sender: mac, recipient: iphone, plaintext, kems: hybridKems });
const flipped = Buffer.from(hybrid.sg[0].sig, 'base64url');
flipped[flipped.length - 20] ^= 0x01;
const other = device('Tablet', 'android');

const localKey = randomBytes(32);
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
  localKey: b64url(localKey),
};
const kemKeys = { v: 1, keys: [{ alg: KEM, seed: iphone.kem.seed, publicKey: iphone.kem.publicKey }] };

// Gönderenin cihaz listesindeki bilgisi (ağ sırlarına da bu yazılır): algoritma anahtarları sıralı, tekrarsız
const sender = {
  ...mac.publicInfo,
  algKeys: [
    { alg: SIG, key: mac.dsa.publicKey },
    { alg: KEM, key: mac.kem.publicKey },
  ],
};

const file = {
  description: [
    'ML-DSA-87 (FIPS 204), algoritma çevikliği ve imzalı mektup (KARMA_MUHUR.md 3.14). Üreteç: test-verileri/ml-dsa/uret.mjs',
    "(node:crypto ve Node'un WebCrypto'su; uygulamanın kodundan bağımsız). CryptoKit'in ürettiği örnek cryptokit.json'da (uret.swift).",
    'anahtar: tohum (32 bayt, WebCrypto raw-seed, CryptoKit seedRepresentation) ve ondan çıkan açık anahtar (2592 bayt).',
    'tohum: kasa anahtarından türetme, HKDF-SHA256(kasa anahtarı, tuz boş, UTF-8 JSON ["codeyzer-imza-tohumu-v1","ML-DSA-87",',
    'cihaz kimliği], 32).',
    'imza: mesajın (UTF-8) imzası (4627 bayt, bağlam boş).',
    'mektup: Mac iPhone\'a yazar. Zarf { v, epk, kem?: [{alg, ct}], sid, ct, sg?: [{alg, sig}] }; iki liste algoritma adına göre',
    'sıralı ve tekrarsız. exchanged = [epk, (her KEM için) alg, SHA-256(ct)], recipientKeys = [alıcının ECDH anahtarı, (her KEM',
    'için) alg, SHA-256(alıcının o algoritmadaki açık anahtarı)], kss = KEM sırları art arda. İmzalanan metin UTF-8 JSON',
    '["codeyzer-envelope-v1","sg",alg,...exchanged,gönderen kimliği,alıcı kimliği,...recipientKeys,SHA-256(düz metin)];',
    'sig = iv(12) ‖ AES-256-GCM(içerik anahtarı, imza, aad = JSON ["codeyzer-envelope-v1",1,...exchanged,sid,"sg",alg]).',
    'Alıcı, gönderenin anahtarı bilinen ve kendisinin desteklediği her imza algoritması için geçerli imza ister; bilmediği',
    'algoritmanın imzasını yok sayar; zarftaki her KEM için anahtarı olmalıdır (yoksa açılmaz). alici.kemAnahtarlari: KEM',
    'anahtarlarının deposu (codeyzer.kem-anahtarlari; blob, anahtarlar.localKey ile, aad JSON ["codeyzer-local-blob-v1",',
    '"kem-anahtarlari"]) ve açık hali. Göndereni ML-DSA-87 anahtarı bilinen alıcı geçersiz örneklerin hepsini reddeder;',
    'anahtarı bilinmeyen gönderenin (duyurmamış, klasik) imzasız mektubu açılır.',
  ],
  anahtar: { seed: signer.seed, publicKey: signer.publicKey },
  tohum: { kasaAnahtari: b64url(vaultKey), deviceId: seedDevice.deviceId, seed: derived.seed, publicKey: derived.publicKey },
  imza: { publicKey: signer.publicKey, message, signature: b64url(signature) },
  mektup: {
    alici: {
      deviceId: iphone.deviceId,
      anahtarlar: JSON.stringify(recipientKeys),
      kemAnahtarlari: { blob: blob(localKey, KEM_STORE, kemKeys), acik: kemKeys },
    },
    gonderen: sender,
    gonderenGelecek: {
      name: 'gönderenin bu sürümün bilmediği bir algoritmanın anahtarı da var (yok sayılır; geçerli örnekler yine açılır)',
      info: { ...sender, algKeys: [...sender.algKeys, { alg: UNKNOWN_SIG, key: b64url(randomBytes(64)) }] },
    },
    duzMetin: plaintext.toString('utf8'),
    gecerli: [
      { name: 'klasik mühür, imzalı', envelope: classical },
      { name: 'karma mühür, imzalı', envelope: hybrid },
      { name: 'karma mühür, imzalı; bu sürümün bilmediği bir algoritmanın imzası da var (yok sayılır)', envelope: withUnknown },
    ],
    imzasiz: { name: 'karma mühür, imzasız (gönderenin anahtarı bilinmiyorsa açılır)', envelope: unsigned },
    gecersiz: [
      { name: 'imza çıkarılmış', envelope: (({ sg, ...rest }) => rest)(hybrid) },
      { name: 'şifreli imzanın bir biti değişmiş', envelope: { ...hybrid, sg: [{ alg: SIG, sig: b64url(flipped) }] } },
      {
        name: 'başka bir ML-DSA anahtarıyla imzalı',
        envelope: await seal({ sender: mac, recipient: iphone, plaintext, kems: hybridKems, signers: [{ alg: SIG, sign: (t) => attacker.sign(t(SIG)) }] }),
      },
      {
        name: 'imza başka bir düz metnin',
        envelope: await seal({ sender: mac, recipient: iphone, plaintext, kems: hybridKems, signers: [{ alg: SIG, sign: (t) => mac.dsa.sign(t(SIG, utf8('başka içerik'))) }] }),
      },
      {
        name: 'imza başka bir alıcıya yazılmış mektubun',
        envelope: await seal({ sender: mac, recipient: iphone, plaintext, signers: [{ alg: SIG, sign: (t) => mac.dsa.sign(t(SIG, plaintext, other)) }] }),
      },
      { name: 'imza boş', envelope: await seal({ sender: mac, recipient: iphone, plaintext, signers: [{ alg: SIG, sign: async () => Buffer.alloc(0) }] }) },
      {
        name: 'imzalanan metinde başka algoritmanın adı',
        envelope: await seal({ sender: mac, recipient: iphone, plaintext, kems: hybridKems, signers: [{ alg: SIG, sign: (t) => mac.dsa.sign(t(UNKNOWN_SIG)) }] }),
      },
      {
        name: 'geçerli imza başka algoritmanın adıyla (ML-DSA-87 imzası yok)',
        envelope: await seal({ sender: mac, recipient: iphone, plaintext, kems: hybridKems, signers: [{ alg: UNKNOWN_SIG, sign: (t) => mac.dsa.sign(t(SIG)) }] }),
      },
      {
        name: "şifreli imzanın aad'sinde başka algoritmanın adı",
        envelope: await seal({ sender: mac, recipient: iphone, plaintext, kems: hybridKems, signers: [{ ...signed, aadAlg: UNKNOWN_SIG }] }),
      },
      { name: 'aynı algoritmanın iki imzası', envelope: await seal({ sender: mac, recipient: iphone, plaintext, kems: hybridKems, signers: [signed, signed] }) },
      {
        name: 'imza listesi sırasız',
        envelope: await seal({ sender: mac, recipient: iphone, plaintext, kems: hybridKems, signers: [unknownSigned, signed] }),
      },
      { name: 'sg dizi değil (önceki biçim)', envelope: { ...hybrid, sg: hybrid.sg[0].sig } },
      {
        name: 'bu sürümün bilmediği bir KEM algoritmasıyla mühürlü (alıcının anahtarı yok, açılmaz)',
        envelope: await seal({ sender: mac, recipient: iphone, plaintext, kems: [fakeKem], signers: [signed] }),
      },
      {
        name: 'ML-KEM-1024 şifreli metni başka algoritmanın adıyla (açılmaz)',
        envelope: await seal({ sender: mac, recipient: iphone, plaintext, kems: [{ ...iphone.kem, alg: UNKNOWN_KEM }], signers: [signed] }),
      },
      {
        name: 'iki KEM, biri bu sürümün bilmediği (hepsi gerekir, açılmaz)',
        envelope: await seal({ sender: mac, recipient: iphone, plaintext, kems: [iphone.kem, fakeKem], signers: [signed] }),
      },
    ],
  },
};

// Bağımsızlık denetimi: node:crypto da imzayı doğrulamalı (WebCrypto ile aynı kütüphane, farklı arayüz)
const spki = createPublicKey({ key: { kty: 'AKP', alg: SIG, pub: signer.publicKey }, format: 'jwk' });
if (!verify(null, utf8(message), spki, signature)) throw new Error('İmza doğrulanamadı.');

writeFileSync(new URL('./ornekler.json', import.meta.url), JSON.stringify(file, null, 2) + '\n');
console.log('test-verileri/ml-dsa/ornekler.json yazıldı');
