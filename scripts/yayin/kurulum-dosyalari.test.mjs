// @vitest-environment node
// Sürümün kurulum dosyaları (scripts/yayin/kurulum-dosyalari.mjs; MASAUSTU_UYGULAMASI.md 7.11, TANITIM_SITESI.md 12.2):
// saf işlevler düz girdiyle (paket yapılandırması, gh'nin JSON'u, ayrıştırılmış liste, dosya baytları); sözleşme gerçek
// dosyalarla: desktop/package.json'daki artifactName'ler, betiğin adları, dillerin not dosyaları ve sitenin dört adresi
// birbirini tutar.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  INSTALLERS,
  UPDATE_LIST,
  UPDATE_PACKAGES,
  digestProblems,
  installerNames,
  listReferences,
  listedDigests,
  mergeRequired,
  releaseAssetProblems,
  releaseLayout,
  repositoryOf,
  requiredFiles,
  sha512Of,
  updateListProblems,
} from './kurulum-dosyalari.mjs';
import { parseLocales } from './surum-notlari.mjs';

const ROOT = path.resolve(import.meta.dirname, '../..');
const readJson = (file) => JSON.parse(readFileSync(path.join(ROOT, file), 'utf8'));
const NAMES = ['Codeyzer-Pass-arm64.dmg', 'Codeyzer-Pass-Setup.exe', 'codeyzer-pass_amd64.deb', 'codeyzer-pass.x86_64.rpm'];
/** Tam sürümün dosyaları (7.11 › Yayın adımları 5). */
const FULL = [
  ...NAMES,
  'Codeyzer-Pass-arm64.zip',
  'Codeyzer-Pass-arm64.zip.blockmap',
  'Codeyzer-Pass-Setup.exe.blockmap',
  'latest-mac.yml',
  'latest.yml',
  'latest-linux.yml',
  'latest-linux.yml.sig',
  'release-notes.tr.md',
  'release-notes.en.md',
];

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

describe('gerekli dosyalar (tam ve kısmi sürüm)', () => {
  const pkg = config('Codeyzer-Pass-${arch}.${ext}', 'Codeyzer-Pass-Setup.${ext}', 'codeyzer-pass_${arch}.${ext}', 'codeyzer-pass.${arch}.${ext}');
  const layout = releaseLayout(pkg, ['tr', 'en']);
  const names = (entries) => entries.map((entry) => entry.name).sort();

  it('tam sürüm: kurulum dosyaları, zip, blockmap\'ler (zip, exe), üç liste, Linux\'un imzası, iki not', () => {
    const required = requiredFiles(layout);
    expect(names(required)).toEqual([...FULL].sort());
    // her eksik ne olacağını ve ne yapılacağını söyler
    expect(required.find((entry) => entry.name === 'latest-linux.yml.sig').missing).toMatch(/imza doğrulanamadı.*linux-imza\.mjs imzala/);
    expect(required.find((entry) => entry.name === 'latest.yml').missing).toMatch(/eski sürümde kalır/);
    expect(required.find((entry) => entry.name === 'release-notes.en.md').missing).toMatch(/özetsiz/);
  });

  it('kısmi sürüm: listesiz yalnız dört kurulum dosyası; Linux listesi varsa imzası ve notlar da', () => {
    expect(names(requiredFiles(layout, { partial: true }))).toEqual([...NAMES].sort());
    expect(requiredFiles(layout, { partial: true })[0].missing).toMatch(/önceki sürümden taşınır/);
    expect(names(requiredFiles(layout, { partial: true, lists: ['latest-linux.yml'] }))).toEqual(
      [...NAMES, 'latest-linux.yml.sig', 'release-notes.tr.md', 'release-notes.en.md'].sort(),
    );
    expect(names(requiredFiles(layout, { partial: true, lists: ['latest.yml'] }))).toEqual([...NAMES, 'release-notes.tr.md', 'release-notes.en.md'].sort());
  });

  it('eksik dosya adıyla ve ne yapılacağıyla: tam sürümde eksik liste ve imza yakalanır', () => {
    const assets = FULL.filter((name) => name !== 'latest-linux.yml.sig' && name !== 'latest-mac.yml').map((name) => ({ name, size: 10, state: 'uploaded' }));
    const problems = releaseAssetProblems(assets, requiredFiles(layout));
    expect(problems).toHaveLength(2);
    expect(problems.join('\n')).toMatch(/latest-mac\.yml yok \(Mac\)\. Mac kullanıcıları bu sürümü görmez/);
    expect(problems.join('\n')).toMatch(/latest-linux\.yml\.sig yok \(Linux\)\. Linux kullanıcıları "imza doğrulanamadı"/);
  });
});

