/**
 * Eklentinin doldurduğu kutular: kutu ve yazılan değer (fill.ts yazarken işaretler). Kaydetme önerisi var olan kaydı
 * ancak kullanıcının yazdığı ya da eklentinin doldurduğu kullanıcı adıyla günceller (capture.ts, inceleme bulgusu H16).
 * Eklentinin olayları sayfanınkiler gibi güvenilmezdir (isTrusted false): ayırt etmenin yolu bu işarettir. Sayfa değeri
 * sonradan değiştirirse işaret tutmaz. Yalnız içerik betiğinin dünyasında, bellekte; sayfa göremez.
 */
const filled = new WeakMap<HTMLInputElement, string>();

/** Yazmadan hemen sonra: kutunun o anki değeri (tarayıcı e-posta kutusunda boşlukları atar). */
export function markFilled(input: HTMLInputElement): void {
  filled.set(input, input.value);
}

/** Kutudaki değer eklentinin yazdığı mı (o andan beri değişmedi). */
export function filledByExtension(input: HTMLInputElement): boolean {
  return input.value !== '' && filled.get(input) === input.value;
}
