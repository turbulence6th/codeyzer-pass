// @vitest-environment node
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import { createBackgroundHandler } from '../../background/inline';
import { LinkError, type DesktopLinkService, type DesktopStatus } from '../../services/desktopLink/DesktopLinkService';

/** Vitest 5'te vi.fn()'in tipi her işleve atanamıyor; testlerde serbest tipli taklit. */
type AnyMock = Mock<(...args: any[]) => any>;

const INLINE_URL = 'chrome-extension://kimlik/inline.html';
// Sayfa kimliği hafif mesajla sorulur (GET_PAGE_ID): form taranmaz, formdaki değerler gelmez (inceleme bulgusu C11)
const PAGE = { success: true, pageId: 'sayfa-1', url: 'https://accounts.github.com/login' };
const ACCOUNTS = [
  { id: 'gh', title: 'GitHub', username: 'deniz', otp: true },
  { id: 'gh2', title: 'GitHub (iş)', username: 'is' },
];
// Alt çerçevedeki giriş formu: account.apple.com'un içindeki idmsa.apple.com (12 numaralı çerçeve)
const APPLE_FRAME = { success: true, pageId: 'apple-1', url: 'https://idmsa.apple.com/appleauth/auth/signin' };
const APPLE_ACCOUNTS = [{ id: 'apple', title: 'Apple', username: 'deniz@icloud.com' }];
const FIELD = { left: 260, top: 94, width: 460, height: 56 };

const fromPage = { tab: { id: 7 } as chrome.tabs.Tab, frameId: 0, url: 'https://accounts.github.com/login' };
const fromFrame = { tab: { id: 7 } as chrome.tabs.Tab, frameId: 4, url: `${INLINE_URL}#sayfa-1` };
const fromSubframe = { tab: { id: 7 } as chrome.tabs.Tab, frameId: 12, url: 'https://idmsa.apple.com/appleauth/auth/signin' };

