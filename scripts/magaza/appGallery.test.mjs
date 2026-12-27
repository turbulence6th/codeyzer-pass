// @vitest-environment node
/**
 * AppGallery istemcisi: belge, görsel kuralları, anahtar, PS256 jeton ve bellekteki sahte AppGallery Connect'e
 * karşı prova ve yazma. Sahte AGC gerçeğindeki gibi hatayı HTTP 200 içinde `ret.code` ile verir, yüklemeyi imzalı
 * adresle alır, görselleri imzalı indirme adresiyle gösterir ve dosyayı olduğu gibi saklar.
 */
import { constants, createHash, generateKeyPairSync, verify } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AgcApi, checkListing, collectAssets, loadCredentials, makeToken, parseListing, runAppGallery, setupAppGallery, remoteVideo } from './appGallery.mjs';
import { POSIX_MODES, PROVA } from './ortak.mjs';

const ROOT = path.resolve(import.meta.dirname, '../..');
const REAL_DOC = fs.readFileSync(path.join(ROOT, 'magaza/appgallery.md'), 'utf8');

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const CRED = { key_id: 'kid-1', sub_account: '1234567890', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) };

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(zlib.crc32(body));
  return Buffer.concat([len, body, crc]);
}
/** En küçük JPEG başlığı (SOF0): readImageHeader ölçüyü buradan okur. */
function jpeg(w, h) {
  return Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, h >> 8, h & 255, w >> 8, w & 255, 0x03]), Buffer.alloc(20)]);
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
- Gizlilik politikası adresi: \`https://pass.codeyzer.com/tr/gizlilik/\`

## Türkçe (\`tr-TR\`)

### Ad (64)

\`\`\`text
Codeyzer Pass
\`\`\`

### Kısa tanıtım (80)

\`\`\`text
Sunucusuz parola yöneticisi.
\`\`\`

### Açıklama (8000)

\`\`\`text
Uzun açıklama.
\`\`\`

## English (\`en-US\`)

### Ad

\`\`\`text
Codeyzer Pass
\`\`\`

### Kısa tanıtım

\`\`\`text
Serverless password manager.
\`\`\`

### Açıklama

\`\`\`text
Long description.
\`\`\`
`;

/** Bellekteki AppGallery Connect. */
class FakeAgc {
  constructor({ exists = true } = {}) {
    this.exists = exists;
    this.calls = [];
    this.seq = 0;
    this.objects = new Map();
    this.appInfo = { defaultLang: 'tr-TR', privacyPolicy: '', releaseState: 0 };
    this.languages = { 'tr-TR': { lang: 'tr-TR', appName: 'Codeyzer Pass', briefInfo: 'eski', appDesc: 'eski', icon: '', deviceMaterials: [] } };
  }

  writes() {
    return this.calls.filter((c) => c.method !== 'GET');
  }

  dl(id) {
    return `https://obs.fake/dl/${id}?X-Amz-Signature=GIZLI`;
  }

