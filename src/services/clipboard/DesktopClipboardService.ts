import { getDesktopBridge } from '../desktop/desktopBridge';
import { ClipboardService, CopyOptions } from './ClipboardService';

/**
 * Masaüstü (Electron): pano ana süreçte yazılır ve silinir (desktop/src/clipboard.ts; inceleme bulgusu H6). Tarayıcının pano
 * API'si odak ister: kullanıcı yapıştırmak için başka uygulamaya geçince silme reddediliyordu. Parola ve kod (localOnly)
 * gizli işaretlenir: macOS'ta Evrensel Pano'ya ve pano yöneticilerine, Windows'ta pano geçmişine ve bulut panosuna gitmez.
 * Süreyi ana süreç tutar (gizli pencerede arayüzün sayacı yavaşlar); clearIfUnchanged kilitte hemen siler.
 */
export class DesktopClipboardService implements ClipboardService {
  write(text: string, options: CopyOptions = {}): Promise<void> {
    return getDesktopBridge().clipboard.write(text, { concealed: options.localOnly === true, clearAfterSeconds: options.clearAfterSeconds });
  }

  clearIfUnchanged(): Promise<void> {
    return getDesktopBridge().clipboard.clear();
  }
}
