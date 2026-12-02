// Üçüncü taraf lisans bildirimi (ARAYUZ_KURALLARI.md 5.10): dağıtılan parçaların paketleri ve kayıtları. Bu dosya saftır,
// diske dokunmaz: kilit dosyası ve paket bilgileri girer, kayıtlar çıkar. Diski okuyan bildirim.mjs, dosyayı yazan uret.mjs.
//
// Küme kilit dosyasından (package-lock.json) bulunur, `npm ls --omit=dev --all --json`'dan değil: ikisi aynı ağacı anlatır ama
// npm ls kurulu ağaca bakar (isteğe bağlı platform paketleri makineye göre değişir, fazladan kurulan paket de çıkar), npm'i alt
// süreç olarak çalıştırır ve eş bağımlılık uyuşmazlığında hatayla çıkar. Kilit dosyası depodadır, her makinede aynıdır.
// npm'in "üretim bağımlılığı" kümesi de olduğu gibi alınmaz, iki yönden yanlıştır:
//   - Kök paketin dependencies'inde Create React App'ten kalma derleme araçları var (typescript, @types/*, @capacitor/cli):
//     pakete girmezler (BUILD_ONLY).
//   - Masaüstünün dependencies'i hiç yok: ana süreç esbuild'le tek dosyaya paketlenir ve paketlediği dns-packet
//     devDependencies'tedir (electron-builder node_modules kopyalamasın diye). npm'in kümesinde masaüstünden paket çıkmazdı.
// Bu yüzden küme dağıtılan köklerden yürünerek bulunur (reachablePackages): kökün dependencies'i, masaüstünün bütün
// paketleri; derleme araçları hariç. Paketleyicinin ağaçtan attığı (tree-shaking) paketler kümede kalır: kilit dosyası neyin
// pakete girdiğini bilmez; fazla bildirim zararsızdır, eksik bildirim lisansa aykırıdır.

/**
 * Pakete girmeyen paketler (derlemede çalışır): kök sayılmaz, onlara inilmez. Gerekçesi yanında. `@types/` önekli paketler
 * de (tür bildirimi, JavaScript'e dönüşmez).
 */
export const BUILD_ONLY = new Map([
  ['typescript', 'derleyici; kök paketin dependencies’inde Create React App’ten kalma'],
  ['@capacitor/cli', 'cap sync aracı; kök paketin dependencies’inde Capacitor’ın kurulum düzeninden'],
  ['@emotion/babel-plugin', '@emotion/react’ın bağımlılığı ama yalnız Babel makrosu (macro.js) yükler, çalışma zamanı yüklemez'],
  ['electron', 'masaüstünün çalışma zamanı: lisansları paketin içinde gelir (bilesenler.mjs)'],
  ['electron-builder', 'masaüstü paketleyicisi'],
  ['esbuild', 'masaüstü ana sürecinin paketleyicisi'],
  ['node-api-headers', 'masaüstünün yerel modülünün derleme başlıkları'],
]);

export const isBuildOnly = (name) => name.startsWith('@types/') || BUILD_ONLY.has(name);

/** Paketin kökleri: package.json'un verilen alanlarındaki paketler, derleme araçları hariç; sıralı. */
export function rootsOf(packageJson, fields) {
  const names = new Set(fields.flatMap((field) => Object.keys(packageJson[field] ?? {})));
  return [...names].filter((name) => !isBuildOnly(name)).sort(compareText);
}

/**
 * Kilit dosyasında (lockfileVersion 2 ve 3, `packages`) köklerden ulaşılan paketlerin yolları: `node_modules/a`,
 * `node_modules/a/node_modules/b`. Ad Node'un kuralıyla çözülür: önce paketin kendi node_modules'u, sonra üst klasörler.
 * İzlenenler: dependencies, optionalDependencies ve zorunlu eş bağımlılıklar (isteğe bağlı eş bağımlılık, MUI'nin
 * @types/react'ı gibi, kullanan seçerse vardır). Kilit dosyasında olmayan kök ya da zorunlu bağımlılık hatadır (kilit
 * dosyası kurulumla uyuşmuyor); bulunmayan isteğe bağlı bağımlılık atlanır.
 */
