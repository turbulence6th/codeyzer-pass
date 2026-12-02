// @vitest-environment node
// Sürümün kurulum dosyaları (scripts/yayin/kurulum-dosyalari.mjs; MASAUSTU_UYGULAMASI.md 7.11, TANITIM_SITESI.md 12.2):
// saf işlevler düz girdiyle (paket yapılandırması, gh'nin JSON'u); sözleşme gerçek dosyalarla: desktop/package.json'daki
// artifactName'ler, betiğin adları ve sitenin dört adresi birbirini tutar.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { INSTALLERS, UPDATE_LIST, installerNames, releaseAssetProblems, repositoryOf, updateListProblems } from './kurulum-dosyalari.mjs';

const ROOT = path.resolve(import.meta.dirname, '../..');
const readJson = (file) => JSON.parse(readFileSync(path.join(ROOT, file), 'utf8'));
const NAMES = ['Codeyzer-Pass-arm64.dmg', 'Codeyzer-Pass-Setup.exe', 'codeyzer-pass_amd64.deb', 'codeyzer-pass.x86_64.rpm'];

/** Yalnız artifactName'leri taşıyan yapılandırma. */
const config = (mac, nsis, deb, rpm) => ({
  build: {
    publish: { provider: 'github', owner: 'sahip', repo: 'depo' },
    mac: { artifactName: mac },
    nsis: { artifactName: nsis },
    deb: { artifactName: deb },
    rpm: { artifactName: rpm },
  },
});

describe('kurulum dosyalarının adları', () => {
  it('artifactName kalıplarından: ${arch} deb\'de amd64, rpm\'de x86_64', () => {
    const pkg = config('Codeyzer-Pass-${arch}.${ext}', 'Codeyzer-Pass-Setup.${ext}', 'codeyzer-pass_${arch}.${ext}', 'codeyzer-pass.${arch}.${ext}');
    expect(installerNames(pkg).map((installer) => installer.name)).toEqual(NAMES);
    expect(repositoryOf(pkg)).toBe('sahip/depo');
  });

  it('adda sürüm kalırsa hata: latest/download adresi sürümden sürüme tutmazdı', () => {
    const pkg = config('Codeyzer-Pass-${version}-${arch}.${ext}', 'Codeyzer-Pass-Setup.${ext}', 'codeyzer-pass_${arch}.${ext}', 'codeyzer-pass.${arch}.${ext}');
    expect(() => installerNames(pkg)).toThrow(/build\.mac\.artifactName sabit değil/);
    expect(() => installerNames({ build: {} })).toThrow(/artifactName yok/);
  });
});

describe('sürümün denetimi (gh release view --json assets)', () => {
  const installers = NAMES.map((name, index) => ({ kind: INSTALLERS[index].kind, platform: INSTALLERS[index].platform, name }));
  const asset = (name, size = 100, state = 'uploaded') => ({ name, size, state });
  const full = [...NAMES.map((name) => asset(name)), asset('Codeyzer-Pass-arm64.zip'), asset('latest-mac.yml')];

  it('dört dosya yüklü: sorun yok', () => {
    expect(releaseAssetProblems(full, installers)).toEqual([]);
  });

  it('eksik dosya adıyla yazılır (kısmi sürüm: önceki sürümden taşınmamış)', () => {
    const partial = full.filter((entry) => entry.name !== 'Codeyzer-Pass-arm64.dmg' && entry.name !== 'codeyzer-pass.x86_64.rpm');
    const problems = releaseAssetProblems(partial, installers);
    expect(problems).toHaveLength(2);
    expect(problems[0]).toContain('Codeyzer-Pass-arm64.dmg');
    expect(problems[1]).toContain('codeyzer-pass.x86_64.rpm');
    expect(releaseAssetProblems([], installers)).toHaveLength(4);
  });

  it('boş ya da yüklenmesi bitmemiş dosya sorundur', () => {
    const empty = full.map((entry) => (entry.name === 'codeyzer-pass_amd64.deb' ? asset(entry.name, 0) : entry));
    expect(releaseAssetProblems(empty, installers)).toEqual([expect.stringContaining('codeyzer-pass_amd64.deb')]);
    const pending = full.map((entry) => (entry.name === 'Codeyzer-Pass-Setup.exe' ? asset(entry.name, 100, 'starter') : entry));
    expect(releaseAssetProblems(pending, installers)).toEqual([expect.stringContaining('Codeyzer-Pass-Setup.exe')]);
  });
});

describe('güncelleme listelerinin sürümü (yarım kalan derleme)', () => {
  const list = (name, version) => ({ name, text: `version: ${version}\nfiles:\n  - url: x\n    sha512: y\npath: x\n` });

  it('listeler etiketin sürümünü söylüyorsa sorun yok; electron-builder\'ın üç listesi tanınır', () => {
    expect(updateListProblems([list('latest.yml', '4.0.1'), list('latest-mac.yml', '4.0.1'), list('latest-linux.yml', "'4.0.1'")], 'v4.0.1')).toEqual([]);
    for (const name of ['latest.yml', 'latest-mac.yml', 'latest-linux.yml']) expect(UPDATE_LIST.test(name)).toBe(true);
    for (const name of ['latest-linux.yml.sig', 'Codeyzer-Pass-Setup.exe', 'latest-arm64.yml']) expect(UPDATE_LIST.test(name)).toBe(false);
  });

  it('eski sürümü söyleyen liste yakalanır: adlarda sürüm olmadığı için bayat dosya ancak böyle anlaşılır', () => {
    const problems = updateListProblems([list('latest.yml', '4.0.0'), list('latest-mac.yml', '4.0.1')], 'v4.0.1');
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/latest\.yml 4\.0\.0 sürümünü söylüyor, etiket v4\.0\.1/);
  });

  it('sürüm satırı olmayan liste sorundur; liste yoksa (kısmi sürümde taşınan platform) sorun yok', () => {
    expect(updateListProblems([{ name: 'latest-linux.yml', text: 'files: []\n' }], 'v4.0.1')).toEqual(['latest-linux.yml sürüm söylemiyor.']);
    expect(updateListProblems([], 'v4.0.1')).toEqual([]);
  });
});

describe('sözleşme: electron-builder, betik ve site', () => {
  const pkg = readJson('desktop/package.json');
  const links = readJson('site/pass.codeyzer.com/src/lib/downloadLinks.json');

  it('desktop/package.json\'daki adlar sürümsüz ve beklenen dört ad', () => {
    expect(installerNames(pkg).map((installer) => installer.name)).toEqual(NAMES);
    // Mac'in zip'i (güncelleme) DMG'yle aynı kalıptan: o da sürümsüz
    expect(pkg.build.mac.artifactName).not.toContain('${version}');
  });

  it('kalıptaki ${arch} yapılandırmadaki hedefin mimarisi', () => {
    for (const installer of INSTALLERS) {
      const declared = pkg.build[installer.section].target.find((entry) => entry.target === installer.target);
      expect(declared?.arch, `${installer.section} › ${installer.target}`).toEqual([installer.arch]);
    }
  });

  it('sitenin dört adresi: depo › releases/latest/download › kurulum dosyasının adı', () => {
    const latest = `https://github.com/${repositoryOf(pkg)}/releases/latest/download/`;
    expect(repositoryOf(pkg)).toBe('turbulence6th/codeyzer-pass');
    expect([links.desktopMac, links.desktopWindows, links.desktopLinuxDeb, links.desktopLinuxRpm]).toEqual(
      installerNames(pkg).map((installer) => `${latest}${installer.name}`),
    );
  });
});
