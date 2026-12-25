// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import { connect } from 'node:net';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { extensionSocketPath } from '../../../desktop/src/extensionBridge';
import { encodeFrame, readFrame } from '../../../desktop/src/framing';
import { ROOT } from '../tarayici/eklentiKlasoru';
import { type Box, findChromium, launchChromium, sleep, type TestPage } from '../tarayici/chromium';
import { createVault, type DesktopApp, revealedRecords, startDesktop } from './masaustu';
import { browserArgs, EXTENSION_ID, prepareTestExtension, registerBridge, saveShot, startTestSite, waitFor } from './ortam';

/**
 * Chrome eklentisi ve gerçek masaüstü uygulaması, uçtan uca. Chrome for Testing kullanıcının profilinden ayrı, geçici bir
 * profilde açılır; eklenti dist/'in test kopyasıdır (köprü adı test adı: kurulu uygulamaya bağlanmaz); köprü, masaüstünün
 * test profilindeki başlatıcıdır. Sayfa deneme sitesinin
 * klasik formu (deneme-sitesi/). Bilgisayarın adı UCTAN_UCA_AD (varsayılan işletim sistemi): scripts/uctan-uca/calistir.mjs
 * aynı testi Mac'te, Ubuntu'da ve Windows'ta koşturur. TEST_STRATEJISI.md 9.6.
 */
const NAME = process.env.UCTAN_UCA_AD ?? ({ darwin: 'mac', linux: 'lnx', win32: 'win' } as Record<string, string>)[process.platform] ?? 'pc';
const USER = 'deniz@ornek.com';
const PASSWORD = 'Uctan-Uca-1';

let desktop: DesktopApp;
let site: Awaited<ReturnType<typeof startTestSite>>;
let browser: Awaited<ReturnType<typeof launchChromium>>;
let page: TestPage | undefined;
let extension: ReturnType<typeof prepareTestExtension> | undefined;
let unregister: (() => void) | undefined;

const fieldValue = (selector: string) => page!.evaluate<string>(`document.querySelector(${JSON.stringify(selector)}).value`, 'sayfa');
const listBox = () => page!.boxOf((node) => node.nodeName === 'IFRAME' && (node.attributes.src ?? '').includes('/inline.html#'));
const promptBox = () => page!.boxOf((node) => node.nodeName === 'IFRAME' && (node.attributes.src ?? '').includes('/kaydet.html#'));

/** Sayfadaki öğeye gerçek tıklama (alanın soluna yakın: sağdaki simgeye değil). */
async function clickSelector(selector: string): Promise<void> {
  const box = await waitFor(
    () =>
      page!.evaluate<Box | null>(
        `(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()`,
        'sayfa',
      ),
    selector,
  );
  await page!.click(box.x + Math.min(30, box.width / 2), box.y + box.height / 2);
}

/**
 * Eklentinin çerçevesindeki (liste ya da kaydetme önerisi) öğeye gerçek tıklama: çerçevenin yeri + öğenin çerçevedeki yeri.
 * İmleç önce öğeye gelir ve bekler: çerçeve tıklamayı yerinde 400 ms durmadan kabul etmez (inceleme bulgusu H13); bekleme
 * bunu kesinleştirir (imlecin kendisinin beklemesi şart değil).
 */
async function clickInFrame(frameBox: () => Promise<Box | undefined>, urlPart: string, find: string, what: string): Promise<void> {
  const outer = await waitFor(frameBox, `${what} çerçevesi`);
  const frame = await browser.frame(urlPart);
  try {
    const inner = await waitFor(
      () => frame.evaluate<Box | null>(`(() => { const e = ${find}; if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()`),
      what,
    );
    await page!.click(outer.x + inner.x + inner.width / 2, outer.y + inner.y + inner.height / 2, { hoverMs: 450 });
  } finally {
    frame.close();
  }
}

async function typeInto(selector: string, text: string): Promise<void> {
  await clickSelector(selector);
  await waitFor(() => page!.evaluate<boolean>(`document.activeElement === document.querySelector(${JSON.stringify(selector)})`, 'sayfa'), `${selector} odağı`);
  await page!.type(text);
}

const records = () =>
  revealedRecords<{ user: string; password: string; url?: string }>(desktop, `(_id, p) => ({ user: p.data.kullaniciAdi, password: p.data.parola, url: p.metadata.url })`);

