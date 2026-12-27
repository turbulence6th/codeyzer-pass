import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { access, readFile, rm, writeFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { safeStorage, shell } from 'electron';
import { asUserError, UserError } from '../../src/core/errors';
import { localeTag } from '../../src/i18n';
import { getLocale, t } from '../../src/i18n/locale';
import { DRIVE_CONNECT_FAILED, driveAccountError } from '../../src/services/cloudPost/CloudPostService';
import type { DriveRequest, DriveResponse } from '../../src/services/cloudPost/DriveCloudPostService';
import { GOOGLE_DESKTOP_CLIENT } from './googleConfig';
import { protectedSafeStorage } from './safeStore';

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const SIGN_IN_TIMEOUT_MS = 5 * 60_000;
const REQUEST_TIMEOUT_MS = 30_000;
/** Arayüz HTTP'yi sadece bu adreslere yaptırabilir: ana süreç genel bir aracı değildir. */
const ALLOWED_HOSTS = new Set(['www.googleapis.com', 'oauth2.googleapis.com']);
const METHODS = new Set(['GET', 'POST', 'DELETE']);
/** Sahte Drive'a (uçtan uca test kipi) yalnız Drive'ın API adresinin istekleri gider; belirteç adresi kullanılmaz. */
const FAKE_DRIVE_HOST = 'www.googleapis.com';
/** Sahte Drive'ın belirteci: sır değildir, sahte sunucu yalnız bir Bearer belirteci olmasına bakar. */
export const FAKE_DRIVE_TOKEN = 'sahte-drive-belirteci';

const base64Url = (bytes: Buffer): string => bytes.toString('base64url');

interface TokenResponse {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
}

/**
 * Google Drive posta kutusunun masaüstü tarafı: giriş, belirteçler ve HTTP (arayüzün CSP'si ve CORS dışında).
 * Giriş masaüstü uygulamalarının standart yoluyla (RFC 8252): Google'ın sayfası sistem tarayıcısında açılır (Google gömülü
 * sayfada girişe izin vermez), yönlendirme bu bilgisayardaki tek seferlik bir adrese gelir (127.0.0.1, rastgele kapı;
 * giriş bitince kapanır), kod PKCE ile değiştirilir. Uzun süreli belirteç safeStorage ile şifreli dosyada durur ve
 * doğrulama sorulmadan okunur (ağ sırları gibi): kasa kilitliyken de mektup alınır. Linux'ta anahtarlık yoksa (safeStorage
 * sabit anahtara düşer) belirteç ne yazılır ne okunur (inceleme bulgusu G10). Arayüze sadece bir saatlik erişim
 * belirteci gider.
 *
 * Sahte Drive (fake; yalnız uçtan uca test kipinde ve CZ_SAHTE_DRIVE verildiyse, endToEnd.ts › fakeDriveOrigin;
 * TEST_STRATEJISI.md 9.6): Google'a giriş yapılmaz, bağlanmak yalnız bu profilde bir işaret dosyası bırakır, belirteç sabit
 * bir deneme değeridir (FAKE_DRIVE_TOKEN). Arayüzün www.googleapis.com istekleri aynı yol ve sorguyla sahte sunucuya gider
 * (scripts/uctan-uca/sahte-drive.mjs); izin listesi genişlemez, belirteç adresi (oauth2) hiç kullanılmaz. Arayüzün Drive kodu
 * (DriveCloudPostService) değişmeden gerçek yolunu izler. Sahte adres verilmeyen nesne (paketli uygulama, normal
 * çalıştırma) bundan etkilenmez.
 */
export class GoogleDrive {
  private access?: { token: string; expiresAt: number };
  private signingIn?: Promise<void>;

  constructor(
    private readonly file: string,
    private readonly fake?: URL
  ) {}

  async supported(): Promise<boolean> {
    if (this.fake) return true;
    return Boolean(GOOGLE_DESKTOP_CLIENT.id) && (await protectedSafeStorage());
  }

  /** Girişin kendi iletileri (izin verilmedi, zaman aşımı) kullanıcı içindir; ağ ve Google'ın hatası genel iletiyle (A7). */
  async connect(): Promise<void> {
    if (this.fake) return writeFile(this.fakeMarker(), '', { mode: 0o600 });
    if (!(await this.supported())) throw new UserError('Bu sürümde Google Drive ile eşitleme yok.');
    this.signingIn ??= this.signIn()
      .catch((error: unknown) => {
        throw asUserError(error, DRIVE_CONNECT_FAILED);
      })
      .finally(() => {
        this.signingIn = undefined;
      });
    return this.signingIn;
  }

  async token(refresh = false): Promise<string> {
    if (this.fake) {
      if (!(await access(this.fakeMarker()).then(() => true, () => false))) throw driveAccountError();
      return FAKE_DRIVE_TOKEN;
    }
    if (!refresh && this.access && Date.now() < this.access.expiresAt - 60_000) return this.access.token;
    const refreshToken = await this.load();
    if (!refreshToken) throw driveAccountError();
    let tokens: TokenResponse;
    try {
      tokens = await this.post(TOKEN_URL, {
        client_id: GOOGLE_DESKTOP_CLIENT.id,
        client_secret: GOOGLE_DESKTOP_CLIENT.secret,
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
      });
    } catch (error) {
      // İzin Google hesabından kaldırıldı ya da belirteç geçersiz: yeniden bağlanmak gerekir
      if ((error as { oauth?: string }).oauth === 'invalid_grant') {
        await this.forget();
        throw driveAccountError('Google Drive bağlantısı koptu: yeniden bağlan.');
      }
      throw error;
    }
    this.access = { token: tokens.access_token, expiresAt: Date.now() + tokens.expires_in * 1000 };
    return tokens.access_token;
  }

  /**
   * Yalnız bu bilgisayarın belirteci silinir (okunamayan da); izin Google'da geri alınmaz: Google izni hesap ve uygulama
   * başına verir, geri almak aynı hesaba bağlı bütün cihazların bağlantısını keserdi (26 Aralık 2026; POSTA_VE_BULUT.md
   * 3.12). İzni bütün cihazlardan kaldırmak Google hesabının ayarlarından yapılır.
   */
  async disconnect(): Promise<void> {
    if (this.fake) return rm(this.fakeMarker(), { force: true });
    await this.forget();
  }

  async request(request: DriveRequest): Promise<DriveResponse> {
    const url = new URL(request.url);
    if (url.protocol !== 'https:' || !ALLOWED_HOSTS.has(url.hostname) || !METHODS.has(request.method)) {
      throw new Error('İzin verilmeyen Google Drive isteği.');
    }
    if (this.fake && url.hostname !== FAKE_DRIVE_HOST) throw new Error('İzin verilmeyen Google Drive isteği.');
    const target = this.fake ? new URL(`${url.pathname}${url.search}`, this.fake) : url;
    const response = await fetch(target, {
      method: request.method,
      headers: request.headers,
      body: request.body,
      redirect: 'error',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    return { status: response.status, body: await response.text() };
  }

  /** Sahte Drive'a bağlı olmanın işareti (içi boş; gerçek belirtecin dosyasından ayrı, ona dokunulmaz). */
  private fakeMarker(): string {
    return `${this.file}.sahte`;
  }

  private async signIn(): Promise<void> {
    const verifier = base64Url(randomBytes(32));
    const challenge = base64Url(createHash('sha256').update(verifier).digest());
    const state = base64Url(randomBytes(16));
    const { code, redirectUri } = await this.awaitRedirect(state, challenge);
    const tokens = await this.post(TOKEN_URL, {
      client_id: GOOGLE_DESKTOP_CLIENT.id,
      client_secret: GOOGLE_DESKTOP_CLIENT.secret,
      code,
      code_verifier: verifier,
      grant_type: 'authorization_code',
      redirect_uri: redirectUri,
    });
    if (!tokens.refresh_token) throw new UserError('Google uzun süreli erişim vermedi; yeniden dene.');
    await this.store(tokens.refresh_token);
    this.access = { token: tokens.access_token, expiresAt: Date.now() + tokens.expires_in * 1000 };
  }

  /** Google'ın sayfasını açar ve yönlendirmeyi bekler; adres sadece bu bilgisayardan erişilir ve hemen kapanır. */
  private awaitRedirect(state: string, challenge: string): Promise<{ code: string; redirectUri: string }> {
    return new Promise((resolve, reject) => {
      let redirectUri = '';
      const server = createServer((request, response) => {
        const url = new URL(request.url ?? '/', 'http://127.0.0.1');
        if (url.pathname !== '/') {
          response.writeHead(404).end();
          return;
        }
        // Bu girişin state'ini taşımayan istek (bu bilgisayardaki başka bir program, eski bir sekme) girişi bitiremez: yok
        // sayılır, asıl yönlendirme süre dolana kadar beklenir (inceleme bulgusu G10)
        if (url.searchParams.get('state') !== state) {
          response.writeHead(400, { 'cache-control': 'no-store' }).end();
          return;
        }
        const code = url.searchParams.get('code');
        const ok = Boolean(code) && !url.searchParams.get('error');
        response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }).end(resultPage(ok));
        finish();
        if (ok && code) resolve({ code, redirectUri });
        else reject(new UserError(url.searchParams.get('error') === 'access_denied' ? 'Google Drive izni verilmedi.' : 'Google girişi tamamlanamadı.'));
      });
      const timer = setTimeout(() => {
        finish();
        reject(new UserError('Google girişi zaman aşımına uğradı.'));
      }, SIGN_IN_TIMEOUT_MS);
      const finish = () => {
        clearTimeout(timer);
        server.close();
      };
      server.on('error', (error) => {
        finish();
        reject(error);
      });
      server.listen(0, '127.0.0.1', () => {
        redirectUri = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
        const params = new URLSearchParams({
          client_id: GOOGLE_DESKTOP_CLIENT.id,
          redirect_uri: redirectUri,
          response_type: 'code',
          scope: SCOPE,
          code_challenge: challenge,
          code_challenge_method: 'S256',
          state,
          // Uzun süreli belirteç her bağlanışta verilsin (izin daha önce verilmişse Google vermeyebilir)
          access_type: 'offline',
          prompt: 'consent',
        });
        void shell.openExternal(`${AUTH_URL}?${params}`);
      });
    });
  }

  private async post(url: string, form: Record<string, string>): Promise<TokenResponse> {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(form).toString(),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    const text = await response.text();
    if (!response.ok) {
      let oauth: string | undefined;
      try {
        oauth = JSON.parse(text)?.error;
      } catch {
        // JSON olmayan hata gövdesi
      }
      throw Object.assign(new Error(`Google isteği reddetti (${response.status}).`), { oauth });
    }
    return (text ? JSON.parse(text) : {}) as TokenResponse;
  }

  /**
   * Saklanan belirteç. Dosya yoksa bağlı değil (undefined); okunamıyorsa geçici hata (inceleme bulgusu S21, E11'deki kural):
   * Linux'ta anahtarlık kilitliyken çözme düşer, bu "bağlı değil" sayılsaydı Ayarlar yeniden bağlanmayı isterdi.
   */
  private async load(): Promise<string | undefined> {
    let sealed: Buffer;
    try {
      sealed = await readFile(this.file);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
      throw error;
    }
    if (!(await protectedSafeStorage())) throw new Error('Güvenli depo şu an kullanılamıyor.');
    return (await safeStorage.decryptStringAsync(sealed)).result;
  }

  private async store(refreshToken: string): Promise<void> {
    if (!(await protectedSafeStorage())) throw new UserError('Google Drive bağlantısı bu bilgisayarda güvenle saklanamıyor.');
    await writeFile(this.file, await safeStorage.encryptStringAsync(refreshToken), { mode: 0o600 });
  }

  private async forget(): Promise<void> {
    this.access = undefined;
    await rm(this.file, { force: true });
  }
}

/** Yönlendirmeden sonra tarayıcıda görünen sayfa: kullanıcı uygulamaya döner. */
function resultPage(ok: boolean): string {
  const message = ok
    ? t("Google Drive bağlandı. Bu sekmeyi kapatıp Codeyzer Pass'e dönebilirsin.")
    : t("Google Drive bağlanamadı. Codeyzer Pass'e dönüp yeniden dene.");
  return `<!doctype html><html lang="${localeTag(getLocale())}"><meta charset="utf-8"><title>Codeyzer Pass</title>
<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0E1013;color:#E7EAEE;font:16px/1.5 -apple-system,system-ui,sans-serif">
<p style="max-width:28em;padding:24px;text-align:center">${message}</p></body></html>`;
}
