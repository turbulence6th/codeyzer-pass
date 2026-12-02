import { parse } from 'tldts';

/** Ağdan gelen ham görsel (base64). */
export interface RawImage {
  type: string;
  data: string;
}

/**
 * Site simgesini sitenin kendisinden alır (src/app/siteIcons.ts). Masaüstünde ana süreç, telefonda yerel HTTP: tarayıcının
 * kaynaklar arası kısıtı yoktur, bu yüzden yalnızca herkese açık adreslere gider ve her yönlendirmenin hedefini istek
 * gitmeden önce denetler. Çerez gönderilmez.
 */
export interface SiteIconService {
  readonly supported: boolean;
  /** Sayfanın HTML'i (en çok MAX_PAGE_CHARS) ve yönlendirmelerden sonraki adresi. */
  page(url: string): Promise<{ url: string; html: string } | undefined>;
  /** Görsel (en çok MAX_IMAGE_BYTES); görsel türünde olmayan cevap alınmaz. */
  image(url: string): Promise<RawImage | undefined>;
}

/**
 * Simge: 180 px kare (iOS'un apple-touch-icon boyutu; iPhone'da en büyük avatar 56 nokta × 3), zemini içinde, WebP
 * (Safari WebP yazamaz: JPEG). Sayfaya ve eklentiye sadece bu biçimler girer (yeniden kodlanmış, SVG değil). Üst sınır:
 * Mac'te önbellek tarayıcı deposunda (birkaç MB) ve eklentinin bir cevabı 20 hesabı simgeleriyle taşır (native
 * messaging 1 MB).
 */
export const ICON_SIZE = 180;
export const MAX_ICON_CHARS = 24 * 1024;
const ICON_DATA = /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/;

/** Simge verisi mi: boyutu sınırlı düz base64 WebP, JPEG ya da PNG data adresi. */
export function isIconData(value: unknown): value is string {
  return typeof value === 'string' && value.length <= MAX_ICON_CHARS && ICON_DATA.test(value);
}

export const MAX_PAGE_CHARS = 512 * 1024;
export const MAX_IMAGE_BYTES = 256 * 1024;
export const ICON_REQUEST_TIMEOUT_MS = 8000;

/**
 * Telefonun yerel HTTP'sine (CapacitorHttp) giden her isteğin seçenekleri: yönlendirmeyi yerel katman izlemez, her adım
 * followRedirects'te istek gitmeden önce denetlenir (inceleme bulgusu G7); bağlanma ve okuma süresi sınırlı.
 */
export const NATIVE_REQUEST_OPTIONS = {
  connectTimeout: ICON_REQUEST_TIMEOUT_MS,
  readTimeout: ICON_REQUEST_TIMEOUT_MS,
  disableRedirects: true,
} as const;

/**
 * Herkese açık site: kayıt edilebilir alan adı. IP, localhost ve gerçek bir alan uzantısı olmayan adlar (router.lan,
 * nas.local) değil: onlara simge isteği gitmez.
 */
export function publicSiteOf(url?: string): string | undefined {
  const value = url?.trim();
  if (!value) return undefined;
  let host: string;
  try {
    host = new URL(value.includes('://') ? value : `https://${value}`).hostname;
  } catch {
    return undefined;
  }
  const parsed = parse(host, { allowPrivateDomains: true });
  if (parsed.isIp || !parsed.domain || !(parsed.isIcann || parsed.isPrivate)) return undefined;
  return parsed.domain;
}

/**
 * Simge isteğinin gidebileceği adres: http(s), varsayılan port (80, 443), herkese açık site, adreste kullanıcı bilgisi
 * yok. Başka port (8080, 8443, 22) aynı adresteki başka hizmetlere kapı açar (inceleme bulgusu G7).
 */
export function isPublicHttpUrl(url?: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return (
      /^https?:$/.test(parsed.protocol) &&
      parsed.port === '' &&
      !parsed.username &&
      !parsed.password &&
      publicSiteOf(url) !== undefined
    );
  } catch {
    return false;
  }
}

/** Yönlendirmeyle en çok bu kadar adım izlenir. */
export const MAX_REDIRECTS = 5;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

/**
 * Yönlendirmenin gideceği adres, bulunulan adrese göre çözülmüş. Yönlendirme değilse undefined; izlenemeyen yönlendirme
 * (adres yok ya da isPublicHttpUrl'den geçmiyor) null. Hedef, istek gitmeden önce denetlenir.
 */
export function redirectTarget(status: number, location: string | undefined, current: string): string | null | undefined {
  if (!REDIRECT_STATUSES.has(status)) return undefined;
  if (!location) return null;
  try {
    const next = new URL(location, current).toString();
    return isPublicHttpUrl(next) ? next : null;
  } catch {
    return null;
  }
}

export interface HopResponse {
  status: number;
  headers: Record<string, string>;
}

/**
 * Yönlendirmeleri elle izler: her adımın hedefi istek gitmeden önce denetlenir, en çok MAX_REDIRECTS adım ve toplam
 * ICON_REQUEST_TIMEOUT_MS. Yerel HTTP yönlendirmeyi kendisi izleseydi yerel ağa yönlendiren sitenin isteği oraya gider,
 * son adres ancak istekten sonra denetlenirdi (inceleme bulgusu G7). Yalnız 2xx cevap döner.
 */
export async function followRedirects<R extends HopResponse>(
  url: string,
  get: (url: string) => Promise<R>,
  now: () => number = Date.now
): Promise<{ url: string; response: R } | undefined> {
  const deadline = now() + ICON_REQUEST_TIMEOUT_MS;
  let current = url;
  for (let redirects = 0; isPublicHttpUrl(current) && now() < deadline; redirects++) {
    const response = await get(current);
    const next = redirectTarget(response.status, headerOf(response.headers, 'location'), current);
    if (next === undefined) return response.status >= 200 && response.status < 300 ? { url: current, response } : undefined;
    if (next === null || redirects >= MAX_REDIRECTS) return undefined;
    current = next;
  }
  return undefined;
}

/** Cevap başlığı; adının büyük küçük harfine bakılmaz. */
export function headerOf(headers: Record<string, string> | undefined, name: string): string | undefined {
  return Object.entries(headers ?? {}).find(([key]) => key.toLowerCase() === name)?.[1];
}

/** Görsel cevabı mı: image/* ya da türü yazılmamış .ico. */
export function isImageResponse(type: string | undefined, url: string): boolean {
  const value = (type ?? '').toLowerCase();
  return value.startsWith('image/') || ((value === '' || value.startsWith('application/octet-stream')) && /\.ico([?#]|$)/i.test(url));
}
