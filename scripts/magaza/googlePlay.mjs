/**
 * Google Play Developer API (Android Publisher v3) ile mağaza girişi (Android). Codeyzer Screen'in
 * `tools/promo/promokit/store.py`'sindeki Play istemcisinin Pass karşılığı; App Store aracıyla aynı ilkeler:
 *
 * - Metnin tek kaynağı `magaza/google-play.md` (ayrıştırılır, sınırlar denetlenir; biçim bozulursa durur).
 * - Görseller `magaza/ekran-goruntuleri/google-play/<dil>/`: `simge.png`, `one-cikan-grafik.png|jpg`,
 *   `telefon/`, `tablet-7/`, `tablet-10/` (dosya adının sırası mağazadaki sıra). Olmayan dosyaya ve klasöre
 *   dokunulmaz; Play çeviride kendi görseli olmayan dile varsayılan dilinkini gösterir.
 * - Play'de her değişiklik bir taslakta (edit) toplanır, `:commit` ile birden uygulanır. Prova taslağı okur,
 *   farkı yazar ve taslağı siler. Yazma yalnız `--commit` ile; hata olursa taslak silinir, yarım değişiklik kalmaz.
 * - İncelemeye gönderilmez: taslak `changesNotSentForReview=true` ile kaydedilir. Play bunu kabul etmiyorsa
 *   ("Changes are sent for review automatically") uygulama yayında değilken parametresiz kaydedilir (yayında
 *   olmayan uygulamanın sayfası ilk sürüm gönderilince incelenir); yayındaysa durulur. Yönetilen yayın bunu
 *   değiştirmez: Pass'te açıkken de Play parametreyi reddetti (23 Kasım ve 2 Aralık 2026); yönetilen yayın yalnız
 *   onaylanan değişikliği "Yayınla"ya kadar bekletir. `--incelemeye-gonder` açık izindir: Play'in kendiliğinden
 *   incelemeye göndermesine razı olunur, parametresiz kaydedilir.
 * - Anahtar depoda değil: Screen'in servis hesabıyla aynı dosya (`~/.config/codeyzer-promo/play-service-account.json`,
 *   sadece sahibi okuyabilir). Jeton ve anahtar rapora, hata iletisine yazılmaz.
 * - Bağımlılık yok: Node'un crypto'su (RS256 JWT, OAuth jwt-bearer) ve fetch'i.
 *
 * Uç noktalar (developers.google.com/android-publisher, Kasım 2026): edits insert/delete/commit,
 * edits.details get/patch (varsayılan dil, iletişim), edits.listings list/patch/update (başlık, kısa ve uzun
 * açıklama, video), edits.images list/deleteall/upload (`AppImageType`: icon, featureGraphic, phoneScreenshots,
 * sevenInchScreenshots, tenInchScreenshots), edits.tracks list (yayında mı). Görsellerin alt metni,
 * kategori, etiketler, gizlilik politikası, veri güvenliği, içerik derecelendirmesi ve hedef kitle API'de yok.
 */
import { createSign } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { CRED_DIR, MagazaError, PROVA, bullets, chars, diffLine, fenced, fetchSend, imagesIn, imageInfo, isHttpsUrl, localeOf, probeUrl, readPrivateJson, splitSections, writePrivate } from './ortak.mjs';

const HOST = 'https://androidpublisher.googleapis.com';
export const API = `${HOST}/androidpublisher/v3/applications`;
export const UPLOAD = `${HOST}/upload/androidpublisher/v3/applications`;
export const SCOPE = 'https://www.googleapis.com/auth/androidpublisher';
export const TOKEN_URI = 'https://oauth2.googleapis.com/token';
export const LISTING = 'magaza/google-play.md';
export const SHOTS_DIR = 'magaza/ekran-goruntuleri/google-play';
/** Screen'deki adla aynı: iki uygulama aynı servis hesabını kullanır. */
export const CRED_ENV = 'PLAY_SERVICE_ACCOUNT_JSON';

