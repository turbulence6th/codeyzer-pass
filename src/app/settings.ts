import { isLanguageMode, LanguageMode } from '../i18n';

/** Cihaza özel, gizli olmayan tercihler. Eşitlenmez: her cihaz kendi kilit ve pano davranışını seçer. */
export interface AppSettings {
  /** Hareketsiz geçen bu süreden sonra kasa kilitlenir (dakika, 0 = kapalı). */
  autoLockMinutes: number;
  /** Kopyalanan parola bu süre sonunda panodan silinir (saniye, 0 = kapalı). */
  clipboardClearSeconds: number;
  /** Aynı ağdaki cihazlarla kendiliğinden eşitle. */
  autoSync: boolean;
  /** Mektupları iCloud üzerinden de taşı (iPhone ve Mac): evden uzaktayken de gelir. */
  icloudSync: boolean;
  /**
   * Mektupları Google Drive üzerinden de taşı (Android ve masaüstü). Varsayılan kapalı: kullanıcı açıp Google'a bağlanınca
   * açılır (Google'ın izin ekranı ancak o zaman çıkar).
   */
  driveSync: boolean;
  /**
   * Arayüzün dili: sistemin dili ya da seçilen dil (AGENTS.md 16.3). Kasa açılmadan da okunur (kilit ekranı, kurulum).
   * Önceki sürümün ayarında yok: sistemin dili.
   */
  language: LanguageMode;
  /**
   * Uygulamanın ekranına ekran görüntüsü ve ekran kaydı izni (Android; inceleme bulgusu H21, ScreenCaptureService).
   * Varsayılan kapalı: uygulama korumalı açılır, izin verildiyse koruma kasa kilitliyken de kalkar. Önceki sürümün
   * ayarında yok: kapalı.
   */
  allowScreenCapture: boolean;
  /**
   * Güncellemeleri kendiliğinden denetle (masaüstü; MASAUSTU_UYGULAMASI.md 7.11): açılışta ve 6 saatte bir GitHub'a bakılır.
   * Kapalıyken uygulama GitHub'a kendiliğinden hiç bağlanmaz, elle denetim yine çalışır. Varsayılan açık; önceki sürümün
   * ayarında yok: açık.
   */
  autoUpdateCheck: boolean;
  /**
   * Site simgelerini göster (SITE_SIMGELERI.md 3.11): simge her sitenin kendisinden alınır, site bu cihazın IP adresini
   * görür. Kapalıyken hiçbir siteye simge isteği gitmez, kayıtlarda baş harf görünür; kapatınca bu cihazın simge önbelleği
   * silinir. Varsayılan açık; önceki sürümün ayarında yok: açık.
   */
  siteIcons: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  autoLockMinutes: 5,
  clipboardClearSeconds: 30,
  autoSync: true,
  icloudSync: true,
  driveSync: false,
  language: 'system',
  allowScreenCapture: false,
  autoUpdateCheck: true,
  siteIcons: true,
};

export const AUTO_LOCK_OPTIONS = [1, 5, 15, 60, 0] as const;
export const CLIPBOARD_CLEAR_OPTIONS = [15, 30, 60, 0] as const;

export function normalizeSettings(raw: unknown): AppSettings {
  const value = (raw ?? {}) as Partial<AppSettings>;
  return {
    autoLockMinutes: pick(value.autoLockMinutes, AUTO_LOCK_OPTIONS, DEFAULT_SETTINGS.autoLockMinutes),
    clipboardClearSeconds: pick(value.clipboardClearSeconds, CLIPBOARD_CLEAR_OPTIONS, DEFAULT_SETTINGS.clipboardClearSeconds),
    autoSync: typeof value.autoSync === 'boolean' ? value.autoSync : DEFAULT_SETTINGS.autoSync,
    icloudSync: typeof value.icloudSync === 'boolean' ? value.icloudSync : DEFAULT_SETTINGS.icloudSync,
    driveSync: typeof value.driveSync === 'boolean' ? value.driveSync : DEFAULT_SETTINGS.driveSync,
    language: isLanguageMode(value.language) ? value.language : DEFAULT_SETTINGS.language,
    // Yalnız açıkça true izin sayılır: bozuk ya da bilinmeyen değer ekranı korumasız bırakmaz
    allowScreenCapture: value.allowScreenCapture === true,
    autoUpdateCheck: typeof value.autoUpdateCheck === 'boolean' ? value.autoUpdateCheck : DEFAULT_SETTINGS.autoUpdateCheck,
    siteIcons: typeof value.siteIcons === 'boolean' ? value.siteIcons : DEFAULT_SETTINGS.siteIcons,
  };
}

function pick(value: unknown, options: readonly number[], fallback: number): number {
  return typeof value === 'number' && options.includes(value) ? value : fallback;
}