export function reachablePackages(lock, roots) {
  const packages = lock?.packages;
  if (!packages || typeof packages !== 'object') throw new Error('kilit dosyasında packages yok (lockfileVersion 2 ya da 3 gerekir)');
  const resolve = (from, name) => {
    for (let base = from; ; ) {
      const candidate = `${base ? `${base}/` : ''}node_modules/${name}`;
      if (packages[candidate]) return candidate;
      if (!base) return undefined;
      const parent = base.lastIndexOf('/node_modules/');
      base = parent < 0 ? '' : base.slice(0, parent);
    }
  };
  const found = new Set();
  const queue = [];
  for (const root of roots) {
    const location = resolve('', root);
    if (!location) throw new Error(`kök paket kilit dosyasında yok: ${root} (npm install)`);
    queue.push(location);
  }
  while (queue.length) {
    const location = queue.shift();
    if (found.has(location)) continue;
    found.add(location);
    const entry = packages[location];
    const optionalPeers = entry.peerDependenciesMeta ?? {};
    const edges = [
      ...Object.keys(entry.dependencies ?? {}).map((name) => [name, true]),
      ...Object.keys(entry.optionalDependencies ?? {}).map((name) => [name, false]),
      ...Object.keys(entry.peerDependencies ?? {})
        .filter((name) => !optionalPeers[name]?.optional)
        .map((name) => [name, false]),
    ];
    for (const [name, required] of edges) {
      if (isBuildOnly(name)) continue;
      const target = resolve(location, name);
      if (target) queue.push(target);
      else if (required) throw new Error(`kilit dosyasında eksik bağımlılık: ${location} → ${name} (npm install)`);
    }
  }
  return [...found].sort(compareText);
}

/** Paket kökündeki lisans dosyası mı: LICENSE, LICENCE, UNLICENSE, COPYING, NOTICE; uzantılı ya da ekli (LICENSE-MIT). */
export function isLicenseFile(fileName) {
  return /^(licen[cs]e|unlicense|copying|notice)([.\-_][^/\\]*)?$/i.test(fileName);
}

/** Lisans metinleri önce, NOTICE sonra; kendi içinde ada göre (büyük küçük harften bağımsız, sonra birebir). */
function fileOrder(a, b) {
  const rank = (name) => (/^notice/i.test(name) ? 1 : 0);
  return rank(a) - rank(b) || compareText(a.toLowerCase(), b.toLowerCase()) || compareText(a, b);
}

/** Metin olduğu gibi kalır; yalnız BOM, satır sonu (CRLF), baştaki boş satırlar ve sondaki boşluk düzelir. */
export function cleanText(text) {
  return String(text)
    .replace(/^﻿/, '')
    .replace(/\r\n?/g, '\n')
    .replace(/^(?:[ \t]*\n)+/, '')
    .trimEnd();
}

/**
 * package.json'un lisansı, SPDX ifadesi olarak: `license` dizgisi, eski biçimler (`license: { type }`, `licenses: [{ type }]`,
 * birden çoksa VEYA'lı). Yoksa undefined.
 */
export function licenseOf(packageJson) {
  const { license, licenses } = packageJson ?? {};
  const typeOf = (value) => (typeof value === 'string' ? value : typeof value?.type === 'string' ? value.type : undefined);
  const single = typeOf(license);
  if (single?.trim()) return single.trim();
  if (Array.isArray(licenses)) {
    const types = licenses.map(typeOf).filter((type) => type?.trim()).map((type) => type.trim());
    if (types.length === 1) return types[0];
    if (types.length > 1) return `(${types.join(' OR ')})`;
  }
  return undefined;
}

/** package.json'un yazarı: dizgi olduğu gibi, nesne "ad <e-posta> (adres)" biçiminde. Yoksa undefined. */
export function authorOf(packageJson) {
  const { author } = packageJson ?? {};
  if (typeof author === 'string') return author.trim() || undefined;
  if (author && typeof author.name === 'string' && author.name.trim()) {
    return [author.name.trim(), author.email ? `<${author.email}>` : '', author.url ? `(${author.url})` : ''].filter(Boolean).join(' ');
  }
  return undefined;
}

/**
 * Bir paketin kaydı. info: { packageJson, files: [{ name, text }] } (files: paket kökündeki dosyalar; lisans dosyası
 * olmayanlar atlanır). Lisans metni dosyalardan: tek dosyada metnin kendisi, birden çoksa her biri adıyla başlar. Dosyası
 * olmayan pakette metin yerine package.json'daki yazar.
 */
