import { describe, expect, it } from 'vitest';
import { MEASUREMENT_ID_PATTERN } from '../lib/consentScript';
import { LOCALES, type Locale } from '../lib/routes';
import { SITE, developerNameFor } from '../lib/site';
import { EXTERNAL_TOKENS } from '../lib/tokens';
import { RAW_CONTENT, getContent } from './index';
import type { ProseBlock, ProseSection } from './types';

/**
 * Sitenin ziyaret ölçümü (Google Analytics, yalnız onayla) ↔ gizlilik sayfası ve onay penceresi, iki dilde
 * (TANITIM_SITESI.md 12.7). Gizlilik sayfasının adresleri mağazalara ve Google'ın izin ekranına yazılı: "Web sitesi"
 * bölümü ölçümü eksik anlatırsa eksik beyan yanlış beyana döner. Uygulamada analitik yoktur ve sitenin metinleri ikisini
 * ayırır: ölçüm siteyi anlatır, uygulamanın "analitik yok" sözü olduğu gibi kalır.
 */

const T = {
  heading: { tr: 'Web sitesi', en: 'Website' },
  scope: {
    tr: 'Codeyzer Pass uygulamaları ve Chrome eklentisi analitik içermez',
    en: 'The Codeyzer Pass apps and the Chrome extension contain no analytics',
  },
  consentOnly: { tr: 'Ziyaret ölçümü yalnızca onay verirsen çalışır', en: 'Visit measurement runs only if you consent' },
  noLoad: {
    tr: 'Google Analytics’in kodu hiç yüklenmez, Google’a hiçbir istek gitmez',
    en: 'the Google Analytics code never loads, no request goes to Google',
  },
  duration: { tr: '2 yıl', en: '2 years' },
  basis: { tr: ['KVKK', 'açık rıza', 'GDPR', 'madde 6/1-a'], en: ['KVKK', 'explicit consent', 'GDPR', 'Article 6(1)(a)'] },
  processor: { tr: 'veri işleyen', en: 'processor' },
  retention: { tr: 'Google Analytics’te 2 ay saklanır', en: 'kept in Google Analytics for 2 months' },
  signals: { tr: 'Google sinyalleri', en: 'Google signals' },
  appCookies: { tr: 'Uygulamada yok.', en: 'None in the app.' },
  noAppAnalytics: { tr: 'Analitik yok', en: 'No analytics' },
} as const;

const blockTexts = (block: ProseBlock): string[] =>
  block.kind === 'p' ? [block.text] : block.kind === 'ul' ? block.items : [...block.head, ...block.rows.flat()];

const sectionText = (section: ProseSection | undefined) => (section?.blocks ?? []).flatMap(blockTexts).join('\n');

function website(locale: Locale, filled = false): ProseSection {
  const sections = (filled ? getContent(locale) : RAW_CONTENT[locale]).privacy.sections;
  const hits = sections.filter((section) => section.id === 'website');
  expect(hits, `${locale}: "Web sitesi" bölümü tam bir kez olmalı`).toHaveLength(1);
  return hits[0] as ProseSection;
}