describe('listenin andığı dosyalar ve blockmap\'leri', () => {
  const mac = { files: [{ url: 'Codeyzer-Pass-arm64.zip', sha512: 'a', size: 3 }], path: 'Codeyzer-Pass-arm64.zip', sha512: 'a', version: '4.0.1' };

  it('files ve path: zip\'in blockmap\'i de beklenir, aynı ad bir kez', () => {
    const { required, problems } = listReferences({ name: 'latest-mac.yml', info: mac }, 'Mac');
    expect(problems).toEqual([]);
    expect(required.map((entry) => entry.name)).toEqual(['Codeyzer-Pass-arm64.zip', 'Codeyzer-Pass-arm64.zip.blockmap']);
    expect(required[0]).toMatchObject({ platform: 'Mac', missing: expect.stringContaining('latest-mac.yml') });
  });

  it('exe\'nin blockmap\'i beklenir; deb\'in ve rpm\'in beklenmez', () => {
    expect(listReferences({ name: 'latest.yml', info: { files: [{ url: 'Codeyzer-Pass-Setup.exe' }] } }).required.map((entry) => entry.name)).toEqual([
      'Codeyzer-Pass-Setup.exe',
      'Codeyzer-Pass-Setup.exe.blockmap',
    ]);
    const linux = { files: [{ url: 'codeyzer-pass_amd64.deb' }, { url: 'codeyzer-pass.x86_64.rpm' }] };
    expect(listReferences({ name: 'latest-linux.yml', info: linux }).required.map((entry) => entry.name)).toEqual(['codeyzer-pass_amd64.deb', 'codeyzer-pass.x86_64.rpm']);
  });

  it('dosya anmayan ya da adres, klasör anan liste sorundur', () => {
    expect(listReferences({ name: 'latest.yml', info: { version: '4.0.1' } }).problems).toEqual([expect.stringMatching(/latest\.yml dosya anmıyor/)]);
    const bad = listReferences({ name: 'latest.yml', info: { files: [{ url: 'https://example.com/x.exe' }, { url: '../x.exe' }] } });
    expect(bad.problems).toHaveLength(2);
    expect(bad.required).toEqual([]);
  });

  it('listenin andığı ama eksik dosya sürümde yoksa yakalanır; düzendeki ileti önce gelir', () => {
    const layout = releaseLayout(config('Codeyzer-Pass-${arch}.${ext}', 'Codeyzer-Pass-Setup.${ext}', 'codeyzer-pass_${arch}.${ext}', 'codeyzer-pass.${arch}.${ext}'), ['tr', 'en']);
    const stale = { files: [{ url: 'Codeyzer-Pass-4.0.0-arm64.zip' }] };
    const required = mergeRequired(requiredFiles(layout, { partial: true, lists: ['latest-mac.yml'] }), listReferences({ name: 'latest-mac.yml', info: stale }, 'Mac').required);
    const assets = [...NAMES, 'latest-mac.yml', 'release-notes.tr.md', 'release-notes.en.md'].map((name) => ({ name, size: 1, state: 'uploaded' }));
    const problems = releaseAssetProblems(assets, required);
    expect(problems).toEqual([
      expect.stringMatching(/^Codeyzer-Pass-4\.0\.0-arm64\.zip yok \(Mac\)\. latest-mac\.yml bu dosyayı anıyor/),
      expect.stringMatching(/^Codeyzer-Pass-4\.0\.0-arm64\.zip\.blockmap yok \(Mac\)/),
    ]);
    const merged = mergeRequired([{ name: 'a', missing: 'ilk' }], [{ name: 'a', missing: 'ikinci' }, { name: 'b' }]);
    expect(merged).toEqual([{ name: 'a', missing: 'ilk' }, { name: 'b' }]);
  });
});

