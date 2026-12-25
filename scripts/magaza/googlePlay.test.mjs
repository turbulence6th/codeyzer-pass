// @vitest-environment node
/**
 * Google Play istemcisi: belge, görsel kuralları, servis hesabı, OAuth onayı ve bellekteki sahte Play'e karşı
 * prova ve kaydetme. Sahte Play gerçeğindeki gibi taslakla (edit) çalışır: her taslak yayındaki halin bir
 * kopyasıdır, `:commit` uygular, silinen taslak iz bırakmaz.
 */
import { createHash, generateKeyPairSync, verify } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PlayApi, checkListing, collectAssets, loadServiceAccount, makeAssertion, parseListing, runGooglePlay, setupGooglePlay } from './googlePlay.mjs';
import { POSIX_MODES, PROVA } from './ortak.mjs';

const ROOT = path.resolve(import.meta.dirname, '../..');
const REAL_DOC = fs.readFileSync(path.join(ROOT, 'magaza/google-play.md'), 'utf8');

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const SA = {
  type: 'service_account', client_email: 'magaza@deneme.iam.gserviceaccount.com', private_key_id: 'k1',
  private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }), token_uri: 'https://oauth2.googleapis.com/token',
};

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(zlib.crc32(body));
  return Buffer.concat([len, body, crc]);
}
function png(w, h, seed = 'a', { alpha = false } = {}) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = alpha ? 6 : 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', Buffer.from(seed)), chunk('IEND', Buffer.alloc(0))]);
}
const sha = (b) => createHash('sha256').update(b).digest('hex');

const DOC = `# deneme

## Ayarlar

- Paket adı: \`com.codeyzer.pass\`
- Varsayılan dil: \`tr-TR\`
- İletişim sitesi: \`https://pass.codeyzer.com/\`

## Türkçe (\`tr-TR\`)

### Ad (30)

\`\`\`text
Codeyzer Pass
\`\`\`

### Kısa açıklama (80)

\`\`\`text
Sunucusuz parola yöneticisi.
\`\`\`

### Açıklama (4000)

\`\`\`text
Uzun açıklama.

## başlık değil
\`\`\`

## English (\`en-US\`)

### Ad

\`\`\`text
Codeyzer Pass
\`\`\`

### Kısa açıklama

\`\`\`text
Serverless password manager.
\`\`\`

### Açıklama

\`\`\`text
Long description.
\`\`\`
`;

const PKG = '/androidpublisher/v3/applications/com.codeyzer.pass';
const UP = '/upload/androidpublisher/v3/applications/com.codeyzer.pass';

/** Bellekteki Google Play: yayındaki hal + taslaklar. */
class FakePlay {
  /** `review`: 'manual' (changesNotSentForReview kabul), 'auto' (Play kendisi gönderir: parametre reddedilir). */
  constructor({ review = 'manual', live = false } = {}) {
    this.review = review;
    this.calls = [];
    this.tokens = 0;
    this.seq = 0;
    this.state = {
      details: { defaultLanguage: 'tr-TR', contactEmail: 'kisi@example.com', contactWebsite: null },
      listings: { 'tr-TR': { language: 'tr-TR', title: 'Codeyzer Pass', shortDescription: 'eski', fullDescription: 'eski' } },
      images: { 'tr-TR': {} },
      tracks: [{ track: 'internal', releases: live ? [{ status: 'completed', versionCodes: ['1'] }] : [] }],
    };
    this.edits = new Map();
    this.commits = [];
  }

  writes() {
    return this.calls.filter((c) => c.method !== 'GET' && !c.url.includes('oauth2'));
  }

