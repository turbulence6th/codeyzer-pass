#!/usr/bin/env node
/**
 * Bağlı siteler (CHROME_EKLENTISI.md 6.15): aynı hesap sistemini paylaşan sitelerin listesi, Apple'ın açık listesinden
 * (apple/password-manager-resources › quirks/shared-credentials.json, MIT). Kaynak depoda olduğu gibi durur
 * (veri/bagli-siteler/: liste, lisansı ve hangi commit'ten alındığı); bu betik onu kayıt edilebilir alan adına çevirip
 * platformların okuduğu üç kopyayı yazar:
 * - src/app/linkedSitesList.json: uygulama (src/app/linkedSites.ts; eklentinin hesapları, Mac uzantısının listesi, iPhone ve
 *   Mac'in öneri kimlikleri),
 * - android/app/src/main/assets/linked_sites.json: Android otomatik doldurma (autofill/LinkedSites.kt),
 * - apple/Sources/CodeyzerKasa/BagliSitelerListesi.swift: iPhone otomatik doldurma uzantısı (Swift kaynağı olarak gömülü,
 *   OrtakSonekListesi.swift gibi: paket kaynağı bulunamazsa uzantı düşerdi; okuyan BagliSiteler.swift).
 * Uygulama listeyi çalışırken indirmez. scripts/bagli-siteler.test.mjs kopyaların kaynaktan üretilenle aynı olduğunu denetler.
 *
 * Çeviri: ad, sitesi (uygulamadaki siteOf'un kuralı, src/app/recordView.ts: tldts, özel bölümüyle, www. atılır) girdide de
 * yazılıysa kayıt edilebilir alan adına iner (login.cox.com ile cox.com → cox.com): eşleşmenin birimi odur, sitenin alt
 * alanları da eşleşir. Apple yalnız bir alt alanı yazdıysa (heroku.com → verify.salesforce.com) ad "=verify.salesforce.com"
 * olarak o alan kalır: sayfada o alan ve alt alanları, kayıtta kaydın alanı o alan ya da alt alanı olmalı; siteye inseydi
 * heroku.com'un hesabı her Salesforce kiracısında (evilcorp.my.salesforce.com) önerilirdi. Ortak sonek ve paylaşılan
 * barındırma adı hatadır (listSite). Tekrarlar atılır, tek siteye inen grup ve aynı sitedeki alanlar arası bağ düşer (to'daki
 * ad yalnız from'daki bütün adlar kendi sitesindeyse düşer).
 * "shared" iki yönlüdür; "from"/"to" tek yönlüdür: from'daki sitenin hesabı to'daki sitede önerilir, tersi değil
 * (fromDomainsAreObsoleted eşleşmeyi değiştirmez).
 *
 * Kullanım: node scripts/bagli-siteler.mjs           (veri/bagli-siteler/'den kopyaları yeniden yazar)
 *           node scripts/bagli-siteler.mjs --indir   (Apple'ın deposundan son sürümü indirir, sonra kopyaları yazar)
 */
import { realpathSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { parse } from 'tldts';

const REPO = 'apple/password-manager-resources';
const FILE = 'quirks/shared-credentials.json';

export const SOURCE = {
  list: new URL('../veri/bagli-siteler/shared-credentials.json', import.meta.url),
  license: new URL('../veri/bagli-siteler/LICENSE.md', import.meta.url),
  meta: new URL('../veri/bagli-siteler/kaynak.json', import.meta.url),
};

export const OUTPUTS = {
  app: new URL('../src/app/linkedSitesList.json', import.meta.url),
  android: new URL('../android/app/src/main/assets/linked_sites.json', import.meta.url),
  swift: new URL('../apple/Sources/CodeyzerKasa/BagliSitelerListesi.swift', import.meta.url),
};

/**
 * Listedeki adın sitesi: uygulamadaki siteOf (hostOf + tldts getDomain, özel bölümüyle). Kayıt edilebilir alanı olmayan ad
 * (ortak sonekin kendisi: github.io, com; IP, localhost) ve paylaşılan barındırmanın alanı (tldts'in özel bölümü:
 * deniz.github.io, x.herokuapp.com) hatadır: o ad bir sitenin değil, herkesin alt alan aldığı alanın adıdır, bağ bütün
 * kullanıcılarının hesaplarını birbirine açardı. Apple böyle bir ad eklerse liste üretilmez, elle bakılır.
 */
export function listSite(domain) {
  const host = domain.trim().toLowerCase().replace(/\.+$/, '').replace(/^www\./, '');
  const { domain: site, isPrivate } = parse(host, { allowPrivateDomains: true });
  if (!site || isPrivate) throw new Error(`Bağlı sitelerde site sayılmayan ad: ${JSON.stringify(domain)}`);
  return site;
}

const normalize = (name) => name.trim().toLowerCase().replace(/\.+$/, '').replace(/^www\./, '');

/**
 * Girdinin adları listedeki biçimde: sitesi girdide de yazılı olan ad (login.cox.com ile cox.com) siteye iner; yalnız alt alanı
 * yazılan ad (verify.salesforce.com, shop.univision.com) "=" ile o alan olarak kalır: Apple o alt alanı yazmış, siteye
 * genişletmek bağı sitenin her alt alanına (evilcorp.my.salesforce.com) açardı. Tekrarlar atılır.
 */
function entryNames(entry) {
  const all = [...(entry.shared ?? []), ...(entry.from ?? []), ...(entry.to ?? [])];
  const written = new Set(all.map(normalize));
  return (list) => [
    ...new Set(
      list.map((name) => {
        const site = listSite(name);
        const host = normalize(name);
        return host === site || written.has(site) ? site : `=${host}`;
      }),
    ),
  ];
}

/** Listedeki adın sitesi ("=" atılarak). */
const siteOfName = (name) => listSite(name.replace(/^=/, ''));

const NAMES =
  'Adlar kayıt edilebilir alan adıdır (sitenin her alt alanı uyar); başında "=" olan ad Apple\'ın yalnız o alt alanını yazdığı addır: o alan ve alt alanları uyar, sitenin geri kalanı uymaz.';

/** Apple'ın girdileri → { source, date, license, names, shared: [[ad…]], oneWay: [{ from, to }] }. */
export function linkedSitesData(entries, meta) {
  const shared = [];
  const oneWay = [];
  for (const entry of entries) {
    if (Array.isArray(entry.shared)) {
      const group = entryNames(entry)(entry.shared);
      // Hepsi aynı sitedeyse bağ bir şey eklemez (kaydın sitesi sayfanınkiyle zaten aynı)
      if (new Set(group.map(siteOfName)).size > 1) shared.push(group);
    } else if (Array.isArray(entry.from) && Array.isArray(entry.to)) {
      const names = entryNames(entry);
      const from = names(entry.from);
      // Yalnız aynı sitedeki adlar arası bağ düşer: to'daki ad, from'da kendi sitesi de olsa başka bir sitenin bağı olarak
      // kalır (NPO: eo.nl, wnl.tv… → id.npo.nl; npo.nl from'da diye bütün bağ düşüyordu, 24 Aralık 2026 incelemesi)
      const to = names(entry.to).filter((name) => from.some((source) => siteOfName(source) !== siteOfName(name)));
      if (from.length > 0 && to.length > 0) oneWay.push({ from, to });
    } else {
      throw new Error(`Bilinmeyen biçim: ${JSON.stringify(entry)}`);
    }
  }
  return {
    source: `https://github.com/${REPO}/blob/${meta.commit}/${FILE}`,
    date: meta.date,
    license: 'MIT, Copyright 2020 - 2026 Apple Inc. (veri/bagli-siteler/LICENSE.md)',
    names: NAMES,
    shared,
    oneWay,
  };
}

/** Okunur ve kararlı metin: her grup ve bağ bir satırda. */
export function linkedSitesJson(data) {
  const list = (items) => `[${items.map((item) => JSON.stringify(item)).join(', ')}]`;
  const lines = [
    '{',
    `  "source": ${JSON.stringify(data.source)},`,
    `  "date": ${JSON.stringify(data.date)},`,
    `  "license": ${JSON.stringify(data.license)},`,
    `  "names": ${JSON.stringify(data.names)},`,
    '  "shared": [',
    data.shared.map((group) => `    ${list(group)}`).join(',\n'),
    '  ],',
    '  "oneWay": [',
    data.oneWay.map(({ from, to }) => `    {"from": ${list(from)}, "to": ${list(to)}}`).join(',\n'),
    '  ]',
    '}',
  ];
  return lines.join('\n') + '\n';
}

/**
 * JSON metni Swift'te ham, çok satırlı bir metin olarak (StaticString: programın içinde durur), baytı baytına aynı: kapanıştan
 * önceki satır sonu metne girmez, metnin son satır sonu için bir boş satır daha yazılır.
 */
export function swiftSource(text) {
  if (text.includes('"""#')) throw new Error('Listede Swift metninin kapanışı geçiyor');
  return [
    "// scripts/bagli-siteler.mjs yazar, elle değiştirilmez: Android'deki assets/linked_sites.json'ın aynısı",
    '// (okuyan BagliSiteler.swift; scripts/bagli-siteler.test.mjs kaynakla aynı olduğunu denetler).',
    '',
    'extension LinkedSites {',
    '    static let bundled: StaticString = #"""',
    text,
    '"""#',
    '}',
    '',
  ].join('\n');
}

async function fetchText(url) {
  const response = await fetch(url, { headers: { 'User-Agent': 'codeyzer-pass-build' } });
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response.text();
}

/** Listenin son değiştiği commit; dosyalar o commit'ten indirilir. */
async function download() {
  const commits = JSON.parse(await fetchText(`https://api.github.com/repos/${REPO}/commits?path=${FILE}&per_page=1`));
  const commit = commits[0]?.sha;
  if (!/^[0-9a-f]{40}$/.test(commit ?? '')) throw new Error('Commit bulunamadı');
  const list = await fetchText(`https://raw.githubusercontent.com/${REPO}/${commit}/${FILE}`);
  const license = await fetchText(`https://raw.githubusercontent.com/${REPO}/${commit}/LICENSE.md`);
  if (!Array.isArray(JSON.parse(list)) || !license.includes('Permission is hereby granted')) throw new Error('Beklenen biçimde değil');
  const date = commits[0].commit.committer.date.slice(0, 10);
  await writeFile(SOURCE.list, list);
  await writeFile(SOURCE.license, license);
  await writeFile(SOURCE.meta, JSON.stringify({ repository: `https://github.com/${REPO}`, file: FILE, commit, date }, null, 2) + '\n');
  console.log(`${FILE} @ ${commit} (${date})`);
}

async function generate() {
  const data = linkedSitesData(JSON.parse(await readFile(SOURCE.list, 'utf8')), JSON.parse(await readFile(SOURCE.meta, 'utf8')));
  const text = linkedSitesJson(data);
  await writeFile(OUTPUTS.app, text);
  await writeFile(OUTPUTS.android, text);
  await writeFile(OUTPUTS.swift, swiftSource(text));
  console.log(`${data.shared.length} grup, ${data.oneWay.length} tek yönlü bağ`);
}

// Doğrudan çalıştırıldıysa (testte içe aktarılınca değil): yollar dosya sisteminde karşılaştırılır, adres biçiminde değil
// (boşluklu ya da Türkçe harfli yol adreste kodlanır, göreli yol ve bağlantı da tutmazdı)
const main = (() => {
  try {
    return Boolean(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();

if (main) {
  if (process.argv.includes('--indir')) await download();
  await generate();
}
