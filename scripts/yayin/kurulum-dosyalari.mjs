#!/usr/bin/env node
// Sürümün kurulum dosyaları (dokumanlar/MASAUSTU_UYGULAMASI.md 7.11 › Yayın adımları; TANITIM_SITESI.md 12.2). Kurulum
// dosyalarının adında sürüm yok (desktop/package.json › artifactName): tanıtım sitesinin bilgisayar düğmeleri en son
// sürümdeki dosyayı doğrudan indirir, https://github.com/<depo>/releases/latest/download/<ad>.
//
// latest/download yalnız en son sürüme bakar. Bir sürüm tek platformla çıkarsa öteki platformların düğmesi kırılırdı.
// Kural: her sürüm dört kurulum dosyasını da taşır; o sürümde derlenmeyen platformunki önceki sürümden aynı adla taşınır
// (gh release download v<önceki> -p <ad>, sonra gh release upload). Bu betik yayımlamadan önce dördünü denetler:
//
//   node scripts/yayin/kurulum-dosyalari.mjs denetle vX.Y.Z      sürümde (taslak da olur) dört kurulum dosyası var mı,
//                                                               sürümdeki her güncelleme listesi (latest*.yml) bu sürümü mü söylüyor
//
// Adlar desktop/package.json'daki artifactName'lerden çıkar; depo build.publish'ten. Sitenin adresleriyle tutarlılığını
// kurulum-dosyalari.test.mjs sınar.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DESKTOP_PACKAGE = fileURLToPath(new URL('../../desktop/package.json', import.meta.url));

/**
 * Kurulum dosyaları: electron-builder'ın yapılandırmadaki yeri ve ${arch}'ın dosya adındaki yazımı (deb x64'ü amd64,
 * rpm x86_64 yazar). Mac'in zip'i güncellemenin dosyasıdır, siteden indirilmez: burada yok.
 */
export const INSTALLERS = [
  { kind: 'mac', platform: 'Mac', section: 'mac', config: 'mac', target: 'dmg', arch: 'arm64', archName: 'arm64', ext: 'dmg' },
  { kind: 'windows', platform: 'Windows', section: 'win', config: 'nsis', target: 'nsis', arch: 'x64', archName: 'x64', ext: 'exe' },
  { kind: 'deb', platform: 'Linux (.deb)', section: 'linux', config: 'deb', target: 'deb', arch: 'x64', archName: 'amd64', ext: 'deb' },
  { kind: 'rpm', platform: 'Linux (.rpm)', section: 'linux', config: 'rpm', target: 'rpm', arch: 'x64', archName: 'x86_64', ext: 'rpm' },
];

/** Paketin yapılandırmasından her kurulum dosyasının adı; adda sürüm ya da tanınmayan değişken varsa hata. */
export function installerNames(pkg) {
  return INSTALLERS.map((installer) => {
    const template = pkg.build?.[installer.config]?.artifactName;
    if (typeof template !== 'string') throw new Error(`build.${installer.config}.artifactName yok.`);
    const name = template.replace('${arch}', installer.archName).replace('${ext}', installer.ext);
    if (name.includes('${')) {
      throw new Error(`build.${installer.config}.artifactName sabit değil (${template}): sitenin latest/download adresi tutmaz.`);
    }
    return { kind: installer.kind, platform: installer.platform, name };
  });
}

/**
 * Sürümün dosyalarındaki sorunlar (`gh release view --json assets`'in `assets`'i; boşsa sürüm sitenin düğmelerine
 * hazır): her kurulum dosyası yüklenmiş ve boş olmamalı. Eksik olanın adı yazılır.
 */
export function releaseAssetProblems(assets, installers) {
  const byName = new Map(assets.map((asset) => [asset.name, asset]));
  const problems = [];
  for (const installer of installers) {
    const asset = byName.get(installer.name);
    if (!asset) {
      problems.push(`${installer.name} yok (${installer.platform}). Bu sürümde derlenmediyse önceki sürümden taşınır.`);
    } else if ((asset.state && asset.state !== 'uploaded') || !(asset.size > 0)) {
      problems.push(`${installer.name} yüklenmesi bitmemiş ya da boş (${installer.platform}).`);
    }
  }
  return problems;
}

/** Güncelleme listeleri: Windows `latest.yml`, Mac `latest-mac.yml`, Linux `latest-linux.yml` (electron-builder). */
export const UPDATE_LIST = /^latest(-mac|-linux)?\.yml$/;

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

/** `owner/repo`: desktop/package.json › build.publish (güncellemenin de deposu, 7.11). */
export function repositoryOf(pkg) {
  const { owner, repo } = pkg.build?.publish ?? {};
  return `${owner}/${repo}`;
}

function fail(message) {
  console.error(`DUR: ${message}`);
  process.exit(1);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [command, tag] = process.argv.slice(2);
  if (command !== 'denetle') fail('Komut: denetle vX.Y.Z');
  if (!tag || !/^v\d+\.\d+\.\d+$/.test(tag)) fail('Sürüm etiketi verilmedi (vX.Y.Z).');
  const pkg = JSON.parse(readFileSync(DESKTOP_PACKAGE, 'utf8'));
  const repository = repositoryOf(pkg);
  const installers = installerNames(pkg);
  let assets;
  try {
    const out = execFileSync('gh', ['release', 'view', tag, '--json', 'assets', '-R', repository], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    assets = JSON.parse(out).assets ?? [];
  } catch (error) {
    fail(`${tag} okunamadı (${String(error.stderr ?? error.message).trim()}).`);
  }
  const lists = assets
    .filter((asset) => UPDATE_LIST.test(asset.name))
    .map((asset) => {
      try {
        const text = execFileSync('gh', ['release', 'download', tag, '-p', asset.name, '-O', '-', '-R', repository], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
        return { name: asset.name, text };
      } catch (error) {
        fail(`${asset.name} indirilemedi (${String(error.stderr ?? error.message).trim()}).`);
      }
    });
  const listProblems = updateListProblems(lists, tag);
  if (listProblems.length > 0) fail(`${tag}:\n  ${listProblems.join('\n  ')}`);
  const problems = releaseAssetProblems(assets, installers);
  if (problems.length > 0) {
    const missing = installers.filter((installer) => !assets.some((asset) => asset.name === installer.name));
    const carry = missing.map((installer) => `gh release download v<önceki> -p ${installer.name} -R ${repository}`);
    fail(`${tag} sitenin indirme düğmelerine hazır değil:\n  ${problems.join('\n  ')}${carry.length ? `\nTaşımak için:\n  ${carry.join('\n  ')}\n  gh release upload ${tag} ${missing.map((installer) => installer.name).join(' ')} -R ${repository}` : ''}`);
  }
  console.log(`${tag}: dört kurulum dosyası var: ${installers.map((installer) => installer.name).join(', ')}; güncelleme listeleri (${lists.map((list) => list.name).join(', ') || 'yok'}) bu sürümü söylüyor.`);
}
