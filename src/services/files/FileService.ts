import { asUserError, type UserError } from '../../core/errors';
import type { MsgId } from '../../i18n';

export interface SavedFile {
  /** Önerilen dosya adı; kullanıcı pencerede değiştirebilir. */
  name: string;
  mimeType: string;
  text: string;
}

export interface OpenedFile {
  name: string;
  text: string;
}

/** Seçicide gösterilen dosyalar: masaüstü ve iPhone uzantıya, Android MIME türüne göre süzer. */
export interface FileFilter {
  extensions: string[];
  mimeTypes: string[];
}

/** Açılan dosyanın üst sınırı: şifreli yedek birkaç MB'ı geçmez (1000 kayıt ~300 KB). */
export const MAX_OPENED_FILE_BYTES = 64 * 1024 * 1024;

/**
 * Kullanıcının seçtiği yere dosya kaydetme ve seçtiği dosyayı açma (şifreli yedek: USB bellek). Yeri ve dosyayı sistemin
 * penceresinde kullanıcı seçer; uygulama dosya sistemini dolaşmaz, sadece seçilen dosyaya yazar ya da onu okur.
 */
export interface FileService {
  isSupported(): boolean;
  /** Kullanıcı pencereden vazgeçerse false. */
  save(file: SavedFile): Promise<boolean>;
  /** Metin dosyası (UTF-8); kullanıcı vazgeçerse null. */
  open(filter: FileFilter): Promise<OpenedFile | null>;
}

/**
 * Dosya kaydedilemedi ya da açılamadı: kullanıcıya kısa Türkçe ileti, sistemin iletisi sebep olarak günlüğe (inceleme
 * bulgusu A7). Uygulamanın kendi iletisi (UserError: masaüstünün "Dosya çok büyük.") olduğu gibi geçer; sınırı aşan
 * dosyayı yerel katman 'buyuk' koduyla reddeder.
 */
export function fileError(cause: unknown, action: 'save' | 'open'): UserError {
  const tooLarge = (cause as { code?: unknown } | null)?.code === 'buyuk';
  const key: MsgId = tooLarge ? 'Dosya çok büyük.' : action === 'save' ? 'Dosya kaydedilemedi.' : 'Dosya açılamadı.';
  return asUserError(cause, key);
}
