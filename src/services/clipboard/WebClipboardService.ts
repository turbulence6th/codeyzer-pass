import { ClipboardService } from './ClipboardService';

/** Tarayıcı ve masaüstü. Pano okumak izin istediği için temizleme koşulsuz yapılır. */
export class WebClipboardService implements ClipboardService {
  async write(text: string): Promise<void> {
    await navigator.clipboard.writeText(text);
  }

  async clearIfUnchanged(): Promise<void> {
    try {
      await navigator.clipboard.writeText('');
    } catch {
      // Sayfa odakta değilse tarayıcı yazmaya izin vermez; bir sonraki kopyalama zaten üzerine yazar
    }
  }
}
