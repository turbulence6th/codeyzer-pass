#!/usr/bin/env node
// Değişen sayfaları IndexNow ile Bing'e (ve IndexNow'u kullanan öbür arama motorlarına: Yandex, Seznam, Naver)
// bildirir (TANITIM_SITESI.md 12.6). Kullanıcının isteği (20 Aralık 2026): "bing var bir de onu da api ile bağlayıp sen yap".
//
// Hesap ve OAuth yok: siteye sahip olduğumuzu sitenin kökündeki anahtar dosyası gösterir (`public/<anahtar>.txt`,
// `src/lib/site.ts` › STATIC_FILES.indexNowKey). Anahtar gizli değildir. Adresler site haritasından okunur; varsayılan
// canlı site haritasıdır (yüklemeden sonra çalıştırılır), `--yerel` derlenmiş `dist/sitemap.xml`'i okur.
//
// Kullanım:
//   node scripts/site/indexnow.mjs              canlı site haritasındaki bütün adresleri bildirir
//   node scripts/site/indexnow.mjs --prova      yalnız ne gönderileceğini yazar
//   node scripts/site/indexnow.mjs <adres>...   yalnız verilen adresleri bildirir
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SITE_DIR = path.join(ROOT, 'site', 'pass.codeyzer.com');
export const ENDPOINT = 'https://api.indexnow.org/indexnow';
export const ORIGIN = 'https://pass.codeyzer.com';

/** Anahtar sitenin kendi kaynağından okunur: tek yerde durur (`src/lib/site.ts` › INDEXNOW_KEY). */
export function readKey(siteSource = fs.readFileSync(path.join(SITE_DIR, 'src', 'lib', 'site.ts'), 'utf8')) {
  const key = /export const INDEXNOW_KEY = '([^']+)'/.exec(siteSource)?.[1];
  if (!key || !/^[a-zA-Z0-9-]{8,128}$/.test(key)) throw new Error('INDEXNOW_KEY okunamadı ya da IndexNow biçiminde değil');
  return key;
}

/** Site haritasındaki `<loc>` adresleri, sırasıyla ve tekil. */
export function sitemapUrls(xml) {
  return [...new Set([...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map(([, url]) => url))];
}

/** IndexNow gövdesi: aynı alan adındaki adresler (en çok 10 000), anahtar ve anahtar dosyasının adresi. */
export function payload(urls, key, origin = ORIGIN) {
  const host = new URL(origin).host;
  const foreign = urls.filter((u) => new URL(u).host !== host);
  if (foreign.length) throw new Error(`başka alan adındaki adres gönderilemez: ${foreign.join(', ')}`);
  if (urls.length === 0) throw new Error('gönderilecek adres yok');
  if (urls.length > 10_000) throw new Error('IndexNow bir istekte en çok 10 000 adres alır');
  return { host, key, keyLocation: `${origin}/${key}.txt`, urlList: urls };
}

/** IndexNow yanıtları: 200 ve 202 kabul; diğerleri belgedeki anlamıyla. */
export function explain(status) {
  return (
    {
      200: 'kabul edildi',
      202: 'alındı; anahtar dosyası daha sonra doğrulanacak',
      400: 'geçersiz istek',
      403: 'anahtar geçersiz: anahtar dosyası sitede yok ya da içeriği tutmuyor',
      422: 'adresler alan adıyla ya da anahtarla uyuşmuyor',
      429: 'çok sık istek: bir süre sonra yeniden dene',
    }[status] ?? 'beklenmeyen yanıt'
  );
}

async function main(argv) {
  const dry = argv.includes('--prova');
  const local = argv.includes('--yerel');
  const given = argv.filter((a) => !a.startsWith('--'));
  const key = readKey();

  // Anahtar dosyası canlıda yoksa IndexNow isteği reddeder (403): önce bakılır, yanlış alarmla Bing'e gidilmez
  const keyUrl = `${ORIGIN}/${key}.txt`;
  const keyRes = await fetch(`${keyUrl}?v=${Date.now()}`);
  const keyBody = keyRes.ok ? (await keyRes.text()).trim() : '';
  if (keyBody !== key) {
    throw new Error(`anahtar dosyası canlıda yok ya da tutmuyor: ${keyUrl} (${keyRes.status}); siteyi yükledikten sonra çalıştır`);
  }

  let urls = given;
  if (urls.length === 0) {
    const xml = local
      ? fs.readFileSync(path.join(SITE_DIR, 'dist', 'sitemap.xml'), 'utf8')
      : await (await fetch(`${ORIGIN}/sitemap.xml?v=${Date.now()}`)).text();
    urls = sitemapUrls(xml);
  }
  const body = payload(urls, key);
  console.log(`${body.urlList.length} adres · ${body.host} · anahtar ${keyUrl}`);
  if (dry) {
    for (const u of body.urlList) console.log(`  ${u}`);
    console.log('PROVA: hiçbir şey gönderilmedi.');
    return;
  }
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(body),
  });
  const line = `${res.status} ${explain(res.status)}`;
  if (res.status !== 200 && res.status !== 202) throw new Error(`IndexNow: ${line} ${await res.text()}`.trim());
  console.log(`✓ IndexNow: ${line}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(`✗ ${e.message}`);
    process.exitCode = 1;
  });
}
