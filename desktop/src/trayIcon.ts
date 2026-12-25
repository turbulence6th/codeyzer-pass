import path from 'node:path';

/** Simgenin arandığı yerler (main.ts verir). */
export interface TrayIconPlaces {
  platform: NodeJS.Platform;
  /** Paketli uygulama (`app.isPackaged`; yollar için, güvenlik kararı değil: 7.7). */
  packaged: boolean;
  /** Paketin kaynak klasörü (`process.resourcesPath`). */
  resourcesPath: string;
  /** Masaüstü paketinin `assets/` klasörü: macOS'un şablon görseli ve Linux'un tek renkli işareti. */
  assetsDir: string;
  /** Masaüstü paketinin kökü (`desktop/`): geliştirmede Windows'un `.ico`'su `windows/icon.ico`. */
  desktopDir: string;
  /** Linux: panel koyu mu (`linuxPanelDark`); koyu panelde beyaz işaret, açıkta siyah. */
  darkPanel?: boolean;
}

/**
 * Linux'ta panelin rengi: GNOME'un üst çubuğu temadan bağımsız hep koyudur (Ubuntu dahil); KDE ve diğerlerinde panel
 * sistemin renk düzenini izler, Electron'un `nativeTheme.shouldUseDarkColors`'ı onu verir.
 */
export function linuxPanelDark(currentDesktop: string | undefined, systemDark: boolean): boolean {
  if ((currentDesktop ?? '').split(':').some((name) => name.toUpperCase() === 'GNOME')) return true;
  return systemDark;
}

/**
 * Menü çubuğu ve bildirim alanı simgesi (MASAUSTU_UYGULAMASI.md 7.4, MASAUSTU_WINDOWS.md 7.9; ARAYUZ_KURALLARI.md 5.7).
 * - macOS: şablon görsel, sistem açık ve koyu menü çubuğuna göre boyar.
 * - Windows: uygulamanın `.ico`'su (30 Kasım 2026; önceden eklentinin `logo32.png`'si, Windows onu 16, 20, 24 px'e
 *   küçültüyordu). Electron `.ico` yolundan yüklenen görselde bildirim alanının boyutuna (sistemin küçük simge ölçüsü:
 *   %100'de 16, %125'te 20, %150'de 24, %200'de 32 px) uyan girdiyi dosyadan alır; `.ico` bu boyutların hepsini, küçük
 *   boyut yöntemiyle taşır. Paket `.ico`'yu kaynaklara koyar (package.json › build.win.extraResources).
 * - Linux (20 Aralık 2026, kullanıcı: "Ubuntu trayi zaten mac gibi olacaktı windows gibiymiş eskisi"): Mac'inkiyle aynı
 *   karosuz tek renkli işaret. Linux şablon görsel bilmez: koyu panelde beyaz (`trayBeyaz.png`), açık panelde siyah
 *   (`traySiyah.png`); `@2x` Electron'un yüksek çözünürlük girdisi. Önceden eklentinin karolu `logo32.png`'siydi. Mac'in
 *   şablonu kullanılmaz: kilidi açık şablonun tuvali uzun (16 × 20), Linux'un paneli onu kare kutuya sığdırıp küçültürdü.
 *
 * Kasa açıkken (`unlocked`; 20 Aralık 2026, kullanıcının isteği: "kasa açıkken bunu kilidi açık bir şey yapsak") aynı
 * simgenin kilidi açık hâli: kemer kalkık (seçenek B). macOS `trayAcikTemplate.png`, Windows `tray-acik.ico` (paket onu da
 * kaynaklara koyar), Linux `trayAcikBeyaz.png` ya da `trayAcikSiyah.png`; hepsini `scripts/uygulama-simgeleri.mjs` üretir.
 * Hâl değişince gövde ve şevronlar yerinde kalır, yalnız kemer kalkar (21 Aralık 2026, kullanıcı: "alttaki karo falan
 * büyümesin kemeri çıksın sadece").
 */
export function trayIcon(places: TrayIconPlaces, unlocked = false): { file: string; template: boolean } {
  if (places.platform === 'darwin') return { file: path.join(places.assetsDir, unlocked ? 'trayAcikTemplate.png' : 'trayTemplate.png'), template: true };
  if (places.platform === 'win32') {
    const ico = unlocked ? 'tray-acik.ico' : 'icon.ico';
    return { file: places.packaged ? path.join(places.resourcesPath, ico) : path.join(places.desktopDir, 'windows', ico), template: false };
  }
  const ink = places.darkPanel === false ? 'Siyah' : 'Beyaz';
  return { file: path.join(places.assetsDir, `tray${unlocked ? 'Acik' : ''}${ink}.png`), template: false };
}
