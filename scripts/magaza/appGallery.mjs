/**
 * AppGallery Connect API (Publishing v2) ile mağaza girişi (Huawei; Android uygulaması, APK). Codeyzer Screen'in
 * `tools/promo/promokit/store.py`'sindeki AppGallery istemcisinin Pass karşılığı; App Store ve Play araçlarıyla
 * aynı ilkeler:
 *
 * - Metnin tek kaynağı `magaza/appgallery.md` (ayrıştırılır, sınırlar denetlenir; biçim bozulursa durur).
 * - Görseller `magaza/ekran-goruntuleri/appgallery/<dil>/`: `simge.png` ve `ekran/` (dosya adının sırası
 *   mağazadaki sıra). Olmayan dosyaya ve klasöre dokunulmaz.
 * - Varsayılan PROVA: sadece okur, farkı yazar. Yazma yalnız `--commit` ile. AppGallery'de Play'deki gibi taslak
 *   (edit) yoktur: her yazma uygulamanın yayınlanmamış sürüm bilgisine hemen gider. İncelemeye gönderme
 *   (`app-submit`) hiç yapılmaz.
 * - Görsel karşılaştırması içerikle: AppGallery yüklenen dosyayı olduğu gibi saklar (Kasım 2026'da Screen'in
 *   kaydında ölçüldü), görseller imzalı adresten indirilip SHA-256'ları karşılaştırılır; aynıysa yüklenmez.
 *   İmzalı adresler rapora ve hata iletisine yazılmaz.
 * - Anahtar depoda değil: Screen'in AppGallery servis hesabıyla aynı dosya (`~/.config/codeyzer-promo/appgallery.json`,
 *   sadece sahibi okuyabilir). İki tür: servis hesabı (key_id, private_key, sub_account: PS256 JWT doğrudan
 *   Bearer olur) ya da API istemcisi (client_id, client_secret: jeton alınır).
 * - Bağımlılık yok: Node'un crypto'su ve fetch'i.
 *
 * Uç noktalar (Screen'in istemcisi ve kaydı, Kasım 2026): `appid-list` (paket adından uygulama), `app-info`
 * (okuma: appInfo ve dil başına ad, kısa tanıtım, açıklama, yenilikler, simge, ekran görüntüleri; yazma:
 * gizlilik politikası), `app-language-info` (dil başına metin), `upload-url/for-obs` (imzalı yükleme adresi) →
 * PUT → `app-file-info` (fileType 0 simge, 2 ekran görüntüsü; imgShowType 0 dikey, 1 yatay). AppGallery yeni
 * dile simge ister (Screen'de gönderim simgesiz dilde durdu): o dilin simgesi yoksa varsayılan dilinki yüklenir.
 * Yaş derecelendirmesi, gizlilik etiketleri, izin gerekçeleri, kategori, ülkeler ve APK API ile yazılmaz.
 */
import { constants, createHash, sign } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { CRED_DIR, MagazaError, PROVA, bullets, chars, diffLine, fenced, fetchSend, imagesIn, imageInfo, isHttpsUrl, localeOf, probeUrl, readPrivateJson, splitSections, writePrivate } from './ortak.mjs';

export const AGC = 'https://connect-api.cloud.huawei.com';
export const TOKEN_URI = 'https://oauth-login.cloud.huawei.com/oauth2/v3/token';
export const LISTING = 'magaza/appgallery.md';
export const SHOTS_DIR = 'magaza/ekran-goruntuleri/appgallery';
/** Screen'deki adla aynı: iki uygulama aynı anahtarı kullanır. */
export const CRED_ENV = 'APPGALLERY_CREDENTIALS_JSON';

export const SETUP =
  'kurulum (bir kez): AppGallery Connect › Kullanıcılar ve izinler › API anahtarı › Connect API › servis hesabı ' +
  '(rol: Uygulama yöneticisi) → anahtar dosyasını indir → npm run magaza -- kurulum appgallery <anahtar.json> (dosya ' +
  'taşınır, sadece sen okuyabilirsin; sohbete ya da depoya yapıştırma). Codeyzer Screen’in anahtarı varsa yeni anahtar gerekmez.';

// ── metin: tek kaynak magaza/appgallery.md ──

