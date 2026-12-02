import { parentOf } from '../../contentScript/visibility';

/**
 * happy-dom'da sayfa düzeni yok (boyut hep 0, offsetParent tanımsız): görünürlük satır içi stilden, hidden
 * niteliğinden ve data-gizli'den okunur. Gerçek görünürlük denetimi tarayıcı testlerinde (src/__tests__/tarayici).
 */
export function testVisible(element: HTMLElement): boolean {
  if (element instanceof HTMLInputElement && element.type === 'hidden') return false;
  for (let node: Element | null = element; node; node = parentOf(node)) {
    const html = node as HTMLElement;
    if (html.hidden || html.style?.display === 'none' || html.style?.visibility === 'hidden' || html.hasAttribute('data-gizli')) {
      return false;
    }
  }
  return true;
}