describe('sha512 karşılaştırması (electron-builder\'ın biçimi, base64)', () => {
  const zip = Buffer.from('zip baytları');
  const exe = Buffer.from('exe baytları');

  it('sha512Of base64 yazar', () => {
    expect(sha512Of(Buffer.from(''))).toBe('z4PhNX7vuL3xVChQ1m2AB9Yg5AULVxXcg/SpIdNs6c5H0NE8XYXysP+DGNKHfuwvY7kxvUdBeoGlODJ6+SfaPg==');
  });

  it('listenin sha512\'leri: files ve path, aynı ad ve özet bir kez', () => {
    const info = { files: [{ url: 'Codeyzer-Pass-arm64.zip', sha512: 's' }], path: 'Codeyzer-Pass-arm64.zip', sha512: 's' };
    expect(listedDigests({ name: 'latest-mac.yml', info })).toEqual([{ list: 'latest-mac.yml', name: 'Codeyzer-Pass-arm64.zip', sha512: 's' }]);
    // path'in özeti files'takinden farklıysa ikisi de denetlenir
    expect(listedDigests({ name: 'latest-mac.yml', info: { ...info, sha512: 't' } })).toHaveLength(2);
  });

  it('tutan özet sorun değil; tutmayan, eksik ve indirilemeyen adıyla yazılır', () => {
    const actual = new Map([
      ['Codeyzer-Pass-arm64.zip', sha512Of(zip)],
      ['codeyzer-pass_amd64.deb', sha512Of(Buffer.from('deb'))],
      ['Codeyzer-Pass-Setup.exe', sha512Of(exe)],
    ]);
    const expected = [
      { list: 'latest-mac.yml', name: 'Codeyzer-Pass-arm64.zip', sha512: sha512Of(zip) },
      { list: 'latest-linux.yml', name: 'codeyzer-pass_amd64.deb', sha512: sha512Of(Buffer.from('eski deb')) },
      { list: 'latest.yml', name: 'Codeyzer-Pass-Setup.exe' },
      { list: 'latest-linux.yml', name: 'codeyzer-pass.x86_64.rpm', sha512: 'x' },
    ];
    const problems = digestProblems(expected, actual);
    expect(problems).toHaveLength(3);
    expect(problems[0]).toMatch(/^codeyzer-pass_amd64\.deb'in sha512'si latest-linux\.yml'dekiyle tutmuyor.*yeniden imzalanır/);
    expect(problems[1]).toMatch(/latest\.yml Codeyzer-Pass-Setup\.exe için sha512 söylemiyor/);
    expect(problems[2]).toMatch(/codeyzer-pass\.x86_64\.rpm indirilemedi/);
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
    for (const installer of [...INSTALLERS, ...UPDATE_PACKAGES]) {
      const declared = pkg.build[installer.section].target.find((entry) => entry.target === installer.target);
      expect(declared?.arch, `${installer.section} › ${installer.target}`).toEqual([installer.arch]);
    }
  });

  it('tam sürümün dosyaları gerçek yapılandırmadan ve dillerden: Mac\'in zip\'i DMG\'nin kalıbından', () => {
    const locales = parseLocales(readFileSync(path.join(ROOT, 'src/i18n/index.ts'), 'utf8'));
    expect(locales).toEqual(['tr', 'en']);
    expect(requiredFiles(releaseLayout(pkg, locales)).map((entry) => entry.name).sort()).toEqual([...FULL].sort());
  });

  it('sitenin dört adresi: depo › releases/latest/download › kurulum dosyasının adı', () => {
    const latest = `https://github.com/${repositoryOf(pkg)}/releases/latest/download/`;
    expect(repositoryOf(pkg)).toBe('turbulence6th/codeyzer-pass');
    expect([links.desktopMac, links.desktopWindows, links.desktopLinuxDeb, links.desktopLinuxRpm]).toEqual(
      installerNames(pkg).map((installer) => `${latest}${installer.name}`),
    );
  });
});