export const SETUP =
  'kurulum (bir kez): Google Cloud’da "Google Play Android Developer API"yi aç, servis hesabı ve JSON anahtarı oluştur → ' +
  'npm run magaza -- kurulum google-play <anahtar.json> (dosya taşınır, sadece sen okuyabilirsin; sohbete ya da depoya ' +
  'yapıştırma). Codeyzer Screen’in hesabı varsa yeni anahtar gerekmez. Play Console › Kullanıcılar ve izinler’de servis ' +
  'hesabına Codeyzer Pass için "Mağaza varlığını yönet" izni verilir.';

// ── metin: tek kaynak magaza/google-play.md ──

const FIELDS = {
  Ad: { key: 'title', max: 30, required: true },
  'Kısa açıklama': { key: 'shortDescription', max: 80, required: true },
  Açıklama: { key: 'fullDescription', max: 4000, required: true },
  Video: { key: 'video' },
};
const SETTINGS = {
  'Paket adı': 'packageName',
  'Varsayılan dil': 'defaultLanguage',
  'İletişim sitesi': 'contactWebsite',
  'İletişim e-postası': 'contactEmail',
  'İletişim telefonu': 'contactPhone',
};
/** Play'de herkese görünür ama kişisel olabilir: rapora değeri yazılmaz. */
const QUIET = new Set(['contactEmail', 'contactPhone']);

/** `{ settings, locales: { 'tr-TR': {title, …}, … } }`. Başka `##` bölümleri açıklamadır, okunmaz. */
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

/** Sınır ve biçim hataları; boş liste = geçerli. */
export function checkListing(listing) {
  const errs = [];
  const s = listing.settings;
  if (!/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/i.test(s.packageName)) errs.push(`paket adı geçersiz: ${s.packageName}`);
  if (s.defaultLanguage && !listing.locales[s.defaultLanguage]) errs.push(`varsayılan dil ${s.defaultLanguage}: belgede bu dilin bölümü yok`);
  if (s.contactWebsite !== undefined && !isHttpsUrl(s.contactWebsite)) errs.push(`iletişim sitesi https:// ile başlayan bir adres olmalı: ${s.contactWebsite}`);
  if (s.contactEmail !== undefined && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.contactEmail)) errs.push('iletişim e-postası geçersiz');
  if (s.contactPhone !== undefined && !/^\+\d[\d ]{6,}$/.test(s.contactPhone)) errs.push('iletişim telefonu ülke koduyla yazılmalı (ör. +90 …)');
  for (const [locale, t] of Object.entries(listing.locales)) {
    if (!/^[a-z]{2,3}(-[A-Z]{2}|-\d{3})?$/.test(locale)) errs.push(`${locale}: Play dil kodu biçiminde değil (ör. tr-TR, en-US)`);
    for (const [name, f] of Object.entries(FIELDS)) {
      const v = t[f.key];
      if (v === undefined) continue;
      const at = `${locale}/${f.key}`;
      if (!v.trim()) errs.push(`${at}: boş`);
      if (v !== v.trim()) errs.push(`${at}: başında ya da sonunda boşluk var`);
      if (f.max && chars(v) > f.max) errs.push(`${at}: ${chars(v)} > ${f.max} karakter (${name})`);
      if (f.key !== 'fullDescription' && v.includes('\n')) errs.push(`${at}: tek satır olmalı`);
    }
    // Play'in meta veri politikası: başlıkta emoji, sıralama, fiyat ya da tanıtım ifadesi olmaz; kısa açıklamada
    // sıralama iddiası olmaz
    const rank = /(^|[^\p{L}\p{N}])(best|top|en iyi|bir numara)(?![\p{L}\p{N}])|#\s?1(?!\d)|no\.\s?1(?!\d)/iu;
    const promo = /(^|[^\p{L}\p{N}])(free|new|sale|ücretsiz|bedava|yeni|indirim)(?![\p{L}\p{N}])/iu;
    if (/\p{Extended_Pictographic}/u.test(t.title)) errs.push(`${locale}/title: emoji olmaz`);
    if (rank.test(t.title) || promo.test(t.title)) errs.push(`${locale}/title: sıralama, fiyat ya da tanıtım ifadesi olmaz (Play meta veri politikası)`);
    if (rank.test(t.shortDescription)) errs.push(`${locale}/shortDescription: sıralama iddiası olmaz (Play meta veri politikası)`);
    if (t.video !== undefined && !/^https:\/\/(www\.)?(youtube\.com\/watch\?v=|youtu\.be\/)[\w-]{11}/.test(t.video))
      errs.push(`${locale}/video: YouTube adresi olmalı (https://www.youtube.com/watch?v=…)`);
  }
  return errs;
}

