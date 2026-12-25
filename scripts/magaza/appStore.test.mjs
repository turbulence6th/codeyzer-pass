// @vitest-environment node
/**
 * App Store Connect istemcisi: belge, anahtar, JWT ve bellekteki sahte App Store Connect'e karşı prova ve
 * yazma. Ağ yok; sahte sunucu Apple'ın JSON:API biçimini ve App Asset Library akışını (rezervasyon → imzalı
 * PUT → uploaded → işlenme) taklit eder ve her isteği kaydeder.
 */
import { createPublicKey, generateKeyPairSync, verify } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  Api,
  checkListing,
  collectScreenshots,
  loadCredentials,
  makeToken,
  parseListing,
  resolveGroup,
  runAppStore,
  screenshotGroups,
  setupAppStore,
  setupContact,
} from './appStore.mjs';
import { MagazaError, POSIX_MODES, PROVA, readImageHeader } from './ortak.mjs';

const ROOT = path.resolve(import.meta.dirname, '../..');
const REAL_DOC = fs.readFileSync(path.join(ROOT, 'magaza/app-store.md'), 'utf8');

const IPHONE = 'IPHONE_DYNAMIC_ISLAND_LARGE_PROFILE';
const IPAD = 'IPAD_13_PROFILE';
const spec = (specId, w, h) => ({
  specId, shortName: `i${w}x${h}`, dimensions: { minWidth: w, maxWidth: w, minHeight: h, maxHeight: h },
  compatiblePlacementTypes: ['APP_SCREENSHOT', 'IMESSAGE_APP_SCREENSHOT'], alphaAllowed: false,
  fileExtensions: ['.jpg', '.jpeg', '.png'], mimeTypes: ['image/jpeg', 'image/png'], maxFileSize: 524288000,
});
const REF = {
  features: [{ featureId: 'APP_STORE_VERSIONS', placementPolicies: [{ placementType: 'APP_SCREENSHOT', groupLimits: [{ groupIds: [IPHONE, IPAD, 'IPHONE_OLD'], maxCount: 10 }] }] }],
  placementProfileGroups: [
    { placementProfileGroupId: IPHONE, platform: 'IPHONE_APP_STORE', displayClassId: 'IPHONE_DYNAMIC_ISLAND_LARGE_DISPLAY' },
    { placementProfileGroupId: 'IPHONE_OLD', platform: 'IPHONE_APP_STORE', displayClassId: 'IPHONE_HOME_BUTTON_LARGE_DISPLAY' },
    { placementProfileGroupId: IPAD, platform: 'IPAD_APP_STORE', displayClassId: 'IPAD_13_DISPLAY' },
  ],
  imageSpecs: [spec('s1320', 1320, 2868), spec('s1242', 1242, 2208), spec('s2064', 2064, 2752)],
  placementTypes: [{
    placementTypeId: 'APP_SCREENSHOT', acceptsAssetCategories: ['APP_SCREENSHOTS_AND_PREVIEWS'],
    specMappings: [{ placementGroupId: IPHONE, specs: ['s1320'] }, { placementGroupId: 'IPHONE_OLD', specs: ['s1242'] }, { placementGroupId: IPAD, specs: ['s2064'] }],
  }],
  displayClasses: [],
};

// ── yardımcılar ──

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(zlib.crc32(body));
  return Buffer.concat([len, body, crc]);
}
/** Başlığı gerçek, içeriği tohuma göre farklı bir PNG (araç görüntüyü çözmez, sadece başlığı okur). */
function png(w, h, seed = 'a', { alpha = false } = {}) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = alpha ? 6 : 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', Buffer.from(seed)), chunk('IEND', Buffer.alloc(0))]);
}

function ecKey() {
  return generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey.export({ type: 'pkcs8', format: 'pem' });
}
// Örnek değerler: gerçek bir hesaba ait değildir (açık depoya girer; LISANS_VE_GUVEN.md 7)
const CRED = { issuer_id: '11111111-2222-4333-8444-555555555555', key_id: 'ABCDE12345', private_key: ecKey() };

const DOC = `# deneme

## Ayarlar

- Paket kimliği: \`com.codeyzer.pass\`
- Birincil kategori: \`PRODUCTIVITY\`
- İkinci kategori: \`UTILITIES\`
- Telif: \`2026 Codeyzer\`
- Yayınlama: \`MANUAL\`

## Türkçe (\`tr\`)

### Ad (30)

\`\`\`text
Codeyzer Pass
\`\`\`

### Alt başlık (30)

\`\`\`text
Sunucusuz parola yöneticisi
\`\`\`

### Açıklama (4000)

\`\`\`text
Birinci satır.

## başlık değil, açıklamanın parçası
\`\`\`

### Anahtar kelimeler (100 bayt)

\`\`\`text
şifre,kasa
\`\`\`

### Destek adresi

\`\`\`text
https://pass.codeyzer.com/tr/destek/
\`\`\`

### Gizlilik politikası adresi

\`\`\`text
https://pass.codeyzer.com/tr/gizlilik/
\`\`\`

### Yenilikler

\`\`\`text
İlk sürüm.
\`\`\`

## English (\`en-US\`)

### Ad

\`\`\`text
Codeyzer Pass
\`\`\`

### Açıklama

\`\`\`text
English description.
\`\`\`

### Anahtar kelimeler

\`\`\`text
vault,2fa
\`\`\`

### Destek adresi

\`\`\`text
https://pass.codeyzer.com/en/support/
\`\`\`

### Gizlilik politikası adresi

\`\`\`text
https://pass.codeyzer.com/en/privacy/
\`\`\`

## İnceleme notları

\`\`\`text
No account needed.
\`\`\`

## Yaş derecelendirmesi

- advertising: \`false\`
- violenceRealistic: \`NONE\`
`;

