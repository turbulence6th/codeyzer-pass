import type { DialogPhase } from './dialogPhase';

/**
 * Kayıt formunun neyi gösterdiği: pencerenin evresi (dialogPhase.ts), hangi kayıt (sürümüyle), yeni kayıtta adın ilk
 * değeri ve kod önce mi.
 */
export interface FormSource {
  phase: DialogPhase;
  recordId?: string;
  hlc?: string;
  initialName?: string;
  otpFirst?: boolean;
}

/**
 * reset: formu baştan kur (düzenlemede kaydı çöz); reload: açık formdaki kayıt eşitlemeyle değişti, kullanıcı bir şey
 * yazmamış: yeni sürüm forma okunur (alanlar boşalmadan); stop: pencere kapanıyor, değerler geçiş bitene kadar görünür
 * kalır, bekleyen çözüm bırakılır; clear: pencere kayboldu, değerleri bırak; keep: dokunma.
 */
export type FormSourceAction = 'reset' | 'reload' | 'stop' | 'clear' | 'keep';

/**
 * dirty: formda kaydedilmemiş giriş var. Düzenlerken kayıt başka cihazdan gelen sürümle değişirse yazılanlar korunur:
 * form yeniden kurulsaydı kullanıcının yazdıkları sorusuz silinirdi. Kaydedince yalnız değiştirdiği alanlar güncel halin üstüne yazılır (recordEdit.ts › editOf).
 */
export function formSourceAction(previous: FormSource | undefined, next: FormSource, dirty = false): FormSourceAction {
  // Kapanırken form olduğu gibi kalır (pencere boşalarak kaybolmaz); kaybolunca parolası, kod anahtarı ve notu bellekte
  // kalmaz (AGENTS.md 1.4): bileşen kapalıyken de yerinde durur
  if (next.phase === 'closing') return previous?.phase === 'open' ? 'stop' : 'keep';
  if (next.phase === 'closed') return previous && previous.phase !== 'closed' ? 'clear' : 'keep';
  if (
    previous?.phase !== 'open' ||
    previous.recordId !== next.recordId ||
    previous.initialName !== next.initialName ||
    previous.otpFirst !== next.otpFirst
  )
    return 'reset';
  if (previous.hlc !== next.hlc) return dirty ? 'keep' : 'reload';
  return 'keep';
}
