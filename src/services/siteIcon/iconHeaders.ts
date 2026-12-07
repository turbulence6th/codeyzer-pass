/**
 * Site simgesi isteklerinin başlıkları (SITE_SIMGELERI.md 3.11 › Başlıklar): istek her platformda sıradan bir tarayıcınınki
 * gibi gider, site yalnız IP adresini öğrenir (gizlilik politikası, 12.3). Uygulamanın adı, cihazın modeli, işletim
 * sisteminin gerçek sürümü ve kullanıcının dili gönderilmez: User-Agent tarayıcıların kendi dondurduğu biçimdedir, dil
 * başlığı herkeste aynıdır. Her cihaz sitenin masaüstü sayfasını alır, simge her yerde aynı seçilir.
 */

/** Herkeste aynı dil başlığı: Capacitor da Electron da varsayılan olarak cihazın dilini gönderir. */
export const ICON_ACCEPT_LANGUAGE = 'en-US,en;q=0.9';

/** Electron'un oturumuna verilen dil listesi: ağırlıkları Chromium ekler, giden başlık ICON_ACCEPT_LANGUAGE olur. */
export const ICON_LANGUAGES = 'en-US,en';

/** Chrome'un kısaltılmış User-Agent'ındaki sistem parçaları; Android'deki Chrome masaüstü sitesi isterken Linux'unkini yazar. */
export const CHROME_PLATFORM = {
  mac: 'Macintosh; Intel Mac OS X 10_15_7',
  windows: 'Windows NT 10.0; Win64; x64',
  linux: 'X11; Linux x86_64',
} as const;

/** Chromium'lu sistemler (masaüstü, Android): Chrome'un kısaltılmış User-Agent'ı, sürümün yalnız ana numarası. */
export function chromeUserAgent(platform: string, chromeVersion: string | undefined): string {
  const major = /^\d+/.exec(chromeVersion ?? '')?.[0];
  return `Mozilla/5.0 (${platform}) AppleWebKit/537.36 (KHTML, like Gecko)${major ? ` Chrome/${major}.0.0.0` : ''} Safari/537.36`;
}

/** Android: WebView'in kendi User-Agent'ı modeli ve Android sürümünü taşır; ondan yalnız Chromium'un sürümü alınır. */
export function androidIconUserAgent(webViewUserAgent: string): string {
  return chromeUserAgent(CHROME_PLATFORM.linux, /\bChrome\/([\d.]+)/.exec(webViewUserAgent)?.[1]);
}

/**
 * iPhone ve iPad: iPad'deki Safari'nin masaüstü sınıfı User-Agent'ı (Safari macOS'un sürümünü 10_15_7'de dondurur). Safari'nin
 * sürümü WebView'in bildirdiği iOS sürümüdür; iPad'in WebView'i bildirmez, sürüm parçası o zaman yazılmaz.
 */
export function iosIconUserAgent(webViewUserAgent: string): string {
  const os = /\bOS (\d+)_(\d+)/.exec(webViewUserAgent);
  return `Mozilla/5.0 (${CHROME_PLATFORM.mac}) AppleWebKit/605.1.15 (KHTML, like Gecko)${os ? ` Version/${os[1]}.${os[2]}` : ''} Safari/605.1.15`;
}

/** Telefonda Capacitor'ın yerel HTTP'sine verilen başlıklar: verilmeyen User-Agent'ı ve dili Capacitor cihazdan doldurur. */
export function iconRequestHeaders(userAgent: string, extra: Record<string, string> = {}): Record<string, string> {
  return { 'User-Agent': userAgent, 'Accept-Language': ICON_ACCEPT_LANGUAGE, ...extra };
}
