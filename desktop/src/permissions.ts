import { shell } from 'electron';
import { UserError } from '../../src/core/errors';
import type { PermissionStatus, SettingsPage } from '../../src/services/permissions/PermissionService';
import { macFirewallStatus } from './mac/firewall';
import { allowThroughWindowsFirewall, windowsFirewallStatus } from './windows/firewall';

/**
 * Ayarlar › İzinler (masaüstü): güvenlik duvarı (aynı ağdaki cihazların bu bilgisayara bağlanması) ve Sistem Ayarları'nın
 * ilgili sayfası. Kamera yok (30 Kasım 2026): bilgisayar QR okumaz, kendi QR'ını gösterir. Yerel ağ izni ağ yardımcısının
 * taramasından (mac/nativeNetwork.ts), iCloud hesabı yardımcının CloudKit'inden gelir. Sayfalar bu sabit listeden açılır: arayüz adres veremez.
 * macOS 27'de Yerel Ağ listesinin adresi yok (Gizlilik ve Güvenlik "No service for Privacy_LocalNetwork" der ve kendi
 * sayfasında kalır): satır oradan yolu tarif eder; anahtar, Apple eklerse doğrudan açılsın diye adreste durur. Güvenlik
 * duvarının anahtarı Ağ sayfasında Güvenlik Duvarı satırını gösterir, alt sayfaya inmez (Codeyzer Screen'de ölçüldü):
 * yol yine satırda yazar. Windows'ta güvenlik duvarının sayfası Windows Güvenliği'nde.
 */
const PAGES: Partial<Record<NodeJS.Platform, Partial<Record<SettingsPage, string>>>> = {
  darwin: {
    localNetwork: 'x-apple.systempreferences:com.apple.settings.PrivacySecurity.extension?Privacy_LocalNetwork',
    icloud: 'x-apple.systempreferences:com.apple.systempreferences.AppleIDSettings:icloud',
    firewall: 'x-apple.systempreferences:com.apple.Network-Settings.extension?Firewall',
  },
  win32: {
    firewall: 'windowsdefender://network/',
  },
};

/** Güvenlik duvarının sorduğu programlar. */
export interface PermissionPaths {
  /** Windows yardımcısı (Codeyzer Pass Helper.exe): kuralları okur ve yazar. */
  windowsHelper: string;
  /** Windows'ta gelen bağlantıyı dinleyen program: uygulamanın kendisi. */
  program: string;
  /** macOS'ta gelen bağlantıyı dinleyen ağ yardımcısının programı (Codeyzer Pass Sync). */
  networkHelper: string;
  /** Windows'un yönetici onayının bağlanacağı pencere (ondalık HWND; 0: öndeki pencere). */
  window(): string;
}

export async function permissionStatus(kind: unknown, paths: PermissionPaths): Promise<PermissionStatus> {
  if (kind === 'firewall') return firewallStatus(paths);
  return { state: 'unavailable' };
}

function firewallStatus(paths: PermissionPaths): Promise<PermissionStatus> {
  if (process.platform === 'darwin') return macFirewallStatus(paths.networkHelper);
  if (process.platform === 'win32') return windowsFirewallStatus(paths.windowsHelper, paths.program);
  return Promise.resolve({ state: 'unavailable' });
}

/**
 * Güvenlik duvarı: Windows'ta kural yazılabiliyorsa yönetici onayıyla yazılır; yazılamıyorsa (gelen tüm bağlantılar engelli,
 * durum okunamadı) ya da macOS'ta (kural yönetici ister) ayarı açılır. Başka bir program ya da kurum politikası yönetiyorsa
 * açılacak bir sayfa yoktur. Başka izin sorulmaz.
 */
export async function requestPermission(kind: unknown, paths: PermissionPaths): Promise<PermissionStatus> {
  if (kind !== 'firewall') return { state: 'unavailable' };
  const current = await firewallStatus(paths);
  if (process.platform === 'win32' && current.firewall?.canAllow) {
    await allowThroughWindowsFirewall(paths.windowsHelper, paths.program, paths.window());
    return firewallStatus(paths);
  }
  if (current.state !== 'granted' && current.firewall?.reason !== 'thirdParty' && current.firewall?.reason !== 'policy') {
    await openSettingsPage('firewall');
  }
  return current;
}

export async function openSettingsPage(page: unknown): Promise<void> {
  const url = typeof page === 'string' ? PAGES[process.platform]?.[page as SettingsPage] : undefined;
  if (!url) throw new UserError('Bu ayar sayfası bu sistemde açılamıyor.');
  await shell.openExternal(url);
}
