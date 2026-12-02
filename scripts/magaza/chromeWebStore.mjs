/**
 * Chrome Web Store API (v2) ile eklentinin paketi. Web Store'un API'si yalnız paket yükler, durum okur ve yayına
 * gönderir; mağaza sayfası (metinler, görseller), gizlilik uygulamaları ve dağıtım API'de yok, `magaza/chrome-web-store.md`'den
 * Developer Dashboard'a elle girilir. API öğe de oluşturamaz: ilk sürüm panelden yüklenir (Pass'te eski öğe var).
 *
 * - `npm run magaza -- chrome-web-store` PROVA: öğenin durumunu okur (yayındaki ve gönderilmiş sürüm, kaldırılma ve
 *   uyarı), yerel paketin (`magaza/paket/codeyzer-pass-chrome-<sürüm>.zip`, `scripts/magaza/chrome-paket.mjs`)
 *   sürümüyle karşılaştırır, hiçbir şey göndermez. `--commit` paketi yükler: taslak olur, incelemeye gitmez. Yayına
 *   gönderme (`:publish`) bu araçta hiç yoktur; panelden yapılır.
 * - Yükleme zaman uyumsuz olabilir (`IN_PROGRESS`): `fetchStatus › lastAsyncUploadState` bitene kadar izlenir.
 * - Sürüm yayındaki ve gönderilmiş sürümden büyük olmalı (Web Store aynı sürümü reddeder): yüklemeden önce denetlenir.
 * - Anahtar: Play aracının servis hesabı (aynı dosya, `googlePlay.mjs › credentialPath`); Web Store yayıncı başına tek
 *   servis hesabına izin verir, hesabın e-postası panelin Hesap bölümüne eklenir. Kapsam `chromewebstore`.
 *
 * Uç noktalar (developer.chrome.com/docs/webstore/api, v2, Kasım 2026): publishers.items fetchStatus,
 * media.upload (`/upload/v2/...:upload`, gövde zip'in kendisi).
 */
import fs from 'node:fs';
import path from 'node:path';
import { credentialPath, loadServiceAccount, makeAssertion } from './googlePlay.mjs';
import { MagazaError, PROVA, bullets, fetchSend, splitSections } from './ortak.mjs';

export const SCOPE = 'https://www.googleapis.com/auth/chromewebstore';
const HOST = 'https://chromewebstore.googleapis.com';
const LISTING = 'magaza/chrome-web-store.md';
const TOKEN_URI = 'https://oauth2.googleapis.com/token';

// ── belge: yayıncı ve öğe kimliği ──

const SETTING_KEYS = { 'Yayıncı kimliği': 'publisherId', 'Öğe kimliği': 'itemId' };

export function parseSettings(text) {
  const section = splitSections(text, '## ').find((s) => s.title === 'Ayarlar');
  const out = {};
  for (const [key, value] of bullets(section?.body ?? '', `${LISTING} › Ayarlar`)) if (SETTING_KEYS[key]) out[SETTING_KEYS[key]] = value;
  if (!out.publisherId || !out.itemId)
    throw new MagazaError(`${LISTING} › Ayarlar: "- Yayıncı kimliği: \`…\`" (Developer Dashboard › Yayıncı › Ayarlar) ve "- Öğe kimliği: \`…\`" (öğenin 32 harflik kimliği, Paket sekmesinde) gerekli`);
  if (!/^[a-p]{32}$/.test(out.itemId)) throw new MagazaError(`${LISTING} › Öğe kimliği 32 harf olmalı (a–p): ${out.itemId}`);
  return out;
}

/** "4.0.0" > "1.3.3" (Chrome sürümü: noktayla ayrılmış en çok dört sayı). */
export function compareVersions(a, b) {
  const x = String(a).split('.').map(Number);
  const y = String(b).split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d) return Math.sign(d);
  }
  return 0;
}

// ── istemci ──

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

