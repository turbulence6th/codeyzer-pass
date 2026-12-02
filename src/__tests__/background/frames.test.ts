// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { rectInTop, shownInTop, type FrameCommand, type FrameDeps, type FrameOffset } from '../../background/frames';

// Sekme: üst sayfa (0) › reklam çerçevesi (3) › giriş çerçevesi (12); her çerçevenin üstündeki yeri
const PARENTS: Record<number, number> = { 3: 0, 12: 3 };
const OFFSETS: Record<number, { left: number; top: number }> = { 3: { left: 100, top: 300 }, 12: { left: 20, top: 40 } };

function deps(overrides: Partial<FrameDeps> = {}) {
  const sent: Array<[number, FrameCommand]> = [];
  let greeted: number | undefined;
  const base: FrameDeps = {
    parentOf: async (_tabId, frameId) => PARENTS[frameId],
    token: () => 'isaret',
    sendToFrame: async <T,>(_tabId: number, frameId: number, message: FrameCommand) => {
      sent.push([frameId, message]);
      switch (message.type) {
        case 'CERCEVE_BEKLE':
          return { ok: true } as T;
        case 'CERCEVE_SELAM':
          greeted = frameId;
          return { ok: true } as T;
        case 'CERCEVE_KONUM':
          // Üst çerçeve, işareti yollayan alt çerçevenin öğesini bulur
          return (greeted !== undefined && PARENTS[greeted] === frameId ? OFFSETS[greeted] : null) as T;
      }
    },
  };
  return { deps: { ...base, ...overrides }, sent };
}

