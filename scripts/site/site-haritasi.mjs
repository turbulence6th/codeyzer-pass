#!/usr/bin/env node
// Site haritasını Google Search Console'a API ile gönderir (TANITIM_SITESI.md 12.6).
//
// Kullanıcının kararı (20 Aralık 2026): "Dizine eklenmesini iste" düğmesinin Google API'sinde karşılığı yok (Indexing
// API yalnız iş ilanı ve canlı yayın sayfaları içindir). En yakın iş, site yayımlanınca site haritasını yeniden
// göndermektir: `sitemap.xml`'deki `lastmod` (SITE.contentUpdated) Google'a sayfaların değiştiğini söyler.
//
// İzin, Codeyzer Screen'in tanıtım aracıyla aynı Masaüstü OAuth istemcisinden alınır (Cloud projesi `codeyzer-store`;
// `~/.config/codeyzer-promo/youtube-client.json`). Screen'in Search Console izni bilerek salt okurdur ve kendi dosyasında
// durur (`searchconsole-token.json`); bu araç onu ezmez, yazma kapsamlı (`webmasters`) izni ayrı dosyaya yazar
// (`searchconsole-yazma-token.json`, 600). Aynı dosyayı Screen'in oturumu da kullanabilir.
//
// Kullanım:
//   node scripts/site/site-haritasi.mjs izin     bir kez: tarayıcıda onay (Search Console mülkünün sahibi olan hesapla)
//   node scripts/site/site-haritasi.mjs gonder   pass.codeyzer.com'un site haritasını gönderir
//   node scripts/site/site-haritasi.mjs durum    Google'ın site haritasını en son ne zaman okuduğu, hata ve uyarılar
// Seçenekler: --site-haritasi <adres> (varsayılan https://pass.codeyzer.com/sitemap.xml), --mulk <mülk>
// (varsayılan: doğrulanmış mülklerden alan adı mülkü, sc-domain:codeyzer.com).
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const CRED_DIR = path.join(os.homedir(), '.config', 'codeyzer-promo');
export const CLIENT = path.join(CRED_DIR, 'youtube-client.json');
export const TOKEN = path.join(CRED_DIR, 'searchconsole-yazma-token.json');
export const SCOPE = 'https://www.googleapis.com/auth/webmasters';
export const API = 'https://www.googleapis.com/webmasters/v3';
export const DEFAULT_SITEMAP = 'https://pass.codeyzer.com/sitemap.xml';
const TOKEN_URI = 'https://oauth2.googleapis.com/token';
const AUTH_URI = 'https://accounts.google.com/o/oauth2/auth';

const b64url = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** RFC 7636 S256: dönüşteki kod çalınsa da doğrulayıcısız jetona çevrilemez. */
export function pkce(random = randomBytes) {
  const verifier = b64url(random(48));
  return { verifier, challenge: b64url(createHash('sha256').update(verifier).digest()) };
}

/** İzin adresi: yenileme jetonu (`offline` + `consent`), PKCE, yalnız `webmasters` kapsamı. */
export function authUrl(client, redirect, state, challenge) {
  const q = new URLSearchParams({
    client_id: client.client_id,
    redirect_uri: redirect,
    response_type: 'code',
    scope: SCOPE,
    access_type: 'offline',
    prompt: 'consent',
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  });
  return `${client.auth_uri ?? AUTH_URI}?${q}`;
}

/** Mülk: istenen (doğrulanmış olmalı) · yoksa site haritasının alan adını kapsayan alan adı mülkü · yoksa adres öneki. */
export function pickSite(entries, sitemapUrl, wanted) {
  const urls = entries.filter((e) => e.permissionLevel !== 'siteUnverifiedUser').map((e) => e.siteUrl);
  if (wanted) {
    if (!urls.includes(wanted)) throw new Error(`${wanted}: bu hesapta doğrulanmış mülk değil (var olanlar: ${urls.join(', ') || 'yok'})`);
    return wanted;
  }
  const host = new URL(sitemapUrl).hostname;
  const domain = urls.find((u) => u.startsWith('sc-domain:') && (host === u.slice(10) || host.endsWith(`.${u.slice(10)}`)));
  if (domain) return domain;
  const prefix = urls.find((u) => sitemapUrl.startsWith(u));
  if (prefix) return prefix;
  throw new Error(`${host} için doğrulanmış mülk yok (var olanlar: ${urls.join(', ') || 'yok'})`);
}

export const sitemapEndpoint = (site, sitemapUrl) =>
  `${API}/sites/${encodeURIComponent(site)}/sitemaps/${encodeURIComponent(sitemapUrl)}`;

/** `durum` satırları: Google'ın okuduğu an, gönderildiği an, hata ve uyarı, bildirilen adres sayısı. */
export function describeSitemap(s) {
  const count = (s.contents ?? []).map((c) => `${c.type} ${c.submitted}`).join(', ');
  return [
    `${s.path}`,
    `  gönderildi: ${s.lastSubmitted ?? '—'} · Google okudu: ${s.lastDownloaded ?? '—'}${s.isPending ? ' (sırada)' : ''}`,
    `  hata: ${s.errors ?? 0} · uyarı: ${s.warnings ?? 0}${count ? ` · adres: ${count}` : ''}`,
  ];
}

