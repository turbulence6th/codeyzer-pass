import { UserError } from '../core/errors';
import type { FileService } from '../services/files/FileService';

/**
 * Yedek açıcı (YEDEK_VE_KURTARMA.md 3.13): şifreli yedeği uygulama olmadan açan MIT lisanslı tek HTML dosyası. Derleme onu
 * depodaki `yedek-acici/yedek-acici.html`'den pakete kopyalar (scripts/yedek-acici/paket.mjs); uygulama paketteki dosyayı
 * okur ve kullanıcının seçtiği yere (yedeğin yanına) yazar. Açıcı uygulamada hiç çalıştırılmaz, yalnız dosya olarak yazılır.
 * Kasa verisi taşımadığından kaydetmek kimliği yeniden doğrulamaz (yalnız yedeğin kendisi doğrular).
 */
export const BACKUP_OPENER_FILE = 'yedek-acici.html';

/** Açıcının başındaki yorumda yazar: pakette dosya yoksa sunucunun yerine verdiği başka sayfa (index.html) kaydedilmesin. */
const OPENER_MARK = 'Codeyzer Pass backup opener';

/** Paketteki açıcı: sayfanın adresine göre (masaüstünde app://codeyzer/, mobilde Capacitor'ın kökü); okumak ağa gitmez. */
export async function loadBackupOpener(fetcher: typeof fetch = (input, init) => fetch(input, init)): Promise<string> {
  let text: string;
  try {
    const response = await fetcher(BACKUP_OPENER_FILE, { cache: 'no-store' });
    if (!response.ok) throw new Error(`Yedek açıcı okunamadı: ${response.status}`);
    text = await response.text();
  } catch (cause) {
    throw new UserError('Yedek açıcı bu pakette bulunamadı.', { cause });
  }
  if (!text.includes(OPENER_MARK)) throw new UserError('Yedek açıcı bu pakette bulunamadı.');
  return text;
}

/** Açıcıyı sistemin kaydetme penceresiyle kaydeder; kullanıcı vazgeçerse false. */
export async function saveBackupOpener(files: FileService, fetcher?: typeof fetch): Promise<boolean> {
  const text = await loadBackupOpener(fetcher);
  return files.save({ name: BACKUP_OPENER_FILE, mimeType: 'text/html', text });
}
