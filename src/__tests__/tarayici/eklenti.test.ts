// @vitest-environment node
import { rmSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { findChromium, launchChromium, serve, type TestPage } from './chromium';
import { EXTENSION_ID, prepareExtension } from './eklentiKlasoru';

// Derlenmiş içerik betiği (npm run build:eklenti) gerçek eklenti olarak yüklenir ve açılır pencerenin
// kullandığı mesajlaşmayla sürülür: içerik betiğinin sayfaya girmesi, mesaj alması, sayfa kimliği.
const CHROMIUM = findChromium();

const LOGIN = (title: string) =>
  `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title></head><body>` +
  `<form><input id="u" name="username"><input id="p" type="password" name="password"><button>Giriş</button></form></body></html>`;

describe.skipIf(!CHROMIUM)('eklentinin içerik betiği (derlenmiş hali, gerçek eklenti olarak)', () => {
  let extension: string;
  let server: Awaited<ReturnType<typeof serve>>;
  let browser: Awaited<ReturnType<typeof launchChromium>>;
  let page: TestPage;
  let popup: TestPage;

  beforeAll(async () => {
    extension = prepareExtension({ tabs: true });

    server = await serve({ '/giris': { type: 'text/html', body: LOGIN('Giriş') }, '/baska': { type: 'text/html', body: LOGIN('Başka sayfa') } });
    browser = await launchChromium(CHROMIUM!, { extension });
    page = await browser.open(`${server.url}/giris`);
    popup = await browser.open(`chrome-extension://${EXTENSION_ID}/kontrol.html`);
  });

  afterAll(async () => {
    await page?.close();
    await popup?.close();
    await browser?.close();
    await server?.close();
    if (extension) rmSync(extension, { recursive: true, force: true });
  });

  const fromPopup = <T>(expression: string) => popup.evaluate<T>(expression, 'sayfa');
  const tabOf = (url: string) =>
    fromPopup<number>(`chrome.tabs.query({}).then((tabs) => tabs.find((tab) => tab.url === ${JSON.stringify(url)})?.id)`);
  const send = <T>(tabId: number, message: unknown) =>
    fromPopup<T>(`chrome.tabs.sendMessage(${tabId}, ${JSON.stringify(message)}, { frameId: 0 })`);

  /** Sayfaya girdikten sonra içerik betiği (document_idle) hazır olana kadar bekler. */
  async function infoOf(tabId: number, url: string) {
    for (let attempt = 0; attempt < 50; attempt++) {
      const info = await send<{ url: string; pageId: string }>(tabId, { type: 'GET_TAB_INFO' }).catch(() => undefined);
      if (info?.url === url) return info;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error(`İçerik betiği cevap vermedi: ${url}`);
  }

  it('sayfa bilgisini verir ve aynı sayfanın kimliğiyle gelen isteği doldurur', async () => {
    const tabId = await tabOf(`${server.url}/giris`);
    const info = await infoOf(tabId, `${server.url}/giris`);
    expect(info).toMatchObject({ success: true, url: `${server.url}/giris` });
    expect(info.pageId).toMatch(/^[0-9a-f]{32}$/);

    const reply = await send(tabId, { type: 'FILL_LOGIN_FORM', pageId: info.pageId, username: 'deniz', password: 'gizli' });
    expect(reply).toEqual({ success: true });
    expect(await page.evaluate('document.getElementById("p").value', 'sayfa')).toBe('gizli');
  });

  it('sekme başka sayfaya geçtiyse eski kimlikle gelen doldurma isteği reddedilir, parola yazılmaz', async () => {
    await page.navigate(`${server.url}/giris`);
    const tabId = await tabOf(`${server.url}/giris`);
    const before = await infoOf(tabId, `${server.url}/giris`);

    await page.navigate(`${server.url}/baska`);
    const after = await infoOf(tabId, `${server.url}/baska`);
    expect(after.pageId).not.toBe(before.pageId);

    const reply = await send(tabId, { type: 'FILL_LOGIN_FORM', pageId: before.pageId, username: 'deniz', password: 'gizli' });
    expect(reply).toEqual({ success: false, reason: 'sayfa-degisti' });
    expect(await page.evaluate('document.getElementById("p").value', 'sayfa')).toBe('');
  });

  it('içerik betiği sayfanın dünyasına bir şey bırakmaz', async () => {
    expect(await page.evaluate('Object.keys(window).filter((key) => /codeyzer/i.test(key))', 'sayfa')).toEqual([]);
    expect(page.errors).toEqual([]);
  });
});
