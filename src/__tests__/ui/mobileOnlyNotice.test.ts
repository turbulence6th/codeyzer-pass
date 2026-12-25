import { describe, expect, it } from 'vitest';
import type { DeviceView } from '../../app/VaultApp';
import type { DevicePlatform } from '../../core/types';
import { mobileOnlyNotice } from '../../ui/mobileOnlyNotice';

const cihaz = (platform: DevicePlatform) => ({ info: { platform } }) as unknown as DeviceView;
const kapali = { driveSync: false, icloudSync: false };
const DRIVE =
  "Telefon ve tabletler arka planda birbirine bağlanmaz: ikisinde de uygulama açıkken aynı ağda eşitlenir. Kapalıyken de eşitlenmesi için Ayarlar › Eşitleme'de Google Drive'ı aç ya da bir bilgisayara Codeyzer Pass kur.";
const ICLOUD =
  "Telefon ve tabletler arka planda birbirine bağlanmaz: ikisinde de uygulama açıkken aynı ağda eşitlenir. Kapalıyken de eşitlenmesi için Ayarlar › Eşitleme'de iCloud'u aç ya da bir bilgisayara Codeyzer Pass kur.";

describe('yalnız telefon ve tabletlerden oluşan kasa (kullanıcı, 25 Aralık 2026)', () => {
  it('kasada bilgisayar yoksa ve bulut kapalıysa söylenir', () => {
    expect(mobileOnlyNotice([cihaz('android'), cihaz('android')], kapali)).toBe(DRIVE);
    expect(mobileOnlyNotice([cihaz('ios'), cihaz('android')], kapali)).toBe(DRIVE);
  });

  it('yalnız Apple cihazlarında iCloud önerilir', () => {
    expect(mobileOnlyNotice([cihaz('ios'), cihaz('ios')], kapali)).toBe(ICLOUD);
  });

  it('kasada bilgisayar varsa (bilgisayarın kendisinde de) söylenmez', () => {
    expect(mobileOnlyNotice([cihaz('android'), cihaz('macos')], kapali)).toBeUndefined();
    expect(mobileOnlyNotice([cihaz('windows'), cihaz('android'), cihaz('android')], kapali)).toBeUndefined();
    expect(mobileOnlyNotice([cihaz('linux'), cihaz('ios')], kapali)).toBeUndefined();
  });

  it('bulut açıksa söylenmez', () => {
    expect(mobileOnlyNotice([cihaz('android'), cihaz('android')], { driveSync: true, icloudSync: false })).toBeUndefined();
    expect(mobileOnlyNotice([cihaz('ios'), cihaz('ios')], { driveSync: false, icloudSync: true })).toBeUndefined();
  });

  it('tek cihazlı kasada söylenmez', () => {
    expect(mobileOnlyNotice([cihaz('android')], kapali)).toBeUndefined();
  });
});
