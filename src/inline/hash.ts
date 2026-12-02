import type { InlineMode } from '../background/inline';

/**
 * Liste çerçevesinin (inline.html) adresinin sonu: listeyi isteyen alanın belgesi (sayfa kimliği), kipi, çerçevesi ve
 * listenin klavye anahtarı. Liste her zaman sekmenin en üst çerçevesinde açılır; alan bir alt çerçevedeyse (Apple'ın ve
 * Ubisoft'un giriş formu) arka plan liste ve doldurma isteklerini o çerçeveye yollar. Çerçeve numarası gizli değildir;
 * isteğin geçmesi için o çerçevedeki içerik betiğinin sayfa kimliği tutmalıdır.
 * Anahtar (key): listeyi açan içerik betiğinin her liste için ürettiği rastgele değer. Kutuda ↓'a basılınca içerik betiği
 * onu listeye yollar (frameNotice.ts › klavye); sayfa adresi göremez (çerçeve kapalı gölge kökünde, adres başka kökenin),
 * klavyeyle seçimi kendisi başlatamaz (inceleme bulgusu H13).
 * Biçim: "kimlik", "kimlik:kod", "kimlik::12" (12 numaralı çerçevenin giriş alanı), "kimlik:kod:12", sonda anahtar:
 * "kimlik:::anahtar", "kimlik:kod:12:anahtar".
 */
export interface ListTarget {
  pageId: string;
  mode: InlineMode;
  frameId: number;
  key?: string;
}

export function listHash(target: ListTarget): string {
  const parts = [target.pageId, target.mode === 'kod' ? 'kod' : '', target.frameId > 0 ? String(target.frameId) : '', target.key ?? ''];
  while (parts.length > 1 && parts[parts.length - 1] === '') parts.pop();
  return parts.join(':');
}

export function parseListHash(hash: string): ListTarget {
  const [pageId = '', kind = '', frame = '', key = ''] = hash.replace(/^#/, '').split(':');
  const frameId = /^\d{1,15}$/.test(frame) ? Number(frame) : 0;
  return { pageId, mode: kind === 'kod' ? 'kod' : 'giris', frameId, ...(/^[0-9a-f]{32}$/.test(key) && { key }) };
}