function readClient(file = CLIENT) {
  if (!fs.existsSync(file)) throw new Error(`OAuth istemcisi yok: ${file} (Codeyzer Screen: promo.py youtube-setup)`);
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  const c = raw.installed ?? raw.web;
  if (!c?.client_id || !c?.client_secret) throw new Error(`${file}: Masaüstü istemcisi değil`);
  return c;
}

async function call(method, url, { token, form, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (form) {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    payload = new URLSearchParams(form).toString();
  } else if (body) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(url, { method, headers, body: payload });
  const text = await res.text();
  if (!res.ok) {
    let msg = text;
    try {
      const j = JSON.parse(text);
      msg = j.error_description ?? j.error?.message ?? j.error ?? text;
    } catch {}
    throw new Error(`${method} ${url.split('?')[0]}: ${res.status} ${msg}`);
  }
  return text ? JSON.parse(text) : {};
}

async function accessToken(client) {
  if (!fs.existsSync(TOKEN)) throw new Error(`yazma izni yok: ${TOKEN} (önce: node scripts/site/site-haritasi.mjs izin)`);
  const { refresh_token } = JSON.parse(fs.readFileSync(TOKEN, 'utf8'));
  const r = await call('POST', client.token_uri ?? TOKEN_URI, {
    form: { client_id: client.client_id, client_secret: client.client_secret, refresh_token, grant_type: 'refresh_token' },
  });
  return r.access_token;
}

const verifiedSites = async (token) => (await call('GET', `${API}/sites`, { token })).siteEntry ?? [];

async function authorize(client) {
  const { verifier, challenge } = pkce();
  const state = b64url(randomBytes(16));
  const got = await new Promise((resolve, reject) => {
    const srv = http.createServer((req, res) => {
      const q = Object.fromEntries(new URL(req.url, 'http://127.0.0.1').searchParams);
      if (!q.code && !q.error) {
        res.writeHead(404).end();
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(q.code ? '<meta charset=utf-8><h3>Tamam, terminale dönebilirsin.</h3>' : '<meta charset=utf-8><h3>İzin alınamadı.</h3>');
      srv.close();
      resolve({ ...q, redirect });
    });
    let redirect;
    srv.listen(0, '127.0.0.1', () => {
      redirect = `http://127.0.0.1:${srv.address().port}/`;
      const url = authUrl(client, redirect, state, challenge);
      console.log(`İzin sayfası (tarayıcı açılmazsa bu adresi aç):\n${url}`);
      execFile('open', [url], () => {});
    });
    setTimeout(() => {
      srv.close();
      reject(new Error('5 dakika içinde izin gelmedi; komutu yeniden çalıştır'));
    }, 300_000).unref();
  });
  if (got.state !== state) throw new Error('dönüşteki state tutmuyor: izin bu oturumdan değil, jeton yazılmadı');
  if (!got.code) throw new Error(`izin verilmedi: ${got.error ?? 'bilinmeyen hata'}`);
  const tok = await call('POST', client.token_uri ?? TOKEN_URI, {
    form: {
      code: got.code,
      client_id: client.client_id,
      client_secret: client.client_secret,
      redirect_uri: got.redirect,
      grant_type: 'authorization_code',
      code_verifier: verifier,
    },
  });
  if (!tok.refresh_token) throw new Error('Google yenileme jetonu vermedi; komutu yeniden çalıştırıp izni yeniden onayla');
  fs.writeFileSync(TOKEN, JSON.stringify({ refresh_token: tok.refresh_token, scope: tok.scope ?? SCOPE }), { mode: 0o600 });
  fs.chmodSync(TOKEN, 0o600);
  const sites = (await verifiedSites(tok.access_token)).map((e) => `${e.siteUrl} (${e.permissionLevel})`);
  console.log(`✓ Search Console yazma izni kaydedildi: ${TOKEN} · mülkler: ${sites.join(', ') || 'yok'}`);
}

async function main(argv) {
  const [command, ...rest] = argv;
  const opt = (name, fallback) => {
    const i = rest.indexOf(name);
    return i >= 0 ? rest[i + 1] : fallback;
  };
  const sitemap = opt('--site-haritasi', DEFAULT_SITEMAP);
  const client = readClient();
  if (command === 'izin') return authorize(client);
  if (command !== 'gonder' && command !== 'durum') {
    console.error('Kullanım: node scripts/site/site-haritasi.mjs izin | gonder | durum [--site-haritasi <adres>] [--mulk <mülk>]');
    process.exitCode = 2;
    return;
  }
  const token = await accessToken(client);
  const site = pickSite(await verifiedSites(token), sitemap, opt('--mulk'));
  if (command === 'gonder') {
    await call('PUT', sitemapEndpoint(site, sitemap), { token });
    console.log(`✓ gönderildi: ${sitemap} (mülk ${site}); Google okuyunca \`durum\` "Google okudu" tarihini gösterir`);
  }
  const s = await call('GET', sitemapEndpoint(site, sitemap), { token });
  for (const line of describeSitemap(s)) console.log(line);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(`✗ ${e.message}`);
    process.exitCode = 1;
  });
}
