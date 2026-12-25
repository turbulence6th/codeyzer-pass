// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { ProgrammaticMinimize, shownToUser, windowEventEffect } from '../../../desktop/src/windowLeave';

/**
 * Pencerenin olaylarından otomatik kilit "Uygulamadan çıkınca" (pencere:ayrildi) ve Dock simgesi (MASAUSTU_UYGULAMASI.md
 * 7.4). Electron Mac'te pencerenin 'hide' olayını pencere örtülünce (başka pencere, başka masaüstü ya da tam ekran
 * uygulama), küçültülünce ve uygulama gizlenince de yayar (electron_ns_window_delegate.mm › windowDidChangeOcclusionState):
 * 'hide' tek başına ne çıkış ne de Dock simgesini kaldırma sebebidir.
 */
describe('pencere olayının etkisi (windowEventEffect)', () => {
  it("kapatma düğmesi: pencere gizlenir, çıkış sayılır; Mac'te Dock simgesi kalkar", () => {
    expect(windowEventEffect({ kind: 'close', quitting: false }, true)).toEqual({ keepRunning: true, left: true, dockHide: true });
    expect(windowEventEffect({ kind: 'close', quitting: false }, false)).toEqual({ keepRunning: true, left: true, dockHide: false });
  });

  it('uygulamadan çıkarken kapatma olduğu gibi geçer', () => {
    expect(windowEventEffect({ kind: 'close', quitting: true }, true)).toEqual({ keepRunning: false, left: false, dockHide: false });
  });

  it('küçültmek çıkıştır, Dock simgesine dokunmaz', () => {
    expect(windowEventEffect({ kind: 'minimize', programmatic: false }, true)).toEqual({ keepRunning: false, left: true, dockHide: false });
  });

  it('tarayıcı onayı için gizli pencerenin küçültülmüş gösterilmesi çıkış değildir: kasa kilitlenmez (prepareApprovalWindow)', () => {
    expect(windowEventEffect({ kind: 'minimize', programmatic: true }, false)).toEqual({ keepRunning: false, left: false, dockHide: false });
    expect(windowEventEffect({ kind: 'minimize', programmatic: true }, true)).toEqual({ keepRunning: false, left: false, dockHide: false });
  });

  it("Mac'te Gizle (⌘H, menü) çıkıştır, Dock simgesi kalır", () => {
    expect(windowEventEffect({ kind: 'appHide' }, true)).toEqual({ keepRunning: false, left: true, dockHide: false });
  });

  it("'hide' olayı: örtülen pencere çıkış değildir, Dock simgesi kalır; uygulama gizlendiyse (Dock menüsünden Gizle) çıkıştır", () => {
    expect(windowEventEffect({ kind: 'hide', appHidden: false }, true)).toEqual({ keepRunning: false, left: false, dockHide: false });
    expect(windowEventEffect({ kind: 'hide', appHidden: true }, true)).toEqual({ keepRunning: false, left: true, dockHide: false });
    // Windows ve Linux'ta 'hide' yalnız kapatma yolunda gelir: çıkış orada sayıldı
    expect(windowEventEffect({ kind: 'hide', appHidden: false }, false)).toEqual({ keepRunning: false, left: false, dockHide: false });
  });
});

describe('pencere kullanıcıya görünüyor mu (pencere:gorunur)', () => {
  it("küçültülmüş pencere görünür sayılmaz: X11'de küçültülen pencere de isVisible() der, kilit kendiliğinden sorulurdu", () => {
    expect(shownToUser(true, false)).toBe(true);
    expect(shownToUser(true, true)).toBe(false);
    expect(shownToUser(false, false)).toBe(false);
  });
});

describe('programın kendi küçültmesi (ProgrammaticMinimize, prepareApprovalWindow)', () => {
  const pencere = {};
  const kuculdu = (minimizes: ProgrammaticMinimize<object>, mac = false) =>
    windowEventEffect({ kind: 'minimize', programmatic: minimizes.consume(pencere) }, mac).left;

  it('onay için küçültülen pencerenin küçültme olayı çıkış sayılmaz, kullanıcının sonraki küçültmesi sayılır', () => {
    const minimizes = new ProgrammaticMinimize<object>();
    minimizes.mark(pencere);
    expect(kuculdu(minimizes)).toBe(false);
    expect(kuculdu(minimizes)).toBe(true);
  });

  it('olay gelmeden pencere geri geldiyse ya da onay bittiyse bayrak düşer: sonraki küçültme çıkıştır', () => {
    const minimizes = new ProgrammaticMinimize<object>();
    minimizes.mark(pencere);
    minimizes.clear(pencere);
    expect(kuculdu(minimizes)).toBe(true);
  });

  it('bayrak pencereye bağlıdır: başka pencerenin küçültmesi çıkıştır', () => {
    const minimizes = new ProgrammaticMinimize<object>();
    minimizes.mark({});
    expect(kuculdu(minimizes)).toBe(true);
  });
});
