// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { AppPhase } from '../../app/VaultApp';
import {
  ADD_BUTTON,
  BOTTOM_NAV_HEIGHT,
  bottomChrome,
  bottomNavShown,
  NO_BOTTOM_CHROME,
  toastContainerBottom,
  toastLift,
} from '../../ui/bottomLayout';

// Mobil kabuğun alt kenarı ve bildirimlerin yeri (5.1, 5.5; inceleme bulgusu A6). Değerler ana ekran çubuğunun payının
// (env(safe-area-inset-bottom)) üstünden, piksel.

const MAIN_PAGES = ['/kasa', '/kodlar', '/uretici', '/cihazlar', '/ayarlar'];
const SUB_PAGES = ['/kasa/3f9c2a', '/cihazlar/ekle'];

describe('alt menü', () => {
  it.each(MAIN_PAGES)('%s sayfasında görünür', (path) => {
    expect(bottomNavShown(path)).toBe(true);
  });

  it.each(SUB_PAGES)('%s alt sayfasında gizli', (path) => {
    expect(bottomNavShown(path)).toBe(false);
  });
});

describe('ekranın altındaki sabit öğeler', () => {
  it('alt menü ve yeni kayıt düğmesi yalnız mobil kabukta: kasa açık ve ekran dar', () => {
    const phases: AppPhase[] = ['loading', 'setup', 'locked', 'failed'];
    for (const phase of phases) expect(bottomChrome(phase, false, '/kasa')).toEqual(NO_BOTTOM_CHROME);
    expect(bottomChrome('unlocked', true, '/kasa')).toEqual(NO_BOTTOM_CHROME);
  });

  it('yeni kayıt düğmesi yalnız kasa listesinde', () => {
    expect(bottomChrome('unlocked', false, '/kasa')).toEqual({ nav: true, addButton: true });
    for (const path of MAIN_PAGES.filter((page) => page !== '/kasa')) {
      expect(bottomChrome('unlocked', false, path)).toEqual({ nav: true, addButton: false });
    }
  });

  it.each(SUB_PAGES)('%s alt sayfasında ikisi de yok', (path) => {
    expect(bottomChrome('unlocked', false, path)).toEqual(NO_BOTTOM_CHROME);
  });

  it('yeni kayıt düğmesi alt menünün üstünde', () => {
    expect(ADD_BUTTON.bottom).toBeGreaterThan(BOTTOM_NAV_HEIGHT);
  });
});

describe('bildirimin yeri', () => {
  it('alt menünün üstünde açılır, ama hemen üstünde: ekranın ortasına çıkmaz', () => {
    const lift = toastLift({ nav: true, addButton: false });
    expect(lift).toBeGreaterThanOrEqual(BOTTOM_NAV_HEIGHT + 8);
    expect(lift).toBeLessThanOrEqual(BOTTOM_NAV_HEIGHT + 20);
  });

  it('kasa listesinde yeni kayıt düğmesinin de üstünde açılır', () => {
    expect(toastLift({ nav: true, addButton: true })).toBeGreaterThanOrEqual(ADD_BUTTON.bottom + ADD_BUTTON.size + 8);
  });

  it('altta sabit öğe yokken ana ekran çubuğunun payının üstünde, notistack’in kendi uzaklığında', () => {
    expect(toastLift(NO_BOTTOM_CHROME)).toBe(20);
  });

  it('kabın alt kenarı payın üstüne eklenir; notistack’in bildirim çevresindeki 6 px’i düşülür', () => {
    const chromes = [NO_BOTTOM_CHROME, { nav: true, addButton: false }, { nav: true, addButton: true }];
    for (const chrome of chromes) {
      const bottom = /^calc\(env\(safe-area-inset-bottom\) \+ (\d+)px\)$/.exec(toastContainerBottom(chrome));
      expect(bottom, toastContainerBottom(chrome)).not.toBeNull();
      expect(Number(bottom![1]) + 6).toBe(toastLift(chrome));
    }
  });

  it('masaüstünde (pay 0, alt menü yok) notistack’in kendi yeri değişmez', () => {
    expect(toastContainerBottom(bottomChrome('unlocked', true, '/kasa'))).toBe('calc(env(safe-area-inset-bottom) + 14px)');
  });
});
