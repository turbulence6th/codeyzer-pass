// Ana süreç ve köprü (preload) derlemesi (esbuild). Derleme bayrakları koda sabit olarak girer; paketin bütünlüğünü
// app.asar'ın imzası korur (electronFuses › enableEmbeddedAsarIntegrityValidation, onlyLoadAppFromAsar): kurulu pakette
// değiştirilemez.
// - CZ_GELISTIRME_EKLENTISI=1: paketli uygulama dist/'ten paketlenmemiş yüklenen geliştirme eklentisini de kabul eder
//   (inceleme bulgusu H17). Yalnız geliştiricinin kendi Mac'ine ve Windows'una kurduğu paket için; dağıtılan paket
//   bayraksız derlenir ve yalnız Chrome Web Store'daki eklentiyle konuşur. Geliştirme çalıştırması (electron .) bayraktan
//   bağımsız kabul eder (desktop/src/main.ts).
// - Google Drive'ın masaüstü istemcisi (src/googleConfig.ts): kimlik ve "gizli" değer depoda değil. Önce
//   CZ_GOOGLE_DESKTOP_ID ve CZ_GOOGLE_DESKTOP_SECRET ortam değişkenleri, sonra depo dışındaki google-istemci.json
//   ({"id", "secret"}; .gitignore'da). Yoksa Drive bu derlemede görünmez (açık depo, LISANS_VE_GUVEN.md 7).
// - Güncellemenin yayın deposu (src/updater.ts; MASAUSTU_UYGULAMASI.md 7.11): package.json › build.publish (owner/repo;
//   electron-builder'ın app-update.yml'si de oradan). Tek yer orasıdır. Lansmandan önce güncellemeyi denemek için ayrı bir
//   deneme deposuna yöneltilen derleme CZ_GUNCELLEME_DEPOSU=owner/repo ile yapılır.
import { existsSync, readFileSync } from 'node:fs';
import { build } from 'esbuild';

const developmentExtension = process.env.CZ_GELISTIRME_EKLENTISI === '1';

function googleClient() {
  const fromEnv = { id: process.env.CZ_GOOGLE_DESKTOP_ID ?? '', secret: process.env.CZ_GOOGLE_DESKTOP_SECRET ?? '' };
  if (fromEnv.id && fromEnv.secret) return fromEnv;
  const file = new URL('../google-istemci.json', import.meta.url);
  if (!existsSync(file)) return { id: '', secret: '' };
  const parsed = JSON.parse(readFileSync(file, 'utf8'));
  return { id: String(parsed.id ?? ''), secret: String(parsed.secret ?? '') };
}
const google = googleClient();

function releaseRepository() {
  const override = process.env.CZ_GUNCELLEME_DEPOSU;
  if (override) return override;
  const { publish } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).build ?? {};
  return publish?.provider === 'github' && publish.owner && publish.repo ? `${publish.owner}/${publish.repo}` : '';
}
const repository = releaseRepository();
if (!/^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/.test(repository)) {
  throw new Error(`Güncellemenin yayın deposu geçersiz: "${repository}" (package.json › build.publish ya da CZ_GUNCELLEME_DEPOSU).`);
}

await build({
  entryPoints: ['src/main.ts', 'src/preload.ts'],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  outdir: 'out',
  external: ['electron'],
  define: {
    CZ_GELISTIRME_EKLENTISI: JSON.stringify(developmentExtension),
    CZ_GOOGLE_DESKTOP_ID: JSON.stringify(google.id),
    CZ_GOOGLE_DESKTOP_SECRET: JSON.stringify(google.secret),
    CZ_GUNCELLEME_DEPOSU: JSON.stringify(repository),
  },
  logLevel: 'warning',
});
console.log(
  developmentExtension
    ? 'Ana süreç derlendi: geliştirme eklentisi kabul edilir (CZ_GELISTIRME_EKLENTISI=1, yalnız kendi kurulumun için).'
    : 'Ana süreç derlendi: yalnız mağaza eklentisi (dağıtım).'
);
console.log(`Güncellemeler: github.com/${repository}${process.env.CZ_GUNCELLEME_DEPOSU ? ' (CZ_GUNCELLEME_DEPOSU, deneme)' : ''}.`);
console.log(
  google.id && google.secret
    ? 'Google Drive istemcisi derlemede.'
    : 'Google Drive istemcisi yok (desktop/google-istemci.json ya da CZ_GOOGLE_DESKTOP_ID ve CZ_GOOGLE_DESKTOP_SECRET): Drive bu derlemede görünmez.'
);
