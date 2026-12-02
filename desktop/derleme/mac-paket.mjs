// Mac paketi (MASAUSTU_UYGULAMASI.md 7.7, 7.11): electron-builder --mac --arm64 --publish never. İki çıktı aynı imzalı
// uygulamadan: DMG ilk kurulum içindir, zip güncelleme içindir (latest-mac.yml ve blockmap'iyle; DMG güncelleme listesine
// girmez, package.json › build.dmg.writeUpdateInfo). Hiçbir şey yayımlanmaz: GitHub'a yükleme yayın adımında elle yapılır.
//
// Notarizasyon yalnız CZ_NOTARIZE=1 ile açılır; yerel deneme derlemesi Apple'a hiçbir şey göndermez (package.json'da
// mac.notarize false kalır, bayrak -c.mac.notarize=true verir). Kimlik bilgisi electron-builder'ın okuduğu ortam
// değişkenlerindendir: APPLE_KEYCHAIN_PROFILE (önerilen; bir kez `xcrun notarytool store-credentials`, parola anahtar
// zincirinde), ya da APPLE_API_KEY, APPLE_API_KEY_ID, APPLE_API_ISSUER, ya da APPLE_ID, APPLE_APP_SPECIFIC_PASSWORD,
// APPLE_TEAM_ID. Bayrak açık ama kimlik bilgisi yoksa derleme başlamadan durur: electron-builder notarizasyonu sessizce
// atlar, notarize edilmemiş bir paket dağıtılmasın. electron-builder uygulamayı notarize edip bileti ona iliştirir; DMG'yi
// burada ayrıca notarize edip bileti iliştiririz (indirilen DMG açılırken Gatekeeper uyarmasın). Zip'in içindeki uygulama
// biletini taşır; zip'e dokunulmaz (latest-mac.yml'deki sha512'si değişmez).
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { iconProblems } from './simge.mjs';

const desktop = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { version } = JSON.parse(readFileSync(path.join(desktop, 'package.json'), 'utf8'));
const notarize = process.env.CZ_NOTARIZE === '1';
const APP = path.join(desktop, 'paket', 'mac-arm64', 'Codeyzer Pass.app');
// Adlarda sürüm yok (package.json › artifactName): sitenin düğmesi en son sürümün dosyasına sabit adla bağlanır
// (releases/latest/download/…, MASAUSTU_UYGULAMASI.md 7.11). Sürümü latest-mac.yml taşır.
const DMG = path.join(desktop, 'paket', 'Codeyzer-Pass-arm64.dmg');
const ZIP = path.join(desktop, 'paket', 'Codeyzer-Pass-arm64.zip');
const CHANNEL = path.join(desktop, 'paket', 'latest-mac.yml');

function stop(message) {
  console.error(`DUR: ${message}`);
  process.exit(1);
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { stdio: options.capture ? 'pipe' : 'inherit', encoding: 'utf8', cwd: desktop });
  if (result.status !== 0) stop(`${command} ${args.join(' ')} başarısız (${result.status ?? result.signal}).${options.capture ? `\n${result.stderr}` : ''}`);
  return options.capture ? `${result.stdout}${result.stderr}` : '';
}

/** notarytool'un kimlik argümanları; electron-builder'ın okuduğu değişkenlerle aynı sırayla. */
function notaryAuth() {
  const env = process.env;
  if (env.APPLE_ID || env.APPLE_APP_SPECIFIC_PASSWORD) {
    if (!env.APPLE_ID || !env.APPLE_APP_SPECIFIC_PASSWORD || !env.APPLE_TEAM_ID) return null;
    return ['--apple-id', env.APPLE_ID, '--password', env.APPLE_APP_SPECIFIC_PASSWORD, '--team-id', env.APPLE_TEAM_ID];
  }
  if (env.APPLE_API_KEY || env.APPLE_API_KEY_ID || env.APPLE_API_ISSUER) {
    if (!env.APPLE_API_KEY || !env.APPLE_API_KEY_ID || !env.APPLE_API_ISSUER) return null;
    return ['--key', env.APPLE_API_KEY, '--key-id', env.APPLE_API_KEY_ID, '--issuer', env.APPLE_API_ISSUER];
  }
  if (env.APPLE_KEYCHAIN_PROFILE) {
    return ['--keychain-profile', env.APPLE_KEYCHAIN_PROFILE, ...(env.APPLE_KEYCHAIN ? ['--keychain', env.APPLE_KEYCHAIN] : [])];
  }
  return null;
}

