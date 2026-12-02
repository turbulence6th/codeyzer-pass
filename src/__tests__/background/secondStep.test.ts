// @vitest-environment node
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import { SECOND_STEP_MS, createSecondStep } from '../../background/secondStep';
import type { DesktopLinkService } from '../../services/desktopLink/DesktopLinkService';

/** Vitest 5'te vi.fn()'in tipi her işleve atanamıyor; testlerde serbest tipli taklit. */
type AnyMock = Mock<(...args: any[]) => any>;

const ORIGIN = 'chrome-extension://kimlik/';
const TRENDYOL = 'https://www.trendyol.com/giris';
/** Kullanıcı adının yazıldığı kökendeki parola sayfası. */
const PASSWORD = 'https://www.trendyol.com/parola';
/** Aynı sitenin başka kökeni (kullanıcı içeriği barındıran ya da ele geçirilmiş alt alan adı olabilir). */
const AUTH = 'https://auth.trendyol.com/parola';
/** Sekmenin çerçeveleri (webNavigation.getAllFrames): üst sayfa, aynı sitenin başka kökeni, aynı kökenin çerçevesi, reklam. */
const FRAMES = [
  { frameId: 0, url: TRENDYOL },
  { frameId: 3, url: AUTH },
  { frameId: 4, url: 'https://www.trendyol.com/yardim' },
  { frameId: 5, url: 'https://reklam.example/kare' },
];
const ACCOUNTS = [{ id: 'ty', title: 'Trendyol', username: 'deniz@ornek.com' }];
/** Parola kutusunun çerçevedeki yeri (alt çerçevede arka plan görünürlüğü bununla sorar). */
const RECT = { left: 40, top: 60, width: 320, height: 36 };

const fromPage = (url = PASSWORD, frameId = 0) => ({ tab: { id: 7 } as chrome.tabs.Tab, frameId, url });
const fromPopup = { url: `${ORIGIN}index.html` };

