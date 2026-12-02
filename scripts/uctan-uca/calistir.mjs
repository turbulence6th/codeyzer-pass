#!/usr/bin/env node
// Uçtan uca testleri cihazlarda koşturur (TEST_STRATEJISI.md 9.6):
//
//   node scripts/uctan-uca/calistir.mjs [mac] [windows] [ubuntu] [iphone] [android] [--derlemeden] [--esitleme] [--yalniz-esitleme]
//
// Her makinede o makinenin testleri (Chrome eklentisi ve masaüstü). --esitleme: sonra cihazlar arası eşitleme; bu
// bilgisayar kasayı kurar, verilen uzak makinelerin uygulamaları (test kipinde, DevTools portları SSH'la tünelli) ve
// iPhone simülatörü (bu Mac'te; debug derleme, Web Denetçisi) katılır. iPhone'un makine başına testi yok, yalnız eşitlemede
// koşar. android: emülatör Windows makinesinde açılır (Android emülatörleri Mac'te çalıştırılmaz), uygulama ve yerel giriş
// uygulaması bu Mac'te derlenir; emülatör aynı ağdaki cihazları göremediği için eşitlemeye girmez. --yalniz-esitleme makine
// başına testleri atlar; --derlemeden derlemeleri (iPhone'unki ve APK'lar varsa) yeniden kullanır.
//
// Mac bu bilgisayardır. Uzak makineler SSH'la sürülür; adresleri depoya girmez, git dışındaki
// calisma/uctan-uca/makineler.json'da durur:
//   { "windows": { "ssh": "kullanici@adres", "depo": "Projeler/CodeyzerPassV4", "kabuk": "powershell", "avd": "cz-telefon" },
//     "ubuntu":  { "ssh": "kullanici@adres", "depo": "Projeler/CodeyzerPassV4", "kabuk": "bash" } }
// Her makinede: çalışma kopyası (kaydedilmemiş ve yeni dosyalar dahil) geçici bir git indeksiyle tek commit nesnesine
// paketlenir, bundle'la gönderilir ve orada ayrık (detached) açılır: buradaki indekse ve dallara, oradaki dallara
// dokunulmaz; orada kaydedilmemiş değişiklik varsa durur. Sonra bağımlılıklar, derleme, Chrome for Testing (yoksa
// indirilir) ve npm run test:uctan-uca. Sonuçlar ve ekran görüntüleri calisma/uctan-uca/<zaman>/<makine>/ altına, özet
// rapor.md'ye yazılır.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MACHINES_FILE = path.join(ROOT, 'calisma', 'uctan-uca', 'makineler.json');
/** Chrome for Testing'in sürümü: Mac'teki Playwright önbelleğindekiyle aynı (chromium-1208). */
const CHROME_VERSION = '145.0.7632.6';
const ALL = ['mac', 'windows', 'ubuntu', 'iphone', 'android'];
const SHORT = { mac: 'mac', windows: 'win', ubuntu: 'lnx', iphone: 'iph', android: 'and' };
/** SSH'la sürülen makineler (diğerleri bu Mac'te). */
const REMOTE = ['windows', 'ubuntu'];
/** Makine başına koşan test (eşitleme testi ayrı koşar: syncScenario). */
const MACHINE_TESTS = 'src/__tests__/uctan-uca/eklenti.test.ts';
// Windows'ta ayrıca köprü yardımcısının (inceleme bulgusu H23) ve bellek korumasının (7.9) gerçek programla testleri: makinedeki Node 22'de ML-KEM yok,
// birim testlerinin ön koşulu (src/__tests__/onkosul.ts) orada durdurur; uçtan uca yapılandırmada o ön koşul yok
const WINDOWS_TESTS = `${MACHINE_TESTS} src/__tests__/desktop/windowsBridgeHelper.test.ts src/__tests__/desktop/windowsMemoryGuardHelper.test.ts`;
/**
 * Linux'ta grafik oturumun ortamı, SSH'tan: oturumun değişkenleri systemd'nin kullanıcı ortamından alınır. XDG_SESSION_TYPE
 * olmadan Electron X sunucusu arar ve açılmaz; XDG_CURRENT_DESKTOP olmadan Chromium anahtarlığı (GNOME Keyring, KWallet)
 * seçmez, safeStorage sabit anahtara düşer ve kasa kurulmaz. DISPLAY alınmaz (SSH'ta X yetkisi yok; Electron Wayland'ı
 * kullanır). Anahtarlık kilitliyse (otomatik girişte açılmaz) masaüstü onu açtırmak için ekrana parola penceresi getirir ve
 * test takılır: koşu baştan durur.
 */
