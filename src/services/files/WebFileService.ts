import { UserError } from '../../core/errors';
import { FileFilter, FileService, MAX_OPENED_FILE_BYTES, OpenedFile, SavedFile } from './FileService';

/** Web (geliştirme): kaydetmek tarayıcının indirmesidir (nereye kaydedileceğini tarayıcı belirler), açmak dosya seçicisi. */
export class WebFileService implements FileService {
  isSupported(): boolean {
    return true;
  }

  async save({ name, mimeType, text }: SavedFile): Promise<boolean> {
    const url = URL.createObjectURL(new Blob([text], { type: mimeType }));
    const link = Object.assign(document.createElement('a'), { href: url, download: name });
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return true;
  }

  open({ extensions, mimeTypes }: FileFilter): Promise<OpenedFile | null> {
    return new Promise((resolve, reject) => {
      const input = Object.assign(document.createElement('input'), {
        type: 'file',
        accept: [...extensions.map((extension) => `.${extension}`), ...mimeTypes].join(','),
      });
      input.addEventListener('cancel', () => resolve(null));
      input.addEventListener('change', () => {
        const file = input.files?.[0];
        if (!file) return resolve(null);
        if (file.size > MAX_OPENED_FILE_BYTES) return reject(new UserError('Dosya çok büyük.'));
        file.text().then((text) => resolve({ name: file.name, text }), (cause: unknown) => reject(new UserError('Dosya açılamadı.', { cause })));
      });
      input.click();
    });
  }
}
