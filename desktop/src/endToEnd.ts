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