const LINUX_SESSION = `export XDG_RUNTIME_DIR=/run/user/$(id -u) DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/$(id -u)/bus
eval "$(systemctl --user show-environment | grep -E '^(XDG_CURRENT_DESKTOP|XDG_SESSION_TYPE|WAYLAND_DISPLAY|DESKTOP_SESSION)=' | sed 's/^/export /')"
test -n "$WAYLAND_DISPLAY" || { echo "Grafik oturum yok (Wayland): masaüstü açılamaz"; exit 1; }
test "$(busctl --user get-property org.freedesktop.secrets /org/freedesktop/secrets/aliases/default org.freedesktop.Secret.Collection Locked 2>/dev/null)" = 'b false' || { echo "Anahtarlık kilitli ya da yok: oturumda açılmalı (MASAUSTU_LINUX.md 7.10)"; exit 1; }`;

const args = process.argv.slice(2);
const targets = args.filter((arg) => !arg.startsWith('--'));
const build = !args.includes('--derlemeden');
const syncOnly = args.includes('--yalniz-esitleme');
const sync = syncOnly || args.includes('--esitleme');
for (const target of targets) if (!ALL.includes(target)) fail(`Bilinmeyen makine: ${target} (${ALL.join(', ')})`);
if (targets.length === 0) targets.push('mac');

const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
const RUN_DIR = path.join(ROOT, 'calisma', 'uctan-uca', stamp);
mkdirSync(RUN_DIR, { recursive: true });

function fail(message) {
  console.error(`\n✗ ${message}`);
  process.exit(2);
}

function step(title) {
  console.log(`\n▸ ${title}`);
}

/** Komutu çalıştırır, çıktısı ekrana akar; başarısızsa hata. */
function run(command, commandArgs, options = {}) {
  const result = spawnSync(command, commandArgs, { stdio: 'inherit', ...options });
  if (result.status !== 0) throw new Error(`${command} ${commandArgs.join(' ').slice(0, 120)} → çıkış ${result.status}`);
}

function machines() {
  if (!existsSync(MACHINES_FILE)) fail(`Uzak makineler tanımlı değil: ${path.relative(ROOT, MACHINES_FILE)} (biçim betiğin başında)`);
  return JSON.parse(readFileSync(MACHINES_FILE, 'utf8'));
}

const ssh = (host, command) => execFileSync('ssh', ['-o', 'BatchMode=yes', host, command], { encoding: 'utf8' }).trim();

/** Uzak makinede betik: PowerShell (Windows'ta SSH'ın kabuğu cmd.exe, iç içe tırnak bozulur) ya da bash. */
function remote(machine, script) {
  run('ssh', ['-o', 'BatchMode=yes', machine.ssh, upload(machine, script, 'adim')]);
}

