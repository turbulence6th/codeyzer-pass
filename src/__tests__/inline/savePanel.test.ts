import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SaveOfferReply } from '../../background/capture';
import { createSavePanel } from '../../inline/savePanel';
import { MIN_VISIBLE_MS } from '../../inline/ui';

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('kaydetme önerisi paneli', () => {
  let panel: HTMLElement;
  let offer: SaveOfferReply;
  let visibleFor: number | undefined;
  let confirmReply: unknown;
  let undoReply: unknown;
  const send = vi.fn(async (message: { type: string }): Promise<unknown> => {
    if (message.type === 'kaydetme-oneri') return offer;
    if (message.type === 'kaydetme-onayla') return confirmReply;
    if (message.type === 'kaydetme-geri-al') return undoReply;
    if (message.type === 'kaydetme-kilit-ac') {
      offer = { state: 'yeni', site: 'github.com', name: 'GitHub', username: 'deniz' };
      return { ok: true };
    }
    return { ok: true };
  });

  beforeEach(() => {
    document.body.innerHTML = '<main id="panel"></main>';
    panel = document.getElementById('panel') as HTMLElement;
    offer = { state: 'yeni', site: 'github.com', name: 'GitHub', username: 'deniz@ornek.com' };
    visibleFor = MIN_VISIBLE_MS + 100;
    confirmReply = { ok: true };
    undoReply = { ok: true };
    send.mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const open = async () => {
    const view = createSavePanel(panel, { send: send as never, visibleFor: () => visibleFor });
    await view.load();
    return view;
  };
  const details = () => Array.from(panel.querySelectorAll('.ayrinti'), (line) => line.textContent);
  const buttonOf = (text: string) => Array.from(panel.querySelectorAll('button')).find((button) => button.textContent === text) as HTMLButtonElement;

  it('yeni hesap: site, kullanıcı adı, kaydın adı, Kaydet; onaylanınca "Kaydedildi" ve kapanır', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await open();
    expect(panel.textContent).toContain('Parola kaydedilsin mi?');
    expect(details()).toEqual(['github.com · deniz@ornek.com', 'Kayıt adı: GitHub']);
    buttonOf('Kaydet').click();
    await flush();
    expect(send).toHaveBeenCalledWith({ type: 'kaydetme-onayla' });
    expect(panel.textContent).toContain('Kaydedildi');
    await vi.advanceTimersByTimeAsync(1300);
    expect(send).toHaveBeenLastCalledWith({ type: 'kaydetme-kapat' });
  });

  it('öneri tam görünmüyorsa ya da yeni göründüyse Kaydet çalışmaz (tıklatma hilesi)', async () => {
    await open();
    visibleFor = undefined;
    buttonOf('Kaydet').click();
    visibleFor = MIN_VISIBLE_MS - 1;
    buttonOf('Bu sitede sorma').click();
    await flush();
    expect(send).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'kaydetme-onayla' }));
    expect(send).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'kaydetme-reddet' }));
    expect(panel.querySelector('.ipucu')?.textContent).toBe('Öneri tam görünmüyor; tekrar tıkla.');
  });

  it('parolası farklı hesap: Güncelle', async () => {
    offer = { state: 'guncelle', site: 'github.com', name: 'GitHub (iş)', username: 'deniz', accountId: 'gh' };
    await open();
    expect(panel.textContent).toContain('Parola güncellensin mi?');
    expect(details()).toEqual(['github.com · deniz', 'Kayıt adı: GitHub (iş)']);
    expect(buttonOf('Bu sitede sorma')).toBeUndefined();
    buttonOf('Güncelle').click();
    await flush();
    expect(send).toHaveBeenCalledWith({ type: 'kaydetme-onayla' });
  });

  it('kullanıcı adını sayfa yazdıysa: yeni kayıt olarak kaydedilir, var olan kaydın değişmeyeceği yazar (inceleme bulgusu H16)', async () => {
    offer = { state: 'yeni', site: 'github.com', name: 'GitHub', username: 'deniz', existing: true };
    await open();
    expect(panel.querySelector('.ana')?.textContent).toBe('Parola yeni kayıt olarak kaydedilsin mi?');
    expect(details()).toEqual([
      'github.com · deniz',
      'Kayıt adı: GitHub',
      'Bu kullanıcı adının kasadaki kaydı değişmez. Güncellemek için kullanıcı adını kendin yaz ya da listeden seç.',
    ]);
    expect(buttonOf('Güncelle')).toBeUndefined();
    expect(buttonOf('Bu sitede sorma')).toBeDefined();
    buttonOf('Kaydet').click();
    await flush();
    expect(send).toHaveBeenCalledWith({ type: 'kaydetme-onayla' });
  });

  it('güncellendi: birkaç dakika "Geri al"; geri alınınca önceki parola döner ve öneri kapanır', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    offer = { state: 'guncelle', site: 'github.com', name: 'GitHub', username: 'deniz', accountId: 'gh' };
    confirmReply = { ok: true, undoMs: 5 * 60_000 };
    await open();
    buttonOf('Güncelle').click();
    await flush();
    expect(panel.querySelector('.ana')?.textContent).toBe('Parola güncellendi');
    expect(details()).toEqual(['github.com · deniz', '5 dakika içinde geri alabilirsin.']);
    expect(buttonOf('Tamam')).toBeDefined();
    // Tıklatma koruması: yeni görünen öneride çalışmaz
    visibleFor = MIN_VISIBLE_MS - 1;
    buttonOf('Geri al').click();
    await flush();
    expect(send).not.toHaveBeenCalledWith({ type: 'kaydetme-geri-al' });
    visibleFor = MIN_VISIBLE_MS + 100;
    buttonOf('Geri al').click();
    await flush();
    expect(send).toHaveBeenCalledWith({ type: 'kaydetme-geri-al' });
    expect(panel.querySelector('.ana')?.textContent).toBe('Eski parola geri yüklendi');
    await vi.advanceTimersByTimeAsync(1300);
    expect(send).toHaveBeenLastCalledWith({ type: 'kaydetme-kapat' });
  });

  it('"Geri al" olmadıysa ne olduğu söylenir; masaüstüne ulaşılamadıysa yeniden denenebilir', async () => {
    offer = { state: 'guncelle', site: 'github.com', name: 'GitHub', username: 'deniz', accountId: 'gh' };
    confirmReply = { ok: true, undoMs: 5 * 60_000 };
    const outcomes: Array<[unknown, string]> = [
      [{ ok: false, reason: 'sure' }, 'Geri alma süresi doldu: yeni parola kasada kaldı.'],
      [{ ok: false, reason: 'degisti' }, 'Kayıt bu arada değişti: eski parola geri yüklenmedi.'],
      [{ ok: false, reason: 'kilitli' }, 'Kasa kilitlendi: güncelleme artık geri alınamaz.'],
    ];
    for (const [reply, text] of outcomes) {
      undoReply = reply;
      await open();
      buttonOf('Güncelle').click();
      await flush();
      buttonOf('Geri al').click();
      await flush();
      expect(panel.querySelector('.ana')?.textContent).toBe(text);
      expect(buttonOf('Geri al')).toBeUndefined();
      buttonOf('Tamam').click();
      expect(send).toHaveBeenLastCalledWith({ type: 'kaydetme-kapat' });
    }

    undoReply = undefined;
    await open();
    buttonOf('Güncelle').click();
    await flush();
    buttonOf('Geri al').click();
    await flush();
    expect(panel.querySelector('.ipucu')?.textContent).toBe('Geri alınamadı: masaüstüne ulaşılamadı.');
    expect(buttonOf('Geri al').disabled).toBe(false);
  });

  it('geri alma süresi dolunca öneri kapanır; süre gelmezse (önceki sürüm masaüstü) "Geri al" çıkmaz', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    offer = { state: 'guncelle', site: 'github.com', name: 'GitHub', username: 'deniz', accountId: 'gh' };
    confirmReply = { ok: true, undoMs: 60_000 };
    await open();
    buttonOf('Güncelle').click();
    await flush();
    expect(details()).toEqual(['github.com · deniz', '1 dakika içinde geri alabilirsin.']);
    send.mockClear();
    await vi.advanceTimersByTimeAsync(59_000);
    expect(send).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_500);
    expect(send).toHaveBeenLastCalledWith({ type: 'kaydetme-kapat' });

    confirmReply = { ok: true };
    await open();
    buttonOf('Güncelle').click();
    await flush();
    expect(panel.querySelector('.ana')?.textContent).toBe('Parola güncellendi');
    expect(buttonOf('Geri al')).toBeUndefined();
  });

  it('karar bu arada değiştiyse (başka cihazdan kayıt geldi) öneri yeniden çizilir', async () => {
    confirmReply = { ok: false, reason: 'degisti' };
    await open();
    offer = { state: 'guncelle', site: 'github.com', name: 'GitHub', username: 'deniz', accountId: 'gh' };
    buttonOf('Kaydet').click();
    await flush();
    await flush();
    expect(send).toHaveBeenLastCalledWith({ type: 'kaydetme-oneri' });
    expect(buttonOf('Güncelle')).toBeDefined();
  });

  it('kasa kilitliyse önce kilit açılır, sonra öneri yeniden çizilir', async () => {
    offer = { state: 'kilitli', site: 'github.com', unlockLabel: 'Touch ID' };
    await open();
    expect(panel.textContent).toContain('Kaydetmek için kasanın kilidini aç');
    expect(details()).toEqual(['github.com']);
    buttonOf('Touch ID ile aç').click();
    await flush();
    await flush();
    expect(send).toHaveBeenCalledWith({ type: 'kaydetme-kilit-ac' });
    expect(buttonOf('Kaydet')).toBeDefined();
  });

  it('"Şimdi değil" ve "Bu sitede sorma"', async () => {
    await open();
    buttonOf('Şimdi değil').click();
    await flush();
    expect(send).toHaveBeenCalledWith({ type: 'kaydetme-reddet', never: false });
    expect(send).toHaveBeenLastCalledWith({ type: 'kaydetme-kapat' });

    await open();
    buttonOf('Bu sitede sorma').click();
    await flush();
    expect(send).toHaveBeenCalledWith({ type: 'kaydetme-reddet', never: true });
  });

  it('önerilecek bir şey yoksa ya da artık kalmadıysa kapanır', async () => {
    offer = { state: 'yok' };
    await open();
    expect(send).toHaveBeenLastCalledWith({ type: 'kaydetme-kapat' });

    offer = { state: 'yeni', site: 'github.com', name: 'GitHub', username: 'deniz' };
    confirmReply = { ok: false, reason: 'yok' };
    await open();
    buttonOf('Kaydet').click();
    await flush();
    expect(send).toHaveBeenLastCalledWith({ type: 'kaydetme-kapat' });
  });

  it('kaydın adı ve kullanıcı adı metin olarak yazılır, HTML olarak yorumlanmaz', async () => {
    offer = { state: 'yeni', site: 'ornek.com', name: '<img src=x onerror=alert(1)>', username: '<b>deniz</b>' };
    await open();
    expect(panel.querySelector('img')).toBeNull();
    // Tek <b> markanın kendisi ("Pass")
    expect(Array.from(panel.querySelectorAll('b'), (bold) => bold.textContent)).toEqual(['Pass']);
    expect(details()).toEqual(['ornek.com · <b>deniz</b>', 'Kayıt adı: <img src=x onerror=alert(1)>']);
  });

  it('sayfa kendini başka bir site diye tanıtsa da önce gerçek site görünür; ad siteyle aynıysa ayrıca yazılmaz (inceleme bulgusu C12)', async () => {
    offer = { state: 'yeni', site: 'paypa1.com', name: 'PayPal', username: 'deniz' };
    await open();
    expect(details()).toEqual(['paypa1.com · deniz', 'Kayıt adı: PayPal']);
    offer = { state: 'yeni', site: 'apple.com', name: 'Apple.com', username: '' };
    await open();
    expect(details()).toEqual(['apple.com · kullanıcı adı yok']);
    // Alan adı ASCII'dir: Türkçe büyük I küçülünce ı olmaz
    offer = { state: 'yeni', site: 'instagram.com', name: 'INSTAGRAM.COM', username: 'deniz' };
    await open();
    expect(details()).toEqual(['instagram.com · deniz']);
  });
});
