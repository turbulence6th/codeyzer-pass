// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  checkCopy,
  ClipboardWrites,
  clipboardImage,
  QrClipboard,
  electronClipboard,
  KDE_SECRET_HINT,
  MAX_CLIPBOARD_IMAGE_BYTES,
  SecretClipboard,
  windowsClipboard,
  withFallback,
  type ClipboardBackend,
  type HelperRunner,
} from '../../../desktop/src/clipboard';

/**
 * Masaüstünde pano ana süreçte (desktop/src/clipboard.ts; inceleme bulgusu H6): odak istemez, süre dolunca, kilitte ve
 * çıkışta silinir; kullanıcı arada başka bir şey kopyaladıysa dokunulmaz. macOS ve Windows'un yerel parçaları gerçek
 * programla elle denenir (MASAUSTU_UYGULAMASI.md 7.2, MASAUSTU_WINDOWS.md 7.9).
 */
class Pano implements ClipboardBackend {
  value = '';
  concealed?: boolean;
  private count = 0;
  async write(text: string, concealed: boolean) {
    this.value = text;
    this.concealed = concealed;
    return String(++this.count);
  }
  async clearIfUnchanged(mark: string) {
    if (mark === String(this.count)) this.value = '';
  }
  /** Kullanıcı başka bir şey kopyalar. */
  baska(text: string) {
    this.value = text;
    this.count++;
  }
}

/**
 * KDE Plasma'nın Wayland panosunun benzetimi (Fedora 44, Plasma 6.6, 24 Aralık 2026 denemesi): Klipper işaretsiz her
 * içeriği geçmişine yazar, biçimsiz kalan panoya geçmişin en üstünü geri koyar ("boş panoyu önle");
 * `x-kde-passwordManagerHint: secret` taşıyanı geçmişe almaz. Electron'un clear()'ı, pano başka uygulamanınsa bir şey
 * değiştirmez (Wayland'de sahibi olmayan istemcinin seçimi boşaltması); yazmak panonun sahipliğini alır.
 */
const HINT_ON_WIRE = { 'x-kde-passwordManagerHint': 'secret' };

class KdePano {
  formats: Record<string, string | Uint8Array> = {};
  history: Array<string | Uint8Array> = [];
  ownedByUs = false;
  cleared = 0;
  writes = 0;
  /** Bileşimci yazmayı yok sayar (pano değişmez). */
  ignoreWrites = false;
  writeText(text: string) {
    this.set({ 'text/plain': text });
  }
  async writeFormats(formats: Record<string, string>) {
    this.set(formats);
  }
  readText() {
    const text = this.formats['text/plain'];
    return typeof text === 'string' ? text : '';
  }
  async read() {
    const formats = this.formats;
    const types = Object.keys(formats);
    return types.length === 0 ? [] : [{ types, getType: async (type: string) => new Blob([formats[type] as BlobPart], { type }) }];
  }
  clear() {
    this.cleared++;
    if (!this.ownedByUs || this.ignoreWrites) return;
    this.formats = {};
    this.ownedByUs = false;
    this.klipper();
  }
  copyByOtherApp(text: string): void;
  copyByOtherApp(bytes: Uint8Array, type: string): void;
  copyByOtherApp(value: string | Uint8Array, type = 'text/plain') {
    this.formats = { [type]: value };
    this.ownedByUs = false;
    this.klipper();
  }
  private set(formats: Record<string, string>) {
    if (this.ignoreWrites) return;
    this.writes++;
    // Electron ham biçimi `electron application/osclipboard;format="<ad>"` diye alır, sisteme <ad> olarak yazar
    this.formats = Object.fromEntries(Object.entries(formats).map(([type, value]) => [/^electron application\/osclipboard;format="(.+)"$/.exec(type)?.[1] ?? type, value]));
    this.ownedByUs = true;
    this.klipper();
  }
  private klipper() {
    const types = Object.keys(this.formats);
    if (types.length === 0) {
      const top = this.history[this.history.length - 1];
      if (top !== undefined) this.formats = typeof top === 'string' ? { 'text/plain': top } : { 'image/png': top };
      return;
    }
    if (this.formats['x-kde-passwordManagerHint'] === 'secret') return;
    const value = this.formats['text/plain'] ?? this.formats['image/png'];
    if (value !== undefined && value !== '') this.history.push(value);
  }
}

