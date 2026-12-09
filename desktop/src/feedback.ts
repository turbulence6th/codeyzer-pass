import { app, net } from 'electron';
import { checkFeedbackDraft, sendFeedbackRequest, type FeedbackPlatform } from '../../src/app/feedback';
import { getLocale } from '../../src/i18n/locale';

const PLATFORMS: Partial<Record<NodeJS.Platform, FeedbackPlatform>> = { darwin: 'mac', win32: 'windows', linux: 'linux' };

/**
 * Ayarlar › Destek › Geri bildirim gönder (MASAUSTU_UYGULAMASI.md 7.12). Sayfa yalnız taslağı verir (metin, cevap adresi,
 * ekran görüntüsü); adres sabittir (src/app/feedback.ts › FEEDBACK_URL), uygulamanın sürümünü, dilini ve işletim sisteminin
 * sürümünü ana süreç ekler. Uygulama geri bildirim sunucusuna yalnız burada, kullanıcı Gönder'e basınca bağlanır; taslak
 * diske yazılmaz.
 */
export async function sendFeedback(input: unknown): Promise<void> {
  const draft = checkFeedbackDraft(input);
  const platform = PLATFORMS[process.platform];
  if (!platform) throw new Error('Desteklenmeyen işletim sistemi.');
  await sendFeedbackRequest((url, init) => net.fetch(url, init), draft, {
    platform,
    version: app.getVersion(),
    locale: getLocale(),
    os: process.getSystemVersion(),
  });
}
