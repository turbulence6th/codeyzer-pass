import { afterEach, describe, expect, it } from 'vitest';
import { BROWSER_PASSWORD_SETTINGS } from '../../services/deviceInfo/DeviceInfoService';
import { CapacitorDeviceInfoService } from '../../services/deviceInfo/CapacitorDeviceInfoService';
import { DesktopDeviceInfoService } from '../../services/deviceInfo/DesktopDeviceInfoService';
import { WebDeviceInfoService } from '../../services/deviceInfo/WebDeviceInfoService';
import type { CodeyzerDesktopBridge } from '../../services/desktop/desktopBridge';

function desktop(os: 'macos' | 'windows' | 'linux'): DesktopDeviceInfoService {
  (window as unknown as { codeyzerDesktop?: Partial<CodeyzerDesktopBridge> }).codeyzerDesktop = { os };
  return new DesktopDeviceInfoService();
}

afterEach(() => {
  delete (window as unknown as { codeyzerDesktop?: unknown }).codeyzerDesktop;
});

/**
 * Tarayıcıdan aktarmanın anlattığı yol cihaza göre (YEDEK_VE_KURTARMA.md 3.19): fark servisin arkasındadır, ortak kod
 * platformun adını bilmez (AGENTS.md, PLATFORM_SERVISLERI.md 4.1).
 */
describe('tarayıcının parola dosyasının yolu (DeviceInfoService.browserExportGuide)', () => {
  it('bilgisayarda kopyalanacak ayar adresi var, telefona özgü cümle yok', () => {
    for (const os of ['macos', 'windows', 'linux'] as const) {
      const guide = desktop(os).browserExportGuide();
      expect(guide.settingsAddress).toBe('chrome://password-manager/settings');
      expect(guide.phoneFallback).toBe(false);
    }
    expect(BROWSER_PASSWORD_SETTINGS).toBe('chrome://password-manager/settings');
  });

  it('telefonda adres yok (chrome:// adresi telefonun tarayıcısında açılmaz), seçenek yoksa bilgisayardan alınacağı söylenir', () => {
    for (const os of ['ios', 'android'] as const) {
      const guide = new CapacitorDeviceInfoService(os).browserExportGuide();
      expect(guide.settingsAddress).toBeUndefined();
      expect(guide.phoneFallback).toBe(true);
    }
  });

  it("Apple cihazlarında Safari'nin ve Parolalar'ın dosyası da anılır (biçimi okunuyor)", () => {
    expect(new CapacitorDeviceInfoService('ios').browserExportGuide().safari).toBe(true);
    expect(desktop('macos').browserExportGuide().safari).toBe(true);
    expect(new CapacitorDeviceInfoService('android').browserExportGuide().safari).toBe(false);
    expect(desktop('windows').browserExportGuide().safari).toBe(false);
    expect(desktop('linux').browserExportGuide().safari).toBe(false);
  });

  it('tarayıcıda (geliştirme) çalıştığı bilgisayarınki', () => {
    const guide = new WebDeviceInfoService().browserExportGuide();
    expect(guide.settingsAddress).toBe(BROWSER_PASSWORD_SETTINGS);
    expect(guide.phoneFallback).toBe(false);
  });
});
