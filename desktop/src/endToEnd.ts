import type { SystemAuth } from './systemAuth';

/**
 * Uçtan uca test kipi (scripts/uctan-uca, TEST_STRATEJISI.md 9.6): testler elle dokunmadan koşsun diye sistemin doğrulama
 * penceresi (Windows Hello, polkit, Touch ID) kendiliğinden onaylanır, iCloud kapalıdır (kullanıcının hesabına bir şey
 * yazılmaz). Yalnız geliştirme çalıştırmasında (`electron .`: launchGuard.ts › developmentRun; programın adına bakan
 * app.isPackaged değil, inceleme bulgusu H3), `--uctan-uca` bayrağı ve `uctan-uca-` ile başlayan profilde. Paketli
 * uygulama bayrağı tanımaz ve onunla açılmaz (launchGuard.ts); profil başka bir adla verilirse uygulama açılmaz, gerçek ya
 * da deneme kasası bu kiple açılamaz.
 */
export const END_TO_END_FLAG = '--uctan-uca';
export const END_TO_END_PROFILE_PREFIX = 'uctan-uca-';

export function endToEndMode(argv: readonly string[], development: boolean, profile: string | undefined): boolean {
  if (!development || !argv.includes(END_TO_END_FLAG)) return false;
  if (!profile?.startsWith(END_TO_END_PROFILE_PREFIX)) {
    throw new Error(`Uçtan uca test kipi yalnız ${END_TO_END_PROFILE_PREFIX} ile başlayan profilde açılır.`);
  }
  return true;
}

/** Sistemin doğrulamasının test karşılığı: her zaman onaylar ve kurulu sayılır; kasa anahtarını sisteme bağlamaz. */
export function endToEndAuth(): SystemAuth {
  return {
    verify: async () => undefined,
    readiness: async () => ({ ready: true }),
  };
}

/**
 * Sahte Google Drive (scripts/uctan-uca/sahte-drive.mjs; TEST_STRATEJISI.md 9.6): deneme ortamında cihazlar birbirine
 * yalnız bir "bulut" üzerinden ulaşsın diye Drive'ın istekleri kullanıcının hesabı yerine bu adrese gider (googleDrive.ts).
 * Yalnız uçtan uca test kipinde okunur: kip kapalıyken (paketli uygulama, normal geliştirme çalıştırması) değişken yok
 * sayılır. Adres yalnız kök olabilir (http ya da https, yol, sorgu ve kullanıcı bilgisi yok); geçersizse açılış durur.
 */
export const FAKE_DRIVE_ENV = 'CZ_SAHTE_DRIVE';
/** Ana sürecin arayüze verdiği argüman (webPreferences.additionalArguments): köprü Drive'ı desteklenir gösterir. */
export const FAKE_DRIVE_ARG = '--cz-sahte-drive';

export function fakeDriveOrigin(endToEnd: boolean, env: Readonly<Record<string, string | undefined>>): URL | undefined {
  const value = env[FAKE_DRIVE_ENV];
  if (!endToEnd || !value) return undefined;
  let url: URL | undefined;
  try {
    url = new URL(value);
  } catch {
    url = undefined;
  }
  if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error(`${FAKE_DRIVE_ENV} yalnız bir sunucunun kökü olabilir (ör. http://cz-abc-drive:8080).`);
  }
  return url;
}

/** Köprüde (preload): sahte Drive'ı ana süreç açtıysa arayüz Drive'ı Google istemcisi olmadan da gösterir. */
export function fakeDriveInRenderer(argv: readonly string[]): boolean {
  return argv.includes(FAKE_DRIVE_ARG);
}
