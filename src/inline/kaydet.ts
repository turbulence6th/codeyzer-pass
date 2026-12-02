import { saveTokenOf } from './saveToken';
import { createSavePanel, SAVE_CSS } from './savePanel';
import { mount, send, trackVisibility } from './ui';

// Kaydetme önerisi (kaydet.html): içerik betiği bu sayfayı arka plan isteyince sağ üstte bir çerçevede açar.
// Bütün istekler arka plan çalışanına gider; yakalanan parola bu sayfaya gelmez. Adresin sonu önerinin tek kullanımlık
// işaretidir (inceleme bulgusu H16): istekler onu taşır, arka plan işareti ilk getiren çerçeveyi öneriye bağlar.
const panel = document.getElementById('panel') as HTMLElement;
const token = saveTokenOf(location.hash);
const view = createSavePanel(panel, {
  send: <T>(message: Record<string, unknown>) => send<T>({ ...message, token }),
  visibleFor: trackVisibility(panel),
});

addEventListener('keydown', (event) => {
  if (event.key === 'Escape') view.close();
});

void mount(SAVE_CSS, panel, view.load, 'kaydetme-boyut');
