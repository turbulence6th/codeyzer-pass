import { matchPath } from 'react-router-dom';
import type { AppPhase } from '../app/VaultApp';

/*
 * Ekranın alt kenarı: mobil kabuğun alt menüsü, kasa listesinin yeni kayıt düğmesi ve bildirimlerin yeri (5.1, 5.5).
 * Ölçüler piksel ve ana ekran çubuğunun payının (env(safe-area-inset-bottom); masaüstünde 0) üstündendir.
 */

/** Mobil kabuğun alt menüsünün yüksekliği. */
export const BOTTOM_NAV_HEIGHT = 64;

/** Kasa listesinin yeni kayıt düğmesi (mobil): kare, alt kenarı alt menünün 20 px üstünde. */
export const ADD_BUTTON = { size: 58, bottom: BOTTOM_NAV_HEIGHT + 20 };

/** Ekranın altındaki sabit öğeler. */
export interface BottomChrome {
  nav: boolean;
  addButton: boolean;
}

export const NO_BOTTOM_CHROME: BottomChrome = { nav: false, addButton: false };

/** Alt menünün gizlendiği alt sayfalar (kayıt detayı, yeni cihaz). */
const FULL_SCREEN_ROUTES = ['/kasa/:id', '/cihazlar/ekle'];

/** Mobil kabukta alt menü bu sayfada görünür mü. */
export function bottomNavShown(pathname: string): boolean {
  return !FULL_SCREEN_ROUTES.some((pattern) => matchPath(pattern, pathname));
}

/** Alt menü ve yeni kayıt düğmesi yalnız mobil kabukta vardır: kasa açık ve ekran 960 px'ten dar (`useIsDesktop`). */
export function bottomChrome(phase: AppPhase, desktop: boolean, pathname: string): BottomChrome {
  if (phase !== 'unlocked' || desktop || !bottomNavShown(pathname)) return NO_BOTTOM_CHROME;
  return { nav: true, addButton: matchPath('/kasa', pathname) !== null };
}

/** Bildirim ile altındaki sabit öğe arasındaki boşluk. */
const TOAST_GAP = 8;
/** Altta sabit öğe yokken bildirimin ekranın altına (iPhone'da ana ekran çubuğunun payına) uzaklığı: notistack'in kendisi. */
const TOAST_EDGE = 20;
/** notistack her bildirimin üstünde ve altında 6 px pay bırakır: kabın alt kenarı bildirimin 6 px altındadır. */
const NOTISTACK_PADDING = 6;

/**
 * Bildirimin alt kenarının payın üstündeki yüksekliği. Bildirim alttaki sabit öğenin üstünde açılır (inceleme bulgusu A6:
 * alt menünün üstüne biniyor, ana ekran çubuğunun payına taşıyordu); kasa listesinde yeni kayıt düğmesinin de üstünde,
 * Material'in kuralıyla (bildirim yüzen düğmenin önüne çıkmaz).
 */
export function toastLift(chrome: BottomChrome): number {
  if (chrome.addButton) return ADD_BUTTON.bottom + ADD_BUTTON.size + TOAST_GAP;
  if (chrome.nav) return BOTTOM_NAV_HEIGHT + TOAST_GAP;
  return TOAST_EDGE;
}

/** notistack'in bildirim kabının alt kenarı (CSS). */
export function toastContainerBottom(chrome: BottomChrome): string {
  return `calc(env(safe-area-inset-bottom) + ${toastLift(chrome) - NOTISTACK_PADDING}px)`;
}
