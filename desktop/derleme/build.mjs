// Masaüstü uygulamasının yardımcı programlarını derleyip out/ altına koyar. Windows'ta Windows yardımcısı, Linux'ta Chrome
// köprüsü, bağlananın kimliğini okuyan yerel modül ve (yalnız paket için) süreçleri dökülemez yapan kütüphane, macOS'ta:
// - Codeyzer Pass Bridge (Chrome köprüsü): ortak Swift paketinin codeyzer-pass-host ürünü (apple/), `swift build` ile.
//   Burada imzalanır, pakette de (electron-builder ona dokunmaz: package.json › mac.signIgnore): imzasında başlatma kısıtı
//   var, üst süreci imzalı bir tarayıcı olmalı (baslatma-kisitlari.mjs).
// - Codeyzer Pass Sync.app (ağ ve iCloud): iCloud yetkisi imza profili istediği için kendi paketi olan bir uygulama; Xcode ile
//   arşivlenip Developer ID ile dışa aktarılır (mac/ag). Profili Xcode hesaptan kendisi alır. Dışa aktarılan imza başlatma
//   kısıtıyla yeniden atılır: üst süreci Developer ID'li Codeyzer Pass olmalı. Geliştirme derlemesi iCloud'un geliştirme
//   ortamıyla imzalanır, dışa aktarılmaz (aşağıda). İmzadan önce uygulamanın simgesi konur (simge.mjs).
// - Codeyzer Pass AutoFill.appex (Mac otomatik doldurma) ve ana uygulamanın profili (mac/doldurma): uzantı ve ana uygulama
//   otomatik doldurma yetkisi için profil ister. Xcode bunları bir kabuk uygulamayla (kimliği ana uygulamanınki) imzalar.
// - codeyzer-oneriler.node (mac/oneriler): otomatik doldurma önerilerini sisteme yazan, uygulama grubunun klasörünü
//   sistemden alan ve uzantının soketine bağlananın imzasını doğrulayan yerel modül; Electron ana süreci yükler (önerileri
//   sağlayıcının sahibi olan uygulama yazmalı). N-API ile derlenir, Electron sürümüne bağlı değildir.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bridgeParentConstraint, plist, syncParentConstraint } from './baslatma-kisitlari.mjs';
import { unregisterApps } from './kayit.mjs';
import { compileIconDocument, installAppIcon } from './simge.mjs';

const desktop = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(desktop, 'out');
// Geliştirme kipi (npm start ve dev; paket bu bayrak olmadan derlenir). macOS'ta: ağ yardımcısı kendisini başlatan sürecin
// imzasını kendisi denetlemez, başlatma kısıtı geliştirme Electron'unu da kabul eder (onun takım imzası yoktur,
// desktop/mac/ag/main.swift) ve iCloud'un geliştirme ortamını kullanır; Chrome köprüsü uçtan uca testin Chrome for Testing'ini
// de kabul eder. İkisi de takımın geliştirme sertifikasıyla imzalanır (inceleme bulguları H20, H23).
const development = process.argv.includes('--gelistirme');
const { ownInstallSigning } = createRequire(import.meta.url)('./windows-imza.cjs');