describe('masaüstünün panosu', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('gizli metin süre dolunca silinmeli; kullanıcı arada başka bir şey kopyaladıysa dokunulmamalı', async () => {
    const pano = new Pano();
    const clipboard = new SecretClipboard(pano);
    await clipboard.write('gizli-parola', { concealed: true, clearAfterSeconds: 30 });
    expect(pano).toMatchObject({ value: 'gizli-parola', concealed: true });
    expect(clipboard.pending).toBe(true);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(pano.value).toBe('');
    expect(clipboard.pending).toBe(false);

    await clipboard.write('gizli-parola', { concealed: true, clearAfterSeconds: 30 });
    pano.baska('alışveriş listesi');
    await vi.advanceTimersByTimeAsync(30_000);
    expect(pano.value).toBe('alışveriş listesi');
  });

  it('kilitte ve çıkışta hemen silinmeli; kullanıcı adı (süresiz, gizli değil) silinmemeli', async () => {
    const pano = new Pano();
    const clipboard = new SecretClipboard(pano);
    await clipboard.write('gizli-parola', { concealed: true, clearAfterSeconds: 60 });
    await clipboard.clear();
    expect(pano.value).toBe('');

    await clipboard.write('deniz@ornek.com', { concealed: false });
    expect(clipboard.pending).toBe(false);
    await clipboard.clear();
    expect(pano).toMatchObject({ value: 'deniz@ornek.com', concealed: false });
    // Yeni kopyalama öncekinin silinmesini iptal eder: önceki zaten panoda değil
    await clipboard.write('parola-1', { concealed: true, clearAfterSeconds: 5 });
    await clipboard.write('kullanici', { concealed: false });
    await vi.advanceTimersByTimeAsync(5_000);
    expect(pano.value).toBe('kullanici');
  });

  it('IPC isteğinin biçimi denetlenmeli', () => {
    expect(checkCopy('p', { concealed: true, clearAfterSeconds: 30 })).toEqual(['p', { concealed: true, clearAfterSeconds: 30 }]);
    expect(checkCopy('k', { concealed: false })).toEqual(['k', { concealed: false, clearAfterSeconds: undefined }]);
    for (const [text, copy] of [
      [1, { concealed: true }],
      ['p', {}],
      ['p', { concealed: true, clearAfterSeconds: 0 }],
      ['p', { concealed: true, clearAfterSeconds: 1.5 }],
      ['p', { concealed: true, clearAfterSeconds: 7200 }],
      ['x'.repeat(5000), { concealed: true }],
    ] as const) {
      expect(() => checkCopy(text, copy)).toThrow();
    }
  });

  it('Windows: metin yardımcıya standart girişten gider (komut satırında değil), işaret panonun sıra numarası', async () => {
    const calls: Array<{ args: string[]; input: string }> = [];
    const run: HelperRunner = async (_helper, args, input) => {
      calls.push({ args, input });
      return args[0] === 'pano-yaz' ? '4711\r\n' : '';
    };
    const backend = windowsClipboard('C:\\yardimci.exe', run);
    expect(await backend.write('gizli-parola', true)).toBe('4711');
    await backend.clearIfUnchanged('4711');
    expect(calls).toEqual([
      { args: ['pano-yaz', '--gizli'], input: 'gizli-parola' },
      { args: ['pano-sil', '4711'], input: '' },
    ]);
    expect(JSON.stringify(calls.map((call) => call.args))).not.toContain('gizli-parola');
    // Yazamayan yardımcı (sayı dönmedi) hata verir: yedek yola geçilir
    await expect(windowsClipboard('C:\\yardimci.exe', async () => '').write('p', true)).rejects.toThrow();
  });

  it('Electron panosu (Linux ve yedek yol): açık metin tutulmaz, özetle karşılaştırılır', async () => {
    let value = '';
    const backend = electronClipboard({ writeText: (text) => void (value = text), writeFormats: async () => undefined, readText: () => value, clear: () => (value = '') }, { settleMs: 0 });
    const mark = await backend.write('gizli-parola', true);
    expect(mark).not.toContain('gizli-parola');
    value = 'başka';
    await backend.clearIfUnchanged(mark);
    expect(value).toBe('başka');
    await backend.clearIfUnchanged(await backend.write('gizli-parola', true));
    expect(value).toBe('');
  });

  it('pano yöneticisine gizli işareti verilen sistemde (Linux) parola metinle birlikte tek yazışta işaretlenmeli; kullanıcı adı işaretsiz', async () => {
    expect(KDE_SECRET_HINT).toEqual({ 'electron application/osclipboard;format="x-kde-passwordManagerHint"': 'secret' });
    const pano = new KdePano();
    const backend = electronClipboard(pano, { secretFormats: KDE_SECRET_HINT, settleMs: 0 });
    await backend.write('gizli-parola', true);
    expect(pano.formats).toEqual({ 'text/plain': 'gizli-parola', ...HINT_ON_WIRE });
    expect(pano.writes).toBe(1);
    expect(pano.history).toEqual([]);
    await backend.write('deniz@ornek.com', false);
    expect(pano.formats).toEqual({ 'text/plain': 'deniz@ornek.com' });
    expect(pano.history).toEqual(['deniz@ornek.com']);
  });

  it("işaret verilmeyen sistemde (macOS ve Windows'un yedek yolu) yazma ve silme eskisi gibi kalmalı", async () => {
    const pano = new KdePano();
    const backend = electronClipboard(pano, { settleMs: 0 });
    const mark = await backend.write('gizli-parola', true);
    expect(pano.formats).toEqual({ 'text/plain': 'gizli-parola' });
    await backend.clearIfUnchanged(mark);
    expect(pano.cleared).toBe(1);
  });

  it("Linux'ta silmek boşaltmak değil, işaretli boş metin yazmaktır: pano yöneticisi boşalan panoya parolayı geri koyamaz", async () => {
    const pano = new KdePano();
    pano.copyByOtherApp('alışveriş listesi');
    const log = vi.fn();
    const backend = electronClipboard(pano, { secretFormats: KDE_SECRET_HINT, settleMs: 0, log });
    await backend.clearIfUnchanged(await backend.write('gizli-parola', true));
    expect(pano.cleared).toBe(0);
    expect(pano.formats).toEqual({ 'text/plain': '', ...HINT_ON_WIRE });
    expect(pano.history).toEqual(['alışveriş listesi']);
    expect(log).not.toHaveBeenCalled();
  });

  it('silindikten sonra pano yeniden okunur: parola hâlâ duruyorsa günlüğe yazılır', async () => {
    const pano = new KdePano();
    const log = vi.fn();
    const backend = electronClipboard(pano, { secretFormats: KDE_SECRET_HINT, settleMs: 0, log });
    const mark = await backend.write('gizli-parola', true);
    pano.ignoreWrites = true;
    await backend.clearIfUnchanged(mark);
    expect(pano.formats['text/plain']).toBe('gizli-parola');
    expect(log).toHaveBeenCalledOnce();
    expect(JSON.stringify(log.mock.calls)).not.toContain('gizli-parola');
  });

  // Kullanıcının kararı (25 Aralık 2026): işaretsiz yazılan parola Klipper'ın geçmişine girer, silinince panoya geri konur;
  // parolanın pano geçmişine düşmemesi kopyalamanın her koşulda olmasından önemli
  it('Linux: işaretli yazış (ClipboardItem) başarısız olursa parola işaretsiz kopyalanmamalı, kopyalama hatayla bitmeli', async () => {
    let value = 'eski';
    let plainWrites = 0;
    const log = vi.fn();
    const backend = electronClipboard(
      {
        writeText: (text) => {
          plainWrites++;
          value = text;
        },
        writeFormats: async () => Promise.reject(new Error('ClipboardItem desteklenmiyor')),
        readText: () => value,
        clear: () => void (value = ''),
      },
      { secretFormats: KDE_SECRET_HINT, settleMs: 0, log }
    );
    await expect(backend.write('gizli-parola', true)).rejects.toThrow();
    expect(value).toBe('eski');
    expect(plainWrites).toBe(0);
    expect(JSON.stringify(log.mock.calls)).not.toContain('gizli-parola');
  });

  it('yerel parça yazamazsa yedek yoldan kopyalanmalı; silme de aynı yoldan', async () => {
    const yerel = new Pano();
    const yedek = new Pano();
    const bozuk: ClipboardBackend = { write: async () => Promise.reject(new Error('yardımcı yok')), clearIfUnchanged: async () => undefined };
    const log = vi.fn();
    const clipboard = new SecretClipboard(withFallback(bozuk, yedek, log));
    await clipboard.write('gizli-parola', { concealed: true, clearAfterSeconds: 10 });
    expect(yedek.value).toBe('gizli-parola');
    expect(log).toHaveBeenCalledOnce();
    await clipboard.clear();
    expect(yedek.value).toBe('');

    const saglam = new SecretClipboard(withFallback(yerel, yedek, log));
    await saglam.write('parola-2', { concealed: true, clearAfterSeconds: 10 });
    expect(yerel.value).toBe('parola-2');
    await saglam.clear();
    expect(yerel.value).toBe('');
  });
});

