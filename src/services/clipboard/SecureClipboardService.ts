import { registerPlugin } from '@capacitor/core';
import { ClipboardService, CopyOptions } from './ClipboardService';

interface SecureClipboardPlugin {
  write(options: { text: string; localOnly: boolean; expiresInSeconds?: number }): Promise<void>;
  clearIfUnchanged(): Promise<void>;
}

/**
 * Telefonların yerel panosu (aynı sözleşme; inceleme bulgusu H6). Silme sayacı yerelde: parolayı yapıştırmak için başka
 * uygulamaya geçince JS'in sayacı durur ya da (Android 10 ve sonrasında) arka plandaki uygulama panoyu okuyamaz.
 * - iPhone (ios/App/App/Plugins/SecureClipboardPlugin.swift): parola sadece bu cihazın panosunda kalır (Evrensel Pano'yla
 *   Mac'e, iPad'e gitmez), süresi dolunca iOS kendisi siler. Pano okunmaz (iOS başka uygulamanın kopyaladığını okumayı
 *   kullanıcıya sorar): değişiklik sayacından anlaşılır, arada başka bir şey kopyalanmadıysa silinir.
 * - Android (android/…/pano/): parola "gizli" işaretli (önizlemede ve klavyenin pano geçmişinde görünmez). Süre dolunca
 *   yerel zamanlayıcı ve sistem alarmı siler; karar okumadan verilir (ClipboardRule): uygulama öndeyse pano yazılanla
 *   karşılaştırılır, arkadaysa silinir. Uygulama öne gelince ve kilitte de.
 */
export class SecureClipboardService implements ClipboardService {
  private readonly plugin = registerPlugin<SecureClipboardPlugin>('SecureClipboard');

  write(text: string, options: CopyOptions = {}): Promise<void> {
    return this.plugin.write({ text, localOnly: options.localOnly === true, expiresInSeconds: options.clearAfterSeconds });
  }

  clearIfUnchanged(): Promise<void> {
    return this.plugin.clearIfUnchanged();
  }
}
