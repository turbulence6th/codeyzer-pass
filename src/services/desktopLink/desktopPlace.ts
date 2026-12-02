import type { I18nParams, MsgId } from '../../i18n';
import { t } from '../../i18n/locale';

/**
 * Eklentinin metinlerinde masaüstü uygulamasının yeri. Tarayıcı uygulamayla aynı bilgisayarda çalışır: Chrome Mac'teyse
 * metin "Mac'te" der, Windows'ta ve Linux'ta "bilgisayarda" (uygulama orada bildirim alanında, Mac'te menü çubuğunda
 * yaşar). Yer adı cümleye ek almış sözcük olarak yerleştirilmez, çeviride kırılırdı (AGENTS.md 16.5): her yer için tam
 * cümle yazılır, `t` o anki dilde hangisinin gösterileceğini seçer.
 */
export interface DesktopPlace {
  mac: boolean;
  /** Mac'te ilk metin, diğer sistemlerde ikincisi; o anki dilde. */
  t(mac: MsgId, other: MsgId, params?: I18nParams): string;
}

export function desktopPlace(userAgent = typeof navigator === 'undefined' ? '' : navigator.userAgent): DesktopPlace {
  const mac = /Mac OS X|Macintosh/.test(userAgent);
  return { mac, t: (onMac, other, params) => t(mac ? onMac : other, params) };
}
