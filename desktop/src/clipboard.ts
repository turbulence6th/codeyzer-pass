import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { UserError } from '../../src/core/errors';
import type { ClipboardClearResult } from '../../src/services/qrScanner/QrScannerService';

/**
 * Gizli metnin (parola, doğrulama kodu) panosu, ana süreçte (inceleme bulgusu H6). Önceden arayüz tarayıcının pano API'siyle
 * yazıp siliyordu: o API odak ister, kullanıcı yapıştırmak için başka uygulamaya geçince silme reddediliyordu, parola
 * kilitten sonra da kalıyordu. Ana süreç odak istemez:
 * - macOS: yerel modül (desktop/mac/oneriler). Yalnız bu Mac'in panosu (Evrensel Pano'yla iPhone'a, iPad'e geçmez) ve pano
 *   yöneticilerine "gizli, geçici" işareti (nspasteboard.org). İşaret panonun değişiklik sayacı.
 * - Windows: yardımcı program (pano-yaz, pano-sil). Pano geçmişine ve bulut panosuna gitmez, izleyen programlara "dışla"
 *   işareti. Metin standart girişten gider (komut satırı başka süreçlere görünür). İşaret panonun sıra numarası.
 * - Linux: Electron'un panosu; gizli metin KDE'nin pano yöneticisine "parola" işaretiyle (`x-kde-passwordManagerHint:
 *   secret`, KeePassXC'nin yolu) aynı yazışta gider: Klipper geçmişine almaz, boşalan panoya geri koymaz. Silmek de
 *   işaretli boş metin yazmaktır (KDE_SECRET_HINT, clipboardWipe). İşaret metnin özeti (açık metin bellekte tutulmaz).
 *   İşaretli yazış başarısız olursa gizli metin hiç yazılmaz (kopyalama hatayla biter); silme işaretli boş metni yazamazsa
 *   panoyu boşaltır.
 * - Yerel parça çalışmazsa: Electron'un panosu, işaretsiz.
 * Süre dolunca, kilitte ve çıkışta pano hâlâ yazdığımızı taşıyorsa silinir; kullanıcı arada başka bir şey kopyaladıysa
 * dokunulmaz. Electron yolunda silindikten sonra pano yeniden okunur; yazdığımız hâlâ duruyorsa günlüğe yazılır.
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

/**
 * Uygulamanın panoya koyduğu içeriklerin sayacı (silmenin işaretli boş metni sayılmaz). Silme panoyu okuyup sonra yazar,
 * arada bekler: sayaç değiştiyse araya uygulamanın kendi kopyalaması girmiştir, silme onu silmez (25 Aralık 2026
 * incelemesi). Gizli metnin panosu ve QR'ın görseli aynı sayacı paylaşır. Başka uygulamaların kopyalamasını sayamaz
 * (Electron panonun sıra numarasını vermez): onu silmeden hemen önceki okuma yakalar.
 */
export class ClipboardWrites {
  private count = 0;

  get current(): number {
    return this.count;
  }

  note(): void {
    this.count++;
  }
}

export class SecretClipboard {
  private mark?: ClipboardMark;
  private timer?: ReturnType<typeof setTimeout>;

  constructor(
    private readonly backend: ClipboardBackend,
    private readonly writes = new ClipboardWrites()
  ) {}

