import type { DevicePlatform } from '../../core';
import type { Locale } from '../../i18n';

export interface DeviceInfoService {
  /** Cihaz bilgisinde diğer cihazlara gösterilen platform. */
  platform(): DevicePlatform;
  /** Kurulumda önerilen cihaz adı; kullanıcı değiştirebilir. */
  defaultName(): Promise<string>;
  /**
   * Arayüzün dili, arayüzün dışındaki metinler için (AGENTS.md 16.3): masaüstünde ana süreç menüleri, sistemin doğrulama
   * pencerelerini ve kilidin hazır olmama sebebini bu dilde yazar. Telefonda ve tarayıcıda bir şey yapılmaz.
   */
  applyLocale(locale: Locale): Promise<void>;
}
