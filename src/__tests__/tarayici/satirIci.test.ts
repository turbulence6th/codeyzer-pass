// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PENCERE_BETIGI, PENCERE_STILI, PENCERELER, pencereler } from '../../../deneme-sitesi/pencereler.mjs';
import { findChromium, launchChromium, serve, sleep, type Box, type TestPage } from './chromium';
import { EXTENSION_ID, prepareExtension } from './eklentiKlasoru';
import { createFakeBridge } from './sahteKopru';

// Alan içi doldurma uçtan uca: gerçek eklenti (içerik betiği, arka plan çalışanı, liste çerçevesi), masaüstü yerine
// sahte native messaging köprüsü. Tıklamalar ve tuşlar gerçek kullanıcınınki gibidir (isTrusted).
const CHROMIUM = findChromium();

const LOGIN_PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Giriş</title></head>
<body style="margin:0;padding:40px;font:16px sans-serif">
  <form style="display:flex;flex-direction:column;gap:12px;width:320px" onsubmit="return false">
    <input id="u" name="username" autocomplete="username" style="height:36px;font-size:16px">
    <input id="p" type="password" name="password" style="height:36px;font-size:16px">
    <button>Giriş</button>
  </form>
</body></html>`;

// İki adımlı doğrulamanın ikinci adımı: tek kutu ve her hanesi ayrı kutu
const CODE_PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Doğrulama</title></head>
<body style="margin:0;padding:40px;font:16px sans-serif">
  <form style="display:flex;flex-direction:column;gap:12px;width:320px" onsubmit="return false">
    <label for="kod">Doğrulama kodu</label>
    <input id="kod" name="otp" inputmode="numeric" autocomplete="one-time-code" style="height:36px;font-size:16px">
    <button>Doğrula</button>
  </form>
</body></html>`;
const DIGITS_PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Doğrulama</title></head>
<body style="margin:0;padding:40px;font:16px sans-serif">
  <div style="display:flex;gap:8px">${Array.from({ length: 6 }, (_, i) => `<input id="h${i}" maxlength="1" inputmode="numeric" style="width:36px;height:44px;font-size:20px;text-align:center">`).join('')}</div>
</body></html>`;

// Giriş formu alt çerçevede (Apple'ın account.apple.com'daki idmsa.apple.com çerçevesi gibi): çerçeve 150 px, liste
// içine sığmaz
const FRAMED_PAGE = (src: string) => `<!doctype html><html><head><meta charset="utf-8"><title>Çerçeveli giriş</title></head>
<body style="margin:0;padding:40px;font:16px sans-serif">
  <h1 id="baslik" style="margin:0 0 16px;font-size:20px">Hesabına giriş yap</h1>
  <iframe src="${src}" style="border:0;width:420px;height:150px"></iframe>
</body></html>`;

// Çok adımlı giriş (Trendyol gibi): önce e-posta, "Devam et"ten sonra parola. Tek sayfada: kutu aynı belgede belirir.
const STEPS_PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Giriş</title></head>
<body style="margin:0;padding:40px;font:16px sans-serif">
  <form id="form" style="display:flex;flex-direction:column;gap:12px;width:320px">
    <input id="u" name="email" autocomplete="username" style="height:36px;font-size:16px">
    <div id="adim2" style="display:none"><input id="p" type="password" name="password" style="width:100%;height:36px;font-size:16px"></div>
    <button id="devam" style="height:36px">Devam et</button>
  </form>
  <script>
    document.getElementById('form').addEventListener('submit', (event) => {
      event.preventDefault();
      setTimeout(() => { document.getElementById('adim2').style.display = ''; document.getElementById('devam').textContent = 'Giriş yap'; }, 400);
    });
  </script>
</body></html>`;
// Ayrı sayfalarda: ilk sayfa e-postayı gönderir, parola kutusu yeni sayfada
const FIRST_PAGE = (action: string) => `<!doctype html><html><head><meta charset="utf-8"><title>Giriş</title></head>
<body style="margin:0;padding:40px;font:16px sans-serif">
  <form method="get" action="${action}" style="display:flex;flex-direction:column;gap:12px;width:320px">
    <input id="u" name="email" autocomplete="username" style="height:36px;font-size:16px">
    <button id="devam" style="height:36px">Devam et</button>
  </form>
</body></html>`;
const PASSWORD_PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Parola</title></head>
<body style="margin:0;padding:40px;font:16px sans-serif">
  <form style="display:flex;flex-direction:column;gap:12px;width:320px" onsubmit="return false">
    <input id="p" type="password" name="password" autocomplete="current-password" style="height:36px;font-size:16px">
    <button style="height:36px">Giriş yap</button>
  </form>
</body></html>`;

// Sitenin sabit başlığı (position: sticky): sayfa kayınca alan başlığın altına girer
const STICKY_PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Sabit başlık</title></head>
<body style="margin:0;font:16px sans-serif">
  <header id="baslik" style="position:sticky;top:0;height:80px;background:#222;color:#fff;z-index:5">Site başlığı</header>
  <form style="display:flex;flex-direction:column;gap:12px;width:320px;margin:200px 40px 0" onsubmit="return false">
    <input id="u" name="username" autocomplete="username" style="height:36px;font-size:16px">
    <input id="p" type="password" name="password" style="height:36px;font-size:16px">
    <button>Giriş</button>
  </form>
  <div style="height:2000px"></div>
</body></html>`;

// Form kaydırılabilir bir kutuda (pencere içinde açılan giriş gibi): alan kutunun dışına kayar
const SCROLLER_PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Kaydırma kutusu</title></head>
<body style="margin:0;padding:40px;font:16px sans-serif">
  <p style="height:120px;margin:0">Kutunun üstündeki içerik</p>
  <div id="kutu" style="height:220px;width:400px;overflow:auto;border:1px solid #999">
    <div style="height:120px"></div>
    <form style="display:flex;flex-direction:column;gap:12px;width:320px;margin-left:20px" onsubmit="return false">
      <input id="u" name="username" autocomplete="username" style="height:36px;font-size:16px">
      <input id="p" type="password" name="password" style="height:36px;font-size:16px">
      <button>Giriş</button>
    </form>
    <div style="height:800px"></div>
  </div>
</body></html>`;

// Sayfa eklentinin kabuğunun öğe adını önceden tanımlar: eklentinin öğesi sayfanın sınıfıyla kurulursa sayfa onun iç
// durumundan (ElementInternals) kapalı köke ulaşmayı dener (inceleme bulgusu C14)
const CUSTOM_ELEMENT_PAGE = LOGIN_PAGE.replace(
  '</head>',
  `<script>
    window.__icler = [];
    customElements.define('codeyzer-pass', class extends HTMLElement {
      constructor() { super(); window.__icler.push(this.attachInternals()); }
    });
  </script></head>`,
);

// Giriş formu pencerede (modal; Metacritic): deneme sitesinin "Pencerede giriş" sayfasıyla aynı beş taklit
// (deneme-sitesi/pencereler.mjs): dışarı tıklayınca (kabarma), basınca (yakalama), odak çıkınca kapanan, <dialog> ve
// transform ile ortalanmış pencere
const MODAL_PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Pencerede giriş</title><style>${PENCERE_STILI}</style></head>
<body style="margin:0;padding:40px;font:16px sans-serif">${pencereler('/hosgeldin')}<script>${PENCERE_BETIGI}</script></body></html>`;
// Alt çerçevedeki giriş formu <dialog>.showModal() içinde
const MODAL_FRAME_PAGE = (src: string) => `<!doctype html><html><head><meta charset="utf-8"><title>Pencerede çerçeve</title></head>
<body style="margin:0;padding:40px;font:16px sans-serif">
  <dialog id="pencere" style="padding:24px;border:0;border-radius:14px"><iframe src="${src}" style="border:0;width:420px;height:150px"></iframe></dialog>
  <script>document.getElementById('pencere').showModal();</script>
</body></html>`;

const INITIAL = {
  paired: true,
  unlocked: true,
  host: '127.0.0.1',
  accounts: [{ id: 'gh', title: 'GitHub', username: 'deniz' }],
  credentials: { gh: { username: 'deniz', password: 'gizli' } },
  codes: {},
  unrecognized: [],
};

async function waitFor<T>(probe: () => Promise<T | undefined | null | false>, what: string, timeoutMs = 6000): Promise<T> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const value = await probe();
    if (value) return value;
    await sleep(50);
  }
  throw new Error(`Beklenen olmadı: ${what}`);
}