/** Betiği uzak makinenin uctan-uca/ klasörüne yazar; çalıştıracak komutu döner. */
function upload(machine, script, name) {
  const powershell = machine.kabuk === 'powershell';
  const extension = powershell ? 'ps1' : 'sh';
  const local = path.join(os.tmpdir(), `uctan-uca-${name}.${extension}`);
  // PowerShell 5.1 BOM'suz betiği yerel kod sayfasıyla okur, çıktısı da öyle gelir: betik BOM'lu UTF-8, çıktı UTF-8 (yoksa
  // Türkçe harfler iki yönde bozulur)
  const header = powershell ? `﻿$ErrorActionPreference = 'Stop'\n$ProgressPreference = 'SilentlyContinue'\n[Console]::OutputEncoding = [System.Text.Encoding]::UTF8\n` : 'set -e\n';
  writeFileSync(local, `${header}${script}\n`);
  run('scp', ['-q', local, `${machine.ssh}:uctan-uca/${name}.${extension}`]);
  return powershell ? `powershell -NoProfile -ExecutionPolicy Bypass -File uctan-uca\\${name}.ps1` : `bash -l uctan-uca/${name}.sh`;
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

/**
 * Çalışma kopyasını tek commit nesnesine paketler (geçici indeks: buradaki indeks ve dallar değişmez) ve uzakta olan bir
 * commit'e göre bundle yapar. bases: uzaktaki HEAD ve dal; burada bulunan ilki taban olur, yoksa bütün geçmiş gider.
 */
function bundleWorkingCopy(bases) {
  const index = path.join(os.tmpdir(), `uctan-uca-indeks-${process.pid}`);
  const env = { ...process.env, GIT_INDEX_FILE: index };
  const git = (gitArgs, extra = {}) => String(execFileSync('git', gitArgs, { cwd: ROOT, encoding: 'utf8', ...extra }) ?? '').trim();
  try {
    git(['read-tree', 'HEAD'], { env });
    git(['add', '-A', '--', '.', ':!.claude'], { env });
    const tree = git(['write-tree'], { env });
    const commit = git(['commit-tree', tree, '-p', 'HEAD', '-m', 'uçtan uca test: çalışma kopyası'], {
      env: { ...process.env, GIT_AUTHOR_NAME: 'uctan-uca', GIT_AUTHOR_EMAIL: 'uctan-uca@localhost', GIT_COMMITTER_NAME: 'uctan-uca', GIT_COMMITTER_EMAIL: 'uctan-uca@localhost' },
    });
    const base = bases.find((hash) => hash && spawnSync('git', ['cat-file', '-e', `${hash}^{commit}`], { cwd: ROOT }).status === 0);
    const file = path.join(os.tmpdir(), `uctan-uca-${process.pid}.bundle`);
    git(['update-ref', 'refs/uctan-uca/kod', commit]);
    try {
      if (base && git(['rev-parse', `${base}^{tree}`]) === tree) return { file: undefined, commit: base };
      git(['bundle', 'create', file, 'refs/uctan-uca/kod', ...(base ? [`^${base}`] : [])], { stdio: 'ignore' });
    } finally {
      git(['update-ref', '-d', 'refs/uctan-uca/kod']);
    }
    return { file, commit };
  } finally {
    rmSync(index, { force: true });
  }
}

let builtLocally = false;

/** Mac'te arayüz, eklenti ve masaüstü; bir koşuda bir kez (makine testi ve eşitleme aynı derlemeyi kullanır). */
function buildLocal() {
  if (!build || builtLocally) return;
  step('Mac: derleme (arayüz, eklenti, masaüstü)');
  run('npm', ['run', 'build'], { cwd: ROOT });
  // --gelistirme: Mac'in ağ yardımcısı kendisini başlatanın imzasını denetler (inceleme bulgusu G10) ve takım imzası
  // olmayan geliştirme Electron'unu reddeder; geliştirme derlemesinde denetim kapalıdır (npm run desktop da böyle derler)
  run('npm', ['--prefix', 'desktop', 'run', 'build', '--', '--gelistirme'], { cwd: ROOT });
  builtLocally = true;
}

/**
 * iPhone simülatörünün debug derlemesi: dist/ Capacitor'la iOS projesine kopyalanır, Xcode simülatör için derler ve imzalar
 * (imzasız derlemede iCloud yetkisi olmaz, uygulama açılışta düşer). Çıktı git dışındaki calisma/'da; yolunu döner.
 */
function buildIphone() {
  const derived = path.join(ROOT, 'calisma', 'uctan-uca', 'ios-derleme');
  const app = path.join(derived, 'Build', 'Products', 'Debug-iphonesimulator', 'App.app');
  if (!build && existsSync(app)) return app;
  buildLocal();
  step('iPhone: derleme (simülatör, debug, imzalı)');
  run('npx', ['cap', 'sync', 'ios'], { cwd: ROOT });
  // prettier-ignore
  run('xcodebuild', ['-workspace', 'ios/App/App.xcworkspace', '-scheme', 'App', '-configuration', 'Debug', '-sdk', 'iphonesimulator', '-destination', 'generic/platform=iOS Simulator', '-derivedDataPath', derived, '-allowProvisioningUpdates', '-quiet', 'ARCHS=arm64', 'build'], { cwd: ROOT });
  return app;
}

/**
 * Android'in debug derlemeleri bu Mac'te: dist/ Capacitor'la Android projesine kopyalanır, uygulama ve yerel giriş
 * uygulaması (scripts/uctan-uca/deneme-giris, ana projenin Gradle sarmalayıcısıyla) derlenir. JDK 21 ister.
 */
function buildAndroid() {
  const app = path.join(ROOT, 'android', 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk');
  const fixture = path.join(ROOT, 'scripts', 'uctan-uca', 'deneme-giris', 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk');
  if (!build && existsSync(app) && existsSync(fixture)) return { app, fixture };
  buildLocal();
  step('Android: derleme (debug: uygulama ve yerel giriş uygulaması)');
  run('npx', ['cap', 'sync', 'android'], { cwd: ROOT });
  const env = {
    ...process.env,
    JAVA_HOME: execFileSync('/usr/libexec/java_home', ['-v', '21'], { encoding: 'utf8' }).trim(),
    ANDROID_HOME: process.env.ANDROID_HOME ?? path.join(os.homedir(), 'Library', 'Android', 'sdk'),
  };
  const gradlew = path.join(ROOT, 'android', 'gradlew');
  run('sh', [gradlew, '-q', '-p', path.join(ROOT, 'android'), 'assembleDebug'], { cwd: ROOT, env });
  run('sh', [gradlew, '-q', '-p', path.join(ROOT, 'scripts', 'uctan-uca', 'deneme-giris'), 'assembleDebug'], { cwd: ROOT, env });
  return { app, fixture };
}

/**
 * Android emülatörü Windows makinesinde: APK'lar gönderilir, tek SSH oturumunda (oturum bitince adb sunucusu da kapanır)
 * adb sunucusu ve emülatör temiz veriyle açılır, ikisi kurulur, uygulamanın dili Türkçe ve otomatik doldurma hizmeti
 * Codeyzer Pass olur, android.test.ts koşar; sonunda emülatör ve adb kapanır.
 */
function androidTests(out) {
  const machine = machines().windows ?? fail("Android emülatörü Windows makinesinde: makineler.json'da windows yok");
  const apks = buildAndroid();
  prepareRemote('windows', machine);
  step('android: emülatör ve testler (Windows)');
  run('ssh', ['-o', 'BatchMode=yes', machine.ssh, 'if not exist uctan-uca\\android mkdir uctan-uca\\android']);
  run('scp', ['-q', apks.app, `${machine.ssh}:uctan-uca/android/codeyzer-pass.apk`]);
  run('scp', ['-q', apks.fixture, `${machine.ssh}:uctan-uca/android/deneme-giris.apk`]);
  const remoteOut = `uctan-uca/cikti/${stamp}-android`;
  let passed = true;
  try {
    remote(
      machine,
      `$repo = Join-Path $env:USERPROFILE '${machine.depo.replaceAll('/', '\\')}'
$sdk = Join-Path $env:LOCALAPPDATA 'Android\\Sdk'
$adb = Join-Path $sdk 'platform-tools\\adb.exe'
$emulator = Join-Path $sdk 'emulator\\emulator.exe'
$serial = 'emulator-5560'
$work = Join-Path $env:USERPROFILE 'uctan-uca\\android'
$out = Join-Path $env:USERPROFILE '${remoteOut.replaceAll('/', '\\')}'
New-Item -ItemType Directory -Force $out | Out-Null
# adb cmd üzerinden: PowerShell hata akışını kayda çevirip durdurmasın; yollar boşluksuz
function Adb([string]$arguments) { cmd /c ($adb + ' -s ' + $serial + ' ' + $arguments + ' 2>&1') }
# Makinede çalışan adb sunucusu (Android Studio) varsa o kullanılır ve sonda kapatılmaz
$adbWasRunning = [bool](Get-Process -Name adb -ErrorAction SilentlyContinue)
# Sunucu çıktısı yakalanmadan başlar: yakalanan çağrının başlattığı sunucu o boruyu tutar ve çağrı dönmez
$server = Start-Process $adb -ArgumentList 'start-server' -NoNewWindow -PassThru; $server.WaitForExit()
$device = Start-Process $emulator -ArgumentList @('-avd', '${machine.avd ?? 'cz-telefon'}', '-no-window', '-no-audio', '-no-boot-anim', '-no-snapshot', '-wipe-data', '-memory', '4096', '-gpu', 'swiftshader_indirect', '-port', '5560') -PassThru -RedirectStandardOutput (Join-Path $work 'emulator.log') -RedirectStandardError (Join-Path $work 'emulator.err')
$code = 1
try {
  $booted = $false
  for ($i = 0; $i -lt 100 -and -not $booted; $i++) { Start-Sleep 3; $booted = [bool]((Adb 'shell getprop sys.boot_completed') -match '^1') }
  if (-not $booted) { throw 'Emülatör açılmadı' }
  "emülatör açıldı: Android " + (Adb 'shell getprop ro.build.version.release')
  # Açılıştan hemen sonra paket yöneticisi geç kalabiliyor
  Start-Sleep 10
  Adb ('install -r ' + (Join-Path $work 'codeyzer-pass.apk')) | Select-Object -Last 1
  Adb ('install -r ' + (Join-Path $work 'deneme-giris.apk')) | Select-Object -Last 1
  Adb 'shell cmd locale set-app-locales com.codeyzer.pass --locales tr-TR' | Out-Null
  Adb 'shell settings put secure autofill_service com.codeyzer.pass/.autofill.CodeyzerAutofillService' | Out-Null
  "otomatik doldurma: " + (Adb 'shell settings get secure autofill_service')
  Set-Location $repo
  $env:UCTAN_UCA_ANDROID = $serial; $env:ADB = $adb; $env:UCTAN_UCA_CIKTI = $out
  cmd /c "npx vitest run --config vitest.uctan-uca.config.mts src/__tests__/uctan-uca/android.test.ts --reporter=default --reporter=json --outputFile=$out\\sonuc.json 2>&1"
  $code = $LASTEXITCODE
} finally {
  Adb 'emu kill' | Out-Null
  Start-Sleep 5
  if (-not $device.HasExited) { Stop-Process -Id $device.Id -Force }
  if (-not $adbWasRunning) { cmd /c ($adb + ' kill-server 2>&1') | Out-Null }
}
exit $code`,
    );
  } catch {
    passed = false;
  }
  step('android: sonuçlar');
  spawnSync('scp', ['-q', '-r', `${machine.ssh}:${remoteOut}`, path.join(out, 'uzak')], { stdio: 'inherit' });
  return passed;
}

function localTests(name, out) {
  buildLocal();
  step('Mac: uçtan uca testler');
  const result = spawnSync('npx', ['vitest', 'run', '--config', 'vitest.uctan-uca.config.mts', MACHINE_TESTS, '--reporter=default', '--reporter=json', `--outputFile=${path.join(out, 'sonuc.json')}`], {
    cwd: ROOT,
    stdio: 'inherit',
    env: { ...process.env, UCTAN_UCA_AD: name, UCTAN_UCA_CIKTI: out },
  });
  return result.status === 0;
}

const prepared = new Set();

/**
 * Uzak makinede kod ve derleme: çalışma kopyası ayrık açılır, bağımlılıklar kurulur, arayüz ve masaüstü derlenir, Chrome
 * for Testing yoksa indirilir. Bir koşuda makine başına bir kez (makine testleri ve eşitleme aynı derlemeyi kullanır).
 */
function prepareRemote(target, machine) {
  if (prepared.has(target)) return;
  const powershell = machine.kabuk === 'powershell';
  step(`${target}: kod`);
  run('ssh', ['-o', 'BatchMode=yes', machine.ssh, powershell ? 'if not exist uctan-uca mkdir uctan-uca' : 'mkdir -p uctan-uca']);
  const repo = machine.depo;
  // Uzaktaki son commit'ler: burada da olan ilki bundle'ın tabanı (dal adı makineden makineye değişir)
  const heads = ssh(machine.ssh, `git -C ${powershell ? repo.replaceAll('/', '\\') : repo} log --format=%H -n 200`).split(/\s+/);
  const bundle = bundleWorkingCopy(heads);
  if (bundle.file) {
    run('scp', ['-q', bundle.file, `${machine.ssh}:uctan-uca/kod.bundle`]);
    rmSync(bundle.file, { force: true });
  }
  if (powershell) {
    remote(
      machine,
      `$repo = Join-Path $env:USERPROFILE '${repo.replaceAll('/', '\\')}'
if (git -C $repo status --porcelain) { throw "Uzaktaki depoda kaydedilmemiş değişiklik var: $repo" }
${bundle.file ? `git -C $repo fetch -q (Join-Path $env:USERPROFILE 'uctan-uca\\kod.bundle') refs/uctan-uca/kod; if ($LASTEXITCODE) { exit 1 }
git -C $repo checkout -q --detach FETCH_HEAD; if ($LASTEXITCODE) { exit 1 }` : `git -C $repo checkout -q --detach ${bundle.commit}`}
"kod: " + (git -C $repo log --oneline -1)`,
    );
  } else {
    remote(
      machine,
      `cd ~/${repo}
test -z "$(git status --porcelain)" || { echo "Uzaktaki depoda kaydedilmemiş değişiklik var: ~/${repo}"; exit 1; }
${bundle.file ? 'git fetch -q ~/uctan-uca/kod.bundle refs/uctan-uca/kod && git checkout -q --detach FETCH_HEAD' : `git checkout -q --detach ${bundle.commit}`}
echo "kod: $(git log --oneline -1)"`,
    );
  }
  if (build) {
    // npm ci: kilit dosyasına dokunmaz (Windows'taki npm 10, npm 11'in yazdığı libc alanlarını silerdi); kilit dosyası
    // değişmediyse kurulum tekrarlanmaz. Masaüstü kendi klasöründe kurulur: npm --prefix desktop install kökü masaüstüne
    // bağımlılık diye ekliyordu. Derleme izlenen bir dosyayı değiştirirse durur (bir sonraki koşu temiz depo ister).
    step(`${target}: bağımlılıklar ve derleme`);
    remote(
      machine,
      powershell
        ? `$repo = Join-Path $env:USERPROFILE '${repo.replaceAll('/', '\\')}'
foreach ($dir in @($repo, (Join-Path $repo 'desktop'))) {
  $mark = Join-Path $env:USERPROFILE ('uctan-uca\\kurulum-' + (Split-Path $dir -Leaf) + '.sha')
  $hash = (Get-FileHash (Join-Path $dir 'package-lock.json')).Hash
  if (-not (Test-Path (Join-Path $dir 'node_modules')) -or -not (Test-Path $mark) -or ((Get-Content $mark) -ne $hash)) {
    "> npm ci ($dir)"; Set-Location $dir; cmd /c "npm ci --no-audit --no-fund 2>&1" | Select-Object -Last 2; if ($LASTEXITCODE) { throw "npm ci başarısız: $dir" }
    Set-Content $mark $hash
  }
}
Set-Location $repo; "> npm run build"; cmd /c "npm run build 2>&1" | Select-Object -Last 2; if ($LASTEXITCODE) { throw 'npm run build başarısız' }
Set-Location (Join-Path $repo 'desktop'); "> masaüstü derlemesi"; cmd /c "npm run build -- --gelistirme 2>&1" | Select-Object -Last 2; if ($LASTEXITCODE) { throw 'masaüstü derlemesi başarısız' }
node -e "require('electron')"; if ($LASTEXITCODE) { throw 'Electron indirilemedi' }
if (git -C $repo status --porcelain) { git -C $repo status --porcelain; throw 'Derleme izlenen dosyaları değiştirdi' }
$chrome = Join-Path $env:LOCALAPPDATA 'codeyzer-uctan-uca\\chrome'
if (-not (Get-ChildItem $chrome -Recurse -Filter chrome.exe -ErrorAction SilentlyContinue)) { cmd /c "npx -y @puppeteer/browsers@2 install chrome@${CHROME_VERSION} --path $chrome 2>&1" | Select-Object -Last 1 }`
        : `cd ~/${repo}
for dir in . desktop; do
  mark=~/uctan-uca/kurulum-$(basename "$(cd "$dir" && pwd)").sha; hash=$(sha256sum "$dir/package-lock.json" | cut -d' ' -f1)
  if [ ! -d "$dir/node_modules" ] || [ "$(cat "$mark" 2>/dev/null)" != "$hash" ]; then echo "> npm ci ($dir)"; (cd "$dir" && npm ci --no-audit --no-fund 2>&1 | tail -2); echo "$hash" > "$mark"; fi
done
echo "> npm run build"; npm run build 2>&1 | tail -2
echo "> masaüstü derlemesi"; (cd desktop && npm run build -- --gelistirme 2>&1 | tail -2)
# npm 11 kurulum betiklerini çalıştırmayabilir: Electron'un ikilisi ilk require'da iner (eşitlemede uygulama doğrudan açılır)
(cd desktop && node -e "require('electron')")
test -z "$(git status --porcelain)" || { git status --porcelain; echo "Derleme izlenen dosyaları değiştirdi"; exit 1; }
# Yarım kalmış indirme (klasör var, program yok) indiriciyi durdurur: silinip yeniden indirilir
test -n "$(find ~/.cache/codeyzer-uctan-uca/chrome -name chrome -type f 2>/dev/null)" || { rm -rf ~/.cache/codeyzer-uctan-uca/chrome; npx -y @puppeteer/browsers@2 install chrome@${CHROME_VERSION} --path ~/.cache/codeyzer-uctan-uca/chrome | tail -1; }`,
    );
  }
  prepared.add(target);
}

function remoteTests(target, machine, out) {
  const powershell = machine.kabuk === 'powershell';
  const repo = machine.depo;
  const remoteOut = `uctan-uca/cikti/${stamp}`;
  prepareRemote(target, machine);
  step(`${target}: uçtan uca testler`);
  let passed = true;
  try {
    remote(
      machine,
      powershell
        ? `Set-Location (Join-Path $env:USERPROFILE '${repo.replaceAll('/', '\\')}')
$out = Join-Path $env:USERPROFILE '${remoteOut.replaceAll('/', '\\')}'
New-Item -ItemType Directory -Force $out | Out-Null
$env:CHROME_PATH = (Get-ChildItem (Join-Path $env:LOCALAPPDATA 'codeyzer-uctan-uca\\chrome') -Recurse -Filter chrome.exe | Select-Object -First 1).FullName
$env:UCTAN_UCA_AD = '${SHORT[target]}'; $env:UCTAN_UCA_CIKTI = $out
cmd /c "npx vitest run --config vitest.uctan-uca.config.mts ${WINDOWS_TESTS} --reporter=default --reporter=json --outputFile=$out\\sonuc.json 2>&1"
if ($LASTEXITCODE) { exit 1 }`
        : `cd ~/${repo}
out=~/${remoteOut}; mkdir -p "$out"
export CHROME_PATH="$(find ~/.cache/codeyzer-uctan-uca/chrome -name chrome -type f | head -1)" UCTAN_UCA_AD=${SHORT[target]} UCTAN_UCA_CIKTI="$out"
${LINUX_SESSION}
npx vitest run --config vitest.uctan-uca.config.mts ${MACHINE_TESTS} --reporter=default --reporter=json --outputFile="$out/sonuc.json"`,
    );
  } catch {
    passed = false;
  }
  step(`${target}: sonuçlar`);
  spawnSync('scp', ['-q', '-r', `${machine.ssh}:${remoteOut}`, path.join(out, 'uzak')], { stdio: 'inherit' });
  return passed;
}

/**
 * Cihazlar arası eşitleme: uzak makinelerde kod ve derleme (yalnız eşitlemede; makine başına testlerde zaten yapıldı),
 * uygulama test kipinde, temiz profille açılır; açık tutulan SSH oturumu DevTools portunu buraya tüneller. Mac'te
 * esitleme.test.ts uzak uygulamalara bağlanır. Sonunda oturumlar kapanır, uzak örnek ve profili silinir.
 */
async function syncScenario(remotes, iphone, out) {
  const sessions = [];
  // Mac'in masaüstü her eşitlemede kasayı kurar: derlenmediyse burada (makine testi koştuysa hazır)
  buildLocal();
  const iphoneApp = iphone ? buildIphone() : undefined;
  try {
    for (const [index, target] of remotes.entries()) {
      const machine = machines()[target] ?? fail(`${target} makineler.json'da yok`);
      prepareRemote(target, machine);
      const remotePort = 9339 + index;
      const localPort = await freePort();
      step(`${target}: uygulama (test kipi, DevTools ${remotePort} → buradaki ${localPort})`);
      const command = upload(machine, appScript(target, machine, remotePort), 'uygulama');
      const child = spawn('ssh', ['-o', 'BatchMode=yes', '-o', 'ExitOnForwardFailure=yes', '-L', `${localPort}:127.0.0.1:${remotePort}`, machine.ssh, command], { stdio: ['ignore', 'pipe', 'inherit'] });
      sessions.push({ target, machine, child });
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`${target}: uygulama açılmadı`)), 60_000);
        child.stdout.on('data', (data) => {
          if (String(data).includes('hazir')) {
            clearTimeout(timer);
            resolve();
          }
        });
        child.once('exit', (code) => reject(new Error(`${target}: uygulama oturumu kapandı (${code})`)));
      });
      sessions.at(-1).devtools = `http://127.0.0.1:${localPort}`;
    }
    step('eşitleme: uçtan uca test (Mac kasayı kurar, uzak cihazlar katılır)');
    const result = spawnSync(
      'npx',
      ['vitest', 'run', '--config', 'vitest.uctan-uca.config.mts', 'src/__tests__/uctan-uca/esitleme.test.ts', '--reporter=default', '--reporter=json', `--outputFile=${path.join(out, 'sonuc.json')}`],
      {
        cwd: ROOT,
        stdio: 'inherit',
        env: {
          ...process.env,
          UCTAN_UCA_CIKTI: out,
          UCTAN_UCA_UZAK: JSON.stringify(sessions.map((session) => ({ ad: SHORT[session.target], devtools: session.devtools }))),
          ...(iphoneApp ? { UCTAN_UCA_IPHONE: iphoneApp } : {}),
        },
      },
    );
    return result.status === 0;
  } finally {
    for (const session of sessions) {
      session.child.kill();
      spawnSync('ssh', ['-o', 'BatchMode=yes', session.machine.ssh, upload(session.machine, cleanupScript(session.target, session.machine), 'temizle')], { stdio: 'inherit' });
    }
  }
}