const FIELDS = {
  Ad: { key: 'appName', max: 64, required: true },
  'Kısa tanıtım': { key: 'briefInfo', max: 80, required: true },
  Açıklama: { key: 'appDesc', max: 8000, required: true },
  Yenilikler: { key: 'newFeatures', max: 500 },
};
const SETTINGS = {
  'Paket adı': 'packageName',
  'Varsayılan dil': 'defaultLanguage',
  'Gizlilik politikası adresi': 'privacyPolicy',
  'Uygulama kimliği': 'appId',
  // Tanıtım videosu: YouTube bağlantısı değil dosya (Screen'in store.py'si gibi: fileType 1, önce video sonra kapak, yatay);
  // yollar deponun köküne göre, dosyalar çalışma klasöründe (git'e girmez; scripts/gorsel/video.mjs üretir)
  'Tanıtım videosu': 'video',
  'Video kapağı': 'videoCover',
};

export function parseListing(text, file = LISTING) {
  const out = { settings: {}, locales: {} };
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
    }
  }
  if (!out.settings.packageName) throw new MagazaError(`${file}: "## Ayarlar" bölümünde "Paket adı" yok`);
  if (!out.settings.defaultLanguage) throw new MagazaError(`${file}: "## Ayarlar" bölümünde "Varsayılan dil" yok (yeni dile onun simgesi yüklenir)`);
  if (!Object.keys(out.locales).length) throw new MagazaError(`${file}: dil bölümü yok (ör. "## Türkçe (\`tr-TR\`)")`);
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
  const missing = Object.entries(FIELDS).filter(([, f]) => f.required && !(f.key in t)).map(([n]) => n);
  if (missing.length) throw new MagazaError(`${where}: eksik alan: ${missing.join(', ')}`);
  return t;
}

export function checkListing(listing) {
  const errs = [];
  const s = listing.settings;
  if (!/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/i.test(s.packageName)) errs.push(`paket adı geçersiz: ${s.packageName}`);
  if (!listing.locales[s.defaultLanguage]) errs.push(`varsayılan dil ${s.defaultLanguage}: belgede bu dilin bölümü yok`);
  if (s.appId !== undefined && !/^\d+$/.test(s.appId)) errs.push(`uygulama kimliği sadece rakam olur: ${s.appId} (AppGallery Connect › Uygulama bilgileri › Uygulama kimliği)`);
  if ((s.video === undefined) !== (s.videoCover === undefined)) errs.push('tanıtım videosu ve video kapağı birlikte verilir');
  if (s.video !== undefined && !/\.mp4$/i.test(s.video)) errs.push(`tanıtım videosu MP4 olmalı: ${s.video}`);
  if (s.privacyPolicy !== undefined && !isHttpsUrl(s.privacyPolicy)) errs.push(`gizlilik politikası https:// ile başlayan bir adres olmalı: ${s.privacyPolicy}`);
  for (const [locale, t] of Object.entries(listing.locales)) {
    if (!/^[a-z]{2,3}-[A-Z]{2}$/.test(locale)) errs.push(`${locale}: AppGallery dil kodu biçiminde değil (ör. tr-TR, en-US)`);
    for (const [name, f] of Object.entries(FIELDS)) {
      const v = t[f.key];
      if (v === undefined) continue;
      const at = `${locale}/${f.key}`;
      if (!v.trim()) errs.push(`${at}: boş`);
      if (v !== v.trim()) errs.push(`${at}: başında ya da sonunda boşluk var`);
      if (chars(v) > f.max) errs.push(`${at}: ${chars(v)} > ${f.max} karakter (${name})`);
      if (['appName', 'briefInfo'].includes(f.key) && v.includes('\n')) errs.push(`${at}: tek satır olmalı`);
      // AppGallery 4 baytlık karakteri (emoji) genel bir hatayla reddeder (Screen, Ekim 2026: kod 204144649)
      const wide = [...v].find((ch) => ch.codePointAt(0) > 0xffff);
      if (wide) errs.push(`${at}: 4 baytlık karakter (${wide}) AppGallery’de reddedilir`);
    }
  }
  return errs;
}

// ── görseller ──

const MB = 1024 * 1024;
const portrait169 = (w, h) => Math.abs(w * 16 - h * 9) <= 16;
const landscape169 = (w, h) => Math.abs(w * 9 - h * 16) <= 16;

