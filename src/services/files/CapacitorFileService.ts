import { registerPlugin } from '@capacitor/core';
import { fileError, FileFilter, FileService, OpenedFile, SavedFile } from './FileService';

interface FilesPlugin {
  save(options: SavedFile): Promise<{ saved: boolean }>;
  open(options: FileFilter): Promise<Partial<OpenedFile>>;
}

const Files = registerPlugin<FilesPlugin>('Files');

/**
 * iOS: Dosyalar'ın kaydetme ve açma pencereleri (UIDocumentPickerViewController; bu iPhone, USB bellek, iCloud Drive;
 * ios/App/App/Plugins/FilesPlugin.swift). Android: sistemin dosya seçicisi (ACTION_CREATE_DOCUMENT ve ACTION_OPEN_DOCUMENT;
 * cihaz, USB bellek, Drive; android/.../plugins/FilesPlugin.kt).
 */
export class CapacitorFileService implements FileService {
  constructor(private readonly files: FilesPlugin = Files) {}

  isSupported(): boolean {
    return true;
  }

  /** Vazgeçilen pencere false; hatanın sebebi (yerel katmanın, sistemin iletisi) günlüğe gider (fileError). */
  async save(file: SavedFile): Promise<boolean> {
    try {
      return (await this.files.save(file)).saved;
    } catch (cause) {
      throw fileError(cause, 'save');
    }
  }

  /** Vazgeçilen pencere null. Sınırı (MAX_OPENED_FILE_BYTES) aşan dosyayı yerel katman 'buyuk' koduyla reddeder. */
  async open(filter: FileFilter): Promise<OpenedFile | null> {
    let opened: Partial<OpenedFile>;
    try {
      opened = await this.files.open(filter);
    } catch (cause) {
      throw fileError(cause, 'open');
    }
    const { name, text } = opened;
    return typeof name === 'string' && typeof text === 'string' ? { name, text } : null;
  }
}