if (process.platform !== 'darwin') stop('Mac paketi yalnız macOS\'ta derlenir.');
const auth = notarize ? notaryAuth() : [];
if (notarize && process.env.CZ_GELISTIRME_EKLENTISI === '1') stop('Geliştirme eklentisini tanıyan paket dağıtılmaz: CZ_GELISTIRME_EKLENTISI olmadan derle.');
if (notarize && !auth) stop('CZ_NOTARIZE=1 ama notarizasyon kimlik bilgisi yok (APPLE_KEYCHAIN_PROFILE önerilir).');
console.log(notarize ? 'Notarizasyon açık: uygulama ve DMG Apple\'a gönderilecek.' : 'Notarizasyon kapalı (yerel deneme derlemesi; açmak için CZ_NOTARIZE=1).');

// Adlar sürümden sürüme aynı: önceki derlemenin dosyaları silinir, kalsaydı aşağıdaki "üretilmedi" denetimini geçerdi.
// Eski, adında sürüm olan çıktılar da (Codeyzer-Pass-4.0.0-arm64.dmg gibi, 2 Aralık 2026'dan önce) gider: klasörden
// toptan yüklenirse yanlış dosya sürüme girerdi.
const PAKET = path.dirname(DMG);
if (existsSync(PAKET)) for (const name of readdirSync(PAKET)) if (name.startsWith('Codeyzer-Pass-')) rmSync(path.join(PAKET, name), { force: true });
rmSync(CHANNEL, { force: true });
run(path.join(desktop, 'node_modules', '.bin', 'electron-builder'), ['--mac', '--arm64', '--publish', 'never', `-c.mac.notarize=${notarize}`]);

// Güncellemenin dayandığı imza: Squirrel.Mac yeni sürümü ancak aynı Developer ID ve kimlikle imzalıysa kurar. Uygulama
// gömülü profili ve uygulama kimliği yetkisini taşımalı: yoksa güvenlik çipindeki ve anahtar zincirindeki kasa anahtarına
// erişemez (KASA_VE_ANAHTARLAR.md 3.2), profilsiz kısıtlı yetkiyle de açılmaz.
for (const file of [APP, DMG, ZIP, CHANNEL]) if (!existsSync(file)) stop(`${path.relative(desktop, file)} üretilmedi.`);
run('codesign', ['--verify', '--deep', '--strict', APP]);
if (!existsSync(path.join(APP, 'Contents', 'embedded.provisionprofile'))) stop('Uygulamada gömülü profil yok.');
const entitlements = run('codesign', ['-d', '--entitlements', '-', '--xml', APP], { capture: true });
if (!entitlements.includes('4JNG5348BY.com.codeyzer.pass')) stop('Uygulama kimliği yetkisi (com.apple.application-identifier) imzada yok.');
const identity = run('codesign', ['-dvv', APP], { capture: true });
if (!/Authority=Developer ID Application: .*\(4JNG5348BY\)/.test(identity)) stop('Uygulama Developer ID (4JNG5348BY) ile imzalı değil.');
const channel = readFileSync(CHANNEL, 'utf8');
if (!channel.includes(path.basename(ZIP)) || channel.includes('.dmg')) stop('latest-mac.yml yalnız zip\'i listelemeli.');
if (!new RegExp(`^version: ${version.replace(/\./g, '\\.')}$`, 'm').test(channel)) stop(`latest-mac.yml ${version} sürümünü taşımıyor.`);
// Simge (7.7): uygulama ve eşitleme yardımcısı Icon Composer biçimini (Assets.car, CFBundleIconName) ve macOS 13–15 için tam
// .icns'i taşır; eksikse macOS 26 küçük boyutta gri kutu, yardımcı izin listelerinde boş ızgara çizer
const iconIssues = [APP, path.join(APP, 'Contents', 'Helpers', 'Codeyzer Pass Sync.app')].flatMap((app) => iconProblems(app));
if (iconIssues.length) stop(`Simge eksik: ${iconIssues.join('; ')}.`);

if (notarize) {
  run('xcrun', ['stapler', 'validate', APP]);
  run('xcrun', ['notarytool', 'submit', DMG, ...auth, '--wait']);
  run('xcrun', ['stapler', 'staple', DMG]);
  run('xcrun', ['stapler', 'validate', DMG]);
}
console.log(`Mac paketi hazır: ${path.basename(DMG)} (ilk kurulum), ${path.basename(ZIP)} ve latest-mac.yml (güncelleme)${notarize ? ', notarize edildi' : ''}.`);
