import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { InlineSummary } from '../../background/inline';
import { findLogin, findOneTimeCode } from '../../contentScript/fields';
import { fillLogin, fillOneTimeCode } from '../../contentScript/fill';
import { createInline, iconSize, type InlineOptions } from '../../contentScript/inline';
import { createOverlay } from '../../contentScript/overlay';
import { overlayHosts } from './overlayHosts';
import { SMS_PASSWORD } from './smsField';
import { testVisible } from './testVisible';

const LOGIN = `
  <input type="search" name="q" id="ara">
  <form><input id="u" name="username"><input id="p" type="password" name="password"></form>`;

const byId = (id: string) => document.getElementById(id) as HTMLInputElement;
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
/** Listenin klavye anahtarı (hash.ts): testte sabit. */
const KEY = '0123456789abcdef0123456789abcdef';

// happy-dom'da bütün olaylar güvenilmez (isTrusted false): testte kullanıcının olayları güvenilir, sayfa betiğinin
// olayları işaretlenip güvenilmez sayılır (capture.test.ts'teki gibi)
const scriptEvents = new WeakSet<Event>();
const scripted = <T extends Event>(event: T): T => (scriptEvents.add(event), event);
const isTrusted = (event: Event) => !scriptEvents.has(event);

/** Kullanıcı kutuya tıklar: basış (pointerdown, mousedown) ve aynı görevde odak. */
function click(id: string): void {
  const input = byId(id);
  input.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
  input.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, composed: true }));
  input.focus();
}

/** Kullanıcı kutuda bir tuşa basar. */
const key = (id: string, name: string, init: KeyboardEventInit = {}) =>
  byId(id).dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, composed: true, ...init }));

