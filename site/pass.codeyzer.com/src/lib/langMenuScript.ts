/**
 * Dil menüsü (`components/LangSwitcher.astro`) bir `<details>`: betiksiz de çalışır, özet açar ve kapar, seçenekler
 * düz bağlantıdır. Bu betik açılır menülerden beklenen iki kapanışı ekler: menünün dışına tıklama ve Esc (odak
 * menünün içindeyse özete döner, klavyeyle açan yerini kaybetmesin). Codeyzer Screen'in sitesindekinin aynısı.
 *
 * Öznitelik adı tek yerde: bileşen bunu basar, betik bunu arar (bir harf farkı kapanışı sessizce öldürürdü).
 */
export const LANG_MENU_ATTR = 'data-lang-menu';

export function langMenuScript(): string {
  return `(function () {
  function openMenus() {
    return Array.prototype.slice.call(document.querySelectorAll('details[${LANG_MENU_ATTR}][open]'));
  }
  document.addEventListener('click', function (e) {
    openMenus().forEach(function (d) {
      if (!d.contains(e.target)) d.open = false;
    });
  });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    openMenus().forEach(function (d) {
      var inside = d.contains(document.activeElement);
      d.open = false;
      var s = inside ? d.querySelector('summary') : null;
      if (s) s.focus();
    });
  });
})();`;
}
