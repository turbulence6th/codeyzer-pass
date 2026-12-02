/**
 * App Store Connect API ile mağaza girişi (iOS). Codeyzer Screen'in `tools/promo/promokit/store.py`'sinin
 * (Play, AppGallery) App Store karşılığı; aynı ilkeler:
 *
 * - Metnin tek kaynağı `magaza/app-store.md` (ayrıştırılır, sınırlar denetlenir; biçim bozulursa durur).
 * - Ekran görüntüleri `magaza/ekran-goruntuleri/app-store/<dil>/<iphone|ipad>/` (dosya adının sırası mağazadaki sıra).
 * - Varsayılan PROVA: sadece okur, App Store Connect'teki halle farkı yazar. Yazma yalnız `--commit` ile.
 *   İncelemeye gönderme yok (derleme seçimi ve gönderim ayrı iş).
 * - Anahtar depoda değil: `~/.config/codeyzer-promo/app-store-connect.json` (Screen'in mağaza anahtarlarının
 *   yanında; sadece sahibi okuyabilir, değilse çalışmaz). Anahtar ve jeton rapora, hata iletisine yazılmaz.
 * - Bağımlılık yok: Node'un crypto'su (ES256 JWT) ve fetch'i.
 *
 * Uç noktalar (Kasım 2026'da Apple'ın belgesinden doğrulandı): apps, appInfos (+ appInfoLocalizations,
 * primaryCategory, secondaryCategory, ageRatingDeclaration), appStoreVersions (+ appStoreVersionLocalizations,
 * appStoreReviewDetail). Ekran görüntüleri yeni App Asset Library ile (appScreenshotSets ve appScreenshots
 * kullanımdan kalktı): görsel kütüphaneye bir kez yüklenir (rezervasyon → imzalı PUT → `uploaded: true`),
 * sürümün yerelleştirmesine yerleştirilir (placement), sırası ayrı istekle verilir. Ölçüler ve gruplar sabit
 * yazılmaz, Apple'ın kataloğundan (`appAssetLibraryRefData`) okunur: Apple yeni cihaz eklediğinde değişir.
 */
import { createHash, createPrivateKey, sign } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { CRED_DIR, MagazaError, PROVA, bullets, chars, diffLine, fenced, fetchSend, imageInfo, isHttpsUrl, localeOf, probeUrl, readPrivateJson, splitSections, writePrivate } from './ortak.mjs';

export const API = 'https://api.appstoreconnect.apple.com';
export const LISTING = 'magaza/app-store.md';
export const SHOTS_DIR = 'magaza/ekran-goruntuleri/app-store';
export const PBXPROJ = 'ios/App/App.xcodeproj/project.pbxproj';
export const CRED_ENV = 'APP_STORE_CONNECT_JSON';
export const CONTACT_ENV = 'APP_STORE_INCELEME_JSON';

export const SETUP =
  'kurulum (bir kez): App Store Connect › Users and Access › Integrations › App Store Connect API › Team Keys › "+" ' +
  '(Access: App Manager) → anahtarı indir (AuthKey_XXXXXXXXXX.p8; sadece bir kez indirilebilir) ve sayfanın üstündeki ' +
  'Issuer ID’yi al → npm run magaza -- kurulum app-store <AuthKey_….p8> --issuer <Issuer ID>. Dosya taşınır, sadece ' +
  'sen okuyabilirsin; sohbete ya da depoya yapıştırma.';

// ── metin: tek kaynak magaza/app-store.md ──

/** Dil bölümündeki alanlar: başlık → API alanı. `on`: uygulama bilgisi (appInfo) mi sürüm mü. */
const FIELDS = {
  'Ad': { key: 'name', on: 'info', min: 2, max: 30, line: true },
  'Alt başlık': { key: 'subtitle', on: 'info', max: 30, line: true },
  'Gizlilik politikası adresi': { key: 'privacyPolicyUrl', on: 'info', url: true },
  'Tanıtım metni': { key: 'promotionalText', on: 'version', max: 170 },
  'Açıklama': { key: 'description', on: 'version', max: 4000 },
  'Anahtar kelimeler': { key: 'keywords', on: 'version', maxBytes: 100, line: true },
  'Yenilikler': { key: 'whatsNew', on: 'version', max: 4000 },
  'Destek adresi': { key: 'supportUrl', on: 'version', url: true },
  'Pazarlama adresi': { key: 'marketingUrl', on: 'version', url: true },
};
const FIELD_BY_KEY = Object.fromEntries(Object.values(FIELDS).map((f) => [f.key, f]));
const REQUIRED = ['name', 'description', 'keywords', 'supportUrl', 'privacyPolicyUrl'];

const SETTINGS = {
  'Paket kimliği': 'bundleId',
  'Birincil dil': 'primaryLocale',
  'Birincil kategori': 'primaryCategory',
  'İkinci kategori': 'secondaryCategory',
  'Telif': 'copyright',
  'Yayınlama': 'releaseType',
  'iPhone grubu': 'iphoneGroup',
  'iPad grubu': 'ipadGroup',
};

const LEVELS = ['NONE', 'INFREQUENT_OR_MILD', 'FREQUENT_OR_INTENSE', 'INFREQUENT', 'FREQUENT'];
/** Yaş derecelendirmesi beyanının alanları (Apple'ın AgeRatingDeclaration belgesi, Kasım 2026; datingAndRelationships ve
 * sharedLocation Aralık 2026'da App Store Connect'te boş bulundu: yanıtsız soru beyanı eksik bırakır). */
const AGE_FIELDS = {
  advertising: 'bool',
  ageAssurance: 'bool',
  datingAndRelationships: 'bool',
  gambling: 'bool',
  healthOrWellnessTopics: 'bool',
  lootBox: 'bool',
  messagingAndChat: 'bool',
  parentalControls: 'bool',
  sharedLocation: 'bool',
  socialMedia: 'bool',
  socialMediaAgeRestricted: 'bool',
  unrestrictedWebAccess: 'bool',
  userGeneratedContent: 'bool',
  alcoholTobaccoOrDrugUseOrReferences: LEVELS,
  contests: LEVELS,
  gamblingSimulated: LEVELS,
  gunsOrOtherWeapons: LEVELS,
  horrorOrFearThemes: LEVELS,
  matureOrSuggestiveThemes: LEVELS,
  medicalOrTreatmentInformation: LEVELS,
  profanityOrCrudeHumor: LEVELS,
  sexualContentGraphicAndNudity: LEVELS,
  sexualContentOrNudity: LEVELS,
  violenceCartoonOrFantasy: LEVELS,
  violenceRealistic: LEVELS,
  violenceRealisticProlongedGraphicOrSadistic: LEVELS,
  ageRatingOverrideV2: ['NONE', 'NINE_PLUS', 'THIRTEEN_PLUS', 'SIXTEEN_PLUS', 'EIGHTEEN_PLUS', 'UNRATED'],
};