export class StoreApi {
  constructor(sa, { send = fetchSend, now = Date.now, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
    this.sa = sa;
    this.send = send;
    this.now = now;
    this.sleep = sleep;
    this.token = null;
    this.tokenAt = 0;
  }

  async bearer() {
    const t = this.now();
    if (this.token && t - this.tokenAt < 45 * 60_000) return this.token;
    const form = new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: makeAssertion(this.sa, t, SCOPE) }).toString();
    const { status, body } = await this.send('POST', this.sa.token_uri || TOKEN_URI, { 'Content-Type': 'application/x-www-form-urlencoded' }, form);
    if (status >= 400) throw new MagazaError(`Google girişi: HTTP ${status} — ${googleError(body)}`, status);
    const j = JSON.parse(body.toString('utf8'));
    if (!j.access_token) throw new MagazaError('Google girişi: jeton gelmedi');
    this.token = j.access_token;
    this.tokenAt = t;
    return this.token;
  }

  async request(method, url, { data, contentType } = {}) {
    const headers = { Authorization: `Bearer ${await this.bearer()}` };
    if (contentType) headers['Content-Type'] = contentType;
    for (let attempt = 0; ; attempt++) {
      const { status, body: raw } = await this.send(method, url, headers, data);
      if ((status === 429 || status >= 500) && method === 'GET' && attempt < 2) {
        await this.sleep(2000 * (attempt + 1));
        continue;
      }
      if (status >= 400) {
        const msg = googleError(raw);
        throw new MagazaError(`${method} ${url.replace(HOST, '')}: HTTP ${status} — ${msg}${this.hint(status, msg)}`, status);
      }
      return raw.length ? JSON.parse(raw.toString('utf8')) : {};
    }
  }

  hint(status, msg) {
    if (status === 401) return ' (jeton reddedildi; servis hesabının anahtarını denetle)';
    if (status === 403 && /not been used|disabled|SERVICE_DISABLED/i.test(msg))
      return ' (servis hesabının Google Cloud projesinde Chrome Web Store API etkin değil)';
    if (status === 403 || status === 404)
      return ` (servis hesabı ${this.sa.client_email} Developer Dashboard › Hesap bölümünde ekli olmalı; yayıncı ve öğe kimliği doğru mu?)`;
    return '';
  }
}

// ── eşitleme ──

const channels = (revision) => (revision?.distributionChannels ?? []).map((c) => c.crxVersion).filter(Boolean);
const describe = (revision) => (revision ? `${channels(revision).join(', ') || '?'} (${revision.state ?? '?'})` : 'yok');

export async function syncChromeWebStore({ api, settings, pkg, commit = false }) {
  const name = `publishers/${settings.publisherId}/items/${settings.itemId}`;
  const status = await api.request('GET', `${HOST}/v2/${name}:fetchStatus`);
  const rep = [`Chrome Web Store · öğe ${settings.itemId}`];
  rep.push(`  yayında: ${describe(status.publishedItemRevisionStatus)}`);
  rep.push(`  incelemede ya da gönderilmiş: ${describe(status.submittedItemRevisionStatus)}`);
  if (status.takenDown) rep.push('  ⚠ öğe Web Store’dan kaldırılmış (takenDown): panelde sebebine bak');
  if (status.warned) rep.push('  ⚠ öğe uyarı almış (warned): panelde sebebine bak');

  const newer = [...channels(status.publishedItemRevisionStatus), ...channels(status.submittedItemRevisionStatus)].filter(
    (v) => compareVersions(v, pkg.version) >= 0,
  );
  if (newer.length) throw new MagazaError(`yerel paket ${pkg.version}, mağazada ${newer.join(', ')} var: sürüm artırılmalı (package.json ve public/manifest.json)`);
  rep.push(`  yerel paket: ${path.basename(pkg.file)} (${pkg.version}, ${(pkg.size / 1024).toFixed(0)} KB) → yüklenecek (taslak; incelemeye gönderilmez)`);

  if (!commit) {
    rep.push(PROVA);
    return rep;
  }
  const upload = await api.request('POST', `${HOST}/upload/v2/${name}:upload`, { data: fs.readFileSync(pkg.file), contentType: 'application/zip' });
  let state = upload.uploadState;
  let version = upload.crxVersion;
  for (let i = 0; i < 60 && /IN_PROGRESS/.test(state ?? ''); i++) {
    await api.sleep(2000);
    const now = await api.request('GET', `${HOST}/v2/${name}:fetchStatus`);
    state = now.lastAsyncUploadState;
  }
  if (state !== 'SUCCEEDED') throw new MagazaError(`yükleme bitmedi: ${state ?? 'durum yok'} (Developer Dashboard › Paket sekmesinde hataya bak)`);
  rep.push(`✓ paket taslağa yüklendi${version ? ` (${version})` : ''} — incelemeye GÖNDERİLMEDİ (Developer Dashboard’dan gönderilir)`);
  return rep;
}

/** CLI ve testlerin ortak girişi. */
export async function runChromeWebStore({ root = process.cwd(), commit = false, env = process.env, api } = {}) {
  const settings = parseSettings(fs.readFileSync(path.join(root, LISTING), 'utf8'));
  const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const file = path.join(root, 'magaza/paket', `codeyzer-pass-chrome-${version}.zip`);
  if (!fs.existsSync(file)) throw new MagazaError(`${path.relative(root, file)} yok: önce \`npm run build && node scripts/magaza/chrome-paket.mjs\``);
  const client = api ?? new StoreApi(loadServiceAccount(credentialPath(env)));
  return syncChromeWebStore({ api: client, settings, pkg: { file, version, size: fs.statSync(file).size }, commit });
}
