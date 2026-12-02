/**
 * Eklentinin sayfadaki kabukları (overlay.ts): kök öğenin (html) doğrudan altındaki div'ler. Kabuğun eklentiyi ele veren
 * bir işareti yoktur; testler onu yerinden bulur.
 */
export const overlayHosts = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>(':root > div')];