/** Bellekteki App Store Connect: Apple'ın kaynak adları ve JSON:API biçimi. */
class FakeAsc {
  constructor({ versionState = 'PREPARE_FOR_SUBMISSION', versions } = {}) {
    this.calls = [];
    this.seq = 0;
    this.app = { type: 'apps', id: 'app1', attributes: { name: 'Codeyzer Pass', bundleId: 'com.codeyzer.pass', primaryLocale: 'tr' } };
    this.info = { type: 'appInfos', id: 'info1', attributes: { state: 'PREPARE_FOR_SUBMISSION' } };
    this.infoLocs = [{ type: 'appInfoLocalizations', id: 'il-tr', attributes: { locale: 'tr', name: 'Codeyzer Pass', subtitle: null, privacyPolicyUrl: null } }];
    this.categories = { primaryCategory: null, secondaryCategory: null };
    this.age = { type: 'ageRatingDeclarations', id: 'age1', attributes: { advertising: null, violenceRealistic: 'NONE' } };
    this.versions = versions ?? [{ type: 'appStoreVersions', id: 'v1', attributes: { platform: 'IOS', versionString: '1.0', appVersionState: versionState, copyright: null, releaseType: 'AFTER_APPROVAL' } }];
    this.verLocs = this.versions.length ? [{ type: 'appStoreVersionLocalizations', id: 'vl-tr', version: this.versions[0].id, attributes: { locale: 'tr', description: null, keywords: null, supportUrl: null, marketingUrl: null, promotionalText: null, whatsNew: null } }] : [];
    this.review = null;
    this.images = new Map();
    this.placements = [];
    this.uploads = new Map();
    this.orderings = [];
  }

  id(p) {
    return `${p}${++this.seq}`;
  }

  writes() {
    return this.calls.filter((c) => c.method !== 'GET');
  }