/**
 * `{ settings, locales: { tr: {name, …}, 'en-US': {…} }, reviewNotes, ageRating }`. Tanınan bölümler katıdır
 * (bilinmeyen alan, kod bloğu olmayan alan, eksik zorunlu alan hata); başka `##` bölümleri açıklamadır, okunmaz.
 */
export function parseListing(text, file = LISTING) {
  const out = { settings: {}, locales: {}, reviewNotes: null, ageRating: null };
  for (const { title, body } of splitSections(text, '## ')) {
    const where = `${file} › ${title}`;
    const loc = localeOf(title);
    if (title === 'Ayarlar') {
      for (const [label, value] of bullets(body, where)) {
        const key = SETTINGS[label];
        if (!key) throw new MagazaError(`${where}: bilinmeyen ayar "${label}" (${Object.keys(SETTINGS).join(', ')})`);
        out.settings[key] = value;
      }
    } else if (loc) {
      if (out.locales[loc]) throw new MagazaError(`${where}: ${loc} dili iki kez var`);
      out.locales[loc] = parseLocale(body, where);
    } else if (title === 'İnceleme notları') {
      out.reviewNotes = fenced(body);
      if (out.reviewNotes === null) throw new MagazaError(`${where}: kod bloğu yok`);
    } else if (title === 'Yaş derecelendirmesi') {
      out.ageRating = {};
      for (const [key, raw] of bullets(body, where)) {
        if (!(key in AGE_FIELDS)) throw new MagazaError(`${where}: bilinmeyen alan "${key}"`);
        out.ageRating[key] = raw === 'true' ? true : raw === 'false' ? false : raw;
      }
    }
  }
  if (!out.settings.bundleId) throw new MagazaError(`${file}: "## Ayarlar" bölümünde "Paket kimliği" yok`);
  if (!Object.keys(out.locales).length) throw new MagazaError(`${file}: dil bölümü yok (ör. "## Türkçe (\`tr\`)")`);
  return out;
}

function parseLocale(body, where) {
  const t = {};
  for (const sub of splitSections(body, '### ')) {
    const name = sub.title.replace(/\s*\([^)]*\)\s*$/, '').trim();
    const field = FIELDS[name];
    if (!field) throw new MagazaError(`${where}: bilinmeyen alan "${name}" (${Object.keys(FIELDS).join(', ')})`);
    if (field.key in t) throw new MagazaError(`${where}: "${name}" iki kez var`);
    const value = fenced(sub.body);
    if (value === null) throw new MagazaError(`${where} › ${name}: kod bloğu yok`);
    t[field.key] = value;
  }
  const missing = REQUIRED.filter((k) => !(k in t));
  if (missing.length) {
    const names = missing.map((k) => Object.keys(FIELDS).find((n) => FIELDS[n].key === k));
    throw new MagazaError(`${where}: eksik alan: ${names.join(', ')}`);
  }
  return t;
}

/** Sınır ve biçim hataları; boş liste = geçerli. */
export function checkListing(listing) {
  const errs = [];
  const s = listing.settings;
  if (!/^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/.test(s.bundleId)) errs.push(`paket kimliği geçersiz: ${s.bundleId}`);
  if (!s.copyright) errs.push('Ayarlar › Telif yok (ör. `2026 Codeyzer`; App Store ister)');
  if (s.releaseType && !['MANUAL', 'AFTER_APPROVAL'].includes(s.releaseType))
    errs.push(`Ayarlar › Yayınlama: MANUAL ya da AFTER_APPROVAL (${s.releaseType})`);
  for (const k of ['primaryCategory', 'secondaryCategory'])
    if (s[k] && !/^[A-Z_]+$/.test(s[k])) errs.push(`Ayarlar › kategori kimliği büyük harfli olmalı (ör. PRODUCTIVITY): ${s[k]}`);
  if (!s.primaryCategory) errs.push('Ayarlar › Birincil kategori yok');
  if (s.primaryLocale && !listing.locales[s.primaryLocale]) errs.push(`Ayarlar › Birincil dil ${s.primaryLocale}: belgede bu dilin bölümü yok`);
  for (const [locale, t] of Object.entries(listing.locales)) {
    for (const [key, value] of Object.entries(t)) {
      const f = FIELD_BY_KEY[key];
      const at = `${locale}/${key}`;
      const len = chars(value);
      if (!value.trim()) errs.push(`${at}: boş`);
      if (value !== value.trim()) errs.push(`${at}: başında ya da sonunda boşluk var`);
      if (f.max && len > f.max) errs.push(`${at}: ${len} > ${f.max} karakter`);
      if (f.min && len < f.min) errs.push(`${at}: ${len} < ${f.min} karakter`);
      if (f.maxBytes && Buffer.byteLength(value) > f.maxBytes)
        errs.push(`${at}: ${Buffer.byteLength(value)} > ${f.maxBytes} bayt (Türkçe harf 2 bayt)`);
      if (f.line && value.includes('\n')) errs.push(`${at}: tek satır olmalı`);
      if (f.url && !isHttpsUrl(value)) errs.push(`${at}: https:// ile başlayan geçerli bir adres değil: ${value}`);
    }
    if (t.keywords) {
      const words = t.keywords.split(',');
      if (words.some((w) => w !== w.trim())) errs.push(`${locale}/keywords: virgülün yanında boşluk var (boşluk da 100 bayta sayılır)`);
      if (words.some((w) => !w.trim())) errs.push(`${locale}/keywords: boş sözcük (iki virgül yan yana ya da sonda virgül)`);
      const seen = new Set();
      for (const w of words.map((x) => x.trim().toLocaleLowerCase(locale))) {
        if (seen.has(w)) errs.push(`${locale}/keywords: "${w}" iki kez var`);
        seen.add(w);
      }
    }
  }
  if (listing.reviewNotes !== null && chars(listing.reviewNotes) > 4000) errs.push('inceleme notları 4000 karakteri aşıyor');
  for (const [key, value] of Object.entries(listing.ageRating ?? {})) {
    const type = AGE_FIELDS[key];
    if (type === 'bool' ? typeof value !== 'boolean' : !type.includes(value))
      errs.push(`yaş derecelendirmesi › ${key}: ${type === 'bool' ? 'true ya da false' : type.join(', ')} olmalı (${value})`);
  }
  return errs;
}

