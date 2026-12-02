#!/usr/bin/env node
// Sürümün dosyalarının denetimi (dokumanlar/MASAUSTU_UYGULAMASI.md 7.11 › Yayın adımları; TANITIM_SITESI.md 12.2).
// Yayımlamadan önce taslak sürüm bu betikten hatasız geçer:
//
//   node scripts/yayin/kurulum-dosyalari.mjs denetle vX.Y.Z [--kismi] [--indirmeden]
//
// Tam sürüm (varsayılan; sürümler üç platformla birlikte çıkar, kullanıcının kararı, 2 Aralık 2026): her platformun kurulum
// dosyası, güncelleme paketi ve blockmap'i, güncelleme listesi (latest*.yml), Linux'un listesinin imzası
// (latest-linux.yml.sig) ve her dilin not dosyası (release-notes.<dil>.md) sürümde olmalı ve boş olmamalı. Eksik liste
// platformunu sessizce eski sürümde bırakır, eksik .sig her Linux kullanıcısına "imza doğrulanamadı" dedirtir, eksik zip ya
// da blockmap Mac güncellemesini düşürür, eksik not şeridi özetsiz bırakır.
//
// Kısmi sürüm (--kismi, istisna): yalnız dört kurulum dosyası zorunlu. Kurulum dosyalarının adında sürüm yok
// (desktop/package.json › artifactName): sitenin bilgisayar düğmeleri en son sürümdeki dosyayı doğrudan indirir,
// https://github.com/<depo>/releases/latest/download/<ad>. latest/download yalnız en son sürüme bakar; o sürümde derlenmeyen
// platformun kurulum dosyası önceki sürümden aynı adla taşınır (eksikse taşıma komutları yazılır). Sürümde bulunan liste
// için aşağıdaki kurallar kısmi sürümde de geçerlidir; Linux listesinin .sig'i ve not dosyaları da o zaman zorunlu olur.
//
// Her iki durumda sürümdeki her liste: sürümü etiketle aynı, andığı her dosya (files, path) ve onun blockmap'i (zip, exe)
// sürümde. İndirerek denetim (--indirmeden ile atlanır): listeler, andıkları dosyalar, .sig ve notlar geçici bir klasöre
// indirilir; her dosyanın sha512'si listedekiyle karşılaştırılır, .sig koddaki açık anahtarla doğrulanır (linux-imza.mjs),
// notlar surum-notlari.mjs'in kuralıyla denetlenir; klasör sonunda silinir.
//
// Adlar desktop/package.json'daki artifactName'lerden çıkar, diller src/i18n/index.ts'ten; depo build.publish'ten. Sitenin
// adresleriyle tutarlılığını kurulum-dosyalari.test.mjs sınar.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { codePublicKeys, parseChannel, verifyChannel } from './linux-imza.mjs';
import { checkReleaseNotes, fileName as notesFileName, parseLocales } from './surum-notlari.mjs';

const DESKTOP_PACKAGE = fileURLToPath(new URL('../../desktop/package.json', import.meta.url));
const LOCALES_SOURCE = fileURLToPath(new URL('../../src/i18n/index.ts', import.meta.url));

/**
 * Kurulum dosyaları: electron-builder'ın yapılandırmadaki yeri ve ${arch}'ın dosya adındaki yazımı (deb x64'ü amd64,
 * rpm x86_64 yazar). Mac'in zip'i güncellemenin dosyasıdır, siteden indirilmez: UPDATE_PACKAGES'ta.
 */
export const INSTALLERS = [
  { kind: 'mac', platform: 'Mac', section: 'mac', config: 'mac', target: 'dmg', arch: 'arm64', archName: 'arm64', ext: 'dmg' },
  { kind: 'windows', platform: 'Windows', section: 'win', config: 'nsis', target: 'nsis', arch: 'x64', archName: 'x64', ext: 'exe' },
  { kind: 'deb', platform: 'Linux (.deb)', section: 'linux', config: 'deb', target: 'deb', arch: 'x64', archName: 'amd64', ext: 'deb' },
  { kind: 'rpm', platform: 'Linux (.rpm)', section: 'linux', config: 'rpm', target: 'rpm', arch: 'x64', archName: 'x86_64', ext: 'rpm' },
];

/** Kurulum dosyası olmayan güncelleme paketleri: Mac'in zip'i DMG'yle aynı artifactName'i paylaşır. */
export const UPDATE_PACKAGES = [
  { kind: 'mac-zip', platform: 'Mac', section: 'mac', config: 'mac', target: 'zip', arch: 'arm64', archName: 'arm64', ext: 'zip' },
];

