/** Klavye kararları için sayfadan okunanlar (kararın kendisi saf: `vaultKeys.ts`). */

const TEXTLESS_INPUTS = new Set(['button', 'checkbox', 'color', 'file', 'image', 'radio', 'range', 'reset', 'submit']);

/** Yazı yazılan öğe mi (kısayollar ve ⌘C orada sistemin işine karışmaz). */
export function isEditable(element: EventTarget | Element | null): boolean {
  if (!(element instanceof HTMLElement)) return false;
  if (element.isContentEditable || element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement) return true;
  return element instanceof HTMLInputElement && !TEXTLESS_INPUTS.has(element.type);
}

/** Açık bir MUI penceresi (Dialog, Menu, Popover) var mı: kısayollar onun arkasındaki ekrana gitmez. */
export function modalOpen(): boolean {
  return document.querySelector('.MuiModal-root:not(.MuiModal-hidden)') !== null;
}

/** Sayfada ya da odaktaki yazı alanında seçili yazı var mı (varsa ⌘C sistemin kopyalamasıdır). */
export function textSelected(): boolean {
  const active = document.activeElement;
  if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) {
    try {
      if (active.selectionStart !== null && active.selectionStart !== active.selectionEnd) return true;
    } catch {
      // Seçimi olmayan girdi türü
    }
  }
  const selection = window.getSelection();
  return selection !== null && !selection.isCollapsed && selection.toString() !== '';
}
