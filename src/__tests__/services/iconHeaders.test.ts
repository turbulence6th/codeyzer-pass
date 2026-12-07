// @vitest-environment node
/**
 * Site simgesi isteklerinin başlıkları (SITE_SIMGELERI.md 3.11 › Başlıklar): her platformda sıradan bir tarayıcınınki;
 * uygulamanın adı, cihazın modeli, işletim sisteminin gerçek sürümü ve kullanıcının dili gitmez.
 */
import { describe, expect, it } from 'vitest';
import {
  androidIconUserAgent,
  CHROME_PLATFORM,
  chromeUserAgent,
  ICON_ACCEPT_LANGUAGE,
  iconRequestHeaders,
  iosIconUserAgent,
} from '../../services/siteIcon/iconHeaders';

// WebView'lerin kendi User-Agent'ları (biçimleri gerçek; model ve derleme uydurma)
const ANDROID_WEBVIEW =
  'Mozilla/5.0 (Linux; Android 16; Ornek Model Build/AP3A.250101.001; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/158.0.8127.92 Safari/537.36';
const IPHONE_WEBVIEW = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
const IPAD_WEBVIEW = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)';

describe('site simgesi isteklerinin başlıkları', () => {
  it('Android: Chrome masaüstü sitesi isterken gönderdiği kısaltılmış User-Agent; model, Android sürümü ve WebView işareti gitmez', () => {
    const agent = androidIconUserAgent(ANDROID_WEBVIEW);
    expect(agent).toBe('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36');
    expect(agent).not.toMatch(/Android|Ornek|Build\/|; wv|8127/);
  });

  it("iPhone ve iPad: iPad'deki Safari'nin masaüstü sınıfı User-Agent'ı; sürüm iOS'tan, bilinmezse yazılmaz", () => {
    expect(iosIconUserAgent(IPHONE_WEBVIEW)).toBe(
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15'
    );
    expect(iosIconUserAgent(IPAD_WEBVIEW)).toBe('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Safari/605.1.15');
    expect(iosIconUserAgent(IPHONE_WEBVIEW)).not.toMatch(/iPhone|Mobile\//);
  });

  it("masaüstü: Chromium sürümünün yalnız ana numarası (gerçek Chrome gibi); sürüm bilinmezse Chrome parçası yazılmaz", () => {
    expect(chromeUserAgent(CHROME_PLATFORM.windows, '142.0.7444.59')).toBe(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36'
    );
    expect(chromeUserAgent(CHROME_PLATFORM.linux, undefined)).toBe('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Safari/537.36');
  });

  it("telefonda User-Agent ve dil her istekte verilir (verilmeyeni Capacitor cihazdan doldurur); isteğin kendi başlığı korunur", () => {
    const agent = androidIconUserAgent(ANDROID_WEBVIEW);
    expect(iconRequestHeaders(agent, { Accept: 'text/html' })).toEqual({ 'User-Agent': agent, 'Accept-Language': 'en-US,en;q=0.9', Accept: 'text/html' });
    expect(iconRequestHeaders(agent)).toEqual({ 'User-Agent': agent, 'Accept-Language': ICON_ACCEPT_LANGUAGE });
  });

  it('uygulamanın adı hiçbir başlıkta yok', () => {
    const all = [androidIconUserAgent(ANDROID_WEBVIEW), iosIconUserAgent(IPHONE_WEBVIEW), ...Object.values(CHROME_PLATFORM).map((p) => chromeUserAgent(p, '142')), ICON_ACCEPT_LANGUAGE];
    for (const value of all) expect(value).not.toMatch(/codeyzer|pass/i);
  });
});
