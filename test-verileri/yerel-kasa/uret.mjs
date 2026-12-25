// Yerel kasa deposunun (codeyzer.kayitlar) örneklerini üretir: node test-verileri/yerel-kasa/uret.mjs
//
// Kayıt, ayrı şifreli özeti (liste bilgisi; KASA_VE_ANAHTARLAR.md 3.6, mimari 4.2) ve halin ayrı şifreli geçmişi (inceleme
// bulgusu S7: iPhone ve Android okumaz, yok sayar) burada node:crypto ile, uygulamanın
// (src/core/crypto/LocalCipher.ts, WebCrypto), iPhone'un (apple/Sources/CodeyzerKasa/VaultCrypto.swift, CryptoKit) ve
// Android'in (android/…/vault/VaultCrypto.kt, javax.crypto) kodundan bağımsız yazılır: üçü de ornekler.json'u okur,
// biçimden kayan taraf hemen kırmızı olur (TEST_STRATEJISI.md 9.5). Yeniden çalıştırmak yeni anahtar ve IV üretir:
// şifreli metinler değişir, testler yine geçmelidir.
import { createCipheriv, createHmac, hkdfSync, randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';

const RECORD_CONTEXT = 'codeyzer-local-v1';
const SUMMARY_CONTEXT = 'codeyzer-local-summary-v1';
const HISTORY_CONTEXT = 'codeyzer-local-history-v1';
const FINGERPRINT_CONTEXT = 'codeyzer-local-fingerprint-v1';
const FINGERPRINT_PURPOSE = 'parola';
/** Uygulamanın özet kuralının sürümü (src/app/recordSummary.ts › SUMMARY_VERSION). */
const SUMMARY_VERSION = 3;
const b64url = (bytes) => Buffer.from(bytes).toString('base64url');
const key = randomBytes(32);

// Parolanın yerel izi: HMAC-SHA256(HKDF-SHA256(kasa anahtarı, tuz boş, UTF-8 JSON [bağlam, amaç], 32), UTF-8 parola)'nın
// ilk 16 baytı, base64url (src/core/crypto/LocalFingerprint.ts)
const fingerprintKey = Buffer.from(hkdfSync('sha256', key, Buffer.alloc(0), Buffer.from(JSON.stringify([FINGERPRINT_CONTEXT, FINGERPRINT_PURPOSE]), 'utf8'), 32));
const iz = (parola) => createHmac('sha256', fingerprintKey).update(parola, 'utf8').digest().subarray(0, 16).toString('base64url');

// AAD'ler JSON dizisi, boşluksuz (çekirdekte canonicalJson)
const recordAad = (id, hlc, deleted) => Buffer.from(JSON.stringify([RECORD_CONTEXT, id, hlc, deleted]), 'utf8');
const summaryAad = (id, hlc, deleted, iv) => Buffer.from(JSON.stringify([SUMMARY_CONTEXT, id, hlc, deleted, iv]), 'utf8');
const historyAad = (id, hlc, deleted, iv) => Buffer.from(JSON.stringify([HISTORY_CONTEXT, id, hlc, deleted, iv]), 'utf8');

function seal(plaintext, aad) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(aad);
  const body = Buffer.concat([cipher.update(Buffer.from(plaintext, 'utf8')), cipher.final(), cipher.getAuthTag()]);
  return { iv: b64url(iv), ciphertext: b64url(body) };
}

function stored(id, hlc, deleted, payload) {
  const { iv, ciphertext } = seal(JSON.stringify(deleted ? null : payload), recordAad(id, hlc, deleted));
  return { v: 1, id, hlc, deleted, iv, ciphertext };
}

function withSummary(record, summary, { hlc = record.hlc, iv = record.iv } = {}) {
  const sealed = seal(JSON.stringify(summary), summaryAad(record.id, hlc, record.deleted, iv));
  return { ...record, summaryIv: sealed.iv, summary: sealed.ciphertext };
}

function withHistory(record, history) {
  const sealed = seal(JSON.stringify(history), historyAad(record.id, record.hlc, record.deleted, record.iv));
  return { ...record, historyIv: sealed.iv, history: sealed.ciphertext };
}

const hlc = (n) => `0017644608${String(n).padStart(5, '0')}:000000:cihazA`;