beforeAll(async () => {
  site = await startTestSite();
  desktop = await startDesktop(NAME);
  await createVault(desktop, 'Uçtan uca');
  await desktop.vault(
    `app.saveRecord({ data: { kullaniciAdi: ${JSON.stringify(USER)}, parola: ${JSON.stringify(PASSWORD)} }, metadata: { serviceName: 'Deneme sitesi', url: ${JSON.stringify(site.url)} } })`,
  );
  const chrome = findChromium();
  if (!chrome) throw new Error('Chrome for Testing yok: npx playwright install chromium');
  extension = prepareTestExtension();
  browser = await launchChromium(chrome, {
    extension: extension.dir,
    args: browserArgs(),
    setupProfile: (profile) => {
      unregister = registerBridge(profile, desktop.launcher);
    },
  });
});

afterEach(async (context) => {
  if (context.task.result?.state === 'fail') {
    const name = `${NAME}-hata-${context.task.name.slice(0, 40).replace(/[^a-z0-9ğüşıöç]+/gi, '-')}`;
    if (page) saveShot(`${name}-sayfa`, await page.screenshot().catch(() => Buffer.alloc(0)));
    saveShot(`${name}-masaustu`, await desktop.screenshot().catch(() => Buffer.alloc(0)));
  }
  await page?.close();
  page = undefined;
});

afterAll(async () => {
  await browser?.close();
  unregister?.();
  extension?.cleanup();
  await desktop?.stop();
  await site?.stop();
});

