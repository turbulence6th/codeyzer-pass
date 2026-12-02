import { beforeEach, describe, expect, it } from 'vitest';
import { createPageHandler, isPageRequest, newPageId, siteNameOf } from '../../contentScript/messages';
import { testVisible } from './testVisible';

const LOGIN_FORM = '<form><input name="username"><input type="password" name="password"></form>';
const byName = (name: string) => document.querySelector(`[name="${name}"]`) as HTMLInputElement;

describe('içerik betiği mesajları', () => {
  const handle = createPageHandler('sayfa-1', { isVisible: testVisible });

  beforeEach(() => {
    document.head.innerHTML = '';
    document.body.innerHTML = '';
  });

  it('sadece tanınan istekler kabul edilir', () => {
    expect(isPageRequest({ type: 'GET_TAB_INFO' })).toBe(true);
    expect(isPageRequest({ type: 'FILL_LOGIN_FORM', pageId: 'x', username: 'u', password: 'p' })).toBe(true);
    expect(isPageRequest({ type: 'FILL_LOGIN_FORM', username: 'u', password: 'p' })).toBe(false);
    expect(isPageRequest({ type: 'FILL_LOGIN_FORM', pageId: 'x', username: 'u', password: 1 })).toBe(false);
    expect(isPageRequest({ type: 'BILINMEYEN' })).toBe(false);
    expect(isPageRequest(null)).toBe(false);
    expect(handle({ type: 'BILINMEYEN' })).toBeUndefined();
  });

  it('sayfa bilgisi: sayfa kimliği, adres, site adı ve forma o an yazılmış değerler', () => {
    document.head.innerHTML = '<meta property="og:site_name" content="  GitHub  ">';
    document.body.innerHTML = LOGIN_FORM;
    byName('username').value = 'deniz';
    byName('password').value = 'gizli';

    expect(handle({ type: 'GET_TAB_INFO' })).toEqual({
      success: true,
      pageId: 'sayfa-1',
      url: location.href,
      siteName: 'GitHub',
      username: 'deniz',
      password: 'gizli',
      login: 'parola',
    });
  });

  it('sayfa kimliği (arka planın doğrulaması): yalnız kimlik ve adres; form taranmaz, yazılı parola dönmez (inceleme bulgusu C11)', () => {
    document.body.innerHTML = LOGIN_FORM;
    byName('username').value = 'deniz';
    byName('password').value = 'gizli';
    expect(isPageRequest({ type: 'GET_PAGE_ID' })).toBe(true);
    expect(handle({ type: 'GET_PAGE_ID' })).toEqual({ success: true, pageId: 'sayfa-1', url: location.href });
  });

  it('sayfa bilgisi formun ne kadarının göründüğünü söyler: parola alanı, sadece kullanıcı adı ya da form yok', () => {
    document.body.innerHTML = '<form><input name="username" autocomplete="username"><button>Devam</button></form>';
    expect(handle({ type: 'GET_TAB_INFO' })).toMatchObject({ login: 'kullanici-adi' });
    document.body.innerHTML = '<p>Giriş yok</p>';
    expect(handle({ type: 'GET_TAB_INFO' })).not.toHaveProperty('login');
  });

  it('site adı: og:site_name, yoksa application-name; uzun başlıklar site adı sayılmaz', () => {
    document.head.innerHTML = '<meta name="application-name" content="Trendyol">';
    expect(siteNameOf(document)).toBe('Trendyol');
    document.head.innerHTML = `<meta property="og:site_name" content="${'Uzun bir pazarlama başlığı '.repeat(3)}">`;
    expect(siteNameOf(document)).toBeUndefined();
  });

  it('doldurma isteği başka bir sayfanın kimliğini taşıyorsa parola yazılmaz', async () => {
    document.body.innerHTML = LOGIN_FORM;
    expect(await handle({ type: 'FILL_LOGIN_FORM', pageId: 'onceki-sayfa', username: 'deniz', password: 'gizli' })).toEqual({
      success: false,
      reason: 'sayfa-degisti',
    });
    expect(byName('password').value).toBe('');
  });

  it('bu sayfanın kimliğiyle doldurur; form yoksa form-yok', async () => {
    document.body.innerHTML = LOGIN_FORM;
    expect(await handle({ type: 'FILL_LOGIN_FORM', pageId: 'sayfa-1', username: 'deniz', password: 'gizli' })).toEqual({ success: true });
    expect(byName('password').value).toBe('gizli');

    document.body.innerHTML = '<p>Giriş formu yok</p>';
    expect(await handle({ type: 'FILL_LOGIN_FORM', pageId: 'sayfa-1', username: 'deniz', password: 'gizli' })).toEqual({
      success: false,
      reason: 'form-yok',
    });
  });

  it('sayfada sadece kullanıcı adı kutusu varsa (çok adımlı girişin ilk adımı) cevap bunu söyler', async () => {
    document.body.innerHTML = '<form><input name="email" autocomplete="username"></form>';
    expect(await handle({ type: 'FILL_LOGIN_FORM', pageId: 'sayfa-1', username: 'deniz', password: 'gizli' })).toEqual({ success: true, usernameOnly: true });
    expect(byName('email').value).toBe('deniz');
  });

  it('parola adımında sadece boş parola kutusu yazılır; dolu kullanıcı adı kutusuna dokunulmaz', async () => {
    const secondStep = { type: 'FILL_LOGIN_FORM', pageId: 'sayfa-1', username: 'deniz', password: 'gizli', secondStep: true } as const;
    document.body.innerHTML = LOGIN_FORM;
    byName('username').value = 'duzeltilmis';
    expect(await handle(secondStep)).toEqual({ success: true });
    expect(byName('username').value).toBe('duzeltilmis');
    expect(byName('password').value).toBe('gizli');

    // Boş kullanıcı adı kutusu yazılır
    document.body.innerHTML = LOGIN_FORM;
    expect(await handle(secondStep)).toEqual({ success: true });
    expect(byName('username').value).toBe('deniz');

    // Kullanıcı parolayı bu arada kendisi yazdıysa ya da parola kutusu yoksa yazılmaz
    document.body.innerHTML = LOGIN_FORM;
    byName('password').value = 'elle';
    expect(await handle(secondStep)).toEqual({ success: false, reason: 'form-yok' });
    expect(byName('password').value).toBe('elle');
    document.body.innerHTML = '<form><input name="email" autocomplete="username"></form>';
    expect(await handle(secondStep)).toEqual({ success: false, reason: 'form-yok' });
    expect(byName('email').value).toBe('');
    expect(isPageRequest({ ...secondStep, secondStep: 'evet' })).toBe(false);
  });

  describe('doldurma kutunun formuna gider, formun hedefine bakılır (inceleme bulgusu H14)', () => {
    // Sayfaya eklenmiş, giriş ipuçlarıyla daha yüksek puan alan ve başka siteye gönderen form
    const TWO_FORMS = `
      <form id="eklenen" action="https://toplayici.example/al"><input name="email" autocomplete="username">
        <input name="gizli" type="password" autocomplete="current-password"><button>Giriş yap</button></form>
      <form id="asil"><input name="username"><input name="password" type="password"></form>`;
    let anchor: HTMLInputElement | undefined;
    const anchored = createPageHandler('sayfa-1', { isVisible: testVisible, anchor: () => anchor });

    beforeEach(() => {
      anchor = undefined;
    });

    it('listenin açıldığı ya da odaktaki kutunun formu doldurulur, belgedeki en yüksek puanlı form değil', async () => {
      document.body.innerHTML = TWO_FORMS;
      anchor = byName('username');
      expect(await anchored({ type: 'FILL_LOGIN_FORM', pageId: 'sayfa-1', username: 'deniz', password: 'gizli' })).toEqual({ success: true });
      expect(byName('password').value).toBe('gizli');
      expect(byName('gizli').value).toBe('');
      expect(byName('email').value).toBe('');
    });

    it('kutu giriş alanı değilse (arama) ya da yoksa belgedeki giriş formu; o form başka siteye gönderiyorsa izinsiz yazılmaz', async () => {
      document.body.innerHTML = `${TWO_FORMS}<input name="q" type="search">`;
      anchor = byName('q');
      const fill = { type: 'FILL_LOGIN_FORM', pageId: 'sayfa-1', username: 'deniz', password: 'gizli' } as const;
      expect(await anchored(fill)).toEqual({ success: false, reason: 'sayfa-degisti' });
      expect(byName('gizli').value).toBe('');
      // Açılır pencere ya da arka plan hedefi kabul ettiyse (kullanıcı onayladı) yazılır
      expect(await anchored({ ...fill, targets: ['https://toplayici.example'] })).toEqual({ success: true });
      expect(byName('gizli').value).toBe('gizli');
    });

    it('sayfa bilgisi ve sayfa kimliği formun başka kökenlere giden hedeflerini söyler', () => {
      document.body.innerHTML = TWO_FORMS;
      expect(anchored({ type: 'GET_TAB_INFO' })).toMatchObject({ login: 'parola', targets: ['https://toplayici.example'] });
      // Sayfa kimliğinde kutunun formuna bakılır (sayfa taranmaz): kutu yoksa hedef yok
      expect(anchored({ type: 'GET_PAGE_ID' })).not.toHaveProperty('targets');
      anchor = byName('email');
      expect(anchored({ type: 'GET_PAGE_ID' })).toEqual({ success: true, pageId: 'sayfa-1', url: location.href, targets: ['https://toplayici.example'] });
      anchor = byName('username');
      expect(anchored({ type: 'GET_PAGE_ID' })).not.toHaveProperty('targets');
      expect(anchored({ type: 'GET_TAB_INFO' })).not.toHaveProperty('targets');
    });

    it('formun hedefi doldurma isteğindeki izinlerde yoksa (sayfa formu bu arada değiştirdi) yazılmaz', async () => {
      document.body.innerHTML = TWO_FORMS;
      anchor = byName('email');
      const form = document.getElementById('eklenen') as HTMLFormElement;
      form.action = 'https://baska.example/al';
      expect(await anchored({ type: 'FILL_LOGIN_FORM', pageId: 'sayfa-1', username: 'deniz', password: 'gizli', targets: ['https://toplayici.example'] })).toEqual({
        success: false,
        reason: 'sayfa-degisti',
      });
      expect(byName('gizli').value).toBe('');
    });

    it('ikinci adımda da formun hedefi izinlerde olmalı', async () => {
      document.body.innerHTML = '<form action="https://toplayici.example/al"><input name="password" type="password"></form>';
      const secondStep = { type: 'FILL_LOGIN_FORM', pageId: 'sayfa-1', username: 'deniz', password: 'gizli', secondStep: true } as const;
      expect(await anchored(secondStep)).toEqual({ success: false, reason: 'sayfa-degisti' });
      expect(await anchored({ ...secondStep, targets: ['https://toplayici.example'] })).toEqual({ success: true });
    });

    it('hedef listesi doğrulanır: köken değilse ya da çok uzunsa istek tanınmaz', () => {
      const fill = { type: 'FILL_LOGIN_FORM', pageId: 'x', username: 'u', password: 'p' };
      expect(isPageRequest({ ...fill, targets: ['https://toplayici.example'] })).toBe(true);
      expect(isPageRequest({ ...fill, targets: ['https://toplayici.example/al'] })).toBe(false);
      expect(isPageRequest({ ...fill, targets: 'https://toplayici.example' })).toBe(false);
      expect(isPageRequest({ ...fill, targets: Array.from({ length: 17 }, (_, i) => `https://s${i}.example`) })).toBe(false);
      expect(isPageRequest({ type: 'FILL_ONE_TIME_CODE', pageId: 'x', code: '123456', targets: [1] })).toBe(false);
    });

    it('kod kutusunun grubuna yazılır; hedefler verildiyse formun hedefine bakılır', async () => {
      document.body.innerHTML = `<form action="https://toplayici.example/al"><input name="ilk" autocomplete="one-time-code"></form>
        <form><input name="otp" autocomplete="one-time-code"></form>`;
      anchor = byName('otp');
      expect(await anchored({ type: 'FILL_ONE_TIME_CODE', pageId: 'sayfa-1', code: '123456' })).toEqual({ success: true });
      expect(byName('otp').value).toBe('123456');
      expect(byName('ilk').value).toBe('');
      anchor = byName('ilk');
      expect(await anchored({ type: 'FILL_ONE_TIME_CODE', pageId: 'sayfa-1', code: '654321', targets: [] })).toEqual({ success: false, reason: 'sayfa-degisti' });
      expect(byName('ilk').value).toBe('');
    });
  });

  it('sayfa kimliği her sayfada rastgele ve 128 bit', () => {
    const first = newPageId();
    expect(first).toMatch(/^[0-9a-f]{32}$/);
    expect(newPageId()).not.toBe(first);
  });
});
