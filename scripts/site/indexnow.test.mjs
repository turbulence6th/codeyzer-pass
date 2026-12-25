// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { explain, payload, readKey, sitemapUrls } from './indexnow.mjs';

const SITE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'site', 'pass.codeyzer.com');

describe('IndexNow (Bing)', () => {
  it('anahtar sitede tek yerde; public/<anahtar>.txt yalnız anahtarı içerir ve STATIC_FILES onu anar', () => {
    const key = readKey();
    expect(key).toMatch(/^[a-f0-9]{32}$/);
    expect(fs.readFileSync(path.join(SITE_DIR, 'public', `${key}.txt`), 'utf8')).toBe(key);
    const siteSource = fs.readFileSync(path.join(SITE_DIR, 'src', 'lib', 'site.ts'), 'utf8');
    expect(siteSource).toContain(`indexNowKey: '/${key}.txt'`);
  });

  it('anahtar biçimi denetlenir', () => {
    expect(() => readKey("export const INDEXNOW_KEY = 'kısa';")).toThrow(/IndexNow biçiminde değil/);
    expect(() => readKey('yok')).toThrow(/okunamadı/);
  });

  it('site haritasından adresler sırasıyla ve tekil', () => {
    const xml = `<urlset><url><loc>https://pass.codeyzer.com/tr/</loc><xhtml:link href="https://pass.codeyzer.com/en/"/></url>
      <url><loc> https://pass.codeyzer.com/en/ </loc></url><url><loc>https://pass.codeyzer.com/tr/</loc></url></urlset>`;
    expect(sitemapUrls(xml)).toEqual(['https://pass.codeyzer.com/tr/', 'https://pass.codeyzer.com/en/']);
  });

  it('gövde: alan adı, anahtar dosyasının adresi; başka alan adı ve boş liste reddedilir', () => {
    const body = payload(['https://pass.codeyzer.com/tr/'], 'abcdef0123456789');
    expect(body).toEqual({
      host: 'pass.codeyzer.com',
      key: 'abcdef0123456789',
      keyLocation: 'https://pass.codeyzer.com/abcdef0123456789.txt',
      urlList: ['https://pass.codeyzer.com/tr/'],
    });
    expect(() => payload(['https://screen.codeyzer.com/'], 'abcdef0123456789')).toThrow(/başka alan adı/);
    expect(() => payload([], 'abcdef0123456789')).toThrow(/adres yok/);
  });

  it('yanıtlar', () => {
    expect(explain(200)).toBe('kabul edildi');
    expect(explain(202)).toMatch(/daha sonra doğrulanacak/);
    expect(explain(403)).toMatch(/anahtar/);
    expect(explain(500)).toBe('beklenmeyen yanıt');
  });
});
