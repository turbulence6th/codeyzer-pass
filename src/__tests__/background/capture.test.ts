// @vitest-environment node
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import { createCaptureHandler, NEVER_KEY, PENDING_TTL_MS, USERNAME_TTL_MS, type KeyValueStore } from '../../background/capture';
import { LinkError, type DesktopLinkService, type DesktopStatus, type SiteAccount } from '../../services/desktopLink/DesktopLinkService';
import type { CapturedCredentials, SaveDecision } from '../../services/desktopLink/protocol';

/** Vitest 5'te vi.fn()'in tipi her işleve atanamıyor; testlerde serbest tipli taklit. */
type AnyMock = Mock<(...args: any[]) => any>;

const PROMPT_URL = 'chrome-extension://kimlik/kaydet.html';
const fromPage = { tab: { id: 7 } as chrome.tabs.Tab, frameId: 0, url: 'https://github.com/login' };
/** Arka planın açtırdığı öneri çerçevesi: kendi belgesi. */
const fromPrompt = { tab: { id: 7 } as chrome.tabs.Tab, frameId: 3, url: `${PROMPT_URL}#x`, documentId: 'belge-oneri' };
/** Sayfanın kendisinin gömdüğü kaydet.html (web_accessible_resources): başka belge. */
const fromPagesFrame = { tab: { id: 7 } as chrome.tabs.Tab, frameId: 9, url: PROMPT_URL, documentId: 'belge-sayfanin' };

function memoryStore(): KeyValueStore & { data: Map<string, unknown>; all(): Promise<Record<string, unknown>> } {
  const data = new Map<string, unknown>();
  return {
    data,
    get: async <T>(key: string) => data.get(key) as T | undefined,
    set: async (key, value) => void data.set(key, structuredClone(value)),
    remove: async (key) => void data.delete(key),
    all: async () => Object.fromEntries(data),
  };
}

