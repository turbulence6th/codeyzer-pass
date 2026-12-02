import { afterEach, describe, expect, it } from 'vitest';
import { applyMobileContentSecurity, MOBILE_CSP } from '../../services/contentSecurity';
import { PlatformType } from '../../utils/platformUtil';

const politikalar = () => Array.from(document.head.querySelectorAll('meta[http-equiv="Content-Security-Policy"]'));

afterEach(() => {
  politikalar().forEach((meta) => meta.remove());
});

describe('Telefonun içerik güvenliği politikası (inceleme bulgusu G10)', () => {
  it('iOS ve Android’de açılışta eklenir; masaüstü, eklenti ve web kendi politikasını kullanır', () => {
    for (const platform of [PlatformType.IOS, PlatformType.ANDROID]) {
      applyMobileContentSecurity(platform);
      expect(politikalar().map((meta) => meta.getAttribute('content')), platform).toEqual([MOBILE_CSP]);
      politikalar().forEach((meta) => meta.remove());
    }
    for (const platform of [PlatformType.DESKTOP, PlatformType.CHROME_EXTENSION, PlatformType.WEB]) {
      applyMobileContentSecurity(platform);
      expect(politikalar(), platform).toHaveLength(0);
    }
  });

  it('dışarıdan betik, satır içi betik ve gömülü nesne yok; görseller yalnız uygulamadan ve data: adresinden', () => {
    const yonergeler = Object.fromEntries(MOBILE_CSP.split('; ').map((yonerge) => [yonerge.split(' ')[0], yonerge.split(' ').slice(1)]));
    expect(yonergeler['script-src']).toEqual(["'self'", 'capacitor://localhost']);
    expect(yonergeler['default-src']).toEqual(["'self'", 'capacitor://localhost']);
    expect(yonergeler['object-src']).toEqual(["'none'"]);
    expect(yonergeler['base-uri']).toEqual(["'none'"]);
    expect(yonergeler['img-src']).toEqual(["'self'", 'capacitor://localhost', 'data:']);
    expect(MOBILE_CSP).not.toMatch(/unsafe-eval|https?:|\*/);
  });
});