  send = async (method, url, headers, body) => {
    const u = new URL(url);
    this.calls.push({ method, url, path: u.pathname, query: Object.fromEntries(u.searchParams), headers, body });
    const ok = (data = {}) => ({ status: 200, body: Buffer.from(JSON.stringify({ ret: { code: 0, msg: 'success' }, ...data })) });
    const fail = (code, msg) => ({ status: 200, body: Buffer.from(JSON.stringify({ ret: { code, msg } })) });

    if (u.host === 'obs.fake') {
      if (headers.Authorization) return { status: 403, body: Buffer.from('<Error>jeton gönderilmemeli</Error>') };
      const [, kind, id] = u.pathname.split('/');
      if (kind === 'up' && method === 'PUT') {
        if (headers['x-amz-meta-test'] !== 'imzali') return { status: 403, body: Buffer.from('<Error>SignatureDoesNotMatch</Error>') };
        this.objects.set(id, Buffer.from(body));
        return { status: 200, body: Buffer.alloc(0) };
      }
      if (kind === 'dl' && method === 'GET') return { status: 200, body: this.objects.get(id) };
      return { status: 404, body: Buffer.alloc(0) };
    }
    const auth = headers.Authorization ?? '';
    const [h, b, s] = auth.replace('Bearer ', '').split('.');
    const good = h && verify('sha256', Buffer.from(`${h}.${b}`), { key: publicKey, padding: constants.RSA_PKCS1_PSS_PADDING, saltLength: 32 }, Buffer.from(s, 'base64url'));
    if (!good) return { status: 401, body: Buffer.from('{"ret":{"code":205524993,"msg":"token invalid"}}') };

    const p = u.pathname;
    const j = typeof body === 'string' ? JSON.parse(body) : undefined;
    if (method === 'GET' && p === '/api/publish/v2/appid-list') return ok({ appids: this.exists && u.searchParams.get('packageName') === 'com.codeyzer.pass' ? [{ key: 'Codeyzer Pass', value: '1001' }] : [] });
    if (u.searchParams.get('appId') !== '1001') return fail(204144647, 'app not found');
    if (method === 'GET' && p === '/api/publish/v2/app-info') return ok({ appInfo: this.appInfo, languages: Object.values(this.languages) });
    if (method === 'PUT' && p === '/api/publish/v2/app-info') {
      Object.assign(this.appInfo, j);
      return ok();
    }
    if (method === 'PUT' && p === '/api/publish/v2/app-language-info') {
      if (Object.values(j).some((v) => typeof v === 'string' && [...v].some((ch) => ch.codePointAt(0) > 0xffff))) return fail(204144649, '[cds]update app information failed');
      this.languages[j.lang] = { icon: '', deviceMaterials: [], ...this.languages[j.lang], ...j };
      return ok();
    }
    if (method === 'GET' && p === '/api/publish/v2/upload-url/for-obs') {
      const id = `o${++this.seq}`;
      return ok({ urlInfo: { objectId: id, url: `https://obs.fake/up/${id}?X-Amz-Signature=GIZLI`, method: 'PUT', headers: [{ name: 'x-amz-meta-test', value: 'imzali' }] } });
    }
    if (method === 'PUT' && p === '/api/publish/v2/app-file-info') {
      const l = this.languages[j.lang];
      if (!l) return fail(204144650, 'language not found');
      if (j.files.some((f) => !this.objects.has(f.fileDestUrl))) return fail(204144651, 'file not uploaded');
      if (j.fileType === 0) l.icon = this.dl(j.files[0].fileDestUrl);
      if (j.fileType === 1) Object.assign(l, { videoUrl: this.dl(j.files[0].fileDestUrl), videoCover: this.dl(j.files[1].fileDestUrl), videoShowType: j.videoShowType });
      if (j.fileType === 2) l.deviceMaterials = [{ deviceType: 4, screenShots: j.files.map((f) => this.dl(f.fileDestUrl)), showType: j.imgShowType }];
      return ok();
    }
    if (p === '/api/publish/v2/app-submit') {
      this.submitted = true;
      return ok();
    }
    return { status: 404, body: Buffer.from('{}') };
  };
}

let tmp;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agc-'));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

function makeRoot({ doc = DOC, shots = {} } = {}) {
  fs.mkdirSync(path.join(tmp, 'magaza'), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'magaza/appgallery.md'), doc);
  for (const [rel, buf] of Object.entries(shots)) {
    const p = path.join(tmp, 'magaza/ekran-goruntuleri/appgallery', rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, buf);
  }
}
const shotsDir = () => path.join(tmp, 'magaza/ekran-goruntuleri/appgallery');
const run = (fake, opts = {}) => runAppGallery({ root: tmp, api: new AgcApi(CRED, { send: fake.send, sleep: async () => {} }), probe: async () => null, ...opts });

const SHOTS = {
  'tr-TR/simge.png': png(512, 512, 'simge', { alpha: true }),
  'tr-TR/ekran/01-kasa.png': png(1080, 1920, 'kasa'),
  'tr-TR/ekran/02-doldur.png': png(1080, 1920, 'doldur'),
  'tr-TR/ekran/03-kod.png': png(1080, 1920, 'kod'),
};

// ── belge ──

