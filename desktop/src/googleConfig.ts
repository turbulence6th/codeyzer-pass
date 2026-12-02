/**
 * Google Cloud'daki "Desktop app" OAuth istemcisi (Google Drive posta kutusu, desktop/src/googleDrive.ts). Masaüstü
 * uygulamalarında istemci kimliği ve "gizli" değeri uygulamaya gömülür: Google bunları gizli saymaz, güvenlik PKCE'den
 * gelir. İzin yalnızca drive.appdata (uygulamanın gizli klasörü).
 *
 * İkisi de depoda durmaz (açık depo, LISANS_VE_GUVEN.md 7: GitHub'ın sır taraması "gizli" değerin desenini tanır,
 * gönderimi durdurabilir). Derleme (derleme/ana-surec.mjs) onları CZ_GOOGLE_DESKTOP_ID ve CZ_GOOGLE_DESKTOP_SECRET ortam
 * değişkenlerinden ya da depo dışındaki `desktop/google-istemci.json`'dan (`.gitignore`'da) koda gömer. Biri yoksa Drive ile
 * eşitleme bu derlemede görünmez; kendi derleyen kendi istemcisini kullanır (README).
 */
declare const CZ_GOOGLE_DESKTOP_ID: string;
declare const CZ_GOOGLE_DESKTOP_SECRET: string;

const id = typeof CZ_GOOGLE_DESKTOP_ID === 'string' ? CZ_GOOGLE_DESKTOP_ID : '';
const secret = typeof CZ_GOOGLE_DESKTOP_SECRET === 'string' ? CZ_GOOGLE_DESKTOP_SECRET : '';

/** İkisi birlikte: gizli değer olmadan belirteç isteği reddedilirdi, Drive hiç görünmez. */
export const GOOGLE_DESKTOP_CLIENT = id && secret ? { id, secret } : { id: '', secret: '' };