/** Xcode projesindeki MARKETING_VERSION (uygulama ve uzantı aynı olmalı). */
export function readMarketingVersion(pbxproj) {
  const text = fs.readFileSync(pbxproj, 'utf8');
  const versions = [...new Set([...text.matchAll(/MARKETING_VERSION = ([^;]+);/g)].map((m) => m[1].trim()))];
  if (versions.length !== 1) throw new MagazaError(`${pbxproj}: tek bir MARKETING_VERSION bekleniyordu (${versions.join(', ') || 'yok'}); --surum ile ver`);
  if (!/^\d+(\.\d+){0,2}$/.test(versions[0])) throw new MagazaError(`sürüm numarası App Store biçiminde değil: ${versions[0]}`);
  return versions[0];
}

// ── ekran görüntüleri ──

export const DEVICES = {
  iphone: { platform: 'IPHONE_APP_STORE', label: 'iPhone', setting: 'iphoneGroup' },
  ipad: { platform: 'IPAD_APP_STORE', label: 'iPad', setting: 'ipadGroup' },
};

/** `{ [dil]: { iphone?: [görsel], ipad?: [görsel] } }`. Klasörü olmayan dil ya da cihaz yoktur (dokunulmaz). */
export function collectScreenshots(dir, locales) {
  const out = {};
  if (!fs.existsSync(dir)) return out;
  const visible = (d) => fs.readdirSync(d).filter((f) => !f.startsWith('.'));
  const isDir = (d) => fs.statSync(d).isDirectory();
  for (const locale of visible(dir)) {
    if (!locales.includes(locale) || !isDir(path.join(dir, locale)))
      throw new MagazaError(`${dir}/${locale}: belgedeki bir dilin klasörü değil (${locales.join(', ')})`);
    for (const device of visible(path.join(dir, locale))) {
      const ddir = path.join(dir, locale, device);
      if (!DEVICES[device] || !isDir(ddir)) throw new MagazaError(`${ddir}: bilinmeyen cihaz klasörü (${Object.keys(DEVICES).join(', ')})`);
      const files = visible(ddir).sort();
      if (!files.length) throw new MagazaError(`${ddir}: klasör boş (görsellere dokunulmasın istiyorsan klasörü kaldır)`);
      (out[locale] ??= {})[device] = files.map((f) => imageInfo(path.join(ddir, f)));
    }
  }
  return out;
}

/**
 * Apple'ın kataloğundan App Store sürümünün ekran görüntüsü grupları: `[{ id, platform, maxCount, specs }]`.
 * Grup ve ölçü kimlikleri sabit yazılmaz (Apple yeni cihazla ekler).
 */
export function screenshotGroups(ref) {
  const type = ref.placementTypes?.find((p) => p.placementTypeId === 'APP_SCREENSHOT');
  const policy = ref.features?.find((f) => f.featureId === 'APP_STORE_VERSIONS')?.placementPolicies?.find((p) => p.placementType === 'APP_SCREENSHOT');
  if (!type) throw new MagazaError('App Store Connect’in görsel kataloğunda ekran görüntüsü (APP_SCREENSHOT) tanımı yok');
  const limits = new Map();
  for (const l of policy?.groupLimits ?? []) for (const g of l.groupIds ?? []) limits.set(g, l.maxCount);
  const platformOf = new Map((ref.placementProfileGroups ?? []).map((g) => [g.placementProfileGroupId, g.platform]));
  const specs = new Map((ref.imageSpecs ?? []).map((s) => [s.specId, s]));
  return (type.specMappings ?? [])
    .filter((m) => !limits.size || limits.has(m.placementGroupId))
    .map((m) => ({
      id: m.placementGroupId,
      platform: platformOf.get(m.placementGroupId),
      maxCount: limits.get(m.placementGroupId) ?? 10,
      specs: (m.specs ?? []).map((id) => specs.get(id)).filter(Boolean),
    }));
}

const dims = (s) => s.dimensions ?? {};
const sizeFits = (s, img) =>
  img.width >= dims(s).minWidth && img.width <= dims(s).maxWidth && img.height >= dims(s).minHeight && img.height <= dims(s).maxHeight;
const specFits = (s, img) =>
  sizeFits(s, img) &&
  (!s.compatiblePlacementTypes || s.compatiblePlacementTypes.includes('APP_SCREENSHOT')) &&
  (s.alphaAllowed || !img.alpha) &&
  (!s.mimeTypes || s.mimeTypes.includes(img.mime)) &&
  (!s.maxFileSize || img.size <= s.maxFileSize);

/** Bir cihaz klasörünün görsellerinin gideceği grup; uymayan görselin sebebini söyler. */
export function resolveGroup(groups, device, images, preferred, where) {
  const { platform, label, setting } = DEVICES[device];
  const own = groups.filter((g) => g.platform === platform);
  for (const img of images) {
    if (own.some((g) => g.specs.some((s) => specFits(s, img)))) continue;
    const sized = own.flatMap((g) => g.specs).filter((s) => sizeFits(s, img));
    if (!sized.length) {
      const accepted = [...new Set(own.flatMap((g) => g.specs.map((s) => `${dims(s).minWidth}×${dims(s).minHeight}`)))];
      throw new MagazaError(`${where}/${img.name}: ${img.width}×${img.height} App Store’un ${label} ekran görüntüsü ölçülerinden değil; kabul edilenler: ${accepted.join(', ')}`);
    }
    if (img.alpha && !sized.some((s) => s.alphaAllowed)) throw new MagazaError(`${where}/${img.name}: saydamlık (alfa kanalı) var; App Store alfasız görsel ister`);
    throw new MagazaError(`${where}/${img.name}: biçim ya da boyut kabul edilmiyor (${img.mime}, ${(img.size / 1048576).toFixed(1)} MB)`);
  }
  const fit = own.filter((g) => images.every((img) => g.specs.some((s) => specFits(s, img))));
  if (preferred) {
    const g = fit.find((x) => x.id === preferred);
    if (!g) throw new MagazaError(`${where}: Ayarlar › ${label} grubu ${preferred} bu görselleri almıyor; uyanlar: ${fit.map((x) => x.id).join(', ') || 'yok'}`);
    return g;
  }
  if (fit.length === 1) return fit[0];
  if (!fit.length) throw new MagazaError(`${where}: görseller tek bir gruba sığmıyor (hepsi aynı ölçüde olmalı)`);
  throw new MagazaError(`${where}: görseller birden çok gruba uyuyor (${fit.map((x) => x.id).join(', ')}); magaza/app-store.md › Ayarlar › "${label} grubu" ile birini seç (${setting})`);
}

