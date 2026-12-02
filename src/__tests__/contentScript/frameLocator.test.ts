import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFrameLocator } from '../../contentScript/frameLocator';

const MARK = 'codeyzerPassCerceve';

/**
 * Sayfanın gönderdiği mesaj. Verisi okunursa sayılır: içerik betiğinin dünyasında okunan veri orada ayrıca çözülür
 * (büyük mesajda pahalı; sayfa saniyede yüzlerce mesaj gönderebilir).
 */
function post(data: unknown, source: MessageEventSource | null = null): { reads: () => number } {
  let reads = 0;
  const event = new MessageEvent('message', { source });
  Object.defineProperty(event, 'data', {
    get: () => {
      reads++;
      return data;
    },
  });
  window.dispatchEvent(event);
  return { reads: () => reads };
}

describe('alt çerçevenin yeri (üst çerçevenin içerik betiği)', () => {
  let frame: HTMLIFrameElement;

  beforeEach(() => {
    document.body.innerHTML =
      '<iframe id="giris" style="border-left-width:2px;border-top-width:4px;padding-left:3px;padding-top:1px;border-style:solid"></iframe>';
    frame = document.getElementById('giris') as HTMLIFrameElement;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('işaret beklenmiyorken sayfanın mesajlarına bakılmaz (inceleme bulgusu C13)', () => {
    createFrameLocator();
    expect(post({ tur: 'video-karesi', veri: 'x'.repeat(1000) }).reads()).toBe(0);
    expect(post({ [MARK]: 'eski-isaret' }).reads()).toBe(0);
  });

  it('beklenen işaret mesajın geldiği çerçeveyi bulur; bulunduktan sonra mesajlara yine bakılmaz', async () => {
    const locator = createFrameLocator();
    expect(locator.handle({ type: 'CERCEVE_BEKLE', token: 'isaret-1' })).toEqual({ ok: true });
    // Beklerken sayfanın kendi mesajları işaret sayılmaz
    expect(post({ tur: 'reklam' }).reads()).toBeGreaterThan(0);
    post({ [MARK]: 'isaret-1' }, frame.contentWindow);

    const offset = await locator.handle({ type: 'CERCEVE_KONUM', token: 'isaret-1' });
    expect(offset).toMatchObject({ left: 5, top: 5 });
    expect(post({ tur: 'video-karesi' }).reads()).toBe(0);
  });

  it('işaret gelmezse bekleme süresi dolunca bırakılır: yer bulunamaz, mesajlara bakılmaz', async () => {
    vi.useFakeTimers();
    const locator = createFrameLocator();
    locator.handle({ type: 'CERCEVE_BEKLE', token: 'isaret-2' });
    const located = locator.handle({ type: 'CERCEVE_KONUM', token: 'isaret-2' });
    await vi.advanceTimersByTimeAsync(1000);
    expect(await located).toBeNull();
    expect(post({ [MARK]: 'isaret-2' }, frame.contentWindow).reads()).toBe(0);
  });

  it('aynı anda iki işaret: biri bulununca öteki beklenmeye devam eder', async () => {
    const locator = createFrameLocator();
    locator.handle({ type: 'CERCEVE_BEKLE', token: 'a' });
    locator.handle({ type: 'CERCEVE_BEKLE', token: 'b' });
    post({ [MARK]: 'a' }, frame.contentWindow);
    expect(await locator.handle({ type: 'CERCEVE_KONUM', token: 'a' })).toMatchObject({ left: 5, top: 5 });
    post({ [MARK]: 'b' }, frame.contentWindow);
    expect(await locator.handle({ type: 'CERCEVE_KONUM', token: 'b' })).toMatchObject({ left: 5, top: 5 });
    expect(post({ tur: 'video-karesi' }).reads()).toBe(0);
  });

  it('çerçevenin görünürlüğünü ve içeriğinin görünen bölgesini de verir (çok adımlı girişin parola adımı, inceleme bulgusu H15)', async () => {
    const locator = createFrameLocator();
    locator.handle({ type: 'CERCEVE_BEKLE', token: 'd' });
    post({ [MARK]: 'd' }, frame.contentWindow);
    // happy-dom'da düzen yok: çerçevenin boyu 0, görünür sayılmaz; gerçek görünürlük tarayıcı testinde (satirIci.test.ts)
    expect(await locator.handle({ type: 'CERCEVE_KONUM', token: 'd' })).toEqual({
      left: 5,
      top: 5,
      visible: false,
      area: { left: 5, top: 5, right: 0, bottom: 0 },
    });
  });

  it('tanınmayan çerçeveden gelen işaret yer vermez', async () => {
    const locator = createFrameLocator();
    locator.handle({ type: 'CERCEVE_BEKLE', token: 'c' });
    post({ [MARK]: 'c' }, window);
    expect(await locator.handle({ type: 'CERCEVE_KONUM', token: 'c' })).toBeNull();
  });
});