describe('mağaza belgesi (magaza/appgallery.md)', () => {
  it('iki dil ve zorunlu alanlarla ayrışır, sınırları aşmaz', () => {
    const l = parseListing(REAL_DOC);
    expect(Object.keys(l.locales)).toEqual(['tr-TR', 'en-US']);
    expect(l.settings).toMatchObject({ packageName: 'com.codeyzer.pass', defaultLanguage: 'en-US', privacyPolicy: expect.stringMatching(/^https:/) });
    expect(checkListing(l)).toEqual([]);
  });

  it('Huawei’de olmayanı vaat etmez: Google Drive, Chrome, Google Play; Apple’a özgü ve Android’de olmayan özellik yok', () => {
    for (const [locale, t] of Object.entries(parseListing(REAL_DOC).locales)) {
      for (const [k, v] of Object.entries(t)) {
        expect(v, `${locale}/${k}`).not.toMatch(/google drive|chrome|google play|icloud|face id|touch id|safari|app store|passkey|geçiş anahtar/i);
      }
      expect(t.appDesc, `${locale}/appDesc`).toMatch(/GMS/);
    }
  });

  it('görünen Türkçe metinlerde kayıt "parola"dır; "şifre" sadece şifrelemede, adda arama için "şifre yöneticisi" (AGENTS.md 5.9)', () => {
    for (const [k, v] of Object.entries(parseListing(REAL_DOC).locales['tr-TR'])) {
      const text = k === 'appName' ? v.replace(/şifre yöneticisi/i, '') : v;
      expect(text, k).not.toMatch(/şifre(?!l|siz| çöz)/i);
    }
  });

  it('sınır, emoji ve biçim hatalarını toplar', () => {
    const bad = DOC.replace('Sunucusuz parola yöneticisi.', 'Sunucusuz 🔒 ' + 'ç'.repeat(80)).replace('- Varsayılan dil: `tr-TR`', '- Varsayılan dil: `de-DE`').replace('https://pass.codeyzer.com/tr/gizlilik/', 'pass.codeyzer.com');
    const errs = checkListing(parseListing(bad)).join('\n');
    expect(errs).toMatch(/tr-TR\/briefInfo: \d+ > 80 karakter/);
    expect(errs).toMatch(/tr-TR\/briefInfo: 4 baytlık karakter \(🔒\)/);
    expect(errs).toMatch(/varsayılan dil de-DE/);
    expect(errs).toMatch(/gizlilik politikası https/);
    expect(() => parseListing(DOC.replace('- Varsayılan dil: `tr-TR`\n', ''))).toThrow(/Varsayılan dil/);
    expect(() => parseListing(DOC.replace('### Kısa tanıtım (80)', '### Özet'))).toThrow(/bilinmeyen alan "Özet"/);
  });
});

// ── görseller ──

describe('görseller', () => {
  it('simge ve ekran görüntüleri okunur; yön görselden', () => {
    makeRoot({ shots: SHOTS });
    const a = collectAssets(shotsDir(), ['tr-TR', 'en-US']);
    expect(a['tr-TR'].icon.name).toBe('simge.png');
    expect(a['tr-TR'].screens.showType).toBe(0);
    expect(a['tr-TR'].screens.images.map((i) => i.name)).toEqual(['01-kasa.png', '02-doldur.png', '03-kod.png']);
  });

  it('kurallara uymayan görsel sebebiyle reddedilir', () => {
    const three = (w, h, extra = {}) => Object.fromEntries([1, 2, 3].map((i) => [`tr-TR/ekran/0${i}.png`, png(w, h, String(i), extra)]));
    const cases = [
      [{ 'tr-TR/simge.png': png(300, 300) }, /216×216 ya da 512×512/],
      [{ 'tr-TR/ekran/01.png': png(1080, 1920), 'tr-TR/ekran/02.png': png(1080, 1920, 'b') }, /2 görsel; ekran görüntüleri 3–8/],
      [three(1080, 2400), /9:16 ya da 16:9/],
      [three(2160, 3840), /uzun kenar 800–1920/],
      [three(1080, 1920, { alpha: true }), /alfa/],
      [{ ...three(1080, 1920), 'tr-TR/ekran/04.png': png(1920, 1080, 'y') }, /dikey ve yatay/],
      [{ 'tr-TR/kapak.png': png(10, 10) }, /bilinmeyen dosya/],
      [{ 'de-DE/simge.png': png(512, 512) }, /belgede de-DE dili yok/],
    ];
    for (const [shots, why] of cases) {
      fs.rmSync(path.join(tmp, 'magaza'), { recursive: true, force: true });
      makeRoot({ shots });
      expect(() => collectAssets(shotsDir(), ['tr-TR', 'en-US'])).toThrow(why);
    }
  });
});

