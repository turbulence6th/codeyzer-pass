import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import type { PermissionStatus } from '../../../src/services/permissions/PermissionService';

/**
 * macOS uygulama güvenlik duvarı: aynı ağdaki cihazların bu Mac'e bağlanması (MASAUSTU_UYGULAMASI.md 7.5). Gelen bağlantıyı
 * ağ yardımcısı (Codeyzer Pass Sync) dinler. macOS ilk seferde "gelen bağlantılara izin verilsin mi?" diye bir kez sorar;
 * "Reddet" yardımcıya bir engel kuralı yazar ve bir daha sormaz: eşler bu Mac'i görür ama bağlanamaz, hiçbir yerde hata
 * çıkmaz. Kural eklemek yönetici ister: satır yalnız durumu gösterir ve Ağ › Güvenlik Duvarı'nı açar.
 * Okuma yetki istemez (socketfilterfw --get…). Codeyzer Screen'in macFirewall.ts'inden; çıktı biçimleri orada macOS 27.2'de
 * ölçüldü. Tanınmayan çıktı bilinmiyor sayılır: engellenmiş kullanıcıya "sorun yok" denmez.
 */
const SOCKETFILTERFW = '/usr/libexec/ApplicationFirewall/socketfilterfw';
const TIMEOUT_MS = 3000;

export interface MacFirewallOutput {
  /** --getglobalstate: "Firewall is enabled. (State = 1)"; 0 kapalı, 2 yalnız temel hizmetler. */
  global: string;
  /** --getblockall: "Firewall has block all state set to disabled." */
  blockAll: string;
  /**
   * Yardımcının paket ve program yolu için --getappblocked: "Incoming connection to <yol> is permitted." Listede olmayan
   * yol için de "permitted" yazar; yalnız açık bir engel kuralı (reddetmenin ürünü) "is blocked." der.
   */
  apps: string[];
}

const UNREADABLE: PermissionStatus = { state: 'unknown', firewall: { reason: 'unreadable' } };

export function parseMacFirewall(output: MacFirewallOutput): PermissionStatus {
  const global = /\(State = (\d)\)/.exec(output.global);
  const blockAll = /block all state set to (enabled|disabled)/.exec(output.blockAll);
  if (!global || !blockAll || output.apps.length === 0) return UNREADABLE;
  let appBlocked = false;
  for (const line of output.apps.map((text) => text.trim())) {
    if (/ is blocked\.?$/.test(line)) appBlocked = true;
    else if (!/ is permitted\.?$/.test(line)) return UNREADABLE;
  }
  const state = Number(global[1]);
  // Kapalı güvenlik duvarı hiçbir şeyi engellemez; diğer anahtarlar etkisizdir
  if (state === 0) return { state: 'granted' };
  // State = 2 (yalnız temel hizmetler) "Gelen tüm bağlantıları engelle"nin karşılığıdır
  if (blockAll[1] === 'enabled' || state === 2) return { state: 'denied', firewall: { reason: 'blockAll' } };
  if (appBlocked) return { state: 'denied', firewall: { reason: 'app' } };
  return { state: 'granted' };
}

/** Kural paket yoluna da program yoluna da yazılmış olabilir (listede ikisi de görülür): ikisi de sorulur, biri engelliyse engellidir. */
export function firewallPaths(executable: string): string[] {
  const bundle = /^(.*?\.app)\/Contents\/MacOS\//.exec(executable);
  return bundle ? [bundle[1], executable] : [executable];
}

function run(args: string[]): Promise<string> {
  return new Promise((resolve) => {
    execFile(SOCKETFILTERFW, args, { timeout: TIMEOUT_MS }, (_error, stdout) => resolve(String(stdout ?? '')));
  });
}

/** executable: gelen bağlantıyı dinleyen ağ yardımcısının programı (Codeyzer Pass Sync). */
export async function macFirewallStatus(executable: string): Promise<PermissionStatus> {
  if (!existsSync(SOCKETFILTERFW) || !existsSync(executable)) return UNREADABLE;
  const [global, blockAll, ...apps] = await Promise.all([
    run(['--getglobalstate']),
    run(['--getblockall']),
    ...firewallPaths(executable).map((path) => run(['--getappblocked', path])),
  ]);
  return parseMacFirewall({ global, blockAll, apps });
}