export function packageRecord({ packageJson, files = [] }) {
  const { name, version } = packageJson ?? {};
  if (typeof name !== 'string' || !name || typeof version !== 'string' || !version) throw new Error('package.json’da ad ya da sürüm yok');
  const texts = files
    .filter((file) => isLicenseFile(file.name))
    .sort((a, b) => fileOrder(a.name, b.name))
    .map((file) => ({ name: file.name, text: cleanText(file.text) }))
    .filter((file) => file.text);
  const record = { name, version };
  const license = licenseOf(packageJson);
  if (license) record.license = license;
  if (texts.length === 1) record.text = texts[0].text;
  else if (texts.length > 1) record.text = texts.map((file) => `${file.name}\n\n${file.text}`).join('\n\n');
  else {
    const author = authorOf(packageJson);
    if (author) record.author = author;
  }
  return record;
}

/** Kayıtlar: aynı ad ve sürüm bir kez (iki ağaçta ya da iç içe aynı kopya), ada sonra sürüme göre sıralı. */
export function packageRecords(infos) {
  const byKey = new Map();
  for (const info of infos) {
    const record = packageRecord(info);
    const key = `${record.name}@${record.version}`;
    if (!byKey.has(key)) byKey.set(key, record);
  }
  return [...byKey.values()].sort((a, b) => compareText(a.name, b.name) || compareVersions(a.version, b.version));
}

/**
 * Platform bileşenlerinin kayıtları (npm'den gelmeyen: bilesenler.mjs) ve paylaştıkları lisans metinleri. texts: SPDX
 * kimliği → metin (Apache-2.0). Kendi metni ve paketteki dosyası olmayan bileşenin lisansının metni, varsa, bir kez
 * licenseTexts'e girer; metni de adresi de olmayan bileşen hatadır (gösterecek bir şey kalmazdı). Gösterime girmeyen alan
 * (maven: Android'in Gradle grupları, kapsam testi için) çıkar.
 */
export function componentRecords(components, texts = {}) {
  const records = components.map(({ name, license, where, copyright, text, file, url }) => {
    if (!name || !license || !where) throw new Error(`bileşende ad, lisans ya da yer yok: ${name ?? '?'}`);
    const record = { name, license, where };
    if (copyright) record.copyright = copyright;
    if (text) record.text = cleanText(text);
    if (file) record.file = file;
    if (url) record.url = url;
    return record;
  });
  const licenseTexts = {};
  for (const record of records) {
    if (record.text || record.file) continue;
    const text = texts[record.license];
    if (text) licenseTexts[record.license] = cleanText(text);
    else if (!record.url) throw new Error(`${record.name}: ${record.license} lisansının metni yok`);
  }
  return { components: records, licenseTexts: Object.fromEntries(Object.entries(licenseTexts).sort(([a], [b]) => compareText(a, b))) };
}

/** Lisanslara göre sayım (en çok olandan; eşitse ada göre): üretecin özeti. */
export function licenseCounts(records) {
  const counts = new Map();
  for (const record of records) counts.set(record.license ?? 'belirtilmemiş', (counts.get(record.license ?? 'belirtilmemiş') ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || compareText(a[0], b[0]));
}

/** Kod birimi sırası: yerelden ve makineden bağımsız. */
export function compareText(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Sürümler sayı sayı (2.1.1 < 10.0.0); ön sürüm (1.0.0-beta) kendi sürümünden önce; eşitlikte metin. */
export function compareVersions(a, b) {
  const parts = (version) => version.split(/[.+-]/).map((part) => (/^\d+$/.test(part) ? Number(part) : part));
  const left = parts(a);
  const right = parts(b);
  for (let index = 0; index < Math.max(left.length, right.length); index++) {
    const x = left[index];
    const y = right[index];
    if (x === undefined) return typeof y === 'string' ? 1 : -1;
    if (y === undefined) return typeof x === 'string' ? -1 : 1;
    if (x === y) continue;
    if (typeof x === 'number' && typeof y === 'number') return x - y;
    return compareText(String(x), String(y));
  }
  return compareText(a, b);
}
