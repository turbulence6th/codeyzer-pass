// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { connect, findChromium, launchChromium, serve, sleep, type Box, type TestPage } from './chromium';
import { EXTENSION_ID, prepareExtension } from './eklentiKlasoru';
import { createFakeBridge, type BridgeState } from './sahteKopru';

// "Bu parolayı kaydet" uçtan uca: gerçek eklenti, masaüstü yerine sahte köprü. Kullanıcı gerçekten yazar (isTrusted),
// formu gönderir; öneri sonraki sayfada (ya da tek sayfalık uygulamada aynı sayfada) eklentinin çerçevesinde çıkar.
const CHROMIUM = findChromium();

const page = (body: string) =>
  `<!doctype html><html><head><meta charset="utf-8"><title>Test</title></head><body style="margin:0;padding:40px;font:16px sans-serif">${body}</body></html>`;
const FIELD = 'style="display:block;width:300px;height:34px;margin:8px 0;font-size:16px"';
const LOGIN = (action: string) =>
  page(`<form method="post" action="${action}">
    <input id="u" name="login" autocomplete="username" ${FIELD}>
    <input id="p" type="password" name="password" ${FIELD}>
    <button id="gonder" style="height:34px">Giriş yap</button></form>`);

const INITIAL: BridgeState = { paired: true, unlocked: true, host: '127.0.0.1', accounts: [], credentials: {} };
const NEVER_KEY = 'codeyzer.kaydetme.asla';

async function waitFor<T>(probe: () => Promise<T | undefined | null | false>, what: string, timeoutMs = 7000): Promise<T> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const value = await probe();
    if (value) return value;
    await sleep(100);
  }
  throw new Error(`Beklenen olmadı: ${what}`);
}

