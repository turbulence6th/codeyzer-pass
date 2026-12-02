// Mac'in ağ ve iCloud yardımcısının kabul ettiği adların örneklerini üretir: node test-verileri/adlar/uret.mjs
//
// Adları çekirdek üretir (src/core): cihaz kimliği (DeviceIdentity.computeDeviceId), mektup kimliği (zarfın geçici anahtarı,
// sealEnvelope › epk) ve bu cihazın keşif ilanı (PeerDiscovery.advertisement, PairingSession.advertisementTxt). Yardımcı
// (desktop/mac/ag/main.swift) yalnız bu biçimleri kabul eder; denetimler apple/Sources/CodeyzerBulut ve CodeyzerAg'da
// (inceleme bulgusu H20). Örnekler node:crypto ile, iki tarafın kodundan bağımsız hesaplanır. Yeniden çalıştırmak yeni
// örnekler üretir ve dosyayı baştan yazar: iki tarafın testleri yine geçmelidir.
import { createHash, generateKeyPairSync, randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const b64url = (bytes) => Buffer.from(bytes).toString('base64url');

/** P-256 açık anahtarı, sıkıştırılmamış nokta: 65 bayt (0x04, x, y). */
function point() {
  const jwk = generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).publicKey.export({ format: 'jwk' });
  return Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]);
}

/** Son karakterin değeri bir artar: kullanılmayan bitler dolar, aynı baytların standart olmayan yazılışı olur. */
const dirtyTail = (text) => text.slice(0, -1) + ALPHABET[ALPHABET.indexOf(text.at(-1)) + 1];
/** index'teki karakter başka bir karakterle değişir. */
const replaced = (text, index, character) => text.slice(0, index) + character + text.slice(index + 1);

// Cihaz kimliği: son karakteri dört değer alabilir (16 bayt = 21 tam karakter ve 2 bit); her biri en az bir örnekte
const devices = [];
while (new Set(devices.map(({ deviceId }) => deviceId.at(-1))).size < 4) {
  const ecdh = point();
  const signing = point();
  const deviceId = b64url(createHash('sha256').update(Buffer.concat([ecdh, signing])).digest().subarray(0, 16));
  if (devices.some((device) => device.deviceId.at(-1) === deviceId.at(-1))) continue;
  devices.push({ ecdhPublicKey: b64url(ecdh), signingPublicKey: b64url(signing), deviceId });
}
const id = devices[0].deviceId;
const deviceIdInvalid = [
  { name: 'boş', value: '' },
  { name: '21 karakter', value: id.slice(0, 21) },
  { name: '23 karakter', value: `${id}A` },
  { name: 'dolgulu', value: `${id}==` },
  { name: 'standart base64 (+)', value: replaced(id, 3, '+') },
  { name: 'standart base64 (/)', value: replaced(id, 3, '/') },
  { name: 'son karakterin kullanılmayan bitleri dolu', value: dirtyTail(id) },
  { name: 'boşluklu', value: `${id.slice(0, 21)} ` },
  { name: 'satır sonlu', value: `${id}\n` },
  { name: 'Türkçe harfli', value: replaced(id, 0, 'ı') },
  { name: 'bölgenin adı (posta- önekli)', value: `posta-${id}` },
  { name: 'SHA-256 özetinin tamamı (32 bayt)', value: b64url(createHash('sha256').update(id).digest()) },
  { name: 'mektup kimliği', value: b64url(point()) },
];