// ── görseller ──

const MB = 1024 * 1024;
const ratio169 = (w, h) => Math.abs(w * 9 - h * 16) <= 16 || Math.abs(w * 16 - h * 9) <= 16;

function screenshotRule(img) {
  if (img.alpha) return 'alfa (saydamlık) olmamalı (24 bit PNG ya da JPEG)';
  if (img.size > 8 * MB) return '8 MB’tan büyük';
  return null;
}

/** Klasör → Play'in görsel türü. Ölçüler Play'in yardım sayfasından (answer/9866151, Kasım 2026). */
export const KINDS = {
  telefon: {
    type: 'phoneScreenshots', label: 'telefon ekran görüntüleri', min: 2, max: 8,
    check: (i) => screenshotRule(i) ?? (Math.min(i.width, i.height) < 320 || Math.max(i.width, i.height) > 3840 ? 'kenarlar 320–3840 px olmalı' : Math.max(i.width, i.height) > 2 * Math.min(i.width, i.height) ? 'uzun kenar kısa kenarın iki katını aşamaz' : null),
  },
  'tablet-7': {
    type: 'sevenInchScreenshots', label: '7 inç tablet ekran görüntüleri', min: 1, max: 8,
    check: (i) => screenshotRule(i) ?? (!ratio169(i.width, i.height) ? '16:9 ya da 9:16 olmalı' : Math.min(i.width, i.height) < 1080 || Math.max(i.width, i.height) > 7680 ? 'kenarlar 1080–7680 px olmalı' : null),
  },
  'tablet-10': {
    type: 'tenInchScreenshots', label: '10 inç tablet ekran görüntüleri', min: 1, max: 8,
    check: (i) => screenshotRule(i) ?? (!ratio169(i.width, i.height) ? '16:9 ya da 9:16 olmalı' : Math.min(i.width, i.height) < 1080 || Math.max(i.width, i.height) > 7680 ? 'kenarlar 1080–7680 px olmalı' : null),
  },
};
export const SINGLES = {
  simge: {
    type: 'icon', label: 'simge', ext: ['.png'],
    check: (i) => (i.format !== 'png' ? 'PNG olmalı' : i.width !== 512 || i.height !== 512 ? '512×512 olmalı' : i.size > MB ? '1 MB’tan büyük' : null),
  },
  'one-cikan-grafik': {
    type: 'featureGraphic', label: 'öne çıkan grafik', ext: ['.png', '.jpg', '.jpeg'],
    check: (i) => (i.width !== 1024 || i.height !== 500 ? '1024×500 olmalı' : i.alpha ? 'alfa (saydamlık) olmamalı' : i.size > 15 * MB ? '15 MB’tan büyük' : null),
  },
};
const LABEL = Object.fromEntries([...Object.values(KINDS), ...Object.values(SINGLES)].map((k) => [k.type, k.label]));

