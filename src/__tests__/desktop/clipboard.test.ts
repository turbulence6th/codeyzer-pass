// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  checkCopy,
  electronClipboard,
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
    const backend = electronClipboard({ writeText: (text) => (value = text), readText: () => value, clear: () => (value = '') });
    const mark = await backend.write('gizli-parola', true);
    expect(mark).not.toContain('gizli-parola');
    value = 'başka';
    await backend.clearIfUnchanged(mark);
    expect(value).toBe('başka');
    await backend.clearIfUnchanged(await backend.write('gizli-parola', true));
    expect(value).toBe('');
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
