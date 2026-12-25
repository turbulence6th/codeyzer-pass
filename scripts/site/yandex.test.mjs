// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { apiResult, findHost, hostUrl, metaTag, recrawlAll, recrawlTargets } from './yandex.mjs';

const SITE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'site', 'pass.codeyzer.com');

describe('Yandex Webmaster', () => {
  it('site adresi Yandex biçiminde: kapı numarası açık', () => {
    expect(hostUrl('https://pass.codeyzer.com')).toBe('https://pass.codeyzer.com:443');
    expect(hostUrl('https://pass.codeyzer.com/')).toBe('https://pass.codeyzer.com:443');
    expect(hostUrl('http://ornek.com')).toBe('http://ornek.com:80');
  });

  it('kayıtlı siteler arasından köken bulunur', () => {
    const hosts = [
      { host_id: 'https:screen.codeyzer.com:443', ascii_host_url: 'https://screen.codeyzer.com/' },
      { host_id: 'https:pass.codeyzer.com:443', ascii_host_url: 'https://pass.codeyzer.com/' },
    ];
    expect(findHost(hosts, 'https://pass.codeyzer.com')?.host_id).toBe('https:pass.codeyzer.com:443');
    expect(findHost(hosts, 'https://codeyzer.com')).toBeUndefined();
  });

  it('yeniden tarama yalnız sitenin kendi adresleri', () => {
    expect(recrawlTargets(['https://pass.codeyzer.com/tr/'], 'https://pass.codeyzer.com')).toEqual(['https://pass.codeyzer.com/tr/']);
    expect(() => recrawlTargets(['https://screen.codeyzer.com/'], 'https://pass.codeyzer.com')).toThrow(/başka alan adı/);
  });

  it('doğrulama etiketi sitenin her sayfasının başlığında (Base.astro, SITE.yandexVerification)', () => {
    const site = fs.readFileSync(path.join(SITE_DIR, 'src', 'lib', 'site.ts'), 'utf8');
    const uin = /yandexVerification: '([0-9a-f]+)'/.exec(site)?.[1];
    expect(uin).toMatch(/^[0-9a-f]{16}$/);
    expect(metaTag(uin)).toBe(`<meta name="yandex-verification" content="${uin}" />`);
    const base = fs.readFileSync(path.join(SITE_DIR, 'src', 'layouts', 'Base.astro'), 'utf8');
    expect(base).toContain('<meta name="yandex-verification" content={SITE.yandexVerification} />');
  });

  it('JSON olmayan hata cevabı (vekil sunucunun HTML sayfası) durum koduyla hata verir, ayrıştırma hatasıyla değil', () => {
    expect(() => apiResult('GET', '/user', { ok: false, status: 502 }, '<html>Bad Gateway</html>')).toThrow(/GET \/user: 502 <html>Bad Gateway<\/html>/);
    expect(() => apiResult('GET', '/user', { ok: true, status: 200 }, 'bozuk')).toThrow(/GET \/user: 200 cevap JSON değil/);
    expect(apiResult('GET', '/user', { ok: true, status: 200 }, '{"user_id":7}')).toEqual({ user_id: 7 });
    expect(apiResult('POST', '/x', { ok: true, status: 204 }, '')).toEqual({});
    try {
      apiResult('POST', '/x', { ok: false, status: 429 }, '{"error_code":"QUOTA_EXCEEDED","error_message":"kota"}');
    } catch (e) {
      expect(e.code).toBe('QUOTA_EXCEEDED');
      expect(e.message).toBe('POST /x: 429 QUOTA_EXCEEDED kota');
    }
  });

  it('yeniden taramada sıraya konamayan adres sayılır (komut hatayla biter); kota dolunca durur', async () => {
    const log = [];
    const failed = await recrawlAll(['a', 'b', 'c'], async (url) => {
      if (url === 'b') throw Object.assign(new Error('olmadı'), { code: 'X' });
    }, (line) => log.push(line));
    expect(failed).toBe(1);
    expect(log).toEqual(['✓ sıraya kondu: a', '✗ b: olmadı', '✓ sıraya kondu: c']);
    const quota = await recrawlAll(['a', 'b'], async () => {
      throw Object.assign(new Error('kota'), { code: 'QUOTA_EXCEEDED' });
    }, () => undefined);
    expect(quota).toBe(2);
  });
});