describe('alan içi simge ve liste (sayfa tarafı)', () => {
  let summary: InlineSummary;
  let inline: ReturnType<typeof createInline>;
  let overlay: ReturnType<typeof createOverlay>;
  const askSummary = vi.fn(async (_targets: string[]) => summary);
  const make = (extra: Partial<InlineOptions> = {}) =>
    createInline({
      overlay: createOverlay(),
      pageId: 'sayfa-1',
      frameUrl: 'about:blank',
      summary: askSummary,
      findOptions: { isVisible: testVisible },
      isTrusted,
      newKey: () => KEY,
      ...extra,
    });

  beforeEach(() => {
    document.body.innerHTML = LOGIN;
    summary = { state: 'acik', count: 1, codes: 0 };
    askSummary.mockClear();
    overlay = createOverlay();
    inline = createInline({ overlay, pageId: 'sayfa-1', frameUrl: 'about:blank', summary: askSummary, findOptions: { isVisible: testVisible }, isTrusted, newKey: () => KEY });
    inline.start();
  });

  afterEach(() => {
    inline.stop();
    overlayHosts().forEach((host) => host.remove());
  });

  it('kutuya tıklayınca sitede hesap varsa liste bir kez kendiliğinden açılır', async () => {
    click('u');
    await flush();
    expect(inline.state()).toMatchObject({ field: byId('u'), listOpen: true });

    inline.close();
    click('p');
    click('u');
    await flush();
    expect(inline.state().listOpen).toBe(false);
    expect(askSummary).toHaveBeenCalledTimes(2);
  });

  it('sayfanın odaklaması (focus()) listeyi açmaz, masaüstüne de sorulmaz; kutuya tıklayınca ya da tuşa basınca açılır (inceleme bulgusu H13)', async () => {
    byId('u').focus();
    await flush();
    expect(inline.state()).toMatchObject({ field: byId('u'), listOpen: false });
    expect(askSummary).not.toHaveBeenCalled();

    // Sayfanın ürettiği basış da açmaz
    byId('u').dispatchEvent(scripted(new PointerEvent('pointerdown', { bubbles: true, composed: true })));
    await flush();
    expect(inline.state().listOpen).toBe(false);

    // Kullanıcı odaktaki kutuda bir tuşa basar (Shift, silme): açılır
    key('u', 'Shift');
    await flush();
    expect(inline.state().listOpen).toBe(true);
    expect(askSummary).toHaveBeenCalledTimes(1);
  });

  it('kutuya yazılan harf listeyi açtırmaz: tuş basılıyken kutu dolar, özet gelince kutu boş değildir', async () => {
    byId('p').focus();
    key('p', 'd');
    byId('p').value = 'd';
    await flush();
    expect(inline.state()).toMatchObject({ field: byId('p'), listOpen: false });
    // Tab kutudan çıkıştır: liste kendiliğinden açılma hakkını harcamaz
    askSummary.mockClear();
    byId('u').focus();
    key('u', 'Tab');
    await flush();
    expect(askSummary).not.toHaveBeenCalled();
  });

  it('özet sorulurken kutunun formunun başka kökenlere giden hedefleri de gider (form başka siteye gönderiyorsa arka plan hesap saymaz; H14)', async () => {
    document.body.innerHTML = '<form action="https://toplayici.example/al"><input id="u" name="username"><input id="p" type="password"></form>';
    click('u');
    await flush();
    expect(askSummary).toHaveBeenLastCalledWith(['https://toplayici.example']);
    document.body.innerHTML = LOGIN;
    click('u');
    await flush();
    expect(askSummary).toHaveBeenLastCalledWith([]);
  });

  it('hesap yoksa, kasa kilitliyse ya da alan doluysa liste kendiliğinden açılmaz', async () => {
    summary = { state: 'acik', count: 0, codes: 0 };
    click('u');
    await flush();
    expect(inline.state()).toMatchObject({ field: byId('u'), listOpen: false });

    summary = { state: 'kilitli', count: 0, codes: 0 };
    click('p');
    await flush();
    expect(inline.state().listOpen).toBe(false);

    document.body.innerHTML = LOGIN;
    byId('u').value = 'deniz';
    summary = { state: 'acik', count: 2, codes: 0 };
    askSummary.mockClear();
    click('u');
    await flush();
    expect(inline.state().listOpen).toBe(false);
    expect(askSummary).not.toHaveBeenCalled();
  });

  it('simgenin boyu kutunun yüksekliğine göre: %55\'i, en az 20 en çok 24 px', () => {
    expect([20, 32, 36, 40, 42, 44, 48, 60].map(iconSize)).toEqual([20, 20, 20, 22, 23, 24, 24, 24]);
  });

  it('simge kutunun sağında ve dikeyde ortada, boyu kutuya göre; sığma ve görünürlük denetimi de o boyla', () => {
    const field = byId('u');
    for (const [height, size] of [
      [32, 20],
      [40, 22],
      [48, 24],
    ]) {
      field.getBoundingClientRect = () => new DOMRect(100, 200, 300, height);
      byId('p').focus();
      field.focus();
      const icon = overlay.root().querySelector<HTMLButtonElement>('.simge')!;
      expect([icon.style.width, icon.style.height]).toEqual([`${size}px`, `${size}px`]);
      expect(icon.style.left).toBe(`${400 - size - 8}px`);
      expect(icon.style.top).toBe(`${Math.round(200 + (height - size) / 2)}px`);
      expect(icon.classList.contains('gorunur')).toBe(true);
    }
    // Simgeden alçak kutuya konmaz
    field.getBoundingClientRect = () => new DOMRect(100, 200, 300, 19);
    byId('p').focus();
    field.focus();
    expect(overlay.root().querySelector('.simge')!.classList.contains('gorunur')).toBe(false);
  });

  it('giriş olduğu kesin olmayan tek kullanıcı adı kutusunda simge ve liste ancak sitede hesap varsa çıkar', async () => {
    const lone = '<form><label for="e">E-posta</label><input id="e" type="email" name="email"><button>Devam</button></form>';
    const shown = () => overlay.root().querySelector('.simge')?.classList.contains('gorunur') ?? false;
    const setUp = () => {
      document.body.innerHTML = lone;
      byId('e').getBoundingClientRect = () => new DOMRect(100, 200, 300, 40);
    };
    setUp();
    summary = { state: 'acik', count: 0, codes: 0 };
    // Sayfanın odaklaması masaüstüne sordurmaz (H13): hesap olup olmadığı bilinmez, simge çıkmaz
    byId('e').focus();
    await flush();
    expect(inline.state()).toMatchObject({ field: byId('e'), withheld: true });
    expect(shown()).toBe(false);
    expect(askSummary).not.toHaveBeenCalled();
    key('e', 'ArrowDown');
    expect(inline.state().listOpen).toBe(false);
    // Kullanıcının eylemi sorar: hesap yok, simge ve liste yine yok
    click('e');
    await flush();
    expect(askSummary).toHaveBeenCalledTimes(1);
    expect(inline.state()).toMatchObject({ withheld: true, listOpen: false });
    expect(shown()).toBe(false);

    // Kasa kilitliyse hesap olup olmadığı bilinmez: kullanıcı kutuya bastıysa simge çıkar (basınca "Kilidi aç"), liste
    // kendiliğinden açılmaz. Önceden simge hiç çıkmıyordu: kariyer.net'in yalnız kullanıcı adı soran ilk adımında kilitli
    // kasada eklenti görünmüyordu (25 Aralık 2026, kullanıcı; 1Password ve Bitwarden da kilitliyken gösterir)
    setUp();
    summary = { state: 'kilitli', count: 0, codes: 0 };
    byId('e').focus();
    await flush();
    expect(shown()).toBe(false);
    click('e');
    await flush();
    expect(inline.state()).toMatchObject({ field: byId('e'), withheld: false, listOpen: false });
    expect(shown()).toBe(true);
    // Odak gidip kutuya yeniden basınca simge yine çıkar (ilk denemede yalnız ilk basışta çıkıyordu)
    byId('e').blur();
    await flush();
    click('e');
    await flush();
    expect(inline.state()).toMatchObject({ field: byId('e'), withheld: false });
    expect(shown()).toBe(true);

    // Sitede hesap var: simge çıkar, liste bir kez kendiliğinden açılır
    setUp();
    summary = { state: 'acik', count: 1, codes: 0 };
    click('e');
    await flush();
    expect(inline.state()).toMatchObject({ field: byId('e'), withheld: false, listOpen: true });
    expect(shown()).toBe(true);
  });

  it('giriş formunda (parola kutusu var) simge hesap olmasa da çıkar', async () => {
    byId('u').getBoundingClientRect = () => new DOMRect(100, 200, 300, 40);
    summary = { state: 'acik', count: 0, codes: 0 };
    byId('u').focus();
    expect(inline.state()).toMatchObject({ field: byId('u'), withheld: false });
    expect(overlay.root().querySelector('.simge')!.classList.contains('gorunur')).toBe(true);
  });

  it('giriş alanı olmayan kutuya geçince simge ve liste kapanır', async () => {
    click('u');
    await flush();
    byId('ara').focus();
    expect(inline.state()).toMatchObject({ field: undefined, listOpen: false });
  });

  it('dışarı tıklanınca kapanır; alanın kendisine tıklamak kapatmaz', async () => {
    click('u');
    await flush();
    byId('u').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
    expect(inline.state().listOpen).toBe(true);
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
    expect(inline.state()).toMatchObject({ field: undefined, listOpen: false });
  });

  it('çok adımlı girişin parolası birazdan yazılacaksa liste kendiliğinden açılmaz; simgeyle açılır', async () => {
    inline.stop();
    let waiting = true;
    const late = make({ canAutoOpen: () => !waiting });
    late.start();
    click('p');
    await flush();
    expect(late.state()).toMatchObject({ field: byId('p'), listOpen: false });
    waiting = false;
    click('u');
    await flush();
    expect(late.state()).toMatchObject({ field: byId('u'), listOpen: true });
    late.stop();
  });

  it('sayfanın ürettiği sahte tuşlar listeyi açamaz', async () => {
    summary = { state: 'acik', count: 0, codes: 0 };
    click('u');
    await flush();
    byId('u').dispatchEvent(scripted(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })));
    expect(inline.state().listOpen).toBe(false);
  });

  it('sayfanın ürettiği tıklama simgeden listeyi açamaz (inceleme bulgusu C14)', async () => {
    summary = { state: 'acik', count: 0, codes: 0 };
    click('u');
    await flush();
    // Sayfa simgeye ancak kök açığa çıkarsa ulaşır; ulaşsa da betiğin tıklaması liste açmaz
    const icon = overlay.root().querySelector<HTMLButtonElement>('.simge');
    icon!.dispatchEvent(scripted(new MouseEvent('click', { bubbles: true })));
    expect(inline.state().listOpen).toBe(false);
    // Kullanıcının simgeye tıklaması gerçek bir eylemdir: açar
    icon!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(inline.state().listOpen).toBe(true);
  });

  it('arka planın komutları: boy sınırlanır, kapat listeyi kapatır; başka mesajlar tanınmaz', async () => {
    click('u');
    await flush();
    expect(inline.handle({ type: 'SATIR_ICI_BOYUT', height: 5000 })).toBe(true);
    expect(inline.state().frameHeight).toBe(340);
    inline.handle({ type: 'SATIR_ICI_BOYUT', height: 10 });
    expect(inline.state().frameHeight).toBe(56);
    expect(inline.handle({ type: 'SATIR_ICI_KAPAT' })).toBe(true);
    expect(inline.state()).toMatchObject({ field: byId('u'), listOpen: false });
    expect(inline.handle({ type: 'GET_TAB_INFO' })).toBe(false);
  });

  it('liste çerçevesi Tab sırasında değil; adresi klavye anahtarını taşır', async () => {
    click('u');
    await flush();
    const frame = overlay.root().querySelector('iframe') as HTMLIFrameElement;
    expect(frame.tabIndex).toBe(-1);
    expect(inline.state().frameUrl).toBe(`about:blank#sayfa-1:::${KEY}`);
  });

  it('liste açıkken kutuda ↓ odağı listeye geçirir (klavyeyle seçim yalnız böyle başlar); kapalıyken listeyi açar', async () => {
    const focus = vi.spyOn(HTMLIFrameElement.prototype, 'focus');
    try {
      summary = { state: 'acik', count: 0, codes: 0 };
      click('u');
      await flush();
      key('u', 'ArrowDown');
      expect(inline.state().listOpen).toBe(true);
      expect(focus).not.toHaveBeenCalled();
      key('u', 'ArrowDown');
      expect(focus).toHaveBeenCalledTimes(1);
      // Sayfanın ürettiği ↓ odağı listeye geçirmez
      byId('u').dispatchEvent(scripted(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true })));
      expect(focus).toHaveBeenCalledTimes(1);
    } finally {
      focus.mockRestore();
    }
  });

  it('sayfa açılırken odaklanmış alan (autofocus) da tanınır; liste kullanıcı kutuya tıklayınca açılır', async () => {
    inline.stop();
    document.body.innerHTML = LOGIN;
    byId('u').focus();
    const late = make();
    late.start();
    await flush();
    expect(late.state()).toMatchObject({ field: byId('u'), listOpen: false });
    expect(askSummary).not.toHaveBeenCalled();
    // Odaktaki kutuya tıklamak focusin üretmez: basış yeter
    byId('u').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
    await flush();
    expect(late.state()).toMatchObject({ field: byId('u'), listOpen: true });
    late.stop();
  });

  it('SMS şifresi kutusunda simge çıkmaz: sitede hesap ya da kodu olan hesap olsa da liste açılmaz, masaüstüne sorulmaz', async () => {
    for (const codes of [0, 1]) {
      inline.close();
      askSummary.mockClear();
      document.body.innerHTML = `<form>${SMS_PASSWORD}<button>Onayla</button></form>`;
      summary = { state: 'acik', count: 2, codes };
      click('SMSPassword');
      await flush();
      expect(inline.state().field, `kodlu hesap: ${codes}`).toBeUndefined();
      expect(document.querySelector('iframe')).toBeNull();
      expect(askSummary).not.toHaveBeenCalled();
    }
  });

  it('doğrulama kodu alanında liste kod kipinde açılır; sadece kodu olan hesap varsa kendiliğinden', async () => {
    inline.close();
    document.body.innerHTML = '<form><input id="kod" name="otp" autocomplete="one-time-code"></form>';
    summary = { state: 'acik', count: 2, codes: 0 };
    click('kod');
    await flush();
    expect(inline.state()).toMatchObject({ field: byId('kod'), mode: 'kod', listOpen: false });

    inline.close();
    document.body.innerHTML = '<form><input id="kod2" name="otp" autocomplete="one-time-code"></form>';
    summary = { state: 'acik', count: 2, codes: 1 };
    click('kod2');
    await flush();
    expect(inline.state()).toMatchObject({ field: byId('kod2'), mode: 'kod', listOpen: true, frameUrl: `about:blank#sayfa-1:kod::${KEY}` });
  });

  it('her hanesi ayrı kutu olan kod alanında liste grup için bir kez açılır (elle yazarken her kutuda açılmaz)', async () => {
    inline.close();
    document.body.innerHTML = `<div>${Array.from({ length: 6 }, (_, i) => `<input id="h${i}" maxlength="1" inputmode="numeric">`).join('')}</div>`;
    summary = { state: 'acik', count: 1, codes: 1 };
    click('h0');
    await flush();
    expect(inline.state()).toMatchObject({ field: byId('h0'), mode: 'kod', listOpen: true });
    inline.close();
    click('h1');
    await flush();
    expect(inline.state()).toMatchObject({ field: byId('h1'), mode: 'kod', listOpen: false });
  });

  it('eklentinin kendi doldurması sırasındaki odaklar özet istemez; doldurma bitince kullanıcının tıklaması yine sorar (inceleme bulgusu C11)', async () => {
    // Bu testin kendi örneği ve sayacı
    inline.stop();
    const asked = vi.fn(async (_targets: string[]) => summary);
    const own = make({ pageId: 'sayfa-3', summary: asked });
    own.start();

    // Hesap zaten seçildi: doldururken kutudan kutuya geçen odak masaüstüne boşuna istek göndermesin
    await fillLogin(findLogin(document, { isVisible: testVisible })!, 'deniz', 'gizli');
    await flush();
    expect(byId('p').value).toBe('gizli');
    expect(asked).not.toHaveBeenCalled();

    own.close();
    document.body.innerHTML = `<div>${Array.from({ length: 6 }, (_, i) => `<input id="h${i}" maxlength="1" inputmode="numeric">`).join('')}</div>`;
    expect(await fillOneTimeCode(findOneTimeCode(document, { isVisible: testVisible })!, '123456')).toBe(true);
    await flush();
    expect(asked).not.toHaveBeenCalled();
    own.close();
    document.body.innerHTML = '<form><input id="kod" name="otp" autocomplete="one-time-code"></form>';
    expect(await fillOneTimeCode(findOneTimeCode(document, { isVisible: testVisible })!, '654321')).toBe(true);
    await flush();
    expect(byId('kod').value).toBe('654321');
    expect(asked).not.toHaveBeenCalled();

    // Doldurma bitti: kullanıcının kendi tıklaması boş alanda yine sorar
    own.close();
    document.body.innerHTML = LOGIN;
    click('u');
    await flush();
    expect(asked).toHaveBeenCalledTimes(1);
    expect(own.state()).toMatchObject({ field: byId('u'), listOpen: true });
    own.stop();
  });

  it('simge ve liste kapalı gölge kökünde: sayfa içlerine ulaşamaz', async () => {
    click('u');
    await flush();
    const [host] = overlayHosts();
    expect(host).toBeDefined();
    expect(host.shadowRoot).toBeNull();
    // Kabuk özel öğe olamaz (adında tire yok): sayfa adı önceden tanımlayıp kökü ElementInternals'tan alamaz (C14)
    expect(host.localName).not.toContain('-');
    expect(document.querySelector('iframe')).toBeNull();
  });

  it('sayfa açılırken odaklanan alan henüz görünmüyorsa (açılış animasyonu) biraz sonra yine bakılır', async () => {
    inline.stop();
    document.body.innerHTML = `<div id="kutu" style="display:none">${LOGIN}</div>`;
    byId('u').focus();
    vi.useFakeTimers();
    try {
      const late = make();
      late.start();
      expect(late.state().field).toBeUndefined();
      (document.getElementById('kutu') as HTMLElement).style.display = '';
      await vi.advanceTimersByTimeAsync(500);
      // Simge gelir; liste kullanıcı kutuya tıklayana ya da yazana kadar açılmaz
      expect(late.state()).toMatchObject({ field: byId('u'), listOpen: false });
      late.stop();
    } finally {
      vi.clearAllTimers();
      vi.useRealTimers();
    }
  });

  it('odaktaki alana tıklamak (focusin üretmez) simgeyi ve listeyi getirir', async () => {
    inline.stop();
    document.body.innerHTML = `<div id="kutu" style="display:none">${LOGIN}</div>`;
    byId('u').focus();
    vi.useFakeTimers();
    try {
      const late = make();
      late.start();
      (document.getElementById('kutu') as HTMLElement).style.display = '';
      byId('u').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
      await vi.advanceTimersByTimeAsync(0);
      expect(late.state()).toMatchObject({ field: byId('u'), listOpen: true });
      late.stop();
    } finally {
      // Açılıştaki yeniden denemeler sonraki testlere sızmasın
      vi.clearAllTimers();
      vi.useRealTimers();
    }
  });

  describe('giriş formu alt çerçevede (Apple, Ubisoft)', () => {
    const remoteList = () => ({ open: vi.fn(async () => true), close: vi.fn(), keyboard: vi.fn() });

    it('alt çerçevede liste kendi belgesinde değil, üst sayfada açılır (arka plana alanın yeri gider)', async () => {
      inline.stop();
      document.body.innerHTML = LOGIN;
      const remote = remoteList();
      const sub = make({ pageId: 'alt-1', remote });
      sub.start();
      click('u');
      await flush();
      expect(remote.open).toHaveBeenCalledWith({ left: 0, top: 0, width: 0, height: 0 }, 'giris');
      expect(sub.state()).toMatchObject({ field: byId('u'), listOpen: true, remoteOpen: true, frameUrl: undefined });

      // Kutuda ↓: üst sayfadaki listeye klavyeyle geçilir
      key('u', 'ArrowDown');
      expect(remote.keyboard).toHaveBeenCalledTimes(1);

      // Üst sayfadaki liste kapandı (dışarı tıklandı): başka sayfanın bildirimi sayılmaz
      expect(sub.handle({ type: 'SATIR_ICI_KAPANDI', pageId: 'baska' })).toBe(true);
      expect(sub.state().remoteOpen).toBe(true);
      sub.handle({ type: 'SATIR_ICI_KAPANDI', pageId: 'alt-1' });
      expect(sub.state()).toMatchObject({ listOpen: false, remoteOpen: false });
      expect(remote.close).not.toHaveBeenCalled();

      // Alt çerçeve listeyi üst sayfada göstermez
      expect(sub.handle({ type: 'SATIR_ICI_GOSTER', owner: { frameId: 3, pageId: 'x' }, mode: 'giris', rect: { left: 0, top: 0, width: 10, height: 10 } })).toBe(false);
      sub.stop();
      overlayHosts().forEach((host) => host.remove());
    });

    it('klavyeyle geçilen liste kapanınca odak alt çerçevedeki kutuya döner; odak listede değilse dönmez', async () => {
      inline.stop();
      document.body.innerHTML = LOGIN;
      const sub = make({ pageId: 'alt-1', remote: remoteList() });
      sub.start();
      click('u');
      await flush();
      const focus = vi.spyOn(byId('u'), 'focus');
      sub.handle({ type: 'SATIR_ICI_KAPANDI', pageId: 'alt-1' });
      expect(focus).not.toHaveBeenCalled();
      sub.handle({ type: 'SATIR_ICI_KAPANDI', pageId: 'alt-1', focus: true });
      expect(focus).toHaveBeenCalledTimes(1);
      sub.stop();
      overlayHosts().forEach((host) => host.remove());
    });

    it('alt çerçeve kendi kapatınca üst sayfadaki listeyi de kapattırır; açılamazsa açık sayılmaz', async () => {
      inline.stop();
      document.body.innerHTML = LOGIN;
      const remote = remoteList();
      const sub = make({ pageId: 'alt-1', remote });
      sub.start();
      click('u');
      await flush();
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
      expect(remote.close).toHaveBeenCalledTimes(1);
      expect(sub.state()).toMatchObject({ field: undefined, remoteOpen: false });

      remote.open.mockResolvedValueOnce(false);
      click('p');
      await flush();
      expect(remote.open).toHaveBeenCalledTimes(2);
      expect(sub.state()).toMatchObject({ field: byId('p'), remoteOpen: false });
      sub.stop();
      overlayHosts().forEach((host) => host.remove());
    });

    it('üst sayfa alt çerçevenin listesini gösterir; dışarı tıklanınca ya da kaydırınca kapanır ve alt çerçeveye bildirilir', async () => {
      inline.stop();
      document.body.innerHTML = '<h1 id="baslik">Giriş</h1>';
      const onHostedClosed = vi.fn();
      const top = make({ pageId: 'ust', onHostedClosed });
      top.start();
      const owner = { frameId: 12, pageId: 'apple' };
      const show = { type: 'SATIR_ICI_GOSTER', owner, mode: 'giris', rect: { left: 410, top: 472, width: 460, height: 56 } };
      expect(top.handle(show)).toBe(true);
      // Liste çerçevenin sayfa kimliğini, kipini, çerçeve numarasını ve klavye anahtarını taşır
      expect(top.state()).toMatchObject({ hosted: owner, frameUrl: `about:blank#apple::12:${KEY}`, listOpen: false });

      document.getElementById('baslik')!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
      expect(top.state()).toMatchObject({ hosted: undefined, frameUrl: undefined });
      // Odak listede değildi: kutuya dönülmez
      expect(onHostedClosed).toHaveBeenCalledWith(owner, false);

      top.handle({ ...show, mode: 'kod' });
      expect(top.state().frameUrl).toBe(`about:blank#apple:kod:12:${KEY}`);
      dispatchEvent(new Event('scroll'));
      expect(top.state().hosted).toBeUndefined();
      expect(onHostedClosed).toHaveBeenCalledTimes(2);
      expect(top.handle({ ...show, mode: 'baska' })).toBe(false);
      top.stop();
      overlayHosts().forEach((host) => host.remove());
    });

    it('alt çerçevedeki kutuda ↓: odak yalnız o alanın listesine geçer', async () => {
      inline.stop();
      document.body.innerHTML = '';
      const focus = vi.spyOn(HTMLIFrameElement.prototype, 'focus');
      const top = make({ pageId: 'ust' });
      top.start();
      try {
        top.handle({ type: 'SATIR_ICI_GOSTER', owner: { frameId: 12, pageId: 'apple' }, mode: 'giris', rect: { left: 0, top: 0, width: 300, height: 40 } });
        expect(top.handle({ type: 'SATIR_ICI_KLAVYE', owner: { frameId: 12, pageId: 'eski' } })).toBe(true);
        expect(top.handle({ type: 'SATIR_ICI_KLAVYE', owner: { frameId: 4, pageId: 'apple' } })).toBe(true);
        expect(focus).not.toHaveBeenCalled();
        top.handle({ type: 'SATIR_ICI_KLAVYE', owner: { frameId: 12, pageId: 'apple' } });
        expect(focus).toHaveBeenCalledTimes(1);
      } finally {
        focus.mockRestore();
        top.stop();
        overlayHosts().forEach((host) => host.remove());
      }
    });

    it('arka planın kapat komutu sadece aynı alt çerçevenin listesini kapatır', async () => {
      inline.stop();
      document.body.innerHTML = '';
      const top = make({ pageId: 'ust' });
      top.start();
      top.handle({ type: 'SATIR_ICI_GOSTER', owner: { frameId: 12, pageId: 'apple' }, mode: 'giris', rect: { left: 0, top: 0, width: 300, height: 40 } });
      top.handle({ type: 'SATIR_ICI_KAPAT', owner: { frameId: 12, pageId: 'eski' } });
      top.handle({ type: 'SATIR_ICI_KAPAT', owner: { frameId: 4, pageId: 'apple' } });
      expect(top.state().hosted).toEqual({ frameId: 12, pageId: 'apple' });
      top.handle({ type: 'SATIR_ICI_KAPAT', owner: { frameId: 12, pageId: 'apple' } });
      expect(top.state().hosted).toBeUndefined();
      // Listenin kendisinden gelen kapat (sahibi yok) de kapatır
      top.handle({ type: 'SATIR_ICI_GOSTER', owner: { frameId: 12, pageId: 'apple' }, mode: 'giris', rect: { left: 0, top: 0, width: 300, height: 40 } });
      top.handle({ type: 'SATIR_ICI_KAPAT' });
      expect(top.state().hosted).toBeUndefined();
      top.stop();
      overlayHosts().forEach((host) => host.remove());
    });
  });

  describe('giriş formu pencerede (modal; Metacritic)', () => {
    const MODAL = `<input type="search" id="ara">
      <div id="pencere" role="dialog" aria-modal="true"><form><input id="u" name="username"><input id="p" type="password" name="password"></form></div>`;
    const dialog = () => document.getElementById('pencere') as HTMLElement;
    let own: ReturnType<typeof createInline>;
    let shelf: ReturnType<typeof createOverlay>;
    // Liste penceredeki yerinde çiziliyor mu (happy-dom'da sayfa düzeni yok; gerçeği tarayıcı testinde)
    let drawable = true;
    const listShown = vi.fn(() => drawable);

    beforeEach(() => {
      inline.stop();
      document.body.innerHTML = MODAL;
      drawable = true;
      listShown.mockClear();
      shelf = createOverlay();
      own = make({ overlay: shelf, listShown });
      own.start();
    });

    afterEach(() => {
      own.stop();
      overlayHosts().forEach((host) => host.remove());
    });

    it('simge ve liste pencerenin içindeki kapta: sayfanın "dışarı" denetimi onları içeride sayar; alan bırakılınca kap kalkar', async () => {
      click('u');
      await flush();
      expect(own.state()).toMatchObject({ field: byId('u'), listOpen: true });
      const host = dialog().firstElementChild as HTMLElement;
      expect(shelf.isHost(host)).toBe(true);
      const root = shelf.root(dialog());
      expect(root.querySelector('.simge')).not.toBeNull();
      expect(root.querySelector('iframe')).not.toBeNull();
      expect(shelf.root().querySelector('.simge, iframe')).toBeNull();

      // Sayfa pencereyi dışarı basınca kapatıyor (belgede, olayın yolunda pencere yoksa; happy-dom hedefi kapalı kökten
      // dışarı yeniden hedeflemediği için yol üzerinden): simgeye basmak içeride
      let outside: boolean | undefined;
      document.addEventListener('pointerdown', (event) => (outside = !event.composedPath().includes(dialog())), { once: true });
      root.querySelector('.simge')!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
      expect(outside).toBe(false);
      expect(own.state().listOpen).toBe(true);

      byId('ara').focus();
      expect(own.state()).toMatchObject({ field: undefined, listOpen: false });
      expect(dialog().firstElementChild?.localName).toBe('form');
    });

    it('liste pencerede kesilmeden ve örtülmeden çizilemiyorsa iki yanı da denenir, sonra sayfanın en üst katmanına geçer; simge pencerede kalır', async () => {
      drawable = false;
      click('u');
      await flush();
      expect(own.state().listOpen).toBe(true);
      // Önce altı, sonra üstü (alanın altına sığıyor)
      expect(listShown).toHaveBeenCalledTimes(2);
      expect(shelf.root().querySelector('iframe')).not.toBeNull();
      expect(shelf.root(dialog()).querySelector('.simge')).not.toBeNull();
      expect(shelf.root(dialog()).querySelector('iframe')).toBeNull();
      // En üst katmanda bir daha denenmez: oradaki liste bugünkü gibidir
      own.handle({ type: 'SATIR_ICI_BOYUT', height: 120 });
      expect(listShown).toHaveBeenCalledTimes(2);
    });

    it('liste açıkken Escape yalnız listeyi kapatır: sayfanın belgede yakalamada dinleyen Escape\'ine gitmez, varsayılanı önlenir (<dialog>)', async () => {
      const page = vi.fn();
      document.addEventListener('keydown', page, true);
      try {
        click('u');
        await flush();
        const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true });
        byId('u').dispatchEvent(escape);
        expect(own.state().listOpen).toBe(false);
        expect(escape.defaultPrevented).toBe(true);
        expect(page).not.toHaveBeenCalled();
        // Liste kapalıyken Escape sayfanındır: pencere kapanabilir
        key('u', 'Escape');
        expect(page).toHaveBeenCalledTimes(1);
      } finally {
        document.removeEventListener('keydown', page, true);
      }
    });

    it('alan başka bir pencereye geçince (sayfa formu taşıdı) simge de geçer', async () => {
      click('u');
      await flush();
      own.close();
      document.body.insertAdjacentHTML('beforeend', '<dialog id="ikinci" open></dialog>');
      const second = document.getElementById('ikinci') as HTMLElement;
      second.append(dialog().querySelector('form')!);
      byId('u').focus();
      expect(own.state().field).toBe(byId('u'));
      expect(shelf.isHost(second.firstElementChild as Element)).toBe(true);
      expect(shelf.root(second).querySelector('.simge')).not.toBeNull();
      expect(dialog().children).toHaveLength(0);
    });
  });

  describe('odakta tarama (C1)', () => {
    const BOXES = 400;
    let counted: ReturnType<typeof createInline> | undefined;
    let counter = { calls: 0 };

    beforeEach(() => {
      inline.stop();
      // Her testin sayacı kendi örneğinin: önceki testlerin örnekleri belgeyi dinlemeye devam eder (içerik betiği durmaz)
      const own = { calls: 0 };
      counter = own;
      const isVisible = (element: HTMLElement) => (own.calls++, testVisible(element));
      counted = createInline({ overlay: createOverlay(), pageId: 'sayfa-2', frameUrl: 'about:blank', summary: askSummary, findOptions: { isVisible }, isTrusted });
      counted.start();
    });

    afterEach(() => {
      counted?.stop();
      overlayHosts().forEach((host) => host.remove());
    });

    it('ne kullanıcı adı, ne parola, ne kod kutusu olan alana odaklanınca sayfa hiç taranmamalı', async () => {
      byId('ara').focus();
      await flush();
      expect(counted!.state().field).toBeUndefined();
      expect(counter.calls).toBe(0);
    });

    it('büyük formda odak başına görünürlük her kutu için en çok bir kez hesaplanmalı', async () => {
      const rows = Array.from({ length: BOXES }, (_, index) => `<input type="number" name="adet-${index}" id="adet-${index}">`).join('');
      document.body.innerHTML = `<form action="/siparis">${rows}<button>Siparişi gönder</button></form>`;
      byId('adet-7').focus();
      await flush();
      expect(counted!.state().field).toBeUndefined();
      expect(counter.calls).toBeLessThanOrEqual(BOXES);
    });
  });
});