describe('arka plan: çok adımlı girişin parola adımı', () => {
  let time: number;
  let store: Map<string, unknown>;
  let link: { siteAccounts: AnyMock; credential: AnyMock };
  let sendToFrame: AnyMock;
  let framesOf: AnyMock;
  let frameShown: AnyMock;
  let watchNavigations: AnyMock;
  let step: ReturnType<typeof createSecondStep>;

  beforeEach(() => {
    time = 1_000_000;
    store = new Map();
    link = {
      siteAccounts: vi.fn(async (url: string) => (url.includes('trendyol.com') ? ACCOUNTS : [])),
      credential: vi.fn(async () => ({ username: 'deniz@ornek.com', password: 'gizli' })),
    };
    sendToFrame = vi.fn(async (_tabId: number, _frameId: number, message: { type: string }) => {
      // Açılır pencerenin söylediği sayfa hafif mesajla doğrulanır: form taranmaz (inceleme bulgusu C11)
      if (message.type === 'GET_PAGE_ID') return { success: true, pageId: 'adim-1', url: TRENDYOL };
      if (message.type === 'FILL_LOGIN_FORM') return { success: true };
      return { ok: true };
    });
    framesOf = vi.fn(async () => FRAMES);
    frameShown = vi.fn(async () => true);
    watchNavigations = vi.fn();
    step = createSecondStep({
      link: link as unknown as DesktopLinkService,
      session: {
        get: async <T,>(key: string) => store.get(key) as T | undefined,
        set: async (key, value) => void store.set(key, value),
        remove: async (key) => void store.delete(key),
        all: async () => Object.fromEntries(store),
      },
      sendToFrame,
      framesOf,
      frameShown,
      watchNavigations,
      now: () => time,
      sleep: async () => undefined,
    });
  });

  const ask = (sender = fromPage(), extra: Record<string, unknown> = {}) => step.handle({ type: 'ikinci-adim', pageId: 'adim-2', ...extra }, sender, ORIGIN);
  const fills = () => sendToFrame.mock.calls.filter(([, , message]) => message.type === 'FILL_LOGIN_FORM');
  /** Çerçevelere giden izleme ve durdurma komutları: [çerçeve, komut]. */
  const commands = () =>
    sendToFrame.mock.calls.filter(([, , message]) => message.type.startsWith('IKINCI_ADIM')).map(([, frameId, message]) => [frameId, message.type]);

  it('şifrelenmemiş sayfadaki parola adımına güvenli sitenin hesabının parolası kendiliğinden yazılmaz', async () => {
    framesOf.mockResolvedValue([{ frameId: 0, url: 'http://www.trendyol.com/giris' }]);
    link.siteAccounts.mockResolvedValue([{ ...ACCOUNTS[0], unsecured: true }]);
    await step.remember(7, 'http://www.trendyol.com/giris', 'ty');

    expect(await ask(fromPage('http://www.trendyol.com/parola'))).toEqual({ ok: false });
    expect(link.siteAccounts).toHaveBeenCalledWith('http://www.trendyol.com/parola', { icons: false });
    expect(link.credential).not.toHaveBeenCalled();
    expect(fills()).toHaveLength(0);
  });

  it('ilk adımda seçilen hesap sekme için hatırlanır: kullanıcı adının yazıldığı köken ve hesap kimliği, parola değil; o kökenin çerçeveleri bekler', async () => {
    await step.remember(7, TRENDYOL, 'ty');
    expect([...store.entries()]).toEqual([
      ['codeyzer.ikinci-adim.7', { origin: 'https://www.trendyol.com', topOrigin: 'https://www.trendyol.com', accountId: 'ty', until: time + SECOND_STEP_MS }],
    ]);
    expect(sendToFrame).toHaveBeenCalledWith(7, 0, { type: 'IKINCI_ADIM_IZLE', until: time + SECOND_STEP_MS });
    expect(watchNavigations).toHaveBeenCalledWith(time + SECOND_STEP_MS);
    expect(link.credential).not.toHaveBeenCalled();
  });

  it('parola kutusu aynı kökende çıkınca aynı hesabın parolası o çerçeveye bir kez yazılır', async () => {
    await step.remember(7, TRENDYOL, 'ty');
    expect(await ask()).toEqual({ ok: true });
    expect(link.siteAccounts).toHaveBeenCalledWith(PASSWORD, { icons: false });
    expect(link.credential).toHaveBeenCalledWith('ty');
    expect(sendToFrame).toHaveBeenCalledWith(7, 0, {
      type: 'FILL_LOGIN_FORM',
      pageId: 'adim-2',
      username: 'deniz@ornek.com',
      password: 'gizli',
      secondStep: true,
      targets: [],
    });
    // En üst çerçevenin kutusu için çerçeve görünürlüğü sorulmaz
    expect(frameShown).not.toHaveBeenCalled();
    // Tükendi: sayfa yenilenince ya da başarısız girişten sonra yeniden yazılmaz
    expect(await ask()).toEqual({ ok: false });
    expect(fills()).toHaveLength(1);
  });

  it('başka sitenin çerçevesi (reklam) adımı tüketemez ve parola almaz', async () => {
    await step.remember(7, TRENDYOL, 'ty');
    expect(await ask(fromPage('https://reklam.example/parola', 5))).toEqual({ ok: false });
    expect(link.credential).not.toHaveBeenCalled();
    expect(await ask()).toEqual({ ok: true });
  });

  it('aynı sitenin başka kökeni (alt alan adı) adımı tüketemez ve parola almaz (inceleme bulgusu H15)', async () => {
    await step.remember(7, TRENDYOL, 'ty');
    expect(await ask(fromPage(AUTH, 3), { rect: RECT })).toEqual({ ok: false });
    expect(await ask(fromPage('http://www.trendyol.com/parola', 0))).toEqual({ ok: false });
    expect(await ask(fromPage('https://www.trendyol.com:8443/parola', 0))).toEqual({ ok: false });
    expect(link.credential).not.toHaveBeenCalled();
    expect(store.size).toBe(1);
    expect(await ask()).toEqual({ ok: true });
  });

  it('üst sayfa başka kökene geçince adım silinir: yeni belge yüklenince ya da parola sorulurken (H15)', async () => {
    await step.remember(7, TRENDYOL, 'ty');
    // Aynı kökende yeni sayfa: adım sürer
    await step.navigated(7, 0, PASSWORD);
    expect(store.size).toBe(1);
    await step.navigated(7, 0, 'https://baska.trendyol.com/kampanya');
    expect(store.size).toBe(0);
    expect(watchNavigations).toHaveBeenLastCalledWith(undefined);

    // Yükleme olayı gelmeden sorulsa da (aynı kökenin alt çerçevesi, üst sayfa başka yerde) yazılmaz
    await step.remember(7, TRENDYOL, 'ty');
    framesOf.mockResolvedValue([{ frameId: 0, url: 'https://kotu.example/' }, FRAMES[2]]);
    expect(await ask(fromPage('https://www.trendyol.com/yardim', 4), { rect: RECT })).toEqual({ ok: false });
    expect(store.size).toBe(0);
    expect(link.credential).not.toHaveBeenCalled();
  });

  it('alt çerçevedeki kutu: çerçeve üst sayfada görünmüyorsa yazılmaz, adım tükenmez; görünür olunca yazılır (H15)', async () => {
    await step.remember(7, TRENDYOL, 'ty');
    frameShown.mockResolvedValueOnce(false);
    expect(await ask(fromPage('https://www.trendyol.com/yardim', 4), { rect: RECT })).toEqual({ ok: false, again: true });
    expect(frameShown).toHaveBeenCalledWith(7, 4, RECT);
    // Yeri bilinmeyen kutu da görünür sayılmaz
    expect(await ask(fromPage('https://www.trendyol.com/yardim', 4))).toEqual({ ok: false, again: true });
    expect(link.credential).not.toHaveBeenCalled();
    expect(store.size).toBe(1);

    expect(await ask(fromPage('https://www.trendyol.com/yardim', 4), { rect: RECT })).toEqual({ ok: true });
    expect(fills().map(([, frameId]) => frameId)).toEqual([4]);
    // Kutunun yeri doğrulanır
    expect(ask(fromPage(), { rect: { left: 0, top: 0, width: -1, height: 1 } })).toBeUndefined();
  });

  it('başka sekmede, süresi dolunca ya da hesap o sitenin değilse yazılmaz', async () => {
    await step.remember(7, TRENDYOL, 'ty');
    expect(await step.handle({ type: 'ikinci-adim', pageId: 'adim-2' }, { ...fromPage(), tab: { id: 8 } as chrome.tabs.Tab }, ORIGIN)).toEqual({ ok: false });
    time += SECOND_STEP_MS + 1;
    expect(await ask()).toEqual({ ok: false });
    expect(store.size).toBe(0);

    await step.remember(7, TRENDYOL, 'silinmis');
    expect(await ask()).toEqual({ ok: false });
    expect(link.credential).not.toHaveBeenCalled();
  });

  it('parola kutusu doluysa (kullanıcı kendisi yazdı) adım iptal edilir; kasa kilitlendiyse yazılmaz', async () => {
    await step.remember(7, TRENDYOL, 'ty');
    expect(await ask(fromPage(), { cancel: true })).toEqual({ ok: false });
    expect(store.size).toBe(0);
    expect(link.credential).not.toHaveBeenCalled();

    await step.remember(7, TRENDYOL, 'ty');
    link.credential.mockRejectedValueOnce(new Error('kilitli'));
    expect(await ask()).toEqual({ ok: false });
    expect(fills()).toHaveLength(0);
  });

  it('parola kutusunun formu başka siteye gönderiyorsa parola yazılmaz, adım tükenir; aynı sitenin başka kökeni yazılır (inceleme bulgusu H14)', async () => {
    await step.remember(7, TRENDYOL, 'ty');
    expect(await ask(fromPage(), { targets: ['https://toplayici.example'] })).toEqual({ ok: false });
    expect(link.credential).not.toHaveBeenCalled();
    expect(store.size).toBe(0);

    await step.remember(7, TRENDYOL, 'ty');
    expect(await ask(fromPage(), { targets: ['https://api.trendyol.com'] })).toEqual({ ok: true });
    expect(fills().at(-1)?.[2]).toMatchObject({ secondStep: true, targets: ['https://api.trendyol.com'] });
    // Hedefler köken listesi olmalı
    expect(ask(fromPage(), { targets: ['javascript:alert(1)'] })).toBeUndefined();
  });

  it('içerik betiğinin isteği sadece web sayfasından; geçersiz istekler cevaplanmaz', async () => {
    expect(ask({ ...fromPage(), url: 'chrome://settings' })).toBeUndefined();
    expect(ask({ ...fromPage(), frameId: -1 })).toBeUndefined();
    expect(ask(fromPage(), { pageId: '' })).toBeUndefined();
    expect(step.handle({ type: 'ikinci-adim', pageId: 'x' }, fromPopup, ORIGIN)).toBeUndefined();
    expect(step.handle({ type: 'baska' }, fromPage(), ORIGIN)).toBeUndefined();
  });

  it('açılır pencereden seçilen hesap: sayfa kimliği tutarsa o çerçevenin adresiyle hatırlanır', async () => {
    const remember = { type: 'ikinci-adim-hatirla', tabId: 7, frameId: 0, pageId: 'adim-1', accountId: 'ty' };
    expect(await step.handle(remember, fromPopup, ORIGIN)).toEqual({ ok: true });
    expect(store.get('codeyzer.ikinci-adim.7')).toMatchObject({ origin: 'https://www.trendyol.com', accountId: 'ty' });

    store.clear();
    expect(await step.handle({ ...remember, pageId: 'baska-sayfa' }, fromPopup, ORIGIN)).toEqual({ ok: false });
    expect(store.size).toBe(0);
  });

  it('hatırlatma isteği sadece eklentinin kendi en üst sayfasından: içerik betiği ve sayfalara gömülü çerçeveler değil', () => {
    const remember = { type: 'ikinci-adim-hatirla', tabId: 7, frameId: 0, pageId: 'adim-1', accountId: 'ty' };
    expect(step.handle(remember, fromPage(), ORIGIN)).toBeUndefined();
    expect(step.handle(remember, { tab: { id: 7 } as chrome.tabs.Tab, frameId: 4, url: `${ORIGIN}inline.html#x` }, ORIGIN)).toBeUndefined();
    expect(step.handle(remember, { url: 'chrome-extension://baska/index.html' }, ORIGIN)).toBeUndefined();
    expect(step.handle({ ...remember, tabId: -1 }, fromPopup, ORIGIN)).toBeUndefined();
    expect(step.handle({ ...remember, accountId: 5 }, fromPopup, ORIGIN)).toBeUndefined();
  });

  it('önceki sürümün kaydı (siteye bağlı) geçersiz sayılır ve silinir', async () => {
    store.set('codeyzer.ikinci-adim.7', { site: 'trendyol.com', accountId: 'ty', until: time + 60_000 });
    expect(await ask()).toEqual({ ok: false });
    expect(store.size).toBe(0);
    expect(link.credential).not.toHaveBeenCalled();
  });

  it('bekleyen adım varken aynı kökende yüklenen yeni belge de parola kutusunu bekler (içerik betiği yüklenene kadar denenir)', async () => {
    await step.navigated(7, 0, PASSWORD);
    expect(sendToFrame).not.toHaveBeenCalled();

    await step.remember(7, TRENDYOL, 'ty');
    sendToFrame.mockClear();
    sendToFrame.mockRejectedValueOnce(new Error('Receiving end does not exist')).mockResolvedValueOnce(undefined);
    await step.navigated(7, 0, PASSWORD);
    expect(sendToFrame.mock.calls.map(([tabId, frameId, message]) => [tabId, frameId, message.type])).toEqual([
      [7, 0, 'IKINCI_ADIM_IZLE'],
      [7, 0, 'IKINCI_ADIM_IZLE'],
      [7, 0, 'IKINCI_ADIM_IZLE'],
    ]);
  });

  describe('sayfa yüklerini izleme (C4): arka plan çalışanı her sayfa yükünde uyanmasın', () => {
    const lastWatch = () => watchNavigations.mock.calls.at(-1)?.[0];

    it('başka kökenin yeni belgesine izleme komutu gönderilmez', async () => {
      await step.remember(7, TRENDYOL, 'ty');
      sendToFrame.mockClear();
      await step.navigated(7, 4, 'https://reklam.ornek.com/kare');
      await step.navigated(7, 3, AUTH);
      expect(sendToFrame).not.toHaveBeenCalled();
      await step.navigated(7, 0, PASSWORD);
      expect(sendToFrame).toHaveBeenCalledWith(7, 0, { type: 'IKINCI_ADIM_IZLE', until: time + SECOND_STEP_MS });
    });

    it('adım tükenince (yazıldı ya da iptal edildi) bekleyen başka adım yoksa izleme biter', async () => {
      await step.remember(7, TRENDYOL, 'ty');
      expect(lastWatch()).toBe(time + SECOND_STEP_MS);
      expect(await ask()).toEqual({ ok: true });
      expect(lastWatch()).toBeUndefined();

      await step.remember(7, TRENDYOL, 'ty');
      expect(await ask(fromPage(), { cancel: true })).toEqual({ ok: false });
      expect(lastWatch()).toBeUndefined();
    });

    it('başka sekmede bekleyen adım varken izleme onun süresine kadar sürer', async () => {
      await step.remember(8, TRENDYOL, 'ty');
      const first = time + SECOND_STEP_MS;
      time += 30_000;
      await step.remember(7, TRENDYOL, 'ty');
      expect(await ask()).toEqual({ ok: true });
      expect(lastWatch()).toBe(first);
    });

    it('çalışan açılınca: süresi dolan adımlar silinir; bekleyen adım yoksa izleme hemen kalkar, varsa süresine kadar sürer', async () => {
      store.set('codeyzer.ikinci-adim.5', { origin: 'https://www.trendyol.com', topOrigin: 'https://www.trendyol.com', accountId: 'ty', until: time - 1 });
      store.set('codeyzer.kaydetme.bekleyen', { url: TRENDYOL });
      await step.resume();
      expect(lastWatch()).toBeUndefined();
      expect([...store.keys()]).toEqual(['codeyzer.kaydetme.bekleyen']);

      store.set('codeyzer.ikinci-adim.6', { origin: 'https://www.trendyol.com', topOrigin: 'https://www.trendyol.com', accountId: 'ty', until: time + 5_000 });
      await step.resume();
      expect(lastWatch()).toBe(time + 5_000);
    });
  });

  describe('çerçeveler (inceleme bulguları C7, H15): sadece bekleyen kökenin çerçeveleri parola kutusunu bekler', () => {
    it('izleme komutu sadece aynı kökenin çerçevelerine gider: reklam, aynı sitenin başka kökeni ve adresi olmayan çerçeve taramaz', async () => {
      framesOf.mockResolvedValue([...FRAMES, { frameId: 6, url: 'about:blank' }]);
      await step.remember(7, TRENDYOL, 'ty');
      expect(framesOf).toHaveBeenCalledWith(7);
      expect(commands()).toEqual([
        [0, 'IKINCI_ADIM_IZLE'],
        [4, 'IKINCI_ADIM_IZLE'],
      ]);
    });

    it('adım tükenince (yazıldı ya da iptal edildi) aynı kökenin diğer çerçeveleri beklemeyi bırakır', async () => {
      await step.remember(7, TRENDYOL, 'ty');
      sendToFrame.mockClear();
      // Reklamın sorusu adımı tüketmez: kimse durdurulmaz
      expect(await ask(fromPage('https://reklam.example/kare', 5))).toEqual({ ok: false });
      expect(commands()).toEqual([]);
      expect(await ask(fromPage('https://www.trendyol.com/yardim', 4), { rect: RECT })).toEqual({ ok: true });
      expect(commands()).toEqual([[0, 'IKINCI_ADIM_DUR']]);

      await step.remember(7, TRENDYOL, 'ty');
      sendToFrame.mockClear();
      expect(await ask(fromPage(TRENDYOL, 0), { cancel: true })).toEqual({ ok: false });
      expect(commands()).toEqual([[4, 'IKINCI_ADIM_DUR']]);
    });

    it('aynı sekmede başka kökende yeni adım: önceki kökenin çerçeveleri bırakır, yeni kökenin çerçeveleri bekler', async () => {
      framesOf.mockResolvedValue([
        { frameId: 0, url: 'https://www.ornek.com/giris' },
        { frameId: 2, url: AUTH },
      ]);
      await step.remember(7, AUTH, 'ty');
      sendToFrame.mockClear();
      await step.remember(7, 'https://www.ornek.com/giris', 'ornek');
      expect(commands()).toEqual([
        [0, 'IKINCI_ADIM_IZLE'],
        [2, 'IKINCI_ADIM_DUR'],
      ]);
    });

    it('çerçeveler alınamazsa (sekme kapandı) üst sayfanın kökeni bilinmez: adım hatırlanmaz, komut gitmez', async () => {
      framesOf.mockRejectedValue(new Error('No tab with id: 7'));
      await step.remember(7, TRENDYOL, 'ty');
      expect(commands()).toEqual([]);
      expect(store.size).toBe(0);
    });
  });
});