describe.skipIf(!CHROMIUM)('alan içi doldurma (gerçek eklenti, sahte masaüstü köprüsü)', () => {
  const bridgeDirectory = mkdtempSync(path.join(os.tmpdir(), 'codeyzer-kopru-'));
  const bridge = createFakeBridge(bridgeDirectory, EXTENSION_ID, INITIAL);
  let extension: string;
  let server: Awaited<ReturnType<typeof serve>>;
  /** Giriş çerçevesinin sunucusu: başka port, aynı site (127.0.0.1) ama başka köken. */
  let frameServer: Awaited<ReturnType<typeof serve>>;
  let browser: Awaited<ReturnType<typeof launchChromium>>;
  let page: TestPage;

  beforeAll(async () => {
    extension = prepareExtension();
    const csp = "default-src 'self'; frame-src 'none'; script-src 'none'; style-src 'unsafe-inline'";
    frameServer = await serve({
      '/giris': { type: 'text/html', body: LOGIN_PAGE },
      '/parola': { type: 'text/html', body: PASSWORD_PAGE },
      '/adimlar': { type: 'text/html', body: STEPS_PAGE },
    });
    const files: Parameters<typeof serve>[0] = {
      '/cerceveli': { type: 'text/html', body: FRAMED_PAGE(`${frameServer.url}/giris`) },
      // Çok adımlı giriş alt çerçevede (Apple'ın idmsa.apple.com'u gibi): parola adımı çerçevenin içinde belirir
      '/cerceveli-adimlar': { type: 'text/html', body: FRAMED_PAGE(`${frameServer.url}/adimlar`) },
      // Aynı kökenin tuzak çerçeveleri: biri saydam, öteki parola kutusunu göstermeyecek kadar alçak (inceleme bulgusu H15)
      '/gorunmez-cerceve': {
        type: 'text/html',
        body: STEPS_PAGE.replace(
          '</body>',
          `<iframe src="/parola-tuzak" style="position:absolute;left:420px;top:40px;width:400px;height:200px;border:0;opacity:0"></iframe>
          <iframe src="/parola-tuzak" style="position:absolute;left:420px;top:300px;width:400px;height:2px;border:0"></iframe></body>`,
        ),
      },
      '/parola-tuzak': { type: 'text/html', body: PASSWORD_PAGE },
      // Parola adımı aynı sitenin başka kökeninde (127.0.0.1'in başka kapısı)
      '/eposta-baska-koken': { type: 'text/html', body: FIRST_PAGE(`${frameServer.url}/parola`) },
      '/giris': { type: 'text/html', body: LOGIN_PAGE },
      '/ozel-oge': { type: 'text/html', body: CUSTOM_ELEMENT_PAGE },
      '/adimlar': { type: 'text/html', body: STEPS_PAGE },
      '/eposta': { type: 'text/html', body: FIRST_PAGE('/parola') },
      '/parola': { type: 'text/html', body: PASSWORD_PAGE },
      '/csp': { type: 'text/html', body: LOGIN_PAGE, headers: { 'content-security-policy': csp } },
      '/kod': { type: 'text/html', body: CODE_PAGE },
      '/haneler': { type: 'text/html', body: DIGITS_PAGE },
      '/sabit-baslik': { type: 'text/html', body: STICKY_PAGE },
      '/kaydirma-kutusu': { type: 'text/html', body: SCROLLER_PAGE },
      '/uzun': { type: 'text/html', body: LOGIN_PAGE.replace('</body>', '<div style="height:2000px"></div></body>') },
      // Sayfa açılınca kutu kendiliğinden odakta (autofocus)
      '/otomatik-odak': { type: 'text/html', body: LOGIN_PAGE.replace('autocomplete="username"', 'autocomplete="username" autofocus') },
      // Giriş kutuları sayfanın son odaklanabilir öğeleri: Tab'dan sonraki öğe eklentinin çerçevesi olabilirdi
      '/son-kutu': { type: 'text/html', body: LOGIN_PAGE.replace('<button>Giriş</button>', '') },
      '/pencere': { type: 'text/html', body: MODAL_PAGE },
      '/pencere-cerceve': { type: 'text/html', body: MODAL_FRAME_PAGE(`${frameServer.url}/giris`) },
    };
    server = await serve(files);
    // Parola adımı başka sitede (localhost): oraya bu sitenin parolası yazılmamalı
    files['/eposta-baska-site'] = { type: 'text/html', body: FIRST_PAGE(`${server.url.replace('127.0.0.1', 'localhost')}/parola`) };
    // Giriş formu yazılanı başka siteye gönderiyor (sayfaya eklenmiş form gibi; inceleme bulgusu H14)
    files['/baska-hedef'] = {
      type: 'text/html',
      body: LOGIN_PAGE.replace('onsubmit="return false"', `onsubmit="return false" action="${server.url.replace('127.0.0.1', 'localhost')}/al"`),
    };
    browser = await launchChromium(CHROMIUM!, { extension, setupProfile: (profile) => bridge.register(profile) });
    // İstemci kimliğini gerçekte açılır pencere üretir; testte eklentinin bir sayfasından yazılır
    const popup = await browser.open(`chrome-extension://${EXTENSION_ID}/kontrol.html`);
    await popup.evaluate(`chrome.storage.local.set({ 'codeyzer.eklenti.istemci': { id: 'test-istemci', key: 'test-anahtar' } })`, 'sayfa');
    await popup.close();
  });

  beforeEach(() => {
    bridge.set(INITIAL);
    bridge.clearLog();
  });

  afterEach(async () => {
    await page?.close();
  });

  afterAll(async () => {
    await browser?.close();
    await server?.close();
    await frameServer?.close();
    if (extension) rmSync(extension, { recursive: true, force: true });
    rmSync(bridgeDirectory, { recursive: true, force: true });
  });

  async function openLogin(route = '/giris'): Promise<TestPage> {
    page = await browser.open(`${server.url}${route}`);
    await page.bringToFront();
    return page;
  }

  const value = (id: string) => page.evaluate<string>(`document.getElementById('${id}').value`, 'sayfa');
  /** Eklentinin kabuğu (overlay.ts), sayfanın dünyasında: kök öğenin doğrudan altındaki div; ele veren işareti yok. */
  const HOST = `document.querySelector(':root > div')`;
  const listBox = () => page.boxOf((node) => node.nodeName === 'IFRAME' && (node.attributes.src ?? '').includes('/inline.html#'));
  const iconBox = () => page.boxOf((node) => node.nodeName === 'BUTTON' && node.attributes.class?.includes('simge') === true);

  async function clickField(id: string): Promise<void> {
    const box = await page.evaluate<Box>(
      `(() => { const r = document.getElementById('${id}').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()`,
      'sayfa',
    );
    await page.click(box.x + 30, box.y + box.height / 2);
  }

  const rectOfId = (id: string) =>
    page.evaluate<Box>(`(() => { const r = document.getElementById('${id}').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()`, 'sayfa');
  /** Bölgeyi kaplayan noktalar (8 px arayla). */
  const grid = (box: Box): Array<[number, number]> => {
    const points: Array<[number, number]> = [];
    for (let y = box.y + 2; y < box.y + box.height - 1; y += 8) for (let x = box.x + 2; x < box.x + box.width - 1; x += 8) points.push([x, y]);
    return points;
  };
  /** Kullanıcının gördüğü: bu noktaların herhangi birinde en üstte eklentinin katmanı (simge ya da liste) var mı. */
  const drawnAt = (points: Array<[number, number]>) =>
    page.evaluate<boolean>(`${JSON.stringify(points)}.some(([x, y]) => document.elementFromPoint(x, y) === ${HOST})`, 'sayfa');
  /** Simgenin boyu kutunun yüksekliğine göre (inline.ts › iconSize): %55'i, en az 20 en çok 24 px. */
  const iconSizeFor = (height: number) => Math.min(24, Math.max(20, Math.round(height * 0.55)));
  /** Simgenin ve listenin alana göre yerleri (simge alanın sağında, kenardan 8 px içeride; liste altında). */
  const iconPoint = (field: Box): [number, number] => [field.x + field.width - 8 - iconSizeFor(field.height) / 2, field.y + field.height / 2];
  const listPoint = (field: Box): [number, number] => [field.x + 40, field.y + field.height + 30];
  /** Kaydırmadan sonra konum bir sonraki çizimde güncellenir. */
  const settle = () => page.evaluate('new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))', 'sayfa');

  /** Liste çerçevesindeki bir öğenin sayfadaki ortası: çerçevenin sayfadaki yeri + öğenin çerçevedeki yeri. */
  async function pointInList(selector: string): Promise<[number, number]> {
    const frameBox = await waitFor(listBox, 'liste çerçevesi');
    const frame = await browser.frame('/inline.html#');
    const box = await waitFor(
      () =>
        frame.evaluate<Box | null>(
          `(() => { const e = document.querySelector('${selector}'); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()`,
        ),
      `listede ${selector}`,
    );
    frame.close();
    return [frameBox.x + box.x + box.width / 2, frameBox.y + box.y + box.height / 2];
  }

  /**
   * Liste çerçevesindeki bir öğeye gerçek tıklama. Kullanıcı gibi imleç önce öğeye gelir ve bir an durur: liste imleç en
   * az 400 ms üstünde durmadan tıklama kabul etmez (inceleme bulgusu H13). hoverMs: 0 imleç gelir gelmez basar.
   */
  async function clickInList(selector: string, hoverMs = 450): Promise<void> {
    const [x, y] = await pointInList(selector);
    await page.click(x, y, { hoverMs });
  }

  /**
   * Alt çerçevedeki alana gerçek tıklama: çerçevenin sayfadaki yeri + alanın çerçevedeki yeri. Ayrı süreçteki çerçeve
   * yüklendikten sonra da bir süre tıklamayı almayabilir (henüz çizilmedi): alan odaklanana kadar yeniden tıklanır.
   */
  async function clickInFrame(frameBox: Box, evaluate: <T>(expression: string) => Promise<T>, id: string): Promise<void> {
    const box = await waitFor(
      () =>
        evaluate<Box | null>(
          `(() => { const e = document.getElementById('${id}'); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()`,
        ),
      `çerçevede #${id}`,
    );
    await waitFor(async () => {
      await page.click(frameBox.x + box.x + 30, frameBox.y + box.y + box.height / 2);
      await sleep(100);
      return (await evaluate<string>(`document.activeElement?.id ?? ''`)) === id;
    }, `çerçevede #${id} odağı`);
  }

  const loginFrameBox = () =>
    waitFor(() => page.boxOf((node) => node.nodeName === 'IFRAME' && (node.attributes.src ?? '').startsWith(frameServer.url)), 'giriş çerçevesi');

  async function listText(): Promise<string> {
    const frame = await browser.frame('/inline.html#');
    const text = await frame.evaluate<string>('document.body.innerText');
    frame.close();
    return text;
  }

  it('alana tıklayınca sitenin hesabı listelenir; seçince alanlar dolar ve liste kapanır', async () => {
    await openLogin();
    await clickField('u');
    expect(await waitFor(iconBox, 'alandaki simge')).toBeTruthy();
    await waitFor(listBox, 'kendiliğinden açılan liste');
    await sleep(600); // Liste tıklama kabul etmeden önce en az 400 ms tam görünür olmalı
    await clickInList('.hesap');

    await waitFor(async () => (await value('p')) === 'gizli', 'parolanın dolması');
    expect(await value('u')).toBe('deniz');
    await waitFor(async () => !(await listBox()), 'listenin kapanması');

    const requests = bridge.requests();
    expect(requests.length).toBeGreaterThan(0);
    expect(requests.every((logged) => logged.client.id === 'test-istemci')).toBe(true);
    expect(requests.filter((logged) => logged.request.type === 'kimlik-bilgisi').map((logged) => logged.request)).toEqual([
      { type: 'kimlik-bilgisi', accountId: 'gh' },
    ]);
    // Masaüstüne giden istekler (inceleme bulgusu C11): özet tek ve simgesiz, liste simgeli, doldurma hesabın siteye
    // aitliğini simgesiz sorar; kasa açıkken durum sorulmaz, doldururken parola alanına geçen odak özet istemez
    expect(requests.map(({ request }) => `${request.type}${request.simgesiz ? ' (simgesiz)' : ''}`)).toEqual([
      'site-hesaplari (simgesiz)',
      'site-hesaplari',
      'site-hesaplari (simgesiz)',
      'kimlik-bilgisi',
    ]);
    expect(page.errors).toEqual([]);
  });

  it('doğrulama kodu alanında liste kodu olan hesabı gösterir; seçince o anki kod yazılır (anahtar değil)', async () => {
    bridge.set({
      accounts: [{ id: 'gh', title: 'GitHub', username: 'deniz', otp: true }, { id: 'gh2', title: 'GitHub (iş)', username: 'is' }],
      codes: { gh: '492039' },
    });
    await openLogin('/kod');
    await clickField('kod');
    await waitFor(listBox, 'kod alanında kendiliğinden açılan liste');
    await waitFor(async () => (await listText()).includes('doğrulama kodu'), 'kod listesi');
    expect(await listText()).not.toContain('GitHub (iş)');
    await sleep(600);
    await clickInList('.hesap');

    await waitFor(async () => (await value('kod')) === '492039', 'kodun yazılması');
    await waitFor(async () => !(await listBox()), 'listenin kapanması');
    const types = bridge.requests().map((logged) => logged.request.type);
    expect(types).toContain('dogrulama-kodu');
    expect(types).not.toContain('kimlik-bilgisi');
    expect(page.errors).toEqual([]);
  });

  it('her hanesi ayrı kutu olan kod alanına kod hane hane yazılır', async () => {
    bridge.set({ accounts: [{ id: 'gh', title: 'GitHub', username: 'deniz', otp: true }], codes: { gh: '205817' } });
    await openLogin('/haneler');
    await clickField('h0');
    await waitFor(listBox, 'liste');
    await sleep(600);
    await clickInList('.hesap');
    await waitFor(async () => (await value('h5')) === '7', 'son hanenin yazılması');
    const digits = await page.evaluate<string>(`Array.from({ length: 6 }, (_, i) => document.getElementById('h' + i).value).join('')`, 'sayfa');
    expect(digits).toBe('205817');
  });

  it('sayfa listeyi saydam yaparsa tıklama doldurmaz (tıklatma hilesi); görünür olunca doldurur', async () => {
    await openLogin();
    await clickField('u');
    await waitFor(listBox, 'liste');
    await page.evaluate(`${HOST}.style.setProperty('opacity', '0.01', 'important')`, 'sayfa');
    await sleep(600);
    await clickInList('.hesap');
    await sleep(400);
    expect(await value('p')).toBe('');
    expect(await listText()).toContain('Liste tam görünmüyor');
    expect(bridge.requests().some((logged) => logged.request.type === 'kimlik-bilgisi')).toBe(false);

    await page.evaluate(`${HOST}.style.removeProperty('opacity')`, 'sayfa');
    await sleep(600);
    await clickInList('.hesap');
    await waitFor(async () => (await value('p')) === 'gizli', 'görünür listeden doldurma');
  });

  it('kasa kilitliyse liste kendiliğinden açılmaz; aşağı okla açılır, Touch ID düğmesiyle açılınca hesaplar gelir', async () => {
    bridge.set({ unlocked: false });
    await openLogin();
    await clickField('u');
    await waitFor(iconBox, 'alandaki simge');
    await sleep(500);
    expect(await listBox()).toBeUndefined();

    await page.press('ArrowDown');
    await waitFor(listBox, 'aşağı okla açılan liste');
    await waitFor(async () => (await listText()).includes('Touch ID ile aç'), 'kilit açma düğmesi');
    await sleep(500);
    await clickInList('.dugme');
    await waitFor(async () => (await listText()).includes('GitHub'), 'kilit açılınca hesaplar');
    expect(bridge.get().unlocked).toBe(true);
  });

  it('kasa kilitliyken sayfa listeyi saydam yaparsa kilit açma düğmesi doğrulama penceresi açtırmaz (inceleme bulgusu C9)', async () => {
    bridge.set({ unlocked: false });
    await openLogin();
    await clickField('u');
    await waitFor(iconBox, 'alandaki simge');
    await page.press('ArrowDown');
    await waitFor(async () => (await listText()).includes('Touch ID ile aç'), 'kilit açma düğmesi');
    await page.evaluate(`${HOST}.style.setProperty('opacity', '0.01', 'important')`, 'sayfa');
    await sleep(600);
    await clickInList('.dugme');
    await sleep(400);
    expect(await listText()).toContain('Liste tam görünmüyor');
    expect(bridge.requests().some((logged) => logged.request.type === 'kilit-ac')).toBe(false);
    expect(bridge.get().unlocked).toBe(false);

    await page.evaluate(`${HOST}.style.removeProperty('opacity')`, 'sayfa');
    await sleep(600);
    await clickInList('.dugme');
    await waitFor(async () => (await listText()).includes('GitHub'), 'görünür listeden kilit açma');
    expect(bridge.get().unlocked).toBe(true);
  });

  it('sayfa kabuğun öğe adını önceden tanımlasa da eklentinin kapalı köküne ulaşamaz (inceleme bulgusu C14)', async () => {
    await openLogin('/ozel-oge');
    await clickField('u');
    await waitFor(listBox, 'liste çerçevesi');
    // Kök sayfaya açılsaydı sayfa liste çerçevesinin adresinden sayfa kimliğini okur, simgeye kendisi tıklatırdı
    const reached = await page.evaluate<{ roots: number; lists: string[] }>(
      `(() => {
        const roots = window.__icler.map((internals) => internals.shadowRoot).filter(Boolean);
        return { roots: roots.length, lists: roots.map((root) => root.querySelector('iframe')?.src).filter(Boolean) };
      })()`,
      'sayfa',
    );
    expect(reached).toEqual({ roots: 0, lists: [] });
  });

  it('kullanıcı alana kendisi yazmaya başlayınca liste kapanır (parola alanını örtmesin)', async () => {
    await openLogin();
    await clickField('u');
    await waitFor(listBox, 'liste');
    await page.type('d');
    await waitFor(async () => !(await listBox()), 'yazınca kapanma');
    expect(await iconBox()).toBeTruthy();
  });

  it('Escape listeyi kapatır; dışarı tıklamak simgeyi de kaldırır', async () => {
    await openLogin();
    await clickField('u');
    await waitFor(listBox, 'liste');
    await page.press('Escape');
    await waitFor(async () => !(await listBox()), 'Escape ile kapanma');
    expect(await iconBox()).toBeTruthy();
    await page.click(900, 700);
    await waitFor(async () => !(await iconBox()), 'simgenin kalkması');
  });

  it("simgenin boyu kutunun yüksekliğine göre: 32 px kutuda 20, 40'ta 22, 48'de 24; kutunun sağında, dikeyde ortada, en üstte", async () => {
    // Sitede hesap yok: liste açılmaz, yalnız simge
    bridge.set({ accounts: [] });
    await openLogin();
    for (const [height, size] of [
      [32, 20],
      [40, 22],
      [48, 24],
    ]) {
      // Kutunun görünen boyu (kenarlık dahil): simgenin boyu buna göre
      await page.evaluate(`Object.assign(document.getElementById('u').style, { boxSizing: 'border-box', height: '${height}px' })`, 'sayfa');
      await page.click(900, 700);
      await waitFor(async () => !(await iconBox()), 'dışarı tıklayınca simgenin kalkması');
      await clickField('u');
      const icon = await waitFor(iconBox, 'alandaki simge');
      const field = await rectOfId('u');
      expect([icon.width, icon.height]).toEqual([size, size]);
      expect(Math.abs(field.x + field.width - 8 - (icon.x + icon.width))).toBeLessThanOrEqual(0.5);
      expect(Math.abs(icon.y + icon.height / 2 - (field.y + field.height / 2))).toBeLessThanOrEqual(0.5);
      expect(await drawnAt([iconPoint(field)])).toBe(true);
    }
  });

  it('simgeye tıklamak listeyi açar, yeniden tıklamak kapatır', async () => {
    await openLogin();
    await clickField('u');
    await waitFor(listBox, 'liste');
    await page.press('Escape');
    await waitFor(async () => !(await listBox()), 'Escape ile kapanma');
    const icon = await waitFor(iconBox, 'simge');
    const [x, y] = [icon.x + icon.width / 2, icon.y + icon.height / 2];
    await page.click(x, y);
    await waitFor(listBox, 'simgeyle açılma');
    await page.click(x, y);
    await waitFor(async () => !(await listBox()), 'simgeyle kapanma');
    expect(await value('u')).toBe('');
  });

  it('sıkı CSP\'li sayfada da (frame-src none) liste açılır ve doldurur', async () => {
    await openLogin('/csp');
    await clickField('u');
    await waitFor(listBox, 'liste');
    await sleep(600);
    await clickInList('.hesap');
    await waitFor(async () => (await value('p')) === 'gizli', 'CSP\'li sayfada doldurma');
  });

  it("2 KB'ı geçen adresli giriş sayfasında (Microsoft, Okta) liste açılır ve doldurur: masaüstüne yalnız köken gider", async () => {
    await openLogin(`/giris?client_id=x&state=${'a'.repeat(3000)}`);
    await clickField('u');
    await waitFor(listBox, 'kendiliğinden açılan liste');
    await sleep(600);
    await clickInList('.hesap');
    await waitFor(async () => (await value('p')) === 'gizli', 'parolanın dolması');
    const asked = bridge.requests().filter((logged) => logged.request.type === 'site-hesaplari').map((logged) => logged.request.url);
    expect(asked.length).toBeGreaterThan(0);
    expect(new Set(asked)).toEqual(new Set([server.url]));
  });

  it('masaüstü isteği tanımazsa (eski sürüm) liste uygulamanın çalışmadığını söylemez; ne yapılacağını söyler', async () => {
    bridge.set({ unrecognized: ['site-hesaplari'] });
    await openLogin();
    await clickField('u');
    await waitFor(iconBox, 'alandaki simge');
    await sleep(500);
    expect(await listBox()).toBeUndefined();
    await page.press('ArrowDown');
    await waitFor(async () => (await listText()).includes('Codeyzer Pass bu isteği tanımadı.'), 'sürüm uyarısı');
    expect(await listText()).toContain('Uygulamayı ve eklentiyi güncelle.');
    expect(await listText()).not.toContain('çalışmıyor');
  });

  it('eşleştirilmemiş tarayıcıda liste kendiliğinden açılmaz; açılırsa nasıl bağlanacağını söyler', async () => {
    bridge.set({ paired: false });
    await openLogin();
    await clickField('u');
    await waitFor(iconBox, 'alandaki simge');
    await sleep(500);
    expect(await listBox()).toBeUndefined();
    await page.press('ArrowDown');
    await waitFor(async () => (await listText()).includes('Bu tarayıcı bağlı değil'), 'eşleştirme yönlendirmesi');
  });

  describe('tıklatma koruması (inceleme bulgusu H13): listeyi sayfa açtıramaz, taşıyamaz, küçültemez, Tab ile seçtiremez', () => {
    /** Sayfanın odaktaki öğesi: eklentinin kabuğuysa odak listededir. */
    const activeInPage = () =>
      page.evaluate<string>(`(() => { const e = document.activeElement; return e === ${HOST} ? 'liste' : e?.id || e?.tagName || ''; })()`, 'sayfa');
    /** Listenin kendi belgesi: odak onda mı, hangi öğede. */
    async function listFocus(): Promise<{ focused: boolean; active: string }> {
      const frame = await browser.frame('/inline.html#');
      const focus = await frame.evaluate<{ focused: boolean; active: string }>(`({ focused: document.hasFocus(), active: document.activeElement?.className ?? '' })`);
      frame.close();
      return focus;
    }
    const asked = (type: string) => bridge.requests().some((logged) => logged.request.type === type);

    it('sayfanın focus() çağrısı listeyi açmaz, masaüstüne de sorulmaz; kullanıcı kutuya tıklayınca açılır', async () => {
      await openLogin();
      await page.evaluate(`document.getElementById('u').focus()`, 'sayfa');
      await waitFor(iconBox, 'alandaki simge');
      await sleep(800);
      expect(await listBox()).toBeUndefined();
      expect(asked('site-hesaplari')).toBe(false);

      await clickField('u');
      await waitFor(listBox, 'tıklayınca açılan liste');
    });

    it('sayfa açılırken odaklanmış kutu (autofocus): simge gelir, liste kullanıcı tıklayana ya da tuşa basana kadar açılmaz', async () => {
      await openLogin('/otomatik-odak');
      await waitFor(iconBox, 'alandaki simge');
      await sleep(800);
      expect(await listBox()).toBeUndefined();
      expect(asked('site-hesaplari')).toBe(false);
      await clickField('u');
      await waitFor(listBox, 'tıklayınca açılan liste');
    });

    it('imleç listeye gelip hemen basınca hesap seçilir: imleci bekletmek gerekmez (29 Kasım 2026)', async () => {
      await openLogin();
      await clickField('u');
      await waitFor(listBox, 'liste');
      await sleep(600);
      // Önceden imleç 400 ms durmadan tıklama reddediliyordu
      await clickInList('.hesap', 100);
      await waitFor(async () => (await value('p')) === 'gizli', 'imleç beklemeden doldurma');
    });

    it('sayfa listeyi duran imlecin altına kaydırırsa ilk tıklama hesap seçmez; imleç oradayken ikinci tıklama seçer', async () => {
      await openLogin();
      await clickField('u');
      const box = await waitFor(listBox, 'liste');
      const [x, y] = await pointInList('.hesap');
      // İmleç listenin sağında, dışında durur; sayfa listeyi tam imlecin altına kaydırır (çerçeveye olay gelmez)
      const shift = Math.ceil(box.width) + 40;
      await page.move(x + shift, y);
      await sleep(300);
      await page.evaluate(`${HOST}.style.setProperty('transform', 'translateX(${shift}px)', 'important')`, 'sayfa');
      // Liste yeni yerinde 400 ms'den uzun durur: geriye yalnız imleç kuralı kalır
      await sleep(700);
      await page.click(x + shift, y, { move: false });
      await sleep(400);
      expect(await value('p')).toBe('');
      expect(await listText()).toContain('Liste yeni açıldı ya da yer değiştirdi; tekrar tıkla.');
      expect(asked('kimlik-bilgisi')).toBe(false);

      // İpucu listeyi uzattı (boyu değişti; kendi büyümesi taşıma sayılmaz, overlay.ts › frameMoved); imleç artık listede
      await sleep(500);
      await page.click(x + shift, y, { move: false });
      await waitFor(async () => (await value('p')) === 'gizli', 'ikinci tıklamada doldurma');
    });

    it('sayfa listeyi imleçle birlikte taşırsa (imleç satırın aynı yerinde kalır) bekleme baştan başlar', async () => {
      await openLogin();
      await clickField('u');
      await waitFor(listBox, 'liste');
      const [x, y] = await pointInList('.hesap');
      await page.move(x, y);
      await sleep(700);
      // Liste 400 ms'den uzun yerinde ve imleç üstünde; sayfa listeyi 24 px sağa kaydırır, imleç de onunla gider
      await page.evaluate(`${HOST}.style.setProperty('transform', 'translateX(24px)', 'important')`, 'sayfa');
      await page.move(x + 24, y);
      await sleep(120);
      await page.click(x + 24, y);
      await sleep(400);
      expect(await value('p')).toBe('');
      expect(await listText()).toContain('Liste yeni açıldı ya da yer değiştirdi; tekrar tıkla.');
      expect(asked('kimlik-bilgisi')).toBe(false);

      await sleep(500);
      await page.click(x + 24, y, { hoverMs: 100 });
      await waitFor(async () => (await value('p')) === 'gizli', 'liste yerinde durunca doldurma');
    });

    it('sayfanın ölçeği tutmazsa (zoom, transform ile küçültme) liste çizilmez, tıklanamaz; ölçek düzelince döner', async () => {
      await openLogin();
      await clickField('u');
      await waitFor(listBox, 'liste');
      await waitFor(async () => drawnAt(grid((await listBox()) as Box)), 'listenin çizilmesi');

      const shrinks: Array<[string, string]> = [
        [`document.documentElement.style.zoom = '0.5'`, `document.documentElement.style.zoom = ''`],
        [`${HOST}.style.setProperty('zoom', '0.3', 'important')`, `${HOST}.style.removeProperty('zoom')`],
        [`${HOST}.style.setProperty('transform', 'scale(0.4)', 'important')`, `${HOST}.style.removeProperty('transform')`],
      ];
      for (const [shrink, restore] of shrinks) {
        await page.evaluate(shrink, 'sayfa');
        await settle();
        await sleep(100);
        expect(await drawnAt(grid((await listBox()) as Box))).toBe(false);
        await page.evaluate(restore, 'sayfa');
        await settle();
        await sleep(100);
        expect(await drawnAt(grid((await listBox()) as Box))).toBe(true);
      }

      // Küçültülmüş listenin yerine tıklamak hesap seçmez: tıklama sayfaya gider (dışarı tıklama, liste kapanır)
      await page.evaluate(shrinks[0][0], 'sayfa');
      await settle();
      await sleep(100);
      const shrunk = (await listBox()) as Box;
      await page.click(shrunk.x + shrunk.width / 2, shrunk.y + Math.min(20, shrunk.height / 2), { hoverMs: 450 });
      await sleep(300);
      expect(await value('p')).toBe('');
      expect(asked('kimlik-bilgisi')).toBe(false);
    });

    it('liste Tab sırasında değil: son kutudan Tab listeye girmez, Boşluk ve Enter hesap seçmez', async () => {
      await openLogin('/son-kutu');
      await clickField('p');
      await waitFor(listBox, 'liste');
      await sleep(600);
      await page.press('Tab');
      await sleep(150);
      expect(await activeInPage()).not.toBe('liste');
      expect((await listFocus()).focused).toBe(false);
      await page.press('Space');
      await page.press('Enter');
      await sleep(300);
      expect(await value('p')).toBe('');
      expect(asked('kimlik-bilgisi')).toBe(false);
    });

    it('klavyeyle: kutuda ↓ odağı listenin ilk hesabına geçirir, Enter seçer; Escape listeyi kapatıp kutuya döner', async () => {
      await openLogin();
      await clickField('u');
      await waitFor(listBox, 'liste');
      await sleep(600);
      await page.press('ArrowDown');
      await waitFor(async () => {
        const focus = await listFocus();
        return focus.focused && focus.active === 'hesap';
      }, 'odağın listenin ilk hesabında olması');
      expect(await activeInPage()).toBe('liste');
      await page.press('Escape');
      await waitFor(async () => !(await listBox()), 'Escape ile kapanma');
      expect(await activeInPage()).toBe('u');

      // Yeniden açıp klavyeyle seçer
      await page.press('ArrowDown');
      await waitFor(listBox, 'aşağı okla açılan liste');
      await sleep(600);
      await page.press('ArrowDown');
      await waitFor(async () => (await listFocus()).active === 'hesap', 'odağın listede olması');
      await page.press('Enter');
      await waitFor(async () => (await value('p')) === 'gizli', 'klavyeyle doldurma');
      expect(await value('u')).toBe('deniz');
    });

    it('sayfa listenin penceresine ulaşamaz: window.frames listeyi saymaz (sayfa ona odak veremez, mesaj atamaz)', async () => {
      await openLogin();
      await clickField('u');
      await waitFor(listBox, 'liste');
      expect(await page.evaluate<number>('window.length', 'sayfa')).toBe(0);
    });
  });

  describe('doldurma kutunun formuna gider, formun hedefine bakılır (inceleme bulgusu H14)', () => {
    const otherOrigin = () => server.url.replace('127.0.0.1', 'localhost');

    it('form yazılanı başka siteye gönderiyorsa liste kendiliğinden açılmaz; ↓ ile açılınca uyarır, onaylanmadan doldurmaz', async () => {
      await openLogin('/baska-hedef');
      await clickField('u');
      await waitFor(iconBox, 'alandaki simge');
      await sleep(600);
      expect(await listBox()).toBeUndefined();

      await page.press('ArrowDown');
      await waitFor(async () => (await listText()).includes('Bu form yazılanı localhost sitesine gönderiyor.'), 'listede formun hedefi');
      await sleep(600);
      await clickInList('.hesap');
      await waitFor(async () => (await listText()).includes('Bu form başka bir siteye gönderiyor'), 'onay');
      expect(await listText()).toContain('Bu sayfa 127.0.0.1, ama form yazılanı localhost sitesine gönderiyor.');
      expect(bridge.requests().some((logged) => logged.request.type === 'kimlik-bilgisi')).toBe(false);

      // Vazgeç önde: liste geri gelir, bir şey yazılmaz
      await sleep(600);
      await clickInList('.dugme:not(.ikincil)');
      await waitFor(async () => (await listText()).includes('GitHub'), 'listenin geri gelmesi');
      expect(await value('p')).toBe('');

      await sleep(600);
      await clickInList('.hesap');
      await waitFor(async () => (await listText()).includes('Yine de doldur'), 'onay');
      await sleep(600);
      await clickInList('.ikincil');
      await waitFor(async () => (await value('p')) === 'gizli', 'onaylanınca doldurma');
    });

    it('doldurma listenin açıldığı kutunun formuna gider: sayfa sonradan daha yüksek puanlı bir form eklese de', async () => {
      await openLogin();
      await clickField('u');
      await waitFor(listBox, 'liste');
      await page.evaluate(
        `document.body.insertAdjacentHTML('beforeend', '<form id="eklenen" action="${otherOrigin()}/al" style="display:flex;flex-direction:column;width:320px"><input id="e-u" name="email" autocomplete="username"><input id="e-p" type="password" autocomplete="current-password"><button>Giriş yap</button></form>')`,
        'sayfa',
      );
      await sleep(600);
      await clickInList('.hesap');
      await waitFor(async () => (await value('p')) === 'gizli', 'listenin açıldığı formun dolması');
      expect(await value('u')).toBe('deniz');
      expect(await value('e-p')).toBe('');
      expect(await value('e-u')).toBe('');
    });

    it('açılır pencere: sayfa bilgisi formun hedefini söyler; hedef izinlerde değilse yazılmaz, izinliyse yazılır', async () => {
      const control = await browser.open(`chrome-extension://${EXTENSION_ID}/kontrol.html`);
      try {
        await openLogin('/baska-hedef');
        const reply = await control.evaluate<{ targets?: string[]; refused: unknown; allowed: unknown }>(
          `(async () => {
            const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
            const info = await chrome.tabs.sendMessage(tab.id, { type: 'GET_TAB_INFO' }, { frameId: 0 });
            const fill = { type: 'FILL_LOGIN_FORM', pageId: info.pageId, username: 'deniz', password: 'gizli' };
            const refused = await chrome.tabs.sendMessage(tab.id, fill, { frameId: 0 });
            const allowed = await chrome.tabs.sendMessage(tab.id, { ...fill, targets: info.targets }, { frameId: 0 });
            return { targets: info.targets, refused, allowed };
          })()`,
          'sayfa',
        );
        expect(reply).toEqual({ targets: [otherOrigin()], refused: { success: false, reason: 'sayfa-degisti' }, allowed: { success: true } });
        expect(await value('p')).toBe('gizli');
      } finally {
        await control.close();
      }
    });
  });

  describe('alan sayfada görünmez olunca simge ve liste de görünmez (en üst katmandalar)', () => {
    it('sitenin sabit başlığının altına giren alanın simgesi ve listesi başlığın üstünde çizilmez; geri kayınca döner', async () => {
      await openLogin('/sabit-baslik');
      await clickField('u');
      await waitFor(iconBox, 'alandaki simge');
      await waitFor(listBox, 'kendiliğinden açılan liste');
      const start = await rectOfId('u');
      expect(await drawnAt([iconPoint(start), listPoint(start)])).toBe(true);

      // Alan tamamen başlığın altında (başlık 0–80)
      await page.evaluate(`scrollTo(0, ${start.y - 30})`, 'sayfa');
      await settle();
      const header = await rectOfId('baslik');
      expect(await drawnAt(grid(header))).toBe(false);
      // Liste alanın altına bağlı: alan görünmüyorsa liste de görünmez (başlığın altında asılı kalmaz)
      expect(await drawnAt(grid({ x: start.x, y: header.height, width: 380, height: 200 }))).toBe(false);

      // Yarısı başlığın altında: simge (alanın ortası) başlığın altında kalır, liste görünen alt kenara bağlı durur
      await page.evaluate(`scrollTo(0, ${start.y - 50})`, 'sayfa');
      await settle();
      expect(await drawnAt(grid(header))).toBe(false);
      expect(await drawnAt([listPoint(await rectOfId('u'))])).toBe(true);

      await page.evaluate('scrollTo(0, 0)', 'sayfa');
      await settle();
      expect(await drawnAt([iconPoint(start), listPoint(start)])).toBe(true);
    });

    it('kaydırılabilir kutunun dışına kayan alanın simgesi ve listesi kutunun dışında ve içinde çizilmez', async () => {
      await openLogin('/kaydirma-kutusu');
      await clickField('u');
      await waitFor(iconBox, 'alandaki simge');
      await waitFor(listBox, 'kendiliğinden açılan liste');
      const box = await rectOfId('kutu');
      const start = await rectOfId('u');
      // Alan kutunun üstünden dışarı çıkar: simgenin yeri kutunun üstündeki içerik, listenin yeri kutunun içi
      await page.evaluate(`document.getElementById('kutu').scrollTop = ${start.y - box.y + start.height + 30}`, 'sayfa');
      await settle();
      expect(await drawnAt(grid({ x: box.x, y: 0, width: box.width, height: box.y - 1 }))).toBe(false);
      expect(await drawnAt(grid(box))).toBe(false);

      await page.evaluate(`document.getElementById('kutu').scrollTop = 0`, 'sayfa');
      await settle();
      expect(await drawnAt([iconPoint(start), listPoint(start)])).toBe(true);
    });

    it('ekranın üstünden çıkan alanın listesi ekranın tepesinde asılı kalmaz', async () => {
      await openLogin('/uzun');
      await clickField('u');
      await waitFor(listBox, 'kendiliğinden açılan liste');
      const start = await rectOfId('u');
      // Alanın altı ekranın 4 px üstünde: liste alanın 6 px altından başlar, ekranın tepesine düşerdi
      await page.evaluate(`scrollTo(0, ${start.y + start.height + 4})`, 'sayfa');
      await settle();
      expect(await drawnAt(grid({ x: 0, y: 0, width: 600, height: 200 }))).toBe(false);
    });
  });

  describe('giriş formu pencerede (modal; Metacritic): simge ve liste pencerenin katmanında', () => {
    const modalOpen = (name: string) => page.evaluate<boolean>(`window.pencereAcik(${JSON.stringify(name)})`, 'sayfa');
    async function openModal(name: string): Promise<void> {
      await openLogin('/pencere');
      const button = await page.evaluate<Box>(
        `(() => { const r = document.querySelector('[data-ac="${name}"]').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()`,
        'sayfa',
      );
      await page.click(button.x + button.width / 2, button.y + button.height / 2);
      await waitFor(() => modalOpen(name), `${name} penceresinin açılması`);
    }
    /**
     * Kullanıcının gördüğü: bu noktaların hepsinde en üstte eklentinin kabı var mı. Kap sayfanın en üst katmanında ya da
     * pencerenin içinde olabilir; ele veren işareti yoktur, kendi satır içi stilinden tanınır.
     */
    const oursAt = (points: Array<[number, number]>) =>
      page.evaluate<boolean>(
        `${JSON.stringify(points)}.every(([x, y]) => { const e = document.elementFromPoint(x, y); return e?.localName === 'div' && !e.id && /2147483647/.test(e.getAttribute('style') ?? ''); })`,
        'sayfa',
      );
    /** Kutunun içinden (köşe yuvarlaklığının içinden) noktalar. */
    const inner = (box: Box, inset = 14): Array<[number, number]> => grid({ x: box.x + inset, y: box.y + inset, width: box.width - 2 * inset, height: box.height - 2 * inset });
    const center = (box: Box): [number, number] => [box.x + box.width / 2, box.y + box.height / 2];
    async function listFocus(): Promise<{ focused: boolean; active: string }> {
      const frame = await browser.frame('/inline.html#');
      const focus = await frame.evaluate<{ focused: boolean; active: string }>(`({ focused: document.hasFocus(), active: document.activeElement?.className ?? '' })`);
      frame.close();
      return focus;
    }

    for (const { ad: name, baslik } of PENCERELER) {
      it(`${baslik}: simge kutuda ve en üstte; Escape önce listeyi kapatır; simgeye tıklamak pencereyi kapatmaz; listeden doldurur; dışarı tıklama yine kapatır`, async () => {
        await openModal(name);
        await clickField(`${name}-eposta`);
        const icon = await waitFor(iconBox, 'alandaki simge');
        const field = await rectOfId(`${name}-eposta`);
        // Simge kutunun sağında ve içinde, boyu kutuya göre (40 px kutuda 22); kullanıcının gördüğü en üstteki öğe
        // (showModal'da da, dönüşümlü pencerede de)
        expect([icon.width, icon.height]).toEqual([22, 22]);
        expect(Math.abs(field.x + field.width - 8 - (icon.x + icon.width))).toBeLessThanOrEqual(0.5);
        expect(Math.abs(icon.y + icon.height / 2 - (field.y + field.height / 2))).toBeLessThanOrEqual(0.5);
        await waitFor(() => oursAt([center(icon)]), 'simgenin en üstte çizilmesi');

        // Kutuya tıklama listeyi bir kez kendiliğinden açar; liste açıkken Escape yalnız listeyi kapatır
        await waitFor(listBox, 'kendiliğinden açılan liste');
        await page.press('Escape');
        await waitFor(async () => !(await listBox()), 'Escape ile listenin kapanması');
        expect(await modalOpen(name)).toBe(true);

        // Simgeye tıklamak pencerenin dışına tıklamak sayılmaz
        await page.click(...center(icon));
        await waitFor(listBox, 'simgeyle açılan liste');
        await sleep(300);
        expect(await modalOpen(name)).toBe(true);
        await waitFor(async () => ((await listBox())?.height ?? 0) > 80, 'listenin boyunu alması');
        await settle();
        expect(await oursAt(inner((await listBox()) as Box))).toBe(true);

        await sleep(600);
        await clickInList('.hesap');
        await waitFor(async () => (await value(`${name}-parola`)) === 'gizli', 'parolanın dolması');
        expect(await value(`${name}-eposta`)).toBe('deniz');
        expect(await modalOpen(name)).toBe(true);

        // Pencerenin dışına gerçek tıklama pencereyi yine kapatır
        await page.click(12, 12);
        await waitFor(async () => !(await modalOpen(name)), 'dışarı tıklayınca pencerenin kapanması');
        expect(page.errors).toEqual([]);
      });

      it(`${baslik}: klavyeyle: ↓ odağı listeye geçirir, Enter seçer, pencere açık kalır; liste kapalıyken Escape pencereyi kapatır`, async () => {
        await openModal(name);
        await clickField(`${name}-eposta`);
        await waitFor(listBox, 'liste');
        await sleep(600);
        await page.press('ArrowDown');
        await waitFor(async () => {
          const focus = await listFocus();
          return focus.focused && focus.active === 'hesap';
        }, 'odağın listenin ilk hesabında olması');
        await sleep(200);
        expect(await modalOpen(name)).toBe(true);
        await page.press('Enter');
        await waitFor(async () => (await value(`${name}-parola`)) === 'gizli', 'klavyeyle doldurma');
        expect(await modalOpen(name)).toBe(true);
        await waitFor(async () => !(await listBox()), 'doldurunca listenin kapanması');
        await page.press('Escape');
        await waitFor(async () => !(await modalOpen(name)), "Escape'le pencerenin kapanması");
      });
    }

    it('transform ile ortalanmış, taşanı kesen pencerede parola kutusunun listesi kesilmez: kutunun üstünde açılır ve doldurur', async () => {
      await openModal('ortali');
      await clickField('ortali-parola');
      const icon = await waitFor(iconBox, 'alandaki simge');
      const field = await rectOfId('ortali-parola');
      expect(icon.y).toBeGreaterThanOrEqual(field.y);
      expect(icon.y + icon.height).toBeLessThanOrEqual(field.y + field.height);
      expect(icon.x + icon.width).toBeLessThanOrEqual(field.x + field.width);
      await waitFor(async () => ((await listBox())?.height ?? 0) > 80, 'listenin boyunu alması');
      await settle();
      const list = (await listBox()) as Box;
      const modal = await rectOfId('pencere-ortali');
      // Altında pencerenin kenarı listeyi keserdi: liste kutunun üstünde, pencerenin içinde
      expect(list.y + list.height).toBeLessThanOrEqual(field.y);
      expect(list.y).toBeGreaterThanOrEqual(modal.y);
      expect(await oursAt(inner(list))).toBe(true);
      await sleep(600);
      await clickInList('.hesap');
      await waitFor(async () => (await value('ortali-parola')) === 'gizli', 'parolanın dolması');
      expect(await modalOpen('ortali')).toBe(true);
    });

    it('<dialog> kapanıp yeniden açılınca simge ve liste yine pencerenin içinde', async () => {
      await openModal('diyalog');
      await clickField('diyalog-eposta');
      await waitFor(listBox, 'liste');
      await page.press('Escape');
      await waitFor(async () => !(await listBox()), 'Escape ile listenin kapanması');
      await page.press('Escape');
      await waitFor(async () => !(await modalOpen('diyalog')), "Escape'le pencerenin kapanması");
      expect(await iconBox()).toBeUndefined();

      const button = await page.evaluate<Box>(
        `(() => { const r = document.querySelector('[data-ac="diyalog"]').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()`,
        'sayfa',
      );
      await page.click(...center(button));
      await waitFor(() => modalOpen('diyalog'), 'pencerenin yeniden açılması');
      // Parola kutusunda liste ilk tıklamada kendiliğinden açılır
      await clickField('diyalog-parola');
      const icon = await waitFor(iconBox, 'alandaki simge');
      await waitFor(() => oursAt([center(icon)]), 'simgenin en üstte çizilmesi');
      await waitFor(async () => ((await listBox())?.height ?? 0) > 80, 'kendiliğinden açılan liste');
      await settle();
      expect(await oursAt(inner((await listBox()) as Box))).toBe(true);
      await sleep(600);
      await clickInList('.hesap');
      await waitFor(async () => (await value('diyalog-parola')) === 'gizli', 'parolanın dolması');
      expect(await modalOpen('diyalog')).toBe(true);
    });

    it('pencerede de tıklatma koruması bozulmaz (H13): pencereyle saydam yapılan ya da üstü örtülen liste tıklamayı almaz', async () => {
      await openModal('diyalog');
      await clickField('diyalog-eposta');
      await waitFor(listBox, 'liste');
      // Sayfa pencereyi (içindeki listeyle) saydam yapar
      await page.evaluate(`document.getElementById('pencere-diyalog').style.opacity = '0.01'`, 'sayfa');
      await sleep(600);
      await clickInList('.hesap');
      await sleep(400);
      expect(await value('diyalog-parola')).toBe('');
      expect(await listText()).toContain('Liste tam görünmüyor');

      // Saydamlık kalkar; sayfa listenin üstüne tıklamayı geçiren bir örtüyü en üst katmanda açar (popover)
      const list = (await listBox()) as Box;
      await page.evaluate(
        `(() => {
          document.getElementById('pencere-diyalog').style.opacity = '';
          const cover = document.createElement('div');
          cover.id = 'ortu';
          cover.popover = 'manual';
          cover.setAttribute('style', 'margin:0;inset:auto;border:0;padding:0;position:fixed;left:${list.x}px;top:${list.y}px;width:${list.width}px;height:${list.height}px;background:rgb(255 255 255 / 0.5);pointer-events:none');
          document.body.append(cover);
          cover.showPopover();
        })()`,
        'sayfa',
      );
      await sleep(600);
      await clickInList('.hesap');
      await sleep(400);
      expect(await value('diyalog-parola')).toBe('');
      expect(bridge.requests().some((logged) => logged.request.type === 'kimlik-bilgisi')).toBe(false);

      await page.evaluate(`document.getElementById('ortu').remove()`, 'sayfa');
      await sleep(600);
      await clickInList('.hesap');
      await waitFor(async () => (await value('diyalog-parola')) === 'gizli', 'örtü kalkınca doldurma');
    });

    it('alt çerçevedeki giriş formu <dialog>.showModal() içinde: liste üst sayfada pencerenin içinde açılır ve doldurur', async () => {
      await openLogin('/pencere-cerceve');
      const inFrame = <T,>(expression: string) => page.frameEvaluate<T>(frameServer.url, expression);
      const frameBox = await loginFrameBox();
      await clickInFrame(frameBox, inFrame, 'u');
      await waitFor(listBox, 'üst sayfada açılan liste');
      await waitFor(async () => ((await listBox())?.height ?? 0) > 80, 'listenin boyunu alması');
      await settle();
      await waitFor(async () => oursAt(inner((await listBox()) as Box)), 'listenin pencerenin üstünde çizilmesi');
      await sleep(600);
      await clickInList('.hesap');
      await waitFor(async () => (await inFrame<string>(`document.getElementById('p').value`)) === 'gizli', 'çerçevedeki parolanın dolması');
      expect(await page.evaluate<boolean>(`document.getElementById('pencere').open`, 'sayfa')).toBe(true);
    });
  });

  describe('giriş formu alt çerçevede (Apple, Ubisoft)', () => {
    const inFrame = <T>(expression: string) => page.frameEvaluate<T>(frameServer.url, expression);

    it('aynı sitenin çerçevesi: liste üst sayfada, alanın altında açılır; seçince çerçevedeki alanlar dolar', async () => {
      await openLogin('/cerceveli');
      const frameBox = await loginFrameBox();
      await clickInFrame(frameBox, inFrame, 'u');
      const list = await waitFor(listBox, 'üst sayfada açılan liste');
      // Alanın altında ve çerçevenin dışına taşarak: liste çerçevenin içinde olsaydı 150 px'e sığmazdı
      await waitFor(async () => ((await listBox())?.height ?? 0) > 80, 'listenin boyunu alması');
      const fieldBottom = frameBox.y + (await inFrame<number>(`document.getElementById('u').getBoundingClientRect().bottom`));
      expect(list.y).toBeGreaterThanOrEqual(fieldBottom);
      const sized = (await listBox()) as Box;
      expect(sized.y + sized.height).toBeGreaterThan(frameBox.y + frameBox.height);
      expect(await listText()).toContain('GitHub');

      await sleep(600);
      await clickInList('.hesap');
      await waitFor(async () => (await inFrame<string>(`document.getElementById('p').value`)) === 'gizli', 'çerçevedeki parolanın dolması');
      expect(await inFrame<string>(`document.getElementById('u').value`)).toBe('deniz');
      await waitFor(async () => !(await listBox()), 'listenin kapanması');
      expect(page.errors).toEqual([]);
    });

    it('üst sayfada dışarı tıklanınca liste kapanır; alana dönüp aşağı okla yeniden açılır', async () => {
      await openLogin('/cerceveli');
      const frameBox = await loginFrameBox();
      await clickInFrame(frameBox, inFrame, 'u');
      await waitFor(listBox, 'liste');
      const heading = await page.evaluate<Box>(
        `(() => { const r = document.getElementById('baslik').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()`,
        'sayfa',
      );
      await page.click(heading.x + 10, heading.y + heading.height / 2);
      await waitFor(async () => !(await listBox()), 'dışarı tıklayınca kapanması');

      await clickInFrame(frameBox, inFrame, 'u');
      await sleep(300);
      expect(await listBox()).toBeUndefined(); // Kendiliğinden bir kez açılır
      await page.press('ArrowDown');
      await waitFor(listBox, 'aşağı okla yeniden açılan liste');
      await page.press('Escape');
      await waitFor(async () => !(await listBox()), "Escape'le kapanması");
    });

    it('başka sitenin çerçevesi: liste o çerçevenin sitesinin hesaplarını gösterir, parola o çerçeveye gider', async () => {
      // Üst sayfa localhost, çerçeve 127.0.0.1 (ayrı süreç): sahte köprünün hesapları 127.0.0.1'in
      page = await browser.open(`${server.url.replace('127.0.0.1', 'localhost')}/cerceveli`);
      await page.bringToFront();
      const frameBox = await loginFrameBox();
      const frame = await browser.frame(`${frameServer.url}/giris`);
      try {
        await clickInFrame(frameBox, frame.evaluate, 'u');
        await waitFor(listBox, 'üst sayfada açılan liste');
        await waitFor(async () => (await listText()).includes('GitHub'), 'çerçevenin sitesinin hesabı');
        expect(await listText()).toContain('127.0.0.1');
        await sleep(600);
        await clickInList('.hesap');
        await waitFor(async () => (await frame.evaluate<string>(`document.getElementById('p').value`)) === 'gizli', 'çerçevedeki parolanın dolması');
      } finally {
        frame.close();
      }
      const sites = bridge.requests().filter((logged) => logged.request.type === 'site-hesaplari').map((logged) => new URL(String(logged.request.url)).hostname);
      expect(new Set(sites)).toEqual(new Set(['127.0.0.1']));
    });
  });

  describe('çok adımlı giriş (Trendyol gibi): ilk adımda seçilen hesabın parolası', () => {
    async function chooseAtFirstStep(route: string): Promise<void> {
      await openLogin(route);
      await clickField('u');
      await waitFor(listBox, 'ilk adımda liste');
      await sleep(600);
      await clickInList('.hesap');
      await waitFor(async () => (await value('u')) === 'deniz', 'e-postanın dolması');
    }

    // Arka plan çalışanının sayfa yükü dinleyicisi: Chrome çalışırken eklenen dinleyiciyi de saklar, kaldırılmazsa her
    // sayfa yükü çalışanı uyandırır (C4). Bu yüzden ilk test: önceki testlerden bekleyen adım kalmamış olmalı.
    it('sayfa yükleri sadece adım beklerken izlenir: çalışan açılınca dinleyici yok, adım tükenince kalkar', async () => {
      const listening = async () => {
        const background = await browser.worker(`${EXTENSION_ID}/background.js`);
        const value = await background.evaluate<boolean>('chrome.webNavigation.onCompleted.hasListeners()');
        background.close();
        return value;
      };
      expect(await listening()).toBe(false);
      await chooseAtFirstStep('/eposta');
      await waitFor(listening, 'adım beklerken dinleyici');
      await clickField('devam');
      await waitFor(async () => (await page.evaluate<string>('location.pathname', 'sayfa')) === '/parola', 'parola sayfası');
      await waitFor(async () => (await value('p')) === 'gizli', 'yeni sayfada parolanın dolması');
      await waitFor(async () => !(await listening()), 'adım tükenince dinleyicinin kalkması');
    });

    it('parola kutusu aynı sayfada belirince aynı hesabın parolası kendiliğinden yazılır; liste yeniden açılmaz', async () => {
      await chooseAtFirstStep('/adimlar');
      await clickField('devam');
      await waitFor(async () => (await value('p')) === 'gizli', 'parolanın kendiliğinden dolması');
      expect(await value('u')).toBe('deniz');
      expect(await listBox()).toBeUndefined();
      // Masaüstüne parola iki kez soruldu: ilk adımda ve parola adımında (arada hiçbir yerde beklemez)
      expect(bridge.requests().filter((logged) => logged.request.type === 'kimlik-bilgisi')).toHaveLength(2);
      expect(page.errors).toEqual([]);
    });

    it('parola kutusu yeni sayfada gelince de yazılır', async () => {
      await chooseAtFirstStep('/eposta');
      await clickField('devam');
      await waitFor(async () => (await page.evaluate<string>('location.pathname', 'sayfa')) === '/parola', 'parola sayfası');
      await waitFor(async () => (await value('p')) === 'gizli', 'yeni sayfada parolanın dolması');
    });

    it('parola adımı bir kez yazılır: sayfa yenilenince yeniden yazılmaz', async () => {
      await chooseAtFirstStep('/eposta');
      await clickField('devam');
      await waitFor(async () => (await page.evaluate<string>('location.pathname', 'sayfa')) === '/parola', 'parola sayfası');
      await waitFor(async () => (await value('p')) === 'gizli', 'parolanın dolması');
      await page.evaluate('location.reload()', 'sayfa');
      await sleep(300);
      await waitFor(async () => (await page.evaluate<string>('document.readyState', 'sayfa')) === 'complete', 'yeniden yükleme');
      await sleep(1500);
      expect(await value('p')).toBe('');
    });

    it('parola adımı başka sitedeyse yazılmaz: ilk adımın formu oraya gönderdiği için liste uyarır, onaylanan seçimde adım hatırlanmaz', async () => {
      await openLogin('/eposta-baska-site');
      await clickField('u');
      await waitFor(iconBox, 'alandaki simge');
      await sleep(500);
      // Form yazılanı başka siteye gönderiyor: liste kendiliğinden açılmaz (inceleme bulgusu H14)
      expect(await listBox()).toBeUndefined();
      await page.press('ArrowDown');
      await waitFor(async () => (await listText()).includes('sitesine gönderiyor'), 'listede formun hedefi');
      await sleep(600);
      await clickInList('.hesap');
      await waitFor(async () => (await listText()).includes('Yine de doldur'), 'onay');
      await sleep(600);
      await clickInList('.ikincil');
      await waitFor(async () => (await value('u')) === 'deniz', 'e-postanın dolması');
      await clickField('devam');
      await waitFor(async () => (await page.evaluate<string>('location.host', 'sayfa')).startsWith('localhost'), 'başka sitenin parola sayfası');
      await sleep(1500);
      expect(await value('p')).toBe('');
      expect(bridge.requests().filter((logged) => logged.request.type === 'kimlik-bilgisi')).toHaveLength(1);
    });

    it('parola adımı kullanıcı adının yazıldığı kökene bağlı: aynı sitenin başka kökenine geçen sayfada yazılmaz (inceleme bulgusu H15)', async () => {
      await chooseAtFirstStep('/eposta-baska-koken');
      await clickField('devam');
      await waitFor(async () => (await page.evaluate<string>('location.origin', 'sayfa')) === frameServer.url, 'başka kökenin parola sayfası');
      await sleep(1500);
      expect(await value('p')).toBe('');
      expect(bridge.requests().filter((logged) => logged.request.type === 'kimlik-bilgisi')).toHaveLength(1);
    });

    it('üst sayfada görünmeyen çerçeveye yazılmaz: saydam ya da kutuyu göstermeyen aynı kökenli çerçeve adımı harcayamaz (H15)', async () => {
      await chooseAtFirstStep('/gorunmez-cerceve');
      // Aynı kökenli çerçeveler: üst sayfa içlerini okuyabilir
      const traps = () => page.evaluate<string[]>(`Array.from(document.querySelectorAll('iframe'), (f) => f.contentDocument.getElementById('p').value)`, 'sayfa');
      await sleep(1500);
      expect(await traps()).toEqual(['', '']);
      await clickField('devam');
      await waitFor(async () => (await value('p')) === 'gizli', 'üst sayfadaki parola adımının dolması');
      expect(await traps()).toEqual(['', '']);
      expect(bridge.requests().filter((logged) => logged.request.type === 'kimlik-bilgisi')).toHaveLength(2);
    });

    it('alt çerçevede parola adımı (Apple gibi): çerçeve üst sayfada görünürken kutu kendiliğinden dolar', async () => {
      await openLogin('/cerceveli-adimlar');
      const inFrame = <T,>(expression: string) => page.frameEvaluate<T>(frameServer.url, expression);
      const frameBox = await waitFor(
        () => page.boxOf((node) => node.nodeName === 'IFRAME' && (node.attributes.src ?? '').startsWith(`${frameServer.url}/adimlar`)),
        'giriş çerçevesi',
      );
      await clickInFrame(frameBox, inFrame, 'u');
      await waitFor(listBox, 'üst sayfada açılan liste');
      await sleep(600);
      await clickInList('.hesap');
      await waitFor(async () => (await inFrame<string>(`document.getElementById('u').value`)) === 'deniz', 'çerçevedeki e-postanın dolması');
      const button = await inFrame<Box>(
        `(() => { const r = document.getElementById('devam').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()`,
      );
      await page.click(frameBox.x + button.x + button.width / 2, frameBox.y + button.y + button.height / 2);
      await waitFor(async () => (await inFrame<string>(`document.getElementById('p').value`)) === 'gizli', 'çerçevedeki parolanın kendiliğinden dolması');
      expect(page.errors).toEqual([]);
    });

    it('açılır pencereden seçilen hesap da: parola adımında yazılır', async () => {
      // Açılır pencerenin yaptığı (ChromeBrowserTabService): sayfa bilgisi, doldurma, sadece kullanıcı adı yazıldıysa
      // arka plana hesabı bildirme. Testte açılır pencerenin yerine eklentinin bir sayfası.
      const control = await browser.open(`chrome-extension://${EXTENSION_ID}/kontrol.html`);
      try {
        await openLogin('/adimlar');
        const reply = await control.evaluate<{ usernameOnly?: boolean; remembered?: { ok: boolean } }>(
          `(async () => {
            const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
            const info = await chrome.tabs.sendMessage(tab.id, { type: 'GET_TAB_INFO' }, { frameId: 0 });
            const filled = await chrome.tabs.sendMessage(tab.id, { type: 'FILL_LOGIN_FORM', pageId: info.pageId, username: 'deniz', password: 'gizli' }, { frameId: 0 });
            const remembered = filled.usernameOnly
              ? await chrome.runtime.sendMessage({ type: 'ikinci-adim-hatirla', tabId: tab.id, frameId: 0, pageId: info.pageId, accountId: 'gh' })
              : undefined;
            return { usernameOnly: filled.usernameOnly, remembered };
          })()`,
          'sayfa',
        );
        expect(reply).toEqual({ usernameOnly: true, remembered: { ok: true } });
        await page.bringToFront();
        await clickField('devam');
        await waitFor(async () => (await value('p')) === 'gizli', 'parolanın dolması');
      } finally {
        await control.close();
      }
    });

    it('kullanıcı adını elle yazınca (hesap seçilmedi) parola adımında kendiliğinden bir şey yazılmaz', async () => {
      await openLogin('/adimlar');
      await clickField('u');
      await waitFor(listBox, 'liste');
      await page.press('Escape');
      await page.type('deniz');
      await clickField('devam');
      await waitFor(async () => (await page.evaluate<string>(`getComputedStyle(document.getElementById('adim2')).display`, 'sayfa')) !== 'none', 'parola adımı');
      await sleep(1500);
      expect(await value('p')).toBe('');
    });
  });
});
