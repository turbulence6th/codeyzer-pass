import { type PluginListenerHandle, registerPlugin } from '@capacitor/core';
import { ApprovedBrowser, AutofillIdentity, AutofillService, BrowserAutofill } from './AutofillService';
import { getDesktopBridge } from '../desktop/desktopBridge';
import { getPlatformType, PlatformType } from '../../utils/platformUtil';

export interface AutofillPlugin {
  status(): Promise<{ enabled: boolean }>;
  /** stored: false → otomatik doldurma kapalı, sistem kimlikleri kabul etmedi. */
  updateIdentities(options: { identities: AutofillIdentity[] }): Promise<{ stored: boolean }>;
  requestEnable(): Promise<{ enabled: boolean }>;
  openSettings(): Promise<void>;
  /** Sadece Android. */
  browsers?(): Promise<{ browsers: BrowserAutofill[] }>;
  openBrowserSettings?(options: { id: string }): Promise<void>;
  /** Sadece Android: kullanıcının güvendiği ikinci kat tarayıcılar (autofill/BrowserApprovals). */
  approvedBrowsers?(): Promise<{ browsers: ApprovedBrowser[] }>;
  revokeBrowser?(options: { id: string }): Promise<void>;
  /** Sadece Android: servis kaydedilecek bir parola bekletti (PendingLogins.onAdded). */
  addListener?(event: 'loginsPending', handler: () => void): Promise<PluginListenerHandle>;
}

/**
 * iOS: ios/App/App/Plugins/AutofillPlugin.swift; parolaları ios/App/AutoFillExtension verir. Mac: aynı işler masaüstü
 * köprüsünden ana süreçteki yerel modülde (desktop/mac/oneriler); parolaları Mac uzantısı verir (desktop/mac/doldurma). Android:
 * android/…/plugins/AutofillPlugin.kt; öneri kimliği deposu yok, parolaları otomatik doldurma servisi verir (autofill/).
 */
export class SystemAutofillService implements AutofillService {
  readonly supported = true;
  /** Son görülen durum: kapalıdan açığa geçiş dinleyicilere bildirilir. */
  private enabled?: boolean;
  private readonly listeners = new Set<() => void>();

  /**
   * android: öneriler uygulamalarda da gösterilir, tarayıcıların otomatik doldurma ayarı ve kullanıcının güvendiği tarayıcılar
   * sorulur. Tarayıcı metotları sadece Android eklentisinde var; Capacitor'ın vekil nesnesinde her metot var görünür, bu yüzden
   * platforma göre bayrakla.
   */
  constructor(
    private readonly plugin: AutofillPlugin = registerPlugin<AutofillPlugin>('Autofill'),
    private readonly android = false,
    private readonly passkeys = false,
  ) {}

  get appSuggestions(): boolean {
    return this.android;
  }

  get passkeySuggestions(): boolean {
    return this.passkeys;
  }

  /** iPhone ve Mac'in öneri deposu alan adıyla eşleştirir; Android'in doldurma hizmeti bağlı siteleri kendisi bulur. */
  get linkedSiteIdentities(): boolean {
    return !this.android;
  }

  get saveLogins(): boolean {
    return this.android;
  }

  onLoginsPending(handler: () => void): () => void {
    if (!this.android || !this.plugin.addListener) return () => undefined;
    const registration = this.plugin.addListener('loginsPending', handler);
    return () => void registration.then((handle) => handle.remove()).catch(() => undefined);
  }

  async status(): Promise<{ enabled: boolean }> {
    const status = await this.plugin.status();
    this.observe(status.enabled);
    return status;
  }

  async updateIdentities(identities: AutofillIdentity[]): Promise<boolean> {
    const { stored } = await this.plugin.updateIdentities({ identities });
    this.enabled = stored;
    return stored;
  }

  async requestEnable(): Promise<boolean> {
    const { enabled } = await this.plugin.requestEnable();
    this.observe(enabled);
    return enabled;
  }

  openSettings(): Promise<void> {
    return this.plugin.openSettings();
  }

  onEnabled(handler: () => void): () => void {
    this.listeners.add(handler);
    return () => this.listeners.delete(handler);
  }

  async browsers(): Promise<BrowserAutofill[]> {
    if (!this.android || !this.plugin.browsers) return [];
    return (await this.plugin.browsers()).browsers;
  }

  async openBrowserSettings(id: string): Promise<void> {
    if (this.android && this.plugin.openBrowserSettings) await this.plugin.openBrowserSettings({ id });
  }

  async approvedBrowsers(): Promise<ApprovedBrowser[]> {
    if (!this.android || !this.plugin.approvedBrowsers) return [];
    return (await this.plugin.approvedBrowsers()).browsers;
  }

  async revokeBrowser(id: string): Promise<void> {
    if (this.android && this.plugin.revokeBrowser) await this.plugin.revokeBrowser({ id });
  }

  private observe(enabled: boolean): void {
    const turnedOn = enabled && this.enabled === false;
    this.enabled = enabled;
    if (turnedOn) this.listeners.forEach((listener) => listener());
  }
}

/** Mac: köprünün otomatik doldurma işleri, iOS eklentisinin biçiminde. */
function desktopAutofillPlugin(): AutofillPlugin {
  const autofill = getDesktopBridge().autofill;
  return {
    status: () => autofill.status(),
    updateIdentities: async ({ identities }) => ({ stored: await autofill.updateIdentities(identities) }),
    requestEnable: async () => ({ enabled: await autofill.requestEnable() }),
    openSettings: () => autofill.openSettings(),
  };
}

/** Windows ve Linux'ta doldurmayı Chrome eklentisi yapar. */
class NoAutofillService implements AutofillService {
  readonly supported = false;

  async status(): Promise<{ enabled: boolean }> {
    return { enabled: false };
  }

  async updateIdentities(): Promise<boolean> {
    return false;
  }

  async requestEnable(): Promise<boolean> {
    return false;
  }

  async openSettings(): Promise<void> {}

  onEnabled(): () => void {
    return () => undefined;
  }

  async browsers(): Promise<BrowserAutofill[]> {
    return [];
  }

  async openBrowserSettings(): Promise<void> {}

  async approvedBrowsers(): Promise<ApprovedBrowser[]> {
    return [];
  }

  async revokeBrowser(): Promise<void> {}
}

export function getAutofillService(): AutofillService {
  const platform = getPlatformType();
  if (platform === PlatformType.ANDROID) return new SystemAutofillService(registerPlugin<AutofillPlugin>('Autofill'), true);
  if (platform === PlatformType.IOS) return new SystemAutofillService(registerPlugin<AutofillPlugin>('Autofill'), false, true);
  if (platform === PlatformType.DESKTOP && getDesktopBridge().os === 'macos') return new SystemAutofillService(desktopAutofillPlugin());
  return new NoAutofillService();
}
