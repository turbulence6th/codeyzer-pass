// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { DeviceView } from '../../app/VaultApp';
import type { DevicePlatform } from '../../core';
import { removeDeviceNotice } from '../../ui/removeDeviceNotice';

type Kart = Pick<DeviceView, 'info' | 'isSelf' | 'dependents'>;
const kart = (deviceId: string, name: string, platform: DevicePlatform, dependents: string[] = [], isSelf = false): Kart => ({
  info: { deviceId, name, platform } as DeviceView['info'],
  isSelf,
  dependents,
});

describe('cihazı listeden çıkarma onayı (inceleme bulgusu G3)', () => {
  const mac = kart('m', 'MacBook', 'macos', [], true);
  const tablet = kart('t', 'Tablet', 'android');

  it('yalnız o cihaz üzerinden gelen cihaz yoksa sadece o cihaz çıkarılmalı', () => {
    const telefon = kart('p', 'Pixel', 'android');
    const notice = removeDeviceNotice(telefon, [mac, telefon, tablet]);

    expect(notice.title).toBe('Pixel çıkarılsın mı?');
    expect(notice.message).toContain('Bu cihaza artık yeni parola gitmez');
    expect(notice.dependents).toEqual([]);
    expect(notice.note).toBeUndefined();
    expect(notice.confirmLabel(0)).toBe('Listeden çıkar');
  });

  it('o cihaz üzerinden gelen cihazlar adı ve türüyle gösterilmeli, kalacakları ve seçilebilecekleri söylenmeli', () => {
    const yabanci = kart('x', 'Pixel 9', 'android');
    const bilgisayar = kart('w', 'Masaüstü', 'windows');
    const telefon = kart('p', 'Pixel', 'android', ['w', 'x']);
    const notice = removeDeviceNotice(telefon, [mac, telefon, tablet, yabanci, bilgisayar]);

    expect(notice.dependents).toEqual([
      { deviceId: 'w', name: 'Masaüstü', detail: 'Windows' },
      { deviceId: 'x', name: 'Pixel 9', detail: 'Android' },
    ]);
    expect(notice.note).toContain('yalnız Pixel üzerinden');
    expect(notice.note).toContain('listede kalır');
    expect(notice.note).toContain('Pixel ile birlikte kaybolan');
    expect(notice.confirmLabel(0)).toBe('Listeden çıkar');
    expect(notice.confirmLabel(1)).toBe('2 cihazı çıkar');
    expect(notice.confirmLabel(2)).toBe('3 cihazı çıkar');
  });

  it('listede artık olmayan bağımlı ve bu cihaz gösterilmemeli', () => {
    const telefon = kart('p', 'Pixel', 'android', ['m', 'yok', 't']);
    const notice = removeDeviceNotice(telefon, [mac, telefon, tablet]);

    expect(notice.dependents.map((device) => device.deviceId)).toEqual(['t']);
  });
});