describe('arka plan: kaydetme önerisi', () => {
  let status: DesktopStatus;
  let decision: SaveDecision | undefined;
  let accounts: SiteAccount[];
  let link: Record<'status' | 'saveDecision' | 'siteAccounts' | 'credential' | 'record' | 'save' | 'updatePassword' | 'undoUpdate' | 'unlock', AnyMock>;
  let session: ReturnType<typeof memoryStore>;
  let local: ReturnType<typeof memoryStore>;
  let clock: number;
  let icon: string | undefined;
  let scheduleShow: AnyMock;
  let scheduleCleanup: AnyMock;
  let sendToPage: AnyMock;
  let handle: ReturnType<typeof createCaptureHandler>;

  const capture = (captured: Record<string, unknown>, sender = fromPage) =>
    handle({ type: 'kaydetme-yakala', capture: { pageId: 'sayfa-1', ...captured } }, sender);
  /** Son önerinin işareti (arka plan içerik betiğine çerçeveyi bununla açtırır). */
  const tokenOf = () => scheduleShow.mock.lastCall?.[1]?.token as string | undefined;
  const prompt = (type: string, extra: Record<string, unknown> = {}, sender: object = fromPrompt) =>
    handle({ type, token: tokenOf(), ...extra }, sender as typeof fromPrompt);
  const decided = (): CapturedCredentials => link.saveDecision.mock.lastCall?.[0];

  beforeEach(() => {
    icon = undefined;
    status = { connected: true, paired: true, unlocked: true, unlockMethod: 'fingerprint' };
    decision = { state: 'yeni' };
    accounts = [];
    link = {
      status: vi.fn(async () => status),
      saveDecision: vi.fn(async () => decision),
      siteAccounts: vi.fn(async () => accounts),
      credential: vi.fn(async () => ({ username: 'deniz', password: 'kasadaki' })),
      record: vi.fn(async () => ({ serviceName: 'GitHub', url: 'https://github.com', username: 'deniz', password: 'kasadaki' })),
      save: vi.fn(async () => 'yeni-kayit'),
      updatePassword: vi.fn(async (accountId: string) => ({ updated: true, id: accountId, undoMs: 5 * 60_000 })),
      undoUpdate: vi.fn(async () => 'undone'),
      unlock: vi.fn(async () => undefined),
    };
    session = memoryStore();
    local = memoryStore();
    clock = 1_000_000;
    scheduleShow = vi.fn(async () => true);
    scheduleCleanup = vi.fn();
    sendToPage = vi.fn(async () => undefined);
    handle = createCaptureHandler({
      link: link as unknown as DesktopLinkService,
      session,
      local,
      sendToPage,
      promptPageUrl: PROMPT_URL,
      unlockLabel: (method) => (method === 'fingerprint' ? 'Touch ID' : ''),
      scheduleShow,
      scheduleCleanup,
      pageIcon: async () => icon,
      now: () => clock,
    });
  });

  it('kayıtlı olmayan hesap: kaydetme önerilir, onaylanınca site adı ve kökle kaydedilir', async () => {
    await capture({ kind: 'giris', username: 'deniz', password: 'gizli', siteName: 'GitHub', trusted: true });
    expect(scheduleShow).toHaveBeenCalledWith(7, { frameId: 0, pageId: 'sayfa-1', token: expect.stringMatching(/^[0-9a-f]{32}$/) });
    expect(await prompt('kaydetme-oneri')).toEqual({ state: 'yeni', site: 'github.com', name: 'GitHub', username: 'deniz' });

    expect(await prompt('kaydetme-onayla')).toEqual({ ok: true });
    expect(link.save).toHaveBeenCalledWith({ serviceName: 'GitHub', url: 'https://github.com', username: 'deniz', password: 'gizli' });
    expect(await prompt('kaydetme-oneri')).toEqual({ state: 'yok' });
  });

  it('karşılaştırmayı masaüstü yapar: yakalanan giriş sayfanın kökeniyle gider, kasadaki parolalar istenmez (inceleme bulgusu H16)', async () => {
    const long = { ...fromPage, url: `https://github.com/login?return_to=${'x'.repeat(3000)}` };
    await capture({ kind: 'giris', username: ' deniz ', password: 'gizli', trusted: true }, long);
    expect(decided()).toEqual({ url: 'https://github.com', kind: 'giris', username: 'deniz', password: 'gizli', trusted: true });
    await capture({ kind: 'degistir', currentPassword: 'eski', password: 'yeni' });
    expect(decided()).toEqual({ url: 'https://github.com', kind: 'degistir', username: '', password: 'yeni', currentPassword: 'eski' });
    await prompt('kaydetme-oneri');
    await prompt('kaydetme-onayla');
    expect(link.credential).not.toHaveBeenCalled();
    expect(link.record).not.toHaveBeenCalled();
    expect(link.siteAccounts).not.toHaveBeenCalled();
  });

  it('sayfanın simgesi (Chrome\'un önbelleğinden) kayıtla birlikte Mac\'e gider', async () => {
    icon = 'data:image/png;base64,iVBORw0KGgo=';
    await capture({ kind: 'giris', username: 'deniz', password: 'gizli', siteName: 'GitHub' });
    await prompt('kaydetme-oneri');
    expect(await prompt('kaydetme-onayla')).toEqual({ ok: true });
    expect(link.save).toHaveBeenCalledWith({ serviceName: 'GitHub', url: 'https://github.com', username: 'deniz', password: 'gizli', icon });
  });

  it('masaüstü "önerecek bir şey yok" derse (aynı parola kayıtlı) hiçbir şey sorulmaz', async () => {
    decision = { state: 'yok' };
    await capture({ kind: 'giris', username: 'deniz', password: 'gizli', trusted: true });
    expect(scheduleShow).not.toHaveBeenCalled();
    expect(session.data.size).toBe(0);
  });

  it('güncelleme: masaüstü kaydı ve adını söyler; onaylanınca yalnız parola masaüstünde değişir, birkaç dakika "Geri al"', async () => {
    decision = { state: 'guncelle', accountId: 'gh', title: 'GitHub (iş)', username: 'deniz' };
    await capture({ kind: 'giris', username: 'deniz', password: 'yeni', trusted: true });
    expect(await prompt('kaydetme-oneri')).toEqual({ state: 'guncelle', site: 'github.com', name: 'GitHub (iş)', username: 'deniz', accountId: 'gh' });
    expect(await prompt('kaydetme-onayla')).toEqual({ ok: true, undoMs: 5 * 60_000 });
    // Masaüstü kararı yeniden verir: kaydın diğer alanları ve eski parola eklentiye gelmez
    expect(link.updatePassword).toHaveBeenCalledWith('gh', { url: 'https://github.com', kind: 'giris', username: 'deniz', password: 'yeni', trusted: true });
    expect(link.save).not.toHaveBeenCalled();
    expect(link.record).not.toHaveBeenCalled();
    // Yakalanan parola silindi; "Geri al" için yalnız kayıt ve süre bellekte
    expect(session.data.has('kaydetme:7')).toBe(false);
    expect(session.data.get('geri-al:7')).toEqual({ accountId: 'gh', until: clock + 5 * 60_000 });
    expect(JSON.stringify([...session.data.values()])).not.toContain('yeni');

    expect(await prompt('kaydetme-geri-al')).toEqual({ ok: true });
    expect(link.undoUpdate).toHaveBeenCalledWith('gh');
    // Bir kez: sonuç belli olunca bir daha denenmez
    expect(await prompt('kaydetme-geri-al')).toEqual({ ok: false, reason: 'sure' });
    expect(link.undoUpdate).toHaveBeenCalledTimes(1);
  });

  it('"Geri al": süre dolduysa, kayıt değiştiyse ya da kasa kilitlendiyse ne olduğu söylenir; masaüstüne ulaşılamazsa yeniden denenebilir', async () => {
    decision = { state: 'guncelle', accountId: 'gh', title: 'GitHub', username: 'deniz' };
    const updated = async () => {
      await capture({ kind: 'giris', username: 'deniz', password: 'yeni', trusted: true });
      await prompt('kaydetme-oneri');
      expect(await prompt('kaydetme-onayla')).toMatchObject({ ok: true });
    };

    await updated();
    link.undoUpdate.mockResolvedValueOnce('changed');
    expect(await prompt('kaydetme-geri-al')).toEqual({ ok: false, reason: 'degisti' });

    await updated();
    link.undoUpdate.mockResolvedValueOnce('expired');
    expect(await prompt('kaydetme-geri-al')).toEqual({ ok: false, reason: 'sure' });

    await updated();
    link.undoUpdate.mockRejectedValueOnce(new LinkError('Kasa kilitli.', 'kilitli'));
    expect(await prompt('kaydetme-geri-al')).toEqual({ ok: false, reason: 'kilitli' });

    await updated();
    link.undoUpdate.mockRejectedValueOnce(new Error('köprü kapandı'));
    expect(await prompt('kaydetme-geri-al')).toEqual({ ok: false, reason: 'baglanti' });
    expect(await prompt('kaydetme-geri-al')).toEqual({ ok: true });

    // Süre arka planın saatiyle de dolar: masaüstüne sorulmaz
    await updated();
    link.undoUpdate.mockClear();
    clock += 5 * 60_000;
    expect(await prompt('kaydetme-geri-al')).toEqual({ ok: false, reason: 'sure' });
    expect(link.undoUpdate).not.toHaveBeenCalled();
  });

  it('masaüstü geri alma süresi vermezse "Geri al" yok; karar bu arada değiştiyse güncellenmez, öneri yeniden gösterilir', async () => {
    decision = { state: 'guncelle', accountId: 'gh', title: 'GitHub', username: 'deniz' };
    link.updatePassword.mockResolvedValueOnce({ updated: true, id: 'gh' });
    await capture({ kind: 'giris', username: 'deniz', password: 'yeni', trusted: true });
    await prompt('kaydetme-oneri');
    expect(await prompt('kaydetme-onayla')).toEqual({ ok: true });
    expect(session.data.has('geri-al:7')).toBe(false);

    // Masaüstünde karar değişti (parola başka cihazdan güncellendi): bir şey yazılmadı
    await capture({ kind: 'giris', username: 'deniz', password: 'yeni', trusted: true });
    await prompt('kaydetme-oneri');
    link.updatePassword.mockResolvedValueOnce({ updated: false });
    expect(await prompt('kaydetme-onayla')).toEqual({ ok: false, reason: 'degisti' });
    expect(session.data.has('kaydetme:7')).toBe(true);
  });

  it('kullanıcı gördüğünü onaylar: karar gösterilenden farklıysa (başka cihazdan kayıt geldi) yazılmaz, öneri yeniden çizilir', async () => {
    await capture({ kind: 'giris', username: 'deniz', password: 'gizli', trusted: true });
    expect(await prompt('kaydetme-oneri')).toMatchObject({ state: 'yeni' });
    decision = { state: 'guncelle', accountId: 'gh', title: 'GitHub', username: 'deniz' };
    expect(await prompt('kaydetme-onayla')).toEqual({ ok: false, reason: 'degisti' });
    expect(link.save).not.toHaveBeenCalled();
    expect(link.updatePassword).not.toHaveBeenCalled();
    // Yeniden çizilen öneri onaylanır
    expect(await prompt('kaydetme-oneri')).toMatchObject({ state: 'guncelle', accountId: 'gh' });
    expect(await prompt('kaydetme-onayla')).toMatchObject({ ok: true });
    expect(link.updatePassword).toHaveBeenCalledWith('gh', expect.objectContaining({ password: 'gizli' }));
  });

  it('kullanıcı adını sayfa yazdıysa masaüstüne güvenilir denmez; masaüstünün "yeni kayıt, o kullanıcı adının kaydı var" kararı öneriye geçer', async () => {
    decision = { state: 'yeni', existing: true };
    await capture({ kind: 'giris', username: 'deniz', password: 'sayfanin-istedigi' });
    expect(decided()).not.toHaveProperty('trusted');
    expect(await prompt('kaydetme-oneri')).toEqual({ state: 'yeni', site: 'github.com', name: 'github.com', username: 'deniz', existing: true });
    expect(await prompt('kaydetme-onayla')).toEqual({ ok: true });
    // Yeni kayıt: var olan kayıt değişmez
    expect(link.save).toHaveBeenCalledWith({ serviceName: 'github.com', url: 'https://github.com', username: 'deniz', password: 'sayfanin-istedigi' });
    expect(link.updatePassword).not.toHaveBeenCalled();
  });

  it('önceki sürüm masaüstü kararı veremez: parolalar çekilmez, yalnız o kullanıcı adının kaydı yoksa yeni kayıt önerilir', async () => {
    decision = undefined;
    accounts = [{ id: 'gh', title: 'GitHub', username: 'Deniz' }];
    await capture({ kind: 'giris', username: 'deniz', password: 'gizli', trusted: true });
    expect(link.siteAccounts).toHaveBeenCalledWith('https://github.com/login', { icons: false });
    expect(scheduleShow).not.toHaveBeenCalled();

    await capture({ kind: 'giris', username: 'baska', password: 'gizli', trusted: true });
    expect(await prompt('kaydetme-oneri')).toMatchObject({ state: 'yeni', username: 'baska' });
    // Parola değiştirmede kullanıcı adı yoksa önerilmez
    scheduleShow.mockClear();
    await capture({ kind: 'degistir', currentPassword: 'eski', password: 'yeni', trusted: true });
    expect(scheduleShow).not.toHaveBeenCalled();
    expect(link.credential).not.toHaveBeenCalled();
    expect(link.updatePassword).not.toHaveBeenCalled();
  });

  it('çok adımlı giriş: ilk adımdaki kullanıcı adı aynı sitede beş dakika hatırlanır ve kaydı o seçer', async () => {
    await capture({ kind: 'kullanici-adi', username: 'deniz@ornek.com' });
    expect(scheduleShow).not.toHaveBeenCalled();
    clock += 60_000;
    await capture({ kind: 'giris', password: 'gizli' });
    // İlk adım yalnız kullanıcının yazdığını ya da eklentinin doldurduğunu yakalar: kaydı o seçer
    expect(decided()).toMatchObject({ username: 'deniz@ornek.com', trusted: true });
    expect(await prompt('kaydetme-oneri')).toMatchObject({ state: 'yeni', username: 'deniz@ornek.com' });
    // Parola adımı aynı kullanıcı adını sayfanın kutusunda gösterse de
    await capture({ kind: 'giris', username: 'Deniz@ornek.com', password: 'gizli' });
    expect(decided()).toMatchObject({ trusted: true });
    // Başka bir kullanıcı adında değil; parola değiştirmede kaydı mevcut parola seçer
    await capture({ kind: 'giris', username: 'ali', password: 'gizli' });
    expect(decided()).not.toHaveProperty('trusted');
    await capture({ kind: 'degistir', currentPassword: 'eski', password: 'yeni' });
    expect(decided()).toMatchObject({ username: 'deniz@ornek.com' });
    expect(decided()).not.toHaveProperty('trusted');

    // Başka sitede ve süre dolunca kullanılmaz
    await capture({ kind: 'giris', password: 'gizli' }, { ...fromPage, url: 'https://gitlab.com/users/sign_in' });
    expect(await prompt('kaydetme-oneri')).toMatchObject({ username: '' });
    clock += 5 * 60_000;
    await capture({ kind: 'giris', password: 'gizli' });
    expect(await prompt('kaydetme-oneri')).toMatchObject({ username: '' });
  });

  it('öneri sayfanın kendi bildirdiği adı değil gerçek siteyi gösterir; o ad sadece yeni kaydın adı olur (inceleme bulgusu C12)', async () => {
    // paypa1.com kendini "PayPal" diye tanıtıyor: öneri sahte sayfaya güven vermesin, site Chrome'un bildirdiği adresten
    const fake = { ...fromPage, url: 'https://www.paypa1.com/signin' };
    status = { connected: true, paired: true, unlocked: false, unlockMethod: 'fingerprint' };
    await capture({ kind: 'giris', username: 'deniz', password: 'gizli', siteName: 'PayPal' }, fake);
    expect(await prompt('kaydetme-oneri')).toEqual({ state: 'kilitli', site: 'paypa1.com', unlockLabel: 'Touch ID' });
    status = { ...status, unlocked: true };
    expect(await prompt('kaydetme-oneri')).toEqual({ state: 'yeni', site: 'paypa1.com', name: 'PayPal', username: 'deniz' });
    expect(await prompt('kaydetme-onayla')).toEqual({ ok: true });
    // Kayıt sahte sayfanın adresine bağlıdır: gerçek paypal.com'da önerilmez
    expect(link.save).toHaveBeenCalledWith({ serviceName: 'PayPal', url: 'https://www.paypa1.com', username: 'deniz', password: 'gizli' });
  });

  it('kasa kilitliyse kilit açma önerilir, kaydetme reddedilir; açılınca karar yeniden verilir', async () => {
    status = { connected: true, paired: true, unlocked: false, unlockMethod: 'fingerprint' };
    await capture({ kind: 'giris', username: 'deniz', password: 'gizli', siteName: 'GitHub' });
    expect(link.saveDecision).not.toHaveBeenCalled();
    expect(await prompt('kaydetme-oneri')).toEqual({ state: 'kilitli', site: 'github.com', unlockLabel: 'Touch ID' });
    expect(await prompt('kaydetme-onayla')).toEqual({ ok: false, reason: 'kilitli' });
    expect(await prompt('kaydetme-kilit-ac')).toEqual({ ok: true });
    status = { ...status, unlocked: true };
    expect(await prompt('kaydetme-oneri')).toMatchObject({ state: 'yeni' });
  });

  it('eşleştirilmemiş tarayıcıda ya da masaüstü kapalıyken öneri yok', async () => {
    status = { connected: true, paired: false, unlocked: false };
    await capture({ kind: 'giris', username: 'deniz', password: 'gizli' });
    status = { connected: false, paired: false, unlocked: false };
    await capture({ kind: 'giris', username: 'deniz', password: 'gizli' });
    expect(scheduleShow).not.toHaveBeenCalled();
  });

  it('yakalanan bilgi iki dakika sonra geçersiz', async () => {
    await capture({ kind: 'giris', username: 'deniz', password: 'gizli' });
    clock += 2 * 60_000 + 1;
    expect(await prompt('kaydetme-oneri')).toEqual({ state: 'yok' });
    expect(await prompt('kaydetme-onayla')).toEqual({ ok: false, reason: 'yok' });
    expect(link.save).not.toHaveBeenCalled();
  });

  it('süresi dolan yakalama okununca silinir: parola bellekte kalmaz; çerçeve yine kapanabilir', async () => {
    await capture({ kind: 'giris', username: 'deniz', password: 'gizli' });
    await prompt('kaydetme-oneri');
    clock += PENDING_TTL_MS + 1;
    expect(await prompt('kaydetme-oneri')).toEqual({ state: 'yok' });
    expect(session.data.has('kaydetme:7')).toBe(false);
    await prompt('kaydetme-kapat');
    expect(sendToPage).toHaveBeenLastCalledWith(7, { type: 'KAYDET_KAPAT' });
    expect(session.data.size).toBe(0);
  });

  it('öneri kapatılınca (Escape) yakalanan parola, hatırlanan kullanıcı adı ve çerçevenin işareti silinir', async () => {
    await capture({ kind: 'kullanici-adi', username: 'deniz@ornek.com' });
    await capture({ kind: 'giris', password: 'gizli' });
    expect([...session.data.keys()].sort()).toEqual(['kaydetme:7', 'kullanici:7', 'oneri:7']);
    await prompt('kaydetme-kapat');
    expect(sendToPage).toHaveBeenLastCalledWith(7, { type: 'KAYDET_KAPAT' });
    expect(session.data.size).toBe(0);
  });

  it('gösterilemeyen öneri (giriş başarısız, sekme kapandı) yakalanan parolayı ve işaretini siler; sonraki yakalamaya dokunmaz', async () => {
    let shown: (value: boolean) => void = () => undefined;
    scheduleShow.mockImplementation(() => new Promise<boolean>((resolve) => (shown = resolve)));
    await capture({ kind: 'giris', username: 'deniz', password: 'yanlis' });
    shown(false);
    await vi.waitFor(() => expect(session.data.has('kaydetme:7')).toBe(false));
    expect(session.data.has('oneri:7')).toBe(false);

    // İlk yakalamanın önerisi vazgeçmeden yeni yakalama geldi: vazgeçen eskisi, yenisi kalır
    await capture({ kind: 'giris', username: 'deniz', password: 'yanlis' });
    const first = shown;
    await capture({ kind: 'giris', username: 'deniz', password: 'dogru' });
    first(false);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(session.data.get('kaydetme:7')).toMatchObject({ password: 'dogru' });
    expect(session.data.get('oneri:7')).toMatchObject({ token: tokenOf() });
  });

  it('hatırlanan kullanıcı adı yanlış paroladan sonraki denemede yine kullanılır; süresi dolunca ve öneri bitince silinir', async () => {
    scheduleShow.mockResolvedValueOnce(false);
    await capture({ kind: 'kullanici-adi', username: 'deniz@ornek.com' });
    await capture({ kind: 'giris', password: 'yanlis' });
    await vi.waitFor(() => expect(session.data.has('kaydetme:7')).toBe(false));
    await capture({ kind: 'giris', password: 'dogru' });
    expect(await prompt('kaydetme-oneri')).toMatchObject({ state: 'yeni', username: 'deniz@ornek.com' });
    expect(await prompt('kaydetme-onayla')).toEqual({ ok: true });
    expect([...session.data.keys()]).toEqual(['oneri:7']);

    await capture({ kind: 'kullanici-adi', username: 'deniz@ornek.com' });
    clock += USERNAME_TTL_MS + 1;
    await capture({ kind: 'giris', password: 'gizli' });
    expect(await prompt('kaydetme-oneri')).toMatchObject({ username: '' });
    expect(session.data.has('kullanici:7')).toBe(false);
  });

  it('çalışan açılınca ve her yakalamada süresi dolanlar silinir; kalanların ilk sona ereninde yeniden bakılır', async () => {
    session.data.set('kaydetme:3', { site: 'github.com', password: 'eski', at: clock - PENDING_TTL_MS - 1 });
    session.data.set('kullanici:3', { site: 'github.com', username: 'eski', at: clock - USERNAME_TTL_MS - 1 });
    session.data.set('kullanici:4', { site: 'github.com', username: 'taze', at: clock - 60_000 });
    session.data.set('kaydetme:5', 'bozuk');
    session.data.set('geri-al:5', { accountId: 'gh', until: clock });
    session.data.set('geri-al:6', { accountId: 'gh', until: clock + 30_000 });
    // Çerçevenin işareti sır taşımaz; ikinci adımın kaydı (secondStep.ts) bu modülün değil
    session.data.set('oneri:3', { token: 'a'.repeat(32), at: clock - PENDING_TTL_MS - 1 });
    session.data.set('codeyzer.ikinci-adim.3', { site: 'github.com', accountId: 'gh', until: clock - 1 });
    await handle.purge();
    expect([...session.data.keys()].sort()).toEqual(['codeyzer.ikinci-adim.3', 'geri-al:6', 'kullanici:4', 'oneri:3']);
    expect(scheduleCleanup).toHaveBeenLastCalledWith(clock + 30_000);

    // Her yakalamada da: başka sekmenin süresi dolan parolası silinir, yeninin süresinde bakılır
    session.data.set('kaydetme:9', { site: 'github.com', password: 'eski', at: clock - PENDING_TTL_MS - 1 });
    await capture({ kind: 'giris', username: 'deniz', password: 'gizli' });
    expect(session.data.has('kaydetme:9')).toBe(false);
    expect(scheduleCleanup).toHaveBeenLastCalledWith(clock + 30_000);
    clock += 40_000;
    await handle.purge();
    expect(scheduleCleanup).toHaveBeenLastCalledWith(clock - 40_000 + PENDING_TTL_MS + 1);
  });

  it('"Bu sitede sorma" siteyi kalıcı listeye ekler; o sitede bir daha yakalanmaz', async () => {
    await capture({ kind: 'giris', username: 'deniz', password: 'gizli' });
    expect(await prompt('kaydetme-reddet', { never: true })).toEqual({ ok: true });
    expect(local.data.get(NEVER_KEY)).toEqual(['github.com']);
    expect(session.data.has('kaydetme:7')).toBe(false);
    await prompt('kaydetme-kapat');
    scheduleShow.mockClear();
    await capture({ kind: 'giris', username: 'baska', password: 'gizli' }, { ...fromPage, url: 'https://gist.github.com/login' });
    expect(scheduleShow).not.toHaveBeenCalled();
    expect(session.data.size).toBe(0);
  });

  it('"Şimdi değil" sadece bu öneriyi atar', async () => {
    await capture({ kind: 'giris', username: 'deniz', password: 'gizli' });
    await prompt('kaydetme-reddet', { never: false });
    expect(local.data.get(NEVER_KEY)).toBeUndefined();
    expect(await prompt('kaydetme-oneri')).toEqual({ state: 'yok' });
  });

  it('giriş formu alt çerçevedeyse (Apple) site çerçevenin adresinden alınır, öneri o çerçeveyi bekler', async () => {
    const fromFrame = { tab: { id: 7 } as chrome.tabs.Tab, frameId: 12, url: 'https://idmsa.apple.com/appleauth/auth/signin' };
    await capture({ kind: 'giris', username: 'deniz@icloud.com', password: 'gizli' }, fromFrame);
    expect(decided()).toMatchObject({ url: 'https://idmsa.apple.com' });
    expect(scheduleShow).toHaveBeenCalledWith(7, { frameId: 12, pageId: 'sayfa-1', token: tokenOf() });
    expect(await prompt('kaydetme-oneri')).toEqual({ state: 'yeni', site: 'apple.com', name: 'apple.com', username: 'deniz@icloud.com' });
    expect(await prompt('kaydetme-onayla')).toEqual({ ok: true });
    expect(link.save).toHaveBeenCalledWith({ serviceName: 'apple.com', url: 'https://idmsa.apple.com', username: 'deniz@icloud.com', password: 'gizli' });
  });

  it('yakalama sadece web sayfasından; öneri istekleri sadece kaydet.html\'den', async () => {
    expect(capture({ kind: 'giris', username: 'deniz', password: 'gizli' }, { ...fromPage, frameId: -1 })).toBeUndefined();
    expect(capture({ kind: 'giris', username: 'deniz', password: 'gizli' }, { ...fromPage, url: 'chrome://settings' })).toBeUndefined();
    expect(capture({ kind: 'giris', username: 'deniz' })).toBeUndefined();
    expect(capture({ kind: 'giris', username: 'deniz', password: 'gizli', trusted: 'evet' })).toBeUndefined();
    expect(handle({ type: 'kaydetme-oneri' }, fromPage)).toBeUndefined();
    expect(handle({ type: 'kaydetme-onayla' }, { ...fromPrompt, url: 'chrome-extension://kimlik/inline.html#x' })).toBeUndefined();
    expect(handle({ type: 'kaydetme-bilinmeyen' }, fromPrompt)).toBeUndefined();
  });

  it('öneri çerçevesi tek kullanımlık işaretle bağlanır: işaretsiz, yanlış işaretli ya da işareti ikinci getiren çerçeveye cevap yok (inceleme bulgusu H16)', async () => {
    await capture({ kind: 'giris', username: 'deniz', password: 'gizli' });
    const token = tokenOf() as string;
    // Sayfanın gömdüğü kaydet.html işareti bilmez: öneriyi göremez, onaylayamaz, kilidi açtıramaz, öneriyi kapatamaz
    for (const type of ['kaydetme-oneri', 'kaydetme-onayla', 'kaydetme-kilit-ac', 'kaydetme-reddet', 'kaydetme-kapat', 'kaydetme-boyut']) {
      expect(await handle({ type, never: true, height: 200 }, fromPagesFrame)).toBeUndefined();
      expect(await handle({ type, token: 'f'.repeat(32), never: true, height: 200 }, fromPagesFrame)).toBeUndefined();
    }
    expect(link.save).not.toHaveBeenCalled();
    expect(link.unlock).not.toHaveBeenCalled();
    expect(sendToPage).not.toHaveBeenCalled();
    expect(local.data.get(NEVER_KEY)).toBeUndefined();
    expect(session.data.has('kaydetme:7')).toBe(true);

    // Arka planın açtırdığı çerçeve işareti ilk getirir: öneriye bağlanır
    expect(await prompt('kaydetme-oneri')).toMatchObject({ state: 'yeni' });
    // İşaret bir kez kullanılır: sayfa onu öğrense de başka belge kullanamaz
    expect(await handle({ type: 'kaydetme-onayla', token }, fromPagesFrame)).toBeUndefined();
    // Bağlı çerçevenin boy bildirimi işaretsiz gelir (ui.ts › mount)
    expect(await handle({ type: 'kaydetme-boyut', height: 140 }, fromPrompt)).toBeUndefined();
    expect(sendToPage).toHaveBeenLastCalledWith(7, { type: 'KAYDET_BOYUT', height: 140 });
    expect(await prompt('kaydetme-onayla')).toEqual({ ok: true });
    expect(link.save).toHaveBeenCalledTimes(1);
  });

  it('eski önerinin çerçevesi yenisinin isteğini veremez: yeni yakalama yeni işaret getirir, "Geri al" da geçmez', async () => {
    decision = { state: 'guncelle', accountId: 'gh', title: 'GitHub', username: 'deniz' };
    await capture({ kind: 'giris', username: 'deniz', password: 'birinci', trusted: true });
    const first = tokenOf();
    await prompt('kaydetme-oneri');
    expect(await prompt('kaydetme-onayla')).toMatchObject({ ok: true, undoMs: 5 * 60_000 });

    decision = { state: 'yeni' };
    await capture({ kind: 'giris', username: 'ali', password: 'ikinci', trusted: true });
    expect(tokenOf()).not.toBe(first);
    expect(session.data.has('geri-al:7')).toBe(false);
    // Eski çerçeve (bağlı belgesi, eski işareti) yeni öneriye bağlanamaz
    expect(await handle({ type: 'kaydetme-geri-al', token: first }, fromPrompt)).toBeUndefined();
    expect(await handle({ type: 'kaydetme-onayla', token: first }, fromPrompt)).toBeUndefined();
    expect(await handle({ type: 'kaydetme-kapat', token: first }, fromPrompt)).toBeUndefined();
    expect(link.undoUpdate).not.toHaveBeenCalled();
    // Yeni çerçeve (yeni belge) yeni işaretle bağlanır
    const fresh = { ...fromPrompt, frameId: 4, documentId: 'belge-yeni' };
    expect(await prompt('kaydetme-oneri', {}, fresh)).toMatchObject({ state: 'yeni', username: 'ali' });
    expect(await prompt('kaydetme-onayla', {}, fresh)).toEqual({ ok: true });
  });

  it('güncelleme sürerken yeni öneri geldiyse eski çerçeveye "Geri al" verilmez', async () => {
    decision = { state: 'guncelle', accountId: 'gh', title: 'GitHub', username: 'deniz' };
    let finish: (value: unknown) => void = () => undefined;
    link.updatePassword.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    await capture({ kind: 'giris', username: 'deniz', password: 'birinci', trusted: true });
    await prompt('kaydetme-oneri');
    const confirming = prompt('kaydetme-onayla');
    await vi.waitFor(() => expect(link.updatePassword).toHaveBeenCalled());
    decision = { state: 'yeni' };
    await capture({ kind: 'giris', username: 'ali', password: 'ikinci', trusted: true });
    finish({ updated: true, id: 'gh', undoMs: 5 * 60_000 });
    expect(await confirming).toEqual({ ok: true });
    expect(session.data.has('geri-al:7')).toBe(false);
    // Yeni önerinin yakalaması yerinde
    expect(session.data.get('kaydetme:7')).toMatchObject({ username: 'ali' });
  });

  it('"Geri al" yalnız bu önerinin çerçevesinden; kapanınca bellekten çıkar', async () => {
    decision = { state: 'guncelle', accountId: 'gh', title: 'GitHub', username: 'deniz' };
    await capture({ kind: 'giris', username: 'deniz', password: 'yeni', trusted: true });
    const token = tokenOf();
    await prompt('kaydetme-oneri');
    await prompt('kaydetme-onayla');
    expect(await handle({ type: 'kaydetme-geri-al', token }, fromPagesFrame)).toBeUndefined();
    expect(link.undoUpdate).not.toHaveBeenCalled();
    await prompt('kaydetme-kapat');
    expect(session.data.size).toBe(0);
    expect(await prompt('kaydetme-geri-al')).toBeUndefined();
  });

  it('öneri istekleri otomatik kilidi ertelemez: kendiliğinden yalnız durum ve karar sorulur (inceleme bulgusu H16)', async () => {
    await capture({ kind: 'giris', username: 'deniz', password: 'gizli', trusted: true });
    await prompt('kaydetme-oneri');
    await prompt('kaydetme-oneri');
    const asked = Object.entries(link)
      .filter(([, mock]) => mock.mock.calls.length > 0)
      .map(([name]) => name)
      .sort();
    expect(asked).toEqual(['saveDecision', 'status']);
  });

  it('kapat ve boy komutları sekmenin ana çerçevesine gider', async () => {
    await capture({ kind: 'giris', username: 'deniz', password: 'gizli' });
    await prompt('kaydetme-boyut', { height: 140 });
    expect(sendToPage).toHaveBeenLastCalledWith(7, { type: 'KAYDET_BOYUT', height: 140 });
    await prompt('kaydetme-kapat');
    expect(sendToPage).toHaveBeenLastCalledWith(7, { type: 'KAYDET_KAPAT' });
  });
});