/** Platformların güncelleme listeleri (electron-builder'ın "latest" kanalı); Linux'unki imzalı (linux-imza.mjs). */
export const PLATFORM_LISTS = [
  { platform: 'Mac', name: 'latest-mac.yml' },
  { platform: 'Windows', name: 'latest.yml' },
  { platform: 'Linux', name: 'latest-linux.yml', signature: 'latest-linux.yml.sig' },
];

/** Güncelleme listeleri: Windows `latest.yml`, Mac `latest-mac.yml`, Linux `latest-linux.yml` (electron-builder). */
export const UPDATE_LIST = /^latest(-mac|-linux)?\.yml$/;

/** electron-builder'ın blockmap yazdığı paketler: güncelleme bunlarda ayrık indirir (NSIS'in exe'si, Mac'in zip'i). */
const BLOCKMAP_EXTENSIONS = ['zip', 'exe'];

/** Listenin anabileceği dosya adı: sürümün düz dosyası (adres, klasör ya da glob değil). */
const SAFE_NAME = /^[0-9A-Za-z._-]+$/;

export function needsBlockmap(name) {
  return BLOCKMAP_EXTENSIONS.includes(path.extname(name).slice(1));
}

/** Yapılandırmadaki artifactName'den dosya adı; adda sürüm ya da tanınmayan değişken varsa hata. */
function artifactName(pkg, entry) {
  const template = pkg.build?.[entry.config]?.artifactName;
  if (typeof template !== 'string') throw new Error(`build.${entry.config}.artifactName yok.`);
  const name = template.replace('${arch}', entry.archName).replace('${ext}', entry.ext);
  if (name.includes('${')) {
    throw new Error(`build.${entry.config}.artifactName sabit değil (${template}): sitenin latest/download adresi tutmaz.`);
  }
  return name;
}

/** Paketin yapılandırmasından her kurulum dosyasının adı; adda sürüm ya da tanınmayan değişken varsa hata. */
export function installerNames(pkg) {
  return INSTALLERS.map((installer) => ({ kind: installer.kind, platform: installer.platform, name: artifactName(pkg, installer) }));
}

/**
 * Sürümün dosya düzeni: kurulum dosyaları, güncelleme paketleri, listeler ve dil başına not dosyaları (`locales`:
 * src/i18n/index.ts › LOCALES, surum-notlari.mjs › parseLocales).
 */
export function releaseLayout(pkg, locales) {
  return {
    installers: installerNames(pkg),
    updates: UPDATE_PACKAGES.map((entry) => ({ kind: entry.kind, platform: entry.platform, name: artifactName(pkg, entry) })),
    lists: PLATFORM_LISTS,
    notes: locales.map(notesFileName),
  };
}

const PLATFORM_OF_INSTALLER = (installer) => installer.platform.replace(/ \(.*\)$/, '');

/**
 * Sürümde bulunması gereken dosyalar (`{ name, platform, missing }`; `missing`: dosya yoksa ne olur, ne yapılır).
 * Tam sürümde hepsi; kısmi sürümde (`partial`) dört kurulum dosyası, sürümde bulunan listelerin (`lists`: adları) imzası
 * ve liste varsa not dosyaları. Listelerin andığı dosyalar listeden çıkar (listReferences).
 */
export function requiredFiles(layout, { partial = false, lists = [] } = {}) {
  const required = [];
  const build = 'derlemenin çıktısından yükle (7.11 › Yayın adımları 5).';
  for (const installer of layout.installers) {
    required.push({
      name: installer.name,
      platform: installer.platform,
      missing: partial
        ? 'Bu sürümde derlenmediyse önceki sürümden taşınır (komutlar aşağıda).'
        : `Sitenin indirme düğmesi kırılır: ${build}`,
    });
  }
  if (!partial) {
    const packages = [...layout.updates, ...layout.installers];
    for (const entry of layout.updates) {
      required.push({ name: entry.name, platform: entry.platform, missing: `${entry.platform} güncellemesi düşer: ${build}` });
    }
    for (const entry of packages.filter((item) => needsBlockmap(item.name))) {
      const platform = PLATFORM_OF_INSTALLER(entry);
      required.push({ name: `${entry.name}.blockmap`, platform, missing: `${platform} güncellemesi düşer: ${build}` });
    }
  }
  const present = new Set(lists);
  for (const list of layout.lists) {
    if (!partial) {
      required.push({ name: list.name, platform: list.platform, missing: `${list.platform} kullanıcıları bu sürümü görmez, eski sürümde kalır: ${build}` });
    }
    if (list.signature && (!partial || present.has(list.name))) {
      required.push({
        name: list.signature,
        platform: list.platform,
        missing: `${list.platform} kullanıcıları "imza doğrulanamadı" görür: node scripts/yayin/linux-imza.mjs imzala <klasör>/${list.name} ile yaz, yükle.`,
      });
    }
  }
  if (!partial || present.size > 0) {
    for (const name of layout.notes) {
      required.push({ name, platform: 'notlar', missing: `Güncelleme şeridi özetsiz çıkar: desktop/${name}'yi yükle (önce node scripts/yayin/surum-notlari.mjs denetle).` });
    }
  }
  return required;
}

