// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { firewallPaths, parseMacFirewall } from '../../../desktop/src/mac/firewall';

/**
 * macOS uygulama güvenlik duvarı (socketfilterfw), yetkisiz okunur (MASAUSTU_UYGULAMASI.md 7.5). Çıktılar Codeyzer Screen'de
 * macOS 27.2'de ölçüldü: --getappblocked listede olmayan yol için de "permitted" yazar, yalnız açık bir engel kuralı
 * (macOS'un sorusunu reddetmenin ürünü) "blocked" der.
 */
const ON = 'Firewall is enabled. (State = 1)';
const OFF = 'Firewall is disabled. (State = 0)';
const ESSENTIAL = 'Firewall is blocking all non-essential incoming connections. (State = 2)';
const BLOCK_ALL_OFF = 'Firewall has block all state set to disabled.';
const BLOCK_ALL_ON = 'Firewall has block all state set to enabled.';
const PERMITTED = 'Incoming connection to /Applications/Codeyzer Pass.app/Contents/Helpers/Codeyzer Pass Sync.app is permitted.';
const BLOCKED = 'Incoming connection to /Applications/Codeyzer Pass.app/Contents/Helpers/Codeyzer Pass Sync.app is blocked.';

describe('macOS güvenlik duvarı', () => {
  it('açık güvenlik duvarında yardımcıya engel yoksa izin veriyor sayılmalı', () => {
    expect(parseMacFirewall({ global: ON, blockAll: BLOCK_ALL_OFF, apps: [PERMITTED, PERMITTED] })).toEqual({ state: 'granted' });
  });

  it('kapalı güvenlik duvarı hiçbir şeyi engellemez: diğer anahtarlar etkisiz', () => {
    expect(parseMacFirewall({ global: OFF, blockAll: BLOCK_ALL_ON, apps: [BLOCKED] })).toEqual({ state: 'granted' });
  });

  it('"Gelen tüm bağlantıları engelle" açıksa engel sebebi o olmalı (kural eklemek onu aşamaz)', () => {
    expect(parseMacFirewall({ global: ON, blockAll: BLOCK_ALL_ON, apps: [PERMITTED] })).toEqual({ state: 'denied', firewall: { reason: 'blockAll' } });
  });

  it('State = 2 (yalnız temel hizmetler) de gelen tüm bağlantıları engellemek demek', () => {
    expect(parseMacFirewall({ global: ESSENTIAL, blockAll: BLOCK_ALL_OFF, apps: [PERMITTED] })).toMatchObject({ state: 'denied', firewall: { reason: 'blockAll' } });
  });

  it('paket yolundan ya da program yolundan biri engelliyse engelli sayılmalı', () => {
    expect(parseMacFirewall({ global: ON, blockAll: BLOCK_ALL_OFF, apps: [PERMITTED, BLOCKED] })).toEqual({ state: 'denied', firewall: { reason: 'app' } });
    expect(parseMacFirewall({ global: ON, blockAll: BLOCK_ALL_OFF, apps: [`${BLOCKED.slice(0, -1)}`] })).toMatchObject({ state: 'denied' });
  });

  it('tanınmayan çıktı bilinmiyor sayılmalı: engellenmiş kullanıcıya "sorun yok" denmez', () => {
    const unknown = { state: 'unknown', firewall: { reason: 'unreadable' } };
    expect(parseMacFirewall({ global: 'garip', blockAll: BLOCK_ALL_OFF, apps: [PERMITTED] })).toEqual(unknown);
    expect(parseMacFirewall({ global: ON, blockAll: 'garip', apps: [PERMITTED] })).toEqual(unknown);
    expect(parseMacFirewall({ global: ON, blockAll: BLOCK_ALL_OFF, apps: ['garip'] })).toEqual(unknown);
    expect(parseMacFirewall({ global: ON, blockAll: BLOCK_ALL_OFF, apps: [] })).toEqual(unknown);
    expect(parseMacFirewall({ global: '', blockAll: '', apps: [''] })).toEqual(unknown);
  });

  it('kural paket yoluna da program yoluna da yazılmış olabilir: ikisi de sorulmalı', () => {
    expect(firewallPaths('/Applications/Codeyzer Pass.app/Contents/Helpers/Codeyzer Pass Sync.app/Contents/MacOS/Codeyzer Pass Sync')).toEqual([
      '/Applications/Codeyzer Pass.app/Contents/Helpers/Codeyzer Pass Sync.app',
      '/Applications/Codeyzer Pass.app/Contents/Helpers/Codeyzer Pass Sync.app/Contents/MacOS/Codeyzer Pass Sync',
    ]);
    expect(firewallPaths('/usr/local/bin/codeyzer')).toEqual(['/usr/local/bin/codeyzer']);
  });
});