  async write(text: string, copy: SecretCopy): Promise<void> {
    this.cancel();
    // Yazmadan önce: süren bir silme (beklerken) bu kopyalamayı görür ve silmez
    this.writes.note();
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

/**
 * KDE'nin pano yöneticisine (Klipper) "bu bir parola" işareti: işaretli içeriği geçmişine yazmaz, pano boşalınca geri
 * koymaz (KeePassXC de böyle yazar). Electron ham biçimi `electron application/osclipboard;format="<ad>"` diye alır ve
 * sisteme <ad> adıyla yazar (Electron 45, electron_api_clipboard_item.cc › WriteTo). Yalnız Linux'ta verilir.
 */
export const KDE_SECRET_HINT: Readonly<Record<string, string>> = Object.freeze({
  'electron application/osclipboard;format="x-kde-passwordManagerHint"': 'secret',
});

/** Panoyu biçimleriyle yazan ve boşaltan kısım (Electron'un panosu; test bellekteki karşılığını verir). */
export interface WritableClipboard {
  /** Biçimlerin hepsi tek yazışta gider (Electron: clipboard.write([new ClipboardItem(formats)]), bölünmez). */
  writeFormats(formats: Record<string, string>): Promise<void>;
  clear(): void;
}

/** Electron'un panosundan gerekenler (test bellekteki karşılığını verir). */
export interface PlainClipboard extends WritableClipboard {
  writeText(text: string): void | Promise<void>;
  /** Electron'un yeni sürümlerinde Promise döner. */
  readText(): string | Promise<string>;
}

/**
 * Panoyu boşaltan iş. İşaret verilmeyen sistemde Electron'un clear()'ı. İşaret verilen sistemde (Linux) işaretli boş
 * metin yazılır: Wayland'de clear() panonun sahibi değilsek bir şey değiştirmez (başka uygulamanın, örneğin Spectacle'ın
 * kopyaladığı görsel yerinde kalır), yazmak sahipliği alır; boşalan panoya Klipper geçmişin en üstünü geri koyar, biçimi
 * olan (boş metin) panoya koymaz, işaretli olanı geçmişe de almaz (KDE denemesi, 24 Aralık 2026).
 */
export function clipboardWipe(clipboard: WritableClipboard, secretFormats?: Readonly<Record<string, string>>): () => Promise<void> {
  if (!secretFormats) return async () => clipboard.clear();
  return async () => {
    try {
      await clipboard.writeFormats({ 'text/plain': '', ...secretFormats });
    } catch {
      // İşaretli yazış olmazsa (yazmanın yedek yolu gibi) en azından boşaltılır; yeniden okuma kalanı yakalar
      clipboard.clear();
    }
  };
}

/** Silindikten sonra panoyu yeniden okumadan önce beklenen süre: pano yöneticisi boşalan panoyu hemen doldurur. */
const SETTLE_MS = 300;
const settle = (ms: number) => (ms > 0 ? new Promise<void>((resolve) => setTimeout(resolve, ms)) : Promise.resolve());

export interface ElectronClipboardOptions {
  /** Gizli metinle aynı yazışta gidecek işaret biçimleri (Linux: KDE_SECRET_HINT); verilmezse işaretsiz, eskisi gibi. */
  secretFormats?: Readonly<Record<string, string>>;
  /** Silindikten sonra yeniden okumadan önce beklenen süre (test 0 verir). */
  settleMs?: number;
  log?: (error: unknown) => void;
  /** Uygulamanın yazışlarının sayacı (SecretClipboard'la ve QrClipboard'la ortak); araya giren kopyalama silinmez. */
  writes?: ClipboardWrites;
}

export function electronClipboard(clipboard: PlainClipboard, options: ElectronClipboardOptions = {}): ClipboardBackend {
  const { secretFormats, settleMs = SETTLE_MS, log = console.warn, writes = new ClipboardWrites() } = options;
  const digest = (text: string) => createHash('sha256').update(text).digest('base64url');
  const wipe = clipboardWipe(clipboard, secretFormats);
  return {
    write: async (text, concealed) => {
      if (concealed && secretFormats) {
        // İşaretli yazış olmazsa (Electron'un ClipboardItem'ı yoksa ya da biçimi reddederse) işaretsiz yazılmaz: işaretsiz
        // parola Klipper'ın geçmişine girer, silinince panoya geri konur. Kopyalama hatayla biter (kullanıcının kararı,
        // 25 Aralık 2026)
        await clipboard.writeFormats({ 'text/plain': text, ...secretFormats });
        return digest(text);
      }
      await clipboard.writeText(text);
      return digest(text);
    },
    clearIfUnchanged: async (mark) => {
      const before = writes.current;
      if (digest(await clipboard.readText()) !== mark) return;
      // Okurken uygulama yeni bir şey kopyaladı: o silinmez
      if (writes.current !== before) return;
      await wipe();
      const wiped = writes.current;
      await settle(settleMs);
      // Beklerken yeni kopyalama (aynı metin de olabilir) "silinemedi" sayılmaz
      if (writes.current !== wiped) return;
      if (digest(await clipboard.readText()) === mark) log(new Error('Pano temizlenemedi: yazılan metin hâlâ panoda.'));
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

/** Panodan okunacak en büyük görsel: 5K ekranın tamamının PNG'si 20–30 MB'ı geçmez. */
export const MAX_CLIPBOARD_IMAGE_BYTES = 64 * 1024 * 1024;

/** Electron'un panosundaki öğeler (clipboard.read; test bellekteki karşılığını verir). */
export interface ImageClipboard {
  read(): Promise<Array<{ readonly types: readonly string[]; getType(type: string): Promise<unknown> }>>;
}

/**
 * Panodaki görselin baytları; görsel yoksa null (doğrulama kodunun QR'ı, DOGRULAMA_KODLARI.md 3.10). Kullanıcı "Panodaki
 * görseli kullan"a basınca bir kez okunur; ana süreç saklamaz, QR'ı arayüz okur. Önce PNG (ekran görüntüsü araçları onu
 * koyar), yoksa başka bir görsel türü. Arayüzün tarayıcı pano okuma izni yoktur (webPermissions.ts): pano buradan okunur.
 */
export async function clipboardImage(clipboard: ImageClipboard, maxBytes = MAX_CLIPBOARD_IMAGE_BYTES): Promise<Uint8Array | null> {
  for (const item of await clipboard.read()) {
    const type = item.types.find((each) => each === 'image/png') ?? item.types.find((each) => each.startsWith('image/'));
    if (!type) continue;
    const blob = await item.getType(type);
    if (!(blob instanceof Blob)) continue;
    if (blob.size > maxBytes) throw new UserError('Görsel çok büyük.');
    return new Uint8Array(await blob.arrayBuffer());
  }
  return null;
}

/** Temizlenebilen görsel panosu (Electron'un panosu; test bellekteki karşılığını verir). */
export interface ClearableImageClipboard extends ImageClipboard, WritableClipboard {}

export interface QrClipboardOptions {
  /** Silerken yazılacak işaret biçimleri (Linux: KDE_SECRET_HINT; clipboardWipe). */
  secretFormats?: Readonly<Record<string, string>>;
  /** Temizledikten sonra yeniden okumadan önce beklenen süre (test 0 verir). */
  settleMs?: number;
  maxBytes?: number;
  /** Uygulamanın yazışlarının sayacı (gizli metnin panosuyla ortak): temizlerken araya giren kopyalama silinmez. */
  writes?: ClipboardWrites;
}

/**
 * Doğrulama kodunun QR'ı için panodaki görsel (DOGRULAMA_KODLARI.md 3.10): okur ve kullanıcı "Panoyu temizle"ye basınca
 * pano ancak hâlâ okunan görseli taşıyorsa boşaltır; kullanıcı arada başka bir şey kopyaladıysa dokunulmaz. Temizledikten
 * sonra pano yeniden okunur: görsel hâlâ duruyorsa (Wayland'de başka uygulamanın panosu, pano yöneticisinin geri koyması)
 * "temizlendi" denmez. Görselin baytları tutulmaz, yalnız SHA-256 özeti (temizlenince o da bırakılır).
 */
export class QrClipboard {
  private digest?: string;
  private readonly wipe: () => Promise<void>;
  private readonly settleMs: number;
  private readonly maxBytes: number;
  private readonly writes: ClipboardWrites;

  constructor(
    private readonly clipboard: ClearableImageClipboard,
    options: QrClipboardOptions = {},
  ) {
    this.wipe = clipboardWipe(clipboard, options.secretFormats);
    this.settleMs = options.settleMs ?? SETTLE_MS;
    this.maxBytes = options.maxBytes ?? MAX_CLIPBOARD_IMAGE_BYTES;
    this.writes = options.writes ?? new ClipboardWrites();
  }

  async read(): Promise<Uint8Array | null> {
    const bytes = await clipboardImage(this.clipboard, this.maxBytes);
    this.digest = bytes ? imageDigest(bytes) : undefined;
    return bytes;
  }

  /**
   * Pano hâlâ okunan görseli taşıyorsa temizler. 'cleared': temizlendi; 'changed': panoda başka bir şey var ya da okunan
   * görsel yok, dokunulmadı; 'remained': temizlemeye çalışıldı ama görsel hâlâ panoda (yeniden denenebilir).
   */
  async clearIfSame(): Promise<ClipboardClearResult> {
    const digest = this.digest;
    const before = this.writes.current;
    if (digest === undefined || !(await this.holds(digest))) return 'changed';
    // Okurken uygulama bir şey kopyaladı (parola): o silinmez, görsel de artık panoda değil
    if (this.writes.current !== before) return 'changed';
    await this.wipe();
    const wiped = this.writes.current;
    await settle(this.settleMs);
    // Beklerken yeni kopyalama: görsel silindi, panodaki yenisidir
    if (this.writes.current === wiped && (await this.holds(digest))) return 'remained';
    this.digest = undefined;
    return 'cleared';
  }

  private async holds(digest: string): Promise<boolean> {
    const current = await clipboardImage(this.clipboard, this.maxBytes).catch(() => null);
    if (!current) return false;
    const same = imageDigest(current) === digest;
    current.fill(0);
    return same;
  }
}

function imageDigest(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('base64url');
}
