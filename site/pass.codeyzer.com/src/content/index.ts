import type { Locale } from '../lib/routes';
import { fillDeep } from '../lib/tokens';
import { en } from './en';
import { tr } from './tr';
import type { SiteContent } from './types';

/** Yazıldığı haliyle içerik (`{jeton}`lar dolmadan); testler bunu okur. */
export const RAW_CONTENT: Record<Locale, SiteContent> = { tr, en };

const filled = new Map<Locale, SiteContent>();

/** Sayfaların kullandığı içerik: jetonlar dile göre doldurulmuş (adresler, e-posta, geliştiricinin adı). */
export function getContent(locale: Locale): SiteContent {
  let content = filled.get(locale);
  if (!content) {
    content = fillDeep(RAW_CONTENT[locale], locale);
    filled.set(locale, content);
  }
  return content;
}
