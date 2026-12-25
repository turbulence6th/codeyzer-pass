import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { InlineList } from '../../background/inline';
import { CONNECTING_DELAY_MS, createPanel, MIN_VISIBLE_MS } from '../../inline/panel';
import type { Refusal } from '../../inline/ui';

const ACCOUNTS = [
  { id: 'gh', title: 'GitHub', username: 'deniz' },
  { id: 'gh2', title: 'GitHub (iş)', username: '' },
];
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('alan içi hesap listesi', () => {
  let panel: HTMLElement;
  let list: InlineList;
  /** Tıklatma korumasının cevabı (ui.ts › createClickGuard; kuralları ui.test.ts'te). */
  let refusal: Refusal | undefined;
  let fillReply: unknown;
  const send = vi.fn(async (message: { type: string }): Promise<unknown> => {
    if (message.type === 'satir-ici-liste') return list;
    if (message.type === 'satir-ici-doldur') return fillReply;
    if (message.type === 'satir-ici-kilit-ac') {
      list = { state: 'acik', site: 'github.com', accounts: ACCOUNTS };
      return { ok: true };
    }
    return undefined;
  });

  beforeEach(() => {
    document.body.innerHTML = '<main id="panel"></main>';
    panel = document.getElementById('panel') as HTMLElement;
    list = { state: 'acik', site: 'github.com', accounts: ACCOUNTS };
    refusal = undefined;
    fillReply = { ok: true };
    send.mockClear();
  });

  const open = async (mode: 'giris' | 'kod' = 'giris') => {
    const view = createPanel(panel, { send: send as never, pageId: 'sayfa-1', mode, refusal: () => refusal });
    await view.load();
    return view;
  };
  const rows = () => Array.from(panel.querySelectorAll<HTMLButtonElement>('.hesap'));

  it('sitenin hesaplarını uygulamadaki gibi harf ve adla listeler', async () => {
    await open();
    expect(send).toHaveBeenCalledWith({ type: 'satir-ici-liste', pageId: 'sayfa-1' });
    expect(panel.querySelector('.baslik span')?.textContent).toBe('github.com');
    expect(rows().map((row) => row.textContent)).toEqual(['GGitHubdeniz', 'GGitHub (iş)Kullanıcı adı yok']);
  });

  it('bağlı sitenin hesabı kendi sitesiyle yazılır: kullanıcı hangi sitenin hesabını seçtiğini görür (CHROME_EKLENTISI.md 6.15)', async () => {
    list = {
      state: 'acik',
      site: 'steamcommunity.com',
      accounts: [
        { id: 't', title: 'Topluluk', username: 'deniz' },
        { id: 's', title: 'Steam', username: 'oyuncu', linkedSite: 'steampowered.com' },
        { id: 'p', title: 'Steam PIN', username: '', linkedSite: 'steampowered.com' },
      ],
    };
    await open();
    expect(rows().map((row) => row.querySelector('.kullanici')?.textContent)).toEqual(['deniz', 'oyuncu · steampowered.com', 'Kullanıcı adı yok · steampowered.com']);
  });

  it('masaüstünün cevabı gecikirse liste boş kalmaz, bağlanıldığı yazar; hızlı cevapta yazı çıkmaz (29 Kasım 2026)', async () => {
    vi.useFakeTimers();
    try {
      let answer: (reply: InlineList) => void = () => undefined;
      const slow = vi.fn((message: { type: string }) =>
        message.type === 'satir-ici-liste' ? new Promise<InlineList>((resolve) => (answer = resolve)) : Promise.resolve(undefined),
      );
      const loading = createPanel(panel, { send: slow as never, pageId: 'sayfa-1', mode: 'giris', refusal: () => undefined }).load();
      vi.advanceTimersByTime(CONNECTING_DELAY_MS - 1);
      expect(panel.textContent).toBe('');
      vi.advanceTimersByTime(1);
      expect(panel.textContent).toContain('Masaüstü uygulamasına bağlanılıyor…');
      answer({ state: 'acik', site: 'github.com', accounts: ACCOUNTS });
      await loading;
      expect(panel.textContent).not.toContain('bağlanılıyor');
      expect(rows()).toHaveLength(2);

      // Hızlı cevap: yazı hiç çıkmaz, zamanlayıcı da sonradan listeyi silmez
      panel.replaceChildren();
      await createPanel(panel, { send: send as never, pageId: 'sayfa-1', mode: 'giris', refusal: () => undefined }).load();
      vi.advanceTimersByTime(CONNECTING_DELAY_MS * 2);
      expect(panel.textContent).not.toContain('bağlanılıyor');
      expect(rows()).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('doğrulama kodu alanında istekler kod kipini taşır; hata ve boş liste kod için yazılır', async () => {
    list = { state: 'acik', site: 'github.com', accounts: [{ ...ACCOUNTS[0], otp: true }] };
    await open('kod');
    expect(send).toHaveBeenCalledWith({ type: 'satir-ici-liste', pageId: 'sayfa-1', mode: 'kod' });
    expect(rows().map((row) => row.textContent)).toEqual(['GGitHubdeniz · doğrulama kodu']);
    fillReply = { ok: false, reason: 'form-yok' };
    rows()[0].click();
    await flush();
    expect(send).toHaveBeenLastCalledWith({ type: 'satir-ici-doldur', pageId: 'sayfa-1', accountId: 'gh', mode: 'kod' });
    expect(panel.querySelector('.ipucu')?.textContent).toBe('Bu sayfada doğrulama kodu alanı bulunamadı.');

    list = { state: 'acik', site: 'github.com', accounts: [] };
    await open('kod');
    expect(panel.textContent).toContain('Bu sitede doğrulama kodu olan hesap yok.');
  });

  it('şifrelenmemiş sayfada güvenli sitenin hesabı uyarıyla gösterilir; ayrıca onaylanmadan doldurulmaz', async () => {
    let simdi = 10_000;
    vi.spyOn(performance, 'now').mockImplementation(() => simdi);
    list = { state: 'acik', site: 'github.com', accounts: [{ ...ACCOUNTS[0], unsecured: true }, ACCOUNTS[1]] };
    await open();
    expect(rows()[0].textContent).toContain('Şifrelenmemiş bağlantı');
    expect(rows()[1].textContent).not.toContain('Şifrelenmemiş bağlantı');

    rows()[0].click();
    await flush();
    expect(send).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'satir-ici-doldur' }));
    expect(panel.textContent).toContain('Bu sayfa şifrelenmemiş bağlantı kullanıyor');
    const yineDe = () => Array.from(panel.querySelectorAll<HTMLButtonElement>('button')).find((button) => button.textContent === 'Yine de doldur');

    // Çift tıklamanın ikincisi onaya denk gelmesin: onay da en az MIN_VISIBLE_MS görünür kalmalı
    yineDe()?.click();
    await flush();
    expect(send).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'satir-ici-doldur' }));
    simdi += MIN_VISIBLE_MS;
    yineDe()?.click();
    await flush();
    expect(send).toHaveBeenLastCalledWith({ type: 'satir-ici-doldur', pageId: 'sayfa-1', accountId: 'gh', allowUnsecured: true });
    vi.restoreAllMocks();
  });

  it('şifrelenmemiş bağlantı uyarısında vazgeçince liste geri gelir, bir şey doldurulmaz', async () => {
    list = { state: 'acik', site: 'github.com', accounts: [{ ...ACCOUNTS[0], unsecured: true }] };
    await open();
    rows()[0].click();
    await flush();
    Array.from(panel.querySelectorAll<HTMLButtonElement>('button')).find((button) => button.textContent === 'Vazgeç')?.click();
    await flush();
    expect(rows()).toHaveLength(1);
    expect(send).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'satir-ici-doldur' }));
  });

  it('form yazılanı başka bir siteye gönderiyorsa liste söyler; seçim önce onay ister (inceleme bulgusu H14)', async () => {
    let simdi = 10_000;
    vi.spyOn(performance, 'now').mockImplementation(() => simdi);
    list = { state: 'acik', site: 'github.com', accounts: ACCOUNTS, otherSite: 'toplayici.example' };
    await open();
    expect(panel.querySelector('.hedef')?.textContent).toBe('Bu form yazılanı toplayici.example sitesine gönderiyor.');

    rows()[0].click();
    await flush();
    expect(send).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'satir-ici-doldur' }));
    expect(panel.querySelector('.ana')?.textContent).toBe('Bu form başka bir siteye gönderiyor');
    expect(panel.querySelector('.ayrinti')?.textContent).toBe(
      'Bu sayfa github.com, ama form yazılanı toplayici.example sitesine gönderiyor. Sayfaya sonradan eklenmiş bir form olabilir: parolayı yalnız emin olduğun forma yaz.',
    );
    const buttons = () => Array.from(panel.querySelectorAll<HTMLButtonElement>('.eylemler button'), (button) => button.textContent);
    // Güvenli seçenek önde
    expect(buttons()).toEqual(['Vazgeç', 'Yine de doldur']);
    simdi += MIN_VISIBLE_MS;
    Array.from(panel.querySelectorAll<HTMLButtonElement>('button')).find((button) => button.textContent === 'Yine de doldur')?.click();
    await flush();
    expect(send).toHaveBeenLastCalledWith({ type: 'satir-ici-doldur', pageId: 'sayfa-1', accountId: 'gh', allowOtherSite: true });

    // Şifrelenmemiş sayfada güvenli sitenin hesabı: iki uyarı birlikte, iki onay birlikte
    list = { state: 'acik', site: 'github.com', accounts: [{ ...ACCOUNTS[0], unsecured: true }], otherSite: 'toplayici.example' };
    await open();
    rows()[0].click();
    await flush();
    expect(panel.querySelector('.ayrinti')?.textContent).toContain('Sayfa şifrelenmemiş bağlantı da kullanıyor');
    simdi += MIN_VISIBLE_MS;
    Array.from(panel.querySelectorAll<HTMLButtonElement>('button')).find((button) => button.textContent === 'Yine de doldur')?.click();
    await flush();
    expect(send).toHaveBeenLastCalledWith({ type: 'satir-ici-doldur', pageId: 'sayfa-1', accountId: 'gh', allowUnsecured: true, allowOtherSite: true });
    vi.restoreAllMocks();
  });

  it('liste açıldıktan sonra form başka siteye gönderecek şekilde değiştiyse doldurulmaz, liste söyler', async () => {
    await open();
    fillReply = { ok: false, reason: 'baska-site' };
    rows()[0].click();
    await flush();
    expect(panel.querySelector('.ipucu')?.textContent).toBe('Bu form başka bir siteye gönderiyor; parola yazılmadı.');
  });

  it('seçilen hesap sayfa kimliğiyle doldurulur', async () => {
    await open();
    rows()[0].click();
    await flush();
    expect(send).toHaveBeenLastCalledWith({ type: 'satir-ici-doldur', pageId: 'sayfa-1', accountId: 'gh' });
  });

  it('tıklatma koruması sağlanmadan hesap seçilmez; sebebi listede yazar (tıklatma hilesi, inceleme bulgusu H13)', async () => {
    await open();
    const hints: Array<[Refusal, string]> = [
      ['gorunmuyor', 'Liste tam görünmüyor; tekrar tıkla.'],
      ['yeni', 'Liste yeni açıldı ya da yer değiştirdi; tekrar tıkla.'],
      ['klavye', 'Klavyeyle seçmek için kutuda ↓ tuşuna bas.'],
    ];
    for (const [reason, text] of hints) {
      refusal = reason;
      rows()[0].click();
      await flush();
      expect(panel.querySelector('.ipucu')?.textContent).toBe(text);
    }
    expect(send).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'satir-ici-doldur' }));
    // İpucu tek satır: her reddedişte yenisiyle değişir
    expect(panel.querySelectorAll('.ipucu')).toHaveLength(1);
  });

  it('doldurma hatası listede gösterilir; sayfa değiştiyse liste kapanır', async () => {
    await open();
    fillReply = { ok: false, reason: 'form-yok' };
    rows()[0].click();
    await flush();
    expect(panel.querySelector('.ipucu')?.textContent).toBe('Bu sayfada giriş formu bulunamadı.');

    fillReply = { ok: false, reason: 'sayfa-degisti' };
    rows()[0].click();
    await flush();
    expect(send).toHaveBeenLastCalledWith({ type: 'satir-ici-kapat' });
  });

  it('kasa kilitliyse kilit açma düğmesi; açılınca hesaplar gelir', async () => {
    list = { state: 'kilitli', deviceName: 'MacBook Air', unlockLabel: 'Touch ID' };
    await open();
    const button = panel.querySelector<HTMLButtonElement>('.dugme') as HTMLButtonElement;
    expect(button.textContent).toBe('Touch ID ile aç');
    expect(panel.textContent).toContain('MacBook Air üzerindeki kasanın kilidini açınca');
    button.click();
    await flush();
    await flush();
    expect(send).toHaveBeenCalledWith({ type: 'satir-ici-kilit-ac' });
    expect(rows()).toHaveLength(2);
  });

  it('kilit açma düğmesi de liste tam görünür olmadan çalışmaz: sayfa kullanıcıya Touch ID ya da Windows Hello penceresi açtıramaz (inceleme bulgusu C9)', async () => {
    list = { state: 'kilitli', deviceName: 'MacBook Air', unlockLabel: 'Touch ID' };
    await open();
    const button = panel.querySelector<HTMLButtonElement>('.dugme') as HTMLButtonElement;
    refusal = 'gorunmuyor';
    button.click();
    refusal = 'yeni';
    button.click();
    await flush();
    expect(send).not.toHaveBeenCalledWith({ type: 'satir-ici-kilit-ac' });
    expect(button.disabled).toBe(false);
    expect(button.textContent).toBe('Touch ID ile aç');
    expect(panel.querySelector('.ipucu')?.textContent).toBe('Liste yeni açıldı ya da yer değiştirdi; tekrar tıkla.');

    refusal = undefined;
    button.click();
    await flush();
    await flush();
    expect(send).toHaveBeenCalledWith({ type: 'satir-ici-kilit-ac' });
    expect(rows()).toHaveLength(2);
  });

  it('hesap yok, eşleştirilmemiş, masaüstü kapalı, sürümler uyuşmuyor, hesaplar sığmıyor ve sayfa değişti durumları', async () => {
    list = { state: 'acik', site: 'github.com', accounts: [] };
    await open();
    expect(panel.textContent).toContain('Bu sitede kayıtlı hesap yok.');
    list = { state: 'eslesmemis' };
    await open();
    expect(panel.textContent).toContain('Bu tarayıcı bağlı değil.');
    // Chrome simgeyi Uzantılar menüsünde saklar
    expect(panel.textContent).toContain('Uzantılar');
    list = { state: 'kapali' };
    await open();
    expect(panel.textContent).toContain('uygulama açık değil.');
    // Eklenti uygulamadan önce kurulmuş olabilir: nereden indirileceği
    expect(panel.textContent).toContain('pass.codeyzer.com');
    list = { state: 'kasa-yok' };
    await open();
    expect(panel.textContent).toContain('Henüz kasa yok.');
    expect(panel.textContent).toContain('kasanı oluştur ya da telefonuna bağlan.');
    expect(panel.querySelector('button')).toBeNull();
    list = { state: 'uyumsuz' };
    await open();
    expect(panel.textContent).toContain('Codeyzer Pass bu isteği tanımadı.');
    expect(panel.textContent).toContain('Uygulamayı ve eklentiyi güncelle.');
    expect(panel.textContent).not.toContain('açık değil');
    // Sitenin hesapları tek cevaba sığmıyor: arama 20 sonuçla sınırlı, açılır pencerede çalışır (inceleme bulgusu C11)
    list = { state: 'buyuk' };
    await open();
    expect(panel.textContent).toContain('Bu sitede listeye sığmayacak kadar çok hesap var.');
    expect(panel.textContent).toContain('araç çubuğundaki Codeyzer Pass simgesinden ara');
    expect(panel.textContent).not.toContain('çalışmıyor');
    list = { state: 'sayfa-degisti' };
    await open();
    expect(send).toHaveBeenLastCalledWith({ type: 'satir-ici-kapat' });
  });

  it('hesap adı metin olarak yazılır, HTML olarak yorumlanmaz', async () => {
    list = { state: 'acik', site: 'github.com', accounts: [{ id: 'x', title: '<img src=x onerror=alert(1)>', username: '<b>deniz</b>' }] };
    await open();
    expect(panel.querySelector('img')).toBeNull();
    expect(panel.querySelector('.ad')?.textContent).toBe('<img src=x onerror=alert(1)>');
  });
});
