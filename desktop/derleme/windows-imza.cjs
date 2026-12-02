// @ts-check
// Windows kod imzası (paket; inceleme bulgusu H23): IV sertifikası (SSL.com, "Abdullah Oğuz Tanrıkulu"), anahtarı YubiKey'de
// (yuva 9A). Codeyzer Screen'in imza betiğinden (electron/scripts/winSign.cjs; ölçümler orada, Kasım 2026):
// - YubiKey'deki anahtarla her signtool süreci bir PIN ister; electron-builder her dosyayı ayrı süreçte imzalardı ve
//   extraResources'taki yardımcıyı (Codeyzer Pass Helper.exe) hiç imzalamazdı. Bu yüzden `sign` uygulama klasöründeki
//   dosyaları erteler, `afterSign` onları ve yardımcıyı tek süreçte imzalar (1 PIN); kurucu aşamasının dosyaları
//   (elevate.exe, kaldırıcı, kurucu) kendi anlarında imzalanır.
// - PIN penceresi masaüstü ister: SSH oturumunda imza düşer. İmzalayan makinede Yubico'nun minidriver'ı kurulu olmalı
//   (Windows'un yerleşik PIV sürücüsü RSA-3072 ile imzalayamıyor).
// - İmza yalnız CZ_WIN_SIGN=1'de. Kapalıyken paket imzasızdır ve Chrome köprüsü çalışmaz: köprünün iki ucu yardımcının IV
//   imzasını denetler (desktop/windows/yardimci.cpp). Geliştirme derlemesi geliştirme sertifikasıyla imzalanır (build.mjs).
// - Her imza turundan sonra imzacı ve zaman damgası imzanın kendisinden okunur: damgasız imza sertifika bitince
//   (2028-02-12) geçersizleşir.
// electron-builder bu modülü üç kancada kullanır (package.json › build): afterPack (derleme/paket-kancasi.mjs) uygulama
// klasörünü bildirir, win.signtoolOptions.sign dosya başına, afterSign paket bitince (kurucudan önce).
const path = require('node:path');
const fs = require('node:fs');
const { spawnSync } = require('node:child_process');

const CERT_SHA1 = '559cb1b4679ba9e3d024a190bc550876f88d4809'; // SSL.com IV, 2026-11-11 → 2028-02-12
const TIMESTAMP_URL = 'http://ts.ssl.com'; // RFC 3161: imza sertifika bitince de geçerli kalır
// Windows'un onay penceresi "Program adı"nı imzanın açıklamasından okur
const PRODUCT_NAME = 'Codeyzer Pass';
const PRODUCT_URL = 'https://pass.codeyzer.com/';
/** electron-builder'ın gezmediği, extraResources'la gelen bizim ikililerimiz (package.json › build.win.extraResources). */
const OUR_RESOURCE_BINARIES = ['resources/Codeyzer Pass Helper.exe'];

/** @param {Record<string, string | undefined>} env */
function isSigningEnabled(env) {
  return env.CZ_WIN_SIGN === '1';
}

/**
 * Geliştiricinin kendi kurulumu IV imzası olmadan mı derleniyor (CZ_GELISTIRME_EKLENTISI=1, CZ_WIN_SIGN yok): yardımcı
 * geliştirme sertifikasıyla (Codeyzer Test) imzalanır ve onu da kabul eder (build.mjs, yardimci.cpp › KENDI_KURULUMU),
 * Chrome köprüsü YubiKey'siz çalışır. IV imzalı paket dağıtılabilir, geliştirme imzasını tanımaz; geliştirme çalıştırması
 * zaten GELISTIRME ile derlenir.
 * @param {boolean} development @param {Record<string, string | undefined>} env
 */
function ownInstallSigning(development, env) {
  return !development && env.CZ_GELISTIRME_EKLENTISI === '1' && !isSigningEnabled(env);
}

/** @param {string[]} files */
function signtoolSignArgs(files) {
  return ['sign', '/sha1', CERT_SHA1, '/fd', 'sha256', '/tr', TIMESTAMP_URL, '/td', 'sha256', '/d', PRODUCT_NAME, '/du', PRODUCT_URL, ...files];
}

