import { net, session, Session } from 'electron';
import {
  ICON_REQUEST_TIMEOUT_MS,
  isImageResponse,
  isPublicHttpUrl,
  MAX_IMAGE_BYTES,
  MAX_PAGE_CHARS,
  MAX_REDIRECTS,
  RawImage,
} from '../../src/services/siteIcon/SiteIconService';
import { CHROME_PLATFORM, chromeUserAgent, ICON_LANGUAGES } from '../../src/services/siteIcon/iconHeaders';
import { openIconGate } from './siteIconGate';

/**
 * Site simgesi istekleri (src/app/siteIcons.ts): arayüz kaynaklar arası kısıt yüzünden başka sitenin sayfasını ya da
 * görselini okuyamaz. İstekler çerezsiz, diske yazmayan ayrı bir oturumla gider; sadece herkese açık adreslere ve
 * varsayılan portlara. Her yönlendirme izlenmeden önce denetlenir (en çok beş): yerel ağa ya da bir IP'ye yönlendiren
 * site oraya istek attıramaz. Bağlantılar kapıdan geçer (siteIconGate.ts): adı yerel ağa çözülen site de oraya istek
 * attıramaz (inceleme bulgusu G7). Zaman ve boyut sınırlıdır. (Electron'un fetch'i son adresi vermez, elle yönlendirmeyi
 * de iptal eder: net.request'in yönlendirme olayı kullanılır.)
 */
let iconSession: Promise<Session> | undefined;

function sessionOf(): Promise<Session> {
  iconSession ??= (async () => {
    const gate = await openIconGate();
    // "persist:" öneki olmayan bölüm bellekte kalır
    const ses = session.fromPartition('simgeler', { cache: false });
    ses.setUserAgent(browserUserAgent(), ICON_LANGUAGES);
    ses.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    // Bütün bağlantılar kapıdan: Chromium adı kendisi çözmez, doğrudan bağlanmaz; kapıya ulaşamazsa istek düşer.
    // Geri döngüye giden istekler de kapıya sorulur (Chromium onları varsayılan olarak vekilsiz gönderir)
    await ses.setProxy({ mode: 'fixed_servers', proxyRules: `http://127.0.0.1:${gate.port}`, proxyBypassRules: '<-loopback>' });
    return ses;
  })().catch((error: unknown) => {
    iconSession = undefined;
    throw error;
  });
  return iconSession;
}

/**
 * Sıradan bir Chrome gibi (SITE_SIMGELERI.md 3.11 › Başlıklar): bazı siteler tanımadığı tarayıcıya farklı sayfa verir;
 * uygulamanın adı ve kullanıcının dili gönderilmez (dil verilmezse Electron sistemin dilini gönderir).
 */
function browserUserAgent(): string {
  const platform =
    process.platform === 'darwin' ? CHROME_PLATFORM.mac : process.platform === 'win32' ? CHROME_PLATFORM.windows : CHROME_PLATFORM.linux;
  return chromeUserAgent(platform, process.versions.chrome);
}

export async function fetchIconPage(url: unknown): Promise<{ url: string; html: string } | null> {
  const response = await get(url, 'text/html,application/xhtml+xml', MAX_PAGE_CHARS, false);
  return response ? { url: response.url, html: response.body.toString('utf8') } : null;
}

export async function fetchIconImage(url: unknown): Promise<RawImage | null> {
  const response = await get(url, 'image/*', MAX_IMAGE_BYTES, true);
  if (!response || !isImageResponse(response.type, response.url)) return null;
  return { type: response.type?.split(';')[0].trim() || 'image/x-icon', data: response.body.toString('base64') };
}

interface Fetched {
  /** Yönlendirmelerden sonraki adres. */
  url: string;
  type?: string;
  body: Buffer;
}

/** strict: sınırı aşan cevap hiç alınmaz (görsel); değilse kesilir (sayfanın başı yeter). */
async function get(url: unknown, accept: string, limit: number, strict: boolean): Promise<Fetched | null> {
  if (typeof url !== 'string' || !isPublicHttpUrl(url)) return null;
  let iconSessionNow: Session;
  try {
    iconSessionNow = await sessionOf();
  } catch {
    return null;
  }
  return new Promise((resolve) => {
    let current = url;
    let redirects = 0;
    let settled = false;
    const request = net.request({ url, session: iconSessionNow, redirect: 'manual', useSessionCookies: false });
    const finish = (value: Fetched | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (value === null) request.abort();
      resolve(value);
    };
    const timer = setTimeout(() => finish(null), ICON_REQUEST_TIMEOUT_MS);
    request.setHeader('Accept', accept);
    request.on('redirect', (_status, _method, location) => {
      if (++redirects > MAX_REDIRECTS || !isPublicHttpUrl(location)) return finish(null);
      current = location;
      request.followRedirect();
    });
    request.on('response', (response) => {
      if (response.statusCode < 200 || response.statusCode >= 300) return finish(null);
      const header = response.headers['content-type'];
      const type = Array.isArray(header) ? header[0] : header;
      const chunks: Buffer[] = [];
      let total = 0;
      response.on('data', (chunk: Buffer) => {
        if (settled) return;
        total += chunk.length;
        if (total <= limit) {
          chunks.push(chunk);
          return;
        }
        if (strict) return finish(null);
        chunks.push(chunk.subarray(0, chunk.length - (total - limit)));
        finish({ url: current, type, body: Buffer.concat(chunks) });
        request.abort();
      });
      response.on('end', () => finish({ url: current, type, body: Buffer.concat(chunks) }));
      response.on('error', () => finish(null));
    });
    request.on('error', () => finish(null));
    request.end();
  });
}