/** `{ [dil]: { [görsel türü]: [görsel] } }`. Klasörü olmayan dil ya da tür yoktur (dokunulmaz). */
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
      const stem = path.basename(entry, path.extname(entry));
      if (fs.statSync(p).isDirectory()) {
        const kind = KINDS[entry];
        if (!kind) throw new MagazaError(`${p}: bilinmeyen klasör (${Object.keys(KINDS).join(', ')})`);
        const images = imagesIn(p);
        if (images.length < kind.min || images.length > kind.max) throw new MagazaError(`${p}: ${images.length} görsel; ${kind.label} ${kind.min}–${kind.max} tane olur`);
        for (const img of images) {
          const why = kind.check(img);
          if (why) throw new MagazaError(`${img.file}: ${img.width}×${img.height} — ${why}`);
        }
        out[lang][kind.type] = images;
      } else {
        const single = SINGLES[stem];
        if (!single || !single.ext.includes(path.extname(entry).toLowerCase()))
          throw new MagazaError(`${p}: bilinmeyen dosya (${Object.entries(SINGLES).map(([n, s]) => `${n}${s.ext[0]}`).join(', ')} ya da ${Object.keys(KINDS).join(', ')} klasörleri)`);
        if (out[lang][single.type]) throw new MagazaError(`${p}: ${single.label} iki kez var`);
        const img = imageInfo(p);
        const why = single.check(img);
        if (why) throw new MagazaError(`${p}: ${img.width}×${img.height} — ${why}`);
        out[lang][single.type] = [img];
      }
    }
  }
  return out;
}

// ── anahtar ──

export const credentialPath = (env = process.env) => env[CRED_ENV] || path.join(CRED_DIR, 'play-service-account.json');

export function loadServiceAccount(p) {
  const sa = readPrivateJson(p, SETUP);
  if (sa.type !== 'service_account' || !sa.client_email || !String(sa.private_key ?? '').includes('PRIVATE KEY'))
    throw new MagazaError(`${p}: Google servis hesabı anahtarı değil (type, client_email, private_key) — ${SETUP}`);
  return sa;
}

/** İndirilen servis hesabı JSON'ını sadece sahibinin okuyacağı yere taşır. */
export function setupGooglePlay({ json, dst = credentialPath() }) {
  if (!json || !fs.existsSync(json)) throw new MagazaError(`servis hesabı dosyası yok: ${json ?? '(verilmedi)'}`);
  let sa;
  try {
    sa = JSON.parse(fs.readFileSync(json, 'utf8'));
  } catch {
    throw new MagazaError(`${json}: JSON okunamadı`);
  }
  if (sa.type !== 'service_account' || !sa.client_email || !String(sa.private_key ?? '').includes('PRIVATE KEY'))
    throw new MagazaError(`${json}: Google servis hesabı anahtarı değil (Google Cloud › IAM › Service accounts › Keys › JSON)`);
  if (fs.existsSync(dst)) throw new MagazaError(`${dst} zaten var (Codeyzer Screen’in hesabı olabilir; aynı hesap Pass için de kullanılır). Değiştirmek için önce o dosyayı kendin sil.`);
  writePrivate(dst, JSON.stringify(sa, null, 2));
  fs.rmSync(json);
  return `✓ servis hesabı kaydedildi: ${dst} (${sa.client_email}; sadece sen okuyabilirsin, indirilen ${path.basename(json)} silindi). Play Console › Kullanıcılar ve izinler’de bu hesaba Codeyzer Pass için "Mağaza varlığını yönet" izni ver.`;
}

const b64url = (b) => Buffer.from(b).toString('base64url');

/** OAuth jwt-bearer onayı (RS256), servis hesabının özel anahtarıyla imzalı. Kapsam: Play (Web Store aracı kendisininkini verir). */
export function makeAssertion(sa, now = Date.now(), scope = SCOPE) {
  const iat = Math.floor(now / 1000);
  const head = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT', ...(sa.private_key_id ? { kid: sa.private_key_id } : {}) }));
  const body = b64url(JSON.stringify({ iss: sa.client_email, scope, aud: sa.token_uri || TOKEN_URI, iat, exp: iat + 3600 }));
  const sig = createSign('RSA-SHA256').update(`${head}.${body}`).sign(sa.private_key);
  return `${head}.${body}.${b64url(sig)}`;
}