// ── anahtar ──

describe('anahtar', () => {
  it('jeton PS256 ile imzalı, Huawei’nin istediği alanlarda ve bir saatten kısa ömürlü', () => {
    const now = Date.UTC(2026, 10, 1);
    const [h, b, s] = makeToken(CRED, now).split('.');
    expect(JSON.parse(Buffer.from(h, 'base64url'))).toEqual({ alg: 'PS256', typ: 'JWT', kid: 'kid-1' });
    const body = JSON.parse(Buffer.from(b, 'base64url'));
    expect(body).toMatchObject({ iss: '1234567890', aud: 'https://oauth-login.cloud.huawei.com/oauth2/v3/token', iat: now / 1000 });
    expect(body.exp - body.iat).toBeLessThanOrEqual(3600);
    expect(verify('sha256', Buffer.from(`${h}.${b}`), { key: publicKey, padding: constants.RSA_PKCS1_PSS_PADDING, saltLength: 32 }, Buffer.from(s, 'base64url'))).toBe(true);
  });

  it('başkalarının okuyabildiği ya da tanınmayan anahtar reddedilir; kurulum taşır ve var olanın üstüne yazmaz', () => {
    const p = path.join(tmp, 'k.json');
    fs.writeFileSync(p, JSON.stringify(CRED), { mode: 0o644 });
    if (POSIX_MODES) {
      expect(() => loadCredentials(p)).toThrow(/chmod 600/);
      fs.chmodSync(p, 0o600);
    }
    expect(loadCredentials(p).key_id).toBe('kid-1');
    fs.writeFileSync(p, JSON.stringify({ type: 'service_account', client_email: 'x' }));
    expect(() => loadCredentials(p)).toThrow(/tanınmadı/);

    const src = path.join(tmp, 'indirilen.json');
    fs.writeFileSync(src, JSON.stringify(CRED));
    const dst = path.join(tmp, 'cfg', 'agc.json');
    expect(setupAppGallery({ json: src, dst })).not.toMatch(/PRIVATE KEY/);
    expect(fs.existsSync(src)).toBe(false);
    if (POSIX_MODES) expect(fs.statSync(dst).mode & 0o777).toBe(0o600);
    fs.writeFileSync(src, JSON.stringify(CRED));
    expect(() => setupAppGallery({ json: src, dst })).toThrow(/zaten var/);
    fs.writeFileSync(src, JSON.stringify({ type: 'service_account', client_email: 'a', private_key: 'PRIVATE KEY' }));
    expect(() => setupAppGallery({ json: src, dst: path.join(tmp, 'y.json') })).toThrow(/AppGallery servis hesabı anahtarı değil/);
  });

  it('ret.code hatası iletiye çevrilir; imzalı adres iletiye girmez', async () => {
    const fake = new FakeAgc();
    const api = new AgcApi(CRED, { send: fake.send });
    await expect(api.call('PUT', '/api/publish/v2/app-language-info?appId=1001', { lang: 'tr-TR', appName: 'Pass 🔒' })).rejects.toThrow(
      'PUT /api/publish/v2/app-language-info: AppGallery — [cds]update app information failed (kod 204144649) — metinde 4 baytlık karakter (emoji) olabilir',
    );
    const err = await api.raw('PUT', 'https://obs.fake/up/x?X-Amz-Signature=GIZLI', {}, Buffer.alloc(1)).catch((e) => e);
    expect(err.message).toBe('PUT imzalı adres (obs.fake): HTTP 403');
  });
});

// ── AppGallery Connect'e karşı ──