function checkIcon(img) {
  if (img.format !== 'png') return 'PNG olmalı';
  if (img.width !== img.height || ![216, 512].includes(img.width)) return '216×216 ya da 512×512 olmalı (köşeler kare: sistem yuvarlar)';
  if (img.size > 2 * MB) return '2 MB’tan büyük';
  return null;
}
function checkScreen(img) {
  if (img.alpha) return 'alfa (saydamlık) olmamalı';
  if (!portrait169(img.width, img.height) && !landscape169(img.width, img.height)) return '9:16 ya da 16:9 olmalı';
  if (Math.max(img.width, img.height) < 800 || Math.max(img.width, img.height) > 1920) return 'uzun kenar 800–1920 px olmalı (ör. 1080×1920)';
  if (img.size > 2 * MB) return '2 MB’tan büyük';
  return null;
}

/** `{ [dil]: { icon?: görsel, screens?: { showType, images } } }`. */
export function collectAssets(dir, locales) {
  const out = {};
  if (!fs.existsSync(dir)) return out;
  for (const lang of fs.readdirSync(dir).filter((n) => !n.startsWith('.')).sort()) {
    const langDir = path.join(dir, lang);
    if (!fs.statSync(langDir).isDirectory()) continue;
    if (!locales.includes(lang)) throw new MagazaError(`${langDir}: belgede ${lang} dili yok (${locales.join(', ')})`);
    out[lang] = {};
    for (const entry of fs.readdirSync(langDir).filter((n) => !n.startsWith('.')).sort()) {
      const p = path.join(langDir, entry);
      if (entry === 'ekran' && fs.statSync(p).isDirectory()) {
        const images = imagesIn(p);
        if (images.length < 3 || images.length > 8) throw new MagazaError(`${p}: ${images.length} görsel; ekran görüntüleri 3–8 tane olur`);
        for (const img of images) {
          const why = checkScreen(img);
          if (why) throw new MagazaError(`${img.file}: ${img.width}×${img.height} — ${why}`);
        }
        const kinds = new Set(images.map((i) => (i.height > i.width ? 0 : 1)));
        if (kinds.size > 1) throw new MagazaError(`${p}: dikey ve yatay görseller karışık; AppGallery dil başına tek yön alır`);
        out[lang].screens = { showType: [...kinds][0], images };
      } else if (entry === 'simge.png') {
        const img = imageInfo(p);
        const why = checkIcon(img);
        if (why) throw new MagazaError(`${p}: ${img.width}×${img.height} — ${why}`);
        out[lang].icon = img;
      } else {
        throw new MagazaError(`${p}: bilinmeyen dosya (simge.png ya da ekran/ klasörü)`);
      }
    }
  }
  return out;
}

/**
 * Tanıtım videosu ve kapağı (yalnız `--video` ile yüklenir): MP4 ve 16:9 JPEG kapak (2 MB'a kadar, ekran görüntüleriyle aynı
 * sınır). Dönüş upload()'un beklediği biçimde: { file, ref, name, size, sha256 }.
 */