// ── anahtar ──

export const credentialPath = (env = process.env) => env[CRED_ENV] || path.join(CRED_DIR, 'app-store-connect.json');
export const contactPath = (env = process.env) => env[CONTACT_ENV] || path.join(CRED_DIR, 'app-store-inceleme.json');

export function loadCredentials(p) {
  const c = readPrivateJson(p, SETUP);
  if (!c.issuer_id || !c.key_id || !String(c.private_key ?? '').includes('PRIVATE KEY'))
    throw new MagazaError(`${p}: issuer_id, key_id ve private_key olmalı — ${SETUP}`);
  return c;
}

/** İnceleme iletişim bilgisi: depoya girmez (depo açılacak); dosya yoksa null, App Store Connect'tekine dokunulmaz. */
export function loadContact(p) {
  if (!fs.existsSync(p)) return null;
  const c = readPrivateJson(p, '');
  for (const k of ['first_name', 'last_name', 'phone', 'email'])
    if (!c[k]) throw new MagazaError(`${p}: ${k} yok (npm run magaza -- iletisim app-store …)`);
  return c;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** İndirilen .p8'i doğrular, anahtarı güvenli yere yazar ve indirileni siler. Dönüş sır içermez. */
export function setupAppStore({ p8, issuer, keyId, dst = credentialPath() }) {
  if (!p8 || !fs.existsSync(p8)) throw new MagazaError(`anahtar dosyası yok: ${p8 ?? '(verilmedi)'} — ${SETUP}`);
  const pem = fs.readFileSync(p8, 'utf8');
  let key;
  try {
    key = createPrivateKey(pem);
  } catch {
    key = null;
  }
  if (key?.asymmetricKeyType !== 'ec' || key.asymmetricKeyDetails?.namedCurve !== 'prime256v1')
    throw new MagazaError(`${p8}: App Store Connect API anahtarı değil (P-256 özel anahtarı, AuthKey_XXXXXXXXXX.p8 bekleniyordu)`);
  const kid = keyId || path.basename(p8).match(/^AuthKey_([A-Z0-9]{10})\.p8$/)?.[1];
  if (!kid || !/^[A-Z0-9]{10}$/.test(kid)) throw new MagazaError('Key ID dosya adından okunamadı (AuthKey_XXXXXXXXXX.p8); --key-id ile ver');
  if (!UUID.test(issuer ?? '')) throw new MagazaError('Issuer ID bir UUID olmalı (App Store Connect › Integrations › App Store Connect API sayfasının üstünde); --issuer ile ver');
  writePrivate(dst, JSON.stringify({ issuer_id: issuer, key_id: kid, private_key: pem }, null, 2));
  fs.rmSync(p8);
  return `✓ App Store Connect anahtarı kaydedildi: ${dst} (sadece sen okuyabilirsin; indirilen ${path.basename(p8)} silindi)`;
}

export function setupContact({ firstName, lastName, phone, email, dst = contactPath() }) {
  if (!firstName || !lastName || !phone || !email) throw new MagazaError('--ad, --soyad, --telefon ve --eposta gerekli');
  if (!/^\+\d[\d ]{6,}$/.test(phone)) throw new MagazaError('telefon ülke koduyla yazılmalı (ör. +90 555 000 00 00)');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new MagazaError('e-posta geçersiz');
  writePrivate(dst, JSON.stringify({ first_name: firstName, last_name: lastName, phone, email }, null, 2));
  return `✓ İnceleme iletişim bilgisi kaydedildi: ${dst} (depoya girmez; bir sonraki --commit'te App Store Connect'e yazılır)`;
}

// ── JWT ve HTTP ──

const b64url = (b) => Buffer.from(b).toString('base64url');

/** ES256 jeton; Apple en çok 20 dakika ömür kabul eder. */
export function makeToken(cred, now = Date.now()) {
  const iat = Math.floor(now / 1000);
  const head = b64url(JSON.stringify({ alg: 'ES256', kid: cred.key_id, typ: 'JWT' }));
  const body = b64url(JSON.stringify({ iss: cred.issuer_id, iat, exp: iat + 19 * 60, aud: 'appstoreconnect-v1' }));
  const sig = sign('sha256', Buffer.from(`${head}.${body}`), { key: createPrivateKey(cred.private_key), dsaEncoding: 'ieee-p1363' });
  return `${head}.${body}.${b64url(sig)}`;
}

function describeError(raw) {
  try {
    const j = JSON.parse(raw.toString('utf8'));
    if (Array.isArray(j.errors)) return j.errors.map((e) => [e.title, e.detail].filter(Boolean).join(': ')).join(' · ');
  } catch {
    // JSON değil
  }
  return raw.toString('utf8').slice(0, 400);
}

const HINT = {
  401: ' (anahtar geçersiz ya da iptal edilmiş; Issuer ID ve Key ID’yi denetle)',
  403: ' (anahtarın rolü yetmiyor: App Manager ya da Admin olmalı)',
};

export class Api {
  constructor(cred, { send = fetchSend, now = Date.now, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
    this.cred = cred;
    this.send = send;
    this.now = now;
    this.sleep = sleep;
    this.token = null;
    this.tokenAt = 0;
  }

  bearer() {
    const t = this.now();
    if (!this.token || t - this.tokenAt > 15 * 60_000) {
      this.token = makeToken(this.cred, t);
      this.tokenAt = t;
    }
    return this.token;
  }

  /** API ya da imzalı yükleme adresi (`auth: false`: jeton gönderilmez, adresin sorgusu iletiye yazılmaz). */
  async request(method, target, { json, data, headers = {}, auth = true } = {}) {
    const url = target.startsWith('https://') ? target : API + target;
    const h = { ...headers };
    if (auth) h.Authorization = `Bearer ${this.bearer()}`;
    let body = data;
    if (json !== undefined) {
      body = JSON.stringify(json);
      h['Content-Type'] = 'application/json';
    }
    for (let attempt = 0; ; attempt++) {
      const { status, body: raw } = await this.send(method, url, h, body);
      if ((status === 429 || status >= 500) && method === 'GET' && attempt < 2) {
        await this.sleep(2000 * (attempt + 1));
        continue;
      }
      if (status >= 400) {
        const where = auth ? `${method} ${url.replace(API, '').split('?')[0]}` : `${method} yükleme adresi (${new URL(url).host})`;
        throw new MagazaError(`${where}: HTTP ${status} — ${describeError(raw)}${HINT[status] ?? ''}`, status);
      }
      if (!auth) return raw;
      return raw.length ? JSON.parse(raw.toString('utf8')) : {};
    }
  }

  get(p) {
    return this.request('GET', p);
  }
  post(p, json) {
    return this.request('POST', p, { json });
  }
  patch(p, json) {
    return this.request('PATCH', p, { json });
  }
  del(p) {
    return this.request('DELETE', p);
  }

  /** Sayfalı listeyi sonuna kadar okur (`links.next`). */
  async getAll(p) {
    const data = [];
    const included = [];
    for (let url = p; url; ) {
      const r = await this.get(url);
      data.push(...(Array.isArray(r.data) ? r.data : []));
      included.push(...(r.included ?? []));
      url = r.links?.next;
    }
    return { data, included };
  }
}

// ── eşitleme: oku, farkı yaz, --commit ile uygula ──

const EDITABLE_INFO = ['PREPARE_FOR_SUBMISSION', 'DEVELOPER_REJECTED', 'REJECTED', 'READY_FOR_REVIEW'];
const EDITABLE_VERSION = ['PREPARE_FOR_SUBMISSION', 'DEVELOPER_REJECTED', 'REJECTED', 'METADATA_REJECTED', 'INVALID_BINARY', 'READY_FOR_REVIEW'];
/** Bir kez yayına çıkmış sürümün durumları: varsa sıradaki sürüm ilk sürüm değildir ("Yenilikler" yazılabilir). */
const RELEASED = [
  'READY_FOR_DISTRIBUTION', 'READY_FOR_SALE', 'REPLACED_WITH_NEW_VERSION', 'PENDING_DEVELOPER_RELEASE', 'PENDING_APPLE_RELEASE',
  'PROCESSING_FOR_DISTRIBUTION', 'PROCESSING_FOR_APP_STORE', 'ACCEPTED', 'DEVELOPER_REMOVED_FROM_SALE', 'REMOVED_FROM_SALE',
];
const stateOf = (r) => r.attributes?.appVersionState ?? r.attributes?.state ?? r.attributes?.appStoreState;
const rel = (type, id) => ({ data: { type, id } });

function pick(t, on) {
  return Object.fromEntries(Object.entries(t).filter(([k]) => FIELD_BY_KEY[k].on === on));
}

/**
 * Var olan yerelleştirmede sadece değişen alan yazılır (PATCH); olmayan dil oluşturulur (POST). Oluşturmadan
 * önce yeniden bakılır (`refetch`): Apple yeni dilin uygulama bilgisi açılınca düzenlenebilir sürümün aynı dilini
 * boş olarak kendisi açar, ikinci POST 409 "already exists" alırdı (Kasım 2026).
 */
function planLocalization({ api, rep, ops, label, locale, have, want, type, parent, target, refetch }) {
  rep.push(`${locale}${have ? '' : ' (YENİ dil)'} · ${label}:`);
  const changed = {};
  for (const [k, v] of Object.entries(want)) {
    rep.push(diffLine(`${locale} ${k}`, have?.attributes?.[k], v));
    if ((have?.attributes?.[k] ?? '') !== v) changed[k] = v;
  }
  if (!have) {
    ops.push({
      label: `${locale} ${label} oluşturuldu`,
      run: async (ctx) => {
        const now = refetch ? (await refetch(ctx))[locale] : null;
        if (now) {
          if (target) target.id = now.id;
          const diff = Object.fromEntries(Object.entries(want).filter(([k, v]) => (now.attributes?.[k] ?? '') !== v));
          if (Object.keys(diff).length) await api.patch(`/v1/${type}/${now.id}`, { data: { type, id: now.id, attributes: diff } });
          return `${locale} ${label} yazıldı (Apple dili kendisi açmıştı)`;
        }
        const r = await api.post(`/v1/${type}`, { data: { type, attributes: { locale, ...want }, relationships: parent(ctx) } });
        if (target) target.id = r.data.id;
      },
    });
  } else if (Object.keys(changed).length) {
    ops.push({ label: `${locale} ${label} güncellendi (${Object.keys(changed).join(', ')})`, run: () => api.patch(`/v1/${type}/${have.id}`, { data: { type, id: have.id, attributes: changed } }) });
  }
}

const byLocale = (list) => Object.fromEntries(list.map((x) => [x.attributes.locale, x]));

async function findApp(api, bundleId) {
  const { data } = await api.getAll(`/v1/apps?filter[bundleId]=${encodeURIComponent(bundleId)}&limit=200`);
  const app = data.find((a) => a.attributes.bundleId === bundleId);
  if (!app)
    throw new MagazaError(`App Store Connect’te ${bundleId} paket kimliğiyle uygulama yok — önce kaydı aç: Apps › "+" › New App (iOS, paket kimliği ${bundleId})`);
  return app;
}

async function planAppInfo({ api, app, listing, rep, ops }) {
  const infos = (await api.getAll(`/v1/apps/${app.id}/appInfos`)).data;
  const info = infos.find((i) => EDITABLE_INFO.includes(stateOf(i)));
  if (!info) {
    rep.push(`uygulama bilgisi şu an düzenlenemez (${infos.map(stateOf).join(', ')}): ad, alt başlık, gizlilik adresi, kategori ve yaş derecelendirmesi atlandı`);
    return;
  }
  const locs = byLocale((await api.getAll(`/v1/appInfos/${info.id}/appInfoLocalizations`)).data);
  for (const [locale, t] of Object.entries(listing.locales)) {
    planLocalization({
      api, rep, ops, locale, label: 'uygulama bilgisi', have: locs[locale], want: pick(t, 'info'),
      type: 'appInfoLocalizations', parent: () => ({ appInfo: rel('appInfos', info.id) }),
      refetch: async () => byLocale((await api.getAll(`/v1/appInfos/${info.id}/appInfoLocalizations`)).data),
    });
  }
  for (const locale of Object.keys(locs)) if (!listing.locales[locale]) rep.push(`${locale}: App Store Connect’te var, belgede yok — dokunulmaz`);

  const s = listing.settings;
  const primary = (await getOrNull(api, `/v1/appInfos/${info.id}/primaryCategory`))?.id ?? null;
  const secondary = (await getOrNull(api, `/v1/appInfos/${info.id}/secondaryCategory`))?.id ?? null;
  const wantSecondary = s.secondaryCategory ?? null;
  if (primary === s.primaryCategory && secondary === wantSecondary) {
    rep.push(`kategori: ${primary}${secondary ? ' / ' + secondary : ''} (aynı)`);
  } else {
    rep.push(`kategori: ${primary ?? 'yok'} / ${secondary ?? 'yok'} → ${s.primaryCategory} / ${wantSecondary ?? 'yok'}`);
    ops.push({
      label: 'kategori yazıldı',
      run: () =>
        api.patch(`/v1/appInfos/${info.id}`, {
          data: {
            type: 'appInfos', id: info.id,
            relationships: {
              primaryCategory: rel('appCategories', s.primaryCategory),
              secondaryCategory: { data: wantSecondary ? { type: 'appCategories', id: wantSecondary } : null },
            },
          },
        }),
    });
  }

  if (listing.ageRating) {
    const decl = await getOrNull(api, `/v1/appInfos/${info.id}/ageRatingDeclaration`);
    const changed = Object.fromEntries(Object.entries(listing.ageRating).filter(([k, v]) => decl?.attributes?.[k] !== v));
    const keys = Object.keys(changed);
    if (!decl) rep.push('yaş derecelendirmesi: App Store Connect’te beyan yok (uygulama bilgisiyle oluşur) — atlandı');
    else if (!keys.length) rep.push('yaş derecelendirmesi: aynı');
    else {
      rep.push(`yaş derecelendirmesi: ${keys.length} alan değişiyor`);
      for (const k of keys) rep.push(`  ${k}: ${JSON.stringify(decl.attributes?.[k] ?? null)} → ${JSON.stringify(changed[k])}`);
      ops.push({ label: 'yaş derecelendirmesi yazıldı', run: () => api.patch(`/v1/ageRatingDeclarations/${decl.id}`, { data: { type: 'ageRatingDeclarations', id: decl.id, attributes: changed } }) });
    }
  }
}

async function planVersion({ api, app, version, listing, shots, contact, rep, ops, first }) {
  const s = listing.settings;
  const want = { versionString: version.want, copyright: s.copyright, ...(s.releaseType ? { releaseType: s.releaseType } : {}) };
  rep.push(`sürüm ${version.current ? `${version.current.attributes.versionString} (${stateOf(version.current)})` : '(yeni)'}${first ? ' · ilk sürüm' : ''}:`);
  if (version.current) {
    const changed = {};
    for (const [k, v] of Object.entries(want)) {
      rep.push(diffLine(k, version.current.attributes[k], v));
      if (version.current.attributes[k] !== v) changed[k] = v;
    }
    const id = version.current.id;
    if (Object.keys(changed).length)
      ops.push({ label: `sürüm güncellendi (${Object.keys(changed).join(', ')})`, run: () => api.patch(`/v1/appStoreVersions/${id}`, { data: { type: 'appStoreVersions', id, attributes: changed } }) });
  }
  const vid = version.current?.id;
  const locs = vid ? byLocale((await api.getAll(`/v1/appStoreVersions/${vid}/appStoreVersionLocalizations`)).data) : {};
  const targets = {};
  for (const [locale, t] of Object.entries(listing.locales)) {
    const w = pick(t, 'version');
    if (first && 'whatsNew' in w) {
      delete w.whatsNew;
      rep.push(`${locale} whatsNew: ilk sürümde yazılamaz (Apple) — atlandı`);
    }
    targets[locale] = { id: locs[locale]?.id ?? null, isNew: !locs[locale] };
    planLocalization({
      api, rep, ops, locale, label: 'sürüm metinleri', have: locs[locale], want: w, target: targets[locale],
      type: 'appStoreVersionLocalizations', parent: (ctx) => ({ appStoreVersion: rel('appStoreVersions', vid ?? ctx.versionId) }),
      refetch: async (ctx) => byLocale((await api.getAll(`/v1/appStoreVersions/${vid ?? ctx.versionId}/appStoreVersionLocalizations`)).data),
    });
  }
  for (const locale of Object.keys(locs)) if (!listing.locales[locale]) rep.push(`${locale}: sürümde var, belgede yok — dokunulmaz`);

  await planReview({ api, vid, listing, contact, rep, ops });
  await planScreenshots({ api, app, listing, shots, targets, rep, ops });
}

/** İlişkili tek kaynak; hiç oluşturulmamışsa Apple `data: null` ya da 404 döner. */
async function getOrNull(api, p) {
  try {
    return (await api.get(p)).data ?? null;
  } catch (e) {
    if (e.status === 404) return null;
    throw e;
  }
}

async function planReview({ api, vid, listing, contact, rep, ops }) {
  const have = vid ? await getOrNull(api, `/v1/appStoreVersions/${vid}/appStoreReviewDetail`) : null;
  const want = { demoAccountRequired: false };
  if (listing.reviewNotes !== null) want.notes = listing.reviewNotes;
  const contactWant = contact
    ? { contactFirstName: contact.first_name, contactLastName: contact.last_name, contactPhone: contact.phone, contactEmail: contact.email }
    : {};
  rep.push(`inceleme bilgisi${have ? '' : ' (YENİ)'}:`);
  const changed = {};
  for (const [k, v] of Object.entries(want)) {
    rep.push(diffLine(k, have?.attributes?.[k], v));
    if ((have?.attributes?.[k] ?? '') !== v) changed[k] = v;
  }
  const contactChanged = Object.keys(contactWant).filter((k) => (have?.attributes?.[k] ?? '') !== contactWant[k]);
  for (const k of contactChanged) changed[k] = contactWant[k];
  const filled = ['contactFirstName', 'contactLastName', 'contactPhone', 'contactEmail'].every((k) => have?.attributes?.[k]);
  // değerler rapora yazılmaz (kişisel bilgi)
  rep.push(contact ? `  iletişim: bu bilgisayardaki dosyadan (${contactChanged.length ? 'değişiyor' : 'aynı'})` : `  iletişim: dosya yok — App Store Connect’te ${filled ? 'dolu, dokunulmaz' : 'BOŞ ⚠ inceleme ister (npm run magaza -- iletisim app-store …)'}`);
  if (!Object.keys(changed).length) return;
  if (have) {
    ops.push({ label: `inceleme bilgisi güncellendi (${Object.keys(changed).map((k) => (k.startsWith('contact') ? 'iletişim' : k)).filter((k, i, a) => a.indexOf(k) === i).join(', ')})`, run: () => api.patch(`/v1/appStoreReviewDetails/${have.id}`, { data: { type: 'appStoreReviewDetails', id: have.id, attributes: changed } }) });
  } else {
    ops.push({ label: 'inceleme bilgisi oluşturuldu', run: (ctx) => api.post('/v1/appStoreReviewDetails', { data: { type: 'appStoreReviewDetails', attributes: { ...want, ...contactWant }, relationships: { appStoreVersion: rel('appStoreVersions', vid ?? ctx.versionId) } } }) });
  }
}

async function currentPlacements(api, locId) {
  const r = await api.getAll(`/v1/appStoreVersionLocalizations/${locId}/placements?filter[placementType]=APP_SCREENSHOT&include=image&sort=placementGroupPosition&limit=200`);
  const images = new Map(r.included.filter((x) => x.type === 'appAssetLibraryImages').map((x) => [x.id, x]));
  return r.data.map((p) => {
    const imageId = p.relationships?.image?.data?.id ?? null;
    const a = images.get(imageId)?.attributes ?? {};
    return { id: p.id, group: p.attributes.placementGroup, imageId, ref: a.referenceName ?? a.fileName ?? null };
  });
}

async function planScreenshots({ api, app, listing, shots, targets, rep, ops }) {
  const anyLocal = Object.values(shots).some((d) => Object.keys(d).length);
  const anyRemote = Object.values(targets).some((t) => !t.isNew);
  if (!anyLocal && !anyRemote) {
    rep.push('ekran görüntüleri: yerelde yok, App Store Connect’te yok ⚠ inceleme iPhone ve iPad için en az birer görsel ister');
    return;
  }
  const ref = (await api.get('/v1/appAssetLibraryRefData')).data?.[0]?.attributes;
  if (!ref) throw new MagazaError('App Store Connect görsel kataloğunu vermedi (appAssetLibraryRefData boş)');
  const groups = screenshotGroups(ref);
  const platformOf = new Map(groups.map((g) => [g.id, g.platform]));
  let libraryId = null;
  const library = async () => (libraryId ??= (await api.get(`/v1/apps/${app.id}/assetLibrary`)).data.id);

  for (const locale of Object.keys(listing.locales)) {
    const target = targets[locale];
    const remote = target.isNew ? [] : await currentPlacements(api, target.id);
    for (const [device, d] of Object.entries(DEVICES)) {
      const where = `${SHOTS_DIR}/${locale}/${device}`;
      const mine = remote.filter((p) => platformOf.get(p.group) === d.platform);
      const images = shots[locale]?.[device];
      if (!images) {
        rep.push(`  ${locale} ${d.label} ekran görüntüleri: App Store Connect’te ${mine.length} — yerelde klasör yok, dokunulmaz${mine.length ? '' : ' ⚠ inceleme en az bir görsel ister'}`);
        continue;
      }
      const group = resolveGroup(groups, device, images, listing.settings[d.setting], where);
      if (images.length > group.maxCount) throw new MagazaError(`${where}: ${images.length} görsel; ${group.id} en çok ${group.maxCount} alır`);
      const have = mine.filter((p) => p.group === group.id);
      const same = have.length === images.length && have.every((p, i) => p.ref === images[i].ref);
      const others = mine.filter((p) => p.group !== group.id);
      const extra = others.length ? ` · başka ${d.label} grubunda ${others.length} görsel var, dokunulmaz` : '';
      if (same) {
        rep.push(`  ${locale} ${d.label} ekran görüntüleri (${group.id}): aynı (${images.length})${extra}`);
        continue;
      }
      rep.push(`  ${locale} ${d.label} ekran görüntüleri (${group.id}): App Store Connect’te ${have.length} → yeni ${images.length} (${images.map((i) => i.name).join(', ')})${extra}`);
      ops.push({
        label: `${locale} ${d.label} ekran görüntüleri yerleştirildi (${images.length})`,
        run: async () => replaceScreenshots({ api, libraryId: await library(), locId: target.id, group, images, have }),
      });
    }
  }
}

/** Önce yükler (hata olursa sayfa değişmemiş olur), sonra eski yerleşimleri yenileriyle değiştirir ve sıralar. */
async function replaceScreenshots({ api, libraryId, locId, group, images, have }) {
  const ids = [];
  for (const img of images) ids.push(await ensureImage(api, libraryId, img, group));
  for (const p of have) await api.del(`/v1/appAssetLibraryPlacements/${p.id}`);
  const placed = [];
  for (const id of ids) {
    const r = await api.post('/v1/appAssetLibraryPlacements', {
      data: {
        type: 'appAssetLibraryPlacements',
        attributes: { placementType: 'APP_SCREENSHOT', placementGroup: group.id },
        relationships: { image: rel('appAssetLibraryImages', id), appStoreVersionLocalization: rel('appStoreVersionLocalizations', locId) },
      },
    });
    placed.push(r.data.id);
  }
  if (placed.length > 1) {
    await api.post('/v1/appAssetLibraryPlacementOrderingRequests', {
      data: {
        type: 'appAssetLibraryPlacementOrderingRequests',
        attributes: { placementGroup: group.id },
        relationships: {
          orderedPlacements: { data: placed.map((id) => ({ type: 'appAssetLibraryPlacements', id })) },
          appStoreVersionLocalization: rel('appStoreVersionLocalizations', locId),
        },
      },
    });
  }
  // artık hiçbir yerde kullanılmayan eski görseller kütüphaneden silinir (yayındaki sürümünkiler kullanımdadır, kalır)
  for (const imageId of new Set(have.map((p) => p.imageId))) {
    if (!imageId || ids.includes(imageId)) continue;
    try {
      const left = await api.getAll(`/v1/appAssetLibraryImages/${imageId}/placements`);
      if (!left.data.length) await api.del(`/v1/appAssetLibraryImages/${imageId}`);
    } catch {
      // temizlik: silinemeyen eski görsel kütüphanede kalır, sayfayı etkilemez
    }
  }
}

/** Aynı içerik (adı içeriğin özetini taşır) kütüphanede varsa yeniden yüklenmez. */
async function ensureImage(api, libraryId, img, group) {
  const found = (await api.getAll(`/v1/appAssetLibraries/${libraryId}/images?filter[referenceName]=${encodeURIComponent(img.ref)}`)).data.filter(
    (i) => !['FAILED', 'ARCHIVED', 'AWAITING_UPLOAD', 'REJECTED'].includes(i.attributes.state),
  );
  if (found.length) return waitImage(api, found[0].id, img, group);
  const bytes = fs.readFileSync(img.file);
  if (createHash('sha256').update(bytes).digest('hex') !== img.sha256) throw new MagazaError(`${img.file}: prova ile yükleme arasında dosya değişti; yeniden çalıştır`);
  const r = await api.post('/v1/appAssetLibraryImages', {
    data: {
      type: 'appAssetLibraryImages',
      attributes: { fileName: img.ref, fileSize: img.size, category: 'APP_SCREENSHOTS_AND_PREVIEWS', referenceName: img.ref },
      relationships: { assetLibrary: rel('appAssetLibraries', libraryId) },
    },
  });
  const id = r.data.id;
  for (const op of r.data.attributes.uploadOperations ?? []) {
    const headers = Object.fromEntries((op.requestHeaders ?? []).map((h) => [h.name, h.value]));
    await api.request(op.method || 'PUT', op.url, { data: bytes.subarray(op.offset, op.offset + op.length), headers, auth: false });
  }
  await api.patch(`/v1/appAssetLibraryImages/${id}`, { data: { type: 'appAssetLibraryImages', id, attributes: { uploaded: true } } });
  return waitImage(api, id, img, group);
}

async function waitImage(api, id, img, group, timeoutMs = 10 * 60_000) {
  const start = api.now();
  for (;;) {
    const a = (await api.get(`/v1/appAssetLibraryImages/${id}`)).data.attributes;
    if (a.state === 'FAILED')
      throw new MagazaError(`${img.name}: App Store Connect görseli işleyemedi — ${(a.stateDetails ?? []).map((x) => x.description ?? x.code ?? JSON.stringify(x)).join(' · ') || 'sebep verilmedi'}`);
    if (!['AWAITING_UPLOAD', 'UPLOAD_COMPLETE'].includes(a.state)) {
      if (a.specId && !group.specs.some((s) => s.specId === a.specId))
        throw new MagazaError(`${img.name}: Apple görseli başka bir ölçüye eşledi (${a.specId}); ${group.id} grubu almaz`);
      return id;
    }
    if (api.now() - start > timeoutMs) throw new MagazaError(`${img.name}: işlenmesi 10 dakikayı geçti (${a.state}); biraz sonra aynı komutu yeniden çalıştır`);
    await api.sleep(3000);
  }
}

/**
 * Okur, farkı rapora yazar; `commit` ise işlemleri sırayla uygular. Düzenlenebilir iOS sürümü yoksa provada
 * "oluşturulacak" der, commit'te önce sürümü oluşturur, sonra onun üstünden yeniden okur.
 */
export async function syncAppStore({ api, listing, shots = {}, contact = null, version, commit = false, probe = probeUrl }) {
  const rep = [];
  const app = await findApp(api, listing.settings.bundleId);
  rep.push(`App Store Connect · ${app.attributes.name} · ${listing.settings.bundleId} (uygulama ${app.id}, birincil dil ${app.attributes.primaryLocale ?? '?'})`);
  const primary = app.attributes.primaryLocale;
  if (primary && !listing.locales[primary]) throw new MagazaError(`uygulamanın birincil dili ${primary}; belgede bu dilin bölümü yok`);
  const wantPrimary = listing.settings.primaryLocale;
  const switchPrimary = Boolean(wantPrimary && wantPrimary !== primary);
  if (switchPrimary) rep.push(`birincil dil: ${primary ?? 'yok'} → ${wantPrimary}`);

  const ops = [];
  await planAppInfo({ api, app, listing, rep, ops });

  const versions = (await api.getAll(`/v1/apps/${app.id}/appStoreVersions?filter[platform]=IOS&limit=200`)).data;
  let current = versions.find((v) => EDITABLE_VERSION.includes(stateOf(v))) ?? null;
  const first = !versions.some((v) => v !== current && RELEASED.includes(stateOf(v)));
  if (!current) {
    const busy = versions.find((v) => ['WAITING_FOR_REVIEW', 'IN_REVIEW', 'PENDING_APPLE_RELEASE', 'PENDING_DEVELOPER_RELEASE', 'PROCESSING_FOR_DISTRIBUTION', 'WAITING_FOR_EXPORT_COMPLIANCE'].includes(stateOf(v)));
    if (busy) throw new MagazaError(`sürüm ${busy.attributes.versionString} şu an ${stateOf(busy)}: metinler değiştirilemez (incelemeden çekmek App Store Connect’te)`);
    rep.push(`sürüm: düzenlenebilir iOS sürümü yok → ${version} oluşturulacak`);
    if (commit) {
      const r = await api.post('/v1/appStoreVersions', {
        data: {
          type: 'appStoreVersions',
          attributes: { platform: 'IOS', versionString: version, copyright: listing.settings.copyright, ...(listing.settings.releaseType ? { releaseType: listing.settings.releaseType } : {}) },
          relationships: { app: rel('apps', app.id) },
        },
      });
      rep.push(`✓ sürüm ${version} oluşturuldu`);
      current = r.data;
    }
  }
  await planVersion({ api, app, version: { current, want: version }, listing, shots, contact, rep, ops, first });
  // Birincil dil en son değişir: yeni birincil dilin uygulama bilgisi ve sürüm metinleri önce kurulur (çevirisi olmayan
  // ülkede birincil dilin sayfası gösterilir, eksik kalmamalı)
  if (switchPrimary)
    ops.push({ label: `birincil dil ${wantPrimary} yapıldı`, run: () => api.patch(`/v1/apps/${app.id}`, { data: { type: 'apps', id: app.id, attributes: { primaryLocale: wantPrimary } } }) });

  if (!commit) {
    const urls = [...new Set(Object.values(listing.locales).flatMap((t) => [t.supportUrl, t.privacyPolicyUrl, t.marketingUrl].filter(Boolean)))];
    for (const url of urls) {
      const problem = await probe(url);
      if (problem) rep.push(`⚠ ${url}: ${problem} — inceleme bu adresi açar, yayında olmalı`);
    }
    rep.push(ops.length ? `${ops.length} değişiklik yazılacak.` : 'Değişiklik yok.');
    rep.push(PROVA);
    return rep;
  }
  for (const op of ops) {
    const done = await op.run({ versionId: current?.id });
    rep.push(`✓ ${typeof done === 'string' ? done : op.label}`);
  }
  rep.push(ops.length ? '✓ App Store Connect güncellendi — incelemeye GÖNDERİLMEDİ (derleme seçilip App Store Connect’ten gönderilir).' : 'Değişiklik yok.');
  return rep;
}

/** CLI ve testlerin ortak girişi: belgeyi ve görselleri anahtardan önce denetler. */
export async function runAppStore({ root = process.cwd(), commit = false, version, env = process.env, api, probe } = {}) {
  const listing = parseListing(fs.readFileSync(path.join(root, LISTING), 'utf8'));
  const errs = checkListing(listing);
  if (errs.length) throw new MagazaError(`mağaza metni (${LISTING}):\n  - ${errs.join('\n  - ')}`);
  const shots = collectScreenshots(path.join(root, SHOTS_DIR), Object.keys(listing.locales));
  const want = version ?? readMarketingVersion(path.join(root, PBXPROJ));
  const client = api ?? new Api(loadCredentials(credentialPath(env)));
  return syncAppStore({ api: client, listing, shots, contact: loadContact(contactPath(env)), version: want, commit, probe });
}