/**
 * Listenin andığı dosyalar (`info`: ayrıştırılmış liste, linux-imza.mjs › parseChannel): `files` girdileri ve `path`,
 * blockmap bekleyenlerin (zip, exe) blockmap'i de. `required`: requiredFiles'ın biçiminde; `problems`: listenin kendi sorunları.
 */
export function listReferences({ name, info }, platform = name) {
  const urls = [];
  for (const entry of Array.isArray(info?.files) ? info.files : []) urls.push(String(entry?.url ?? ''));
  if (typeof info?.path === 'string') urls.push(info.path);
  const problems = [];
  if (urls.length === 0) problems.push(`${name} dosya anmıyor: derlemenin çıktısındaki listeyi --clobber ile yeniden yükle.`);
  const required = [];
  for (const url of [...new Set(urls)]) {
    if (!SAFE_NAME.test(url)) {
      problems.push(`${name} geçersiz bir dosya adı anıyor (${url}): derlemenin çıktısındaki listeyi --clobber ile yeniden yükle.`);
      continue;
    }
    required.push({ name: url, platform, missing: `${name} bu dosyayı anıyor, güncelleme indiremez: listeyle aynı derlemenin çıktısından yükle.` });
    if (needsBlockmap(url)) {
      required.push({ name: `${url}.blockmap`, platform, missing: `${url}'in blockmap'i; güncelleme bunu ister: listeyle aynı derlemenin çıktısından yükle.` });
    }
  }
  return { required, problems };
}

/** İki gerekli dosya listesini adına göre birleştirir; önce gelenin iletisi kalır. */
export function mergeRequired(...lists) {
  const byName = new Map();
  for (const entry of lists.flat()) if (!byName.has(entry.name)) byName.set(entry.name, entry);
  return [...byName.values()];
}

/**
 * Sürümün dosyalarındaki sorunlar (`gh release view --json assets`'in `assets`'i; boşsa gerekenlerin hepsi var): her gerekli
 * dosya yüklenmiş ve boş olmamalı. Eksik olanın adı ve ne yapılacağı yazılır.
 */
export function releaseAssetProblems(assets, required) {
  const byName = new Map(assets.map((asset) => [asset.name, asset]));
  const problems = [];
  for (const entry of required) {
    const asset = byName.get(entry.name);
    if (!asset) {
      problems.push(`${entry.name} yok (${entry.platform}). ${entry.missing ?? 'Bu sürümde derlenmediyse önceki sürümden taşınır.'}`);
    } else if ((asset.state && asset.state !== 'uploaded') || !(asset.size > 0)) {
      problems.push(`${entry.name} yüklenmesi bitmemiş ya da boş (${entry.platform}): --clobber ile yeniden yükle.`);
    }
  }
  return problems;
}

/**
 * Sürümdeki güncelleme listelerinin söylediği sürüm etiketle aynı mı (`lists`: `{ name, text }`). Kurulum dosyalarının adında
 * sürüm olmadığı için yarım kalan bir derlemenin klasörde kalan eski dosyası adından anlaşılmaz; eski dosya eski listesiyle
 * yüklenirse sha512 karşılaştırması da tutar. Listedeki `version` ise eski kalır. Kısmi sürümde derlenmeyen platformun listesi
 * sürüme taşınmaz (7.11), yani sürümdeki her liste bu sürümü söylemeli.
 */
export function updateListProblems(lists, tag) {
  const want = tag.replace(/^v/, '');
  const problems = [];
  for (const { name, text } of lists) {
    const version = /^version:\s*['"]?([^'"\s]+)['"]?\s*$/m.exec(text)?.[1];
    if (!version) problems.push(`${name} sürüm söylemiyor.`);
    else if (version !== want) problems.push(`${name} ${version} sürümünü söylüyor, etiket ${tag}: derleme yarıda kalmış ya da eski dosya yüklenmiş olabilir.`);
  }
  return problems;
}