describe(`Chrome eklentisi ve masaüstü uygulaması (${NAME})`, () => {
  it('eklenti masaüstüne bağlanır: iki tarafta aynı kod, onaylanınca eşleşir', async () => {
    page = await browser.open(`chrome-extension://${EXTENSION_ID}/index.html`);
    const popupText = () => page!.evaluate<string>('document.body.innerText', 'sayfa');
    const code = await waitFor(async () => (await popupText()).match(/(\d{3})\s?(\d{3})/)?.slice(1).join(''), 'eklentide eşleşme kodu');
    await page.evaluate(`[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Bağla').click()`, 'sayfa');
    const dialog = () => desktop.run<string>(`document.querySelector('[role=dialog]')?.innerText ?? ''`);
    const desktopCode = await waitFor(async () => {
      const text = await dialog();
      return text.includes('bağlanmak istiyor') && text.match(/(\d{3})\s?(\d{3})/)?.slice(1).join('');
    }, 'masaüstünde onay penceresi');
    expect(desktopCode).toBe(code);
    saveShot(`${NAME}-1-onay`, await desktop.screenshot());
    await desktop.click('Kodlar aynı, onayla');
    await waitFor(async () => (await popupText()).includes('Masaüstüne bağlı'), 'eklentinin eşleşmesi');
    saveShot(`${NAME}-2-eklenti`, await page.screenshot());
  });

  it('klasik girişte alan içi liste sayfanın odaklamasıyla açılmaz, tıklayınca açılır; hesap seçilince form dolar', async () => {
    page = await browser.open(`${site.url}/klasik`);
    await page.bringToFront();
    // Sayfanın focus() çağrısı listeyi açtırmaz: liste yalnız kutuya tıklayınca ya da yazınca açılır (inceleme bulgusu H13)
    await page.evaluate(`document.querySelector('input[name=email]').focus()`, 'sayfa');
    await sleep(1500);
    expect(await listBox()).toBeUndefined();
    await clickSelector('input[name=email]');
    await waitFor(listBox, 'alan içi liste');
    await sleep(600); // liste tıklamayı ancak en az 400 ms tam görünür kaldıktan sonra kabul eder (tıklatma koruması)
    saveShot(`${NAME}-3-liste`, await page.screenshot());
    await clickInFrame(listBox, '/inline.html#', `document.querySelector('.hesap')`, 'listedeki hesap');
    await waitFor(async () => (await fieldValue('input[name=password]')) === PASSWORD, 'parolanın dolması');
    expect(await fieldValue('input[name=email]')).toBe(USER);
  });

  it('yeni hesapla girişten sonra "Kaydet" önerilir; onaylanınca masaüstünün kasasına yazılır', async () => {
    page = await browser.open(`${site.url}/klasik`);
    await page.bringToFront();
    await typeInto('input[name=email]', 'yeni@ornek.com');
    await page.press('Escape'); // alan içi liste açıldıysa kapansın
    await typeInto('input[name=password]', 'Yeni-Parola-2');
    await clickSelector('button.dugme');
    await waitFor(promptBox, 'kaydetme önerisi');
    await sleep(600);
    saveShot(`${NAME}-4-kaydet`, await page.screenshot());
    await clickInFrame(promptBox, '/kaydet.html#', `[...document.querySelectorAll('button')].find((b) => b.textContent === 'Kaydet')`, '"Kaydet" düğmesi');
    await waitFor(async () => (await records()).some((r) => r.user === 'yeni@ornek.com' && r.password === 'Yeni-Parola-2'), 'masaüstünde yeni kayıt');
  });

  it('kasa kilitliyken listeden kilit açılır (test doğrulaması) ve form dolar', async () => {
    await desktop.vault('app.lock()');
    await desktop.waitFor(`__uu.app().getState().phase === 'locked'`, 'kilitlenme');
    page = await browser.open(`${site.url}/klasik`);
    await page.bringToFront();
    await clickSelector('input[name=email]');
    await page.press('ArrowDown');
    await waitFor(listBox, 'kilitli liste');
    await sleep(600);
    saveShot(`${NAME}-5-kilitli`, await page.screenshot());
    await clickInFrame(listBox, '/inline.html#', `document.querySelector('button')`, 'kilidi açma düğmesi');
    await desktop.waitFor(`__uu.app().getState().phase === 'unlocked'`, 'kilidin açılması', 30_000);
    await sleep(800);
    await clickInFrame(listBox, '/inline.html#', `document.querySelector('.hesap')`, 'açılan listedeki hesap');
    await waitFor(async () => (await fieldValue('input[name=password]')) === PASSWORD, 'parolanın dolması');
  });
  it('kayıtlı hesapta parola değişince "Güncelle" önerilir: masaüstünde parola değişir, "Geri al" eskisini geri getirir (inceleme bulgusu H16)', async () => {
    page = await browser.open(`${site.url}/klasik`);
    await page.bringToFront();
    await typeInto('input[name=email]', USER);
    await page.press('Escape');
    await typeInto('input[name=password]', 'Degisen-Parola-3');
    await clickSelector('button.dugme');
    await waitFor(promptBox, 'güncelleme önerisi');
    const prompt = await browser.frame('/kaydet.html#');
    try {
      await waitFor(async () => (await prompt.evaluate<string>('document.body.innerText')).includes('Güncelle'), '"Güncelle" düğmesi');
      saveShot(`${NAME}-6-guncelle`, await page.screenshot());
    } finally {
      prompt.close();
    }
    await clickInFrame(promptBox, '/kaydet.html#', `[...document.querySelectorAll('button')].find((b) => b.textContent === 'Güncelle')`, '"Güncelle" düğmesi');
    await waitFor(async () => (await records()).some((r) => r.user === USER && r.password === 'Degisen-Parola-3'), 'masaüstünde güncellenen parola');
    await clickInFrame(promptBox, '/kaydet.html#', `[...document.querySelectorAll('button')].find((b) => b.textContent === 'Geri al')`, '"Geri al" düğmesi');
    await waitFor(async () => (await records()).some((r) => r.user === USER && r.password === PASSWORD), 'masaüstünde geri gelen parola');
    saveShot(`${NAME}-7-geri-alindi`, await page.screenshot());
    expect((await records()).filter((r) => r.user === USER)).toHaveLength(1);
  });

  it('kullanıcı adını sayfa betikle yazıp formu kendisi gönderirse "Güncelle" önerilmez: yalnız yeni kayıt, kasadaki parola değişmez (inceleme bulgusu H16)', async () => {
    page = await browser.open(`${site.url}/klasik`);
    await page.bringToFront();
    await typeInto('input[name=password]', 'Betik-Parola-4');
    await page.press('Escape');
    await page.evaluate(
      `(() => { const e = document.querySelector('input[name=email]'); e.value = ${JSON.stringify(USER)}; e.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('button.dugme').click(); return true; })()`,
      'sayfa',
    );
    await waitFor(promptBox, 'kaydetme önerisi');
    const prompt = await browser.frame('/kaydet.html#');
    try {
      const text = await waitFor(async () => {
        const value = await prompt.evaluate<string>('document.body.innerText');
        return value.includes('yeni kayıt') ? value : undefined;
      }, 'yeni kayıt önerisi');
      saveShot(`${NAME}-8-betikle-yeni-kayit`, await page.screenshot());
      expect(await prompt.evaluate<boolean>(`[...document.querySelectorAll('button')].some((b) => b.textContent === 'Güncelle')`)).toBe(false);
      // Açıklama var olan kaydın değişmeyeceğini söyler ("Güncellemek için kullanıcı adını kendin yaz…")
      expect(text).toContain('kaydı değişmez');
    } finally {
      prompt.close();
    }
    expect((await records()).find((r) => r.user === USER)?.password).toBe(PASSWORD);
  });

  it('köprü soketine imzalı köprü dışından bağlanan cevap alamaz; köprü tarayıcı dışından başlatılınca çalışmaz (inceleme bulgusu H23)', async () => {
    const socketPath = extensionSocketPath(desktop.userData);
    const origin = `chrome-extension://${EXTENSION_ID}/`;
    if (process.platform === 'linux') {
      // Linux'ta soketin denetimi paketteki setgid köprünün grubuna bakar (MASAUSTU_LINUX.md 7.10): geliştirme
      // çalıştırmasının köprüsü setgid değildir, uygulama onu denetlemez. Burada yalnız köprünün kendi denetimi.
      const bridge = spawnSync(path.join(ROOT, 'desktop', 'out', 'linux', 'kopru'), [socketPath, origin], { input: '', timeout: 10_000, encoding: 'utf8' });
      expect(bridge.status).toBe(78);
      expect(bridge.stderr).toContain('yalnız bir tarayıcı');
      return;
    }
    // Test süreci (Node) aynı kullanıcı ama bizim imzalı köprümüz değil: bağlantı istek okunmadan kapanır
    const outcome = await new Promise<string>((resolve) => {
      const connection = connect(socketPath, () =>
        connection.write(encodeFrame({ origin: `chrome-extension://${EXTENSION_ID}/`, client: { id: '6f1c2b8e-1d2a-4c3b-9e4f-5a6b7c8d9e0f', key: 'a'.repeat(43), name: 'x' }, request: { type: 'durum' } })),
      );
      connection.on('error', () => undefined);
      readFrame(connection).then(
        () => resolve('cevap'),
        () => resolve('kapandı'),
      );
    });
    expect(outcome).toBe('kapandı');
    // İmzalı köprü programını tarayıcı yerine başka bir program başlatır: açılmaz (Windows'ta yardımcının köprü kipi)
    const [program, args] =
      process.platform === 'win32'
        ? [path.join(ROOT, 'desktop', 'out', 'yardimci', 'Codeyzer Pass Helper.exe'), ['kopru', socketPath, origin]]
        : [path.join(ROOT, 'desktop', 'out', 'Codeyzer Pass Bridge'), [socketPath, origin]];
    const bridge = spawnSync(program, args, { input: '', timeout: 10_000, encoding: 'utf8' });
    if (process.platform === 'darwin') {
      // macOS'ta çekirdek açmaz (imzadaki başlatma kısıtı, H20): köprünün kendi denetimine sıra gelmez
      expect(bridge.signal).toBe('SIGKILL');
    } else {
      expect(bridge.status).toBe(78);
      expect(bridge.stderr).toContain('yalnız bir tarayıcı');
    }
  });

  it('başlatıcı köprünün girişini tarayıcının borusundan başka yere yönlendirirse köprü çalışmaz (CHROME_EKLENTISI.md 6.8)', async () => {
    // Başlatıcı kullanıcının dosyasıdır: onu değiştiren program köprüyü yine tarayıcının çocuğu olarak açar ama girişini kendi
    // dosyasına bağlar. İmza ve üst süreç denetimleri geçer; köprü kanallarının tarayıcının elinde olmadığını görüp kapanmalı.
    const original = readFileSync(desktop.launcher, 'utf8');
    const dir = mkdtempSync(path.join(os.tmpdir(), 'cz-baslatici-'));
    const input = path.join(dir, 'girdi');
    const log = path.join(dir, 'hata.log');
    writeFileSync(input, '');
    const tampered =
      process.platform === 'win32'
        ? original.replace(/%\*\r\n/, `%* < "${input}" 2> "${log}"\r\n`)
        : original.replace(/"\$@"\n/, `"$@" < '${input}' 2> '${log}'\n`);
    expect(tampered).not.toBe(original);
    writeFileSync(desktop.launcher, tampered);
    try {
      page = await browser.open(`chrome-extension://${EXTENSION_ID}/index.html`);
      const refused = await waitFor(() => existsSync(log) && readFileSync(log, 'utf8'), 'köprünün hata iletisi');
      expect(refused).toContain('yalnız bir tarayıcı');
    } finally {
      writeFileSync(desktop.launcher, original);
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it.runIf(process.platform === 'darwin')('ağ yardımcısı Codeyzer Pass dışından başlatılınca açılmaz (başlatma kısıtı, inceleme bulgusu H20)', () => {
    const sync = path.join(ROOT, 'desktop', 'out', 'Codeyzer Pass Sync.app', 'Contents', 'MacOS', 'Codeyzer Pass Sync');
    const started = spawnSync(sync, [], { input: '', timeout: 10_000, encoding: 'utf8' });
    expect(started.signal).toBe('SIGKILL');
  });
});