describe('AppGallery Connect', () => {
  it('prova sadece okur; farkı, yeni dili ve eksikleri yazar', async () => {
    makeRoot({ shots: SHOTS });
    const fake = new FakeAgc();
    const rep = (await run(fake, { probe: async () => 'HTTP 404' })).join('\n');
    expect(fake.writes()).toEqual([]);
    expect(rep).toMatch(/uygulama henüz yayında değil/);
    expect(rep).toMatch(/gizlilik politikası: null → "https:\/\/pass.codeyzer.com\/tr\/gizlilik\/"/);
    expect(rep).toMatch(/tr-TR briefInfo: "eski" → "Sunucusuz parola yöneticisi."/);
    expect(rep).toMatch(/en-US \(YENİ dil\)/);
    expect(rep).toMatch(/en-US simge: yok → simge.png \(tr-TR’nin simgesi\)/);
    expect(rep).toMatch(/tr-TR ekran görüntüleri: AppGallery’de 0 → yeni 3 dikey/);
    expect(rep).toMatch(/⚠ https:\/\/pass.codeyzer.com\/tr\/gizlilik\/: HTTP 404/);
    expect(rep).toContain(PROVA);
  });

  it('yazma: metinler, gizlilik politikası, simgeler (yeni dile varsayılan dilinki) ve ekran görüntüleri; incelemeye gönderilmez; ikinci çalıştırma bir şey yazmaz', async () => {
    makeRoot({ shots: SHOTS });
    const fake = new FakeAgc();
    const rep = (await run(fake, { commit: true })).join('\n');
    expect(fake.appInfo.privacyPolicy).toBe('https://pass.codeyzer.com/tr/gizlilik/');
    expect(fake.languages['tr-TR']).toMatchObject({ briefInfo: 'Sunucusuz parola yöneticisi.', appDesc: 'Uzun açıklama.' });
    expect(fake.languages['en-US']).toMatchObject({ appName: 'Codeyzer Pass', briefInfo: 'Serverless password manager.' });
    const icon = sha(SHOTS['tr-TR/simge.png']);
    for (const lang of ['tr-TR', 'en-US']) expect(sha(fake.objects.get(new URL(fake.languages[lang].icon).pathname.split('/').pop()))).toBe(icon);
    const shots = fake.languages['tr-TR'].deviceMaterials[0];
    expect(shots.showType).toBe(0);
    expect(shots.screenShots.map((u) => sha(fake.objects.get(new URL(u).pathname.split('/').pop())))).toEqual(['01-kasa', '02-doldur', '03-kod'].map((n) => sha(SHOTS[`tr-TR/ekran/${n}.png`])));
    expect(fake.languages['en-US'].deviceMaterials).toEqual([]); // çeviri kendi görseli olmadan
    const puts = fake.calls.filter((c) => c.url.startsWith('https://obs.fake/up/'));
    expect(puts.every((c) => !c.headers.Authorization && c.headers['x-amz-meta-test'] === 'imzali')).toBe(true);
    expect(fake.submitted).toBeUndefined();
    expect(rep).toMatch(/incelemeye GÖNDERİLMEDİ/);
    expect(rep).not.toMatch(/GIZLI|obs\.fake/);

    fake.calls = [];
    const again = (await run(fake, { commit: true })).join('\n');
    expect(fake.writes()).toEqual([]);
    expect(again).toMatch(/tr-TR simge: aynı/);
    expect(again).toMatch(/tr-TR ekran görüntüleri: aynı \(3\)/);
    expect(again).toMatch(/Değişiklik yok/);
  });

  it('değişen ekran görüntüsünde o dilin ekran görüntüleri yeniden yüklenir, simgeye dokunulmaz', async () => {
    makeRoot({ shots: SHOTS });
    const fake = new FakeAgc();
    await run(fake, { commit: true });
    fs.writeFileSync(path.join(shotsDir(), 'tr-TR/ekran/02-doldur.png'), png(1080, 1920, 'yeni'));
    fake.calls = [];
    await run(fake, { commit: true });
    const files = fake.writes().filter((c) => c.path === '/api/publish/v2/app-file-info').map((c) => JSON.parse(c.body));
    expect(files.map((f) => [f.lang, f.fileType, f.files.length])).toEqual([['tr-TR', 2, 3]]);
  });

  it('tanıtım videosu yalnız --video ile yüklenir: her dile video ve kapak (fileType 1, yatay); provada dosyası denetlenir', async () => {
    const doc = DOC.replace('## Türkçe', '- Tanıtım videosu: `calisma/video/tanitim.mp4`\n- Video kapağı: `calisma/video/kapak.jpg`\n\n## Türkçe');
    makeRoot({ doc, shots: SHOTS });
    const fake = new FakeAgc();
    await expect(run(fake, { video: true })).rejects.toThrow(/tanitim\.mp4 yok/);
    fs.mkdirSync(path.join(tmp, 'calisma/video'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'calisma/video/tanitim.mp4'), Buffer.from('mp4 baytları'));
    fs.writeFileSync(path.join(tmp, 'calisma/video/kapak.jpg'), jpeg(1280, 720));
    expect((await run(fake)).join('\n')).toMatch(/tr-TR tanıtım videosu: yok \(yüklemek için --video\)/);
    expect(fake.writes()).toEqual([]);
    await run(fake, { commit: true, video: true });
    const videos = fake.writes().filter((c) => c.path === '/api/publish/v2/app-file-info').map((c) => JSON.parse(c.body)).filter((f) => f.fileType === 1);
    expect(videos.map((f) => [f.lang, f.videoShowType, f.files.map((x) => x.fileName)])).toEqual([
      ['tr-TR', 1, ['tanitim.mp4', 'kapak.jpg']],
      ['en-US', 1, ['tanitim.mp4', 'kapak.jpg']],
    ]);
    expect(fake.objects.get(new URL(fake.languages['tr-TR'].videoUrl).pathname.split('/').pop()).toString()).toBe('mp4 baytları');
    fake.calls = [];
    expect((await run(fake, { commit: true })).join('\n')).toMatch(/tr-TR tanıtım videosu: var, dokunulmaz/);
    expect(fake.writes()).toEqual([]);
  });

  it('dağıtım ülkelerinde Çin ana karası varsa uyarır, yoksa susar', async () => {
    makeRoot();
    const fake = new FakeAgc();
    fake.appInfo.publishCountry = 'TR,DE,CN,HK';
    expect((await run(fake)).join('\n')).toMatch(/⚠ Dağıtım ülkelerinde Çin ana karası \(CN\) var/);
    fake.appInfo.publishCountry = 'TR,DE,HK,TW';
    expect((await run(fake)).join('\n')).not.toMatch(/Çin ana karası/);
    expect(fake.writes()).toEqual([]);
  });

  it('paket adı yoksa uygulama kimliğinin nereye yazılacağını söyler', async () => {
    makeRoot();
    await expect(run(new FakeAgc({ exists: false }))).rejects.toThrow(/paket adı henüz atanmamıştır .*Uygulama kimliği: `…`.*Uygulama bilgileri/);
  });

  it('paket adı atanmamış uygulama belgedeki kimlikle bulunur; paket adı başka uygulamadaysa durur', async () => {
    const withId = (id) => DOC.replace('- Varsayılan dil: `tr-TR`', `- Varsayılan dil: \`tr-TR\`\n- Uygulama kimliği: \`${id}\``);
    makeRoot({ doc: withId('1001') });
    const fake = new FakeAgc({ exists: false });
    const rep = (await run(fake, { commit: true })).join('\n');
    expect(rep).toMatch(/paket adı henüz atanmadı: AppGallery onu ilk APK’dan alır/);
    expect(fake.languages['en-US'].briefInfo).toBe('Serverless password manager.');

    makeRoot({ doc: withId('2002') });
    const other = new FakeAgc();
    await expect(run(other)).rejects.toThrow(/başka bir uygulamada \(uygulama kimliği 1001\); belgedeki kimlik 2002/);
    expect(other.writes()).toEqual([]);
    expect(checkListing(parseListing(withId('C1001'))).join()).toMatch(/sadece rakam/);
  });
});

describe('AppGallery tanıtım videosu var mı (remoteVideo)', () => {
  it('video adresi olan alan videodur; boş JSON metni (video kaldırılınca kalan "[]", "{}") video değildir', () => {
    expect(remoteVideo({ introVideo: '[{"videoUrl":"https://x/v.mp4"}]' })).toBe(true);
    expect(remoteVideo({ videoUrl: 'https://x/v.mp4', videoShowType: 1 })).toBe(true);
    expect(remoteVideo({ introVideo: '[]' })).toBe(false);
    expect(remoteVideo({ introVideo: '{}' })).toBe(false);
    expect(remoteVideo({ introVideo: 'null' })).toBe(false);
    expect(remoteVideo({ introVideo: ' ' })).toBe(false);
    expect(remoteVideo({ videoShowType: 1 })).toBe(false);
    expect(remoteVideo({ deviceMaterials: [{ introVideo: '[]' }, { videoUrl: 'https://x/v.mp4' }] })).toBe(true);
    expect(remoteVideo(undefined)).toBe(false);
  });
});