if (process.platform === 'win32') {
  // Windows yardımcısı (windows/: Windows Hello, C++/WinRT): Visual Studio'nun C++ araçlarıyla, statik CRT (ek kurulum
  // istemez)
  const vswhere = path.join(process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)', 'Microsoft Visual Studio', 'Installer', 'vswhere.exe');
  // prettier-ignore
  const vs = execFileSync(vswhere, ['-latest', '-products', '*', '-requires', 'Microsoft.VisualStudio.Component.VC.Tools.x86.x64', '-property', 'installationPath']).toString().trim();
  if (!vs) throw new Error("Visual Studio'nun C++ araçları bulunamadı.");
  const vcvars = path.join(vs, 'VC', 'Auxiliary', 'Build', 'vcvars64.bat');
  const target = path.join(out, 'yardimci');
  mkdirSync(target, { recursive: true });
  const source = path.join(desktop, 'windows', 'yardimci.cpp');
  // Geliştirme derlemesi (/DGELISTIRME) geliştirme imzasını (Codeyzer Test) ve uçtan uca testin Chrome for Testing'ini de
  // kabul eder (inceleme bulgusu H23); paket bu bayrak olmadan derlenir. Geliştiricinin kendi kurulumu için IV imzası
  // olmadan derlenen paket (CZ_GELISTIRME_EKLENTISI=1, CZ_WIN_SIGN yok; /DKENDI_KURULUMU) yalnız geliştirme imzasını da
  // kabul eder: köprü YubiKey'siz çalışır. Bu imza yalnız geliştirme sertifikasının köküne güvenen makinede doğrulanır.
  const ownInstall = ownInstallSigning(development, process.env);
  const defines = `${development ? '/DGELISTIRME ' : ''}${ownInstall ? '/DKENDI_KURULUMU ' : ''}`;
  const compile = `cl /nologo /std:c++20 /EHsc /O2 /MT /W4 /utf-8 /DUNICODE /D_UNICODE ${defines}"${source}" /Fe:"Codeyzer Pass Helper.exe" /link /SUBSYSTEM:WINDOWS /ENTRY:wmainCRTStartup windowsapp.lib user32.lib advapi32.lib ncrypt.lib bcrypt.lib ole32.lib oleaut32.lib iphlpapi.lib shell32.lib wintrust.lib crypt32.lib version.lib`;
  execFileSync('cmd.exe', ['/d', '/s', '/c', `"call "${vcvars}" >nul && ${compile}"`], { cwd: target, stdio: 'inherit', windowsVerbatimArguments: true });
  // Köprünün iki ucu yardımcının imzasını denetler: geliştirmede ve kendi kurulumunda geliştirme sertifikasıyla (Codeyzer
  // Test; anahtarı kullanıcının deposunda, PIN istemez) imzalanır. Dağıtılan pakette IV sertifikasıyla electron-builder'ın
  // imza adımı imzalar (derleme/windows-imza.cjs).
  if (development || ownInstall) signWindowsDevelopment(path.join(target, 'Codeyzer Pass Helper.exe'));
  if (ownInstall) console.log('Windows yardımcısı geliştirme imzasını da kabul eder (CZ_GELISTIRME_EKLENTISI=1, yalnız kendi kurulumun için).');
  process.exit(0);
}
if (process.platform === 'linux') {
  const target = path.join(out, 'linux');
  mkdirSync(target, { recursive: true });
  const hardening = ['-O2', '-Wall', '-Wextra', '-Werror', '-fstack-protector-strong', '-D_FORTIFY_SOURCE=2', '-Wl,-z,relro,-z,now'];
  // Chrome köprüsü (linux/kopru.c, CHROME_EKLENTISI.md 6.3): paket root'un setgid programı olarak kurar (package.json ›
  // deb/rpm, linux/after-install.tpl). Geliştirme derlemesi uçtan uca testin Chrome for Testing'ini de kabul eder.
  // prettier-ignore
  execFileSync('cc', [
    '-std=c11', ...hardening, '-fPIE', '-pie', '-pthread', ...(development ? ['-DGELISTIRME'] : []), '-o', path.join(target, 'kopru'),
    path.join(desktop, 'linux', 'kopru.c'),
  ], { stdio: 'inherit' });
  // Köprünün soketine bağlananın kimlik bilgisi (linux/kimlik.c; src/linux/bridgePeer.ts): N-API, Electron'a bağlı değil
  // prettier-ignore
  execFileSync('cc', [
    '-std=c11', ...hardening, '-fPIC', '-shared', '-I', createRequire(import.meta.url)('node-api-headers').include_dir, '-o',
    path.join(target, 'codeyzer-linux.node'), path.join(desktop, 'linux', 'kimlik.c'),
  ], { stdio: 'inherit' });
  // Süreçleri dökülemez yapan kütüphane (linux/dokulemez.c, MASAUSTU_LINUX.md 7.10): paket adımı (linux/linux-paket.mjs)
  // onu programın yanına koyar ve bağımlılıklarına ekler. Geliştirme çalıştırması kullanmaz, derlenmez.
  if (development) {
    console.log('Linux: süreçleri dökülemez yapan kütüphane yalnız pakette; atlandı.');
    process.exit(0);
  }
  // prettier-ignore
  execFileSync('cc', [
    '-std=c11', ...hardening, '-fPIC', '-shared', '-o', path.join(target, 'libcodeyzer-dokulemez.so'), path.join(desktop, 'linux', 'dokulemez.c'),
  ], { stdio: 'inherit' });
  process.exit(0);
}
if (process.platform !== 'darwin') {
  console.log('Yardımcı programlar sadece macOS, Windows ve Linux için derlenir; atlandı.');
  process.exit(0);
}
mkdirSync(out, { recursive: true });
// Başlatma kısıtları (H20, H23): imzaya gömülür, çekirdek üst süreci programı açmadan denetler
const constraints = path.join(out, 'kisitlar');
mkdirSync(constraints, { recursive: true });
const constraintFile = (name, value) => {
  const file = path.join(constraints, name);
  writeFileSync(file, plist(value));
  return file;
};
const bridgeConstraint = constraintFile('kopru-ust.plist', bridgeParentConstraint(development));
const syncConstraint = constraintFile('esitleme-ust.plist', syncParentConstraint(development));
// Geliştirmede zaman damgası istenmez (ağ ister, geliştirme imzası dağıtılmaz); pakette Developer ID imzası damgalı olmalı
const timestamp = development ? '--timestamp=none' : '--timestamp';