const githubPayload = {
  data: {
    kullaniciAdi: 'deniz@ornek.com',
    parola: 'Kedi-Balik-42!',
    otp: 'otpauth://totp/GitHub:deniz?secret=JBSWY3DPEHPK3PXP&issuer=GitHub',
    passkey: {
      credentialId: 'q83vEjRWeJA',
      rpId: 'github.com',
      userHandle: 'dXNlci0x',
      userName: 'deniz',
      privateKey: 'MIGHAgEAMBMGByqGSM49AgEGCCqGSM49AwEHBG0wawIBAQQg-ornek-ozel-anahtar',
      createdAt: 1764460800000,
    },
    not: 'Kurtarma kodları: 1111-2222, 3333-4444\nMüşteri no: 4411',
    yeniGizliAlan: 'önceki sürümün bilmediği gizli alan',
  },
  metadata: {
    serviceName: 'GitHub',
    url: 'https://github.com/login',
    android: 'com.github.android',
    androidApps: ['com.github.android.beta'],
    lastUpdated: '2026-11-30T00:00:00.000Z',
  },
};
const githubSummary = {
  v: SUMMARY_VERSION,
  metadata: githubPayload.metadata,
  kullaniciAdi: 'deniz@ornek.com',
  parola: true,
  guc: 'orta',
  iz: iz('Kedi-Balik-42!'),
  otp: true,
  passkey: { credentialId: 'q83vEjRWeJA', rpId: 'github.com', userHandle: 'dXNlci0x', userName: 'deniz', createdAt: 1764460800000 },
  not: true,
};

const eskiPayload = { data: { kullaniciAdi: 'ali', sifre: '123456' }, metadata: { serviceName: 'Eski Site', url: 'eski.ornek.com' } };
const bankaPayload = {
  data: { kullaniciAdi: 'veli', parola: '', otp: 'otpauth://totp/Banka:veli?secret=GEZDGNBVGY3TQOJQ&issuer=Banka' },
  metadata: { serviceName: 'Banka' },
};
const aysePayload = { data: { kullaniciAdi: 'ayse', parola: 'Yeni-Parola-2026' }, metadata: { url: 'https://ornek.org' } };
const gelecekPayload = { data: { kullaniciAdi: 'can', parola: 'kisa' }, metadata: { serviceName: 'Gelecek' } };
const isPayload = { data: { kullaniciAdi: 'ayse.is', parola: 'Yeni-Parola-2026' }, metadata: { serviceName: 'İş' } };
const eskiKuralPayload = { data: { kullaniciAdi: 'oya', parola: 'Parola1!' }, metadata: { serviceName: 'Eski Kural' } };
const bozukPayload = { data: { kullaniciAdi: 'ece', parola: 'Bozuk-Kayit-77' }, metadata: { serviceName: 'Bozuk Kayıt' } };

const github = withSummary(stored('kayit-ozetli', hlc(1), false, githubPayload), githubSummary);
const eski = stored('kayit-eski', hlc(2), false, eskiPayload);
const silinmis = stored('kayit-silinmis', hlc(3), true);
// Başka kaydın özeti bu kayda taşınmış: AAD tutmaz, tam içerikten okunur
const banka = { ...stored('kayit-tasinmis-ozet', hlc(4), false, bankaPayload), summaryIv: github.summaryIv, summary: github.summary };
// Aynı kaydın önceki damgasının özeti: AAD tutmaz
const ayse = withSummary(stored('kayit-eski-damga', hlc(6), false, aysePayload), { v: SUMMARY_VERSION, metadata: aysePayload.metadata, kullaniciAdi: 'ayse-eski', parola: true, guc: 'zayif', otp: false }, { hlc: hlc(5) });
const ayseSummary = { v: SUMMARY_VERSION, metadata: aysePayload.metadata, kullaniciAdi: 'ayse', parola: true, guc: 'guclu', iz: iz('Yeni-Parola-2026'), otp: false };
// Sonraki bir sürümün yazdığı özet (yeni alanla): alanlar yalnız genişler, okunur
const gelecekSummary = { v: SUMMARY_VERSION + 1, metadata: gelecekPayload.metadata, kullaniciAdi: 'can', parola: true, guc: 'zayif', iz: iz('kisa'), otp: false, yeniAlan: 'sonraki sürüm' };
const gelecek = withSummary(stored('kayit-gelecek-surum', hlc(7), false, gelecekPayload), gelecekSummary);
// Özetin şifreli metninin son baytı değişmiş: tam içerikten okunur
const bozukOzet = withSummary(stored('kayit-bozuk-ozet', hlc(8), false, aysePayload), ayseSummary);
const flipped = Buffer.from(bozukOzet.summary, 'base64url');
flipped[flipped.length - 1] ^= 0x01;
bozukOzet.summary = b64url(flipped);
// Özeti sağlam, tam içeriği bozuk: listede görünür, seçilince okunamaz
const bozukSummary = { v: SUMMARY_VERSION, metadata: bozukPayload.metadata, kullaniciAdi: 'ece', parola: true, guc: 'cok-guclu', iz: iz('Bozuk-Kayit-77'), otp: false };
const bozukKayit = withSummary(stored('kayit-bozuk-icerik', hlc(9), false, bozukPayload), bozukSummary);
const broken = Buffer.from(bozukKayit.ciphertext, 'base64url');
broken[0] ^= 0x01;
bozukKayit.ciphertext = b64url(broken);
// Başka bir kayıtla aynı parola (ayse): iz aynı
const isSummary = { v: SUMMARY_VERSION, metadata: isPayload.metadata, kullaniciAdi: 'ayse.is', parola: true, guc: 'guclu', iz: iz('Yeni-Parola-2026'), otp: false };
const isKaydi = withSummary(stored('kayit-ayni-parola', hlc(10), false, isPayload), isSummary);
// Önceki kuralın özeti (v 1: eski güç kuralı "Parola1!"e güçlü diyordu, iz yok): açılır, ama uygulama sürümü eski diye tam
// içerikten yeniden kurar (aynı damgayla); iPhone ve Android sürüme bakmaz, liste bilgisini özetten alır
const eskiKuralSummary = { v: 1, metadata: eskiKuralPayload.metadata, kullaniciAdi: 'oya', parola: true, guc: 'guclu', otp: false };
const eskiKural = withSummary(stored('kayit-eski-kural', hlc(11), false, eskiKuralPayload), eskiKuralSummary);
// Halin geçmişi de ayrı şifreli (sonraki sürüm, S7): tam içerik ve özet bugünkü gibi okunur, iPhone ve Android geçmişe bakmaz
const gecmisPayload = { data: { kullaniciAdi: 'deniz', parola: 'Gecmisli-Parola-9' }, metadata: { serviceName: 'Geçmişli' } };
const gecmisSummary = { v: SUMMARY_VERSION, metadata: gecmisPayload.metadata, kullaniciAdi: 'deniz', parola: true, guc: 'cok-guclu', iz: iz('Gecmisli-Parola-9'), otp: false };
const gecmisHistory = [hlc(12), '001764460800000:000003:cihazB'];
const gecmisli = withSummary(withHistory(stored('kayit-gecmisli', hlc(12), false, gecmisPayload), gecmisHistory), gecmisSummary);