describe.skipIf(!CHROMIUM)('parolayı kaydetme önerisi (gerçek eklenti, sahte masaüstü köprüsü)', () => {
  const bridgeDirectory = mkdtempSync(path.join(os.tmpdir(), 'codeyzer-kopru-'));
  const bridge = createFakeBridge(bridgeDirectory, EXTENSION_ID, INITIAL);
  let extension: string;
  let server: Awaited<ReturnType<typeof serve>>;
  /** Giriş çerçevesinin sunucusu (Apple'ın idmsa.apple.com'u gibi): başka port, başka köken. */
  let frameServer: Awaited<ReturnType<typeof serve>>;
  let browser: Awaited<ReturnType<typeof launchChromium>>;
  let popup: TestPage;
  let tab: TestPage;

  beforeAll(async () => {
    // tabs: eklentinin doldurması için test sekmesi adresinden bulunur (açılır pencere gibi)
    extension = prepareExtension({ tabs: true });
    const html = (body: string) => ({ type: 'text/html', body });
    frameServer = await serve({
      '/giris': html(LOGIN('/hosgeldin')),
      '/hatali-giris': html(LOGIN('/hatali-giris')),
      '/hosgeldin': html(page('<h1>Hoş geldin</h1>')),
    });
    const framed = (route: string) =>
      html(page(`<h1>Hesabına giriş yap</h1><iframe src="${frameServer.url}${route}" style="border:0;width:420px;height:200px"></iframe>`));
    server = await serve({
      '/cerceveli': framed('/giris'),
      '/cerceveli-hatali': framed('/hatali-giris'),
      '/giris': html(LOGIN('/hosgeldin')),
      // Kendini başka bir site diye tanıtan sayfa (paypa1.com'un "PayPal"ı gibi)
      '/sahte-ad': html(LOGIN('/hosgeldin').replace('<title>Test</title>', '<title>Test</title><meta property="og:site_name" content="PayPal">')),
      '/hatali-giris': html(LOGIN('/hatali-giris')),
      '/hosgeldin': html(page('<h1>Hoş geldin</h1>')),
      '/adim1': html(
        page(`<form method="post" action="/adim2"><input id="u" type="email" name="identifier" autocomplete="username" ${FIELD}>
        <button id="gonder" style="height:34px">İleri</button></form>`),
      ),
      '/adim2': html(
        page(`<form method="post" action="/hosgeldin"><input id="p" type="password" name="password" ${FIELD}>
        <button id="gonder" style="height:34px">Giriş yap</button></form>`),
      ),
      '/tek-sayfa': html(
        page(`<div id="uygulama"><form id="form">
          <input id="u" name="login" autocomplete="username" ${FIELD}><input id="p" type="password" name="password" ${FIELD}>
          <button id="gonder" style="height:34px">Giriş yap</button></form></div>
          <script>
            document.getElementById('form').addEventListener('submit', (event) => {
              event.preventDefault();
              setTimeout(() => { document.getElementById('uygulama').innerHTML = '<h1>Hoş geldin</h1>'; }, 300);
            });
          </script>`),
      ),
      // Kasadaki kullanıcı adını betikle yazan, kullanıcı parolayı yazınca formu kendisi gönderen sayfa (inceleme bulgusu H16)
      '/betikle-gonderen': html(
        page(`<form id="form" method="post" action="/hosgeldin">
          <input id="u" name="login" autocomplete="username" ${FIELD}><input id="p" type="password" name="password" ${FIELD}></form>
          <script>
            document.getElementById('u').value = 'deniz';
            document.getElementById('p').addEventListener('input', () => {
              if (document.getElementById('p').value.length >= 4) document.getElementById('form').requestSubmit();
            });
          </script>`),
      ),
      // Tek sayfalık giriş; gönderimden sonra sayfa eklentinin kaydet.html'ini kendi çerçevesinde açar (H16)
      '/kendi-cercevesi': html(
        page(`<div id="uygulama"><form id="form">
          <input id="u" name="login" autocomplete="username" ${FIELD}><input id="p" type="password" name="password" ${FIELD}>
          <button id="gonder" style="height:34px">Giriş yap</button></form></div>
          <script>
            document.getElementById('form').addEventListener('submit', (event) => {
              event.preventDefault();
              setTimeout(() => {
                document.getElementById('uygulama').innerHTML = '<h1>Hoş geldin</h1>' +
                  '<iframe id="sahte" src="chrome-extension://${EXTENSION_ID}/kaydet.html#sayfanin-cercevesi" style="width:340px;height:200px;border:0"></iframe>';
              }, 300);
            });
          </script>`),
      ),
    });
    browser = await launchChromium(CHROMIUM!, { extension, setupProfile: (profile) => bridge.register(profile) });
    popup = await browser.open(`chrome-extension://${EXTENSION_ID}/kontrol.html`);
    await popup.evaluate(`chrome.storage.local.set({ 'codeyzer.eklenti.istemci': { id: 'test-istemci', key: 'test-anahtar' } })`, 'sayfa');
  });

  beforeEach(async () => {
    bridge.set({ ...INITIAL, accounts: [], credentials: {}, saved: [], updated: [], undo: undefined, undoMs: undefined, undoResult: undefined, unrecognized: [] });
    bridge.clearLog();
    await popup.evaluate(`chrome.storage.local.remove('${NEVER_KEY}')`, 'sayfa');
  });

  afterEach(async () => {
    await tab?.close();
  });

  afterAll(async () => {
    await popup?.close();
    await browser?.close();
    await server?.close();
    await frameServer?.close();
    if (extension) rmSync(extension, { recursive: true, force: true });
    rmSync(bridgeDirectory, { recursive: true, force: true });
  });

  async function open(route: string): Promise<TestPage> {
    tab = await browser.open(`${server.url}${route}`);
    await tab.bringToFront();
    return tab;
  }

  async function clickElement(id: string): Promise<void> {
    const box = await tab.evaluate<Box>(
      `(() => { const r = document.getElementById('${id}').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()`,
      'sayfa',
    );
    await tab.click(box.x + Math.min(30, box.width / 2), box.y + box.height / 2);
  }

  /** Kullanıcı gibi: kutuya tıklar, yazar. */
  async function typeInto(id: string, text: string): Promise<void> {
    await clickElement(id);
    await sleep(100);
    await tab.type(text);
  }

  /**
   * Alt çerçevedeki giriş formu: kullanıcı gibi tıklar ve yazar. Kutuya çerçeve tıklamayı alana kadar yeniden tıklanır
   * (ayrı süreçteki çerçeve yüklendikten sonra da bir süre almayabilir); düğmeye bir kez (formu gönderir).
   */
  async function typeInFrame(route: string, id: string, text?: string): Promise<void> {
    const frameBox = await waitFor(
      () => tab.boxOf((node) => node.nodeName === 'IFRAME' && (node.attributes.src ?? '') === `${frameServer.url}${route}`),
      'giriş çerçevesi',
    );
    const inFrame = <T,>(expression: string) => tab.frameEvaluate<T>(`${frameServer.url}/`, expression);
    const box = await waitFor(
      () =>
        inFrame<Box | null>(
          `(() => { const e = document.getElementById('${id}'); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()`,
        ),
      `çerçevede #${id}`,
    );
    const click = () => tab.click(frameBox.x + box.x + Math.min(30, box.width / 2), frameBox.y + box.y + box.height / 2);
    if (text === undefined) {
      await click();
      return;
    }
    await waitFor(async () => {
      await click();
      await sleep(100);
      return (await inFrame<string>(`document.activeElement?.id ?? ''`)) === id;
    }, `çerçevede #${id} odağı`);
    await tab.type(text);
  }

  /** Eklentinin açtırdığı öneri çerçevesi: kapalı gölge kökünde, sayfanın kendi çerçevelerinden önce bulunur. */
  const promptBox = () => tab.boxOf((node) => node.nodeName === 'IFRAME' && (node.attributes.src ?? '').includes('/kaydet.html#'));
  /** Öneri çerçeveleri: adresin sonu 32 haneli tek kullanımlık işaret (H16). */
  const PROMPT_TARGET = /\/kaydet\.html#[0-9a-f]{32}$/;

  /** Öneri çerçevelerinde ifade; sonucu kabul edilen ilk çerçevenin değeri (sayfanın açtığı boş çerçeveler atlanır). */
  async function inPrompt<T>(expression: string, accept: (value: T) => boolean): Promise<T | undefined> {
    for (const target of await browser.targets()) {
      if (target.type !== 'iframe' || !PROMPT_TARGET.test(target.url)) continue;
      const frame = await connect(target.webSocketDebuggerUrl);
      try {
        const value = await frame.run<T>(expression);
        if (accept(value)) return value;
      } finally {
        frame.socket.close();
      }
    }
    return undefined;
  }

  async function promptText(): Promise<string> {
    return (await inPrompt<string>('document.body.innerText', (text) => text !== '')) ?? '';
  }

  async function clickPromptButton(text: string, hoverMs = 450): Promise<void> {
    const frameBox = await waitFor(promptBox, 'öneri çerçevesi');
    const box = await waitFor(
      () =>
        inPrompt<Box | null>(
          `(() => { const b = [...document.querySelectorAll('button')].find((e) => e.textContent === ${JSON.stringify(text)}); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()`,
          (found) => found !== null,
        ),
      `önerideki "${text}" düğmesi`,
    );
    // İmleç önce düğmeye gelir ve bekler: önerinin yerinde durma süresi (400 ms, H13) testte kesin dolsun
    await tab.click(frameBox.x + box.x + box.width / 2, frameBox.y + box.y + box.height / 2, { hoverMs });
  }

  async function expectNoPrompt(): Promise<void> {
    await sleep(3000);
    expect(await promptBox()).toBeUndefined();
  }

  /**
   * Arka planın bellekte beklettiği yakalamalar (chrome.storage.session › kaydetme:<sekme>), testten önce olmayanlar:
   * önceki testlerin açık bıraktığı öneriler kapanana ya da süresi dolana kadar durur.
   */
  async function capturedKeys(except: string[] = []): Promise<string[]> {
    const keys = await popup.evaluate<string[]>(
      `chrome.storage.session.get(null).then((items) => Object.keys(items).filter((key) => key.startsWith('kaydetme:')))`,
      'sayfa',
    );
    return keys.filter((key) => !except.includes(key));
  }

  it('yeni hesap: girişten sonraki sayfada "Kaydet" önerilir, onaylanınca kasaya yazılır', async () => {
    const before = await capturedKeys();
    await open('/giris');
    await typeInto('u', 'deniz@ornek.com');
    await typeInto('p', 'yeni-sifre');
    await clickElement('gonder');

    await waitFor(promptBox, 'öneri');
    await waitFor(async () => (await promptText()).includes('Parola kaydedilsin mi?'), 'öneri metni');
    expect(await promptText()).toContain('127.0.0.1 · deniz@ornek.com');
    expect(bridge.get().saved).toEqual([]);

    await sleep(600);
    await clickPromptButton('Kaydet');
    await waitFor(async () => (bridge.get().saved?.length ?? 0) > 0, 'kaydetme isteği');
    expect(bridge.get().saved).toEqual([
      { record: { serviceName: '127.0.0.1', url: server.url, username: 'deniz@ornek.com', password: 'yeni-sifre' } },
    ]);
    await waitFor(async () => !(await promptBox()), 'önerinin kapanması');
    expect(await capturedKeys(before)).toEqual([]);
    expect(tab.errors).toEqual([]);
  });

  it('öneri listeyle aynı tıklatma korumasında: Tab sırasında değil; yerinde duran öneride imleç beklemeden basılan "Kaydet" çalışır (inceleme bulgusu H13)', async () => {
    await open('/giris');
    await typeInto('u', 'deniz@ornek.com');
    await typeInto('p', 'yeni-sifre');
    await clickElement('gonder');
    await waitFor(async () => (await promptText()).includes('Parola kaydedilsin mi?'), 'öneri metni');
    expect(await tab.boxOf((node) => node.nodeName === 'IFRAME' && (node.attributes.src ?? '').includes('/kaydet.html#') && node.attributes.tabindex === '-1')).toBeTruthy();

    // İmleç 400 ms beklemeden basabilir (29 Kasım 2026): öneri görünür ve yerinde durunca yeter
    await sleep(600);
    await clickPromptButton('Kaydet', 100);
    await waitFor(async () => (bridge.get().saved?.length ?? 0) > 0, 'imleç beklemeden kaydetme');
  });

  it('sayfa kendini başka bir site diye tanıtsa da öneride önce gerçek site görünür; o ad yalnız kaydın adı olur (inceleme bulgusu C12)', async () => {
    await open('/sahte-ad');
    await typeInto('u', 'deniz@ornek.com');
    await typeInto('p', 'yeni-sifre');
    await clickElement('gonder');

    await waitFor(async () => (await promptText()).includes('Parola kaydedilsin mi?'), 'öneri metni');
    const text = await promptText();
    expect(text).toContain('127.0.0.1 · deniz@ornek.com');
    expect(text).toContain('Kayıt adı: PayPal');
    expect(text).not.toContain('PayPal ·');
    await sleep(600);
    await clickPromptButton('Kaydet');
    await waitFor(async () => (bridge.get().saved?.length ?? 0) > 0, 'kaydetme isteği');
    expect(bridge.get().saved).toEqual([{ record: { serviceName: 'PayPal', url: server.url, username: 'deniz@ornek.com', password: 'yeni-sifre' } }]);
  });

  it('parolası farklı hesap: "Güncelle"; masaüstü yalnız parolayı değiştirir, birkaç dakika "Geri al" (inceleme bulgusu H16)', async () => {
    bridge.set({ accounts: [{ id: 'gh', title: 'GitHub', username: 'deniz' }], credentials: { gh: { username: 'deniz', password: 'eski' } } });
    await open('/giris');
    await typeInto('u', 'deniz');
    await typeInto('p', 'yeni');
    // Alan içi listenin özeti (site-hesaplari) öneriden önce: öneriden sonrakiler sayılır
    await sleep(300);
    bridge.clearLog();
    await clickElement('gonder');

    await waitFor(async () => (await promptBox()) && (await promptText()).includes('Parola güncellensin mi?'), 'güncelleme önerisi');
    // Öneri kendiliğinden yalnız durumu ve kararı sorar: kasadaki parola ve kayıt eklentiye gelmez, otomatik kilit ertelenmez
    expect([...new Set(bridge.requests().map((logged) => logged.request.type))].sort()).toEqual(['durum', 'kaydetme-karari']);
    await sleep(600);
    await clickPromptButton('Güncelle');
    await waitFor(async () => (bridge.get().updated?.length ?? 0) > 0, 'güncelleme isteği');
    expect(bridge.get().updated).toEqual([{ accountId: 'gh', password: 'yeni' }]);
    expect(bridge.get().saved).toEqual([]);
    expect(bridge.requests().map((logged) => logged.request.type)).not.toContain('kimlik-bilgisi');
    expect(bridge.requests().map((logged) => logged.request.type)).not.toContain('kayit-getir');

    await waitFor(async () => (await promptText()).includes('Parola güncellendi'), 'güncellendi iletisi');
    expect(await promptText()).toContain('5 dakika içinde geri alabilirsin.');
    await clickPromptButton('Geri al');
    await waitFor(async () => bridge.get().credentials.gh.password === 'eski', 'eski parolanın geri gelmesi');
    await waitFor(async () => (await promptText()).includes('Eski parola geri yüklendi'), 'geri alındı iletisi');
    await waitFor(async () => !(await promptBox()), 'önerinin kapanması');
  });

  it('"Geri al" olmazsa ne olduğu söylenir: süre doldu, kayıt bu arada değişti', async () => {
    const outcomes = [
      ['expired', 'Geri alma süresi doldu: yeni parola kasada kaldı.'],
      ['changed', 'Kayıt bu arada değişti: eski parola geri yüklenmedi.'],
    ] as const;
    for (const [undoResult, text] of outcomes) {
      bridge.set({
        accounts: [{ id: 'gh', title: 'GitHub', username: 'deniz' }],
        credentials: { gh: { username: 'deniz', password: 'eski' } },
        undoResult,
      });
      await open('/giris');
      await typeInto('u', 'deniz');
      await typeInto('p', `yeni-${undoResult}`);
      await clickElement('gonder');
      await waitFor(async () => (await promptBox()) && (await promptText()).includes('Parola güncellensin mi?'), 'güncelleme önerisi');
      await sleep(600);
      await clickPromptButton('Güncelle');
      await waitFor(async () => (await promptText()).includes('Parola güncellendi'), 'güncellendi iletisi');
      await clickPromptButton('Geri al');
      await waitFor(async () => (await promptText()).includes(text), text);
      expect(bridge.get().credentials.gh.password).toBe(`yeni-${undoResult}`);
      await clickPromptButton('Tamam');
      await waitFor(async () => !(await promptBox()), 'önerinin kapanması');
      await tab.close();
    }
  });

  it('kullanıcı adını eklenti doldurduysa (açılır pencereden seçilen hesap) "Güncelle" önerilir: eklentinin olayları güvenilmez ama işareti var', async () => {
    bridge.set({ accounts: [{ id: 'gh', title: 'GitHub', username: 'deniz' }], credentials: { gh: { username: 'deniz', password: 'eski' } } });
    await open('/giris');
    // Açılır pencere gibi: sayfanın kimliğini alıp yalnız kullanıcı adını yazdırır (messages.ts › FILL_LOGIN_FORM)
    const fill = `(async () => {
      const tab = (await chrome.tabs.query({})).find((candidate) => candidate.url === ${JSON.stringify(`${server.url}/giris`)});
      const info = await chrome.tabs.sendMessage(tab.id, { type: 'GET_TAB_INFO' }, { frameId: 0 });
      return chrome.tabs.sendMessage(tab.id, { type: 'FILL_LOGIN_FORM', pageId: info.pageId, username: 'deniz', password: '' }, { frameId: 0 });
    })()`;
    expect(await waitFor(() => popup.evaluate<{ success: boolean } | undefined>(fill, 'sayfa').catch(() => undefined), 'eklentinin doldurması')).toMatchObject({
      success: true,
    });
    expect(await tab.evaluate<string>('document.getElementById("u").value', 'sayfa')).toBe('deniz');
    await typeInto('p', 'yeni');
    await clickElement('gonder');

    await waitFor(async () => (await promptBox()) && (await promptText()).includes('Parola güncellensin mi?'), 'güncelleme önerisi');
    const decision = bridge.requests().find((logged) => logged.request.type === 'kaydetme-karari');
    expect(decision?.request.login).toMatchObject({ username: 'deniz', password: 'yeni', trusted: true });
  });

  it('kullanıcı adını sayfa yazıp formu kendisi gönderirse "Parola güncellensin mi?" çıkmaz: yeni kayıt olarak önerilir, var olan kayıt değişmez (inceleme bulgusu H16)', async () => {
    bridge.set({ accounts: [{ id: 'gh', title: 'GitHub', username: 'deniz' }], credentials: { gh: { username: 'deniz', password: 'eski' } } });
    await open('/betikle-gonderen');
    await typeInto('p', 'sayfanin-istedigi');

    await waitFor(async () => (await promptBox()) && (await promptText()).includes('Parola yeni kayıt olarak kaydedilsin mi?'), 'yeni kayıt önerisi');
    const text = await promptText();
    expect(text).toContain('127.0.0.1 · deniz');
    expect(text).toContain('Bu kullanıcı adının kasadaki kaydı değişmez.');
    expect(text).not.toContain('Parola güncellensin mi?');
    expect(await inPrompt<string[]>(`[...document.querySelectorAll('button')].map((button) => button.textContent)`, () => true)).toEqual([
      'Kaydet',
      'Şimdi değil',
      'Bu sitede sorma',
    ]);
    const decision = bridge.requests().find((logged) => logged.request.type === 'kaydetme-karari');
    expect(decision?.request.login).toMatchObject({ username: 'deniz', password: 'sayfanin-istedigi' });
    expect(decision?.request.login).not.toHaveProperty('trusted');

    await sleep(600);
    await clickPromptButton('Kaydet');
    await waitFor(async () => (bridge.get().saved?.length ?? 0) > 0, 'yeni kayıt');
    expect(bridge.get().saved).toEqual([{ record: { serviceName: '127.0.0.1', url: server.url, username: 'deniz', password: 'sayfanin-istedigi' } }]);
    expect(bridge.get().updated).toEqual([]);
    expect(bridge.get().credentials.gh.password).toBe('eski');
  });

  it('sayfanın kendi açtığı öneri çerçevesi öneriyi göremez, kaydedemez, kapatamaz; gerçek çerçevenin işaretini bilse de kullanamaz (inceleme bulgusu H16)', async () => {
    await open('/kendi-cercevesi');
    await typeInto('u', 'deniz');
    await typeInto('p', 'gizli');
    await clickElement('gonder');
    await waitFor(async () => (await promptBox()) && (await promptText()).includes('Parola kaydedilsin mi?'), 'gerçek öneri');

    // Sayfanın çerçevesi (web_accessible_resources) işaretsiz: arka plan cevap vermez, çerçeve boş kalır
    const own = await browser.frame('/kaydet.html#sayfanin-cercevesi');
    await sleep(800);
    expect(await own.evaluate<string>('document.body.innerText')).toBe('');
    own.close();

    // Gerçek çerçevenin adresi sayfaya görünmez; işaret sızsa bile ikinci çerçeve kullanamaz (ilk getiren bağlandı)
    const real = (await browser.targets()).find((target) => target.type === 'iframe' && /\/kaydet\.html#[0-9a-f]{32}$/.test(target.url));
    const token = real?.url.split('#')[1] ?? '';
    expect(token).toMatch(/^[0-9a-f]{32}$/);
    const visible = await tab.evaluate<string>(
      `JSON.stringify([...document.querySelectorAll('iframe')].map((frame) => frame.src).concat(performance.getEntries().map((entry) => entry.name)))`,
      'sayfa',
    );
    expect(visible).not.toContain(token);
    await tab.evaluate(
      `document.body.insertAdjacentHTML('beforeend', '<iframe id="sizan" src="chrome-extension://${EXTENSION_ID}/kaydet.html#${token}" style="width:340px;height:200px;border:0"></iframe>')`,
      'sayfa',
    );
    await sleep(1200);
    const leaked = (await browser.targets()).filter((target) => target.type === 'iframe' && target.url.endsWith(`/kaydet.html#${token}`));
    expect(leaked).toHaveLength(2);
    const texts: string[] = [];
    for (const target of leaked) {
      const frame = await connect(target.webSocketDebuggerUrl);
      texts.push(await frame.run<string>('document.body.innerText'));
      frame.socket.close();
    }
    // Biri gerçek öneri, öteki sızan işaretle açılan: boş
    expect(texts.filter((text) => text.includes('Parola kaydedilsin mi?'))).toHaveLength(1);
    expect(texts.filter((text) => text === '')).toHaveLength(1);

    // Gerçek öneri hâlâ çalışır
    await sleep(600);
    await clickPromptButton('Kaydet');
    await waitFor(async () => (bridge.get().saved?.length ?? 0) > 0, 'kaydetme isteği');
    expect(bridge.get().saved).toHaveLength(1);
  });

  it('aynı parola zaten kayıtlıysa hiçbir şey sorulmaz; karşılaştırmayı masaüstü yapar, parola eklentiye gelmez', async () => {
    bridge.set({ accounts: [{ id: 'gh', title: 'GitHub', username: 'deniz' }], credentials: { gh: { username: 'deniz', password: 'eski' } } });
    await open('/giris');
    await typeInto('u', 'deniz');
    await typeInto('p', 'eski');
    await clickElement('gonder');
    await expectNoPrompt();
    // Yakalandı ve masaüstüne soruldu; aynı olduğu için sorulmadı
    const types = bridge.requests().map((logged) => logged.request.type);
    expect(types).toContain('kaydetme-karari');
    expect(types).not.toContain('kimlik-bilgisi');
  });

  it('önceki sürüm masaüstü (karar isteğini bilmez): yeni hesap yine kaydedilir; kayıtlı kullanıcı adında öneri yok, parola istenmez', async () => {
    bridge.set({
      accounts: [{ id: 'gh', title: 'GitHub', username: 'deniz' }],
      credentials: { gh: { username: 'deniz', password: 'eski' } },
      unrecognized: ['kaydetme-karari', 'parola-guncelle', 'geri-al'],
    });
    await open('/giris');
    await typeInto('u', 'deniz');
    await typeInto('p', 'yeni');
    await clickElement('gonder');
    await expectNoPrompt();
    expect(bridge.requests().map((logged) => logged.request.type)).not.toContain('kimlik-bilgisi');
    await tab.close();

    await open('/giris');
    await typeInto('u', 'ali');
    await typeInto('p', 'ali-sifre');
    await clickElement('gonder');
    await waitFor(async () => (await promptBox()) && (await promptText()).includes('Parola kaydedilsin mi?'), 'yeni hesap önerisi');
    await sleep(600);
    await clickPromptButton('Kaydet');
    await waitFor(async () => (bridge.get().saved?.length ?? 0) > 0, 'kaydetme isteği');
    expect(bridge.get().saved).toEqual([{ record: { serviceName: '127.0.0.1', url: server.url, username: 'ali', password: 'ali-sifre' } }]);
  });

  it('giriş başarısızsa (sayfada yine giriş formu) öneri çıkmaz', async () => {
    const before = await capturedKeys();
    await open('/hatali-giris');
    await typeInto('u', 'deniz');
    await typeInto('p', 'yanlis');
    await clickElement('gonder');
    await expectNoPrompt();
    // Yakalandı ve öneri hazırlandı, ama yeni sayfada yine giriş formu olduğu için gösterilmedi; parola beklemez
    expect(bridge.requests().some((logged) => logged.request.type === 'kaydetme-karari')).toBe(true);
    expect(await capturedKeys(before)).toEqual([]);
  });

  it('tek sayfalık uygulama: sayfa değişmeden giriş formu kaybolunca öneri aynı sayfada çıkar', async () => {
    await open('/tek-sayfa');
    await typeInto('u', 'deniz');
    await typeInto('p', 'gizli');
    await clickElement('gonder');
    await waitFor(async () => (await promptBox()) && (await promptText()).includes('Parola kaydedilsin mi?'), 'aynı sayfada öneri');
  });

  it('çok adımlı giriş: ilk adımdaki kullanıcı adı öneride görünür ve kaydedilir', async () => {
    await open('/adim1');
    await typeInto('u', 'deniz@ornek.com');
    await clickElement('gonder');
    await waitFor(async () => (await tab.evaluate<string>('location.pathname', 'sayfa')) === '/adim2', 'ikinci adım');
    await sleep(300);
    await typeInto('p', 'gizli');
    await clickElement('gonder');
    await waitFor(async () => (await promptBox()) && (await promptText()).includes('deniz@ornek.com'), 'kullanıcı adlı öneri');
    await sleep(600);
    await clickPromptButton('Kaydet');
    await waitFor(async () => bridge.get().saved?.[0]?.record.username === 'deniz@ornek.com', 'kullanıcı adıyla kayıt');
  });

  it('"Bu sitede sorma": o sitede bir daha önerilmez', async () => {
    await open('/giris');
    await typeInto('u', 'deniz');
    await typeInto('p', 'gizli');
    await clickElement('gonder');
    await waitFor(async () => (await promptBox()) && (await promptText()).includes('Bu sitede sorma'), 'öneri');
    await sleep(600);
    await clickPromptButton('Bu sitede sorma');
    await waitFor(async () => !(await promptBox()), 'önerinin kapanması');
    expect(await popup.evaluate(`chrome.storage.local.get('${NEVER_KEY}').then((items) => items['${NEVER_KEY}'])`, 'sayfa')).toEqual(['127.0.0.1']);
    await tab.close();

    await open('/giris');
    await typeInto('u', 'baska');
    await typeInto('p', 'baska-sifre');
    await clickElement('gonder');
    await expectNoPrompt();
    expect(bridge.get().saved).toEqual([]);
  });

  it('giriş formu alt çerçevedeyse (Apple, Ubisoft) öneri üst sayfada çıkar; çerçevenin sitesine kaydedilir', async () => {
    await open('/cerceveli');
    await typeInFrame('/giris', 'u', 'deniz@ornek.com');
    await typeInFrame('/giris', 'p', 'yeni-sifre');
    await typeInFrame('/giris', 'gonder');

    await waitFor(async () => (await promptBox()) && (await promptText()).includes('Parola kaydedilsin mi?'), 'üst sayfada öneri');
    expect(await promptText()).toContain('127.0.0.1 · deniz@ornek.com');
    await sleep(600);
    await clickPromptButton('Kaydet');
    await waitFor(async () => (bridge.get().saved?.length ?? 0) > 0, 'kaydetme isteği');
    expect(bridge.get().saved).toEqual([
      { record: { serviceName: '127.0.0.1', url: frameServer.url, username: 'deniz@ornek.com', password: 'yeni-sifre' } },
    ]);
    expect(tab.errors).toEqual([]);
  });

  it('alt çerçevedeki giriş başarısızsa (çerçevede yine giriş formu) öneri çıkmaz', async () => {
    const before = await capturedKeys();
    await open('/cerceveli-hatali');
    await typeInFrame('/hatali-giris', 'u', 'deniz');
    await typeInFrame('/hatali-giris', 'p', 'yanlis');
    await typeInFrame('/hatali-giris', 'gonder');
    await expectNoPrompt();
    expect(bridge.requests().some((logged) => logged.request.type === 'kaydetme-karari')).toBe(true);
    expect(await capturedKeys(before)).toEqual([]);
  });
});
