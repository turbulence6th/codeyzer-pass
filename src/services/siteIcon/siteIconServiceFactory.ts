import { CapacitorHttp, type HttpOptions, type HttpResponse } from '@capacitor/core';
import { getDesktopBridge } from '../desktop/desktopBridge';
import { getPlatformType, PlatformType } from '../../utils/platformUtil';
import {
  followRedirects,
  headerOf,
  isImageResponse,
  isPublicHttpUrl,
  MAX_IMAGE_BYTES,
  MAX_PAGE_CHARS,
  NATIVE_REQUEST_OPTIONS,
  RawImage,
  SiteIconService,
} from './SiteIconService';
import { androidIconUserAgent, iconRequestHeaders, iosIconUserAgent } from './iconHeaders';

/** Masaüstü: istekler ana süreçte (desktop/src/siteIcons.ts), çerezsiz ayrı oturumla. */
class DesktopSiteIconService implements SiteIconService {
  readonly supported = true;

  async page(url: string): Promise<{ url: string; html: string } | undefined> {
    if (!isPublicHttpUrl(url)) return undefined;
    return (await getDesktopBridge().siteIcons.page(url)) ?? undefined;
  }

  async image(url: string): Promise<RawImage | undefined> {
    if (!isPublicHttpUrl(url)) return undefined;
    return (await getDesktopBridge().siteIcons.image(url)) ?? undefined;
  }
}

/**
 * iPhone ve Android: Capacitor'ın yerel HTTP'si; WebView'in kaynaklar arası kısıtı olmadan okur. Yönlendirmeyi yerel katman
 * izlemez (disableRedirects): her adımın hedefi istek gitmeden önce denetlenir (followRedirects; inceleme bulgusu G7).
 * Adın çözüldüğü adres burada denetlenemez: yerel HTTP bağlanacağı adresi kendisi seçer. Başlıklar sıradan bir tarayıcınınki
 * (iconHeaders.ts): verilmezse Capacitor cihazın dilini, Android'de cihazın modelini ve Android sürümünü de gönderir.
 */
class CapacitorSiteIconService implements SiteIconService {
  readonly supported = true;

  constructor(private readonly userAgent: string) {}

  async page(url: string): Promise<{ url: string; html: string } | undefined> {
    const fetched = await followRedirects(url, (current) => this.get(current, 'text', { Accept: 'text/html' }));
    const html: unknown = fetched?.response.data;
    if (!fetched || typeof html !== 'string') return undefined;
    return { url: fetched.url, html: html.slice(0, MAX_PAGE_CHARS) };
  }

  async image(url: string): Promise<RawImage | undefined> {
    const fetched = await followRedirects(url, (current) => this.get(current, 'blob'));
    if (!fetched) return undefined;
    const { response, url: final } = fetched;
    const type = headerOf(response.headers, 'content-type');
    if (!isImageResponse(type, final) || typeof response.data !== 'string') return undefined;
    // base64: dört karakter üç bayt
    if (response.data.length > (MAX_IMAGE_BYTES * 4) / 3 + 4) return undefined;
    return { type: type?.split(';')[0].trim() || 'image/x-icon', data: response.data };
  }

  private get(url: string, responseType: HttpOptions['responseType'], headers: Record<string, string> = {}): Promise<HttpResponse> {
    return CapacitorHttp.get({ url, responseType, headers: iconRequestHeaders(this.userAgent, headers), ...NATIVE_REQUEST_OPTIONS });
  }
}

/** Chrome eklentisi ve web: simgeyi masaüstü ya da Chrome'un kendisi verir. */
class NoSiteIconService implements SiteIconService {
  readonly supported = false;

  async page(): Promise<undefined> {
    return undefined;
  }

  async image(): Promise<undefined> {
    return undefined;
  }
}

export function getSiteIconService(): SiteIconService {
  const platform = getPlatformType();
  if (platform === PlatformType.DESKTOP) return new DesktopSiteIconService();
  if (platform === PlatformType.ANDROID) return new CapacitorSiteIconService(androidIconUserAgent(navigator.userAgent));
  if (platform === PlatformType.IOS) return new CapacitorSiteIconService(iosIconUserAgent(navigator.userAgent));
  return new NoSiteIconService();
}