// Notlu kayıt, önceki sürümün özetiyle (v 2: not bayrağı yok; KASA_VE_ANAHTARLAR.md 3.6): okunur, uygulama sürümü eski diye
// tam içerikten yeniden kurar, ayrıntıda not görünür; iPhone ve Android notu okumaz, bilmedikleri alanı yok sayar
const notluPayload = { data: { kullaniciAdi: 'selin', parola: 'Notlu-Kayit-31', not: 'Güvenlik sorusu: ilk evcil hayvan' }, metadata: { serviceName: 'Notlu' } };
const notluEskiSummary = { v: 2, metadata: notluPayload.metadata, kullaniciAdi: 'selin', parola: true, guc: 'cok-guclu', iz: iz('Notlu-Kayit-31'), otp: false };
const notlu = withSummary(stored('kayit-notlu-eski-ozet', hlc(13), false, notluPayload), notluEskiSummary);

const cases = [
  { name: 'özetli kayıt', stored: github, summaryUsed: true, summary: githubSummary, payload: githubPayload },
  {
    name: 'özeti olmayan eski kayıt (parola sifre alanında)',
    stored: eski,
    summaryUsed: false,
    summary: { v: SUMMARY_VERSION, metadata: eskiPayload.metadata, kullaniciAdi: 'ali', parola: true, guc: 'zayif', iz: iz('123456'), otp: false },
    payload: eskiPayload,
  },
  { name: 'silme işareti', stored: silinmis, summaryUsed: false, summary: null, payload: null },
  {
    name: 'başka kaydın özeti taşınmış',
    stored: banka,
    summaryUsed: false,
    summary: { v: SUMMARY_VERSION, metadata: bankaPayload.metadata, kullaniciAdi: 'veli', parola: false, otp: true },
    payload: bankaPayload,
  },
  {
    name: 'önceki damganın özeti',
    stored: ayse,
    summaryUsed: false,
    summary: ayseSummary,
    payload: aysePayload,
  },
  { name: 'sonraki sürümün özeti', stored: gelecek, summaryUsed: true, summary: gelecekSummary, payload: gelecekPayload },
  {
    name: 'özetin şifreli metni bozuk',
    stored: bozukOzet,
    summaryUsed: false,
    summary: ayseSummary,
    payload: aysePayload,
  },
  { name: 'tam içerik bozuk, özet sağlam', stored: bozukKayit, summaryUsed: true, summary: bozukSummary, payload: null },
  { name: 'başka kayıtla aynı parola (iz aynı)', stored: isKaydi, summaryUsed: true, summary: isSummary, payload: isPayload },
  {
    name: 'önceki kuralın özeti (v 1, izsiz): uygulama yeniden kurar, iPhone ve Android özetten okur',
    stored: eskiKural,
    summaryUsed: true,
    summary: eskiKuralSummary,
    rebuilt: { v: SUMMARY_VERSION, metadata: eskiKuralPayload.metadata, kullaniciAdi: 'oya', parola: true, guc: 'zayif', iz: iz('Parola1!'), otp: false },
    payload: eskiKuralPayload,
  },
  {
    name: 'halin geçmişi ayrı şifreli (S7): tam içerik ve özet değişmeden okunur',
    stored: gecmisli,
    summaryUsed: true,
    summary: gecmisSummary,
    history: gecmisHistory,
    payload: gecmisPayload,
  },
  {
    name: 'notlu kayıt, önceki sürümün özeti (v 2, not bayrağı yok): uygulama yeniden kurar, iPhone ve Android özetten okur',
    stored: notlu,
    summaryUsed: true,
    summary: notluEskiSummary,
    rebuilt: { ...notluEskiSummary, v: SUMMARY_VERSION, not: true },
    payload: notluPayload,
  },
];