/** Uzak makinedeki test örneği: önceki koşudan kalan kapanır, profil silinir, uygulama gizli açılır, kapanana kadar beklenir. */
function appScript(target, machine, port) {
  const profile = `uctan-uca-${SHORT[target]}`;
  return machine.kabuk === 'powershell'
    ? `$repo = Join-Path $env:USERPROFILE '${machine.depo.replaceAll('/', '\\')}'
Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'electron.exe' -and $_.CommandLine -match '--profil=${profile}' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Remove-Item -Recurse -Force (Join-Path $env:APPDATA 'Codeyzer Pass-${profile}') -ErrorAction SilentlyContinue
$p = Start-Process (Join-Path $repo 'desktop\\node_modules\\electron\\dist\\electron.exe') -ArgumentList @((Join-Path $repo 'desktop'), '--profil=${profile}', '--uctan-uca', '--gizli', '--lang=tr', '--remote-debugging-port=${port}', '--disable-gpu') -PassThru
'hazir'
while (-not $p.HasExited) { Start-Sleep 1 }`
    : `cd ~/${machine.depo}
${LINUX_SESSION}
${linuxStop(profile)}
rm -rf ~/.config/'Codeyzer Pass-${profile}'
desktop/node_modules/electron/dist/electron desktop --profil=${profile} --uctan-uca --gizli --lang=tr --remote-debugging-port=${port} >/dev/null 2>&1 &
echo hazir
wait`;
}