// Mektup kimliği: zarfın geçici anahtarı
const letters = Array.from({ length: 4 }, () => b64url(point()));
const letter = letters[0];
const compressed = Buffer.concat([Buffer.from([2]), Buffer.from(letter, 'base64url').subarray(1, 33)]);
const letterIdInvalid = [
  { name: 'boş', value: '' },
  { name: 'sıkıştırılmış nokta (33 bayt)', value: b64url(compressed) },
  { name: 'öneksiz nokta (64 bayt)', value: b64url(Buffer.from(letter, 'base64url').subarray(1)) },
  { name: 'ilk bayt 0x04 değil', value: b64url(Buffer.concat([Buffer.from([5]), Buffer.from(letter, 'base64url').subarray(1)])) },
  { name: '66 bayt', value: b64url(Buffer.concat([Buffer.from(letter, 'base64url'), Buffer.from([0])])) },
  { name: 'dolgulu', value: `${letter}=` },
  { name: 'standart base64 (+)', value: replaced(letter, 10, '+') },
  { name: 'son karakterin kullanılmayan bitleri dolu', value: dirtyTail(letter) },
  { name: 'cihaz kimliği', value: id },
  { name: 'satır sonlu', value: `${letter}\n` },
];

// Örnek adı (9 bayt, 12 karakter): örneklerde alfabenin iki özel karakteri de geçsin
let names;
do {
  names = Array.from({ length: 4 }, () => b64url(randomBytes(9)));
} while (!names.join('').includes('-') || !names.join('').includes('_'));

const tag = () => b64url(randomBytes(8));
const tags = (count) => Array.from({ length: count }, tag).sort().join('');
/** Ters yönün şifreli açık bilgisi: TXT parçaları (o0, o1, ...), parça 200 karakter. */
const offer = (bytes) => {
  const encoded = b64url(randomBytes(bytes));
  return Object.fromEntries(Array.from({ length: Math.ceil(encoded.length / 200) }, (_, index) => [`o${index}`, encoded.slice(index * 200, (index + 1) * 200)]));
};
const plain = { v: '1', t0: tags(4) };
const invite = { v: '1', t0: tags(8), p: tag() };
const reverse = { v: '1', t0: tags(4), p: tag(), ...offer(180) };
const advertisementValid = [
  { name: 'eşleşmiş cihazlar, dört etiket', instanceName: names[0], txt: plain },
  { name: 'çok eş, iki etiket grubu (20 ve 4)', instanceName: names[1], txt: { v: '1', t0: tags(20), t1: tags(4) } },
  { name: 'eşleştirme daveti', instanceName: names[2], txt: invite },
  { name: 'ters yönde davet, şifreli açık bilgi iki parça', instanceName: names[3], txt: reverse },
];
const advertisementInvalid = [
  { name: 'örnek adı 11 karakter', instanceName: names[0].slice(0, 11), txt: plain },
  { name: 'örnek adı 13 karakter', instanceName: `${names[0]}A`, txt: plain },
  { name: 'örnek adında boşluk', instanceName: replaced(names[0], 5, ' '), txt: plain },
  { name: 'örnek adında standart base64 (+)', instanceName: replaced(names[0], 5, '+'), txt: plain },
  { name: 'örnek adı Bonjour çakışma ekli', instanceName: `${names[0]} (2)`, txt: plain },
  { name: 'örnek adı boş', instanceName: '', txt: plain },
  { name: 'v yok', instanceName: names[0], txt: { t0: plain.t0 } },
  { name: 'v 2', instanceName: names[0], txt: { ...plain, v: '2' } },
  { name: 'bilinmeyen alan', instanceName: names[0], txt: { ...plain, x: 'abc' } },
  { name: 'büyük harfli alan adı', instanceName: names[0], txt: { V: '1', t0: plain.t0 } },
  { name: 'üç haneli etiket grubu', instanceName: names[0], txt: { ...plain, t100: tag() } },
  { name: 'etiket grubu boş', instanceName: names[0], txt: { ...plain, t0: '' } },
  { name: 'etiket grubu 11 karakterin katı değil', instanceName: names[0], txt: { ...plain, t0: `${plain.t0}A` } },
  { name: 'bir grupta 21 etiket', instanceName: names[0], txt: { ...plain, t0: tags(21) } },
  { name: 'etikette base64url dışı karakter', instanceName: names[0], txt: { ...plain, t0: replaced(plain.t0, 2, '/') } },
  { name: 'eşleştirme etiketi 10 karakter', instanceName: names[0], txt: { ...invite, p: invite.p.slice(0, 10) } },
  { name: 'şifreli açık bilgi beşinci parça', instanceName: names[0], txt: { ...reverse, o4: 'abc' } },
  { name: 'şifreli açık bilgi parçası 201 karakter', instanceName: names[0], txt: { ...reverse, o0: `${reverse.o0}A` } },
  { name: 'şifreli açık bilgi parçası boş', instanceName: names[0], txt: { ...reverse, o1: '' } },
];

