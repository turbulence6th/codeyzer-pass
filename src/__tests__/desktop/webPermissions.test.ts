// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { webPermissionAllowed } from '../../../desktop/src/webPermissions';

// Masaüstü arayüzünün tarayıcı izinleri (MASAUSTU_UYGULAMASI.md 7.3): yalnız panoya yazma. Bilgisayarda kamera yok (30 Kasım
// 2026): kamera ve mikrofon (`media`) verilmez; main.ts aynı kararı hem isteğe hem denetime uygular.
describe('masaüstü arayüzünün izinleri', () => {
  it('kamera ve mikrofon (media) verilmez', () => {
    expect(webPermissionAllowed('media')).toBe(false);
  });

  it('panoya yazma verilir, diğer izinler verilmez', () => {
    expect(webPermissionAllowed('clipboard-sanitized-write')).toBe(true);
    for (const permission of ['clipboard-read', 'notifications', 'geolocation', 'display-capture', 'openExternal', 'unknown']) {
      expect(webPermissionAllowed(permission)).toBe(false);
    }
  });
});