function cleanupScript(target, machine) {
  const profile = `uctan-uca-${SHORT[target]}`;
  return machine.kabuk === 'powershell'
    ? `Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'electron.exe' -and $_.CommandLine -match '--profil=${profile}' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Start-Sleep 2
Remove-Item -Recurse -Force (Join-Path $env:APPDATA 'Codeyzer Pass-${profile}') -ErrorAction SilentlyContinue
'temizlendi'`
    : `${linuxStop(profile)}
rm -rf ~/.config/'Codeyzer Pass-${profile}'
echo temizlendi`;
}

/**
 * Linux'ta test örneğini kapatan satırlar. Electron komut satırını yeniden sıralar (electron --profil=… desktop): kalıp
 * programın adına ve profile bağlanır. Kapanmayan eski örnek DevTools portunu tutar, yeni örnek portsuz açılır ve tünel
 * eskisine bağlanırdı (Kasım 2026'da öyle oldu). Kalıp ^ ile başlar: SSH'ın kendi kabuğunun komut satırını tutmasın.
 */
function linuxStop(profile) {
  const pattern = `^[^ ]*/electron( .*)? --profil=${profile}( |$)`;
  return `pids=$(pgrep -f '${pattern}' || true); [ -z "$pids" ] || { kill $pids; sleep 2; }
pids=$(pgrep -f '${pattern}' || true); [ -z "$pids" ] || { kill -9 $pids; sleep 1; }`;
}