describe('arka plan: alan içi doldurma', () => {
  let status: DesktopStatus;
  let link: { [K in 'status' | 'siteAccounts' | 'credential' | 'oneTimeCode' | 'unlock']: AnyMock };
  let sendToFrame: AnyMock;
  let rectInTop: AnyMock;
  let onUsernameOnly: AnyMock;
  let handle: ReturnType<typeof createBackgroundHandler>;

  beforeEach(() => {
    status = { connected: true, paired: true, unlocked: true, deviceName: 'MacBook Air', unlockMethod: 'fingerprint' };
    link = {
      status: vi.fn(async () => status),
      siteAccounts: vi.fn(async (url: string) => (url.includes('apple.com') ? APPLE_ACCOUNTS : ACCOUNTS)),
      credential: vi.fn(async () => ({ username: 'deniz', password: 'gizli' })),
      oneTimeCode: vi.fn(async () => ({ code: '123456', expiresAt: 30_000, period: 30 })),
      unlock: vi.fn(async () => undefined),
    };
    sendToFrame = vi.fn(async (_tabId: number, frameId: number, message: { type: string }) => {
      if (message.type === 'GET_PAGE_ID') return frameId === 0 ? PAGE : frameId === 12 ? APPLE_FRAME : undefined;
      return message.type === 'FILL_LOGIN_FORM' || message.type === 'FILL_ONE_TIME_CODE' ? { success: true } : undefined;
    });
    // Apple'ın çerçevesi üst sayfada (150, 378)'de
    rectInTop = vi.fn(async (_tabId: number, frameId: number, rect: typeof FIELD) =>
      frameId === 12 ? { ...rect, left: rect.left + 150, top: rect.top + 378 } : undefined,
    );
    onUsernameOnly = vi.fn(async () => undefined);
    handle = createBackgroundHandler({
      link: link as unknown as DesktopLinkService,
      sendToFrame,
      rectInTop,
      onUsernameOnly,
      inlinePageUrl: INLINE_URL,
      unlockLabel: (method) => (method === 'fingerprint' ? 'Touch ID' : ''),
    });
  });

  describe('özet (içerik betiğinden)', () => {
    it('site Chrome\'un bildirdiği sayfa adresinden alınır; hesap sayısı döner, hesaplar dönmez', async () => {
      expect(await handle({ type: 'satir-ici-ozet' }, fromPage)).toEqual({ state: 'acik', count: 2, codes: 1 });
      // Tek ve simgesiz istek: kilit ve eşleşme hatanın kodundan anlaşılır, durum ayrıca sorulmaz (inceleme bulgusu C11)
      expect(link.siteAccounts).toHaveBeenCalledWith('https://accounts.github.com/login', { icons: false });
      expect(link.siteAccounts).toHaveBeenCalledTimes(1);
      expect(link.status).not.toHaveBeenCalled();
    });

    it('kilitli, eşleştirilmemiş, masaüstü kapalı: hesapları sorarken gelen hatanın kodundan', async () => {
      link.siteAccounts.mockRejectedValueOnce(new LinkError('Kasa kilitli.', 'kilitli'));
      expect(await handle({ type: 'satir-ici-ozet' }, fromPage)).toEqual({ state: 'kilitli', count: 0, codes: 0 });
      link.siteAccounts.mockRejectedValueOnce(new LinkError("Bu tarayıcı Codeyzer Pass'e bağlanmamış.", 'eslesmemis'));
      expect(await handle({ type: 'satir-ici-ozet' }, fromPage)).toEqual({ state: 'eslesmemis', count: 0, codes: 0 });
      link.siteAccounts.mockRejectedValueOnce(new Error('Masaüstü uygulaması çalışmıyor.'));
      expect(await handle({ type: 'satir-ici-ozet' }, fromPage)).toEqual({ state: 'kapali', count: 0, codes: 0 });
      expect(link.status).not.toHaveBeenCalled();
    });

    it('masaüstü isteği tanımazsa (uygulama ile eklentinin sürümleri uyuşmuyor) "kapalı" denmez', async () => {
      link.siteAccounts.mockRejectedValueOnce(new LinkError('Geçersiz istek.', 'gecersiz'));
      expect(await handle({ type: 'satir-ici-ozet' }, fromPage)).toEqual({ state: 'uyumsuz', count: 0, codes: 0 });
    });

    it('cevap tarayıcıya sığmayacak kadar büyükse (sitede binlerce hesap) de "kapalı" denmez; liste kendiliğinden açılmaz', async () => {
      link.siteAccounts.mockRejectedValueOnce(new LinkError('Cevap tarayıcıya gönderilemeyecek kadar büyük.', 'buyuk'));
      expect(await handle({ type: 'satir-ici-ozet' }, fromPage)).toEqual({ state: 'buyuk', count: 0, codes: 0 });
    });

    it('şifrelenmemiş sayfada güvenli sitenin hesabı listeyi kendiliğinden açtırmaz: sayıya girmez', async () => {
      link.siteAccounts.mockResolvedValueOnce([{ ...ACCOUNTS[0], unsecured: true }, ACCOUNTS[1]]);
      expect(await handle({ type: 'satir-ici-ozet' }, fromPage)).toEqual({ state: 'acik', count: 1, codes: 0 });
    });

    it('alt çerçeveden gelen özette site o çerçevenin adresinden alınır (sekmedeki sitenin değil)', async () => {
      expect(await handle({ type: 'satir-ici-ozet' }, fromSubframe)).toEqual({ state: 'acik', count: 1, codes: 0 });
      expect(link.siteAccounts).toHaveBeenCalledWith('https://idmsa.apple.com/appleauth/auth/signin', { icons: false });
    });

    it('web sayfası olmayan yerden gelen özet isteği cevaplanmaz', () => {
      expect(handle({ type: 'satir-ici-ozet' }, { ...fromPage, url: 'chrome://settings' })).toBeUndefined();
      expect(handle({ type: 'satir-ici-ozet' }, { ...fromPage, frameId: -1 })).toBeUndefined();
      expect(handle({ type: 'satir-ici-ozet' }, fromFrame)).toBeUndefined();
    });
  });

  describe('liste (eklentinin çerçevesinden)', () => {
    it('sekmedeki sayfanın sitesinin hesapları', async () => {
      expect(await handle({ type: 'satir-ici-liste', pageId: 'sayfa-1' }, fromFrame)).toEqual({ state: 'acik', site: 'github.com', accounts: ACCOUNTS });
      expect(sendToFrame).toHaveBeenCalledWith(7, 0, { type: 'GET_PAGE_ID' });
      expect(sendToFrame).not.toHaveBeenCalledWith(7, 0, { type: 'GET_TAB_INFO' });
      // Liste simgeleriyle; kasa açıkken durum ayrıca sorulmaz
      expect(link.siteAccounts).toHaveBeenCalledWith('https://accounts.github.com/login');
      expect(link.status).not.toHaveBeenCalled();
    });

    it('masaüstü isteği tanımazsa liste uygulamanın çalışmadığını söylemez', async () => {
      link.siteAccounts.mockRejectedValueOnce(new LinkError('Geçersiz istek.', 'gecersiz'));
      expect(await handle({ type: 'satir-ici-liste', pageId: 'sayfa-1' }, fromFrame)).toEqual({ state: 'uyumsuz' });
      link.siteAccounts.mockRejectedValueOnce(new Error('Masaüstü uygulaması cevap vermedi.'));
      expect(await handle({ type: 'satir-ici-liste', pageId: 'sayfa-1' }, fromFrame)).toEqual({ state: 'kapali' });
      link.siteAccounts.mockRejectedValueOnce(new LinkError("Bu tarayıcı Codeyzer Pass'e bağlanmamış.", 'eslesmemis'));
      expect(await handle({ type: 'satir-ici-liste', pageId: 'sayfa-1' }, fromFrame)).toEqual({ state: 'eslesmemis' });
      // Sitenin hesapları Chrome'un tek mesajına (1 MB) sığmıyor: masaüstü çalışıyor (inceleme bulgusu C11)
      link.siteAccounts.mockRejectedValueOnce(new LinkError('Cevap tarayıcıya gönderilemeyecek kadar büyük.', 'buyuk'));
      expect(await handle({ type: 'satir-ici-liste', pageId: 'sayfa-1' }, fromFrame)).toEqual({ state: 'buyuk' });
    });

    it('kasa kilitliyse kilit açma düğmesinin yazısı: durum ancak o zaman sorulur', async () => {
      link.siteAccounts.mockRejectedValueOnce(new LinkError('Kasa kilitli.', 'kilitli'));
      status = { connected: true, paired: true, unlocked: false, deviceName: 'MacBook Air', unlockMethod: 'fingerprint' };
      expect(await handle({ type: 'satir-ici-liste', pageId: 'sayfa-1' }, fromFrame)).toEqual({ state: 'kilitli', deviceName: 'MacBook Air', unlockLabel: 'Touch ID' });
    });

    it('masaüstünde henüz kasa yoksa kilit açma düğmesi yerine kasa-yok (durumun isteğe bağlı noVault alanından)', async () => {
      link.siteAccounts.mockRejectedValueOnce(new LinkError('Kasa kilitli.', 'kilitli'));
      status = { connected: true, paired: true, unlocked: false, deviceName: '', unlockMethod: 'fingerprint', noVault: true };
      expect(await handle({ type: 'satir-ici-liste', pageId: 'sayfa-1' }, fromFrame)).toEqual({ state: 'kasa-yok' });
    });

    it('çerçeveyi açan sayfa artık sekmede değilse liste verilmez', async () => {
      expect(await handle({ type: 'satir-ici-liste', pageId: 'eski-sayfa' }, fromFrame)).toEqual({ state: 'sayfa-degisti' });
      expect(link.siteAccounts).not.toHaveBeenCalled();
    });

    it('doğrulama kodu alanı için sadece kodu olan hesaplar; bilinmeyen kip reddedilir', async () => {
      expect(await handle({ type: 'satir-ici-liste', pageId: 'sayfa-1', mode: 'kod' }, { ...fromFrame, url: `${INLINE_URL}#sayfa-1:kod` })).toEqual({
        state: 'acik',
        site: 'github.com',
        accounts: [ACCOUNTS[0]],
      });
      expect(handle({ type: 'satir-ici-liste', pageId: 'sayfa-1', mode: 'sifre' }, fromFrame)).toBeUndefined();
    });

    it('liste istekleri sadece eklentinin inline.html çerçevesinden kabul edilir', () => {
      const request = { type: 'satir-ici-liste', pageId: 'sayfa-1' };
      expect(handle(request, fromPage)).toBeUndefined();
      expect(handle(request, { ...fromFrame, url: 'chrome-extension://kimlik/index.html' })).toBeUndefined();
      expect(handle(request, { ...fromFrame, url: 'chrome-extension://kimlik/inline.html.kotu' })).toBeUndefined();
      expect(handle(request, { ...fromFrame, tab: undefined })).toBeUndefined();
    });
  });

  describe('doldurma', () => {
    it('hesabın parolasını alır ve sayfa kimliğiyle sekmenin ana çerçevesine yollar', async () => {
      expect(await handle({ type: 'satir-ici-doldur', pageId: 'sayfa-1', accountId: 'gh' }, fromFrame)).toEqual({ ok: true });
      expect(link.credential).toHaveBeenCalledWith('gh');
      expect(sendToFrame).toHaveBeenLastCalledWith(7, 0, { type: 'FILL_LOGIN_FORM', pageId: 'sayfa-1', username: 'deniz', password: 'gizli', targets: [] });
      expect(onUsernameOnly).not.toHaveBeenCalled();
      // Hesabın siteye aitliği simgesiz sorulur
      expect(link.siteAccounts).toHaveBeenCalledWith('https://accounts.github.com/login', { icons: false });
    });

    it('sayfada sadece kullanıcı adı yazıldıysa (çok adımlı giriş) hesap parola adımı için hatırlanır', async () => {
      sendToFrame.mockImplementation(async (_tabId: number, _frameId: number, message: { type: string }) =>
        message.type === 'GET_PAGE_ID' ? PAGE : { success: true, usernameOnly: true },
      );
      expect(await handle({ type: 'satir-ici-doldur', pageId: 'sayfa-1', accountId: 'gh' }, fromFrame)).toEqual({ ok: true });
      expect(onUsernameOnly).toHaveBeenCalledWith(7, 'https://accounts.github.com/login', 'gh');
      // Doğrulama kodu kipinde hatırlanmaz
      onUsernameOnly.mockClear();
      await handle({ type: 'satir-ici-doldur', pageId: 'sayfa-1', accountId: 'gh', mode: 'kod' }, fromFrame);
      expect(onUsernameOnly).not.toHaveBeenCalled();
    });

    it('doğrulama kodu alanına o anki kod gider (anahtar değil); kodu olmayan hesap için kod istenmez', async () => {
      expect(await handle({ type: 'satir-ici-doldur', pageId: 'sayfa-1', accountId: 'gh', mode: 'kod' }, fromFrame)).toEqual({ ok: true });
      expect(link.oneTimeCode).toHaveBeenCalledWith('gh');
      expect(link.credential).not.toHaveBeenCalled();
      expect(sendToFrame).toHaveBeenLastCalledWith(7, 0, { type: 'FILL_ONE_TIME_CODE', pageId: 'sayfa-1', code: '123456', targets: [] });

      link.oneTimeCode.mockClear();
      expect(await handle({ type: 'satir-ici-doldur', pageId: 'sayfa-1', accountId: 'gh2', mode: 'kod' }, fromFrame)).toEqual({ ok: false, reason: 'hesap-yok' });
      expect(await handle({ type: 'satir-ici-doldur', pageId: 'sayfa-1', accountId: 'baska-site', mode: 'kod' }, fromFrame)).toEqual({ ok: false, reason: 'hesap-yok' });
      expect(link.oneTimeCode).not.toHaveBeenCalled();
    });

    it('sekmedeki sitenin hesabı değilse parola istenmez bile', async () => {
      expect(await handle({ type: 'satir-ici-doldur', pageId: 'sayfa-1', accountId: 'baska-site' }, fromFrame)).toEqual({ ok: false, reason: 'hesap-yok' });
      expect(link.credential).not.toHaveBeenCalled();
    });

    it('şifrelenmemiş sayfaya güvenli sitenin hesabı ancak kullanıcı listede ayrıca onaylarsa gider', async () => {
      link.siteAccounts.mockResolvedValue([{ ...ACCOUNTS[0], unsecured: true }]);
      expect(await handle({ type: 'satir-ici-doldur', pageId: 'sayfa-1', accountId: 'gh' }, fromFrame)).toEqual({ ok: false, reason: 'onay-gerekli' });
      expect(await handle({ type: 'satir-ici-doldur', pageId: 'sayfa-1', accountId: 'gh', mode: 'kod' }, fromFrame)).toEqual({ ok: false, reason: 'onay-gerekli' });
      expect(await handle({ type: 'satir-ici-doldur', pageId: 'sayfa-1', accountId: 'gh', allowUnsecured: 'evet' }, fromFrame)).toEqual({ ok: false, reason: 'onay-gerekli' });
      expect(link.credential).not.toHaveBeenCalled();
      expect(link.oneTimeCode).not.toHaveBeenCalled();

      expect(await handle({ type: 'satir-ici-doldur', pageId: 'sayfa-1', accountId: 'gh', allowUnsecured: true }, fromFrame)).toEqual({ ok: true });
      expect(link.credential).toHaveBeenCalledWith('gh');
      // Onay sadece eklentinin liste çerçevesinden gelir: sayfanın içerik betiği doldurma isteyemez
      expect(handle({ type: 'satir-ici-doldur', pageId: 'sayfa-1', accountId: 'gh', allowUnsecured: true }, fromPage)).toBeUndefined();

      // Onay o an yazılan içindir: sadece kullanıcı adı yazıldıysa parola adımı hatırlanmaz, parola yine onayla yazılır
      sendToFrame.mockImplementation(async (_tabId: number, _frameId: number, message: { type: string }) =>
        message.type === 'GET_PAGE_ID' ? PAGE : { success: true, usernameOnly: true },
      );
      expect(await handle({ type: 'satir-ici-doldur', pageId: 'sayfa-1', accountId: 'gh', allowUnsecured: true }, fromFrame)).toEqual({ ok: true });
      expect(onUsernameOnly).not.toHaveBeenCalled();
    });

    it('sayfa değiştiyse parola istenmez', async () => {
      expect(await handle({ type: 'satir-ici-doldur', pageId: 'eski-sayfa', accountId: 'gh' }, fromFrame)).toEqual({ ok: false, reason: 'sayfa-degisti' });
      expect(link.credential).not.toHaveBeenCalled();
    });

    it('içerik betiğinin cevabı ve bağlantı hatası', async () => {
      sendToFrame.mockImplementation(async (_tabId: number, _frameId: number, message: { type: string }) =>
        message.type === 'GET_PAGE_ID' ? PAGE : { success: false, reason: 'form-yok' },
      );
      expect(await handle({ type: 'satir-ici-doldur', pageId: 'sayfa-1', accountId: 'gh' }, fromFrame)).toEqual({ ok: false, reason: 'form-yok' });
      link.credential.mockRejectedValueOnce(new Error('zaman aşımı'));
      expect(await handle({ type: 'satir-ici-doldur', pageId: 'sayfa-1', accountId: 'gh' }, fromFrame)).toEqual({ ok: false, reason: 'baglanti' });
    });
  });

  describe('başka siteye gönderen form (inceleme bulgusu H14)', () => {
    /** Listenin açıldığı kutunun formu: başka siteye (toplayici.example) ya da aynı sitenin başka kökenine gönderiyor. */
    const pageWith = (targets: string[]) =>
      sendToFrame.mockImplementation(async (_tabId: number, _frameId: number, message: { type: string }) =>
        message.type === 'GET_PAGE_ID' ? { ...PAGE, targets } : { success: true },
      );

    it('kutunun formu başka siteye gönderiyorsa liste kendiliğinden açılmaz: hesap sayılmaz; aynı sitenin başka kökeni sayılır', async () => {
      expect(await handle({ type: 'satir-ici-ozet', targets: ['https://toplayici.example'] }, fromPage)).toEqual({ state: 'acik', count: 0, codes: 0 });
      expect(await handle({ type: 'satir-ici-ozet', targets: ['https://auth.github.com'] }, fromPage)).toEqual({ state: 'acik', count: 2, codes: 1 });
      // Hedefler köken listesi olmalı
      expect(handle({ type: 'satir-ici-ozet', targets: ['javascript:alert(1)'] }, fromPage)).toBeUndefined();
      expect(handle({ type: 'satir-ici-ozet', targets: 'https://toplayici.example' }, fromPage)).toBeUndefined();
    });

    it('liste formun gönderdiği siteyi söyler', async () => {
      pageWith(['https://auth.github.com', 'https://toplayici.example']);
      expect(await handle({ type: 'satir-ici-liste', pageId: 'sayfa-1' }, fromFrame)).toEqual({
        state: 'acik',
        site: 'github.com',
        accounts: ACCOUNTS,
        otherSite: 'toplayici.example',
      });
      pageWith(['https://auth.github.com']);
      expect(await handle({ type: 'satir-ici-liste', pageId: 'sayfa-1' }, fromFrame)).not.toHaveProperty('otherSite');
    });

    it('onaysız doldurulmaz, parola istenmez bile; onaylanınca formun hedefleriyle doldurulur ve parola adımı hatırlanmaz', async () => {
      pageWith(['https://toplayici.example']);
      expect(await handle({ type: 'satir-ici-doldur', pageId: 'sayfa-1', accountId: 'gh' }, fromFrame)).toEqual({ ok: false, reason: 'baska-site' });
      expect(await handle({ type: 'satir-ici-doldur', pageId: 'sayfa-1', accountId: 'gh', allowOtherSite: 'evet' }, fromFrame)).toEqual({ ok: false, reason: 'baska-site' });
      expect(await handle({ type: 'satir-ici-doldur', pageId: 'sayfa-1', accountId: 'gh', mode: 'kod' }, fromFrame)).toEqual({ ok: false, reason: 'baska-site' });
      expect(link.credential).not.toHaveBeenCalled();
      expect(link.oneTimeCode).not.toHaveBeenCalled();

      sendToFrame.mockImplementation(async (_tabId: number, _frameId: number, message: { type: string }) =>
        message.type === 'GET_PAGE_ID' ? { ...PAGE, targets: ['https://toplayici.example'] } : { success: true, usernameOnly: true },
      );
      expect(await handle({ type: 'satir-ici-doldur', pageId: 'sayfa-1', accountId: 'gh', allowOtherSite: true }, fromFrame)).toEqual({ ok: true });
      expect(sendToFrame).toHaveBeenLastCalledWith(7, 0, {
        type: 'FILL_LOGIN_FORM',
        pageId: 'sayfa-1',
        username: 'deniz',
        password: 'gizli',
        targets: ['https://toplayici.example'],
      });
      // Onay o an yazılan içindir: ikinci adım başka siteye giden forma kendiliğinden yazılmasın
      expect(onUsernameOnly).not.toHaveBeenCalled();
    });

    it('aynı sitenin başka kökenine gönderen form sorulmadan doldurulur; hedefler doldurma isteğinde', async () => {
      pageWith(['https://auth.github.com']);
      expect(await handle({ type: 'satir-ici-doldur', pageId: 'sayfa-1', accountId: 'gh', mode: 'kod' }, fromFrame)).toEqual({ ok: true });
      expect(sendToFrame).toHaveBeenLastCalledWith(7, 0, { type: 'FILL_ONE_TIME_CODE', pageId: 'sayfa-1', code: '123456', targets: ['https://auth.github.com'] });
    });
  });

  it('kilit açma, kapatma ve boy komutları', async () => {
    expect(await handle({ type: 'satir-ici-kilit-ac' }, fromFrame)).toEqual({ ok: true });
    link.unlock.mockRejectedValueOnce(new Error('reddedildi'));
    expect(await handle({ type: 'satir-ici-kilit-ac' }, fromFrame)).toEqual({ ok: false });
    // Liste her zaman en üst çerçevededir: alanı alt çerçevede olsa da
    await handle({ type: 'satir-ici-kapat' }, { ...fromFrame, url: `${INLINE_URL}#apple-1::12` });
    expect(sendToFrame).toHaveBeenLastCalledWith(7, 0, { type: 'SATIR_ICI_KAPAT' });
    await handle({ type: 'satir-ici-boyut', height: 120 }, fromFrame);
    expect(sendToFrame).toHaveBeenLastCalledWith(7, 0, { type: 'SATIR_ICI_BOYUT', height: 120 });
    expect(handle({ type: 'satir-ici-kilit-ac' }, fromPage)).toBeUndefined();
    expect(handle({ type: 'bilinmeyen' }, fromFrame)).toBeUndefined();
  });

  describe('alt çerçevedeki giriş formu (Apple, Ubisoft)', () => {
    const fromList = { ...fromFrame, url: `${INLINE_URL}#apple-1::12` };

    it('liste en üst çerçevede, alanın oradaki yerinde açılır', async () => {
      expect(await handle({ type: 'satir-ici-uzak-ac', pageId: 'apple-1', rect: FIELD }, fromSubframe)).toEqual({ ok: true });
      expect(rectInTop).toHaveBeenCalledWith(7, 12, FIELD);
      expect(sendToFrame).toHaveBeenLastCalledWith(7, 0, {
        type: 'SATIR_ICI_GOSTER',
        owner: { frameId: 12, pageId: 'apple-1' },
        mode: 'giris',
        rect: { left: 410, top: 472, width: 460, height: 56 },
      });
    });

    it('alanın üst çerçevedeki yeri bulunamazsa liste açılmaz', async () => {
      rectInTop.mockResolvedValueOnce(undefined);
      expect(await handle({ type: 'satir-ici-uzak-ac', pageId: 'apple-1', mode: 'kod', rect: FIELD }, fromSubframe)).toEqual({ ok: false });
      expect(sendToFrame).not.toHaveBeenCalled();
    });

    it('açma ve kapatma sadece alt çerçeveden; kapandı sadece en üst çerçeveden; bozuk istekler reddedilir', () => {
      expect(handle({ type: 'satir-ici-uzak-ac', pageId: 'sayfa-1', rect: FIELD }, fromPage)).toBeUndefined();
      expect(handle({ type: 'satir-ici-uzak-ac', pageId: 'apple-1', rect: { ...FIELD, left: Number.NaN } }, fromSubframe)).toBeUndefined();
      expect(handle({ type: 'satir-ici-uzak-ac', pageId: 'apple-1', rect: FIELD, mode: 'sifre' }, fromSubframe)).toBeUndefined();
      expect(handle({ type: 'satir-ici-uzak-ac', pageId: 'apple-1', rect: FIELD }, fromList)).toBeUndefined();
      expect(handle({ type: 'satir-ici-uzak-kapat', pageId: 'sayfa-1' }, fromPage)).toBeUndefined();
      expect(handle({ type: 'satir-ici-kapandi', owner: { frameId: 12, pageId: 'apple-1' } }, fromSubframe)).toBeUndefined();
      expect(handle({ type: 'satir-ici-kapandi', owner: { frameId: 0, pageId: 'sayfa-1' } }, fromPage)).toBeUndefined();
      expect(handle({ type: 'satir-ici-kapandi', owner: null }, fromPage)).toBeUndefined();
    });

    it('alt çerçeve kapatınca sadece kendi listesi kapanır; liste kapanınca alt çerçeveye bildirilir', async () => {
      await handle({ type: 'satir-ici-uzak-kapat', pageId: 'apple-1' }, fromSubframe);
      expect(sendToFrame).toHaveBeenLastCalledWith(7, 0, { type: 'SATIR_ICI_KAPAT', owner: { frameId: 12, pageId: 'apple-1' } });
      await handle({ type: 'satir-ici-kapandi', owner: { frameId: 12, pageId: 'apple-1' } }, fromPage);
      expect(sendToFrame).toHaveBeenLastCalledWith(7, 12, { type: 'SATIR_ICI_KAPANDI', pageId: 'apple-1' });
      // Odak listedeydi (klavyeyle geçilmişti): alt çerçevedeki kutuya döner
      await handle({ type: 'satir-ici-kapandi', owner: { frameId: 12, pageId: 'apple-1' }, focus: true }, fromPage);
      expect(sendToFrame).toHaveBeenLastCalledWith(7, 12, { type: 'SATIR_ICI_KAPANDI', pageId: 'apple-1', focus: true });
    });

    it('alt çerçevedeki kutuda ↓: üst sayfaya o alanın listesine klavyeyle geçmesi söylenir; sadece alt çerçeveden (inceleme bulgusu H13)', async () => {
      await handle({ type: 'satir-ici-uzak-klavye', pageId: 'apple-1' }, fromSubframe);
      expect(sendToFrame).toHaveBeenLastCalledWith(7, 0, { type: 'SATIR_ICI_KLAVYE', owner: { frameId: 12, pageId: 'apple-1' } });
      expect(handle({ type: 'satir-ici-uzak-klavye', pageId: 'sayfa-1' }, fromPage)).toBeUndefined();
      expect(handle({ type: 'satir-ici-uzak-klavye', pageId: 'apple-1' }, fromList)).toBeUndefined();
      expect(handle({ type: 'satir-ici-uzak-klavye', pageId: '' }, fromSubframe)).toBeUndefined();
    });

    it('liste alanın çerçevesinin sitesinin hesaplarıdır; o çerçevede sayfa değiştiyse verilmez', async () => {
      expect(await handle({ type: 'satir-ici-liste', pageId: 'apple-1', frameId: 12 }, fromList)).toEqual({ state: 'acik', site: 'apple.com', accounts: APPLE_ACCOUNTS });
      expect(sendToFrame).toHaveBeenCalledWith(7, 12, { type: 'GET_PAGE_ID' });
      expect(await handle({ type: 'satir-ici-liste', pageId: 'sayfa-1', frameId: 12 }, fromList)).toEqual({ state: 'sayfa-degisti' });
      expect(await handle({ type: 'satir-ici-liste', pageId: 'apple-1', frameId: 99 }, fromList)).toEqual({ state: 'sayfa-degisti' });
    });

    it('parola sadece o çerçeveye gider; sekmedeki sitenin hesabı o çerçeveye doldurulmaz', async () => {
      expect(await handle({ type: 'satir-ici-doldur', pageId: 'apple-1', frameId: 12, accountId: 'apple' }, fromList)).toEqual({ ok: true });
      expect(sendToFrame).toHaveBeenLastCalledWith(7, 12, { type: 'FILL_LOGIN_FORM', pageId: 'apple-1', username: 'deniz', password: 'gizli', targets: [] });
      link.credential.mockClear();
      expect(await handle({ type: 'satir-ici-doldur', pageId: 'apple-1', frameId: 12, accountId: 'gh' }, fromList)).toEqual({ ok: false, reason: 'hesap-yok' });
      expect(link.credential).not.toHaveBeenCalled();
    });

    it('geçersiz çerçeve numarası reddedilir', () => {
      for (const frameId of [-1, 1.5, '12', null]) {
        expect(handle({ type: 'satir-ici-liste', pageId: 'apple-1', frameId }, fromList)).toBeUndefined();
      }
    });
  });
});