/** Listenin sha512'leri (electron-builder'ın biçimi: base64): `files` girdileri ve varsa `path` ile üstteki `sha512`. */
export function listedDigests({ name, info }) {
  const entries = [];
  for (const entry of Array.isArray(info?.files) ? info.files : []) {
    entries.push({ list: name, name: String(entry?.url ?? ''), sha512: entry?.sha512 });
  }
  if (typeof info?.path === 'string' && info.sha512 !== undefined) entries.push({ list: name, name: info.path, sha512: info.sha512 });
  const unique = new Map();
  for (const entry of entries) {
    const key = `${entry.name}\n${entry.sha512}`;
    if (SAFE_NAME.test(entry.name) && !unique.has(key)) unique.set(key, entry);
  }
  return [...unique.values()];
}

/** Dosyanın sha512'si, electron-builder'ın listeye yazdığı biçimde (base64). */
export function sha512Of(bytes) {
  return createHash('sha512').update(bytes).digest('base64');
}

/** Listelerin sha512'leri indirilen dosyalarınkiyle (`actual`: ad → sha512Of) aynı mı. */
export function digestProblems(expected, actual) {
  const problems = [];
  for (const entry of expected) {
    const digest = actual.get(entry.name);
    if (digest === undefined) {
      problems.push(`${entry.name} indirilemedi, sha512'si ${entry.list}'dekiyle karşılaştırılamadı.`);
    } else if (typeof entry.sha512 !== 'string' || entry.sha512 === '') {
      problems.push(`${entry.list} ${entry.name} için sha512 söylemiyor: derlemenin çıktısındaki listeyi --clobber ile yeniden yükle.`);
    } else if (digest !== entry.sha512) {
      problems.push(`${entry.name}'in sha512'si ${entry.list}'dekiyle tutmuyor: dosya ve liste aynı derlemeden değil, güncelleme reddedilir. Aynı derlemenin ikisini de --clobber ile yeniden yükle${entry.list.includes('linux') ? ' (Linux listesi değişirse yeniden imzalanır)' : ''}.`);
    }
  }
  return problems;
}

/** `owner/repo`: desktop/package.json › build.publish (güncellemenin de deposu, 7.11). */
export function repositoryOf(pkg) {
  const { owner, repo } = pkg.build?.publish ?? {};
  return `${owner}/${repo}`;
}

function fail(message) {
  console.error(`DUR: ${message}`);
  process.exit(1);
}

function gh(args) {
  try {
    return execFileSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });
  } catch (error) {
    throw new Error(String(error.stderr || error.message).trim());
  }
}

function download(tag, names, dir, repository) {
  if (names.length === 0) return;
  gh(['release', 'download', tag, ...names.flatMap((name) => ['-p', name]), '-D', dir, '-R', repository]);
}