/** Vitest'in JSON raporundan özet satırları. */
function summarize(target, out) {
  const file = [path.join(out, 'sonuc.json'), path.join(out, 'uzak', 'sonuc.json')].find(existsSync) ?? '';
  if (!existsSync(file)) return [`| ${target} | — | sonuç yok (derleme ya da açılış hatası: çıktıya bak) |`];
  const report = JSON.parse(readFileSync(file, 'utf8'));
  return report.testResults.flatMap((suite) =>
    suite.assertionResults.map((test) => {
      const mark = test.status === 'passed' ? '✓' : test.status === 'failed' ? '✗' : '–';
      // Atlanan testin gerekçesi bölümün adındadır (ör. Linux'ta köprü programı yok)
      const reason =
        test.status === 'failed'
          ? ` — ${String(test.failureMessages?.[0] ?? '').split('\n')[0].slice(0, 160)}`
          : test.status === 'passed'
            ? ''
            : ` — atlandı: ${(test.ancestorTitles ?? []).join(' › ')}`;
      return `| ${target} | ${mark} | ${test.title}${reason} |`;
    }),
  );
}

const results = [];
if (targets.includes('iphone') && !sync) fail("iPhone'un makine başına testi yok: --esitleme ile ver");
for (const target of syncOnly ? [] : targets.filter((name) => name !== 'iphone')) {
  const out = path.join(RUN_DIR, target);
  mkdirSync(out, { recursive: true });
  let passed;
  try {
    passed =
      target === 'mac'
        ? localTests(SHORT.mac, out)
        : target === 'android'
          ? androidTests(out)
          : remoteTests(target, machines()[target] ?? fail(`${target} makineler.json'da yok`), out);
  } catch (error) {
    console.error(`\n✗ ${target}: ${error.message}`);
    passed = false;
  }
  results.push({ target, passed, lines: summarize(target, out) });
}

if (sync) {
  const remotes = targets.filter((target) => REMOTE.includes(target));
  const iphone = targets.includes('iphone');
  if (remotes.length === 0 && !iphone) fail('Eşitleme için Mac\'e katılacak en az bir cihaz ver (windows, ubuntu, iphone)');
  const out = path.join(RUN_DIR, 'esitleme');
  mkdirSync(out, { recursive: true });
  let passed = false;
  try {
    passed = await syncScenario(remotes, iphone, out);
  } catch (error) {
    console.error(`\n✗ eşitleme: ${error.message}`);
  }
  results.push({ target: 'eşitleme', passed, lines: summarize('eşitleme', out) });
}

const report = [
  `# Uçtan uca test — ${stamp}`,
  '',
  '| Makine | Sonuç | Senaryo |',
  '|---|---|---|',
  ...results.flatMap((result) => result.lines),
  '',
  `Ekran görüntüleri: ${path.relative(ROOT, RUN_DIR)}/<makine>/`,
  '',
].join('\n');
writeFileSync(path.join(RUN_DIR, 'rapor.md'), report);
console.log(`\n${report}`);
process.exit(results.every((result) => result.passed) ? 0 : 1);
