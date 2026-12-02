import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';

/**
 * Gizli metnin (parola, doğrulama kodu) panosu, ana süreçte (inceleme bulgusu H6). Önceden arayüz tarayıcının pano API'siyle
 * yazıp siliyordu: o API odak ister, kullanıcı yapıştırmak için başka uygulamaya geçince silme reddediliyordu, parola
 * kilitten sonra da kalıyordu. Ana süreç odak istemez:
 * - macOS: yerel modül (desktop/mac/oneriler). Yalnız bu Mac'in panosu (Evrensel Pano'yla iPhone'a, iPad'e geçmez) ve pano
 *   yöneticilerine "gizli, geçici" işareti (nspasteboard.org). İşaret panonun değişiklik sayacı.
 * - Windows: yardımcı program (pano-yaz, pano-sil). Pano geçmişine ve bulut panosuna gitmez, izleyen programlara "dışla"
 *   işareti. Metin standart girişten gider (komut satırı başka süreçlere görünür). İşaret panonun sıra numarası.
 * - Linux ve yerel parça çalışmazsa: Electron'un panosu, işaretsiz. İşaret metnin özeti (açık metin bellekte tutulmaz).
 * Süre dolunca, kilitte ve çıkışta pano hâlâ yazdığımızı taşıyorsa silinir; kullanıcı arada başka bir şey kopyaladıysa
 * dokunulmaz.
 */

/** Panonun bizim yazdığımızı hâlâ taşıyıp taşımadığını anlamaya yarayan işaret. */
export type ClipboardMark = string;

export interface ClipboardBackend {
  write(text: string, concealed: boolean): Promise<ClipboardMark>;
  /** Pano hâlâ o işareti taşıyorsa boşaltır. */
  clearIfUnchanged(mark: ClipboardMark): Promise<void>;
}

export interface SecretCopy {
  /** Parola ve doğrulama kodu: gizli işaretlenir, bu cihazda kalır. Kullanıcı adı gizli değildir. */
  concealed: boolean;
  /** Bu süre dolunca silinir; verilmezse silinmez (kullanıcı adı ya da ayarda kapalı). */
  clearAfterSeconds?: number;
}

/** Panoya yazılacak en uzun metin: parola ve kod kısa, üretilen parola 128 karakteri geçmez. */
export const MAX_CLIPBOARD_TEXT = 4096;
/** Ayardaki en uzun süre bir saat; daha uzun bir değer arayüzden gelmez. */
const MAX_CLEAR_SECONDS = 3600;

export class SecretClipboard {
  private mark?: ClipboardMark;
  private timer?: ReturnType<typeof setTimeout>;

  constructor(private readonly backend: ClipboardBackend) {}

  async write(text: string, copy: SecretCopy): Promise<void> {
    this.cancel();
    const mark = await this.backend.write(text, copy.concealed);
    if (!copy.clearAfterSeconds) return;
    this.mark = mark;
    this.timer = setTimeout(() => void this.clear().catch(() => undefined), copy.clearAfterSeconds * 1000);
  }

  /** Süre dolunca, kilitte ve çıkışta: pano hâlâ yazdığımızı taşıyorsa silinir. Silinecek bir şey yoksa bir şey yapmaz. */
  async clear(): Promise<void> {
    const mark = this.mark;
    this.cancel();
    if (mark !== undefined) await this.backend.clearIfUnchanged(mark);
  }

  /** Silinmeyi bekleyen gizli metin var mı (çıkışta beklenip beklenmeyeceği). */
  get pending(): boolean {
    return this.mark !== undefined;
  }

  private cancel(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.mark = undefined;
  }
}

/** IPC'den gelen kopyalama isteğinin biçimi (arayüz kendi sayfamız, yine de denetlenir). */
export function checkCopy(text: unknown, copy: unknown): [string, SecretCopy] {
  const options = copy as Partial<SecretCopy> | null;
  if (typeof text !== 'string' || text.length > MAX_CLIPBOARD_TEXT || typeof options?.concealed !== 'boolean') {
    throw new Error('Geçersiz pano isteği.');
  }
  const seconds = options.clearAfterSeconds;
  if (seconds !== undefined && (!Number.isInteger(seconds) || seconds <= 0 || seconds > MAX_CLEAR_SECONDS)) {
    throw new Error('Geçersiz pano süresi.');
  }
  return [text, { concealed: options.concealed, clearAfterSeconds: seconds }];
}

/** macOS'un yerel modülündeki pano işlevleri. */
export interface MacPasteboard {
  writeSecret(text: string, concealed: boolean): number;
  clearIfUnchanged(changeCount: number): boolean;
}

export function macClipboard(native: MacPasteboard): ClipboardBackend {
  return {
    write: async (text, concealed) => String(native.writeSecret(text, concealed)),
    clearIfUnchanged: async (mark) => {
      native.clearIfUnchanged(Number(mark));
    },
  };
}

/** Yardımcıyı çalıştırır; metin standart girişten verilir, çıktı döner. */
export type HelperRunner = (helper: string, args: string[], input: string) => Promise<string>;

export function windowsClipboard(helper: string, run: HelperRunner = runHelper): ClipboardBackend {
  return {
    write: async (text, concealed) => {
      const sequence = (await run(helper, ['pano-yaz', ...(concealed ? ['--gizli'] : [])], text)).trim();
      if (!/^\d+$/.test(sequence)) throw new Error('Yardımcı panoya yazamadı.');
      return sequence;
    },
    clearIfUnchanged: async (mark) => {
      await run(helper, ['pano-sil', mark], '');
    },
  };
}

/** Electron'un panosundan gerekenler (test bellekteki karşılığını verir). */
export interface PlainClipboard {
  writeText(text: string): void;
  /** Electron'un yeni sürümlerinde Promise döner. */
  readText(): string | Promise<string>;
  clear(): void;
}

export function electronClipboard(clipboard: PlainClipboard): ClipboardBackend {
  const digest = (text: string) => createHash('sha256').update(text).digest('base64url');
  return {
    write: async (text) => {
      clipboard.writeText(text);
      return digest(text);
    },
    clearIfUnchanged: async (mark) => {
      if (digest(await clipboard.readText()) === mark) clipboard.clear();
    },
  };
}

/**
 * Yerel parça (yardımcı, modül) yazamazsa yedek yol: kopyalama yine olur, işaretsiz. İşaret hangi yoldan yazıldığını da
 * taşır: silme aynı yoldan yapılır.
 */
export function withFallback(primary: ClipboardBackend, fallback: ClipboardBackend, log: (error: unknown) => void = console.error): ClipboardBackend {
  return {
    write: async (text, concealed) => {
      try {
        return `y:${await primary.write(text, concealed)}`;
      } catch (error) {
        log(error);
        return `e:${await fallback.write(text, concealed)}`;
      }
    },
    clearIfUnchanged: (mark) => (mark.startsWith('y:') ? primary : fallback).clearIfUnchanged(mark.slice(2)),
  };
}

function runHelper(helper: string, args: string[], input: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = execFile(helper, args, { timeout: 10_000, windowsHide: true, encoding: 'utf8' }, (error, stdout) => (error ? reject(error) : resolve(stdout)));
    child.stdin?.end(input, 'utf8');
  });
}