  send = async (method, url, headers, body) => {
    const u = new URL(url);
    this.calls.push({ method, url, path: u.pathname, query: Object.fromEntries(u.searchParams), headers, body });
    const ok = (data, status = 200) => ({ status, body: Buffer.from(JSON.stringify(data)) });
    const err = (status, message) => ({ status, body: Buffer.from(JSON.stringify({ error: { code: status, message, status: 'X' } })) });

    if (u.host === 'oauth2.googleapis.com') {
      const form = new URLSearchParams(body);
      const [h, b, s] = form.get('assertion').split('.');
      const good = verify('sha256', Buffer.from(`${h}.${b}`), publicKey, Buffer.from(s, 'base64url'));
      if (!good || form.get('grant_type') !== 'urn:ietf:params:oauth:grant-type:jwt-bearer') return { status: 400, body: Buffer.from('{"error":"invalid_grant"}') };
      this.tokens++;
      return ok({ access_token: `ya29.gizli${this.tokens}`, expires_in: 3599, token_type: 'Bearer' });
    }
    if (!/^Bearer ya29\.gizli\d+$/.test(headers.Authorization ?? '')) return err(401, 'Request had invalid authentication credentials.');

    let m;
    const p = u.pathname;
    if (method === 'POST' && p === `${PKG}/edits`) {
      const id = `e${++this.seq}`;
      this.edits.set(id, structuredClone(this.state));
      return ok({ id, expiryTimeSeconds: '9999999999' });
    }
    if ((m = p.match(new RegExp(`^${UP}/edits/([^/]+)/listings/([^/]+)/([^/]+)$`))) && method === 'POST') {
      const st = this.edits.get(m[1]);
      if (!st.listings[m[2]]) return err(404, `Listing for language ${m[2]} not found.`);
      if (u.searchParams.get('uploadType') !== 'media' || !/^image\/(png|jpeg)$/.test(headers['Content-Type'])) return err(400, 'bad upload');
      const image = { id: `img${++this.seq}`, sha1: 'x', sha256: sha(body), url: 'https://play-lh/x' };
      ((st.images[m[2]] ??= {})[m[3]] ??= []).push(image);
      if (this.failUpload) return err(400, 'Image is invalid.');
      return ok({ image });
    }
    m = p.match(new RegExp(`^${PKG}/edits/([^/:]+)(:commit)?(/.*)?$`));
    if (!m) return err(404, 'Not found');
    const st = this.edits.get(m[1]);
    if (!st) return err(404, 'This Edit has been deleted.');
    const rest = m[3] ?? '';
    if (m[2] && method === 'POST') {
      const flag = u.searchParams.get('changesNotSentForReview');
      if (this.review === 'auto' && flag !== null) return err(400, 'Changes are sent for review automatically. The query parameter changesNotSentForReview must not be set.');
      this.state = st;
      this.edits.delete(m[1]);
      this.commits.push({ notSentForReview: flag === 'true' });
      return ok({ id: m[1] });
    }
    if (method === 'DELETE' && rest === '') {
      this.edits.delete(m[1]);
      return { status: 204, body: Buffer.alloc(0) };
    }
    if (rest === '/details' && method === 'GET') return ok(st.details);
    if (rest === '/details' && method === 'PATCH') {
      const j = JSON.parse(body);
      if (j.defaultLanguage && !st.listings[j.defaultLanguage]) return err(400, 'Default language has no listing.');
      Object.assign(st.details, j);
      return ok(st.details);
    }
    if (rest === '/tracks' && method === 'GET') return ok({ kind: 'androidpublisher#tracksListResponse', tracks: st.tracks });
    if (rest === '/listings' && method === 'GET') return ok({ kind: 'androidpublisher#listingsListResponse', listings: Object.values(st.listings) });
    if ((m = rest.match(/^\/listings\/([^/]+)$/))) {
      const lang = m[1];
      if (method === 'PATCH') {
        if (!st.listings[lang]) return err(404, `Listing for language ${lang} not found.`);
        Object.assign(st.listings[lang], JSON.parse(body));
        return ok(st.listings[lang]);
      }
      if (method === 'PUT') {
        st.listings[lang] = JSON.parse(body);
        st.images[lang] ??= {};
        return ok(st.listings[lang]);
      }
    }
    if ((m = rest.match(/^\/listings\/([^/]+)\/([^/]+)$/))) {
      const [, lang, type] = m;
      if (!st.listings[lang]) return err(404, `Listing for language ${lang} not found.`);
      if (method === 'GET') return ok(st.images[lang]?.[type]?.length ? { images: st.images[lang][type] } : {});
      if (method === 'DELETE') {
        const deleted = st.images[lang]?.[type] ?? [];
        st.images[lang][type] = [];
        return ok({ deleted });
      }
    }
    return err(404, 'Not found');
  };
}

