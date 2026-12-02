// Sayfadaki bütün kutuların o anki değerleri (gölge DOM içindekiler ve gizli olanlar dahil): eklentinin neyi
// doldurduğunu, neye dokunmadığını görmek için. Parolalar "Parolaları göster" işaretlenene kadar gizli.
(() => {
  const panel = document.getElementById('alanlar');
  if (!panel) return;
  const body = panel.querySelector('tbody');
  const reveal = panel.querySelector('#goster');
  const escape = (text) => text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
  const SKIP = ['checkbox', 'radio', 'submit', 'button', 'image', 'reset'];

  function inputs(root, found = []) {
    for (const element of root.querySelectorAll('*')) {
      if (element instanceof HTMLInputElement && !SKIP.includes(element.type) && !element.closest('#alanlar')) found.push(element);
      if (element.shadowRoot) inputs(element.shadowRoot, found);
    }
    return found;
  }

  function visible(input) {
    if (input.type === 'hidden') return false;
    if (input.checkVisibility && !input.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
    const box = input.getBoundingClientRect();
    return box.width > 3 && box.height > 3 && box.right > 0 && box.bottom > 0;
  }

  function secret(input) {
    return input.type === 'password' || getComputedStyle(input).getPropertyValue('-webkit-text-security') === 'disc';
  }

  function render() {
    body.innerHTML = inputs(document)
      .map((input) => {
        const shown = !input.value
          ? '<span class="soluk">boş</span>'
          : secret(input) && !reveal.checked
            ? '•'.repeat(input.value.length)
            : escape(input.value);
        return `<tr class="${visible(input) ? '' : 'gizli-alan'}"><td>${escape(input.name || input.id || '(adsız)')}</td><td>${input.type}</td><td>${visible(input) ? 'görünür' : 'gizli'}</td><td>${shown}</td></tr>`;
      })
      .join('');
  }

  render();
  document.addEventListener('input', render, true);
  reveal.addEventListener('change', render);
  setInterval(render, 500);
})();

// Gönderilen değerlerin tablosunda parolayı göster / gizle
for (const toggle of document.querySelectorAll('[data-goster]')) {
  toggle.addEventListener('change', () => {
    for (const cell of document.querySelectorAll('[data-sifre]')) cell.textContent = toggle.checked ? cell.dataset.sifre : '•'.repeat(cell.dataset.sifre.length);
  });
}
