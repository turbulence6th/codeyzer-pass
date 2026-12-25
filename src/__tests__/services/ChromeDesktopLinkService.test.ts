import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import { UserError } from '../../core/errors';
import { ChromeDesktopLinkService } from '../../services/desktopLink/ChromeDesktopLinkService';
import { LinkError } from '../../services/desktopLink/DesktopLinkService';
import { isExtensionRequest } from '../../services/desktopLink/protocol';

/** Vitest 5'te vi.fn()'in tipi her işleve atanamıyor; testlerde serbest tipli taklit. */
type AnyMock = Mock<(...args: any[]) => any>;

const KEY = 'codeyzer.eklenti.istemci';
/** answer'ın döndürdüğü hata cevabı (masaüstünün errorReply'ı); yoksa dönen değer sonuçtur. */
const FAILURE = Symbol('hata');
const UNKNOWN = { [FAILURE]: { error: 'Geçersiz istek.', key: 'Geçersiz istek.', code: 'gecersiz' } };

/** Köprü programı gibi davranan sahte bağlantı: her isteğe hemen cevap verir (answer: isteğe göre sonuç). */
function fakeChrome(
  storage: Record<string, unknown>,
  answer: (request: { type: string }) => unknown = (request) => (request.type === 'site-hesaplari' ? [] : { unlocked: true }),
) {
  const posted: Array<{ id: number; client: { id: string; key: string; name: string }; request: unknown }> = [];
  const ports: Array<{ disconnect: AnyMock }> = [];
  const connectNative = vi.fn(() => {
    const listeners: Array<(message: unknown) => void> = [];
    const port = {
      onMessage: { addListener: (listener: (message: unknown) => void) => listeners.push(listener) },
      onDisconnect: { addListener: vi.fn() },
      postMessage: (message: (typeof posted)[number]) => {
        posted.push(message);
        const reply = answer(message.request as { type: string }) as { [FAILURE]?: object } | undefined;
        const framed = reply?.[FAILURE] ? { id: message.id, ...reply[FAILURE] } : { id: message.id, result: reply };
        queueMicrotask(() => listeners.forEach((listener) => listener(framed)));
      },
      disconnect: vi.fn(),
    };
    ports.push(port);
    return port;
  });
  vi.stubGlobal('chrome', {
    runtime: { connectNative, lastError: undefined },
    storage: {
      local: {
        get: vi.fn(async (key: string) => (key in storage ? { [key]: storage[key] } : {})),
        set: vi.fn(async (items: Record<string, unknown>) => Object.assign(storage, items)),
      },
    },
  });
  return { posted, ports, connectNative };
}

/** Node 25'in kendi localStorage'ı (dosyasız) happy-dom'unkini gölgeliyor; testte basit bir depo yeter. */
function fakeLocalStorage(): Storage {
  const items = new Map<string, string>();
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, String(value)),
    removeItem: (key) => void items.delete(key),
    clear: () => items.clear(),
    key: (index) => Array.from(items.keys())[index] ?? null,
    get length() {
      return items.size;
    },
  };
}

