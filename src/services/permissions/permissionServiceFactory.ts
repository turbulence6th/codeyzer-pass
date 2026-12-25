import { registerPlugin } from '@capacitor/core';
import { getDesktopBridge } from '../desktop/desktopBridge';
import { getPlatformType, PlatformType } from '../../utils/platformUtil';
import type { BackgroundPage, PermissionKind, PermissionService, PermissionStatus, SettingsPage } from './PermissionService';

/** page: Android'de arka planda yenileme satırının açacağı sayfa (izin/BackgroundSettings.kt). */
interface PluginStatus {
  state: PermissionStatus['state'];
  type?: PermissionStatus['biometry'];
  page?: BackgroundPage;
}

interface PermissionsPlugin {
  status(options: { kind: PermissionKind }): Promise<PluginStatus>;
  request(options: { kind: PermissionKind }): Promise<PluginStatus>;
  openSettings(): Promise<void>;
}

/**
 * Yerel eklenti, iki platformda aynı sözleşme. iOS (ios/App/App/Plugins/PermissionsPlugin.swift): yerel ağ, kamera,
 * Face ID ve arka planda yenileme anahtarları uygulamanın ayar sayfasındadır; iCloud'un sayfasını uygulamalar açamaz.
 * Android (android/app/src/main/java/com/codeyzer/pass/plugins/PermissionsPlugin.kt): uygulama kapalıyken eşitlemeyi
 * engelleyen pil kısıtlaması (üreticiye göre pil sayfası, Xiaomi'de Pil tasarrufu, Huawei'de Uygulama başlatma; açılacak
 * sayfa durumla gelir) ve Xiaomi'de otomatik başlatma (uygulama bilgisi).
 */
class NativePermissionService implements PermissionService {
  constructor(
    readonly kinds: readonly PermissionKind[],
    readonly pages: readonly SettingsPage[],
    private readonly plugin: PermissionsPlugin = registerPlugin<PermissionsPlugin>('Permissions')
  ) {}

  async status(kind: PermissionKind): Promise<PermissionStatus> {
    return toStatus(await this.plugin.status({ kind }));
  }

  async request(kind: PermissionKind): Promise<PermissionStatus> {
    return toStatus(await this.plugin.request({ kind }));
  }

  async openSettings(page: SettingsPage): Promise<void> {
    if (page !== 'icloud') await this.plugin.openSettings();
  }
}

function toStatus({ state, type, page }: PluginStatus): PermissionStatus {
  return { state, biometry: type, ...(page && { opens: page }) };
}

/**
 * Masaüstü: güvenlik duvarı ve Sistem Ayarları sayfaları ana süreçte (desktop/src/permissions.ts). Kamera yok (30 Kasım
 * 2026 kararı): bilgisayar QR okumaz, kendi QR'ını gösterir, telefon okur. Güvenlik duvarı macOS'ta ve Windows'ta: aynı
 * ağdaki cihazların bu bilgisayara bağlanması. Linux'ta satır yok: dağıtımların varsayılanı gelen
 * bağlantıyı engellemiyor (Ubuntu'da ufw kapalı gelir, Fedora Workstation yüksek portları ve mDNS'i açık tutar).
 */
class DesktopPermissionService implements PermissionService {
  readonly kinds: readonly PermissionKind[];
  readonly pages: readonly SettingsPage[];

  constructor() {
    const os = getDesktopBridge().os;
    this.kinds = os === 'macos' || os === 'windows' ? ['firewall'] : [];
    this.pages = os === 'macos' ? ['localNetwork', 'icloud', 'firewall'] : os === 'windows' ? ['firewall'] : [];
  }

  status(kind: PermissionKind): Promise<PermissionStatus> {
    return getDesktopBridge().permissions.status(kind);
  }

  request(kind: PermissionKind): Promise<PermissionStatus> {
    return getDesktopBridge().permissions.request(kind);
  }

  openSettings(page: SettingsPage): Promise<void> {
    return getDesktopBridge().permissions.openSettings(page);
  }
}

export class NoPermissionService implements PermissionService {
  readonly kinds = [] as const;
  readonly pages = [] as const;

  async status(): Promise<PermissionStatus> {
    return { state: 'unavailable' };
  }

  async request(): Promise<PermissionStatus> {
    return { state: 'unavailable' };
  }

  async openSettings(): Promise<void> {}
}

export function getPermissionService(): PermissionService {
  switch (getPlatformType()) {
    case PlatformType.IOS:
      return new NativePermissionService(['camera', 'biometry', 'backgroundRefresh'], ['localNetwork', 'camera', 'app']);
    case PlatformType.ANDROID:
      return new NativePermissionService(['backgroundRefresh', 'autostart'], ['app']);
    case PlatformType.DESKTOP:
      return new DesktopPermissionService();
    default:
      return new NoPermissionService();
  }
}