const swift = ['build', '-c', 'release', '--arch', 'arm64', '--package-path', path.resolve(desktop, '../apple'), ...(development ? ['-Xswiftc', '-DGELISTIRME'] : [])];
execFileSync('swift', [...swift, '--product', 'codeyzer-pass-host'], { stdio: 'inherit' });
const binPath = execFileSync('swift', [...swift, '--show-bin-path']).toString().trim();
const bridge = path.join(out, 'Codeyzer Pass Bridge');
copyFileSync(path.join(binPath, 'codeyzer-pass-host'), bridge);
// Uygulama köprü soketine bağlananın imzasını denetler (desktop/src/codeSignatures.ts › BRIDGE_IDENTIFIER): pakette
// Developer ID'yle, geliştirmede takımın Apple Development sertifikasıyla (yoksa Developer ID) imzalanır. İki kipte de
// burada: başlatma kısıtı yalnız bu dosyanın imzasına girer (electron-builder'ın ek imza argümanları bütün dosyalara gider)
const bridgeIdentity = development ? developmentIdentity() : distributionIdentity();
if (bridgeIdentity) {
  // prettier-ignore
  execFileSync('codesign', [
    '--force', '--sign', bridgeIdentity, '--identifier', 'Codeyzer Pass Bridge', '--options', 'runtime', timestamp,
    '--enforce-constraint-validity', '--launch-constraint-parent', bridgeConstraint, bridge,
  ], { stdio: 'inherit' });
} else if (development) {
  console.warn('Chrome köprüsü imzalanamadı (takımın imza sertifikası yok): geliştirme uygulaması köprüyü kabul etmez.');
} else {
  throw new Error('Chrome köprüsü imzalanamadı: paket için takımın Developer ID sertifikası gerekir.');
}

const napiHeaders = createRequire(import.meta.url)('node-api-headers').include_dir;
// prettier-ignore
execFileSync('xcrun', [
  'clang++', '-std=c++17', '-fobjc-arc', '-Wall', '-Wextra', '-bundle', '-undefined', 'dynamic_lookup', '-arch', 'arm64',
  '-mmacosx-version-min=13.0', '-I', napiHeaders, '-framework', 'AppKit', '-framework', 'Foundation', '-framework', 'AuthenticationServices',
  '-framework', 'LocalAuthentication', '-framework', 'Security', path.join(desktop, 'mac', 'oneriler', 'oneriler.mm'), '-o',
  path.join(out, 'codeyzer-oneriler.node'),
], { stdio: 'inherit' });

