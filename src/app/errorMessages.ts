import { UserError } from '../core/errors';
import { isMsgId, MsgId } from '../i18n';
import { t } from '../i18n/locale';

export const UNEXPECTED_ERROR: MsgId = 'Bir sorun çıktı. Yeniden dene.';

/**
 * Hatanın arayüzde gösterilecek iletisi, o anki dilde (inceleme bulgusu A7; AGENTS.md 16). Uygulamanın kullanıcı için
 * yazdığı hatanın (`UserError`) iletisi gösterilir: anahtarı katalogdaysa çevirisi, değilse (başka sürümden gelen metin)
 * olduğu gibi. Diğer hataların iletisi teknik ayrıntıdır: tarayıcının ya da yerel katmanın İngilizce iletisi ("Document is
 * not focused."), çekirdeğin iç hatası. Onların yerine genel ileti (ya da işin kendi iletisi, `fallback`; çevrilmiş metin)
 * gösterilir, ayrıntı günlüğe yazılır; kullanıcı hatasının teknik sebebi (`cause`) de günlüğe gider.
 */
export function messageOf(error: unknown, fallback?: string, log: (detail: unknown) => void = logError): string {
  if (error instanceof UserError && error.message) {
    if (error.cause !== undefined) log(error.cause);
    return isMsgId(error.key) ? t(error.key, error.params) : error.message;
  }
  log(error);
  return fallback ?? t(UNEXPECTED_ERROR);
}

/** Ana sürecin "vazgeçildi" kodu (desktop/src/systemAuth.ts › AuthCancelledError; köprüden kodla gelir). */
export const VERIFICATION_CANCELLED = 'dogrulama-iptal';

/**
 * Kullanıcı sistemin doğrulama sorusundan vazgeçti (Touch ID, Windows Hello, polkit penceresini kapattı ya da İptal'e
 * bastı): hata değildir, bildirim çıkmaz, ekran olduğu gibi kalır (ARAYUZ_KURALLARI.md 5.11). Ret ve tutmayan doğrulama
 * ("Kimlik doğrulanamadı.") bu değildir, söylenir.
 */
export function isVerificationCancelled(error: unknown): boolean {
  return error instanceof UserError && (error as { code?: unknown }).code === VERIFICATION_CANCELLED;
}

function logError(detail: unknown): void {
  console.error(detail);
}
