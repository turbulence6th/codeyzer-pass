import { t } from '../i18n/locale';

/**
 * Telefonların destek e-postası (kullanıcının kararı, 9 Aralık 2026; MASAUSTU_UYGULAMASI.md 7.12 › Telefonlar): Ayarlar › Destek
 * e-posta uygulamasını açar, postayı ve ekran görüntüsünü kullanıcı kendisi gönderir. Uygulama hiçbir şey göndermediği için App
 * Store'un, Play'in ve AppGallery'nin "veri toplanmaz" beyanları değişmez. Masaüstünde uygulama içi form vardır (feedback.ts).
 */
export const SUPPORT_EMAIL = 'support@codeyzer.com';

/** Postaya önceden yazılan bilgi: kasadan, cihaz listesinden ya da ayarlardan hiçbir şey girmez. */
export interface SupportMailContext {
  /** Uygulamanın sürümü (ör. 4.0.5); alınamazsa boş. */
  version: string;
  /** İşletim sisteminin adı (ör. Android); bilinmiyorsa boş. */
  system: string;
}

/**
 * E-posta uygulamasını açan bağlantı (RFC 6068): alıcı destek adresi, konu uygulamanın dilinde, gövde kullanıcının yazacağı boş
 * satırlarla başlar, sonda uygulamanın sürümü ve sistemi. Satır sonu CRLF, kodlama `encodeURIComponent` (boşluk %20; `+`
 * mailto'da boşluk sayılmaz).
 */
export function supportMailUrl(context: SupportMailContext): string {
  const app = ['Codeyzer Pass', context.version].filter(Boolean).join(' ');
  const info = [app, context.system].filter(Boolean).join(' · ');
  const body = ['', '', '', '--', info].join('\r\n');
  return `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(t('Codeyzer Pass geri bildirimi'))}&body=${encodeURIComponent(body)}`;
}
