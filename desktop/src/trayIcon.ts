import path from 'node:path';

/** Simgenin arandığı yerler (main.ts verir). */
export interface TrayIconPlaces {
  platform: NodeJS.Platform;
  /** Paketli uygulama (`app.isPackaged`; yollar için, güvenlik kararı değil: 7.7). */
  packaged: boolean;
  /** Paketin kaynak klasörü (`process.resourcesPath`). */
  resourcesPath: string;
  /** Arayüzün derlemesi (`dist/`): Linux'un simgesi eklentinin `logo32.png`'si. */
  rendererDir: string;
  /** Masaüstü paketinin `assets/` klasörü: macOS'un şablon görseli. */
  assetsDir: string;
  /** Masaüstü paketinin kökü (`desktop/`): geliştirmede Windows'un `.ico`'su `windows/icon.ico`. */
  desktopDir: string;
}

/**
 * Menü çubuğu ve bildirim alanı simgesi (MASAUSTU_UYGULAMASI.md 7.4, MASAUSTU_WINDOWS.md 7.9; ARAYUZ_KURALLARI.md 5.7).
 * - macOS: şablon görsel, sistem açık ve koyu menü çubuğuna göre boyar.
 * - Windows: uygulamanın `.ico`'su (30 Kasım 2026; önceden eklentinin `logo32.png`'si, Windows onu 16, 20, 24 px'e
 *   küçültüyordu). Electron `.ico` yolundan yüklenen görselde bildirim alanının boyutuna (sistemin küçük simge ölçüsü:
 *   %100'de 16, %125'te 20, %150'de 24, %200'de 32 px) uyan girdiyi dosyadan alır; `.ico` bu boyutların hepsini, küçük
 *   boyut yöntemiyle taşır. Paket `.ico`'yu kaynaklara koyar (package.json › build.win.extraResources).
 * - Linux: eklentinin `logo32.png`'si (karolu simge; GNOME'un üst çubuğu ve KDE'nin tepsisi).
 */
export function trayIcon(places: TrayIconPlaces): { file: string; template: boolean } {
  if (places.platform === 'darwin') return { file: path.join(places.assetsDir, 'trayTemplate.png'), template: true };
  if (places.platform === 'win32') {
    return { file: places.packaged ? path.join(places.resourcesPath, 'icon.ico') : path.join(places.desktopDir, 'windows', 'icon.ico'), template: false };
  }
  return { file: path.join(places.rendererDir, 'logo32.png'), template: false };
}