  send = async (method, url, headers, body) => {
    const u = new URL(url);
    const json = typeof body === 'string' ? JSON.parse(body) : undefined;
    this.calls.push({ method, url, path: u.pathname, query: Object.fromEntries(u.searchParams), headers, json, bytes: Buffer.isBuffer(body) ? body : null });
    const ok = (data, status = 200) => ({ status, body: Buffer.from(JSON.stringify(data)) });
    const none = () => ({ status: 204, body: Buffer.alloc(0) });
    const notFound = () => ({ status: 404, body: Buffer.from(JSON.stringify({ errors: [{ status: '404', title: 'Not found' }] })) });

    if (u.host === 'upload.fake') {
      const up = this.uploads.get(u.pathname);
      if (!up || method !== 'PUT' || headers.Authorization) return { status: 403, body: Buffer.from('<Error>signature</Error>') };
      up.parts.push(Buffer.from(body));
      return { status: 200, body: Buffer.alloc(0) };
    }
    if (u.host !== 'api.appstoreconnect.apple.com') return notFound();
    if (!/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(headers.Authorization ?? '')) return { status: 401, body: Buffer.from(JSON.stringify({ errors: [{ title: 'Unauthorized' }] })) };

    const p = u.pathname;
    const route = (m, re) => method === m && p.match(re);
    let m;
    if (route('GET', /^\/v1\/apps$/)) return ok({ data: u.searchParams.get('filter[bundleId]') === this.app.attributes.bundleId ? [this.app] : [] });
    if (route('GET', /^\/v1\/apps\/app1\/appInfos$/)) return ok({ data: [this.info] });
    if (route('PATCH', /^\/v1\/apps\/app1$/)) {
      // Birincil yapılan dil uygulamada kurulu olmalı (sıra denetimi: araç önce dilin metinlerini kurar)
      const want = json.data.attributes.primaryLocale;
      if (want && !this.infoLocs.some((l) => l.attributes.locale === want))
        return { status: 409, body: Buffer.from(JSON.stringify({ errors: [{ title: 'An attribute value is not acceptable for the current resource state.', detail: `no localization for ${want}` }] })) };
      Object.assign(this.app.attributes, json.data.attributes);
      return ok({ data: this.app });
    }
    if (route('GET', /^\/v1\/appInfos\/info1\/appInfoLocalizations$/)) return ok({ data: this.infoLocs });
    if ((m = route('PATCH', /^\/v1\/appInfoLocalizations\/(.+)$/))) {
      const loc = this.infoLocs.find((x) => x.id === m[1]);
      Object.assign(loc.attributes, json.data.attributes);
      return ok({ data: loc });
    }
    if (route('POST', /^\/v1\/appInfoLocalizations$/)) {
      const loc = { type: 'appInfoLocalizations', id: this.id('il'), attributes: { ...json.data.attributes } };
      this.infoLocs.push(loc);
      // Apple düzenlenebilir sürümün aynı dilini boş olarak kendisi açar (gerçek App Store Connect, Kasım 2026)
      const v = this.versions.find((x) => x.attributes.appVersionState === 'PREPARE_FOR_SUBMISSION');
      if (v && !this.verLocs.some((l) => l.version === v.id && l.attributes.locale === loc.attributes.locale))
        this.verLocs.push({ type: 'appStoreVersionLocalizations', id: this.id('vl'), version: v.id, attributes: { locale: loc.attributes.locale, description: null, keywords: null, supportUrl: null, marketingUrl: null, promotionalText: null, whatsNew: null } });
      return ok({ data: loc }, 201);
    }
    if ((m = route('GET', /^\/v1\/appInfos\/info1\/(primaryCategory|secondaryCategory)$/))) {
      const id = this.categories[m[1]];
      return ok({ data: id ? { type: 'appCategories', id } : null });
    }
    if (route('PATCH', /^\/v1\/appInfos\/info1$/)) {
      for (const k of ['primaryCategory', 'secondaryCategory']) this.categories[k] = json.data.relationships[k].data?.id ?? null;
      return ok({ data: this.info });
    }
    if (route('GET', /^\/v1\/appInfos\/info1\/ageRatingDeclaration$/)) return ok({ data: this.age });
    if (route('PATCH', /^\/v1\/ageRatingDeclarations\/age1$/)) {
      Object.assign(this.age.attributes, json.data.attributes);
      return ok({ data: this.age });
    }
    if (route('GET', /^\/v1\/apps\/app1\/appStoreVersions$/)) return ok({ data: this.versions });
    if (route('POST', /^\/v1\/appStoreVersions$/)) {
      const v = { type: 'appStoreVersions', id: this.id('v'), attributes: { ...json.data.attributes, appVersionState: 'PREPARE_FOR_SUBMISSION' } };
      this.versions.unshift(v);
      // Apple yeni sürüme önceki sürümün yerelleştirmesini kopyalar
      this.verLocs.push({ type: 'appStoreVersionLocalizations', id: this.id('vl'), version: v.id, attributes: { locale: 'tr', description: 'eski', keywords: 'eski', supportUrl: null, marketingUrl: null, promotionalText: null, whatsNew: null } });
      return ok({ data: v }, 201);
    }
    if ((m = route('PATCH', /^\/v1\/appStoreVersions\/(.+)$/))) {
      const v = this.versions.find((x) => x.id === m[1]);
      Object.assign(v.attributes, json.data.attributes);
      return ok({ data: v });
    }
    if ((m = route('GET', /^\/v1\/appStoreVersions\/(.+)\/appStoreVersionLocalizations$/))) return ok({ data: this.verLocs.filter((l) => l.version === m[1]) });
    if ((m = route('PATCH', /^\/v1\/appStoreVersionLocalizations\/(.+)$/))) {
      const loc = this.verLocs.find((x) => x.id === m[1]);
      if ('whatsNew' in json.data.attributes && this.versions.length === 1)
        return { status: 409, body: Buffer.from(JSON.stringify({ errors: [{ title: 'An attribute value is not acceptable for the current resource state.', detail: 'whatsNew cannot be edited' }] })) };
      Object.assign(loc.attributes, json.data.attributes);
      return ok({ data: loc });
    }
    if (route('POST', /^\/v1\/appStoreVersionLocalizations$/)) {
      const d = json.data;
      if (this.verLocs.some((l) => l.version === d.relationships.appStoreVersion.data.id && l.attributes.locale === d.attributes.locale))
        return { status: 409, body: Buffer.from(JSON.stringify({ errors: [{ title: 'The provided entity includes an attribute with a value that has already been used', detail: `Entity with locale: ${d.attributes.locale} already exists. Try updating.` }] })) };
      const loc = { type: 'appStoreVersionLocalizations', id: this.id('vl'), version: json.data.relationships.appStoreVersion.data.id, attributes: { ...json.data.attributes } };
      this.verLocs.push(loc);
      return ok({ data: loc }, 201);
    }
    if ((m = route('GET', /^\/v1\/appStoreVersions\/(.+)\/appStoreReviewDetail$/))) return this.review ? ok({ data: this.review }) : notFound();
    if (route('POST', /^\/v1\/appStoreReviewDetails$/)) {
      this.review = { type: 'appStoreReviewDetails', id: 'rd1', attributes: { ...json.data.attributes } };
      return ok({ data: this.review }, 201);
    }
    if (route('PATCH', /^\/v1\/appStoreReviewDetails\/rd1$/)) {
      Object.assign(this.review.attributes, json.data.attributes);
      return ok({ data: this.review });
    }

    // App Asset Library
    if (route('GET', /^\/v1\/appAssetLibraryRefData$/)) return ok({ data: [{ type: 'appAssetLibraryRefData', id: 'ref', attributes: REF }] });
    if (route('GET', /^\/v1\/apps\/app1\/assetLibrary$/)) return ok({ data: { type: 'appAssetLibraries', id: 'lib1' } });
    if (route('GET', /^\/v1\/appAssetLibraries\/lib1\/images$/)) {
      const name = u.searchParams.get('filter[referenceName]');
      return ok({ data: [...this.images.values()].filter((i) => i.attributes.referenceName === name) });
    }
    if (route('POST', /^\/v1\/appAssetLibraryImages$/)) {
      const a = json.data.attributes;
      const id = this.id('img');
      const half = Math.ceil(a.fileSize / 2);
      const ops = [
        { method: 'PUT', url: `https://upload.fake/${id}/1?Signature=GIZLI`, offset: 0, length: half, requestHeaders: [{ name: 'Content-Type', value: 'image/png' }] },
        { method: 'PUT', url: `https://upload.fake/${id}/2?Signature=GIZLI`, offset: half, length: a.fileSize - half, requestHeaders: [{ name: 'Content-Type', value: 'image/png' }] },
      ];
      this.uploads.set(`/${id}/1`, { parts: [] });
      this.uploads.set(`/${id}/2`, { parts: [] });
      const img = { type: 'appAssetLibraryImages', id, attributes: { ...a, state: 'AWAITING_UPLOAD', specId: null, imageAsset: null, uploadOperations: ops } };
      this.images.set(id, img);
      return ok({ data: img }, 201);
    }
    if ((m = route('PATCH', /^\/v1\/appAssetLibraryImages\/(.+)$/))) {
      const img = this.images.get(m[1]);
      const got = Buffer.concat([...this.uploads.get(`/${img.id}/1`).parts, ...this.uploads.get(`/${img.id}/2`).parts]);
      if (json.data.attributes.uploaded !== true || 'sourceFileChecksum' in json.data.attributes || got.length !== img.attributes.fileSize)
        return { status: 409, body: Buffer.from(JSON.stringify({ errors: [{ title: 'commit failed' }] })) };
      img.attributes.state = 'UPLOAD_COMPLETE';
      img.bytes = got;
      return ok({ data: img });
    }
    if ((m = route('GET', /^\/v1\/appAssetLibraryImages\/([^/]+)$/))) {
      const img = this.images.get(m[1]);
      if (img.attributes.state === 'UPLOAD_COMPLETE') {
        // ilk bakışta hâlâ işleniyor, sonra hazır: araç beklemeli
        if (img.polled) {
          const head = readImageHeader(img.bytes);
          const s = REF.imageSpecs.find((x) => x.dimensions.minWidth === head.width && x.dimensions.minHeight === head.height);
          img.attributes.state = s ? 'PREPARE_FOR_SUBMISSION' : 'FAILED';
          img.attributes.specId = s?.specId ?? null;
          img.attributes.imageAsset = { width: head.width, height: head.height };
        }
        img.polled = true;
      }
      return ok({ data: img });
    }
    if ((m = route('GET', /^\/v1\/appAssetLibraryImages\/(.+)\/placements$/))) return ok({ data: this.placements.filter((x) => x.image === m[1]).map((x) => this.placementJson(x)) });
    if ((m = route('DELETE', /^\/v1\/appAssetLibraryImages\/(.+)$/))) {
      if (this.placements.some((x) => x.image === m[1])) return { status: 409, body: Buffer.from(JSON.stringify({ errors: [{ code: 'STATE_ERROR.ASSET_HAS_PLACEMENTS' }] })) };
      this.images.delete(m[1]);
      return none();
    }
    if ((m = route('GET', /^\/v1\/appStoreVersionLocalizations\/(.+)\/placements$/))) {
      const list = this.placements.filter((x) => x.loc === m[1] && x.type === u.searchParams.get('filter[placementType]'));
      return ok({ data: list.map((x) => this.placementJson(x)), included: [...new Set(list.map((x) => x.image))].map((id) => this.images.get(id)) });
    }
    if (route('POST', /^\/v1\/appAssetLibraryPlacements$/)) {
      const d = json.data;
      const img = this.images.get(d.relationships.image.data.id);
      if (!img || img.attributes.state !== 'PREPARE_FOR_SUBMISSION') return { status: 409, body: Buffer.from('{"errors":[{"title":"asset not ready"}]}') };
      const x = { id: this.id('pl'), type: d.attributes.placementType, group: d.attributes.placementGroup, image: img.id, loc: d.relationships.appStoreVersionLocalization.data.id };
      this.placements.push(x);
      return ok({ data: this.placementJson(x) }, 201);
    }
    if ((m = route('DELETE', /^\/v1\/appAssetLibraryPlacements\/(.+)$/))) {
      this.placements = this.placements.filter((x) => x.id !== m[1]);
      return none();
    }
    if (route('POST', /^\/v1\/appAssetLibraryPlacementOrderingRequests$/)) {
      const d = json.data;
      const order = d.relationships.orderedPlacements.data.map((x) => x.id);
      const loc = d.relationships.appStoreVersionLocalization.data.id;
      const inGroup = this.placements.filter((x) => x.loc === loc && x.group === d.attributes.placementGroup);
      const rest = this.placements.filter((x) => !inGroup.includes(x));
      this.placements = [...rest, ...order.map((id) => inGroup.find((x) => x.id === id))];
      this.orderings.push(order);
      return ok({ data: { type: 'appAssetLibraryPlacementOrderingRequests', id: this.id('ord') } }, 201);
    }
    return notFound();
  };

