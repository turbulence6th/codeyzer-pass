/** Formu kapatma isteğinin kaynağı: pencerenin dışına tıklama, Escape ya da kapat ve Vazgeç düğmeleri. */
export type CloseReason = 'backdropClick' | 'escapeKeyDown' | 'button';

/**
 * Kaydedilmemiş girişi olan formun kapatılması. Pencerenin dışına tıklamak formu hiç kapatmaz (masaüstünde kolayca
 * yanlışlıkla olur); Escape ve kapat düğmeleri değişiklik varsa önce sorar. Üretilen parola sitede kullanılmış olabilir:
 * form sorusuz kapanırsa o parola hiçbir yerde kalmaz.
 */
export function closeAction(reason: CloseReason, dirty: boolean): 'ignore' | 'confirm' | 'close' {
  if (reason === 'backdropClick') return 'ignore';
  return dirty ? 'confirm' : 'close';
}

/** Formun herhangi bir alanı ilk halinden farklı mı. */
export function formChanged<T extends object>(initial: T, current: T): boolean {
  return (Object.keys(initial) as (keyof T)[]).some((name) => initial[name] !== current[name]);
}