const file = {
  description: [
    "Mac'in ağ ve iCloud yardımcısının (Codeyzer Pass Sync, desktop/mac/ag/main.swift) kabul ettiği adlar (inceleme bulgusu",
    'H20): çekirdek üretir, yardımcı başka biçimi reddeder. Base64url dolgusuz ve standart yazılışlıdır (son karakterin',
    'kullanılmayan bitleri sıfır; src/core/encoding.ts › base64UrlToBytes). pattern alanları aynı kuralın düzenli ifadesidir:',
    'TypeScript testi çekirdeğin ürettiği adları onunla dener, Swift testi denetimleri örneklerle.',
  ].join(' '),
  generator: 'test-verileri/adlar/uret.mjs (node:crypto; çekirdeğin ve Swift kodunun dışında)',
  deviceId: {
    description: [
      'Cihaz kimliği: cihazın iki açık anahtarının (ECDH ve ECDSA P-256, sıkıştırılmamış nokta, 65 bayt) art arda SHA-256',
      'özetinin ilk 16 baytı, base64url, 22 karakter (DeviceIdentity.computeDeviceId). iCloud kutusu posta-<cihaz kimliği>.',
    ].join(' '),
    pattern: '^[A-Za-z0-9_-]{21}[AQgw]$',
    valid: devices,
    invalid: deviceIdInvalid,
  },
  letterId: {
    description: [
      "Mektup kimliği (iCloud'da kaydın adı): zarfın geçici ECDH açık anahtarı (epk), P-256'nın sıkıştırılmamış noktası",
      '(65 bayt, ilk bayt 0x04), base64url, 87 karakter (sealEnvelope).',
    ].join(' '),
    pattern: '^B[A-P][A-Za-z0-9_-]{84}[AEIMQUYcgkosw048]$',
    valid: letters,
    invalid: letterIdInvalid,
  },
  advertisement: {
    description: [
      'Bu cihazın keşif ilanı: örnek adı 9 baytın base64url\'i (12 karakter, her keşif döneminde yeni; PeerDiscovery). TXT:',
      'v=1 (zorunlu); etiket grupları t0, t1, ... (bir grupta 11 karakterlik 1–20 etiket); eşleştirme etiketi p (11 karakter;',
      'PairingSession); ters yönde şifreli açık bilgi o0–o3 (1–200 karakter). Değerler base64url, başka alan yok.',
    ].join(' '),
    instanceName: '^[A-Za-z0-9_-]{12}$',
    txt: [
      { key: '^v$', value: '^1$' },
      { key: '^t[0-9]{1,2}$', value: '^(?:[A-Za-z0-9_-]{11}){1,20}$' },
      { key: '^p$', value: '^[A-Za-z0-9_-]{11}$' },
      { key: '^o[0-3]$', value: '^[A-Za-z0-9_-]{1,200}$' },
    ],
    required: ['v'],
    valid: advertisementValid,
    invalid: advertisementInvalid,
  },
};
writeFileSync(new URL('./adlar.json', import.meta.url), `${JSON.stringify(file, null, 2)}\n`);
console.log(
  `adlar.json: ${devices.length} cihaz kimliği (${deviceIdInvalid.length} bozuk), ${letters.length} mektup kimliği (${letterIdInvalid.length} bozuk), ` +
    `${advertisementValid.length} ilan (${advertisementInvalid.length} bozuk)`
);