  placementJson(x) {
    return { type: 'appAssetLibraryPlacements', id: x.id, attributes: { placementType: x.type, placementGroup: x.group, mediaType: 'IMAGE' }, relationships: { image: { data: { type: 'appAssetLibraryImages', id: x.image } } } };
  }
}

let tmp;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'magaza-'));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

/** Depoya benzeyen geçici kök: belge, Xcode projesi, isteğe bağlı görseller. */
function makeRoot({ doc = DOC, version = '4.0.0', shots = {} } = {}) {
  fs.mkdirSync(path.join(tmp, 'magaza'), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'magaza/app-store.md'), doc);
  fs.mkdirSync(path.join(tmp, 'ios/App/App.xcodeproj'), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'ios/App/App.xcodeproj/project.pbxproj'), `MARKETING_VERSION = ${version};\n\t\t\t\tMARKETING_VERSION = ${version};\n`);
  for (const [rel, buf] of Object.entries(shots)) {
    const p = path.join(tmp, 'magaza/ekran-goruntuleri/app-store', rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, buf);
  }
  return tmp;
}

const run = (fake, opts = {}) =>
  runAppStore({ root: tmp, api: new Api(CRED, { send: fake.send, sleep: async () => {} }), probe: async () => null, env: { APP_STORE_INCELEME_JSON: path.join(tmp, 'yok.json') }, ...opts });

// ── belge ──

