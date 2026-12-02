// @vitest-environment node
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { LOCALES } from '../../i18n';
import { NOTES_SHOWN } from '../../app/updates';
import { firstSummary, notesLocaleCandidates, parseReleaseSummary, releaseNotesFileName, SUMMARY_MAX } from '../../../desktop/src/releaseNotes';
import * as gate from '../../../scripts/yayin/surum-notlari.mjs';

/**
 * Sürüm notları dil başına dosya (MASAUSTU_UYGULAMASI.md 7.11): release-notes.<dil>.md sürüme ek dosya olarak yüklenir,
 * uygulama kullanıcının dilindekini (yoksa İngilizcesini) indirip başındaki özet bloğunu şeritte gösterir. Yayın betiği
 * (scripts/yayin/surum-notlari.mjs) aynı ayrıştırmayı taşır: ikisi aynı sonucu vermeli.
 */
const ROOT = path.join(__dirname, '..', '..', '..');

describe('özet bloğu', () => {
  const markdown = [
    '## Codeyzer Pass v4.0.1',
    '',
    '<!-- summary -->',
    '- **Eşitleme** uyandıktan sonra hemen sürer.',
    '- Eklentinin [listesi](https://example.com) açılır.',
    '  İkinci satır aynı maddenin devamı.',
    '* `Ayarlar` › Hakkında eklendi.',
    '<!-- /summary -->',
    '',
    '- Bu madde özetin dışında.',
  ].join('\n');

  it('yalnız işaretler arasındaki maddeler; markdown süsü sıyrılır, devam satırı birleşir', () => {
    expect(parseReleaseSummary(markdown)).toEqual([
      'Eşitleme uyandıktan sonra hemen sürer.',
      'Eklentinin listesi açılır. İkinci satır aynı maddenin devamı.',
      'Ayarlar › Hakkında eklendi.',
    ]);
  });

  it('blok yoksa ya da boşsa boş liste (şerit özetsiz çizilir); işaretler boşluğa, büyük harfe ve Windows satır sonuna dayanıklı', () => {
    expect(parseReleaseSummary('## başlık\n- madde')).toEqual([]);
    expect(parseReleaseSummary('<!-- summary -->\n<!-- /summary -->')).toEqual([]);
    expect(parseReleaseSummary('<!--Summary-->\r\n- Bir\r\n<!--  /SUMMARY  -->')).toEqual(['Bir']);
  });

  it('şeritte en çok birkaç madde; arayüzün sınırı ana süreçle aynı', () => {
    expect(SUMMARY_MAX).toBeGreaterThanOrEqual(2);
    expect(SUMMARY_MAX).toBeLessThanOrEqual(5);
    expect(NOTES_SHOWN).toBe(SUMMARY_MAX);
  });
});

describe('dosya adı ve diller', () => {
  it('dosya adı ve aday diller (kullanıcının dili, sonra İngilizce)', () => {
    expect(releaseNotesFileName('tr')).toBe('release-notes.tr.md');
    expect(notesLocaleCandidates('tr')).toEqual(['tr', 'en']);
    expect(notesLocaleCandidates('en')).toEqual(['en']);
  });
});

describe('adaylar birlikte istenir, sıra korunur', () => {
  const md = (item: string) => `<!-- summary -->\n- ${item}\n<!-- /summary -->`;

  it('bütün adaylar aynı anda istenir; kullanıcının dili İngilizce daha hızlı dönse de önce gelir', async () => {
    const started: string[] = [];
    const delays: Record<string, number> = { tr: 20, en: 0 };
    const read = (locale: string) =>
      new Promise<string | null>((resolve) => {
        started.push(locale);
        setTimeout(() => resolve(md(locale)), delays[locale]);
      });
    const result = firstSummary(['tr', 'en'], read);
    expect(started).toEqual(['tr', 'en']);
    expect(await result).toEqual(['tr']);
  });

  it('kullanıcının dilinde not yoksa, özetsizse ya da okunamazsa İngilizce; hiçbiri yoksa undefined', async () => {
    expect(await firstSummary(['tr', 'en'], async (locale) => (locale === 'tr' ? null : md('en')))).toEqual(['en']);
    expect(await firstSummary(['tr', 'en'], async (locale) => (locale === 'tr' ? '## özetsiz' : md('en')))).toEqual(['en']);
    expect(
      await firstSummary(['tr', 'en'], async (locale) => {
        if (locale === 'tr') throw new Error('ağ');
        return md('en');
      })
    ).toEqual(['en']);
    expect(await firstSummary(['tr', 'en'], async () => null)).toBeUndefined();
  });
});

