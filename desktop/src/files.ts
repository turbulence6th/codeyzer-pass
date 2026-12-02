import { app, BrowserWindow, dialog, OpenDialogOptions, SaveDialogOptions } from 'electron';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { UserError } from '../../src/core/errors';

/** Şifreli yedek birkaç MB'ı geçmez (1000 kayıt ~300 KB); sınır, sayfanın ana süreçle sınırsız veri taşıyamaması için. */
const MAX_FILE_BYTES = 64 * 1024 * 1024;
const FILE_NAME = /^[\w.-]{1,100}$/;
const EXTENSION = /^[a-z0-9]{1,10}$/i;

/**
 * Son kaydedilen dosyanın klasörü (uygulama açıkken): sonraki kaydetme penceresi orada açılır, yedekten sonra kaydedilen
 * yedek açıcı yedeğin yanına düşer (YEDEK_VE_KURTARMA.md 3.13). Diske yazılmaz.
 */
let lastDirectory: string | undefined;

/**
 * Sistemin kaydetme penceresi (şifreli yedek: USB bellek, Belgeler): yeri kullanıcı seçer, dosyayı ana süreç yazar. Sayfa
 * sadece önerilen adı ve içeriği verir; başka bir yola yazdıramaz. Kullanıcı vazgeçerse false.
 */
export async function saveFile(window: BrowserWindow | null, file: unknown): Promise<boolean> {
  const { name, text } = (file ?? {}) as { name?: unknown; text?: unknown };
  if (typeof name !== 'string' || !FILE_NAME.test(name) || typeof text !== 'string' || Buffer.byteLength(text) > MAX_FILE_BYTES) {
    throw new Error('Geçersiz dosya.');
  }
  const extension = path.extname(name).slice(1);
  const options: SaveDialogOptions = {
    defaultPath: path.join(lastDirectory ?? app.getPath('documents'), name),
    ...(extension && { filters: [{ name: extension.toUpperCase(), extensions: [extension] }] }),
  };
  const { canceled, filePath } = window && !window.isDestroyed() ? await dialog.showSaveDialog(window, options) : await dialog.showSaveDialog(options);
  if (canceled || !filePath) return false;
  // Var olan dosyanın üstüne yazmayı pencere sorar; dosya sadece bu kullanıcıya açık (USB belleğin dosya sisteminde izin yoksa yok sayılır)
  await fs.writeFile(filePath, text, { mode: 0o600 });
  lastDirectory = path.dirname(filePath);
  return true;
}

/**
 * Sistemin açma penceresi: dosyayı kullanıcı seçer, ana süreç okuyup metnini verir. Sayfa yol veremez, sadece seçilen
 * dosya okunur. Kullanıcı vazgeçerse null.
 */
export async function openFile(window: BrowserWindow | null, filter: unknown): Promise<{ name: string; text: string } | null> {
  const extensions = (filter as { extensions?: unknown } | null)?.extensions;
  if (!Array.isArray(extensions) || extensions.length > 10 || !extensions.every((extension) => typeof extension === 'string' && EXTENSION.test(extension))) {
    throw new Error('Geçersiz süzgeç.');
  }
  const options: OpenDialogOptions = {
    defaultPath: app.getPath('documents'),
    properties: ['openFile'],
    ...(extensions.length > 0 && { filters: [{ name: extensions.map((extension) => extension.toUpperCase()).join(', '), extensions }] }),
  };
  const { canceled, filePaths } = window && !window.isDestroyed() ? await dialog.showOpenDialog(window, options) : await dialog.showOpenDialog(options);
  const [filePath] = filePaths;
  if (canceled || !filePath) return null;
  const { size } = await fs.stat(filePath);
  // Sayfa iletiyi gösterir, kodu telefonun dosya eklentisininkiyle aynı (src/services/files/FileService.ts › fileError)
  if (size > MAX_FILE_BYTES) throw Object.assign(new UserError('Dosya çok büyük.'), { code: 'buyuk' });
  return { name: path.basename(filePath), text: await fs.readFile(filePath, 'utf8') };
}
