import { afterEach, describe, expect, it, vi } from 'vitest';
import { getPermissionService } from '../../services/permissions/permissionServiceFactory';
import { getQrScannerService } from '../../services/qrScanner/qrScannerServiceFactory';

// Bilgisayarda kamera yok (30 Kasım 2026 kararı; MASAUSTU_UYGULAMASI.md 7.3, PLATFORM_SERVISLERI.md 4): İzinler'de kamera
// satırı çıkmaz, QR okuyucu kamera açmaz. Yeni bilgisayar kendi QR'ını gösterir, telefon okur. Doğrulama kodunun QR'ı
// kamerasız, seçilen ya da panodaki görselden okunur (DOGRULAMA_KODLARI.md 3.10): tarayıcının okuyucusu da kullanılmaz.
const masaustu = (os: 'macos' | 'windows' | 'linux') => {
  (window as unknown as { codeyzerDesktop?: unknown }).codeyzerDesktop = { os, permissions: {} };
};

afterEach(() => {
  delete (window as unknown as { codeyzerDesktop?: unknown }).codeyzerDesktop;
  vi.unstubAllGlobals();
});

describe('bilgisayarda kamera yok', () => {
  it('İzinler kamerayı sormaz, kameranın ayar sayfasını açmaz', () => {
    for (const os of ['macos', 'windows', 'linux'] as const) {
      masaustu(os);
      const permissions = getPermissionService();
      expect(permissions.kinds, os).not.toContain('camera');
      expect(permissions.pages, os).not.toContain('camera');
    }
  });

  it('QR okuyucu kamera açmaz, görselden okur (getUserMedia ve BarcodeDetector hiç çağrılmaz)', async () => {
    const getUserMedia = vi.fn();
    const detect = vi.fn(async () => []);
    vi.stubGlobal('navigator', { ...navigator, mediaDevices: { getUserMedia } });
    vi.stubGlobal(
      'BarcodeDetector',
      class {
        static getSupportedFormats = async () => ['qr_code'];
        detect = detect;
      }
    );
    masaustu('macos');
    const scanner = getQrScannerService();
    expect(await scanner.isSupported()).toBe(false);
    expect(await scanner.canReadImages()).toBe(true);
    expect(await scanner.canReadClipboard()).toBe(true);
    await expect(scanner.scan({ signal: new AbortController().signal })).rejects.toThrow();
    expect(getUserMedia).not.toHaveBeenCalled();
    expect(detect).not.toHaveBeenCalled();
  });
});
