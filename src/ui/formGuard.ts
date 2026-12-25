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

/**
 * Formdan başka bir pencereye geçiş (Kodlar ekranında görselden Google Authenticator'ın aktarma kodu okununca form kapanır,
 * aktarma açılır): kapatma gibi, kaydedilmemiş giriş varsa önce sorulur; yazılanlar sorusuz kaybolmaz.
 */
export function handoffAction(dirty: boolean): 'confirm' | 'handoff' {
  return dirty ? 'confirm' : 'handoff';
}

/**
 * Kaydet: düzenlemede hiçbir alan değişmediyse yazmadan kapatır. Kayıt yalnız kullanıcının değişikliğiyle yazılır
 * (AGENTS.md, KASA_VE_ANAHTARLAR.md 3.6): değişikliksiz kaydetme yeni bir sürüm (hlc) yazar, başka cihazda henüz
 * eşitlenmemiş bir düzenlemeyi "son yazan kazanır" kuralıyla ezerdi.
 */
export function saveAction(form: { editing: boolean; dirty: boolean }): 'save' | 'close' {
  return form.editing && !form.dirty ? 'close' : 'save';
}