/** Yol klasörün içinde mi (Windows yolu, büyük küçük harf duyarsız). @param {string} dir @param {string} file */
function isInside(dir, file) {
  const relative = path.win32.relative(dir, file);
  return relative !== '' && !relative.startsWith('..') && !path.win32.isAbsolute(relative);
}

/**
 * Tek imza sürecine girecek dosyalar: ertelenenler ve bizim ikililerimiz, tekrarsız. İkili pakette yoksa durur: imzasız
 * yardımcıyla paket çıkmasın. @param {string} appOutDir @param {string[]} deferred @param {(file: string) => boolean} exists
 */
function batchFiles(appOutDir, deferred, exists) {
  /** @type {string[]} */
  const files = [];
  const seen = new Set();
  const add = (/** @type {string} */ file) => {
    if (seen.has(file.toLowerCase())) return;
    seen.add(file.toLowerCase());
    files.push(file);
  };
  deferred.forEach(add);
  for (const relative of OUR_RESOURCE_BINARIES) {
    const file = path.win32.join(appOutDir, ...relative.split('/'));
    if (!exists(file)) throw new Error(`windows-imza: imzalanacak ikili pakette yok: ${file} (OUR_RESOURCE_BINARIES)`);
    add(file);
  }
  return files;
}

/** Windows SDK'nın en yeni sürümündeki x64 signtool; yoksa PATH'teki. */
function findSigntool() {
  if (process.env.CZ_SIGNTOOL) return process.env.CZ_SIGNTOOL;
  const kits = path.win32.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Windows Kits', '10', 'bin');
  try {
    const versions = fs.readdirSync(kits).filter((name) => /^\d+(\.\d+){3}$/.test(name));
    versions.sort((a, b) => {
      const left = a.split('.').map(Number);
      const right = b.split('.').map(Number);
      for (let index = 0; index < 4; index++) if (left[index] !== right[index]) return (left[index] ?? 0) - (right[index] ?? 0);
      return 0;
    });
    const latest = versions.at(-1);
    if (latest) {
      const signtool = path.win32.join(kits, latest, 'x64', 'signtool.exe');
      if (fs.existsSync(signtool)) return signtool;
    }
  } catch {
    // SDK yok: PATH
  }
  return 'signtool.exe';
}

/**
 * Yayın ölçütü: imzacı IV sertifikası ve zaman damgası var.
 * @param {{ file: string, thumbprint: string | null, timestamped: boolean }[]} signatures
 */
function signatureProblems(signatures) {
  /** @type {string[]} */
  const problems = [];
  for (const signature of signatures) {
    const name = path.win32.basename(signature.file);
    if (!signature.thumbprint) problems.push(`${name}: imzasız`);
    else if (signature.thumbprint.toLowerCase() !== CERT_SHA1) problems.push(`${name}: imzacı ${signature.thumbprint}`);
    else if (!signature.timestamped) problems.push(`${name}: zaman damgası yok`);
  }
  return problems;
}

/**
 * Dosyaların imzacısı ve zaman damgası, tek PowerShell sürecinde. Yollar betiğe tek tırnaklı dizgi olarak gömülür:
 * boşluklu yol ("Codeyzer Pass.exe") argüman olarak bölünürdü. @param {string[]} files
 */
function readSignaturesPowerShell(files) {
  const quote = (/** @type {string} */ file) => `'${file.replace(/'/g, "''")}'`;
  const script =
    `$ErrorActionPreference='Stop'; foreach ($f in @(${files.map(quote).join(',')})) { ` +
    '$s = Get-AuthenticodeSignature -LiteralPath $f; ' +
    "if ($s.SignerCertificate) { $s.SignerCertificate.Thumbprint + ' ' + [int][bool]$s.TimeStamperCertificate } else { '-' } }";
  const result = spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', script], { encoding: 'utf8' });
  if (result.status !== 0) throw new Error(`windows-imza: imzalar okunamadı (powershell ${result.status}): ${(result.stderr || '').trim()}`);
  return (result.stdout || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      if (line === '-') return { thumbprint: null, timestamped: false };
      const [thumbprint, timestamped] = line.split(/\s+/);
      return { thumbprint: thumbprint || null, timestamped: timestamped === '1' };
    });
}