/**
 * Panodaki görsel (doğrulama kodunun QR'ı, DOGRULAMA_KODLARI.md 3.10): kullanıcı düğmeye basınca bir kez okunur, baytları
 * arayüze gider; ana süreç saklamaz. Electron'un yeni panosu (clipboard.read) MIME türüyle öğe verir.
 */
describe('panodaki görsel', () => {
  const oge = (types: Record<string, Uint8Array>) => ({
    types: Object.keys(types),
    getType: async (type: string) => new Blob([types[type] as BlobPart], { type }),
  });

  it('PNG öğesinin baytlarını döner; başka görsel türü de olur', async () => {
    const png = new Uint8Array([137, 80, 78, 71, 1, 2]);
    expect(await clipboardImage({ read: async () => [oge({ 'text/plain': new Uint8Array([65]), 'image/png': png })] })).toEqual(png);
    const jpeg = new Uint8Array([255, 216, 255]);
    expect(await clipboardImage({ read: async () => [oge({ 'image/jpeg': jpeg })] })).toEqual(jpeg);
  });

  it('panoda görsel yoksa null döner', async () => {
    expect(await clipboardImage({ read: async () => [] })).toBeNull();
    expect(await clipboardImage({ read: async () => [oge({ 'text/plain': new Uint8Array([65]) })] })).toBeNull();
  });

  it('çok büyük görsel reddedilir', async () => {
    const big = new Uint8Array(MAX_CLIPBOARD_IMAGE_BYTES + 1);
    await expect(clipboardImage({ read: async () => [oge({ 'image/png': big })] })).rejects.toThrow('Görsel çok büyük.');
  });
});

