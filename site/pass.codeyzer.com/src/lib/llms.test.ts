import { describe, expect, it } from 'vitest';
import { getContent } from '../content';
import { LLMS_FULL_PATH, QUICK_ANSWER_LEAD, llmsFull, llmsIndex } from './llms';
import { EXPLAINER_PAGES, PAGES, pathFor } from './routes';
import { SITE, STATIC_FILES } from './site';

/**
 * `/llms.txt` ve `/llms-full.txt` (TANITIM_SITESI.md 12.10; Screen'deki düzen): yapay zekâ asistanları için site özeti,
 * llmstxt.org biçiminde. Derlemede içerikten üretilir: yeni iddia yazılmaz, sayfaların kendi başlıkları, açıklamaları,
 * SSS'si ve rehberleri aynen kullanılır.
 */
describe('llms.txt: yapay zekâ asistanları için site özeti', () => {
  const index = llmsIndex();
  const full = llmsFull();
  const en = getContent('en');
  const tr = getContent('tr');

  it('llmstxt.org biçimi: H1, özet alıntısı, bölümler; ad düz "Codeyzer Pass"', () => {
    expect(index.startsWith(`# Codeyzer Pass\n\n> ${en.home.meta.description}\n`)).toBe(true);
    for (const heading of ['## Pages', '## Türkçe', '## Optional']) expect(index).toContain(`\n${heading}\n`);
    for (const text of [index, full]) expect(text).not.toMatch(/Codeyzer Pass\s*:\s*(?:Parola|Password)/);
  });

  it('hızlı cevaplar ilk bölümden önce: "çalınabilir mi" ve ana sayfanın kısa SSS’si, SSS’in kendi cevaplarıyla', () => {
    const firstSection = index.indexOf('\n## ');
    const items = en.faq.groups.flatMap((group) => group.items);
    for (const id of [...QUICK_ANSWER_LEAD, ...en.home.faq.ids]) {
      const item = items.find((candidate) => candidate.id === id);
      const at = index.indexOf(`- **${item?.q}** `);
      expect(at, id).toBeGreaterThan(-1);
      expect(at, id).toBeLessThan(firstSection);
    }
  });

  it('her sayfa iki dilde başlığı ve açıklamasıyla listede; tam metne bağlantı var', () => {
    for (const page of PAGES) {
      expect(index).toContain(`[${en[page].meta.title}](${SITE.origin}${pathFor(page, 'en')}): ${en[page].meta.description}`);
      expect(index).toContain(`[${tr[page].meta.title}](${SITE.origin}${pathFor(page, 'tr')}): ${tr[page].meta.description}`);
    }
    expect(index).toContain(`](${SITE.origin}${LLMS_FULL_PATH})`);
    expect(index).not.toContain('yedek-acici');
  });

  it('tam metin: SSS’in bütün soruları, rehberlerin ve özelliklerin bütün bölümleri (İngilizce)', () => {
    for (const group of en.faq.groups) for (const item of group.items) expect(full).toContain(`\n### ${item.q}\n`);
    for (const page of EXPLAINER_PAGES) {
      expect(full).toContain(`\n## ${en[page].h1}\n`);
      for (const section of en[page].sections) expect(full).toContain(`\n### ${section.title}\n`);
    }
    for (const group of en.features.groups) expect(full).toContain(`\n### ${group.title}\n`);
  });

  it('bağlantılar mutlak, çözülmemiş jeton yok (asistan sayfanın dışında okur)', () => {
    for (const text of [index, full]) {
      expect(text).not.toMatch(/\]\((?!https?:|mailto:)/);
      expect(text).not.toMatch(/\{\w+\}/);
    }
  });
});
