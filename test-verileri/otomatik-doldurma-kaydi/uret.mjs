// Bekleyen kayıt mührünün örneklerini üretir: node test-verileri/otomatik-doldurma-kaydi/uret.mjs
//
// Örnekler node:crypto ile, uygulamanın kodundan bağımsız hesaplanır: çekirdek (src/core/crypto/sealedBox.ts, WebCrypto)
// ve Android servisi (autofill/SaveSeal.kt, javax.crypto) bu dosyaya uymak zorundadır. Yeniden çalıştırmak yeni anahtarlar
// üretir ve dosyayı baştan yazar: var olan örnekler değişir, iki tarafın testleri yine geçmelidir.
import { createCipheriv, diffieHellman, generateKeyPairSync, hkdfSync, randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const CONTEXT = 'codeyzer-autofill-save';
const b64url = (bytes) => Buffer.from(bytes).toString('base64url');
const fromB64url = (text) => Buffer.from(text, 'base64url');

function keyPair() {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const jwk = privateKey.export({ format: 'jwk' });
  const raw = Buffer.concat([Buffer.from([4]), fromB64url(jwk.x), fromB64url(jwk.y)]);
  return { privateKey, publicKey, jwk, raw: b64url(raw) };
}

// JSON dizisi; base64url karakterleri kaçış istemez (çekirdekte canonicalJson, Kotlin'de elle yazılır)
const label = (...parts) => Buffer.from(JSON.stringify([CONTEXT, ...parts]), 'utf8');

function seal(recipient, plaintext, ephemeral = keyPair(), iv = randomBytes(12)) {
  const es = diffieHellman({ privateKey: ephemeral.privateKey, publicKey: recipient.publicKey });
  const key = Buffer.from(hkdfSync('sha256', es, Buffer.alloc(0), label(ephemeral.raw, recipient.raw), 32));
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(label(ephemeral.raw));
  const body = Buffer.concat([cipher.update(Buffer.from(plaintext, 'utf8')), cipher.final(), cipher.getAuthTag()]);
  return {
    ephemeral: { privateKey: ephemeral.jwk.d, publicKey: ephemeral.raw },
    iv: b64url(iv),
    sealed: { epk: ephemeral.raw, ct: b64url(Buffer.concat([iv, body])) },
  };
}

// Düz metinler kayıt biçiminin örnekleridir (kayit.json › valid): mühür biçimden bağımsızdır, ama gerçekçi olsun
const entries = JSON.parse(readFileSync(new URL('./kayit.json', import.meta.url), 'utf8')).valid;
const recipient = keyPair();
const other = keyPair();
const cases = entries.slice(0, 3).map(({ name, json }) => ({ name, plaintext: JSON.stringify(json), ...seal(recipient, JSON.stringify(json)) }));

const base = cases[0].sealed;
const flipped = fromB64url(base.ct);
flipped[flipped.length - 1] ^= 0x01;
const offCurve = Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 1)]);
const invalid = [
  { name: 'şifreli metnin son baytı değişmiş', sealed: { epk: base.epk, ct: b64url(flipped) } },
  { name: 'geçici anahtar başka bir geçerli nokta', sealed: { epk: keyPair().raw, ct: base.ct } },
  { name: 'başka bir cihaza mühürlü', sealed: seal(other, cases[0].plaintext).sealed },
  { name: 'geçici anahtar eğrinin üstünde değil', sealed: { epk: b64url(offCurve), ct: base.ct } },
  { name: 'şifreli metin etiketten kısa', sealed: { epk: base.epk, ct: b64url(randomBytes(20)) } },
];

const file = {
  description: [
    'Otomatik doldurmada kaydedilen parolanın mührü (ANDROID_UYGULAMASI.md 14.2): Android servisi kasa kilitliyken kaydı bu',
    'cihazın ECDH P-256 açık anahtarına mühürler, çekirdek kasa açılınca açar. Gönderen doğrulaması yoktur: kutuyu yalnız bu',
    'cihazın servisi yazar, aynı dosyaya yazabilen zaten cihazdadır.',
    'es = ECDH(geçici, alıcı) (32 bayt, x koordinatı); anahtar = HKDF-SHA256(es, tuz boş, bağlam = UTF-8 JSON',
    '["codeyzer-autofill-save", epk, alıcı], 32 bayt); ct = base64url(iv(12) || AES-256-GCM(anahtar, iv, düz metin,',
    'aad = UTF-8 JSON ["codeyzer-autofill-save", epk]) || etiket(16)). Açık anahtarlar sıkıştırılmamış nokta (65 bayt),',
    'base64url; özel anahtarlar JWK ve gizli sayı (d, 32 bayt, base64url).',
  ].join(' '),
  generator: 'test-verileri/otomatik-doldurma-kaydi/uret.mjs (node:crypto; çekirdeğin ve Kotlin kodunun dışında)',
  context: CONTEXT,
  recipient: { publicKey: recipient.raw, privateKeyJwk: recipient.jwk },
  cases,
  invalid,
};
writeFileSync(new URL('./muhur.json', import.meta.url), `${JSON.stringify(file, null, 2)}\n`);
console.log(`muhur.json: ${cases.length} örnek, ${invalid.length} bozuk`);