/**
 * Panodaki QR görselini temizlemek (DOGRULAMA_KODLARI.md 3.10): okunan görsel kurulum anahtarı taşır ama pano sessizce
 * silinmez; kullanıcı "Panoyu temizle"ye basınca pano ancak hâlâ okunan görseli taşıyorsa boşaltılır. Ana süreç görselin
 * yalnız özetini tutar, baytlarını değil.
 */
describe('panodaki QR görselini temizlemek', () => {
  class GorselPano {
    items: Array<{ types: string[]; getType(type: string): Promise<Blob> }> = [];
    cleared = 0;
    koy(bytes: Uint8Array, type = 'image/png') {
      this.items = [{ types: [type], getType: async () => new Blob([bytes as BlobPart], { type }) }];
    }
    async read() {
      return this.items;
    }
    async writeFormats() {}
    clear() {
      this.cleared++;
      this.items = [];
    }
  }

  it('okunan görsel hâlâ panodaysa temizlemeli', async () => {
    const pano = new GorselPano();
    pano.koy(new Uint8Array([137, 80, 78, 71, 1]));
    const qr = new QrClipboard(pano, { settleMs: 0 });
    expect(await qr.read()).toEqual(new Uint8Array([137, 80, 78, 71, 1]));
    expect(await qr.clearIfSame()).toBe('cleared');
    expect(pano.cleared).toBe(1);
  });

  it('kullanıcı arada başka bir görsel ya da metin kopyaladıysa dokunmamalı', async () => {
    const pano = new GorselPano();
    pano.koy(new Uint8Array([1, 2, 3]));
    const qr = new QrClipboard(pano, { settleMs: 0 });
    await qr.read();
    pano.koy(new Uint8Array([9, 9, 9]));
    expect(await qr.clearIfSame()).toBe('changed');
    pano.items = [{ types: ['text/plain'], getType: async () => new Blob(['merhaba']) }];
    expect(await qr.clearIfSame()).toBe('changed');
    expect(pano.cleared).toBe(0);
  });

  it('görsel okunmadıysa (panoda yoktu) ya da bir kez temizlendiyse bir şey yapmamalı', async () => {
    const pano = new GorselPano();
    const qr = new QrClipboard(pano, { settleMs: 0 });
    expect(await qr.read()).toBeNull();
    pano.koy(new Uint8Array([1, 2, 3]));
    expect(await qr.clearIfSame()).toBe('changed');
    await qr.read();
    expect(await qr.clearIfSame()).toBe('cleared');
    pano.koy(new Uint8Array([1, 2, 3]));
    expect(await qr.clearIfSame()).toBe('changed');
    expect(pano.cleared).toBe(1);
  });

  it('Linux: başka uygulamanın panosundaki görsel işaretli boş metin yazılarak değiştirilmeli; pano yöneticisi görseli geri koymamalı', async () => {
    const png = new Uint8Array([137, 80, 78, 71, 7]);
    const pano = new KdePano();
    pano.copyByOtherApp(png, 'image/png');
    const qr = new QrClipboard(pano, { secretFormats: KDE_SECRET_HINT, settleMs: 0 });
    expect(await qr.read()).toEqual(png);
    expect(await qr.clearIfSame()).toBe('cleared');
    expect(pano.formats).toEqual({ 'text/plain': '', ...HINT_ON_WIRE });
    expect(pano.cleared).toBe(0);
  });

  it('temizledikten sonra pano yeniden okunur: görsel hâlâ duruyorsa "temizlendi" denmez', async () => {
    const png = new Uint8Array([137, 80, 78, 71, 8]);
    // Electron'un clear()'ı başka uygulamanın Wayland panosuna dokunmaz (KDE denemesi, 24 Aralık 2026)
    const pano = new KdePano();
    pano.copyByOtherApp(png, 'image/png');
    const qr = new QrClipboard(pano, { settleMs: 0 });
    await qr.read();
    expect(await qr.clearIfSame()).toBe('remained');
    expect(pano.formats).toEqual({ 'image/png': png });
    // Yeniden denenebilir (özet bırakılmaz): kullanıcı geçmişten siler, pano bu kez boşalır
    pano.history = [];
    pano.ownedByUs = true;
    expect(await qr.clearIfSame()).toBe('cleared');

    // Bileşimci yazmayı da yok sayarsa
    const inat = new KdePano();
    inat.copyByOtherApp(png, 'image/png');
    const qr2 = new QrClipboard(inat, { secretFormats: KDE_SECRET_HINT, settleMs: 0 });
    await qr2.read();
    inat.ignoreWrites = true;
    expect(await qr2.clearIfSame()).toBe('remained');
  });

  it('pano yöneticisi boşalan panoya görseli geri koyarsa "temizlendi" denmez', async () => {
    const png = new Uint8Array([137, 80, 78, 71, 9]);
    const pano = new KdePano();
    pano.copyByOtherApp(png, 'image/png');
    pano.ownedByUs = true; // clear() boşaltır, Klipper geçmişten geri koyar
    const qr = new QrClipboard(pano, { settleMs: 0 });
    await qr.read();
    expect(await qr.clearIfSame()).toBe('remained');
    expect(pano.formats).toEqual({ 'image/png': png });
  });
});

