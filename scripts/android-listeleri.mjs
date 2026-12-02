#!/usr/bin/env node
/**
 * Android otomatik doldurmanın iki listesini indirir (android/app/src/main/assets/):
 * - Public Suffix List: kayıt edilebilir alan adı (autofill/Sites.kt; uygulamadaki tldts'in kuralı). Uygulamanın okuyacağı
 *   biçimde yazılır (public_suffixes.txt): kurallar punycode'a çevrilmiş ve bayt sırasıyla dizilmiş, satır başına bir kural,
 *   yorumlar yok. Uygulama dosyayı ayrıştırmaz, baytların üstünde ikili arama yapar: doldurma isteği geldiğinde süreç
 *   çoğu zaman yeni açılmıştır, 14 bin satırı her açılışta çevirmek öneriyi yarım saniye geciktiriyordu. iPhone otomatik
 *   doldurma uzantısı aynı listeyi Swift kaynağı olarak taşır (apple/Sources/CodeyzerKasa/OrtakSonekListesi.swift; okuyan
 *   Siteler.swift): paket kaynağı (Bundle.module) bulunamayınca uzantıyı düşürürdü. Swift testi ikisinin aynı olduğunu denetler.
 * - Google'ın sayfa adresini doğru bildirdiğine güvendiği tarayıcılar, imza özetleriyle (autofill/Browsers.kt; Google'ın
 *   geçiş anahtarlarında kullandığı liste).
 * Uygulama bunları çalışırken indirmez, liste pakettedir: yenisi için bu betik çalıştırılır, değişiklik incelenip commit'lenir.
 *
 * Kullanım: node scripts/android-listeleri.mjs           (listeleri indirir, Swift kopyasını da yazar)
 *           node scripts/android-listeleri.mjs --swift   (indirmeden: Swift kopyasını Android'deki listeden yeniden yazar)
 */
import { readFile, writeFile } from 'node:fs/promises';
import { domainToASCII } from 'node:url';

const ASSETS = new URL('../android/app/src/main/assets/', import.meta.url);
const SWIFT = new URL('../apple/Sources/CodeyzerKasa/OrtakSonekListesi.swift', import.meta.url);
const SUFFIX_URL = 'https://publicsuffix.org/list/public_suffix_list.dat';

/**
 * Kurallar (istisna "!www.ck", joker "*.ck") punycode'a çevrilmiş, tekrarsız ve sıralı. Sadece ASCII olduğu için
 * JavaScript'in sıralaması bayt sırasıdır (Sites.kt bayt bayt karşılaştırır). Baştaki açıklama boş satırla biter.
 */
function suffixRules(text) {
  const rules = new Set();
  for (const raw of text.split('\n')) {
    // Kural ilk boşlukta biter, yorumlar "//" ile başlar
    const line = raw.trim().split(/\s/)[0];
    if (!line || line.startsWith('//')) continue;
    const prefix = line.startsWith('!') ? '!' : line.startsWith('*.') ? '*.' : '';
    const name = domainToASCII(line.slice(prefix.length));
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)*$/.test(name)) throw new Error(`${line}: punycode'a çevrilemedi`);
    rules.add(prefix + name);
  }
  const header = [
    `// Public Suffix List (${SUFFIX_URL}), Mozilla Public License 2.0: https://mozilla.org/MPL/2.0/`,
    '// scripts/android-listeleri.mjs: kurallar punycode, bayt sırasıyla; yorumlar çıkarıldı.',
  ];
  return [...header, '', ...[...rules].sort()].join('\n') + '\n';
}

/**
 * Android'deki dosyanın baytları Swift'te ham, çok satırlı bir metin olarak (StaticString: programın içinde durur). Kapanıştan
 * önceki boş satır dosyanın son satır sonudur; kapanış ilk sütunda olduğu için girinti silinmez.
 */
function swiftSource(rules) {
  if (rules.includes('"""')) throw new Error('Listede Swift metninin kapanışı geçiyor');
  return [
    '// scripts/android-listeleri.mjs yazar, elle değiştirilmez: Android\'deki assets/public_suffixes.txt\'in aynısı',
    '// (okuyan Siteler.swift; SitelerTests ikisinin aynı olduğunu denetler).',
    '',
    'extension PublicSuffixList {',
    '    static let bundled: StaticString = #"""',
    `${rules}`,
    '"""#',
    '}',
    '',
  ].join('\n');
}

async function write(file, output) {
  await writeFile(file, output);
  console.log(`${file.pathname.split('/').pop()}: ${Buffer.byteLength(output)} bayt`);
}

if (process.argv.includes('--swift')) {
  await write(SWIFT, swiftSource(await readFile(new URL('public_suffixes.txt', ASSETS), 'utf8')));
  process.exit(0);
}

const LISTS = [
  {
    url: SUFFIX_URL,
    check: (text) => text.includes('===BEGIN ICANN DOMAINS===') && text.includes('===BEGIN PRIVATE DOMAINS==='),
    outputs: (text) => {
      const rules = suffixRules(text);
      return [
        [new URL('public_suffixes.txt', ASSETS), rules],
        [SWIFT, swiftSource(rules)],
      ];
    },
  },
  {
    url: 'https://www.gstatic.com/gpm-passkeys-privileged-apps/apps.json',
    check: (text) => JSON.parse(text).apps.some((app) => app.info?.package_name === 'com.android.chrome'),
    outputs: (text) => [[new URL('privileged_apps.json', ASSETS), text]],
  },
];

for (const { url, check, outputs } of LISTS) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  const text = await response.text();
  if (!check(text)) throw new Error(`${url}: beklenen biçimde değil`);
  for (const [file, output] of outputs(text)) await write(file, output);
}