export function collectVideo(root, settings) {
  if (!settings.video) throw new MagazaError(`--video: ${LISTING} › Ayarlar’da "Tanıtım videosu" ve "Video kapağı" yok`);
  const entry = (rel) => {
    const file = path.join(root, rel);
    if (!fs.existsSync(file)) throw new MagazaError(`${rel} yok (önce: node scripts/gorsel/video.mjs)`);
    const bytes = fs.readFileSync(file);
    return { file, ref: path.basename(file), name: path.basename(file), size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
  };
  const mp4 = entry(settings.video);
  if (mp4.size > 100 * MB) throw new MagazaError(`${settings.video}: ${(mp4.size / MB).toFixed(1)} MB; 100 MB’tan küçük olmalı`);
  const cover = entry(settings.videoCover);
  const img = imageInfo(cover.file);
  if (img.format !== 'jpeg' || !landscape169(img.width, img.height) || img.size > 2 * MB)
    throw new MagazaError(`${settings.videoCover}: ${img.width}×${img.height} ${img.format}; kapak 16:9 JPEG ve 2 MB’tan küçük olmalı`);
  return { mp4, cover };
}

/**
 * AppGallery'deki dilin tanıtım videosu var mı. Alan adı belgeli değil: 19 Aralık 2026'da yüklenen video `app-info`'da dilin
 * `introVideo` alanında göründü (kare ve video adreslerinin JSON metni); "video" geçen dolu bir alan aranır (videoShowType hariç).
 * Boş JSON metni ("[]", "{}", "null") dolu sayılmaz: video kaldırılınca alan böyle kalabilir, "var, dokunulmaz" denirdi.
 */
export function remoteVideo(have) {
  const filled = (v) => {
    if (Array.isArray(v)) return v.length > 0;
    if (typeof v !== 'string' || v.trim() === '') return false;
    try {
      const parsed = JSON.parse(v);
      if (parsed === null || parsed === '') return false;
      return typeof parsed === 'object' ? Object.keys(parsed).length > 0 : true;
    } catch {
      return true;
    }
  };
  const scan = (o) => Object.entries(o ?? {}).some(([k, v]) => /video/i.test(k) && k !== 'videoShowType' && filled(v));
  return scan(have) || (have?.deviceMaterials ?? []).some(scan);
}

// ── anahtar ──

export const credentialPath = (env = process.env) => env[CRED_ENV] || path.join(CRED_DIR, 'appgallery.json');

const isServiceAccount = (c) => c && c.key_id && c.sub_account && String(c.private_key ?? '').includes('PRIVATE KEY');
const isApiClient = (c) => c && c.client_id && c.client_secret;

export function loadCredentials(p) {
  const c = readPrivateJson(p, SETUP);
  if (!isServiceAccount(c) && !isApiClient(c))
    throw new MagazaError(`${p}: AppGallery anahtarı tanınmadı: servis hesabı (key_id, private_key, sub_account) ya da API istemcisi (client_id, client_secret) olmalı`);
  return c;
}

export function setupAppGallery({ json, dst = credentialPath() }) {
  if (!json || !fs.existsSync(json)) throw new MagazaError(`anahtar dosyası yok: ${json ?? '(verilmedi)'}`);
  let c;
  try {
    c = JSON.parse(fs.readFileSync(json, 'utf8'));
  } catch {
    throw new MagazaError(`${json}: JSON okunamadı`);
  }
  if (c.type === 'service_account' || !isServiceAccount(c))
    throw new MagazaError(`${json}: AppGallery servis hesabı anahtarı değil (AppGallery Connect › Kullanıcılar ve izinler › API anahtarı › servis hesabı)`);
  if (fs.existsSync(dst)) throw new MagazaError(`${dst} zaten var (Codeyzer Screen’in anahtarı olabilir; aynı anahtar Pass için de kullanılır). Değiştirmek için önce o dosyayı kendin sil.`);
  writePrivate(dst, JSON.stringify(c, null, 2));
  fs.rmSync(json);
  return `✓ AppGallery anahtarı kaydedildi: ${dst} (sadece sen okuyabilirsin; indirilen ${path.basename(json)} silindi)`;
}

const b64url = (b) => Buffer.from(b).toString('base64url');

/** Servis hesabı jetonu: PS256 imzalı JWT, doğrudan Bearer olarak gönderilir. */
export function makeToken(c, now = Date.now()) {
  const iat = Math.floor(now / 1000);
  const head = b64url(JSON.stringify({ alg: 'PS256', typ: 'JWT', kid: c.key_id }));
  const body = b64url(JSON.stringify({ aud: c.token_uri || TOKEN_URI, iss: c.sub_account, iat, exp: iat + 3600 }));
  const sig = sign('sha256', Buffer.from(`${head}.${body}`), { key: c.private_key, padding: constants.RSA_PKCS1_PSS_PADDING, saltLength: 32 });
  return `${head}.${body}.${b64url(sig)}`;
}

export class AgcApi {
  constructor(cred, { send = fetchSend, now = Date.now, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
    this.cred = cred;
    this.send = send;
    this.now = now;
    this.sleep = sleep;
    this.headers = null;
    this.at = 0;
  }

  async auth() {
    const t = this.now();
    if (this.headers && t - this.at < 45 * 60_000) return this.headers;
    const c = this.cred;
    if (isApiClient(c)) {
      const { status, body } = await this.send('POST', `${AGC}/api/oauth2/v1/token`, { 'Content-Type': 'application/json' }, JSON.stringify({ grant_type: 'client_credentials', client_id: c.client_id, client_secret: c.client_secret }));
      const j = JSON.parse(body.toString('utf8') || '{}');
      if (status >= 400 || !j.access_token) throw new MagazaError(`AppGallery girişi: HTTP ${status} — ${j.ret?.msg ?? 'jeton gelmedi'} (API istemcisinin anahtarını denetle)`, status);
      this.headers = { client_id: c.client_id, Authorization: `Bearer ${j.access_token}` };
    } else {
      this.headers = { Authorization: `Bearer ${makeToken(c, t)}` };
    }
    this.at = t;
    return this.headers;
  }

  /** AGC çağrısı: hata HTTP 200 içinde `ret.code` ile de gelir. */
  async call(method, p, json) {
    const headers = { ...(await this.auth()) };
    let body;
    if (json !== undefined) {
      body = JSON.stringify(json);
      headers['Content-Type'] = 'application/json';
    }
    for (let attempt = 0; ; attempt++) {
      const { status, body: raw } = await this.send(method, AGC + p, headers, body);
      if ((status === 429 || status >= 500) && method === 'GET' && attempt < 2) {
        await this.sleep(2000 * (attempt + 1));
        continue;
      }
      let j = {};
      try {
        j = raw.length ? JSON.parse(raw.toString('utf8')) : {};
      } catch {
        // JSON değil
      }
      const where = `${method} ${p.split('?')[0]}`;
      if (status >= 400) throw new MagazaError(`${where}: HTTP ${status} — ${j.ret?.msg ?? raw.toString('utf8').slice(0, 300)}${status === 401 || status === 403 ? ' (anahtarın rolü yetmiyor ya da anahtar iptal edilmiş: Uygulama yöneticisi olmalı)' : ''}`, status);
      if ((j.ret?.code ?? 0) !== 0) throw new MagazaError(`${where}: AppGallery — ${j.ret.msg ?? '?'} (kod ${j.ret.code})${j.ret.code === 204144649 ? ' — metinde 4 baytlık karakter (emoji) olabilir' : ''}`, status);
      return j;
    }
  }

  /** İmzalı adres (yükleme ya da indirme): jeton gönderilmez, adres iletiye yazılmaz. */
  async raw(method, url, headers = {}, data) {
    const { status, body } = await this.send(method, url, headers, data);
    if (status >= 400) throw new MagazaError(`${method} imzalı adres (${new URL(url).host}): HTTP ${status}`, status);
    return body;
  }
}

// ── eşitleme ──

const sha256 = (b) => createHash('sha256').update(b).digest('hex');
const SHOW = ['dikey', 'yatay'];

async function remoteHashes(api, urls) {
  const out = [];
  for (const u of urls) out.push(sha256(await api.raw('GET', u)));
  return out;
}

async function upload(api, appId, img) {
  const q = `appId=${appId}&fileName=${encodeURIComponent(img.ref)}&contentLength=${img.size}`;
  const info = (await api.call('GET', `/api/publish/v2/upload-url/for-obs?${q}`)).urlInfo;
  if (!info?.url || !info.objectId) throw new MagazaError('AppGallery yükleme adresi vermedi');
  const headers = Array.isArray(info.headers) ? Object.fromEntries(info.headers.map((h) => [h.name, h.value])) : (info.headers ?? {});
  const bytes = fs.readFileSync(img.file);
  if (sha256(bytes) !== img.sha256) throw new MagazaError(`${img.file}: prova ile yükleme arasında dosya değişti; yeniden çalıştır`);
  await api.raw(info.method ?? 'PUT', info.url, headers, bytes);
  return { fileName: img.ref, fileDestUrl: info.objectId };
}

export async function syncAppGallery({ api, listing, assets = {}, commit = false, probe = probeUrl, video = null }) {
  const s = listing.settings;
  const pkg = s.packageName;
  // AppGallery paket adını uygulama oluşturulurken sormaz, ilk APK'dan alır: o zamana kadar uygulama kimliğiyle bulunur
  const ids = (await api.call('GET', `/api/publish/v2/appid-list?packageName=${encodeURIComponent(pkg)}`)).appids ?? [];
  if (s.appId && ids.length && ids[0].value !== s.appId)
    throw new MagazaError(`${pkg} paket adı AppGallery’de başka bir uygulamada (uygulama kimliği ${ids[0].value}); belgedeki kimlik ${s.appId}. Hangisi doğruysa belgeye o yazılır.`);
  if (!s.appId && !ids.length)
    throw new MagazaError(
      `AppGallery Connect’te ${pkg} paket adlı uygulama yok. Uygulama oluşturulduysa paket adı henüz atanmamıştır (AppGallery onu ilk APK’dan alır): ` +
        `uygulama kimliğini ${LISTING} › Ayarlar’a yaz: "- Uygulama kimliği: \`…\`" (AppGallery Connect › Uygulamalarım › Codeyzer Pass › Uygulama bilgileri). ` +
        `Uygulama yoksa: Uygulamalarım › Yeni uygulama (Android).`,
    );
  const appId = s.appId ?? ids[0].value;
  const info = await api.call('GET', `/api/publish/v2/app-info?appId=${appId}`);
  const app = info.appInfo ?? {};
  const langs = Object.fromEntries((info.languages ?? []).filter((l) => l.lang).map((l) => [l.lang, l]));
  const rep = [`AppGallery · ${pkg} (appId ${appId}, varsayılan dil ${app.defaultLang ?? '?'})`];
  if (!ids.length) rep.push(`paket adı henüz atanmadı: AppGallery onu ilk APK’dan alır ve sonra değişmez; APK’nın paket adı ${pkg} olmalı`);
  if (app.onShelfVersionNumber) rep.push('uygulama yayında: yazılanlar yayınlanmamış sürüm bilgisine gider, gönderilince incelenir');
  else rep.push('uygulama henüz yayında değil: yazılanlar taslakta kalır, inceleme gönderilince');
  if (app.defaultLang && app.defaultLang !== s.defaultLanguage) rep.push(`⚠ AppGallery’nin varsayılan dili ${app.defaultLang}, belgede ${s.defaultLanguage} (varsayılan dil AppGallery Connect’te değişir)`);
  // Çin ana karası dağıtımda olmaz: Çince gizlilik politikası, MIIT kaydı ve yazılım telif belgesi ister (4.0.0 "bütün ülkeler"
  // seçiliyken bu yüzden de reddedildi, 7 Aralık 2026; magaza/appgallery.md › Elle yapılanlar)
  if (String(app.publishCountry ?? '').split(',').includes('CN'))
    rep.push('⚠ Dağıtım ülkelerinde Çin ana karası (CN) var: AppGallery Connect › Version information › Country/Region for release’ten çıkarılır (Çince gizlilik politikası, MIIT kaydı ve yazılım telif belgesi ister)');
  const ops = [];

  if (s.privacyPolicy !== undefined) {
    rep.push(diffLine('gizlilik politikası', app.privacyPolicy || null, s.privacyPolicy));
    if ((app.privacyPolicy ?? '') !== s.privacyPolicy)
      ops.push({ label: 'gizlilik politikası yazıldı', run: () => api.call('PUT', `/api/publish/v2/app-info?appId=${appId}&releaseType=1`, { privacyPolicy: s.privacyPolicy }) });
  }

  const defaultIcon = assets[s.defaultLanguage]?.icon ?? null;
  for (const [lang, t] of Object.entries(listing.locales)) {
    const have = langs[lang];
    rep.push(`${lang}${have ? '' : ' (YENİ dil)'} · mağaza sayfası:`);
    let changed = false;
    for (const [k, v] of Object.entries(t)) {
      rep.push(diffLine(`${lang} ${k}`, have?.[k], v));
      if ((have?.[k] ?? '') !== v) changed = true;
    }
    if (changed) ops.push({ label: `${lang} metinleri yazıldı`, run: () => api.call('PUT', `/api/publish/v2/app-language-info?appId=${appId}`, { lang, ...t }) });

    const local = assets[lang] ?? {};
    // simge: dilin kendi simgesi; yoksa ve AppGallery'de de yoksa varsayılan dilinki (yeni dil simgesiz gönderilemez)
    const icon = local.icon ?? (!have?.icon ? defaultIcon : null);
    if (icon) {
      const same = have?.icon ? (await remoteHashes(api, [have.icon]))[0] === icon.sha256 : false;
      rep.push(`  ${lang} simge: ${same ? 'aynı' : `${have?.icon ? 'değişiyor' : 'yok'} → ${icon.name}${local.icon ? '' : ` (${s.defaultLanguage}’nin simgesi)`}`}`);
      if (!same) ops.push({ label: `${lang} simge yüklendi`, run: async () => api.call('PUT', `/api/publish/v2/app-file-info?appId=${appId}`, { lang, fileType: 0, files: [await upload(api, appId, icon)] }) });
    } else if (!have?.icon) rep.push(`  ${lang} simge: AppGallery’de yok, yerelde yok ⚠ gönderim ister`);

    const remoteShots = (have?.deviceMaterials ?? []).find((d) => d.deviceType === 4)?.screenShots ?? [];
    if (local.screens) {
      const { images, showType } = local.screens;
      const hashes = remoteShots.length === images.length ? await remoteHashes(api, remoteShots) : [];
      const same = hashes.length === images.length && hashes.every((h, i) => h === images[i].sha256);
      rep.push(`  ${lang} ekran görüntüleri: ${same ? `aynı (${images.length})` : `AppGallery’de ${remoteShots.length} → yeni ${images.length} ${SHOW[showType]} (${images.map((i) => i.name).join(', ')})`}`);
      if (!same)
        ops.push({
          label: `${lang} ekran görüntüleri yüklendi (${images.length})`,
          run: async () => {
            const files = [];
            for (const img of images) files.push(await upload(api, appId, img));
            await api.call('PUT', `/api/publish/v2/app-file-info?appId=${appId}`, { lang, fileType: 2, imgShowType: showType, files });
          },
        });
    } else if (remoteShots.length) rep.push(`  ${lang} ekran görüntüleri: AppGallery’de ${remoteShots.length} — yerelde yok, dokunulmaz`);
    else if (lang === s.defaultLanguage) rep.push(`  ${lang} ekran görüntüleri: AppGallery’de yok, yerelde yok ⚠ gönderim en az 3 ister`);

    // Tanıtım videosu: içeriği karşılaştırılamaz (AppGallery yeniden kodlar), yalnız --video ile yüklenir
    const hasVideo = remoteVideo(have);
    if (video) {
      rep.push(`  ${lang} tanıtım videosu: ${hasVideo ? 'AppGallery’dekinin yerine' : 'yok →'} ${video.mp4.name} (${(video.mp4.size / MB).toFixed(1)} MB) + kapak ${video.cover.name}`);
      ops.push({
        label: `${lang} tanıtım videosu yüklendi`,
        run: async () => {
          const files = [await upload(api, appId, video.mp4), await upload(api, appId, video.cover)];
          await api.call('PUT', `/api/publish/v2/app-file-info?appId=${appId}`, { lang, fileType: 1, videoShowType: 1, files });
        },
      });
    } else rep.push(`  ${lang} tanıtım videosu: ${hasVideo ? 'var, dokunulmaz' : 'yok'}${s.video ? ' (yüklemek için --video)' : ''}`);
  }
  for (const lang of Object.keys(langs)) if (!listing.locales[lang]) rep.push(`${lang}: AppGallery’de var, belgede yok — dokunulmaz`);

  if (!commit) {
    if (s.privacyPolicy) {
      const problem = await probe(s.privacyPolicy);
      if (problem) rep.push(`⚠ ${s.privacyPolicy}: ${problem} — inceleme gizlilik politikasını açar (geliştiricinin adı da yazmalı)`);
    }
    rep.push(ops.length ? `${ops.length} değişiklik yazılacak.` : 'Değişiklik yok.');
    rep.push(PROVA);
    return rep;
  }
  for (const op of ops) {
    await op.run();
    rep.push(`✓ ${op.label}`);
  }
  rep.push(ops.length ? '✓ AppGallery Connect güncellendi — incelemeye GÖNDERİLMEDİ (APK ve gönderim AppGallery Connect’ten).' : 'Değişiklik yok.');
  return rep;
}

export async function runAppGallery({ root = process.cwd(), commit = false, video = false, env = process.env, api, probe } = {}) {
  const listing = parseListing(fs.readFileSync(path.join(root, LISTING), 'utf8'));
  const errs = checkListing(listing);
  if (errs.length) throw new MagazaError(`mağaza metni (${LISTING}):\n  - ${errs.join('\n  - ')}`);
  const assets = collectAssets(path.join(root, SHOTS_DIR), Object.keys(listing.locales));
  const client = api ?? new AgcApi(loadCredentials(credentialPath(env)));
  return syncAppGallery({ api: client, listing, assets, commit, probe, video: video ? collectVideo(root, listing.settings) : null });
}
