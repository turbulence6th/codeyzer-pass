#!/usr/bin/env node
// Yandex Webmaster API (v4) ile sitenin kaydı, doğrulaması, site haritası ve yeniden tarama (TANITIM_SITESI.md 12.6).
// Kullanıcının isteği (20 Aralık 2026): "yandexi de apiye bağlayalım". Türkiye'de Yandex aramaların yaklaşık onda birini
// alır; Search Console'dan farkı, sayfayı yeniden taratma isteğinin API'de olması (`recrawl/queue`, günlük kotalı).
//
// İzin: Yandex OAuth uygulaması "Codeyzer Promo" (ClientID aşağıda; "For API access or debugging", izinler
// `webmaster:hostinfo` ve `webmaster:verify`). Jeton bir yıl geçerlidir ve `~/.config/codeyzer-promo/yandex-webmaster-token`
// dosyasında durur (600). Süresi dolunca: https://oauth.yandex.com/authorize?response_type=token&client_id=<CLIENT_ID>
// açılır, jeton kopyalanır, `pbpaste > <dosya>` ile yazılır (jeton sohbete ya da terminale basılmaz).
//
// Kullanım:
//   node scripts/site/yandex.mjs durum                 site kayıtlı mı, doğrulandı mı, dizindeki sayfa sayısı, kota
//   node scripts/site/yandex.mjs ekle                  siteyi ekler ve meta etiketi için doğrulama kodunu yazar
//   node scripts/site/yandex.mjs dogrula               meta etiketiyle doğrulamayı başlatır (site yüklendikten sonra)
//   node scripts/site/yandex.mjs site-haritasi         site haritasını ekler (bir kez; Yandex sonra kendisi okur)
//   node scripts/site/yandex.mjs tara <adres>...       verilen sayfaları yeniden taranmak üzere sıraya koyar
// Seçenek: --site <köken> (varsayılan https://pass.codeyzer.com).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const CLIENT_ID = '5dccff71666c40e5bbd248236af09c77';
export const TOKEN = path.join(os.homedir(), '.config', 'codeyzer-promo', 'yandex-webmaster-token');
export const API = 'https://api.webmaster.yandex.net/v4';
export const DEFAULT_ORIGIN = 'https://pass.codeyzer.com';

/** Yandex'in site kimliği biçimi: `https:pass.codeyzer.com:443`; API'ye gönderilen adres `https://pass.codeyzer.com:443`. */
export function hostUrl(origin) {
  const u = new URL(origin);
  const port = u.port || (u.protocol === 'https:' ? '443' : '80');
  return `${u.protocol}//${u.hostname}:${port}`;
}

/** Kayıtlı siteler arasından istenen köken (ASCII adıyla karşılaştırılır). */
export function findHost(hosts, origin) {
  const want = hostUrl(origin);
  return hosts.find((h) => hostUrl(h.ascii_host_url ?? h.unicode_host_url) === want);
}

/** Sitenin başlığına girecek doğrulama etiketi. */
export const metaTag = (uin) => `<meta name="yandex-verification" content="${uin}" />`;

/** Yeniden tarama yalnız sitenin kendi adreslerine. */
export function recrawlTargets(urls, origin) {
  const host = new URL(origin).host;
  const bad = urls.filter((u) => new URL(u).host !== host);
  if (bad.length) throw new Error(`başka alan adındaki adres taratılamaz: ${bad.join(', ')}`);
  return urls;
}

function token() {
  if (!fs.existsSync(TOKEN)) {
    throw new Error(`Yandex jetonu yok: ${TOKEN} (https://oauth.yandex.com/authorize?response_type=token&client_id=${CLIENT_ID})`);
  }
  return fs.readFileSync(TOKEN, 'utf8').trim();
}

/**
 * API cevabının gövdesi. Hata cevabı JSON olmayabilir (vekil sunucunun HTML sayfası): durum koduyla ve metniyle hata verir,
 * ayrıştırma hatası (SyntaxError) durumu gizlemez.
 */
export function apiResult(method, where, res, text) {
  let json;
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    if (res.ok) throw new Error(`${method} ${where}: ${res.status} cevap JSON değil`);
    json = {};
  }
  if (!res.ok) {
    const err = new Error(`${method} ${where}: ${res.status} ${json.error_code ?? ''} ${json.error_message ?? text}`.replace(/\s+/g, ' ').trim());
    err.code = json.error_code;
    throw err;
  }
  return json;
}