const file = {
  description: [
    'Yerel kasa deposu (codeyzer.kayitlar; KASA_VE_ANAHTARLAR.md 3.6, mimari 4.2): kayıtların JSON dizisi. Kayıt',
    '{ v: 1, id, hlc, deleted, iv, ciphertext, summaryIv?, summary?, historyIv?, history? }. ciphertext tam içerik: AES-256-GCM(kasa anahtarı, iv,',
    'JSON(payload) ya da silmede "null", aad = UTF-8 JSON ["codeyzer-local-v1", id, hlc, deleted]); şifreli metin ve etiket',
    '(16) birlikte, base64url. summary liste bilgisi (özet): AES-256-GCM(aynı anahtar, summaryIv, JSON(özet), aad = UTF-8 JSON',
    '["codeyzer-local-summary-v1", id, hlc, deleted, iv]); başka kayda, başka damgaya ve başka şifreli içeriğe taşınamaz.',
    'Özet { v, metadata, kullaniciAdi, parola (var mı), guc? (parolanın güç düzeyi, uygulamanın kuralıyla), iz? (parolanın',
    'yerel izi: aynı parolalı kayıtlar için aynı; HMAC-SHA256(HKDF-SHA256(kasa anahtarı, tuz boş, UTF-8 JSON',
    '["codeyzer-local-fingerprint-v1", "parola"], 32), UTF-8 parola)\'nın ilk 16 baytı, base64url), otp (var mı), passkey?',
    '(geçiş anahtarının özel anahtarsız alanları), not? (kaydın notu var: yalnız true yazılır; notun kendisi tam içerikte) }: gizli alan taşımaz. v uygulamanın özet kuralının sürümüdür (güç kuralı',
    'ya da alanlar değişince artar); alanlar yalnız genişler, okuyan bilmediği v\'yi ve alanı da okur. Uygulama eski v\'yi',
    'tam içerikten yeniden kurar (rebuilt), iPhone ve Android sürüme bakmaz. Özet yoksa ya da açılmıyorsa okuyan tam',
    'içerikten çıkarır (summaryUsed false). Silme işaretinin özeti yoktur. Bozuk tam içerik listede özetle görünür, açılınca',
    'okunamaz (payload null). history halin geçmişi (inceleme bulgusu S7; cihaz başına son değişikliğin damgası, kendi',
    'damgası dahil): AES-256-GCM(aynı anahtar, historyIv, JSON(damgalar), aad = UTF-8 JSON ["codeyzer-local-history-v1", id,',
    'hlc, deleted, iv]); isteğe bağlı, yalnız uygulama okur (beklenen: history), iPhone ve Android yok sayar.',
  ].join(' '),
  generator: 'test-verileri/yerel-kasa/uret.mjs (node:crypto; uygulamanın, Swift ve Kotlin kodunun dışında)',
  contexts: { record: RECORD_CONTEXT, summary: SUMMARY_CONTEXT, history: HISTORY_CONTEXT, fingerprint: FINGERPRINT_CONTEXT },
  fingerprintPurpose: FINGERPRINT_PURPOSE,
  summaryVersion: SUMMARY_VERSION,
  localKey: b64url(key),
  cases,
};
writeFileSync(new URL('./ornekler.json', import.meta.url), `${JSON.stringify(file, null, 2)}\n`);
console.log(`ornekler.json: ${cases.length} örnek`);
