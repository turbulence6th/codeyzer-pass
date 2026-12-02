import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import { ChromeBrowserTabService } from '../../services/browserTab/ChromeBrowserTabService';

/** Vitest 5'te vi.fn()'in tipi her işleve atanamıyor; testlerde serbest tipli taklit. */
type AnyMock = Mock<(...args: any[]) => any>;

const PAGE_INFO = { success: true, pageId: 'sayfa-1', url: 'https://github.com/login', siteName: 'GitHub', username: 'deniz' };

describe('ChromeBrowserTabService', () => {
  let sendMessage: AnyMock;

  beforeEach(() => {
    sendMessage = vi.fn();
    vi.stubGlobal('chrome', {
      tabs: {
        query: vi.fn().mockResolvedValue([{ id: 7, url: 'https://github.com/login' }]),
        sendMessage,
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('giriş formu ve kod alanı üst sayfadaysa alt çerçevelere sorulmaz', async () => {
    const getAllFrames = vi.fn();
    vi.stubGlobal('chrome', { tabs: { query: vi.fn().mockResolvedValue([{ id: 7, url: 'https://github.com/login' }]), sendMessage }, webNavigation: { getAllFrames } });
    sendMessage.mockResolvedValue({ ...PAGE_INFO, login: 'parola', oneTimeCode: true });
    const tabs = new ChromeBrowserTabService();
    expect(await tabs.activeTab()).toEqual({ url: 'https://github.com/login', serviceName: 'GitHub', username: 'deniz', password: undefined, oneTimeCode: true });
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(sendMessage).toHaveBeenCalledWith(7, { type: 'GET_TAB_INFO' }, { frameId: 0 });
    expect(getAllFrames).not.toHaveBeenCalled();
  });

  it('doldurma isteği bilgisi alınan sayfanın kimliğini taşır', async () => {
    sendMessage.mockResolvedValueOnce(PAGE_INFO).mockResolvedValueOnce({ success: true });
    const tabs = new ChromeBrowserTabService();
    await tabs.activeTab();
    expect(await tabs.fillLogin('deniz', 'gizli')).toBe('dolduruldu');
    expect(sendMessage).toHaveBeenLastCalledWith(
      7,
      { type: 'FILL_LOGIN_FORM', pageId: 'sayfa-1', username: 'deniz', password: 'gizli' },
      { frameId: 0 },
    );
  });

  it('sadece kullanıcı adı yazıldıysa (çok adımlı giriş) hesap arka plana bildirilir: parola adımında o yazılır', async () => {
    const runtimeSend = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal('chrome', { tabs: { query: vi.fn().mockResolvedValue([{ id: 7, url: 'https://github.com/login' }]), sendMessage }, runtime: { sendMessage: runtimeSend } });
    sendMessage.mockResolvedValueOnce({ ...PAGE_INFO, login: 'kullanici-adi' }).mockResolvedValueOnce({ success: true, usernameOnly: true });
    const tabs = new ChromeBrowserTabService();
    await tabs.activeTab();
    expect(await tabs.fillLogin('deniz', 'gizli', 'gh')).toBe('dolduruldu');
    expect(runtimeSend).toHaveBeenCalledWith({ type: 'ikinci-adim-hatirla', tabId: 7, frameId: 0, pageId: 'sayfa-1', accountId: 'gh' });

    // Parola da yazıldıysa bildirilmez; arka plan cevap vermese de doldurma sonucu değişmez
    runtimeSend.mockClear();
    sendMessage.mockResolvedValueOnce({ success: true });
    expect(await tabs.fillLogin('deniz', 'gizli', 'gh')).toBe('dolduruldu');
    expect(runtimeSend).not.toHaveBeenCalled();
    runtimeSend.mockRejectedValueOnce(new Error('Receiving end does not exist'));
    sendMessage.mockResolvedValueOnce({ success: true, usernameOnly: true });
    expect(await tabs.fillLogin('deniz', 'gizli', 'gh')).toBe('dolduruldu');
  });

  it('form başka kökenlere gönderiyorsa: hedefler sayfa bilgisinde; aynı sitedekiler kendiliğinden, başka site ancak onayla izinli (inceleme bulgusu H14)', async () => {
    const targets = ['https://auth.github.com', 'https://toplayici.example'];
    sendMessage.mockResolvedValueOnce({ ...PAGE_INFO, login: 'parola', targets });
    const tabs = new ChromeBrowserTabService();
    expect(await tabs.activeTab()).toMatchObject({ formTargets: targets });
    sendMessage.mockResolvedValue({ success: true });
    await tabs.fillLogin('deniz', 'gizli');
    expect(sendMessage).toHaveBeenLastCalledWith(
      7,
      { type: 'FILL_LOGIN_FORM', pageId: 'sayfa-1', username: 'deniz', password: 'gizli', targets: ['https://auth.github.com'] },
      { frameId: 0 },
    );
    await tabs.fillLogin('deniz', 'gizli', undefined, { allowOtherSite: true });
    expect(sendMessage).toHaveBeenLastCalledWith(7, { type: 'FILL_LOGIN_FORM', pageId: 'sayfa-1', username: 'deniz', password: 'gizli', targets }, { frameId: 0 });
  });

  it('içerik betiğinin reddi sonuç olarak döner: sayfa değişti ya da form yok', async () => {
    const tabs = new ChromeBrowserTabService();
    sendMessage.mockResolvedValueOnce(PAGE_INFO).mockResolvedValueOnce({ success: false, reason: 'sayfa-degisti' });
    await tabs.activeTab();
    expect(await tabs.fillLogin('deniz', 'gizli')).toBe('sayfa-degisti');
    sendMessage.mockResolvedValueOnce({ success: false, reason: 'form-yok' });
    expect(await tabs.fillLogin('deniz', 'gizli')).toBe('form-yok');
  });

  it('içerik betiği yoksa sadece adres döner ve doldurma yapılmaz', async () => {
    sendMessage.mockRejectedValue(new Error('Could not establish connection. Receiving end does not exist.'));
    const tabs = new ChromeBrowserTabService();
    expect(await tabs.activeTab()).toEqual({ url: 'https://github.com/login' });
    sendMessage.mockClear();
    expect(await tabs.fillLogin('deniz', 'gizli')).toBe('erisilemiyor');
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('doldurma sırasında bağlantı koparsa erişilemiyor', async () => {
    sendMessage.mockResolvedValueOnce(PAGE_INFO).mockRejectedValueOnce(new Error('The message port closed before a response was received.'));
    const tabs = new ChromeBrowserTabService();
    await tabs.activeTab();
    expect(await tabs.fillLogin('deniz', 'gizli')).toBe('erisilemiyor');
  });

  describe('giriş formu alt çerçevede (Apple, Ubisoft)', () => {
    const APPLE_TOP = { success: true, pageId: 'ust', url: 'https://account.apple.com/sign-in', siteName: 'Apple Hesabı' };
    const FRAMES = [
      { frameId: 0, parentFrameId: -1, url: 'https://account.apple.com/sign-in' },
      { frameId: 5, parentFrameId: 0, url: 'https://apps.apple.com/includes/commerce/logout' },
      { frameId: 6, parentFrameId: 0, url: 'https://idmsa.apple.com/appleauth/auth/authorize/signin' },
      { frameId: 8, parentFrameId: 0, url: 'https://reklam.example/giris' },
      { frameId: 9, parentFrameId: 0, url: 'about:blank' },
    ];
    let frameInfo: Record<number, unknown>;

    beforeEach(() => {
      frameInfo = {
        0: APPLE_TOP,
        5: { success: true, pageId: 'cikis', url: FRAMES[1].url },
        6: { success: true, pageId: 'giris', url: FRAMES[2].url, username: 'deniz@ornek.com', login: 'kullanici-adi' },
        8: { success: true, pageId: 'reklam', url: FRAMES[3].url, username: 'baska', login: 'parola', oneTimeCode: true },
      };
      sendMessage.mockImplementation(async (_tabId: number, request: { type: string }, options: { frameId: number }) =>
        request.type === 'GET_TAB_INFO' ? frameInfo[options.frameId] : { success: true },
      );
      vi.stubGlobal('chrome', {
        tabs: { query: vi.fn().mockResolvedValue([{ id: 7, url: APPLE_TOP.url }]), sendMessage },
        webNavigation: { getAllFrames: vi.fn().mockResolvedValue(FRAMES) },
      });
    });

    const askedFrames = () =>
      sendMessage.mock.calls.filter(([, request]) => request.type === 'GET_TAB_INFO').map(([, , options]) => options.frameId);

    it('aynı sitenin çerçevesindeki form bulunur, doldurma sadece o çerçeveye gider', async () => {
      const tabs = new ChromeBrowserTabService();
      // Adres ve ad üst sayfanınki, formdaki değer çerçevedeki
      expect(await tabs.activeTab()).toEqual({ url: APPLE_TOP.url, serviceName: 'Apple Hesabı', username: 'deniz@ornek.com', password: undefined, oneTimeCode: undefined });
      expect(await tabs.fillLogin('deniz@ornek.com', 'gizli')).toBe('dolduruldu');
      expect(sendMessage).toHaveBeenLastCalledWith(7, { type: 'FILL_LOGIN_FORM', pageId: 'giris', username: 'deniz@ornek.com', password: 'gizli' }, { frameId: 6 });
    });

    it('başka sitenin çerçevesine sorulmaz ve doldurulmaz: sekmedeki sitenin parolası ona gitmezdi', async () => {
      const tabs = new ChromeBrowserTabService();
      await tabs.activeTab();
      expect(askedFrames().sort()).toEqual([0, 5, 6]);
      // Kod alanı sadece başka sitenin çerçevesinde: üst sayfaya gider (orada form yok der)
      sendMessage.mockResolvedValueOnce({ success: false, reason: 'form-yok' });
      expect(await tabs.fillOneTimeCode('123456')).toBe('form-yok');
      expect(sendMessage).toHaveBeenLastCalledWith(7, { type: 'FILL_ONE_TIME_CODE', pageId: 'ust', code: '123456' }, { frameId: 0 });
    });

    it('parola alanı olan çerçeve sadece kullanıcı adı olandan önce gelir; kod alanı kendi çerçevesine', async () => {
      frameInfo[5] = { success: true, pageId: 'kod', url: FRAMES[1].url, oneTimeCode: true };
      frameInfo[6] = { ...(frameInfo[6] as object), login: 'parola', password: 'yazilan' };
      frameInfo[9] = { success: true, pageId: 'bos', url: 'about:blank', login: 'parola' };
      const tabs = new ChromeBrowserTabService();
      expect(await tabs.activeTab()).toMatchObject({ username: 'deniz@ornek.com', password: 'yazilan', oneTimeCode: true });
      await tabs.fillOneTimeCode('123456');
      expect(sendMessage).toHaveBeenLastCalledWith(7, { type: 'FILL_ONE_TIME_CODE', pageId: 'kod', code: '123456' }, { frameId: 5 });
      await tabs.fillLogin('deniz@ornek.com', 'gizli');
      expect(sendMessage).toHaveBeenLastCalledWith(7, expect.objectContaining({ pageId: 'giris' }), { frameId: 6 });
    });

    it('cevap vermeyen çerçeve beklenmez; webNavigation yoksa sadece üst sayfa', async () => {
      sendMessage.mockImplementation((_tabId: number, _request: unknown, options: { frameId: number }) =>
        options.frameId === 6 ? new Promise(() => {}) : Promise.resolve(frameInfo[options.frameId]),
      );
      const tabs = new ChromeBrowserTabService();
      const started = Date.now();
      expect(await tabs.activeTab()).toMatchObject({ url: APPLE_TOP.url, username: undefined });
      expect(Date.now() - started).toBeLessThan(2000);

      vi.stubGlobal('chrome', { tabs: { query: vi.fn().mockResolvedValue([{ id: 7, url: APPLE_TOP.url }]), sendMessage } });
      sendMessage.mockClear();
      expect(await new ChromeBrowserTabService().activeTab()).toMatchObject({ url: APPLE_TOP.url });
      expect(askedFrames()).toEqual([0]);
    });
  });
});