/**
 * Silme ile yeni kopyalama arasındaki yarış (25 Aralık 2026 incelemesi): silme panoyu okur (Electron'da beklemeli), işaretli
 * boş metin yazar, 300 ms sonra yeniden okur. Arada uygulamanın kendisi yeni bir şey kopyalarsa (başka parola, aynı parola
 * yeniden) silme onu silmemeli, yeniden okuma onu "silinemedi" diye yazmamalı. Uygulamanın yazışları sayılır
 * (ClipboardWrites): sayaç değiştiyse silme durur.
 */
describe('panoyu silerken araya giren kopyalama', () => {
  /** Okuması beklemeli pano: okunan değer okuma anındakidir, cevap `birak()` ile gelir. */
  function yavasPano() {
    let text = '';
    const bekleyen: Array<() => void> = [];
    let gorsel: Uint8Array | undefined;
    const yazilan: string[] = [];
    let silinince: (() => void) | undefined;
    const pano = {
      get text() {
        return text;
      },
      gorselKoy(bytes: Uint8Array) {
        gorsel = bytes;
        text = '';
      },
      writeText(value: string) {
        text = value;
        gorsel = undefined;
        yazilan.push(value);
      },
      async writeFormats(formats: Record<string, string>) {
        text = formats['text/plain'] ?? '';
        gorsel = undefined;
        yazilan.push(text);
        if (text === '') setTimeout(() => silinince?.(), 0);
      },
      clear() {
        text = '';
        gorsel = undefined;
      },
      readText(): Promise<string> {
        const value = text;
        return new Promise((resolve) => bekleyen.push(() => resolve(value)));
      },
      async read() {
        const value = gorsel;
        await new Promise<void>((resolve) => bekleyen.push(resolve));
        return value ? [{ types: ['image/png'], getType: async () => new Blob([value as BlobPart], { type: 'image/png' }) }] : [];
      },
      birak() {
        bekleyen.splice(0).forEach((resolve) => resolve());
      },
      silinince(callback: () => void) {
        silinince = callback;
      },
    };
    return { pano, yazilan };
  }
  const tur = () => new Promise((resolve) => setTimeout(resolve, 0));

  it('silme panoyu okurken yeni parola kopyalanırsa yeni parola silinmemeli', async () => {
    const { pano } = yavasPano();
    const writes = new ClipboardWrites();
    const secret = new SecretClipboard(electronClipboard(pano, { secretFormats: KDE_SECRET_HINT, settleMs: 0, writes }), writes);
    await secret.write('eski-parola', { concealed: true, clearAfterSeconds: 30 });
    const silme = secret.clear();
    await tur();
    await secret.write('yeni-parola', { concealed: true, clearAfterSeconds: 30 });
    pano.birak();
    await silme;
    expect(pano.text).toBe('yeni-parola');
    expect(secret.pending).toBe(true);
  });

  it('silindikten sonra aynı parola yeniden kopyalanırsa "silinemedi" diye yazılmamalı', async () => {
    const { pano } = yavasPano();
    const writes = new ClipboardWrites();
    const log = vi.fn();
    const secret = new SecretClipboard(electronClipboard(pano, { secretFormats: KDE_SECRET_HINT, settleMs: 20, writes, log }), writes);
    await secret.write('gizli-parola', { concealed: true, clearAfterSeconds: 30 });
    pano.silinince(() => void secret.write('gizli-parola', { concealed: true, clearAfterSeconds: 30 }));
    const silme = secret.clear();
    await tur();
    pano.birak();
    await new Promise((resolve) => setTimeout(resolve, 40));
    pano.birak();
    await silme;
    expect(log).not.toHaveBeenCalled();
    expect(pano.text).toBe('gizli-parola');
  });

  it('QR görseli temizlenirken parola kopyalanırsa parola silinmemeli; "değişti" denmeli', async () => {
    const { pano } = yavasPano();
    const writes = new ClipboardWrites();
    const secret = new SecretClipboard(electronClipboard(pano, { secretFormats: KDE_SECRET_HINT, settleMs: 0, writes }), writes);
    const qr = new QrClipboard(pano, { secretFormats: KDE_SECRET_HINT, settleMs: 0, writes });
    pano.gorselKoy(new Uint8Array([137, 80, 78, 71, 3]));
    const okuma = qr.read();
    pano.birak();
    await okuma;
    const temizleme = qr.clearIfSame();
    await tur();
    await secret.write('gizli-parola', { concealed: true, clearAfterSeconds: 30 });
    pano.birak();
    expect(await temizleme).toBe('changed');
    expect(pano.text).toBe('gizli-parola');
  });
});