describe('yayın betiğinin denetimi (scripts/yayin/surum-notlari.mjs)', () => {
  const summaryOf = (items: string[], version = '4.0.1') =>
    [`## Codeyzer Pass v${version}`, '', '<!-- summary -->', ...items.map((item) => `- ${item}`), '<!-- /summary -->', '', '- ayrıntı'].join('\n');
  const dirWith = (files: Record<string, string>): string => {
    const dir = mkdtempSync(path.join(tmpdir(), 'cz-notlar-'));
    for (const [name, content] of Object.entries(files)) writeFileSync(path.join(dir, name), content, 'utf8');
    return dir;
  };
  const full = (items = ['bir', 'iki'], version = '4.0.1') => Object.fromEntries(LOCALES.map((locale) => [gate.fileName(locale), summaryOf(items, version)]));

  it('dil listesini, özet ayrıştırmasını, dosya adını ve madde sınırını uygulamayla aynı okur', () => {
    expect(gate.parseLocales(readFileSync(path.join(ROOT, 'src', 'i18n', 'index.ts'), 'utf8'))).toEqual([...LOCALES]);
    for (const markdown of [summaryOf(['**Kalın** başlık.', '[Bağlantı](https://x) metni.']), '<!--Summary-->\r\n- Bir\r\n  devam\r\n<!-- /summary -->', 'özet yok']) {
      expect(gate.parseSummary(markdown)).toEqual(parseReleaseSummary(markdown));
    }
    expect(gate.SUMMARY_MAX).toBe(SUMMARY_MAX);
    expect(gate.fileName('tr')).toBe(releaseNotesFileName('tr'));
  });

  it('her dil, sürümü tutan başlık ve eşit özet: geçer; ilk dosya İngilizce (sürümün gövdesi)', () => {
    const result = gate.checkReleaseNotes(dirWith(full()), [...LOCALES], '4.0.1');
    expect(result.problems).toEqual([]);
    expect(result.files[0]).toBe('release-notes.en.md');
  });

  it('eksik dil, başka sürümün notu, özetsiz, fazla maddeli ya da dillerde farklı özet: yayın durur', () => {
    const missing = full();
    delete missing[gate.fileName('tr')];
    expect(gate.checkReleaseNotes(dirWith(missing), [...LOCALES], '4.0.1').problems.join('\n')).toContain('release-notes.tr.md');
    expect(gate.checkReleaseNotes(dirWith(full(['bir'], '4.0.0')), [...LOCALES], '4.0.1').problems.length).toBeGreaterThan(0);
    expect(gate.checkReleaseNotes(dirWith({ ...full(), [gate.fileName('en')]: '## Codeyzer Pass v4.0.1\n- madde' }), [...LOCALES], '4.0.1').problems.join()).toContain('release-notes.en.md');
    const many = Array.from({ length: SUMMARY_MAX + 1 }, (_, index) => `m${index}`);
    expect(gate.checkReleaseNotes(dirWith(full(many)), [...LOCALES], '4.0.1').problems.length).toBeGreaterThan(0);
    expect(gate.checkReleaseNotes(dirWith({ ...full(), [gate.fileName('en')]: summaryOf(['tek']) }), [...LOCALES], '4.0.1').problems.join()).toContain('farklı');
  });

  it('depodaki notlar (desktop/release-notes.<dil>.md) uygulamanın sürümüyle yayına hazır', () => {
    const { version } = JSON.parse(readFileSync(path.join(ROOT, 'desktop', 'package.json'), 'utf8'));
    expect(gate.checkReleaseNotes(path.join(ROOT, 'desktop'), [...LOCALES], version).problems).toEqual([]);
  });
});
