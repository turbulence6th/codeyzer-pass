// @vitest-environment node
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { findChromium, launchChromium, serve, type TestPage } from './chromium';
import { SAYFALAR } from './sayfalar';

// İçerik betiğinin gerçek tarayıcıdaki davranışı: görünürlük (sayfa düzeni gerekir), gölge DOM, sayfanın kendi
// betikleri (React, e-Devlet'in keyup'ı). Kod içerik betikleri gibi sayfanın ayrı dünyasında çalışır.
// Çalıştırma: npm run test:tarayici (Chromium bulunamazsa testler atlanır; CHROME_PATH ile verilebilir).
const CHROMIUM = findChromium();

async function bundle(entry: string, options: Parameters<typeof build>[0] = {}): Promise<string> {
  const result = await build({
    entryPoints: [fileURLToPath(new URL(entry, import.meta.url))],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: 'chrome120',
    write: false,
    logLevel: 'silent',
    ...options,
  });
  return result.outputFiles![0].text;
}

describe.skipIf(!CHROMIUM)('içerik betiği gerçek tarayıcıda', () => {
  let harness: string;
  let server: Awaited<ReturnType<typeof serve>>;
  let browser: Awaited<ReturnType<typeof launchChromium>>;
  const pages: TestPage[] = [];

  beforeAll(async () => {
    harness = await bundle('./harness.ts');
    const react = await bundle('./reactGiris.tsx', { jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' }, minify: true });
    const files: Record<string, { type: string; body: string }> = { '/react.js': { type: 'text/javascript', body: react } };
    for (const [route, html] of Object.entries(SAYFALAR)) files[route] = { type: 'text/html', body: html };
    server = await serve(files);
    browser = await launchChromium(CHROMIUM!);
  });

  afterAll(async () => {
    for (const page of pages) await page.close();
    await browser?.close();
    await server?.close();
  });

  async function open(route: string, ready?: string): Promise<TestPage> {
    const page = await browser.open(`${server.url}${route}`, { isolated: harness, ready });
    pages.push(page);
    return page;
  }

  const value = (page: TestPage, selector: string) => page.evaluate<string>(`document.querySelector(${JSON.stringify(selector)}).value`, 'sayfa');

  it('e-Devlet (eski): T.C. kimlik no, görünür maskeli kutu ve sitenin keyup ile doldurduğu gizli kutu', async () => {
    const page = await open('/edevlet-eski');
    expect(await page.evaluate('__codeyzer.fields()')).toEqual({ username: 'tckn', password: 'fake_password', hidden: ['parolam'] });
    expect(await page.evaluate('__codeyzer.fill("12345678901", "87654321")')).toEqual({ success: true });
    expect(await value(page, '#tckn')).toBe('12345678901');
    expect(await value(page, '#fake_password')).toBe('87654321');
    expect(await value(page, '#parolam')).toBe('87654321');
    expect(await page.evaluate('document.getElementById("parolam").getAttribute("value")', 'sayfa')).toBeNull();
    expect(page.errors).toEqual([]);
  });

  it('Findeks: kilitli açılan, odaklanınca boşaltılan parola kutusu; parola sayfanın tepkisinden sonra yazılır', async () => {
    const page = await open('/findeks');
    expect(await page.evaluate('__codeyzer.fields()')).toEqual({ username: 'tckn', password: 'fake_password', hidden: ['parolam'] });
    expect(await page.evaluate('__codeyzer.fill("12345678901", "123456")')).toEqual({ success: true });
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(await value(page, '#tckn')).toBe('12345678901');
    expect(await value(page, '#fake_password')).toBe('123456');
    expect(await value(page, '#parolam')).toBe('123456');
    expect(await value(page, '#dummy_username')).toBe('');
    expect(await page.evaluate('document.getElementById("fake_password").getAttribute("value")', 'sayfa')).toBeNull();
    expect(page.errors).toEqual([]);
  });

  it('e-Devlet (yeni): sayı kutusundaki kimlik no ve new-password işaretli parola kutusu', async () => {
    const page = await open('/edevlet-yeni');
    expect(await page.evaluate('__codeyzer.fill("12345678901", "gizli")')).toEqual({ success: true });
    expect(await value(page, '#tridField')).toBe('12345678901');
    expect(await value(page, '#egpField')).toBe('gizli');
  });

  it('React: kontrollü alanlarda durum güncellenir ve yeniden çizimde değerler kaybolmaz', async () => {
    const page = await open('/react', 'Boolean(document.getElementById("durum"))');
    expect(await page.evaluate('__codeyzer.fill("deniz", "gizli")')).toEqual({ success: true });
    expect(await page.evaluate('document.getElementById("durum").textContent', 'sayfa')).toBe('deniz|gizli');
    await page.evaluate('document.getElementById("yenile").click()', 'sayfa');
    expect(await value(page, '[name="username"]')).toBe('deniz');
    expect(await value(page, '[name="password"]')).toBe('gizli');
  });

  it('parola değiştirme: sadece mevcut parola alanı doldurulur', async () => {
    const page = await open('/sifre-degistir');
    await page.evaluate('__codeyzer.fill("", "gizli")');
    expect(await value(page, '#mevcut')).toBe('gizli');
    expect(await value(page, '#yeni')).toBe('');
    expect(await value(page, '#tekrar')).toBe('');
  });

  it('tuzaklar: sayfa dışına itilmiş, saydam, sıfır boyutlu, kırpılmış ve gizli alanlar görünmez sayılır ve doldurulmaz', async () => {
    const page = await open('/tuzaklar');
    for (const id of ['t1', 't2', 't3', 't4', 't5', 't6', 't7', 't8', 't9']) {
      expect(await page.evaluate(`__codeyzer.visible('#${id}')`), id).toBe(false);
    }
    expect(await page.evaluate('__codeyzer.visible("#u")')).toBe(true);
    expect(await page.evaluate('__codeyzer.fields()')).toEqual({ username: 'u', password: 'p', hidden: [] });
    await page.evaluate('__codeyzer.fill("deniz", "gizli")');
    const traps = await page.evaluate<string[]>(
      `[...document.querySelectorAll('[id^="t"]')].filter((input) => input.value).map((input) => input.id)`,
      'sayfa',
    );
    expect(traps).toEqual([]);
  });

  it('alakasız kutular: adında "pass" ya da "pin" geçen teslimat kutularına parola yazılmaz', async () => {
    const page = await open('/alakasiz');
    await page.evaluate('__codeyzer.fill("deniz@ornek.com", "gizli")');
    expect(await value(page, '#p')).toBe('gizli');
    const filled = await page.evaluate<string[]>(`[...document.querySelectorAll('#teslimat input')].filter((input) => input.value).map((input) => input.name)`, 'sayfa');
    expect(filled).toEqual([]);
  });

  it('çok adımlı giriş: kimlik kutusu doldurulur; bülten kutusu ve gizli parola kutusu doldurulmaz', async () => {
    const page = await open('/cok-adimli');
    expect(await page.evaluate('__codeyzer.fill("deniz@ornek.com", "gizli")')).toEqual({ success: true, usernameOnly: true }); // Parola adımı arka planda beklenir
    expect(await value(page, '#identifier')).toBe('deniz@ornek.com');
    expect(await value(page, '[name="bulten"]')).toBe('');
    expect(await value(page, '#gizliSifre')).toBe('');
  });

  it('gölge DOM: bileşenin içindeki giriş formu', async () => {
    const page = await open('/golge');
    await page.evaluate('__codeyzer.fill("deniz@ornek.com", "gizli")');
    const shadow = (id: string) => page.evaluate<string>(`document.querySelector('giris-formu').shadowRoot.getElementById('${id}').value`, 'sayfa');
    expect(await shadow('u')).toBe('deniz@ornek.com');
    expect(await shadow('p')).toBe('gizli');
  });

  it('odaklanınca parola kutusuna dönen metin kutusu: doldurulur ve maskelenir', async () => {
    const page = await open('/metin-sifre');
    await page.evaluate('__codeyzer.fill("deniz", "gizli")');
    expect(await value(page, '#p')).toBe('gizli');
    expect(await page.evaluate('document.getElementById("p").type', 'sayfa')).toBe('password');
  });

  it('1000Kitap: formsuz sayfada üstteki e-posta kutusu değil giriş kutusu', async () => {
    const page = await open('/bin-kitap');
    await page.evaluate('__codeyzer.fill("deniz", "gizli")');
    expect(await value(page, '#u')).toBe('deniz');
    expect(await value(page, '#p')).toBe('gizli');
    expect(await value(page, '#ust')).toBe('');
  });

  it('aynı sayfada giriş ve kayıt formu: giriş formu doldurulur', async () => {
    const page = await open('/giris-ve-kayit');
    await page.evaluate('__codeyzer.fill("deniz@ornek.com", "gizli")');
    expect(await value(page, '#u')).toBe('deniz@ornek.com');
    expect(await value(page, '#p')).toBe('gizli');
    expect(await value(page, '#kayitEposta')).toBe('');
    expect(await value(page, '#kayitSifre')).toBe('');
  });

  it('sayfanın odağı yokken (açılır pencere açık) olaylar kullanıcı yazmış gibi sırayla gelir', async () => {
    const page = await open('/olaylar');
    expect(await page.evaluate('document.hasFocus()', 'sayfa')).toBe(false);
    await page.evaluate('__codeyzer.fill("deniz", "gizli")');
    expect(await page.evaluate('olaylar', 'sayfa')).toEqual([
      'username:focus', 'username:keydown', 'username:input', 'username:keyup', 'username:change', 'username:blur',
      'password:focus', 'password:keydown', 'password:input', 'password:keyup', 'password:change',
    ]);
  });

  it('sayfa bilgisi ve başka sayfanın kimliğiyle gelen doldurma isteği', async () => {
    const page = await open('/bilgi');
    expect(await page.evaluate('__codeyzer.info()')).toEqual({
      success: true,
      pageId: 'test-sayfasi',
      url: `${server.url}/bilgi`,
      siteName: 'GitHub',
      username: 'deniz',
      password: 'yazilan-sifre',
      login: 'parola',
    });
    expect(await page.evaluate('__codeyzer.fillFromOtherPage("baskasi", "calinacak")')).toEqual({ success: false, reason: 'sayfa-degisti' });
    expect(await value(page, '#p')).toBe('yazilan-sifre');
  });

  it('parola kutusu olmayan büyük formda giriş alanı araması sayfayı dondurmaz (400 kutu)', async () => {
    const page = await open('/buyuk-form');
    const elapsed = await page.evaluate<number>('(() => { const started = performance.now(); __codeyzer.fields(); return performance.now() - started; })()');
    expect(await page.evaluate('__codeyzer.fields()')).toBeNull();
    // Önceden 1,4 sn (her kullanıcı adı adayı için bütün form yeniden süzülüyordu); doğrusal tarama ~10 ms
    expect(elapsed).toBeLessThan(200);
  });
});

