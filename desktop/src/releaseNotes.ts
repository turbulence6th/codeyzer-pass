import type { Locale } from '../../src/i18n';

/**
 * Sürüm notları, dil başına dosya (MASAUSTU_UYGULAMASI.md 7.11; düzen Codeyzer Screen'inki). Her GitHub sürümüne arayüz dili
 * başına bir not dosyası ek dosya olarak yüklenir: `release-notes.<dil>.md` (kaynağı `desktop/release-notes.<dil>.md`).
 * Uygulama yeni sürümü bulunca kullanıcının dilindekini ister (yoksa İngilizce) ve dosyanın başındaki özet bloğunu
 * güncelleme şeridinde gösterir:
 *
 *     <!-- summary -->
 *     - Kısa, kullanıcının gördüğü değişiklik.
 *     <!-- /summary -->
 *
 * Sürüm sayfasının gövdesi İngilizce dosyadır. Yayından önce `node scripts/yayin/surum-notlari.mjs denetle` her dilin
 * dosyasını ve özetlerin uyuşmasını denetler; betik bu ayrıştırmanın JS ikizini taşır, ikisinin aynı sonucu verdiği
 * `src/__tests__/desktop/releaseNotes.test.ts`'te sınanır.
 */

/** Şeritte gösterilecek en çok özet maddesi; denetleyici fazlasında yayını durdurur (kırpılmaz, yazar ne görüneceğini bilir). */
export const SUMMARY_MAX = 4;

export function releaseNotesFileName(locale: string): string {
  return `release-notes.${locale}.md`;
}

/** Denenecek diller, sırayla: kullanıcının dili, sonra İngilizce (tekrarsız). */
export function notesLocaleCandidates(locale: Locale): Locale[] {
  return locale === 'en' ? ['en'] : [locale, 'en'];
}

const SUMMARY_OPEN = /<!--\s*summary\s*-->/i;
const SUMMARY_CLOSE = /<!--\s*\/\s*summary\s*-->/i;
const BULLET = /^\s*[-*]\s+(.*)$/;

/** Markdown süsü sıyrılır: şerit düz metin çizer. */
function plain(text: string): string {
  return text
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Özet bloğundaki maddeler, sırasıyla ve kırpılmadan. Blok yoksa ya da boşsa boş liste: şerit özetsiz çizilir. Madde `-` ya
 * da `*` ile başlar; girintili devam satırı aynı maddeye eklenir.
 */
export function parseReleaseSummary(markdown: string): string[] {
  const text = (markdown ?? '').replace(/\r\n?/g, '\n');
  const open = SUMMARY_OPEN.exec(text);
  if (!open) return [];
  const rest = text.slice(open.index + open[0].length);
  const close = SUMMARY_CLOSE.exec(rest);
  if (!close) return [];
  const items: string[] = [];
  let current: string | null = null;
  const flush = (): void => {
    if (current !== null) {
      const item = plain(current);
      if (item) items.push(item);
    }
    current = null;
  };
  for (const line of rest.slice(0, close.index).split('\n')) {
    const bullet = BULLET.exec(line);
    if (bullet) {
      flush();
      current = bullet[1] ?? '';
    } else if (line.trim() === '') {
      flush();
    } else if (current !== null) {
      current += ` ${line.trim()}`;
    }
  }
  flush();
  return items;
}

/**
 * Adayların notları birlikte istenir (sırayla istemek yavaş ağda süre sınırlarını toplar), tercih sırasındaki ilk özetli
 * dosyanın maddeleri döner. undefined: hiçbirinde özet yok ya da alınamadı.
 */
export async function firstSummary<L extends string>(locales: readonly L[], read: (locale: L) => Promise<string | null>): Promise<string[] | undefined> {
  const texts = await Promise.all(locales.map((locale) => read(locale).catch(() => null)));
  for (const markdown of texts) {
    const items = markdown === null ? [] : parseReleaseSummary(markdown);
    if (items.length > 0) return items;
  }
  return undefined;
}