// Durum ve test kancaları: afterPack, sign ve afterSign aynı electron-builder sürecinde aynı modül örneğini kullanır
const state = { appOutDir: '', /** @type {string[]} */ deferred: [] };
/** @type {(args: string[]) => number} */
let runner = (args) => spawnSync(findSigntool(), args, { stdio: 'inherit' }).status ?? -1;
/** @type {(file: string) => boolean} */
let exists = (file) => fs.existsSync(file);
/** @type {Record<string, string | undefined>} */
let env = process.env;
let readSignatures = readSignaturesPowerShell;

/** afterPack (Windows): uygulama klasörü; içindeki dosyaların imzası ertelenir. @param {string} dir */
function rememberAppOutDir(dir) {
  state.appOutDir = dir;
  state.deferred = [];
}

/** @param {string[]} files */
function runSign(files) {
  const code = runner(signtoolSignArgs(files));
  if (code !== 0) {
    throw new Error(
      `windows-imza: signtool sign ${code} döndü (${files.length} dosya). YubiKey takılı mı, Yubico minidriver kurulu mu, PIN penceresi açıldı mı (SSH oturumunda açılmaz)?`,
    );
  }
  const signatures = readSignatures(files);
  if (signatures.length !== files.length) throw new Error(`windows-imza: imzalar okunamadı (${files.length} dosya, ${signatures.length} sonuç)`);
  const problems = signatureProblems(files.map((file, index) => ({ file, thumbprint: signatures[index]?.thumbprint ?? null, timestamped: Boolean(signatures[index]?.timestamped) })));
  if (problems.length > 0) throw new Error(`windows-imza: imza yayın ölçütünde değil (IV ve zaman damgası): ${problems.join('; ')}`);
}

/** electron-builder › win.signtoolOptions.sign: dosya başına. @param {{ path: string }} configuration */
async function sign(configuration) {
  if (!isSigningEnabled(env)) return;
  if (!state.appOutDir) throw new Error('windows-imza: uygulama klasörü bilinmiyor (afterPack rememberAppOutDir çağırmadı; her dosya ayrı PIN isterdi)');
  // Uygulama klasöründekiler afterSign'da tek süreçte (1 PIN)
  if (isInside(state.appOutDir, configuration.path)) {
    state.deferred.push(configuration.path);
    return;
  }
  // Kurucu aşaması (elevate.exe, kaldırıcı, kurucu): her biri kendi anında, 1'er PIN
  runSign([configuration.path]);
}

/** electron-builder › afterSign: paket bitti, kurucudan önce. @param {{ electronPlatformName: string, appOutDir: string }} context */
async function afterSign(context) {
  if (context.electronPlatformName !== 'win32' || !isSigningEnabled(env)) return;
  const files = batchFiles(context.appOutDir, state.deferred, exists);
  console.log(`  • windows-imza: ${files.length} dosya tek imza sürecinde (1 PIN): ${files.map((file) => path.win32.basename(file)).join(', ')}`);
  runSign(files);
  state.deferred = [];
}

/** Yalnız testler: signtool, dosya varlığı, ortam ve imza okuyucu yerine sahte. */
function __setTestHooks(/** @type {{ runner?: typeof runner, exists?: typeof exists, env?: typeof env, readSignatures?: typeof readSignatures }} */ hooks) {
  if (hooks.runner) runner = hooks.runner;
  if (hooks.exists) exists = hooks.exists;
  if (hooks.env) env = hooks.env;
  if (hooks.readSignatures) readSignatures = hooks.readSignatures;
}

module.exports = {
  CERT_SHA1,
  OUR_RESOURCE_BINARIES,
  isSigningEnabled,
  ownInstallSigning,
  signtoolSignArgs,
  batchFiles,
  signatureProblems,
  rememberAppOutDir,
  sign,
  afterSign,
  __setTestHooks,
};