let tmp;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'play-'));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

function makeRoot({ doc = DOC, shots = {} } = {}) {
  fs.mkdirSync(path.join(tmp, 'magaza'), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'magaza/google-play.md'), doc);
  for (const [rel, buf] of Object.entries(shots)) {
    const p = path.join(tmp, 'magaza/ekran-goruntuleri/google-play', rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, buf);
  }
  return tmp;
}

const run = (fake, opts = {}) => runGooglePlay({ root: tmp, api: new PlayApi(SA, { send: fake.send, sleep: async () => {} }), probe: async () => null, ...opts });

const SHOTS = {
  'tr-TR/simge.png': png(512, 512, 'simge', { alpha: true }),
  'tr-TR/one-cikan-grafik.png': png(1024, 500, 'fg'),
  'tr-TR/telefon/01-kasa.png': png(1080, 1920, 'kasa'),
  'tr-TR/telefon/02-doldur.png': png(1080, 1920, 'doldur'),
  'tr-TR/tablet-10/01-kasa.png': png(2560, 1440, 'tablet'),
};

// ── belge ──

describe('mağaza belgesi (magaza/google-play.md)', () => {
  it('iki dil ve zorunlu alanlarla ayrışır, sınırları ve Play’in başlık kurallarını aşmaz', () => {
    const l = parseListing(REAL_DOC);
    expect(Object.keys(l.locales)).toEqual(['tr-TR', 'en-US']);
    expect(l.settings).toMatchObject({ packageName: 'com.codeyzer.pass', defaultLanguage: 'en-US' });
    expect(checkListing(l)).toEqual([]);
  });

  it('Android’deki uygulamayı anlatır: Apple’a özgü özellik ve Android’de henüz olmayan özellik yok', () => {
    for (const [locale, t] of Object.entries(parseListing(REAL_DOC).locales)) {
      for (const [k, v] of Object.entries(t)) {
        expect(v, `${locale}/${k}`).not.toMatch(/icloud|face id|touch id|safari|app store|testflight|anahtar zinciri|keychain/i);
        expect(v, `${locale}/${k}`).not.toMatch(/passkey|geçiş anahtar/i); // Android'de bekleyen iş (bölüm 13)
      }
    }
  });

  it('görünen Türkçe metinlerde kayıt "parola"dır; "şifre" sadece şifrelemede, adda arama için "şifre yöneticisi" (AGENTS.md 5.9)', () => {
    const t = parseListing(REAL_DOC).locales['tr-TR'];
    for (const [k, v] of Object.entries(t)) {
      const text = k === 'title' ? v.replace(/şifre yöneticisi/i, '') : v;
      expect(text, k).not.toMatch(/şifre(?!l|siz| çöz)/i);
    }
  });

  it('sınır, biçim ve politika hatalarını toplar', () => {
    const bad = DOC.replace('Sunucusuz parola yöneticisi.', 'En iyi parola yöneticisi ' + 'ç'.repeat(60))
      .replace('### Ad (30)\n\n```text\nCodeyzer Pass', '### Ad (30)\n\n```text\nCodeyzer Pass ücretsiz 🔒')
      .replace('- Varsayılan dil: `tr-TR`', '- Varsayılan dil: `de-DE`')
      .replace('https://pass.codeyzer.com/', 'http://pass.codeyzer.com/');
    const errs = checkListing(parseListing(bad)).join('\n');
    expect(errs).toMatch(/tr-TR\/shortDescription: \d+ > 80 karakter/);
    expect(errs).toMatch(/tr-TR\/shortDescription: sıralama iddiası/);
    expect(errs).toMatch(/tr-TR\/title: emoji/);
    expect(errs).toMatch(/tr-TR\/title: sıralama, fiyat ya da tanıtım/);
    expect(errs).toMatch(/varsayılan dil de-DE/);
    expect(errs).toMatch(/iletişim sitesi https/);
    expect(checkListing(parseListing(DOC.replace('Long description.\n```', 'Long description.\n```\n\n### Video\n\n```text\nhttps://vimeo.com/1\n```'))).join()).toMatch(/YouTube/);
    // "yeniden" ya da "Codeyzer Passbook" gibi sözcüklerin içi yakalanmaz
    expect(checkListing(parseListing(DOC.replace('Sunucusuz parola yöneticisi.', 'Kasayı yeniden kur, topluca taşı.')))).toEqual([]);
  });

  it('bilinmeyen alan ve ayar, kod bloğu olmayan ya da eksik zorunlu alan durdurur', () => {
    expect(() => parseListing(DOC.replace('### Kısa açıklama (80)', '### Kısa tanım'))).toThrow(/bilinmeyen alan "Kısa tanım"/);
    expect(() => parseListing(DOC.replace('- Paket adı:', '- Paket:'))).toThrow(/bilinmeyen ayar/);
    expect(() => parseListing(DOC.replace('### Açıklama\n\n```text\nLong description.\n```', ''))).toThrow(/English.*eksik alan: Açıklama/);
  });
});