async function call(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: { Authorization: `OAuth ${token()}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return apiResult(method, url.replace(API, ''), res, await res.text());
}

/** Adresleri yeniden taranmak üzere sıraya koyar; sıraya konamayanların sayısını döner (kota dolunca kalanlar da sayılır). */
export async function recrawlAll(urls, queue, log = console.log) {
  let failed = 0;
  for (const [index, url] of urls.entries()) {
    try {
      await queue(url);
      log(`✓ sıraya kondu: ${url}`);
    } catch (e) {
      failed++;
      log(`✗ ${url}: ${e.message}`);
      if (e.code === 'QUOTA_EXCEEDED') return failed + (urls.length - index - 1);
    }
  }
  return failed;
}

async function main(argv) {
  const [command, ...rest] = argv;
  const i = rest.indexOf('--site');
  const origin = i >= 0 ? rest[i + 1] : DEFAULT_ORIGIN;
  const args = rest.filter((a, j) => !a.startsWith('--') && !(i >= 0 && j === i + 1));
  const { user_id: uid } = await call('GET', `${API}/user`);
  const base = `${API}/user/${uid}/hosts`;
  let host = findHost((await call('GET', base)).hosts ?? [], origin);

  if (command === 'ekle') {
    if (!host) {
      const { host_id } = await call('POST', base, { host_url: hostUrl(origin) });
      host = { host_id };
      console.log(`✓ eklendi: ${origin} (${host_id})`);
    } else console.log(`zaten kayıtlı: ${origin} (${host.host_id})`);
    const v = await call('GET', `${base}/${encodeURIComponent(host.host_id)}/verification`);
    console.log(`doğrulama: ${v.verification_state}`);
    if (v.verification_state !== 'VERIFIED') {
      console.log(`meta etiketi (sitenin başlığına; src/lib/site.ts › SITE.yandexVerification):\n  ${metaTag(v.verification_uin)}`);
    }
    return;
  }
  if (!host) throw new Error(`${origin} Yandex Webmaster'da kayıtlı değil (önce: ekle)`);
  const hostBase = `${base}/${encodeURIComponent(host.host_id)}`;

  if (command === 'dogrula') {
    const v = await call('POST', `${hostBase}/verification?verification_type=META_TAG`);
    console.log(`doğrulama: ${v.verification_state}${v.latest_verification?.fail_info ? ` · ${JSON.stringify(v.latest_verification.fail_info)}` : ''}`);
    console.log('IN_PROGRESS ise birkaç dakika sonra `durum` ile bak.');
  } else if (command === 'site-haritasi') {
    const url = `${origin}/sitemap.xml`;
    const have = (await call('GET', `${hostBase}/user-added-sitemaps`)).sitemaps ?? [];
    if (have.some((s) => s.sitemap_url === url)) console.log(`zaten ekli: ${url}`);
    else {
      await call('POST', `${hostBase}/user-added-sitemaps`, { url });
      console.log(`✓ site haritası eklendi: ${url}`);
    }
  } else if (command === 'tara') {
    if (args.length === 0) throw new Error('taratılacak adres ver: node scripts/site/yandex.mjs tara <adres>...');
    const failed = await recrawlAll(recrawlTargets(args, origin), (url) => call('POST', `${hostBase}/recrawl/queue`, { url }));
    // Sıraya konamayan adres varsa komut hatayla biter (betikten çağrılınca fark edilsin)
    if (failed > 0) process.exitCode = 1;
    const q = await call('GET', `${hostBase}/recrawl/quota`);
    console.log(`günlük kota: ${q.quota_remainder}/${q.daily_quota} kaldı`);
  } else if (command === 'durum') {
    const v = await call('GET', `${hostBase}/verification`);
    console.log(`${origin} · doğrulama: ${v.verification_state}`);
    if (v.verification_state === 'VERIFIED') {
      try {
        const s = await call('GET', `${hostBase}/summary`);
        console.log(`dizinde: ${s.searchable_pages_count ?? '—'} sayfa · hariç: ${s.excluded_pages_count ?? '—'} · SQI: ${s.sqi ?? '—'}`);
      } catch (e) {
        // Yeni eklenen site Yandex'in verisine birkaç gün içinde yüklenir; o zamana kadar özet yoktur
        if (e.code !== 'HOST_NOT_LOADED') throw e;
        console.log('dizin özeti henüz yok: Yandex siteyi daha yüklemedi (yeni eklenen sitede birkaç gün sürebilir)');
      }
      const maps = (await call('GET', `${hostBase}/user-added-sitemaps`)).sitemaps ?? [];
      for (const m of maps) console.log(`site haritası: ${m.sitemap_url} (eklendi ${m.added_date})`);
      const q = await call('GET', `${hostBase}/recrawl/quota`);
      console.log(`yeniden tarama kotası: ${q.quota_remainder}/${q.daily_quota}`);
    }
  } else {
    console.error('Kullanım: node scripts/site/yandex.mjs durum | ekle | dogrula | site-haritasi | tara <adres>... [--site <köken>]');
    process.exitCode = 2;
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(`✗ ${e.message}`);
    process.exitCode = 1;
  });
}