describe('ChromeDesktopLinkService: istemci kimliği ve bağlantı', () => {
  let localStorage: Storage;

  beforeEach(() => {
    localStorage = fakeLocalStorage();
    vi.stubGlobal('localStorage', localStorage);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('önceki sürümün localStorage\'daki kimliği chrome.storage\'a taşınır: Mac\'teki onay boşa gitmez', async () => {
    localStorage.setItem(KEY, JSON.stringify({ id: 'eski-kimlik', key: 'eski-anahtar' }));
    const storage: Record<string, unknown> = {};
    const { posted } = fakeChrome(storage);

    expect(await new ChromeDesktopLinkService().status()).toMatchObject({ connected: true, paired: true, unlocked: true });
    expect(posted[0].client).toMatchObject({ id: 'eski-kimlik', key: 'eski-anahtar' });
    expect(storage[KEY]).toEqual({ id: 'eski-kimlik', key: 'eski-anahtar' });
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('kimlik yoksa açılır pencere yenisini üretir ve saklar', async () => {
    const storage: Record<string, unknown> = {};
    const { posted } = fakeChrome(storage);
    await new ChromeDesktopLinkService().status();
    const stored = storage[KEY] as { id: string; key: string };
    expect(stored.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(stored.key).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(posted[0].client).toMatchObject(stored);
  });

  it('aynı anda açılan iki sayfa (karşılama sekmesi ve açılır pencere) tek kimlik üretir: eşleştirme kodu aynı', async () => {
    const storage: Record<string, unknown> = {};
    fakeChrome(storage);
    // Sayfalar arası kilit tarayıcının Web Locks'u (happy-dom'da yok): sırayla çalıştıran taklit
    let chain: Promise<unknown> = Promise.resolve();
    const request = vi.fn((_name: string, callback: () => Promise<unknown>) => (chain = chain.then(callback)));
    Object.defineProperty(navigator, 'locks', { value: { request }, configurable: true });
    try {
      const [birinci, ikinci] = await Promise.all([new ChromeDesktopLinkService().pairingCode(), new ChromeDesktopLinkService().pairingCode()]);
      expect(birinci).toBe(ikinci);
      expect(await new ChromeDesktopLinkService().pairingCode()).toBe(birinci);
      expect(request).toHaveBeenCalledWith(KEY, expect.any(Function));
    } finally {
      delete (navigator as { locks?: unknown }).locks;
    }
  });

  it('arka plan çalışanı kimlik üretmez: kimlik yoksa eşleştirilmemiş sayılır ve bağlanmaz', async () => {
    const storage: Record<string, unknown> = {};
    const { connectNative } = fakeChrome(storage);
    const link = new ChromeDesktopLinkService({ createClient: false });
    expect(await link.status()).toEqual({ connected: true, paired: false, unlocked: false });
    expect(connectNative).not.toHaveBeenCalled();
    expect(storage[KEY]).toBeUndefined();

    // Açılır pencere kimliği yazınca arka plan da onu kullanır
    storage[KEY] = { id: 'ortak', key: 'anahtar' };
    expect(await link.status()).toMatchObject({ paired: true });
  });

  it("sitenin hesapları sorulurken masaüstüne yalnız sayfanın kökeni gider: 2 KB'ı geçen giriş adresi isteği geçersiz kılmaz", async () => {
    const { posted } = fakeChrome({ [KEY]: { id: 'ortak', key: 'anahtar' } });
    const link = new ChromeDesktopLinkService({ createClient: false });
    // Microsoft, Okta, SAML girişleri: sorgu dizesi kolayca 2 KB'ı geçer, içinde belirteçler de olur
    await link.siteAccounts(`https://login.microsoftonline.com/common/oauth2/v2.0/authorize?client_id=x&state=${'a'.repeat(3000)}#kod`);
    await link.siteAccounts('http://deniz:gizli@127.0.0.1:4400/giris?x=1');
    await link.siteAccounts('about:blank');
    expect(posted.map((message) => message.request)).toEqual([
      { type: 'site-hesaplari', url: 'https://login.microsoftonline.com', bagli: true },
      { type: 'site-hesaplari', url: 'http://127.0.0.1:4400', bagli: true },
      { type: 'site-hesaplari', url: '', bagli: true },
    ]);
    expect(posted.every((message) => isExtensionRequest(message.request))).toBe(true);
  });

  it('sitenin hesaplarında tek gelen simge sitenin hesaplarına dağıtılır, bağlı sitenin hesabına değil; simgesiz istenince simge istenmez (inceleme bulgusu C11)', async () => {
    const simge = 'data:image/png;base64,QUFB';
    const hesaplar = [
      { id: 'a', title: 'GitHub', username: 'deniz', icon: simge },
      { id: 'b', title: 'GitHub iş', username: 'deniz-is' },
      // Bağlı sitenin hesabı (6.15) kendi simgesiyle gelir; simgesi yoksa sayfanın sitesininkini almaz
      { id: 'c', title: 'Başka', username: 'deniz', linkedSite: 'baska.com' },
    ];
    const { posted } = fakeChrome({ [KEY]: { id: 'ortak', key: 'anahtar' } }, (request) => (request.type === 'site-hesaplari' ? hesaplar : {}));
    const link = new ChromeDesktopLinkService({ createClient: false });
    expect((await link.siteAccounts('https://github.com/login')).map((account) => account.icon)).toEqual([simge, simge, undefined]);
    await link.siteAccounts('https://github.com/login', { icons: false });
    expect(posted.map((message) => message.request)).toEqual([
      { type: 'site-hesaplari', url: 'https://github.com', bagli: true },
      { type: 'site-hesaplari', url: 'https://github.com', simgesiz: true, bagli: true },
    ]);
    expect(posted.every((message) => isExtensionRequest(message.request))).toBe(true);
  });

  it('kaydetme önerisinin kararı, "Güncelle" ve "Geri al" sözleşmeye uyar; önceki sürüm masaüstü bilmiyorsa karar ve geri alma yok (inceleme bulgusu H16)', async () => {
    const login = { url: 'https://github.com', kind: 'giris', username: 'deniz', password: 'gizli', trusted: true } as const;
    let known = true;
    const { posted } = fakeChrome({ [KEY]: { id: 'ortak', key: 'anahtar' } }, (request) => {
      if (!known) return UNKNOWN;
      if (request.type === 'kaydetme-karari') return { state: 'guncelle', accountId: 'gh', title: 'GitHub', username: 'deniz' };
      if (request.type === 'parola-guncelle') return { updated: true, id: 'gh', undoMs: 300_000 };
      return request.type === 'geri-al' ? 'undone' : {};
    });
    const link = new ChromeDesktopLinkService({ createClient: false });
    expect(await link.saveDecision(login)).toEqual({ state: 'guncelle', accountId: 'gh', title: 'GitHub', username: 'deniz' });
    expect(await link.updatePassword('gh', login)).toEqual({ updated: true, id: 'gh', undoMs: 300_000 });
    expect(await link.undoUpdate('gh')).toBe('undone');
    expect(posted.map((message) => message.request)).toEqual([
      { type: 'kaydetme-karari', login },
      { type: 'parola-guncelle', accountId: 'gh', login },
      { type: 'geri-al', accountId: 'gh' },
    ]);
    expect(posted.every((message) => isExtensionRequest(message.request))).toBe(true);

    known = false;
    expect(await link.saveDecision(login)).toBeUndefined();
    expect(await link.undoUpdate('gh')).toBeUndefined();
    await expect(link.updatePassword('gh', login)).rejects.toMatchObject({ code: 'gecersiz' });
  });

  it('bağlantı boşta kalınca kapanır, yeni istekte yeniden kurulur', async () => {
    vi.useFakeTimers();
    const { ports, connectNative } = fakeChrome({ [KEY]: { id: 'ortak', key: 'anahtar' } });
    const link = new ChromeDesktopLinkService({ createClient: false });
    await link.status();
    expect(ports[0].disconnect).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(ports[0].disconnect).toHaveBeenCalled();
    await link.status();
    expect(connectNative).toHaveBeenCalledTimes(2);
  });

  it('masaüstü cevap vermezse ya da bağlantı koparsa Türkçe ileti; Chrome\'un iletisi sebepte kalır (inceleme bulgusu A7)', async () => {
    vi.useFakeTimers();
    const { connectNative } = fakeChrome({ [KEY]: { id: 'ortak', key: 'anahtar' } }, () => undefined);
    // Cevapsız köprü: istek bekler
    const portOf = () => connectNative.mock.results.at(-1)?.value as { onMessage: unknown; onDisconnect: { addListener: AnyMock } };
    connectNative.mockImplementation(() => ({
      onMessage: { addListener: vi.fn() },
      onDisconnect: { addListener: vi.fn() },
      postMessage: vi.fn(),
      disconnect: vi.fn(),
    }));
    const link = new ChromeDesktopLinkService({ createClient: false });

    const late = link.unlock().catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    const timeout = await late;
    expect(timeout).toBeInstanceOf(UserError);
    expect(timeout).not.toBeInstanceOf(LinkError);
    expect(timeout).toMatchObject({ message: 'Masaüstü uygulaması cevap vermedi.' });

    const lost = link.pair().catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(0);
    (globalThis.chrome.runtime as { lastError?: { message: string } }).lastError = { message: 'Native host has exited.' };
    for (const [listener] of portOf().onDisconnect.addListener.mock.calls) (listener as () => void)();
    const closed = await lost;
    expect(closed).toBeInstanceOf(UserError);
    // Masaüstü kapalı sayılır (eklentinin kodsuz hatası): LinkError değil
    expect(closed).not.toBeInstanceOf(LinkError);
    expect(closed).toMatchObject({ message: 'Masaüstü uygulamasına ulaşılamadı.', cause: 'Native host has exited.' });
  });
});
