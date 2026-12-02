import { parseListHash } from './hash';
import { createPanel, PANEL_CSS } from './panel';
import { createClickGuard, keyboardNavigation, mount, send } from './ui';

// Alan içi hesap listesi (inline.html): içerik betiği bu sayfayı giriş alanının altında bir çerçevede açar;
// adresin sonu listeyi isteyen alanın belgesi, kipi, çerçevesi ve klavye anahtarıdır (hash.ts). Bütün istekler arka
// plan çalışanına gider. Klavyeyle seçim yalnız kutudaki ↓ ile başlar (ui.ts › createClickGuard).
const panel = document.getElementById('panel') as HTMLElement;
const { pageId, mode, frameId, key } = parseListHash(location.hash);
const keyboard = keyboardNavigation(panel, () => view.close());
const guard = createClickGuard(panel, { keyboardKey: key, onKeyboard: () => keyboard.focusFirst() });
const view = createPanel(panel, { send, pageId, frameId, mode, refusal: guard.refusal });

addEventListener('keydown', (event) => {
  if (event.key === 'Escape') view.close();
});

void mount(PANEL_CSS, panel, view.load, 'satir-ici-boyut');