describe('site analitiği (Google Analytics, yalnız onayla)', () => {
  it('ölçüm kimliği boş (ölçüm yok) ya da GA4 biçiminde', () => {
    if (SITE.gaMeasurementId !== '') expect(SITE.gaMeasurementId).toMatch(MEASUREMENT_ID_PATTERN);
  });

  it('Google’ın kullanım şartlarının istediği bağlantı politika adresidir: yalnız gizlilik ve destek sayfasında kullanılabilir', () => {
    expect(EXTERNAL_TOKENS).toContain('googlePartnerSites');
  });

  for (const locale of LOCALES) {
    describe(locale, () => {
      const chrome = RAW_CONTENT[locale].chrome;

      it('"Web sitesi" bölümü: kapsam yalnız site, onay şartı, onaysız hiçbir istek yok', () => {
        const section = website(locale);
        expect(section.heading).toBe(T.heading[locale]);
        const text = sectionText(section);
        expect(text).toContain(T.scope[locale]);
        expect(text).toContain('Google Analytics');
        expect(text).toContain(T.consentOnly[locale]);
        expect(text).toContain(T.noLoad[locale]);
      });

      it('"Web sitesi" bölümü: çerezlerin adları ve süreleri tabloda', () => {
        const tables = website(locale).blocks.filter((block) => block.kind === 'table');
        expect(tables).toHaveLength(1);
        const rows = tables[0]?.kind === 'table' ? tables[0].rows : [];
        expect(rows.map(([name]) => name.replace(/<[^>]+>/, '<…>'))).toEqual(['`_ga`', '`_ga_<…>`']);
        for (const [, detail] of rows) expect(detail).toContain(T.duration[locale]);
      });

      it('"Web sitesi" bölümü: KVKK ve GDPR’daki dayanak, Google veri işleyen, saklama süresi, sinyaller kapalı', () => {
        const text = sectionText(website(locale));
        for (const term of T.basis[locale]) expect(text).toContain(term);
        expect(text).toContain(T.processor[locale]);
        expect(text).toContain(T.retention[locale]);
        expect(text).toContain(T.signals[locale]);
        expect(text).toContain('({googlePartnerSites})');
        expect(text).toContain('({cloudflarePrivacy})');
        // Veri sorumlusu adıyla (KVKK'nın aydınlatma yükümlülüğü)
        expect(sectionText(website(locale, true))).toContain(developerNameFor(locale));
      });

      it('"Web sitesi" bölümü: pencerenin düğmelerini ve geri çekme yolunu (alt bilgideki düğme) adıyla anar', () => {
        const text = sectionText(website(locale));
        expect(text).toContain(`“${chrome.consent.accept}”`);
        expect(text).toContain(`“${chrome.consent.decline}”`);
        expect(text).toContain(`**${chrome.consent.footerLink}**`);
      });

      it('“Topladığımız veriler” tablosundaki çerez satırı uygulamayı ve siteyi ayırır', () => {
        const collected = RAW_CONTENT[locale].privacy.sections.find((section) => section.id === 'collected');
        const rows = (collected?.blocks ?? []).flatMap((block) => (block.kind === 'table' ? block.rows : []));
        const cookieRow = rows.find(([, detail]) => detail.includes('Google Analytics'));
        expect(cookieRow?.[1].startsWith(T.appCookies[locale])).toBe(true);
        expect(cookieRow?.[1]).toContain(`“${T.heading[locale]}”`);
      });

      it('giriş sitenin ölçümünü uygulamadan ayırır ve bölüme gönderir', () => {
        expect(RAW_CONTENT[locale].privacy.lead).toContain(`“${T.heading[locale]}”`);
      });

      it('uygulamanın sözü değişmedi: ana sayfanın güvenlik bandında “analitik yok”, gizlilik sayfasında uygulamanın analitiği yok', () => {
        expect(RAW_CONTENT[locale].home.safety.points).toContain(T.noAppAnalytics[locale]);
        const connections = RAW_CONTENT[locale].privacy.sections.find((section) => section.id === 'connections');
        expect(sectionText(connections)).not.toContain('Google Analytics');
      });

      it('onay penceresi: metinler dolu, iki seçenek ayrı, metin uygulamada analitik olmadığını söyler', () => {
        const consent = chrome.consent;
        for (const [key, value] of Object.entries(consent)) expect(value.trim(), `${locale}.${key}`).not.toBe('');
        expect(consent.accept).not.toBe(consent.decline);
        expect(consent.text).toContain('Google Analytics');
        expect(consent.text).toContain('Codeyzer Pass');
      });

      it('onay penceresi her sayfada görünür: metinlerinde bağlantı, adres ve biçim yok (bağlantıyı bileşen ekler)', () => {
        for (const [key, value] of Object.entries(chrome.consent)) {
          expect(value, `${locale}.${key}`).not.toMatch(/https?:\/\/|www\.|mailto:|\]\(|\{\w+\}|\*\*|`/);
        }
      });
    });
  }
});
