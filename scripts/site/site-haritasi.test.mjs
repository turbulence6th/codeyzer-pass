// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { SCOPE, authUrl, describeSitemap, pickSite, pkce, sitemapEndpoint } from './site-haritasi.mjs';

describe('site haritasını gönderme (Search Console)', () => {
  it('izin adresi yalnız yazma kapsamını ister, yenileme jetonu ve PKCE ile', () => {
    const url = new URL(authUrl({ client_id: 'istemci' }, 'http://127.0.0.1:5000/', 'durum', 'meydan'));
    expect(url.searchParams.get('scope')).toBe(SCOPE);
    expect(SCOPE).toBe('https://www.googleapis.com/auth/webmasters');
    expect(url.searchParams.get('access_type')).toBe('offline');
    expect(url.searchParams.get('prompt')).toBe('consent');
    expect(url.searchParams.get('code_challenge')).toBe('meydan');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('state')).toBe('durum');
  });

  it('PKCE: doğrulayıcı ve meydan okuma base64url (+ / = yok), meydan okuma SHA-256 özeti', async () => {
    const { createHash } = await import('node:crypto');
    const { verifier, challenge } = pkce((n) => Buffer.alloc(n, 7));
    expect(verifier).toMatch(/^[A-Za-z0-9_-]{43,128}$/);
    expect(challenge).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(challenge).toBe(createHash('sha256').update(verifier).digest('base64url'));
  });

  it('mülk: alan adı mülkü alt alan adını kapsar; doğrulanmamış mülk seçilmez', () => {
    const entries = [
      { siteUrl: 'https://screen.codeyzer.com/', permissionLevel: 'siteOwner' },
      { siteUrl: 'sc-domain:codeyzer.com', permissionLevel: 'siteOwner' },
      { siteUrl: 'sc-domain:baska.com', permissionLevel: 'siteUnverifiedUser' },
    ];
    expect(pickSite(entries, 'https://pass.codeyzer.com/sitemap.xml')).toBe('sc-domain:codeyzer.com');
    expect(() => pickSite(entries, 'https://baska.com/sitemap.xml')).toThrow(/doğrulanmış mülk yok/);
    expect(() => pickSite(entries, 'https://pass.codeyzer.com/sitemap.xml', 'sc-domain:baska.com')).toThrow(/doğrulanmış mülk değil/);
    expect(pickSite(entries, 'https://screen.codeyzer.com/sitemap.xml', 'https://screen.codeyzer.com/')).toBe('https://screen.codeyzer.com/');
  });

  it('uç nokta: mülk ve site haritası adresi kodlanır', () => {
    expect(sitemapEndpoint('sc-domain:codeyzer.com', 'https://pass.codeyzer.com/sitemap.xml')).toBe(
      'https://www.googleapis.com/webmasters/v3/sites/sc-domain%3Acodeyzer.com/sitemaps/https%3A%2F%2Fpass.codeyzer.com%2Fsitemap.xml',
    );
  });

  it('durum satırları', () => {
    const lines = describeSitemap({
      path: 'https://pass.codeyzer.com/sitemap.xml',
      lastSubmitted: '2026-12-20T15:00:00Z',
      lastDownloaded: '2026-12-20T15:01:00Z',
      errors: '0',
      warnings: '0',
      contents: [{ type: 'web', submitted: '22' }],
    });
    expect(lines.join('\n')).toContain('Google okudu: 2026-12-20T15:01:00Z');
    expect(lines.join('\n')).toContain('adres: web 22');
  });
});