// ── görseller ──

describe('görseller', () => {
  const at = () => path.join(tmp, 'magaza/ekran-goruntuleri/google-play');

  it('türler klasör ve dosya adından; sıra dosya adından', () => {
    makeRoot({ shots: { ...SHOTS, 'tr-TR/telefon/00-kod.png': png(1080, 1920, 'kod') } });
    const a = collectAssets(at(), ['tr-TR', 'en-US']);
    expect(Object.keys(a['tr-TR']).sort()).toEqual(['featureGraphic', 'icon', 'phoneScreenshots', 'tenInchScreenshots']);
    expect(a['tr-TR'].phoneScreenshots.map((i) => i.name)).toEqual(['00-kod.png', '01-kasa.png', '02-doldur.png']);
    expect(a['en-US']).toBeUndefined();
  });

  it('Play’in ölçü kurallarına uymayan görsel sebebiyle reddedilir', () => {
    const cases = [
      [{ 'tr-TR/simge.png': png(1024, 1024) }, /512×512/],
      [{ 'tr-TR/one-cikan-grafik.png': png(1024, 500, 'a', { alpha: true }) }, /alfa/],
      [{ 'tr-TR/telefon/01.png': png(1080, 2400), 'tr-TR/telefon/02.png': png(1080, 2400, 'b') }, /iki katını/],
      [{ 'tr-TR/telefon/01.png': png(1080, 1920) }, /1 görsel; telefon ekran görüntüleri 2–8/],
      [{ 'tr-TR/tablet-7/01.png': png(1600, 1200) }, /16:9/],
      [{ 'tr-TR/telefon/01.png': png(1080, 1920, 'a', { alpha: true }), 'tr-TR/telefon/02.png': png(1080, 1920, 'b') }, /alfa/],
      [{ 'tr-TR/kapak.png': png(10, 10) }, /bilinmeyen dosya/],
      [{ 'tr-TR/saat/01.png': png(10, 10) }, /bilinmeyen klasör/],
      [{ 'de-DE/simge.png': png(512, 512) }, /belgede de-DE dili yok/],
    ];
    for (const [shots, why] of cases) {
      fs.rmSync(path.join(tmp, 'magaza'), { recursive: true, force: true });
      makeRoot({ shots });
      expect(() => collectAssets(at(), ['tr-TR', 'en-US'])).toThrow(why);
    }
    fs.rmSync(path.join(tmp, 'magaza'), { recursive: true, force: true });
    makeRoot({ shots: Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`tr-TR/telefon/${i}.png`, png(1080, 1920, String(i))])) });
    expect(() => collectAssets(at(), ['tr-TR'])).toThrow(/9 görsel/);
  });
});

