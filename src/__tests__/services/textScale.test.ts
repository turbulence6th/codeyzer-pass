// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { NativeTextScaleService, TextScalePlugin } from '../../services/textScale/textScaleServiceFactory';

function fakePlugin(scale: number | Error) {
  const listeners: Array<(event: { scale: number }) => void> = [];
  let removed = 0;
  const plugin: TextScalePlugin = {
    get: async () => {
      if (scale instanceof Error) throw scale;
      return { scale };
    },
    addListener: async (_event, listener) => {
      listeners.push(listener);
      return { remove: async () => void removed++ };
    },
  };
  return { plugin, emit: (value: number) => listeners.forEach((listener) => listener({ scale: value })), removed: () => removed };
}

describe('sistemin yazı boyutu (iPhone ve Android)', () => {
  it('yerel katmanın bildirdiği ölçek olduğu gibi gelir (sınırı arayüz koyar)', async () => {
    expect(await new NativeTextScaleService(fakePlugin(1.94).plugin).current()).toBe(1.94);
  });

  it('yerel katman cevap vermezse ölçek 1', async () => {
    expect(await new NativeTextScaleService(fakePlugin(new Error('yok')).plugin).current()).toBe(1);
  });

  it('kullanıcı sistemin yazı boyutunu değiştirince bildirilir; abonelik bırakılınca dinleyici kalkar', async () => {
    const fake = fakePlugin(1);
    const seen: number[] = [];
    const stop = new NativeTextScaleService(fake.plugin).subscribe((scale) => seen.push(scale));
    await Promise.resolve();
    fake.emit(1.24);
    expect(seen).toEqual([1.24]);
    stop();
    await Promise.resolve();
    await Promise.resolve();
    expect(fake.removed()).toBe(1);
  });
});
