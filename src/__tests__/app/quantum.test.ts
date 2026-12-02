// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { peerQuantum, selfQuantum } from '../../app/quantum';
import type { DevicePublicInfo } from '../../core';

// Kuantuma dayanıklı eşitleme bir cihazla (KARMA_MUHUR.md 3.14 › gösterge): bilgi tek yerden, cihaz listesindeki
// duyurulardan (eş) ve çalışma ortamından (bu cihaz); ağ isteği yok.

const cihaz = (anahtarlar: { kem?: boolean; dsa?: boolean } = {}, platform: DevicePublicInfo['platform'] = 'android'): DevicePublicInfo => ({
  deviceId: 'AAAAAAAAAAAAAAAAAAAAAA',
  name: 'Tablet',
  platform,
  ecdhPublicKey: 'e',
  signingPublicKey: 's',
  ...(anahtarlar.kem && { kemPublicKey: 'k' }),
  ...(anahtarlar.dsa && { dsaPublicKey: 'd' }),
});

describe('eşin kuantuma dayanıklı eşitlemesi (duyurularından)', () => {
  it('ML-KEM ve ML-DSA anahtarını duyurmuş eş hazır', () => {
    expect(peerQuantum(cihaz({ kem: true, dsa: true }))).toBe('ready');
  });

  it("ML-KEM'i duyurup ML-DSA'yı duyurmamış iPhone ya da bilgisayarda ikisi aynı yerden gelir: yalnız uygulama eski", () => {
    expect(peerQuantum(cihaz({ kem: true }, 'ios'))).toBe('update-app');
    expect(peerQuantum(cihaz({ kem: true }, 'macos'))).toBe('update-app');
    expect(peerQuantum(cihaz({ kem: true }, 'windows'))).toBe('update-app');
    expect(peerQuantum(cihaz({ kem: true }, 'linux'))).toBe('update-app');
  });

  it("Android'de yalnız ML-KEM'i duyurmuş eşte WebView mi uygulama mı eski ayırt edilemez", () => {
    expect(peerQuantum(cihaz({ kem: true }, 'android'))).toBe('update-device');
  });

  it('hiç duyurmamış eşte sebep ayırt edilemez: işletim sistemi (ya da WebView) ya da uygulama', () => {
    expect(peerQuantum(cihaz())).toBe('update-device');
    expect(peerQuantum(cihaz({ dsa: true }))).toBe('update-device');
  });
});

describe('bu cihazın kuantuma dayanıklı eşitlemesi (çalışma ortamından)', () => {
  it('çalışma ortamı ikisini de çalıştırıyorsa hazır (duyuru henüz yapılmamış olsa da)', () => {
    expect(selfQuantum({ kem: true, dsa: true })).toBe('ready');
    expect(selfQuantum({ kem: true, dsa: true }, cihaz())).toBe('ready');
  });

  it('çalışma ortamı desteklemiyor: uygulama güncel, sebep işletim sistemi ya da WebView', () => {
    expect(selfQuantum({ kem: false, dsa: false })).toBe('update-system');
    expect(selfQuantum({ kem: true, dsa: false }, cihaz({ kem: true }))).toBe('update-system');
  });

  it('ML-DSA anahtarını duyurmuş cihaz onu artık çalıştıramıyor: eşler değişikliklerini almaz', () => {
    expect(selfQuantum({ kem: false, dsa: false }, cihaz({ kem: true, dsa: true }))).toBe('lost');
    expect(selfQuantum({ kem: true, dsa: false }, cihaz({ dsa: true }))).toBe('lost');
  });
});