// ── servis hesabı ──

describe('servis hesabı', () => {
  it('OAuth onayı RS256 ile imzalı, Play’in kapsamını ister ve bir saatten kısa ömürlü', () => {
    const now = Date.UTC(2026, 10, 1);
    const [h, b, s] = makeAssertion(SA, now).split('.');
    expect(JSON.parse(Buffer.from(h, 'base64url'))).toEqual({ alg: 'RS256', typ: 'JWT', kid: 'k1' });
    const body = JSON.parse(Buffer.from(b, 'base64url'));
    expect(body).toMatchObject({ iss: SA.client_email, scope: 'https://www.googleapis.com/auth/androidpublisher', aud: SA.token_uri, iat: now / 1000 });
    expect(body.exp - body.iat).toBeLessThanOrEqual(3600);
    expect(verify('sha256', Buffer.from(`${h}.${b}`), publicKey, Buffer.from(s, 'base64url'))).toBe(true);
  });

  it('başkalarının okuyabildiği ya da servis hesabı olmayan dosya reddedilir', () => {
    const p = path.join(tmp, 'sa.json');
    fs.writeFileSync(p, JSON.stringify(SA), { mode: 0o644 });
    if (POSIX_MODES) {
      expect(() => loadServiceAccount(p)).toThrow(/chmod 600/);
      fs.chmodSync(p, 0o600);
    }
    expect(loadServiceAccount(p).client_email).toBe(SA.client_email);
    fs.writeFileSync(p, JSON.stringify({ type: 'authorized_user' }));
    expect(() => loadServiceAccount(p)).toThrow(/servis hesabı anahtarı değil/);
  });

  it('kurulum dosyayı sadece sahibinin okuyacağı yere taşır, var olanın üstüne yazmaz', () => {
    const src = path.join(tmp, 'indirilen.json');
    fs.writeFileSync(src, JSON.stringify(SA));
    const dst = path.join(tmp, 'cfg', 'play.json');
    const msg = setupGooglePlay({ json: src, dst });
    expect(fs.existsSync(src)).toBe(false);
    if (POSIX_MODES) expect(fs.statSync(dst).mode & 0o777).toBe(0o600);
    expect(msg).toContain(SA.client_email);
    expect(msg).not.toMatch(/PRIVATE KEY/);
    fs.writeFileSync(src, JSON.stringify(SA));
    expect(() => setupGooglePlay({ json: src, dst })).toThrow(/zaten var/);
    expect(fs.existsSync(src)).toBe(true);
  });

  it('jeton 45 dakika kullanılır; yetkisiz hesapta ne yapılacağı yazar, jeton iletiye girmez', async () => {
    let t = Date.UTC(2026, 10, 1);
    const fake = new FakePlay();
    const api = new PlayApi(SA, { send: fake.send, now: () => t });
    await api.request('POST', 'https://androidpublisher.googleapis.com/androidpublisher/v3/applications/com.codeyzer.pass/edits');
    t += 44 * 60_000;
    await api.request('POST', 'https://androidpublisher.googleapis.com/androidpublisher/v3/applications/com.codeyzer.pass/edits');
    expect(fake.tokens).toBe(1);
    t += 2 * 60_000;
    await api.request('POST', 'https://androidpublisher.googleapis.com/androidpublisher/v3/applications/com.codeyzer.pass/edits');
    expect(fake.tokens).toBe(2);

    const denied = new PlayApi(SA, { send: async (m, u) => (u.includes('oauth2') ? fake.send(m, u, {}, new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: makeAssertion(SA) }).toString()) : { status: 403, body: Buffer.from('{"error":{"code":403,"message":"The caller does not have permission"}}') }) });
    const err = await denied.request('POST', 'https://androidpublisher.googleapis.com/androidpublisher/v3/applications/com.codeyzer.pass/edits').catch((e) => e);
    expect(err.message).toMatch(/^POST \/com.codeyzer.pass\/edits: HTTP 403 — The caller does not have permission \(servis hesabı magaza@deneme/);
    expect(err.message).toMatch(/Mağaza varlığını yönet/);
    expect(err.message).not.toMatch(/ya29|gizli/);
  });
});

