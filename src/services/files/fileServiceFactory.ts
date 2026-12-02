import { getDesktopBridge } from '../desktop/desktopBridge';
import { getPlatformType, PlatformType } from '../../utils/platformUtil';
import { CapacitorFileService } from './CapacitorFileService';
import { UserError } from '../../core/errors';
import { fileError, FileFilter, FileService, OpenedFile, SavedFile } from './FileService';
import { WebFileService } from './WebFileService';

/** Masaüstü: sistemin kaydetme ve açma pencereleri ana süreçte açılır, dosyayı ana süreç yazar ve okur (desktop/src/files.ts). */
class DesktopFileService implements FileService {
  isSupported(): boolean {
    return true;
  }

  save(file: SavedFile): Promise<boolean> {
    return getDesktopBridge().files.save(file).catch((cause: unknown) => {
      throw fileError(cause, 'save');
    });
  }

  open(filter: FileFilter): Promise<OpenedFile | null> {
    return getDesktopBridge().files.open(filter).catch((cause: unknown) => {
      throw fileError(cause, 'open');
    });
  }
}

/** Chrome eklentisi: kasa tutmaz, yedek masaüstünde alınır ve yüklenir. */
class NoFileService implements FileService {
  isSupported(): boolean {
    return false;
  }

  async save(): Promise<boolean> {
    throw new UserError('Dosya bu platformda kaydedilemez.');
  }

  async open(): Promise<OpenedFile | null> {
    throw new UserError('Dosya bu platformda açılamaz.');
  }
}

export function getFileService(): FileService {
  switch (getPlatformType()) {
    case PlatformType.DESKTOP:
      return new DesktopFileService();
    case PlatformType.IOS:
    case PlatformType.ANDROID:
      return new CapacitorFileService();
    case PlatformType.WEB:
      return new WebFileService();
    default:
      return new NoFileService();
  }
}