function googleError(raw) {
  try {
    const j = JSON.parse(raw.toString('utf8'));
    if (j.error?.message) return j.error.message;
    if (j.error_description || typeof j.error === 'string') return [j.error, j.error_description].filter(Boolean).join(': ');
  } catch {
    // JSON değil
  }
  return raw.toString('utf8').slice(0, 400);
}

export class PlayApi {
  constructor(sa, { send = fetchSend, now = Date.now, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
    this.sa = sa;
    this.send = send;
    this.now = now;
    this.sleep = sleep;
    this.token = null;
    this.tokenAt = 0;
  }

  /** Erişim jetonu bir saat geçerli; 45 dakikada bir yenilenir. */
  async bearer() {
    const t = this.now();
    if (this.token && t - this.tokenAt < 45 * 60_000) return this.token;
    const uri = this.sa.token_uri || TOKEN_URI;
    const form = new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: makeAssertion(this.sa, t) }).toString();
    const { status, body } = await this.send('POST', uri, { 'Content-Type': 'application/x-www-form-urlencoded' }, form);
    if (status >= 400) throw new MagazaError(`Google girişi: HTTP ${status} — ${googleError(body)} (servis hesabının anahtarı silinmiş ya da hesap kapatılmış olabilir)`, status);
    const j = JSON.parse(body.toString('utf8'));
    if (!j.access_token) throw new MagazaError('Google girişi: jeton gelmedi');
    this.token = j.access_token;
    this.tokenAt = t;
    return this.token;
  }

  async request(method, url, { json, data, contentType } = {}) {
    const headers = { Authorization: `Bearer ${await this.bearer()}` };
    let body = data;
    if (json !== undefined) {
      body = JSON.stringify(json);
      headers['Content-Type'] = 'application/json';
    } else if (contentType) headers['Content-Type'] = contentType;
    for (let attempt = 0; ; attempt++) {
      const { status, body: raw } = await this.send(method, url, headers, body);
      if ((status === 429 || status >= 500) && method === 'GET' && attempt < 2) {
        await this.sleep(2000 * (attempt + 1));
        continue;
      }
      if (status >= 400) {
        const msg = googleError(raw);
        const where = `${method} ${url.replace(UPLOAD, '').replace(API, '').split('?')[0]}`;
        throw new MagazaError(`${where}: HTTP ${status} — ${msg}${this.hint(status, msg)}`, status);
      }
      return raw.length ? JSON.parse(raw.toString('utf8')) : {};
    }
  }

  hint(status, msg) {
    if (status === 401) return ' (jeton reddedildi; servis hesabının anahtarını denetle)';
    // Taslak açılıp doldurulabildiği halde kaydetme 403 alıyorsa hesap uygulamayı görüyor ama mağaza sayfasını
    // değiştiremiyor (Kasım 2026'da ölçüldü: boş taslak kaydediliyor, metin ya da iletişim değişikliği içeren reddediliyor).
    if (status === 403 && /permission/i.test(msg))
      return ` (servis hesabı ${this.sa.client_email} bu uygulamaya yetkili değil: Play Console › Kullanıcılar ve izinler › hesabı aç › Uygulama izinleri › Codeyzer Pass › "Mağaza varlığını yönet" seçili ve kaydedilmiş olmalı; iznin API’ye yansıması birkaç dakikadan bir güne kadar sürebilir)`;
    if (status === 404 && /package not found/i.test(msg)) return ' (Play Console’da bu paket adıyla uygulama yok: Tüm uygulamalar › Uygulama oluştur; paket adı ilk derleme yüklenince kesinleşir)';
    return '';
  }
}

// ── eşitleme: taslak aç, farkı yaz, --commit ile kaydet ──

const LIVE = ['completed', 'inProgress', 'halted'];