// ── Google Play'e karşı ──

describe('Google Play', () => {
  it('prova taslak açar, sadece okur ve taslağı siler: Play’de hiçbir şey değişmez', async () => {
    makeRoot({ shots: SHOTS });
    const fake = new FakePlay();
    const before = structuredClone(fake.state);
    const rep = (await run(fake, { probe: async () => 'HTTP 404' })).join('\n');
    expect(fake.writes().map((c) => `${c.method} ${c.path.replace(PKG, '')}`)).toEqual(['POST /edits', 'DELETE /edits/e1']);
    expect(fake.state).toEqual(before);
    expect(fake.edits.size).toBe(0);
    expect(rep).toMatch(/uygulama henüz yayında değil/);
    expect(rep).toMatch(/tr-TR shortDescription: "eski" → "Sunucusuz parola yöneticisi."/);
    expect(rep).toMatch(/en-US \(YENİ dil\) · mağaza sayfası/);
    expect(rep).toMatch(/contactWebsite: null → "https:\/\/pass.codeyzer.com\/"/);
    expect(rep).toMatch(/contactEmail: belgede yok, Play’deki korunur/);
    expect(rep).not.toContain('kisi@example.com');
    expect(rep).toMatch(/tr-TR telefon ekran görüntüleri: Play’de 0 → yeni 2 \(01-kasa.png, 02-doldur.png\)/);
    expect(rep).toMatch(/⚠ https:\/\/pass.codeyzer.com\/: HTTP 404/);
    expect(rep).toContain(PROVA);
  });

  it('kaydetme: değişen alan PATCH, yeni dil PUT, görseller sırayla yüklenir, taslak incelemeye gönderilmeden kaydedilir; ikinci çalıştırma bir şey yazmaz', async () => {
    makeRoot({ shots: SHOTS });
    const fake = new FakePlay();
    const rep = (await run(fake, { commit: true })).join('\n');
    const patch = fake.calls.find((c) => c.method === 'PATCH' && c.path.endsWith('/listings/tr-TR'));
    expect(JSON.parse(patch.body)).toEqual({ shortDescription: 'Sunucusuz parola yöneticisi.', fullDescription: 'Uzun açıklama.\n\n## başlık değil' });
    const put = fake.calls.find((c) => c.method === 'PUT');
    expect(JSON.parse(put.body)).toEqual({ language: 'en-US', title: 'Codeyzer Pass', shortDescription: 'Serverless password manager.', fullDescription: 'Long description.' });
    const details = fake.calls.find((c) => c.path.endsWith('/details') && c.method === 'PATCH');
    expect(JSON.parse(details.body)).toEqual({ contactWebsite: 'https://pass.codeyzer.com/' }); // varsayılan dil aynı, e-posta belgede yok
    expect(fake.state.details.contactEmail).toBe('kisi@example.com');
    const uploads = fake.calls.filter((c) => c.path.startsWith(UP));
    expect(uploads.every((c) => c.query.uploadType === 'media' && c.headers['Content-Type'] === 'image/png')).toBe(true);
    expect(fake.state.images['tr-TR'].phoneScreenshots.map((i) => i.sha256)).toEqual([sha(SHOTS['tr-TR/telefon/01-kasa.png']), sha(SHOTS['tr-TR/telefon/02-doldur.png'])]);
    expect(fake.state.images['tr-TR'].icon).toHaveLength(1);
    expect(fake.state.images['en-US']).toEqual({}); // çeviri varsayılan dilin görsellerini gösterir
    expect(fake.commits).toEqual([{ notSentForReview: true }]);
    expect(rep).toMatch(/incelemeye GÖNDERİLMEDİ/);

    fake.calls = [];
    const again = (await run(fake, { commit: true })).join('\n');
    expect(fake.writes().map((c) => c.method)).toEqual(['POST', 'DELETE']); // taslak açılıp silinir
    expect(fake.commits).toHaveLength(1);
    expect(again).toMatch(/tr-TR telefon ekran görüntüleri: aynı \(2\)/);
    expect(again).toMatch(/Değişiklik yok/);
  });

  it('değişen görsel türünün eskileri silinip yenileri yüklenir, diğer türlere dokunulmaz', async () => {
    makeRoot({ shots: SHOTS });
    const fake = new FakePlay();
    await run(fake, { commit: true });
    fs.writeFileSync(path.join(tmp, 'magaza/ekran-goruntuleri/google-play/tr-TR/telefon/02-doldur.png'), png(1080, 1920, 'yeni'));
    fake.calls = [];
    await run(fake, { commit: true });
    const touched = fake.writes().filter((c) => c.path.includes('/listings/')).map((c) => `${c.method} ${c.path.split('/').pop()}`);
    expect(touched).toEqual(['DELETE phoneScreenshots', 'POST phoneScreenshots', 'POST phoneScreenshots']);
    expect(fake.state.images['tr-TR'].phoneScreenshots[1].sha256).toBe(sha(png(1080, 1920, 'yeni')));
  });

  it('Play kendisi incelemeye gönderiyorsa: yayında olmayan uygulamada parametresiz kaydedilir, yayındakinde hiçbir şey kaydedilmez', async () => {
    makeRoot();
    const draft = new FakePlay({ review: 'auto' });
    const rep = (await run(draft, { commit: true })).join('\n');
    expect(draft.commits).toEqual([{ notSentForReview: false }]);
    expect(rep).toMatch(/yayında olmadığı için incelemeye gitmez/);

    const live = new FakePlay({ review: 'auto', live: true });
    const before = structuredClone(live.state);
    await expect(run(live, { commit: true })).rejects.toThrow(/--incelemeye-gonder.*Hiçbir şey kaydedilmedi/);
    expect(live.state).toEqual(before);
    expect(live.edits.size).toBe(0);
  });

  it('--incelemeye-gonder: yayındaki uygulamada parametresiz kaydedilir, rapor incelemeye gittiğini söyler', async () => {
    makeRoot();
    const live = new FakePlay({ review: 'auto', live: true });
    const rep = (await run(live, { commit: true, sendForReview: true })).join('\n');
    expect(live.commits).toEqual([{ notSentForReview: false }]);
    expect(rep).toMatch(/İNCELEMEYE GÖNDERDİ/);

    // Play incelemesiz kaydı kabul ediyorsa izin bir şey değiştirmez: incelemeye gitmez
    makeRoot();
    const manual = new FakePlay({ review: 'manual', live: true });
    const quiet = (await run(manual, { commit: true, sendForReview: true })).join('\n');
    expect(manual.commits).toEqual([{ notSentForReview: true }]);
    expect(quiet).toMatch(/incelemeye GÖNDERİLMEDİ/);
  });

  it('yarıda kalan kaydetmede taslak silinir: Play’de yarım değişiklik kalmaz', async () => {
    makeRoot({ shots: SHOTS });
    const fake = new FakePlay();
    fake.failUpload = true;
    const before = structuredClone(fake.state);
    await expect(run(fake, { commit: true })).rejects.toThrow(/HTTP 400 — Image is invalid/);
    expect(fake.state).toEqual(before);
    expect(fake.edits.size).toBe(0);
  });

  it('varsayılan dil değişince önce o dilin sayfası kurulur, sonra ayrıntılar yazılır', async () => {
    makeRoot({ doc: DOC.replace('- Varsayılan dil: `tr-TR`', '- Varsayılan dil: `en-US`') });
    const fake = new FakePlay();
    await run(fake, { commit: true });
    expect(fake.state.details.defaultLanguage).toBe('en-US');
    const order = fake.writes().map((c) => `${c.method} ${c.path.split('/').pop()}`);
    expect(order.indexOf('PUT en-US')).toBeLessThan(order.indexOf('PATCH details'));
  });
});