describe('mağaza belgesi (magaza/app-store.md)', () => {
  it('iki dil ve bütün zorunlu alanlarla ayrışır, sınırları aşmaz', () => {
    const l = parseListing(REAL_DOC);
    expect(Object.keys(l.locales)).toEqual(['tr', 'en-US']);
    for (const t of Object.values(l.locales)) {
      for (const k of ['name', 'subtitle', 'promotionalText', 'description', 'keywords', 'supportUrl', 'marketingUrl', 'privacyPolicyUrl']) expect(t[k], k).toBeTruthy();
    }
    expect(l.settings).toMatchObject({ bundleId: 'com.codeyzer.pass', primaryLocale: 'en-US', primaryCategory: 'PRODUCTIVITY', copyright: expect.any(String) });
    expect(l.reviewNotes).toMatch(/No sign-in/);
    expect(Object.values(l.ageRating).every((v) => v === false || v === 'NONE')).toBe(true);
    expect(checkListing(l)).toEqual([]);
  });

  it('metinlerde başka mobil platform ve anahtar kelimelerde başka uygulama adı yok (Yönergeler 2.3.10, 2.3.7)', () => {
    const l = parseListing(REAL_DOC);
    for (const [locale, t] of Object.entries(l.locales)) {
      for (const [k, v] of Object.entries(t)) expect(v, `${locale}/${k}`).not.toMatch(/android|harmony|huawei|google play|windows phone|galaxy store/i);
      expect(t.keywords, `${locale}/keywords`).not.toMatch(/google|microsoft|1password|bitwarden|lastpass|keychain|apple/i);
    }
  });

  it('görünen Türkçe metinlerde kayıt "parola"dır; "şifre" sadece şifrelemede, adda arama için "şifre yöneticisi" (AGENTS.md 5.9)', () => {
    const t = parseListing(REAL_DOC).locales.tr;
    for (const k of ['name', 'subtitle', 'promotionalText', 'description']) {
      const text = k === 'name' ? t[k].replace(/şifre yöneticisi/i, '') : t[k];
      expect(text, k).not.toMatch(/şifre(?!l|siz| çöz)/i);
    }
  });

  it('App Store metninde erken erişim ve ileride ücretli olacak özellik yok (Yönergeler 2.2)', () => {
    for (const [locale, t] of Object.entries(parseListing(REAL_DOC).locales)) {
      for (const [k, v] of Object.entries(t)) expect(v, `${locale}/${k}`).not.toMatch(/erken erişim|early access|beta|ücretli olacak|will be paid/i);
    }
  });

  it('kod bloğunun içindeki "##" satırı başlık sayılmaz', () => {
    expect(parseListing(DOC).locales.tr.description).toBe('Birinci satır.\n\n## başlık değil, açıklamanın parçası');
  });

  it('sınır ve biçim hatalarını toplar', () => {
    const bad = DOC.replace('Codeyzer Pass\n', 'Codeyzer Pass ama otuz karakterden çok uzun\n')
      .replace('şifre,kasa', 'şifre, kasa,,kasa,' + 'ğ'.repeat(50))
      .replace('https://pass.codeyzer.com/tr/destek/', 'http://pass.codeyzer.com/tr/destek/')
      .replace('- violenceRealistic: `NONE`', '- violenceRealistic: `SOMETIMES`')
      .replace('- Paket kimliği: `com.codeyzer.pass`', '- Paket kimliği: `com.codeyzer.pass`\n- Birincil dil: `fr-FR`');
    const errs = checkListing(parseListing(bad)).join('\n');
    expect(errs).toMatch(/Birincil dil fr-FR: belgede bu dilin bölümü yok/);
    expect(errs).toMatch(/tr\/name: \d+ > 30 karakter/);
    expect(errs).toMatch(/tr\/keywords: \d+ > 100 bayt/);
    expect(errs).toMatch(/virgülün yanında boşluk/);
    expect(errs).toMatch(/boş sözcük/);
    expect(errs).toMatch(/"kasa" iki kez/);
    expect(errs).toMatch(/tr\/supportUrl: https:\/\//);
    expect(errs).toMatch(/violenceRealistic: NONE, /);
  });

  it('bilinmeyen alan, kod bloğu olmayan alan, eksik zorunlu alan ve bilinmeyen yaş alanı durdurur', () => {
    expect(() => parseListing(DOC.replace('### Alt başlık (30)', '### Altbaşlık'))).toThrow(/bilinmeyen alan "Altbaşlık"/);
    expect(() => parseListing(DOC.replace('### Destek adresi\n\n```text\nhttps://pass.codeyzer.com/tr/destek/\n```', '### Destek adresi\n\nhttps://x'))).toThrow(/Destek adresi: kod bloğu yok/);
    expect(() => parseListing(DOC.replace(/### Gizlilik politikası adresi\n\n```text\nhttps:\/\/pass.codeyzer.com\/en\/privacy\/\n```/, ''))).toThrow(/English.*eksik alan: Gizlilik politikası adresi/);
    expect(() => parseListing(DOC.replace('- advertising:', '- advertisment:'))).toThrow(/bilinmeyen alan "advertisment"/);
    expect(() => parseListing(DOC.replace('- Telif:', '- Telif hakkı:'))).toThrow(/bilinmeyen ayar/);
  });
});

// ── anahtar ──

describe('anahtar', () => {
  it('jeton ES256 ile imzalı, Apple’ın istediği alanlarda ve 20 dakikadan kısa ömürlü', () => {
    const now = Date.UTC(2026, 10, 1);
    const [h, b, s] = makeToken(CRED, now).split('.');
    expect(JSON.parse(Buffer.from(h, 'base64url'))).toEqual({ alg: 'ES256', kid: 'ABCDE12345', typ: 'JWT' });
    const body = JSON.parse(Buffer.from(b, 'base64url'));
    expect(body).toMatchObject({ iss: CRED.issuer_id, aud: 'appstoreconnect-v1', iat: now / 1000 });
    expect(body.exp - body.iat).toBeLessThanOrEqual(20 * 60);
    const sig = Buffer.from(s, 'base64url');
    expect(sig.length).toBe(64); // JWS: r||s, DER değil
    expect(verify('sha256', Buffer.from(`${h}.${b}`), { key: createPublicKey(CRED.private_key), dsaEncoding: 'ieee-p1363' }, sig)).toBe(true);
  });

  it('başkalarının okuyabildiği anahtar dosyası reddedilir, olmayan dosya kurulumu anlatır', () => {
    const p = path.join(tmp, 'k.json');
    fs.writeFileSync(p, JSON.stringify(CRED), { mode: 0o644 });
    if (POSIX_MODES) {
      expect(() => loadCredentials(p)).toThrow(/izinler çok açık.*chmod 600/);
      fs.chmodSync(p, 0o600);
    }
    expect(loadCredentials(p).key_id).toBe('ABCDE12345');
    expect(() => loadCredentials(path.join(tmp, 'yok.json'))).toThrow(/Team Keys/);
  });

  it('kurulum .p8’i doğrular, sadece sahibinin okuyacağı yere yazar ve indirileni siler; çıktıda sır yok', () => {
    const p8 = path.join(tmp, 'AuthKey_ZXCVB98765.p8');
    fs.writeFileSync(p8, CRED.private_key);
    const dst = path.join(tmp, 'cfg', 'app-store-connect.json');
    const msg = setupAppStore({ p8, issuer: CRED.issuer_id, dst });
    expect(fs.existsSync(p8)).toBe(false);
    if (POSIX_MODES) expect(fs.statSync(dst).mode & 0o777).toBe(0o600);
    if (POSIX_MODES) expect(fs.statSync(path.dirname(dst)).mode & 0o777).toBe(0o700);
    expect(loadCredentials(dst)).toMatchObject({ issuer_id: CRED.issuer_id, key_id: 'ZXCVB98765' });
    expect(msg).not.toMatch(/PRIVATE KEY|MIG/);
  });

  it('kurulum App Store anahtarı olmayan dosyayı, Issuer ID’siz ve Key ID’siz girişi reddeder', () => {
    const rsa = path.join(tmp, 'AuthKey_ZXCVB98765.p8');
    fs.writeFileSync(rsa, generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' }));
    expect(() => setupAppStore({ p8: rsa, issuer: CRED.issuer_id, dst: path.join(tmp, 'x.json') })).toThrow(/P-256/);
    const ok = path.join(tmp, 'anahtar.p8');
    fs.writeFileSync(ok, CRED.private_key);
    expect(() => setupAppStore({ p8: ok, issuer: CRED.issuer_id, dst: path.join(tmp, 'x.json') })).toThrow(/Key ID/);
    expect(() => setupAppStore({ p8: ok, keyId: 'ZXCVB98765', issuer: 'issuer', dst: path.join(tmp, 'x.json') })).toThrow(/UUID/);
    expect(fs.existsSync(ok)).toBe(true); // reddedilen dosya silinmez
  });

  it('inceleme iletişim bilgisi ayrı ve sadece sahibine açık dosyaya yazılır', () => {
    const dst = path.join(tmp, 'cfg', 'inceleme.json');
    setupContact({ firstName: 'Ad', lastName: 'Soyad', phone: '+90 555 000 00 00', email: 'ad@example.com', dst });
    if (POSIX_MODES) expect(fs.statSync(dst).mode & 0o777).toBe(0o600);
    expect(() => setupContact({ firstName: 'Ad', lastName: 'Soyad', phone: '0555', email: 'ad@example.com', dst })).toThrow(/ülke kodu/);
  });
});

// ── ekran görüntüleri ──

describe('ekran görüntüleri', () => {
  const groups = screenshotGroups(REF);
  const img = (w, h, extra = {}) => ({ name: `${w}x${h}.png`, width: w, height: h, alpha: false, mime: 'image/png', size: 1000, ...extra });

  it('grup Apple’ın kataloğundan ölçüyle bulunur, cihazın platformu dışına taşmaz', () => {
    expect(resolveGroup(groups, 'iphone', [img(1320, 2868)], undefined, 'x').id).toBe(IPHONE);
    expect(resolveGroup(groups, 'iphone', [img(1242, 2208)], undefined, 'x').id).toBe('IPHONE_OLD');
    expect(resolveGroup(groups, 'ipad', [img(2064, 2752)], undefined, 'x').id).toBe(IPAD);
    expect(() => resolveGroup(groups, 'ipad', [img(1320, 2868)], undefined, 'x')).toThrow(/iPad ekran görüntüsü ölçülerinden değil; kabul edilenler: 2064×2752/);
  });

  it('saydam görsel, karışık ölçüler ve tutmayan grup ayarı sebebiyle reddedilir', () => {
    expect(() => resolveGroup(groups, 'iphone', [img(1320, 2868, { alpha: true })], undefined, 'x')).toThrow(/alfa/);
    expect(() => resolveGroup(groups, 'iphone', [img(1320, 2868), img(1242, 2208)], undefined, 'x')).toThrow(/tek bir gruba/);
    expect(() => resolveGroup(groups, 'iphone', [img(1320, 2868)], 'IPHONE_OLD', 'x')).toThrow(/IPHONE_OLD bu görselleri almıyor/);
  });

  it('PNG ve JPEG başlığı okunur; klasör yapısı denetlenir', () => {
    expect(readImageHeader(png(1320, 2868))).toMatchObject({ width: 1320, height: 2868, alpha: false, mime: 'image/png' });
    expect(readImageHeader(png(10, 10, 'a', { alpha: true })).alpha).toBe(true);
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x0b, 0x34, 0x05, 0x28, 0x03]);
    expect(readImageHeader(Buffer.concat([jpeg, Buffer.alloc(20)]))).toMatchObject({ width: 1320, height: 2868, mime: 'image/jpeg' });
    makeRoot({ shots: { 'tr/iphone/02-b.png': png(1320, 2868, 'b'), 'tr/iphone/01-a.png': png(1320, 2868, 'a') } });
    const shots = collectScreenshots(path.join(tmp, 'magaza/ekran-goruntuleri/app-store'), ['tr']);
    expect(shots.tr.iphone.map((i) => i.name)).toEqual(['01-a.png', '02-b.png']);
    expect(shots.tr.iphone[0].ref).toMatch(/^01-a-[0-9a-f]{10}\.png$/);
    fs.mkdirSync(path.join(tmp, 'magaza/ekran-goruntuleri/app-store/tr/telefon'));
    expect(() => collectScreenshots(path.join(tmp, 'magaza/ekran-goruntuleri/app-store'), ['tr'])).toThrow(/bilinmeyen cihaz klasörü/);
  });
});

// ── App Store Connect'e karşı ──

describe('App Store Connect', () => {
  it('prova sadece okur: yazma yok, fark ve uyarılar raporda', async () => {
    makeRoot();
    const fake = new FakeAsc();
    const rep = (await run(fake, { probe: async (u) => (u.includes('/en/') ? 'HTTP 404' : null) })).join('\n');
    expect(fake.writes()).toEqual([]);
    expect(rep).toMatch(/tr subtitle: null → "Sunucusuz parola yöneticisi"/);
    expect(rep).toMatch(/en-US \(YENİ dil\) · uygulama bilgisi/);
    expect(rep).toMatch(/versionString: "1.0" → "4.0.0"/);
    expect(rep).toMatch(/kategori: yok \/ yok → PRODUCTIVITY \/ UTILITIES/);
    expect(rep).toMatch(/advertising: null → false/);
    expect(rep).toMatch(/whatsNew: ilk sürümde yazılamaz/);
    expect(rep).toMatch(/iletişim: dosya yok — App Store Connect’te BOŞ/);
    expect(rep).toMatch(/⚠ https:\/\/pass.codeyzer.com\/en\/support\/: HTTP 404/);
    expect(rep).toMatch(/iPhone ekran görüntüleri: App Store Connect’te 0 — yerelde klasör yok/);
    expect(rep).toContain(PROVA);
  });

  it('yazma: sadece değişen alanlar PATCH, olmayan dil POST; ilk sürümde "Yenilikler" gönderilmez; ikinci çalıştırma bir şey yazmaz', async () => {
    makeRoot();
    const fake = new FakeAsc();
    const rep = (await run(fake, { commit: true })).join('\n');
    const patchTr = fake.calls.find((c) => c.method === 'PATCH' && c.path === '/v1/appInfoLocalizations/il-tr');
    expect(patchTr.json.data.attributes).toEqual({ subtitle: 'Sunucusuz parola yöneticisi', privacyPolicyUrl: 'https://pass.codeyzer.com/tr/gizlilik/' });
    expect(fake.infoLocs.find((l) => l.attributes.locale === 'en-US').attributes).toMatchObject({ name: 'Codeyzer Pass', privacyPolicyUrl: 'https://pass.codeyzer.com/en/privacy/' });
    const en = fake.verLocs.filter((l) => l.attributes.locale === 'en-US');
    expect(en).toHaveLength(1); // Apple'ın kendisi açtığı dil yeniden oluşturulmaz, doldurulur
    expect(en[0]).toMatchObject({ version: 'v1', attributes: { description: 'English description.', keywords: 'vault,2fa' } });
    expect(rep).toMatch(/en-US sürüm metinleri yazıldı \(Apple dili kendisi açmıştı\)/);
    expect(fake.verLocs.find((l) => l.id === 'vl-tr').attributes.whatsNew).toBeNull();
    expect(fake.calls.some((c) => c.json && JSON.stringify(c.json).includes('İlk sürüm.'))).toBe(false);
    expect(fake.versions[0].attributes).toMatchObject({ versionString: '4.0.0', copyright: '2026 Codeyzer', releaseType: 'MANUAL' });
    expect(fake.categories).toEqual({ primaryCategory: 'PRODUCTIVITY', secondaryCategory: 'UTILITIES' });
    const age = fake.calls.find((c) => c.path === '/v1/ageRatingDeclarations/age1');
    expect(age.json.data.attributes).toEqual({ advertising: false }); // violenceRealistic zaten NONE
    expect(fake.review.attributes).toEqual({ demoAccountRequired: false, notes: 'No account needed.' });
    expect(rep).toMatch(/incelemeye GÖNDERİLMEDİ/);

    fake.calls = [];
    const again = (await run(fake, { commit: true })).join('\n');
    expect(fake.writes()).toEqual([]);
    expect(again).toMatch(/Değişiklik yok/);
  });

  it('birincil dil belgedeki olur: prova farkı yazar; yazmada önce dilin metinleri kurulur, uygulama en son güncellenir', async () => {
    makeRoot({ doc: DOC.replace('- Paket kimliği: `com.codeyzer.pass`', '- Paket kimliği: `com.codeyzer.pass`\n- Birincil dil: `en-US`') });
    const fake = new FakeAsc();
    const dry = (await run(fake)).join('\n');
    expect(fake.writes()).toEqual([]);
    expect(dry).toMatch(/birincil dil: tr → en-US/);

    const rep = (await run(fake, { commit: true })).join('\n');
    expect(fake.writes().at(-1)).toMatchObject({ method: 'PATCH', path: '/v1/apps/app1', json: { data: { type: 'apps', id: 'app1', attributes: { primaryLocale: 'en-US' } } } });
    expect(fake.app.attributes.primaryLocale).toBe('en-US');
    expect(rep).toMatch(/✓ birincil dil en-US yapıldı/);

    fake.calls = [];
    const again = (await run(fake, { commit: true })).join('\n');
    expect(fake.writes()).toEqual([]);
    expect(again).toMatch(/birincil dil en-US\)/);
  });

  it('ekran görüntüleri: yüklenir (jetonsuz imzalı PUT, parça parça), işlenmesi beklenir, sırasıyla yerleştirilir; aynısı yeniden yüklenmez', async () => {
    makeRoot({ shots: { 'tr/iphone/01-kasa.png': png(1320, 2868, 'kasa'), 'tr/iphone/02-doldur.png': png(1320, 2868, 'doldur'), 'tr/ipad/01-kasa.png': png(2064, 2752, 'ipad') } });
    const fake = new FakeAsc();
    const prova = (await run(fake)).join('\n');
    expect(fake.writes()).toEqual([]);
    expect(prova).toMatch(new RegExp(`tr iPhone ekran görüntüleri \\(${IPHONE}\\): App Store Connect’te 0 → yeni 2 \\(01-kasa.png, 02-doldur.png\\)`));
    expect(prova).toMatch(new RegExp(`tr iPad ekran görüntüleri \\(${IPAD}\\): App Store Connect’te 0 → yeni 1`));

    await run(fake, { commit: true });
    const puts = fake.calls.filter((c) => c.method === 'PUT');
    expect(puts.length).toBe(6); // 3 görsel × 2 parça
    expect(puts.every((c) => !c.headers.Authorization && c.headers['Content-Type'] === 'image/png')).toBe(true);
    const commit = fake.calls.find((c) => c.method === 'PATCH' && c.path.startsWith('/v1/appAssetLibraryImages/'));
    expect(commit.json.data.attributes).toEqual({ uploaded: true });
    const placed = fake.placements.filter((p) => p.loc === 'vl-tr' && p.group === IPHONE).map((p) => fake.images.get(p.image).attributes.referenceName);
    expect(placed.map((r) => r.replace(/-[0-9a-f]{10}\.png$/, ''))).toEqual(['01-kasa', '02-doldur']);
    expect(fake.orderings.length).toBe(1); // iPad'de tek görsel: sıralama gerekmez
    expect(fake.placements.filter((p) => p.group === IPAD).length).toBe(1);

    fake.calls = [];
    const again = (await run(fake)).join('\n');
    expect(again).toMatch(/tr iPhone ekran görüntüleri .*aynı \(2\)/);
    expect(again).toMatch(/Değişiklik yok/);
  });

  it('değişen görsel seti: önce yeni yüklenir, eski yerleşimler kalkar, artık kullanılmayan eski görsel kütüphaneden silinir; aynı içerik yeniden yüklenmez', async () => {
    makeRoot({ shots: { 'tr/iphone/01-kasa.png': png(1320, 2868, 'kasa'), 'tr/iphone/02-doldur.png': png(1320, 2868, 'doldur') } });
    const fake = new FakeAsc();
    await run(fake, { commit: true });
    const oldDoldur = [...fake.images.values()].find((i) => i.attributes.referenceName.startsWith('02-doldur')).id;

    fs.rmSync(path.join(tmp, 'magaza/ekran-goruntuleri/app-store/tr/iphone/02-doldur.png'));
    fs.writeFileSync(path.join(tmp, 'magaza/ekran-goruntuleri/app-store/tr/iphone/00-kod.png'), png(1320, 2868, 'kod'));
    fake.calls = [];
    await run(fake, { commit: true });
    const reserved = fake.calls.filter((c) => c.method === 'POST' && c.path === '/v1/appAssetLibraryImages');
    expect(reserved.map((c) => c.json.data.attributes.referenceName.slice(0, 6))).toEqual(['00-kod']); // 01-kasa kütüphanede vardı
    const order = fake.placements.filter((p) => p.group === IPHONE).map((p) => fake.images.get(p.image).attributes.referenceName.slice(0, 7));
    expect(order).toEqual(['00-kod-', '01-kasa']);
    expect(fake.images.has(oldDoldur)).toBe(false);
    const firstDelete = fake.calls.findIndex((c) => c.method === 'DELETE');
    const lastUpload = fake.calls.findLastIndex((c) => c.method === 'PUT');
    expect(lastUpload).toBeLessThan(firstDelete); // yükleme bitmeden sayfadan bir şey kalkmaz
  });

  it('düzenlenebilir sürüm yoksa prova "oluşturulacak" der; yazmada önce sürüm oluşur, metinler onun yerelleştirmesine gider', async () => {
    makeRoot();
    const live = { type: 'appStoreVersions', id: 'v0', attributes: { platform: 'IOS', versionString: '3.9.0', appVersionState: 'READY_FOR_DISTRIBUTION', copyright: '2026 Codeyzer', releaseType: 'MANUAL' } };
    const fake = new FakeAsc({ versions: [live] });
    const prova = (await run(fake)).join('\n');
    expect(fake.writes()).toEqual([]);
    expect(prova).toMatch(/düzenlenebilir iOS sürümü yok → 4.0.0 oluşturulacak/);
    expect(prova).not.toMatch(/ilk sürümde yazılamaz/);

    await run(fake, { commit: true });
    const created = fake.calls.find((c) => c.method === 'POST' && c.path === '/v1/appStoreVersions');
    expect(created.json.data).toMatchObject({ attributes: { platform: 'IOS', versionString: '4.0.0' }, relationships: { app: { data: { id: 'app1' } } } });
    const v = fake.versions[0];
    const tr = fake.verLocs.find((l) => l.version === v.id && l.attributes.locale === 'tr');
    expect(tr.attributes).toMatchObject({ description: 'Birinci satır.\n\n## başlık değil, açıklamanın parçası', whatsNew: 'İlk sürüm.' });
    expect(fake.verLocs.find((l) => l.version === v.id && l.attributes.locale === 'en-US')).toBeTruthy();
  });

  it('incelemedeki sürümün metni değiştirilemez; uygulama yoksa kaydın nasıl açılacağı yazar', async () => {
    makeRoot();
    await expect(run(new FakeAsc({ versionState: 'WAITING_FOR_REVIEW' }))).rejects.toThrow(/WAITING_FOR_REVIEW: metinler değiştirilemez/);
    const fake = new FakeAsc();
    fake.app.attributes.bundleId = 'com.baska.uygulama';
    await expect(run(fake)).rejects.toThrow(/New App/);
  });

  it('iletişim bilgisi dosyadan gönderilir, rapora yazılmaz', async () => {
    makeRoot();
    const contact = path.join(tmp, 'inceleme.json');
    setupContact({ firstName: 'Deneme', lastName: 'Kişi', phone: '+90 555 111 22 33', email: 'deneme@example.com', dst: contact });
    const fake = new FakeAsc();
    const rep = (await run(fake, { commit: true, env: { APP_STORE_INCELEME_JSON: contact } })).join('\n');
    expect(fake.review.attributes).toMatchObject({ contactFirstName: 'Deneme', contactPhone: '+90 555 111 22 33', contactEmail: 'deneme@example.com' });
    expect(rep).not.toMatch(/Deneme|555|example/);
  });

  it('Apple’ın hata iletisi gösterilir; imzalı yükleme adresinin sorgusu iletiye girmez', async () => {
    const api = new Api(CRED, {
      send: async (method, url) => ({ status: url.includes('upload') ? 403 : 409, body: Buffer.from(url.includes('upload') ? '<Error/>' : JSON.stringify({ errors: [{ title: 'Conflict', detail: 'whatsNew cannot be edited' }] })) }),
    });
    await expect(api.patch('/v1/appStoreVersionLocalizations/x?y=1', {})).rejects.toThrow('PATCH /v1/appStoreVersionLocalizations/x: HTTP 409 — Conflict: whatsNew cannot be edited');
    const err = await api.request('PUT', 'https://upload.example/a?Signature=GIZLI', { auth: false, data: Buffer.alloc(1) }).catch((e) => e);
    expect(err).toBeInstanceOf(MagazaError);
    expect(err.message).toMatch(/yükleme adresi \(upload.example\): HTTP 403/);
    expect(err.message).not.toMatch(/GIZLI/);
  });

  it('jeton 15 dakikada bir yenilenir (uzun yüklemede Apple’ın 20 dakikalık sınırına takılmaz)', async () => {
    let t = Date.UTC(2026, 10, 1);
    const seen = [];
    const api = new Api(CRED, { now: () => t, send: async (m, u, h) => (seen.push(h.Authorization), { status: 200, body: Buffer.from('{}') }) });
    await api.get('/v1/apps');
    t += 10 * 60_000;
    await api.get('/v1/apps');
    t += 6 * 60_000;
    await api.get('/v1/apps');
    expect(seen[0]).toBe(seen[1]);
    expect(seen[2]).not.toBe(seen[1]);
  });
});
