import type { DeviceView } from '../app/VaultApp';
import type { AppSettings } from '../app/settings';
import { t } from '../i18n/locale';
import { isDesktopPlatform } from './format';

/**
 * Kasa yalnız telefon ve tabletlerden oluşuyorsa ve bulut kapalıysa Cihazlar ekranında bir kez söylenir: telefon ve tablet
 * arka planda bağlantı beklemez, birbirine ancak aynı ağda uygulama açıkken eşitlenir (kullanıcı, 25 Aralık 2026: üç
 * tabletli kasada uygulama kapalıyken değişiklik gitmiyordu). Kasada bilgisayar varsa söylenmez: menü çubuğunda ve
 * bildirim alanında hep açık durur, kapalı telefonlar mektuplarını ondan alır. Yalnız Apple cihazlarında iCloud, değilse
 * Google Drive önerilir; o bulut açıksa söylenmez.
 */
export function mobileOnlyNotice(devices: readonly DeviceView[], settings: Pick<AppSettings, 'driveSync' | 'icloudSync'>): string | undefined {
  if (devices.length < 2 || devices.some((device) => isDesktopPlatform(device.info.platform))) return undefined;
  const apple = devices.every((device) => device.info.platform === 'ios');
  if (apple ? settings.icloudSync : settings.driveSync) return undefined;
  return apple
    ? t("Telefon ve tabletler arka planda birbirine bağlanmaz: ikisinde de uygulama açıkken aynı ağda eşitlenir. Kapalıyken de eşitlenmesi için Ayarlar › Eşitleme'de iCloud'u aç ya da bir bilgisayara Codeyzer Pass kur.")
    : t("Telefon ve tabletler arka planda birbirine bağlanmaz: ikisinde de uygulama açıkken aynı ağda eşitlenir. Kapalıyken de eşitlenmesi için Ayarlar › Eşitleme'de Google Drive'ı aç ya da bir bilgisayara Codeyzer Pass kur.");
}
