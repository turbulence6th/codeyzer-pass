import type { APIRoute } from 'astro';
import { LOCALES, LOCALE_META, PAGES, pathFor, xDefaultFor } from '../lib/routes';
import { SITE } from '../lib/site';

/** Her sayfa her dilde, diğer dildeki eşleriyle (hreflang) ve x-default'uyla; adres tablosundan türer. */
export const GET: APIRoute = () => {
  const absolute = (path: string) => new URL(path, SITE.origin).href;
  const urls = PAGES.flatMap((page) => {
    const alternates = [
      ...LOCALES.map((locale) => ({ lang: LOCALE_META[locale].hreflang, href: absolute(pathFor(page, locale)) })),
      { lang: 'x-default', href: absolute(xDefaultFor(page)) },
    ];
    const links = alternates
      .map((alt) => `    <xhtml:link rel="alternate" hreflang="${alt.lang}" href="${alt.href}"/>`)
      .join('\n');
    return LOCALES.map(
      (locale) =>
        `  <url>\n    <loc>${absolute(pathFor(page, locale))}</loc>\n    <lastmod>${SITE.contentUpdated}</lastmod>\n${links}\n  </url>`,
    );
  }).join('\n');
  const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls}
</urlset>
`;
  return new Response(body, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