const ag = path.join(desktop, 'mac', 'ag');
const archive = path.join(out, 'ag-arsiv', 'Codeyzer Pass Sync.xcarchive');
const exported = path.join(out, 'ag-disa');
rmSync(path.join(out, 'ag-arsiv'), { recursive: true, force: true });
rmSync(exported, { recursive: true, force: true });
const xcodebuild = (args) => execFileSync('xcodebuild', [...args, '-allowProvisioningUpdates', '-quiet'], { stdio: 'inherit' });
// Geliştirme derlemesi iCloud'un geliştirme ortamıyla (ve bildirimlerin geliştirme ortamıyla) imzalanır (inceleme bulgusu H20;
// mac/ag/CodeyzerPassAg.gelistirme.entitlements): kutuları gerçek cihazlarınkinden (üretim ortamı) ayrıdır, geliştirme
// masaüstü telefonla yalnız aynı ağda eşitlenir. Kısıtı geliştirme Electron'unu kimliğiyle kabul eden bu yardımcıyı başlatan
// bir program gerçek kutulara ulaşamaz. Geliştirme ortamını yalnız geliştirme profili verir (Developer ID profili yalnız
// üretimi): arşiv, Xcode'un takımın Apple Development sertifikası ve "Mac Team Provisioning Profile" ile imzaladığı haliyle
// alınır, dışa aktarılmaz. Profil bu Mac'i taşımalıdır: Xcode -allowProvisioningUpdates ile kaydeder.
xcodebuild([
  '-project', path.join(ag, 'CodeyzerPassAg.xcodeproj'),
  '-scheme', 'CodeyzerPassAg',
  '-configuration', 'Release',
  '-derivedDataPath', path.join(out, 'ag-derleme'),
  '-archivePath', archive,
  ...(development ? ['SWIFT_ACTIVE_COMPILATION_CONDITIONS=$(inherited) GELISTIRME', 'CODE_SIGN_ENTITLEMENTS=CodeyzerPassAg.gelistirme.entitlements'] : []),
  'archive',
]);
// İmza paketin içinde: ditto bozmadan kopyalar
const syncApp = path.join(out, 'Codeyzer Pass Sync.app');
rmSync(syncApp, { recursive: true, force: true });
if (development) {
  execFileSync('ditto', [path.join(archive, 'Products', 'Applications', 'Codeyzer Pass Sync.app'), syncApp]);
} else {
  xcodebuild(['-exportArchive', '-archivePath', archive, '-exportPath', exported, '-exportOptionsPlist', path.join(ag, 'ExportOptions.plist')]);
  execFileSync('ditto', [path.join(exported, 'Codeyzer Pass Sync.app'), syncApp]);
}
// Simge (7.7): yardımcı Sistem Ayarları'nın Yerel Ağ ve Güvenlik Duvarı listelerinde ve izin pencerelerinde görünür;
// ana uygulamanın simgesini taşır (aynı Icon Composer belgesi, electron-builder'ın derleme yolu, tam .icns). Aşağıdaki imza
// kaynaklarla birlikte mühürler.
installAppIcon(syncApp, { assetCatalog: (await compileIconDocument()).assetCatalog });
// Başlatma kısıtı (H20): imza aynı sertifikayla yeniden atılır (pakette Developer ID, geliştirmede Xcode'un seçtiği ve
// profilde olan Apple Development); yetkiler (iCloud) ve gereksinim korunur, profil paketin içinde kalır
const syncIdentity = development ? signerOf(syncApp) : distributionIdentity();
if (!syncIdentity) {
  throw new Error(
    development
      ? 'Codeyzer Pass Sync imzalanamadı: Xcode\'un imzaladığı sertifika anahtar zincirinde yok.'
      : 'Codeyzer Pass Sync imzalanamadı: takımın Developer ID sertifikası yok.'
  );
}
// prettier-ignore
execFileSync('codesign', [
  '--force', '--sign', syncIdentity, '--options', 'runtime', timestamp, '--preserve-metadata=entitlements,requirements,flags',
  '--enforce-constraint-validity', '--launch-constraint-parent', syncConstraint, syncApp,
], { stdio: 'inherit' });

// Kabuk dağıtılmaz: uzantı Electron uygulamasının Contents/PlugIns klasörüne, profil onun embedded.provisionprofile'ına
// (electron-builder › mac.provisioningProfile) gider. Kabuk ve arşiv hemen silinir: aynı kimlikli ikinci bir uygulama ve
// uzantı sistemde kayıtlı kalmasın.
const doldurma = path.join(desktop, 'mac', 'doldurma');
const autofillWork = path.join(out, 'doldurma');
const autofillArchive = path.join(autofillWork, 'arsiv.xcarchive');
const autofillExport = path.join(autofillWork, 'disa');
rmSync(autofillWork, { recursive: true, force: true });
xcodebuild([
  '-project', path.join(doldurma, 'CodeyzerPassDoldurma.xcodeproj'),
  '-scheme', 'CodeyzerPassKabuk',
  '-configuration', 'Release',
  '-derivedDataPath', path.join(autofillWork, 'derleme'),
  '-archivePath', autofillArchive,
  'archive',
]);
xcodebuild(['-exportArchive', '-archivePath', autofillArchive, '-exportPath', autofillExport, '-exportOptionsPlist', path.join(doldurma, 'ExportOptions.plist')]);
const shell = path.join(autofillExport, 'Codeyzer Pass Shell.app', 'Contents');
rmSync(path.join(out, 'Codeyzer Pass AutoFill.appex'), { recursive: true, force: true });
execFileSync('ditto', [path.join(shell, 'PlugIns', 'Codeyzer Pass AutoFill.appex'), path.join(out, 'Codeyzer Pass AutoFill.appex')]);
copyFileSync(path.join(shell, 'embedded.provisionprofile'), path.join(out, 'CodeyzerPass.provisionprofile'));
// Kabuğun kaydı da silinir: kalsaydı macOS uzantıyı silinmiş kabuktan açmaya çalışabilirdi
unregisterApps(autofillWork);
rmSync(autofillWork, { recursive: true, force: true });

