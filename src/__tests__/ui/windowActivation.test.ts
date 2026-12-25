// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { watchWindowActivation } from '../../ui/theme/windowActivation';

/** Pencerenin ve belgenin yalnız kullanılan kısmı: olay dinleyicileri ve odak. */
function fakeWindow() {
  const listeners = new Map<string, Set<(e: unknown) => void>>();
  const options: unknown[] = [];
  let focused = true;
  const root = { dataset: {} as Record<string, string | undefined> };
  const win = {
    addEventListener(type: string, fn: (e: unknown) => void, opt?: unknown) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(fn);
      options.push(opt);
    },
    removeEventListener(type: string, fn: (e: unknown) => void) {
      listeners.get(type)?.delete(fn);
    },
  };
  const doc = { hasFocus: () => focused, documentElement: root };
  const fire = (type: string, nowFocused: boolean) => {
    focused = nowFocused;
    for (const fn of listeners.get(type) ?? []) fn({});
  };
  const count = () => [...listeners.values()].reduce((n, s) => n + s.size, 0);
  return { win, doc, root, fire, count, options };
}

/** Elle ilerleyen saat: gecikmeler ve kareler testte çalıştırılır. */
function fakeClock() {
  let timers: { at: number; fn: () => void; id: number }[] = [];
  let frames: (() => void)[] = [];
  let now = 0;
  let next = 0;
  return {
    clock: {
      after(ms: number, fn: () => void) {
        const id = ++next;
        timers.push({ at: now + ms, fn, id });
        return () => {
          timers = timers.filter((t) => t.id !== id);
        };
      },
      nextFrame(fn: () => void) {
        frames.push(fn);
      },
    },
    advance(ms: number) {
      now += ms;
      const due = timers.filter((t) => t.at <= now);
      timers = timers.filter((t) => t.at > now);
      for (const t of due) t.fn();
    },
    flushFrames() {
      const run = frames;
      frames = [];
      for (const fn of run) fn();
    },
  };
}

describe('pencere odağı (macOS, odaksız pencerede vurgu griye döner)', () => {
  it('açılışta belgenin odağını yazar, odak gidip gelince günceller', () => {
    const f = fakeWindow();
    const c = fakeClock();
    const stop = watchWindowActivation(true, f.win, f.doc, c.clock);
    expect(f.root.dataset.windowInactive).toBe('false');
    f.fire('blur', false);
    c.advance(200);
    expect(f.root.dataset.windowInactive).toBe('true');
    f.fire('focus', true);
    expect(f.root.dataset.windowInactive).toBe('false');
    stop();
  });

  it('kısa odak kaybında grileşmez: odak gecikme dolmadan dönerse renk hiç değişmez', () => {
    // Kullanıcı Mac'te odak giderken gelgitli bir yanma gördü (25 Aralık 2026): bir anlık kayıpta gri gelip gidiyordu
    const f = fakeWindow();
    const c = fakeClock();
    const stop = watchWindowActivation(true, f.win, f.doc, c.clock);
    f.fire('blur', false);
    expect(f.root.dataset.windowInactive).toBe('false');
    c.advance(50);
    f.fire('focus', true);
    c.advance(500);
    expect(f.root.dataset.windowInactive).toBe('false');
    stop();
  });

  it('renk değişirken geçişler kapanır, hepsi aynı anda döner; iki kare sonra geçişler geri gelir', () => {
    // Bazı denetimler rengini 250 ms'de soldurur, bazıları anında değiştirir: birlikte dalga gibi görünüyordu
    const f = fakeWindow();
    const c = fakeClock();
    const stop = watchWindowActivation(true, f.win, f.doc, c.clock);
    c.flushFrames();
    c.flushFrames();
    expect(f.root.dataset.windowSwitching).toBeUndefined();
    f.fire('blur', false);
    c.advance(200);
    expect(f.root.dataset.windowInactive).toBe('true');
    expect(f.root.dataset.windowSwitching).toBe('true');
    c.flushFrames();
    expect(f.root.dataset.windowSwitching).toBe('true');
    c.flushFrames();
    expect(f.root.dataset.windowSwitching).toBeUndefined();
    f.fire('focus', true);
    expect(f.root.dataset.windowSwitching).toBe('true');
    stop();
    expect(f.root.dataset.windowSwitching).toBeUndefined();
  });

  it('durdurulunca bekleyen grileşme iptal edilir', () => {
    const f = fakeWindow();
    const c = fakeClock();
    const stop = watchWindowActivation(true, f.win, f.doc, c.clock);
    f.fire('blur', false);
    stop();
    c.advance(500);
    expect(f.root.dataset.windowInactive).toBeUndefined();
  });

  it('olayın kaynağına değil belgenin odağına bakar: sayfa içinde odak değişince grileşmez', () => {
    // blur capture'sız dinlenir; yine de bir girdinin odağı kaybetmesi gibi bir blur gelse pencere hâlâ odaktadır
    const f = fakeWindow();
    const c = fakeClock();
    const stop = watchWindowActivation(true, f.win, f.doc, c.clock);
    f.fire('blur', true);
    c.advance(500);
    expect(f.root.dataset.windowInactive).toBe('false');
    expect(f.options.every((o) => o === undefined || o === false)).toBe(true);
    stop();
  });

  it('durdurulunca dinleyicileri söker ve işareti kaldırır', () => {
    const f = fakeWindow();
    const stop = watchWindowActivation(true, f.win, f.doc, fakeClock().clock);
    expect(f.count()).toBe(2);
    stop();
    expect(f.count()).toBe(0);
    expect(f.root.dataset.windowInactive).toBeUndefined();
  });

  it('grileşmeyen platformda dinleyici kurmaz, işaret yazmaz', () => {
    const f = fakeWindow();
    const stop = watchWindowActivation(false, f.win, f.doc, fakeClock().clock);
    expect(f.count()).toBe(0);
    expect(f.root.dataset.windowInactive).toBeUndefined();
    stop();
  });
});
