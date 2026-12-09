import { FEEDBACK_SCREENSHOT_MAX, screenshotPlan, type FeedbackScreenshot } from '../app/feedback';
import { UserError } from '../core/errors';

/** Geri bildirime eklenecek görüntü: gönderilecek hali ve önizlemesi (sayfanın CSP'si blob: adresini açmaz, data: açar). */
export interface PreparedScreenshot {
  screenshot: FeedbackScreenshot;
  preview: string;
  bytes: number;
}

function base64Of(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result);
      resolve(url.slice(url.indexOf(',') + 1));
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function encode(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
}

/**
 * Kullanıcının yapıştırdığı, sürüklediği ya da seçtiği görüntüyü JPEG'e yeniden kodlar (MASAUSTU_UYGULAMASI.md 7.12):
 * boyutu sınırın altına iner (`screenshotPlan`, sığan ilk deneme) ve üst veri (konum, cihaz) düşer; sunucu görüntüyü açmaz,
 * temizlemez. Saydam yerler beyaz olur. Görüntü yalnız bellekte durur.
 */
export async function prepareScreenshot(file: Blob): Promise<PreparedScreenshot> {
  if (!file.type.startsWith('image/')) throw new UserError('Bu dosya bir resim değil.');
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch (error) {
    throw new UserError('Görüntü açılamadı. PNG ya da JPEG bir görüntü dene.', { cause: error });
  }
  try {
    if (!bitmap.width || !bitmap.height) throw new UserError('Görüntü açılamadı. PNG ya da JPEG bir görüntü dene.');
    for (const step of screenshotPlan(bitmap.width, bitmap.height)) {
      const canvas = document.createElement('canvas');
      canvas.width = step.width;
      canvas.height = step.height;
      const context = canvas.getContext('2d');
      if (!context) throw new UserError('Görüntü açılamadı. PNG ya da JPEG bir görüntü dene.');
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, step.width, step.height);
      context.drawImage(bitmap, 0, 0, step.width, step.height);
      const blob = await encode(canvas, step.quality);
      if (blob && blob.size <= FEEDBACK_SCREENSHOT_MAX) {
        const data = await base64Of(blob);
        return { screenshot: { type: 'image/jpeg', data }, preview: `data:image/jpeg;base64,${data}`, bytes: blob.size };
      }
    }
  } finally {
    bitmap.close();
  }
  throw new UserError('Görüntü çok büyük; daha küçük bir görüntü ekle.');
}