function check(tag, { partial, skipDownload }) {
  const pkg = JSON.parse(readFileSync(DESKTOP_PACKAGE, 'utf8'));
  const repository = repositoryOf(pkg);
  const locales = parseLocales(readFileSync(LOCALES_SOURCE, 'utf8'));
  const layout = releaseLayout(pkg, locales);
  let assets;
  try {
    assets = JSON.parse(gh(['release', 'view', tag, '--json', 'assets', '-R', repository])).assets ?? [];
  } catch (error) {
    fail(`${tag} okunamadı (${error.message}). Sürüm yoksa önce taslağı oluştur (7.11 › Yayın adımları 5).`);
  }
  const assetNames = new Set(assets.map((asset) => asset.name));
  const listNames = assets.map((asset) => asset.name).filter((name) => UPDATE_LIST.test(name));
  const problems = [];
  const done = [];
  let required = [];
  const dir = mkdtempSync(path.join(os.tmpdir(), 'codeyzer-yayin-'));
  try {
    download(tag, listNames, dir, repository);
    const lists = listNames.map((name) => ({ name, text: readFileSync(path.join(dir, name), 'utf8') }));
    problems.push(...updateListProblems(lists, tag));
    const parsed = [];
    for (const list of lists) {
      try {
        parsed.push({ name: list.name, info: parseChannel(list.text, list.name) });
      } catch {
        problems.push(`${list.name} okunamıyor: derlemenin çıktısındaki listeyi --clobber ile yeniden yükle.`);
      }
    }
    const references = parsed.map((list) => listReferences(list, layout.lists.find((entry) => entry.name === list.name)?.platform ?? list.name));
    for (const reference of references) problems.push(...reference.problems);
    required = mergeRequired(requiredFiles(layout, { partial, lists: listNames }), ...references.map((reference) => reference.required));
    problems.push(...releaseAssetProblems(assets, required));
    if (skipDownload) {
      done.push('indirerek denetim atlandı (--indirmeden)');
    } else if (problems.length > 0) {
      problems.push('İndirerek denetim (sha512, imza, notlar) yapılmadı: önce yukarıdakiler düzeltilir.');
    } else {
      const expected = parsed.flatMap(listedDigests);
      const signatures = layout.lists.filter((list) => list.signature && assetNames.has(list.name) && assetNames.has(list.signature));
      const notes = layout.notes.filter((name) => assetNames.has(name));
      download(tag, [...new Set([...expected.map((entry) => entry.name), ...signatures.map((list) => list.signature), ...notes])], dir, repository);
      const actual = new Map();
      for (const name of new Set(expected.map((entry) => entry.name))) {
        const file = path.join(dir, name);
        if (existsSync(file)) actual.set(name, sha512Of(readFileSync(file)));
      }
      problems.push(...digestProblems(expected, actual));
      if (expected.length > 0) done.push(`listelerin andığı ${actual.size} dosyanın sha512'si tutuyor`);
      for (const list of signatures) {
        const keys = codePublicKeys();
        if (keys.length === 0) problems.push('desktop/src/linux/updateKeys.ts içinde açık anahtar yok: imza doğrulanamaz.');
        else if (!verifyChannel(readFileSync(path.join(dir, list.name)), readFileSync(path.join(dir, list.signature), 'utf8'), keys)) {
          problems.push(`${list.signature} koddaki açık anahtarla doğrulanmıyor: ${list.platform} kullanıcıları "imza doğrulanamadı" görür. node scripts/yayin/linux-imza.mjs imzala <klasör>/${list.name} ile yeniden imzala, ${list.name}'yi ve ${list.signature}'i --clobber ile yükle.`);
        } else done.push(`${list.signature} doğrulandı`);
      }
      if (notes.length > 0) {
        const { problems: noteProblems } = checkReleaseNotes(dir, locales, tag.replace(/^v/, ''));
        problems.push(...noteProblems.map((problem) => `${problem} desktop/'taki notu düzelt (node scripts/yayin/surum-notlari.mjs denetle), --clobber ile yeniden yükle.`));
        if (noteProblems.length === 0) done.push(`notlar (${locales.join(', ')}) hazır`);
      }
    }
  } catch (error) {
    problems.push(`Denetim yarıda kaldı (${error.message}).`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }

  if (problems.length > 0) {
    let message = `${tag} yayımlanmaya hazır değil${partial ? ' (kısmi sürüm)' : ''}:\n  ${problems.join('\n  ')}`;
    const missing = required.filter((entry) => !assetNames.has(entry.name)).map((entry) => entry.name);
    const carry = partial ? layout.installers.filter((installer) => missing.includes(installer.name)) : [];
    if (carry.length > 0) {
      message += `\nTaşımak için:\n  ${carry.map((installer) => `gh release download v<önceki> -p ${installer.name} -R ${repository}`).join('\n  ')}`;
      message += `\n  gh release upload ${tag} ${carry.map((installer) => installer.name).join(' ')} -R ${repository}`;
    }
    const upload = missing.filter((name) => !carry.some((installer) => installer.name === name));
    if (upload.length > 0) {
      message += `\nYüklemek için (Mac'in dosyaları desktop/paket/'te, notlar desktop/'ta, Windows'unkiler ve Linux'unkiler Mac'e alındıkları klasörde):\n  gh release upload ${tag} ${upload.join(' ')} -R ${repository}`;
    }
    fail(message);
  }
  console.log(`${tag}: ${partial ? 'kısmi' : 'tam'} sürüm hazır: ${required.length} dosya var; listeler (${listNames.join(', ') || 'yok'}) bu sürümü söylüyor${done.length ? `; ${done.join('; ')}` : ''}.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const flags = args.filter((arg) => arg.startsWith('--'));
  const [command, tag] = args.filter((arg) => !arg.startsWith('--'));
  const usage = 'Komut: denetle vX.Y.Z [--kismi] [--indirmeden]';
  if (command !== 'denetle') fail(usage);
  if (!tag || !/^v\d+\.\d+\.\d+$/.test(tag)) fail(`Sürüm etiketi verilmedi (vX.Y.Z). ${usage}`);
  const unknown = flags.filter((flag) => flag !== '--kismi' && flag !== '--indirmeden');
  if (unknown.length > 0) fail(`Tanınmayan seçenek: ${unknown.join(' ')}. ${usage}`);
  check(tag, { partial: flags.includes('--kismi'), skipDownload: flags.includes('--indirmeden') });
}
