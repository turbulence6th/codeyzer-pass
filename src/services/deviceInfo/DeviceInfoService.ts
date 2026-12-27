import type { DevicePlatform } from '../../core';
import type { Locale } from '../../i18n';

export interface DeviceInfoService {
  /** Cihaz bilgisinde diğer cihazlara gösterilen platform. */
  platform(): DevicePlatform;
  /** Kurulumda önerilen cihaz adı; kullanıcı değiştirebilir. */
  defaultName(): Promise<string>;
  /**
   * Bu cihazdaki Codeyzer Pass'in sürümü (4.1.0): cihaz listesinde duyurulur (KASA_VE_ANAHTARLAR.md 3.1 › Codeyzer Pass sürümü).
   * Bilinmiyorsa (tarayıcıdaki geliştirme sürümü) yok.
   */
  appVersion(): Promise<string | undefined>;
  /**
   * Arayüzün dili, arayüzün dışındaki metinler için (AGENTS.md 16.3): masaüstünde ana süreç menüleri, sistemin doğrulama
   * pencerelerini ve kilidin hazır olmama sebebini bu dilde yazar. Telefonda ve tarayıcıda bir şey yapılmaz.
   */
  applyLocale(locale: Locale): Promise<void>;
  /** Tarayıcıdan parola aktarmanın anlattığı yol bu cihazda (YEDEK_VE_KURTARMA.md 3.19). */
  browserExportGuide(): BrowserExportGuide;
}

/**
 * Aktarma penceresinin anlattığı yol (23 Aralık 2026, ilk kullanım incelemesi: bir kullanıcı "eklenti ile mi
 * aktarabiliyorum?" diye sordu). settingsAddress: bilgisayarda tarayıcının parola ayarlarının adresi, kopyalanıp adres
 * çubuğuna yapıştırılır (Chrome'da ve Brave'de açılır; Brave chrome:// adresini kendi adresine çevirir). Telefonda yok:
 * telefonun tarayıcısı bu adresi açmaz. phoneFallback: telefondaki tarayıcıda dışa aktarma yoksa (Brave'in iPhone sürümü)
 * dosyanın bilgisayardakinden alınacağı. safari: Safari'nin ve Parolalar'ın dosyası da okunur; Apple cihazlarında anılır.
 */
export interface BrowserExportGuide {
  settingsAddress?: string;
  phoneFallback: boolean;
  safari: boolean;
}

export const BROWSER_PASSWORD_SETTINGS = 'chrome://password-manager/settings';

/** Bilgisayarda: ayar adresi; Safari yalnız Mac'te. */
export function computerExportGuide(mac: boolean): BrowserExportGuide {
  return { settingsAddress: BROWSER_PASSWORD_SETTINGS, phoneFallback: false, safari: mac };
}

/** Telefonda: adres yok, dosya gerekirse bilgisayardan; Safari yalnız iPhone'da. */
export function phoneExportGuide(iphone: boolean): BrowserExportGuide {
  return { phoneFallback: true, safari: iphone };
}