export async function syncGooglePlay({ api, listing, assets = {}, commit = false, sendForReview = false, probe = probeUrl }) {
  const s = listing.settings;
  const pkg = s.packageName;
  const rep = [`Google Play · ${pkg}`];
  const editsUrl = `${API}/${pkg}/edits`;
  const edit = (await api.request('POST', editsUrl)).id;
  const e = `${editsUrl}/${edit}`;
  let committed = false;
  try {
    const details = await api.request('GET', `${e}/details`);
    const listings = Object.fromEntries(((await api.request('GET', `${e}/listings`)).listings ?? []).map((l) => [l.language, l]));
    const tracks = (await api.request('GET', `${e}/tracks`)).tracks ?? [];
    const live = tracks.some((t) => (t.releases ?? []).some((r) => LIVE.includes(r.status)));
    rep.push(live ? 'uygulama yayında (en az bir kanalda gönderilmiş sürüm var)' : 'uygulama henüz yayında değil: sayfa ilk sürüm gönderilince incelenir');
    const ops = [];

    for (const [lang, t] of Object.entries(listing.locales)) {
      const have = listings[lang];
      rep.push(`${lang}${have ? '' : ' (YENİ dil)'} · mağaza sayfası:`);
      const changed = {};
      for (const [k, v] of Object.entries(t)) {
        rep.push(diffLine(`${lang} ${k}`, have?.[k], v));
        if ((have?.[k] ?? '') !== v) changed[k] = v;
      }
      if (!have) ops.push({ label: `${lang} mağaza sayfası oluşturuldu`, run: () => api.request('PUT', `${e}/listings/${lang}`, { json: { language: lang, ...t } }) });
      else if (Object.keys(changed).length)
        ops.push({ label: `${lang} mağaza sayfası güncellendi (${Object.keys(changed).join(', ')})`, run: () => api.request('PATCH', `${e}/listings/${lang}`, { json: changed }) });
    }
    for (const lang of Object.keys(listings)) if (!listing.locales[lang]) rep.push(`${lang}: Play’de var, belgede yok — dokunulmaz`);

    // Ayrıntılar dillerden sonra: varsayılan dil ancak o dilin sayfası varken seçilebilir.
    rep.push('ayrıntılar:');
    const changedDetails = {};
    for (const key of ['defaultLanguage', 'contactWebsite', 'contactEmail', 'contactPhone']) {
      const want = s[key];
      const has = details[key] ?? '';
      if (want === undefined) {
        if (key === 'contactEmail' && !has) rep.push('  contactEmail: Play’de yok ⚠ yayın için gerekli (belgeye "İletişim e-postası" ekle ya da Play Console › Mağaza ayarları’nda gir)');
        else if (has) rep.push(`  ${key}: belgede yok, Play’deki korunur`);
        continue;
      }
      if (QUIET.has(key)) rep.push(`  ${key}: ${has === want ? 'aynı' : has ? 'değişiyor' : 'yok → belgedeki'}`);
      else rep.push(diffLine(key, details[key], want));
      if (has !== want) changedDetails[key] = want;
    }
    if (Object.keys(changedDetails).length)
      ops.push({ label: `ayrıntılar güncellendi (${Object.keys(changedDetails).join(', ')})`, run: () => api.request('PATCH', `${e}/details`, { json: changedDetails }) });

    const defaultLang = s.defaultLanguage ?? details.defaultLanguage;
    for (const lang of Object.keys(listing.locales)) {
      const local = assets[lang] ?? {};
      const types = [...Object.values(SINGLES), ...Object.values(KINDS)].map((k) => k.type);
      for (const type of types) {
        // yeni dilin görselleri okunamaz (Play: "Listing for language … not found")
        const remote = listings[lang] ? ((await api.request('GET', `${e}/listings/${lang}/${type}`)).images ?? []) : [];
        const images = local[type];
        if (!images) {
          if (lang === defaultLang && !remote.length && ['icon', 'featureGraphic', 'phoneScreenshots'].includes(type))
            rep.push(`  ${lang} ${LABEL[type]}: Play’de yok, yerelde yok ⚠ yayın ister`);
          else if (remote.length) rep.push(`  ${lang} ${LABEL[type]}: Play’de ${remote.length} — yerelde yok, dokunulmaz`);
          continue;
        }
        const same = remote.length === images.length && remote.every((r, i) => r.sha256 === images[i].sha256);
        if (same) {
          rep.push(`  ${lang} ${LABEL[type]}: aynı (${images.length})`);
          continue;
        }
        rep.push(`  ${lang} ${LABEL[type]}: Play’de ${remote.length} → yeni ${images.length} (${images.map((i) => i.name).join(', ')})`);
        ops.push({
          label: `${lang} ${LABEL[type]} yüklendi (${images.length})`,
          run: async () => {
            if (remote.length) await api.request('DELETE', `${e}/listings/${lang}/${type}`);
            for (const img of images)
              await api.request('POST', `${UPLOAD}/${pkg}/edits/${edit}/listings/${lang}/${type}?uploadType=media`, { data: fs.readFileSync(img.file), contentType: img.mime });
          },
        });
      }
    }

    if (!commit) {
      if (s.contactWebsite) {
        const problem = await probe(s.contactWebsite);
        if (problem) rep.push(`⚠ ${s.contactWebsite}: ${problem} — mağaza sayfasındaki site adresi açılmalı`);
      }
      rep.push(ops.length ? `${ops.length} değişiklik yazılacak.` : 'Değişiklik yok.');
      rep.push(PROVA);
      return rep;
    }
    if (!ops.length) {
      rep.push('Değişiklik yok.');
      return rep;
    }
    for (const op of ops) {
      await op.run();
      rep.push(`✓ ${op.label}`);
    }
    try {
      await api.request('POST', `${e}:commit?changesNotSentForReview=true`);
      rep.push('✓ Google Play’e kaydedildi — incelemeye GÖNDERİLMEDİ (Play Console › Yayın özeti’nden gönderilir).');
    } catch (err) {
      if (!(err instanceof MagazaError && err.status === 400 && /must not be set|sent for review automatically/i.test(err.message))) throw err;
      if (live && !sendForReview)
        throw new MagazaError('Play bu uygulamada değişiklikleri kendiliğinden incelemeye gönderiyor (yönetilen yayın açıkken de: o yalnız onaylananı Yayınla’ya kadar bekletir). İncelemeye gitmesine razıysan --incelemeye-gonder ile yeniden çalıştır. Hiçbir şey kaydedilmedi.');
      await api.request('POST', `${e}:commit`);
      rep.push(
        live
          ? '✓ Google Play’e kaydedildi — Play değişikliği kendiliğinden İNCELEMEYE GÖNDERDİ (--incelemeye-gonder ile istendi).'
          : '✓ Google Play’e kaydedildi — uygulama yayında olmadığı için incelemeye gitmez (ilk sürüm gönderilince sayfayla birlikte incelenir).',
      );
    }
    committed = true;
    return rep;
  } finally {
    // prova, değişiklik yok ya da hata: taslak silinir, yarım değişiklik Play'de kalmaz
    if (!committed) await api.request('DELETE', e).catch(() => {});
  }
}

/** CLI ve testlerin ortak girişi: belgeyi ve görselleri anahtardan önce denetler. */
export async function runGooglePlay({ root = process.cwd(), commit = false, sendForReview = false, env = process.env, api, probe } = {}) {
  const listing = parseListing(fs.readFileSync(path.join(root, LISTING), 'utf8'));
  const errs = checkListing(listing);
  if (errs.length) throw new MagazaError(`mağaza metni (${LISTING}):\n  - ${errs.join('\n  - ')}`);
  const assets = collectAssets(path.join(root, SHOTS_DIR), Object.keys(listing.locales));
  const client = api ?? new PlayApi(loadServiceAccount(credentialPath(env)));
  return syncGooglePlay({ api: client, listing, assets, commit, sendForReview, probe });
}
