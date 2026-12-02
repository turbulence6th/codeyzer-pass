// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BACKUP_OPENER_FILE, loadBackupOpener, saveBackupOpener } from '../../app/backupOpener';
import { UserError } from '../../core/errors';
import type { FileFilter, FileService, OpenedFile, SavedFile } from '../../services/files/FileService';

/** Kaydetme penceresinin yerine: kaydedilenleri sırayla tutar; vazgeçen kullanıcı için false. */
class MemoryFiles implements FileService {
  readonly saved: SavedFile[] = [];
  constructor(private readonly accept = true) {}

  isSupported(): boolean {
    return true;
  }

  async save(file: SavedFile): Promise<boolean> {
    if (!this.accept) return false;
    this.saved.push(file);
    return true;
  }

  async open(_filter: FileFilter): Promise<OpenedFile | null> {
    return null;
  }
}

/** Paketteki kopya derlemede depodaki açıcıdan gelir (scripts/yedek-acici/paket.mjs); burada kaynağın kendisi. */
const OPENER = readFileSync(new URL('../../../yedek-acici/yedek-acici.html', import.meta.url), 'utf8');

function packageFetch(body: string | null, status = 200) {
  const requests: string[] = [];
  const fetcher = (async (input: RequestInfo | URL) => {
    requests.push(String(input));
    return new Response(body, { status });
  }) as typeof fetch;
  return { fetcher, requests };
}

describe('yedek açıcıyı kaydetmek (YEDEK_VE_KURTARMA.md 3.13)', () => {
  it('paketteki açıcı yedek-acici.html adıyla, HTML olarak ve içeriği değişmeden kaydedilir', async () => {
    const files = new MemoryFiles();
    const { fetcher, requests } = packageFetch(OPENER);
    await expect(saveBackupOpener(files, fetcher)).resolves.toBe(true);
    expect(requests).toEqual([BACKUP_OPENER_FILE]);
    expect(files.saved).toEqual([{ name: 'yedek-acici.html', mimeType: 'text/html', text: OPENER }]);
    // Kasa verisi taşımaz: içinde yalnız açıcının kendisi var
    expect(Buffer.from(files.saved[0].text, 'utf8').equals(readFileSync(new URL('../../../yedek-acici/yedek-acici.html', import.meta.url)))).toBe(true);
  });

  it('kaydetme penceresinden vazgeçilirse false', async () => {
    const files = new MemoryFiles(false);
    await expect(saveBackupOpener(files, packageFetch(OPENER).fetcher)).resolves.toBe(false);
    expect(files.saved).toEqual([]);
  });

  it('pakette açıcı yoksa ya da yerine başka sayfa gelirse kullanıcıya kısa ileti, bir şey kaydedilmez', async () => {
    const files = new MemoryFiles();
    for (const fetcher of [packageFetch(null, 404).fetcher, packageFetch('<!doctype html><title>Codeyzer Pass</title>').fetcher]) {
      const error = await saveBackupOpener(files, fetcher).catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(UserError);
      expect((error as UserError).message).toBe('Yedek açıcı bu pakette bulunamadı.');
    }
    const failing = (async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof fetch;
    await expect(loadBackupOpener(failing)).rejects.toBeInstanceOf(UserError);
    expect(files.saved).toEqual([]);
  });
});
