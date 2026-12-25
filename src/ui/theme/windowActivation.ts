/** Pencerenin kullanılan kısmı (testte sahtesi verilir). */
interface ActivationWindow {
  addEventListener(type: 'focus' | 'blur', listener: () => void): void;
  removeEventListener(type: 'focus' | 'blur', listener: () => void): void;
}

/** Belgenin kullanılan kısmı. */
interface ActivationDocument {
  hasFocus(): boolean;
  documentElement: { dataset: Record<string, string | undefined> };
}

/** Gecikme ve kare zamanlayıcısı (testte elle ilerleyen sahtesi verilir). */
export interface ActivationClock {
  /** `fn`'i `ms` sonra çalıştırır; dönen işlev iptal eder. */
  after(ms: number, fn: () => void): () => void;
  nextFrame(fn: () => void): void;
}

const browserClock: ActivationClock = {
  after(ms, fn) {
    const id = setTimeout(fn, ms);
    return () => clearTimeout(id);
  },
  nextFrame(fn) {
    requestAnimationFrame(fn);
  },
};

/**
 * Odak gidince grileşmeden önceki bekleme. Bir anlık odak kaybında (sistemin kısa süre odağı alan bir öğesi) gri gelip
 * gidiyordu: kullanıcı Mac'te "gelgitli bir yanma" gördü (25 Aralık 2026). Odak dönünce renk beklemeden geri gelir.
 */
export const INACTIVE_DELAY_MS = 150;

/**
 * Pencere odağını sayfanın köküne yazar: `<html data-window-inactive="true|false">`. macOS'ta odak gidince temadaki kural
 * vurgu renklerini griye çevirir (tokens.ts `accent`, ARAYUZ_KURALLARI.md 5.6). Chromium `:window-inactive`'i bilmez;
 * sinyal `document.hasFocus()`. Dinleyiciler pencerede ve capture'sız: capture'lı `blur` sayfadaki her girdinin odak
 * kaybında da gelirdi. Yine de olaya değil `hasFocus()`'a bakılır. Grileşme `INACTIVE_DELAY_MS` bekler, odağa dönüş
 * beklemez. Renk değişirken iki kare boyunca `data-window-switching` geçişleri kapatır: bazı denetimler rengini 250 ms'de
 * soldurur, bazıları anında değiştirir, birlikte dalga gibi görünüyordu; yerel macOS denetimleri de bir anda döner.
 * Grileşmeyen platformda (`dims` false) hiçbir şey kurmaz. Dönüş: dinleyicileri söker ve işaretleri kaldırır.
 */
export function watchWindowActivation(
  dims: boolean,
  win: ActivationWindow = window,
  doc: ActivationDocument = document,
  clock: ActivationClock = browserClock,
): () => void {
  if (!dims) return () => undefined;
  const root = doc.documentElement;
  let pending: (() => void) | undefined;
  let switchId = 0;
  let stopped = false;
  const write = (inactive: boolean) => {
    const value = String(inactive);
    if (root.dataset.windowInactive === value) return;
    root.dataset.windowInactive = value;
    const id = ++switchId;
    root.dataset.windowSwitching = 'true';
    clock.nextFrame(() =>
      clock.nextFrame(() => {
        if (!stopped && id === switchId) delete root.dataset.windowSwitching;
      }),
    );
  };
  const apply = () => {
    pending?.();
    pending = undefined;
    if (doc.hasFocus()) {
      write(false);
      return;
    }
    pending = clock.after(INACTIVE_DELAY_MS, () => {
      pending = undefined;
      if (!doc.hasFocus()) write(true);
    });
  };
  root.dataset.windowInactive = String(!doc.hasFocus());
  win.addEventListener('focus', apply);
  win.addEventListener('blur', apply);
  return () => {
    stopped = true;
    pending?.();
    win.removeEventListener('focus', apply);
    win.removeEventListener('blur', apply);
    delete root.dataset.windowInactive;
    delete root.dataset.windowSwitching;
  };
}
