// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { peerQuantum, selfQuantum } from '../../app/quantum';
import type { AlgKey, DevicePublicInfo } from '../../core';
import { YENI_TABLO } from '../core/sahteAlgoritmalar';

// Kuantuma dayanıklı eşitleme bir cihazla (KARMA_MUHUR.md 3.14 › gösterge): bilgi tek yerden, cihaz listesindeki
// anahtarlardan (eş) ve çalışma ortamından (bu cihaz); ağ isteği yok. Durum tablodaki algoritmalara göredir.

const KEM = 'ML-KEM-1024';
const DSA = 'ML-DSA-87';

const cihaz = (algoritmalar: string[] = [], platform: DevicePublicInfo['platform'] = 'android'): DevicePublicInfo => {
  const algKeys: AlgKey[] = algoritmalar.sort().map((alg) => ({ alg, key: 'k' }));
  return {
    deviceId: 'AAAAAAAAAAAAAAAAAAAAAA',
    name: 'Tablet',
    platform,
    ecdhPublicKey: 'e',
    signingPublicKey: 's',
    ...(algKeys.length > 0 && { algKeys }),
  };
};

describe('eşin kuantuma dayanıklı eşitlemesi (duyurularından)', () => {
  it('tablodaki bütün algoritmaların anahtarını duyurmuş eş hazır; bilinmeyen algoritmaların anahtarı durumu değiştirmez', () => {
    expect(peerQuantum(cihaz([KEM, DSA]))).toBe('ready');
    expect(peerQuantum(cihaz([KEM, DSA, 'ZZ-YENI']))).toBe('ready');
  });

  it("bazılarını duyurmuş iPhone ya da bilgisayarda hepsi aynı yerden gelir: yalnız uygulama eski", () => {
    expect(peerQuantum(cihaz([KEM], 'ios'))).toBe('update-app');
    expect(peerQuantum(cihaz([KEM], 'macos'))).toBe('update-app');
    expect(peerQuantum(cihaz([KEM], 'windows'))).toBe('update-app');
    expect(peerQuantum(cihaz([KEM], 'linux'))).toBe('update-app');
  });

  it("Android'de bazılarını duyurmuş eşte WebView mi uygulama mı eski ayırt edilemez", () => {
    expect(peerQuantum(cihaz([KEM], 'android'))).toBe('update-device');
  });

  it('hiç duyurmamış eşte sebep ayırt edilemez: işletim sistemi (ya da WebView) ya da uygulama', () => {
    expect(peerQuantum(cihaz())).toBe('update-device');
    expect(peerQuantum(cihaz(['ZZ-YENI']))).toBe('update-device');
  });

  it('yeni sürümün tablosuyla: yeni algoritmayı duyurmamış eş artık hazır değil', () => {
    expect(peerQuantum(cihaz([KEM, DSA], 'macos'), YENI_TABLO)).toBe('update-app');
    expect(peerQuantum(cihaz([KEM, DSA, 'Ed25519-TEST', 'X25519-TEST'], 'macos'), YENI_TABLO)).toBe('ready');
  });
});

describe('sürümünü duyurmuş eş: sebep ayırt edilir (27 Aralık 2026)', () => {
  const surumlu = (bilgi: DevicePublicInfo, appVersion: string): DevicePublicInfo => ({ ...bilgi, appVersion });

  it('tablodaki algoritmaların hepsinin geldiği sürümde ya da sonrasında anahtarı eksik eşte sebep sistem', () => {
    expect(peerQuantum(surumlu(cihaz([], 'ios'), '4.2.0'))).toBe('update-system');
    expect(peerQuantum(surumlu(cihaz([KEM], 'android'), '4.2.0'))).toBe('update-system');
    expect(peerQuantum(surumlu(cihaz([], 'android'), '4.0.5'))).toBe('update-system');
    expect(peerQuantum(surumlu(cihaz([KEM, DSA], 'ios'), '4.2.0'))).toBe('ready');
  });

  it('o sürümden eski eşte uygulama eski (Android dahil)', () => {
    expect(peerQuantum(surumlu(cihaz([], 'ios'), '4.0.4'))).toBe('update-app');
    expect(peerQuantum(surumlu(cihaz([], 'android'), '4.0.4'))).toBe('update-app');
  });

  it('yeni sürümün tablosuyla: yeni algoritmanın geldiği sürümden eski eşte uygulama, o sürümdekinde sistem', () => {
    expect(peerQuantum(surumlu(cihaz([KEM, DSA], 'android'), '4.2.0'), YENI_TABLO)).toBe('update-app');
    expect(peerQuantum(surumlu(cihaz([KEM, DSA], 'android'), '9.0.0'), YENI_TABLO)).toBe('update-system');
  });
});

describe('bu cihazın kuantuma dayanıklı eşitlemesi (çalışma ortamından)', () => {
  it('çalışma ortamı tablodakilerin hepsini çalıştırıyorsa hazır (duyuru henüz yapılmamış olsa da)', () => {
    expect(selfQuantum([KEM, DSA])).toBe('ready');
    expect(selfQuantum([DSA, KEM], cihaz())).toBe('ready');
  });

  it('çalışma ortamı desteklemiyor: uygulama güncel, sebep işletim sistemi ya da WebView', () => {
    expect(selfQuantum([])).toBe('update-system');
    expect(selfQuantum([KEM], cihaz([KEM]))).toBe('update-system');
    // KEM'i kaybetmek lost değildir: anahtarsız duyuru KEM'i geri çeker
    expect(selfQuantum([DSA], cihaz([KEM, DSA]))).toBe('update-system');
  });

  it('bir imza algoritmasının anahtarını duyurmuş cihaz onu artık çalıştıramıyor: eşler değişikliklerini almaz', () => {
    expect(selfQuantum([], cihaz([KEM, DSA]))).toBe('lost');
    expect(selfQuantum([KEM], cihaz([DSA]))).toBe('lost');
    expect(selfQuantum([KEM, DSA], cihaz([KEM, DSA, 'Ed25519-TEST']), YENI_TABLO)).toBe('lost');
    // Bu sürümün bilmediği algoritma lost saydırmaz
    expect(selfQuantum([KEM], cihaz([KEM, 'ZZ-YENI-IMZA']))).toBe('update-system');
  });

  it('eşlerinden biri bu sürümün bilmediği bir algoritmayı duyurdu: bu cihazdaki uygulama eski (outdated)', () => {
    expect(selfQuantum([KEM, DSA], cihaz([KEM, DSA]), undefined, true)).toBe('outdated');
    // Çalışma ortamı desteklemese de önce uygulama: güncelleyince yeni algoritma da gelebilir
    expect(selfQuantum([], undefined, undefined, true)).toBe('outdated');
    // İmzasını kaybeden cihazın değişikliklerini eşler almıyor: önce o söylenir
    expect(selfQuantum([KEM], cihaz([KEM, DSA]), undefined, true)).toBe('lost');
    // Yeni sürüme geçince yeni algoritma tabloda: eşi artık yeni değil
    expect(selfQuantum([KEM, DSA, 'Ed25519-TEST', 'X25519-TEST'], undefined, YENI_TABLO, false)).toBe('ready');
  });
});