/** Anahtar zincirindeki kod imzalama kimlikleri. */
function signingIdentities() {
  const listed = execFileSync('security', ['find-identity', '-v', '-p', 'codesigning']).toString();
  return [...listed.matchAll(/^\s*\d+\)\s+([0-9A-F]{40})\s+"([^"]+)"/gm)].map(([, hash, name]) => ({ hash, name }));
}

/** Geliştirme imzası için kimlik: takımın Apple Development sertifikası, yoksa Developer ID; ikisi de yoksa undefined. */
function developmentIdentity() {
  const identities = signingIdentities();
  return (identities.find(({ name }) => name.startsWith('Apple Development:')) ?? identities.find(({ name }) => name.startsWith('Developer ID Application:')))?.hash;
}

/** Dağıtım imzası: takımın Developer ID sertifikası; yoksa undefined. */
function distributionIdentity() {
  return signingIdentities().find(({ name }) => name.startsWith('Developer ID Application:') && name.endsWith('(4JNG5348BY)'))?.hash;
}

/**
 * Paketi imzalayan sertifikanın anahtar zincirindeki kimliği (SHA-1), yoksa undefined. Geliştirme profili yalnız içindeki
 * sertifikalarla imzalanan paketi kabul eder: yeniden imza Xcode'un seçtiği sertifikayla atılır (anahtar zincirinde başka
 * takımın ya da profilde olmayan bir Apple Development sertifikası da olabilir).
 */
function signerOf(app) {
  const prefix = path.join(out, 'imzalayan-');
  try {
    execFileSync('codesign', ['-d', `--extract-certificates=${prefix}`, app], { stdio: 'ignore' });
    const hash = createHash('sha1').update(readFileSync(`${prefix}0`)).digest('hex').toUpperCase();
    return signingIdentities().find((identity) => identity.hash === hash)?.hash;
  } finally {
    for (let index = 0; index < 4; index++) rmSync(`${prefix}${index}`, { force: true });
  }
}

/**
 * Windows geliştirme imzası: kullanıcının deposundaki "CN=Codeyzer Test" sertifikasıyla (bu makinelerde güvenilen
 * köklerde). Sertifika yoksa uyarılır: imzasız yardımcı köprünün iki ucunda da reddedilir.
 */
function signWindowsDevelopment(file) {
  const script = [
    "$ErrorActionPreference = 'Stop'",
    "$cert = Get-ChildItem Cert:\\CurrentUser\\My -CodeSigningCert | Where-Object { $_.Subject -eq 'CN=Codeyzer Test' -and $_.HasPrivateKey } | Select-Object -First 1",
    "if (-not $cert) { Write-Output 'yok'; exit 0 }",
    `$null = Set-AuthenticodeSignature -FilePath '${file.replaceAll("'", "''")}' -Certificate $cert -HashAlgorithm SHA256`,
    // İmza atılamayınca da (anahtar açılmadı) Set-AuthenticodeSignature UnknownError döner: dosyanın kendi imzasına bakılır
    `$check = Get-AuthenticodeSignature -FilePath '${file.replaceAll("'", "''")}'`,
    "if ($check.Status -eq 'NotSigned') { Write-Output 'imzasiz' } else { Write-Output $check.Status }",
  ].join('; ');
  const status = execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', script]).toString().trim();
  if (status === 'imzasiz') {
    // Sertifikanın anahtarı açılmadı ("Depo veya nesne için belirtilen sağlayıcı yok"): 3 Aralık 2026'da Windows 11 yeniden
    // başlayıp giriş ekranında beklerken SSH'tan derlenince oldu; kullanıcı oturum açınca SSH'tan da imzalandı
    console.warn("Windows yardımcısı imzalanamadı: geliştirme sertifikasının anahtarı açılmadı (Windows'ta oturum açık değilken olur). Chrome köprüsü çalışmaz: oturum açıkken yeniden derle (MASAUSTU_WINDOWS.md 7.9 › Paket).");
  } else if (status === 'UnknownError') {
    // İmza atıldı ama zincir güvenilmeyen kökte bitiyor: sertifika makinenin güvenilen köklerinde değil
    console.warn('Windows yardımcısı geliştirme sertifikasıyla imzalandı ama sertifika bu makinede güvenilen köklerde değil: Chrome köprüsü çalışmaz. Bir kerelik kurulum: MASAUSTU_WINDOWS.md 7.9 › Paket.');
  } else if (status !== 'Valid') {
    console.warn(`Windows yardımcısı geliştirme imzasıyla imzalanamadı (${status}): Chrome köprüsü çalışmaz.`);
  }
}
