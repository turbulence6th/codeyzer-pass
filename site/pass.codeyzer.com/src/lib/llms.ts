import { getContent } from '../content';
import { headingOf, type ExplainerContent, type FeaturesContent, type FaqContent, type TwoColumnTable } from '../content/types';
import { EXPLAINER_PAGES, LOCALES, LOCALE_META, PAGES, ROOT_PATH, pathFor, type Locale } from './routes';
import { SITE, STATIC_FILES, supportMailto } from './site';

/**
 * `/llms.txt` ve `/llms-full.txt`: yapay zekâ asistanları için site özeti (https://llmstxt.org; Screen'deki düzen,
 * TANITIM_SITESI.md 12.10). Derlemede sitenin içeriğinden üretilir: yeni iddia yazılmaz, sayfaların kendi başlıkları,
 * açıklamaları, SSS'leri ve rehberleri aynen kullanılır (içerik değişince özet de değişir). Yalnız bölüm başlıkları ve
 * birkaç bağlantı etiketi buraya özgüdür. İngilizce: asistanlar çoğunlukla İngilizce okur; Türkçe sayfalar bağlantı
 * olarak listelenir. Statik dosyadır, sayfalardan bağlanmaz; site haritasında yoktur.
 * Kapılar: `llms.test.ts` (biçim, tek kaynak, mutlak bağlantı) ve `scripts/check-rendered.mjs` (bağlantılar derlenmiş).
 */

export const LLMS_PATH = '/llms.txt';
export const LLMS_FULL_PATH = '/llms-full.txt';

const LANG: Locale = 'en';
/** Hızlı cevapların başındaki sorular (SSS kimlikleri); ardından ana sayfanın kısa SSS'si. */
export const QUICK_ANSWER_LEAD = ['steal', 'sync-without-server'] as const;
const abs = (path: string): string => new URL(path, SITE.origin).href;

/** Metni sayfanın dışında okunur kılar: site içi bağlantılar mutlak olur, `**`/`` ` `` biçimi Markdown'da kalır. */
function standalone(text: string): string {
  return text.replace(/\]\((\/[^)\s]*)\)/g, (_m, path: string) => `](${abs(path)})`);
}

/** `**kalın**` başlık içinde gereksiz: düz metin. */
const plain = (text: string): string => text.replace(/\*\*/g, '');

function tableLines(table: TwoColumnTable): string[] {
  return table.rows.map(([name, detail]) => `- ${standalone(name)}: ${standalone(detail)}`);
}

/** `/llms.txt`: ürün özeti, hızlı cevaplar, sayfalar, Türkçe sayfalar. */
export function llmsIndex(): string {
  const c = getContent(LANG);
  const out: string[] = ['# Codeyzer Pass', '', `> ${c.home.meta.description}`, ''];
  out.push(c.home.platforms.title, '', c.home.platforms.lead, '');
  for (const item of c.home.platforms.groups.flatMap((group) => group.items)) {
    out.push(`- ${item.name}: ${item.detail}. ${item.links.map((link) => `[${link.ariaLabel ?? link.label}](${link.href})`).join(', ')}`);
  }

  // Hızlı cevaplar özetin başında, ilk bölüm başlığından önce (llmstxt.org: ayrıntı bloğu başlıksız): asistan dosyanın
  // yalnız başını okusa da en sık sorulanların cevabını görür. "Parolalarım çalınabilir mi?" ana sayfada güvenlik
  // bandının kendisi olduğu için kısa SSS'de yok; burada başta.
  const all = c.faq.groups.flatMap((group) => group.items);
  out.push('', 'Quick answers:', '');
  for (const id of [...new Set([...QUICK_ANSWER_LEAD, ...c.home.faq.ids])]) {
    const item = all.find((candidate) => candidate.id === id);
    if (item) out.push(`- **${item.q}** ${standalone(item.a)}`);
  }

  out.push('', '## Pages', '');
  for (const page of PAGES) {
    const meta = c[page].meta;
    out.push(`- [${meta.title}](${abs(pathFor(page, LANG))}): ${meta.description}`);
  }

  for (const locale of LOCALES.filter((other) => other !== LANG)) {
    const other = getContent(locale);
    out.push('', `## ${LOCALE_META[locale].label}`, '');
    for (const page of PAGES) {
      const meta = other[page].meta;
      out.push(`- [${meta.title}](${abs(pathFor(page, locale))}): ${meta.description}`);
    }
  }

  out.push('', '## Optional', '');
  out.push(`- [Full text for LLMs: FAQ, guides and features](${abs(LLMS_FULL_PATH)})`);
  out.push(`- [security.txt](${abs(STATIC_FILES.securityTxt)})`);
  out.push(`- [Support: ${SITE.supportEmail}](${supportMailto()})`);
  out.push('');
  return out.join('\n');
}

function faqText(faq: FaqContent): string[] {
  const out: string[] = ['', `## ${faq.h1}`];
  for (const group of faq.groups) {
    for (const item of group.items) out.push('', `### ${item.q}`, '', standalone(item.a));
  }
  return out;
}

function explainerText(explainer: ExplainerContent): string[] {
  const out: string[] = ['', `## ${explainer.h1}`, '', standalone(explainer.lead)];
  for (const section of explainer.sections) {
    out.push('', `### ${section.title}`, '');
    for (const paragraph of section.body ?? []) out.push(standalone(paragraph), '');
    section.items?.forEach((item, index) => out.push(`${section.ordered ? `${index + 1}.` : '-'} ${standalone(item)}`));
    if (section.table) out.push(...tableLines(section.table));
    if (section.note) out.push('', `Note: ${standalone(section.note)}`);
  }
  return out;
}

function featuresText(features: FeaturesContent): string[] {
  const out: string[] = ['', `## ${features.h1}`, '', features.lead];
  for (const group of features.groups) {
    out.push('', `### ${group.title}`, '', group.lead, '');
    for (const item of group.items) out.push(`- **${item.title}:** ${standalone(item.body)}`);
    if (group.table) out.push(...tableLines(group.table));
  }
  return out;
}

/** `/llms-full.txt`: SSS'nin, rehberlerin ve özelliklerin tam metni (İngilizce). */
export function llmsFull(): string {
  const c = getContent(LANG);
  const out: string[] = ['# Codeyzer Pass: full text for LLMs', '', `> ${c.home.meta.description}`, ''];
  out.push(`Site: ${abs(ROOT_PATH)} · Summary: ${abs(LLMS_PATH)} · ${plain(headingOf(c, 'home'))}`);
  out.push(...faqText(c.faq));
  for (const page of EXPLAINER_PAGES) out.push(...explainerText(c[page]));
  out.push(...featuresText(c.features));
  out.push('');
  return out.join('\n');
}