describe('alt çerçevedeki dikdörtgenin üst sayfadaki yeri', () => {
  it('iç içe çerçevelerde her basamağın yeri toplanır; işaret önce üst çerçeveye, sonra alt çerçeveye gider', async () => {
    const { deps: frameDeps, sent } = deps();
    expect(await rectInTop(frameDeps, 7, 12, { left: 5, top: 6, width: 460, height: 56 })).toEqual({ left: 125, top: 346, width: 460, height: 56 });
    expect(sent.map(([frameId, message]) => `${message.type}@${frameId}`)).toEqual([
      'CERCEVE_BEKLE@3',
      'CERCEVE_SELAM@12',
      'CERCEVE_KONUM@3',
      'CERCEVE_BEKLE@0',
      'CERCEVE_SELAM@3',
      'CERCEVE_KONUM@0',
    ]);
  });

  it('üst sayfanın kendi alanı olduğu gibi döner', async () => {
    const { deps: frameDeps, sent } = deps();
    expect(await rectInTop(frameDeps, 7, 0, { left: 5, top: 6, width: 10, height: 20 })).toEqual({ left: 5, top: 6, width: 10, height: 20 });
    expect(sent).toEqual([]);
  });

  it('herhangi bir basamak bulunamazsa sonuç yok: liste yanlış yerde açılmaz', async () => {
    const rect = { left: 0, top: 0, width: 10, height: 10 };
    // Üstü bilinmeyen çerçeve
    expect(await rectInTop(deps({ parentOf: async () => undefined }).deps, 7, 12, rect)).toBeUndefined();
    expect(await rectInTop(deps({ parentOf: vi.fn().mockRejectedValue(new Error('No frame')) }).deps, 7, 12, rect)).toBeUndefined();
    // Üst çerçevede içerik betiği yok
    const { deps: noScript } = deps();
    const original = noScript.sendToFrame;
    noScript.sendToFrame = async (tabId, frameId, message) =>
      message.type === 'CERCEVE_BEKLE' && frameId === 0 ? Promise.reject(new Error('Receiving end does not exist')) : original(tabId, frameId, message);
    expect(await rectInTop(noScript, 7, 12, rect)).toBeUndefined();
    // Üst çerçeve öğeyi bulamadı (işaret gelmedi)
    const { deps: lost } = deps();
    const send = lost.sendToFrame;
    lost.sendToFrame = async (tabId, frameId, message) => (message.type === 'CERCEVE_SELAM' ? undefined : send(tabId, frameId, message));
    expect(await rectInTop(lost, 7, 12, rect)).toBeUndefined();
  });

  describe('alt çerçevedeki kutu üst sayfada görünüyor mu (çok adımlı girişin parola adımı, inceleme bulgusu H15)', () => {
    // Her basamakta çerçevenin görünürlüğü ve içeriğinin görünen bölgesi (üst çerçevenin görünümünde)
    const shown = (levels: Record<number, Partial<FrameOffset>>) =>
      deps({
        sendToFrame: async <T,>(_tabId: number, frameId: number, message: FrameCommand) => {
          if (message.type !== 'CERCEVE_KONUM') return { ok: true } as T;
          const child = frameId === 3 ? 12 : 3;
          return { ...OFFSETS[child], ...levels[child] } as T;
        },
      }).deps;
    const VISIBLE = { visible: true, area: { left: 0, top: 0, right: 2000, bottom: 2000 } };
    const FIELD = { left: 5, top: 6, width: 300, height: 36 };

    it('her basamakta çerçeve görünür ve kutunun ortası çerçevenin görünen bölgesindeyse görünür', async () => {
      expect(await shownInTop(shown({ 3: VISIBLE, 12: VISIBLE }), 7, 12, FIELD)).toBe(true);
      // Yer hesabı aynı kalır
      expect(await rectInTop(shown({ 3: VISIBLE, 12: VISIBLE }), 7, 12, FIELD)).toEqual({ left: 125, top: 346, width: 300, height: 36 });
    });

    it('herhangi bir basamakta çerçeve görünmüyorsa (saydam, 1×1, sayfa dışında) görünmez', async () => {
      expect(await shownInTop(shown({ 3: { ...VISIBLE, visible: false }, 12: VISIBLE }), 7, 12, FIELD)).toBe(false);
      expect(await shownInTop(shown({ 3: VISIBLE, 12: { ...VISIBLE, visible: false } }), 7, 12, FIELD)).toBe(false);
    });

    it('kutunun ortası çerçevenin görünen bölgesinin dışındaysa (çerçeve kutuyu göstermeyecek kadar küçük ya da kırpılmış) görünmez', async () => {
      // 12'nin içerik kutusu üst çerçevede (20, 40)'tan başlıyor, yalnız 10 piksel yüksekliği görünüyor; kutunun ortası 64'te
      const clipped = { visible: true, area: { left: 20, top: 40, right: 420, bottom: 50 } };
      expect(await shownInTop(shown({ 3: VISIBLE, 12: clipped }), 7, 12, FIELD)).toBe(false);
    });

    it('önceki sürümün içerik betiği görünürlük vermez: görünmez sayılır; yer bulunamazsa da', async () => {
      expect(await shownInTop(deps().deps, 7, 12, FIELD)).toBe(false);
      expect(await shownInTop(deps({ parentOf: async () => undefined }).deps, 7, 12, FIELD)).toBe(false);
    });

    it('üst sayfanın kendi kutusu görünür sayılır (kendi belgesinde zaten denetlendi)', async () => {
      expect(await shownInTop(deps().deps, 7, 0, FIELD)).toBe(true);
    });
  });

  it('döngüye giren ya da çok derin çerçeve zinciri sonsuza kadar izlenmez', async () => {
    const parentOf = vi.fn(async (_tabId: number, frameId: number) => frameId + 1);
    const { deps: frameDeps } = deps({
      parentOf,
      sendToFrame: async <T,>(_tabId: number, _frameId: number, message: FrameCommand) =>
        (message.type === 'CERCEVE_KONUM' ? { left: 1, top: 1 } : { ok: true }) as T,
    });
    expect(await rectInTop(frameDeps, 7, 1, { left: 0, top: 0, width: 1, height: 1 })).toBeUndefined();
    expect(parentOf).toHaveBeenCalledTimes(8);
  });
});
