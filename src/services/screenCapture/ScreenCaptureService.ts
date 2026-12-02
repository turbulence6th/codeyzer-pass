/**
 * Uygulamanın ekranı ekran görüntüsüne ve ekran kaydına açık mı (inceleme bulgusu H21; Ayarlar › Güvenlik › "Ekran
 * görüntüsüne izin ver", cihaza özel ayar `allowScreenCapture`). Android: uygulama her açılışta korumalı başlar
 * (MainActivity, FLAG_SECURE), arayüz yüklenince ayar izin veriyorsa koruma kalkar; son uygulamalar ekranının önizlemesi
 * Android 13 ve sonrasında izinden bağımsız kapalıdır. Diğer platformlarda yok: satır görünmez.
 */
export interface ScreenCaptureService {
  /** Bu platform uygulamanın ekranını ekran görüntüsüne ve kayda kapatabiliyor mu. */
  isSupported(): boolean;
  /** true: ekran görüntüsüne ve kaydına izin ver; false: koru. */
  setAllowed(allowed: boolean): Promise<void>;
}
