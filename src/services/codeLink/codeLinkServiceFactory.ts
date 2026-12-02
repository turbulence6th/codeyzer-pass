import { App } from '@capacitor/app';
import { CodeLinkService } from './CodeLinkService';
import { getDesktopBridge } from '../desktop/desktopBridge';
import { getPlatformType, PlatformType } from '../../utils/platformUtil';

const CODE_LINK = /^otpauth(-migration)?:\/\//i;

/** Masaüstü: Electron ana süreci macOS'un açtırdığı otpauth bağlantısını iletir (Info.plist'te bildirilen şemalar). */
class DesktopCodeLinkService implements CodeLinkService {
  subscribe(onLink: (url: string) => void): () => void {
    return getDesktopBridge().codeLinks.subscribe(onLink);
  }
}

/**
 * iOS: uygulama otpauth ve otpauth-migration şemalarını bildirir (Info.plist › CFBundleURLTypes): Ayarlar › Genel ›
 * Otomatik Doldurma ve Parolalar'da doğrulama kodlarının kurulacağı uygulamalar listesine girer; Kamera'nın ya da
 * Safari'nin açtığı kurulum QR'ı Codeyzer Pass'te açılır. Bağlantı sahneden Capacitor'a gelir (SceneDelegate); uygulama
 * bağlantıyla açıldıysa ilk bağlantı da verilir (iki yoldan gelen aynı bağlantı bir kez).
 */
export class CapacitorCodeLinkService implements CodeLinkService {
  subscribe(onLink: (url: string) => void): () => void {
    let active = true;
    let last: { url: string; at: number } | undefined;
    const deliver = (url: string | undefined) => {
      if (!active || !url || !CODE_LINK.test(url)) return;
      // Açılış bağlantısı hem getLaunchUrl'den hem saklanan appUrlOpen olayından gelebilir
      if (last?.url === url && Date.now() - last.at < 3000) return;
      last = { url, at: Date.now() };
      onLink(url);
    };
    void App.getLaunchUrl()
      .then((opened) => deliver(opened?.url))
      .catch(() => undefined);
    const listener = App.addListener('appUrlOpen', ({ url }) => deliver(url));
    return () => {
      active = false;
      void listener.then((handle) => handle.remove());
    };
  }
}

/** Diğer platformlarda henüz yok: kod, kayıt formunda QR taranarak ya da bağlantı yapıştırılarak eklenir. */
class NoCodeLinkService implements CodeLinkService {
  subscribe(): () => void {
    return () => undefined;
  }
}

export function getCodeLinkService(): CodeLinkService {
  const platform = getPlatformType();
  if (platform === PlatformType.DESKTOP) return new DesktopCodeLinkService();
  if (platform === PlatformType.IOS) return new CapacitorCodeLinkService();
  return new NoCodeLinkService();
}
