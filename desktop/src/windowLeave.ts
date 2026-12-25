/**
 * Pencerenin olayından ne yapılacağı (main.ts › createWindow; MASAUSTU_UYGULAMASI.md 7.4, KASA_VE_ANAHTARLAR.md 3.2):
 *
 *  · left: arayüze `pencere:ayrildi` gider, otomatik kilit "Uygulamadan çıkınca" seçiliyse kasa kilitlenir.
 *  · keepRunning: kapatma düğmesi uygulamadan çıkmaz; pencere gizlenir, uygulama menü çubuğunda kalır.
 *  · dockHide: Mac'te Dock simgesi kalkar. Yalnız kullanıcı pencereyi kapatınca; uygulama pencereyi yeniden gösterince
 *    (showWindow: menü çubuğu, Dock, eklenti onayı) simge geri gelir.
 *
 * Electron Mac'te pencerenin 'hide' olayını pencere örtülünce (başka pencerenin altında, başka masaüstünde, tam ekran
 * uygulamanın arkasında), küçültülünce ve uygulama gizlenince de yayar (electron_ns_window_delegate.mm ›
 * windowDidChangeOcclusionState → NotifyWindowHide; 'show' de örtü kalkınca gelir). Bu yüzden 'hide' çıkış sayılmaz,
 * Dock simgesini de kaldırmaz: önceden küçültülen ya da örtülen pencerenin Dock simgesi kayboluyordu. Çıkışlar kendi
 * yollarından gelir: kapatma ('close'), küçültme ('minimize'), uygulama menüsünün Gizle'si (⌘H, appHide). 'hide' yalnız
 * uygulamanın kendisi gizlenmişse (Dock menüsünden Gizle, başka uygulamanın "Diğerlerini Gizle"si) çıkıştır.
 *
 * Küçültmeyi uygulama da yapar: Windows'ta ve Linux'ta tarayıcı onayında gizli pencere yanıp sönecek görev çubuğu düğmesi
 * için küçültülmüş gösterilir (main.ts › prepareApprovalWindow; CHROME_EKLENTISI.md 6.6). Electron 'minimize' olayını
 * programın kendi küçültmesinde de yayar; o çıkış sayılsaydı "Uygulamadan çıkınca" seçili kasa kilitlenir, ilk tarayıcı
 * bağlantısı kilitli kasaya düşerdi (programmatic). Linux'ta (X11) küçültme olayı sonradan gelir: bayrak pencereye bağlıdır.
 */
export type WindowEvent =
  | { kind: 'close'; quitting: boolean }
  | { kind: 'minimize'; programmatic: boolean }
  | { kind: 'appHide' }
  | { kind: 'hide'; appHidden: boolean };

export interface WindowEventEffect {
  keepRunning: boolean;
  left: boolean;
  dockHide: boolean;
}

export function windowEventEffect(event: WindowEvent, mac: boolean): WindowEventEffect {
  switch (event.kind) {
    case 'close':
      return event.quitting ? { keepRunning: false, left: false, dockHide: false } : { keepRunning: true, left: true, dockHide: mac };
    case 'minimize':
      return { keepRunning: false, left: !event.programmatic, dockHide: false };
    case 'appHide':
      return { keepRunning: false, left: true, dockHide: false };
    case 'hide':
      return { keepRunning: false, left: mac && event.appHidden, dockHide: false };
  }
}

/**
 * Pencere kullanıcıya görünüyor mu (pencere:gorunur; açılışta kilit kendiliğinden sorulur mu, LockScreen). Küçültülmüş pencere
 * görünmez: X11'de Electron küçültülen pencereye de isVisible() der; tarayıcı onayı için küçültülmüş gösterilen pencerede kilit
 * (polkit) kullanıcı istemeden açılırdı.
 */
export function shownToUser(visible: boolean, minimized: boolean): boolean {
  return visible && !minimized;
}

/**
 * Programın kendi küçültmeleri (tarayıcı onayı, main.ts › prepareApprovalWindow): bir sonraki 'minimize' olayı çıkış
 * sayılmaz (WindowEvent › programmatic). Bayrak pencereye bağlıdır (Linux'ta olay sonradan gelir) ve tek kullanımlıktır:
 * olayda tüketilir, olay gelmeden pencere geri gelince ya da onay bitince düşer; kullanıcının sonraki küçültmesi çıkıştır.
 */
export class ProgrammaticMinimize<W extends object> {
  private readonly pending = new WeakSet<W>();

  mark(win: W): void {
    this.pending.add(win);
  }

  /** 'minimize' olayı: bu küçültme programın mıydı (öyleyse bayrak düşer). */
  consume(win: W): boolean {
    return this.pending.delete(win);
  }

  clear(win: W): void {
    this.pending.delete(win);
  }
}
