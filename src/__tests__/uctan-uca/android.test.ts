// @vitest-environment node
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { sleep } from '../tarayici/chromium';
import { androidDevice, FIXTURE_ID } from './android';
import { createVault, type DesktopApp, revealedRecords } from './masaustu';
import { saveShot, waitFor } from './ortam';

/**
 * Android emülatöründe uygulama, uçtan uca: kasa arayüzden kurulur; yerel bir uygulamanın giriş ekranında (deneme-giris)
 * girilen hesap sistemin "Kaydet" önerisiyle kasaya gelir. Kasa kilitliyken bekleyen kayıt mühürlü durur (parola ve
 * kullanıcı adı açık yazılmaz), kilit açılınca uygulamaya bağlı yazılır; kasa açıkken yeni parola var olan kaydı günceller;
 * kayıtlı hesap aynı uygulamada önerilir ve doldurulur. Emülatör aynı ağdaki cihazları göremediği için (ağ çevirisi)
 * eşitleme testine girmez. Emülatörü scripts/uctan-uca/calistir.mjs Windows makinesinde açar; seri adı yoksa atlanır.
 * TEST_STRATEJISI.md 9.6.
 */
const SERIAL = process.env.UCTAN_UCA_ANDROID;
const USER = 'deniz@ornek.com';
// Küçük harf: büyük harfte adb input Shift'le yazar, klavye bir sonraki harfi kaçırabiliyor
const FIRST = 'parola123';
const SECOND = 'yeniparola456';
/** Emülatörde adımlar yavaş (uiautomator dökümü, harf harf yazma, sistemin kaydetme penceresi). */
const STEP_TIMEOUT = 180_000;

let device: ReturnType<typeof androidDevice>;
let app: DesktopApp;

type Saved = { user: string; password: string; app?: string; certs: number };
const records = () =>
  revealedRecords<Saved>(
    app,
    `(_id, p) => ({ user: p.data.kullaniciAdi, password: p.data.parola, app: p.metadata.android, certs: ((p.metadata.androidCerts ?? {})[${JSON.stringify(FIXTURE_ID)}] ?? []).length })`,
  );

describe.skipIf(!SERIAL)('Android emülatörü: kasa ve otomatik doldurma', () => {
  beforeAll(async () => {
    device = androidDevice(SERIAL!, process.env.ADB ?? 'adb');
    device.openApp();
    app = await device.webView('and');
    await createVault(app, 'Emülatör');
  });

  afterEach(async (context) => {
    if (context.task.result?.state !== 'fail') return;
    console.log(`[and] ${context.task.name}: ${device.diagnose()}`);
    const name = `and-hata-${context.task.name.slice(0, 40).replace(/[^a-z0-9ğüşıöç]+/gi, '-')}`;
    saveShot(`${name}-ekran`, device.screen());
    saveShot(`${name}-uygulama`, await app.screenshot().catch(() => Buffer.alloc(0)));
  });

  afterAll(async () => {
    await app?.stop();
  });

  it('kasa kilitliyken yerel uygulamadaki giriş "Kaydet"le saklanır: bekleyen kayıt mühürlü, kilit açılınca uygulamaya bağlı yazılır', async () => {
    await app.vault('app.lock()');
    await device.login(USER, FIRST);
    // Sistemin kaydetme penceresinde ne kaydedileceği görünür: uygulamanın adı ve kullanıcı adı (inceleme bulgusu H11)
    await device.waitNode((node) => node.pkg !== FIXTURE_ID && node.text.includes(USER), 'kaydetme penceresinde kullanıcı adı');
    saveShot('and-1-kaydet-onerisi', device.screen());
    await device.acceptSave();
    const pending = device.vaultFile('codeyzer.kaydedilecek.depo');
    expect(pending, 'bekleyen kayıt dosyası').toBeTruthy();
    expect((JSON.parse(pending!) as { items: unknown[] }).items).toHaveLength(1);
    expect(pending).not.toContain(FIRST);
    expect(pending).not.toContain(USER);
    device.openApp();
    await app.vault('app.unlock()');
    const saved = await waitFor(async () => (await records()).find((record) => record.user === USER && record.password === FIRST), 'kasaya yazılması', 30_000).catch(
      async (error: Error) => {
        // Deneme hesabının parolası: kayıt yazılmış ama başka değerle mi, hiç mi yazılmamış
        throw new Error(`${error.message}; kasadaki kayıtlar: ${JSON.stringify(await records())}`);
      },
    );
    expect(saved.app).toBe(FIXTURE_ID);
    expect(saved.certs).toBeGreaterThan(0);
    expect(device.vaultFiles()).not.toContain('codeyzer.kaydedilecek.depo');
    saveShot('and-2-yazildi', await app.screenshot());
  }, STEP_TIMEOUT);

  it('kasa açıkken yeni parolayla giriş var olan kaydı günceller', async () => {
    const before = (await records()).length;
    await device.login(USER, SECOND);
    await device.acceptSave();
    await waitFor(async () => (await records()).some((record) => record.user === USER && record.password === SECOND), 'kaydın güncellenmesi', 30_000);
    expect((await records()).length).toBe(before);
  }, STEP_TIMEOUT);

  it('kayıtlı hesap yerel uygulamanın giriş ekranında önerilir', async () => {
    device.adb('shell', 'am', 'start', '-W', '-n', `${FIXTURE_ID}/.GirisActivity`);
    const field = await device.waitNode((node) => node.pkg === FIXTURE_ID && node.cls === 'android.widget.EditText', 'kullanıcı adı alanı', 20_000);
    const before = device.autofillResponses(FIXTURE_ID).counts.length;
    device.tap(field);
    // Codeyzer Pass bu dokunuşa cevap verir: bilinen her hesap ayrı öneri, sonda "Kasada ara"; uyan hesap yoksa tek öneri
    // ("Codeyzer Pass ile doldur"). En az 2 veri kümesi: bu uygulamaya bağlı hesap önerildi. Öneri klavyenin şeridinde
    // (Gboard, satır içi) başka süreçte çizildiğinden dökümden seçilemez: seçip doldurmak bu testte yok (TEST_STRATEJISI.md 9.6).
    const offered = await waitFor(
      async () => {
        const { counts } = device.autofillResponses(FIXTURE_ID);
        return counts.length > before ? counts.at(-1) : undefined;
      },
      "Codeyzer Pass'in cevabı",
      20_000,
    ).catch((error: Error) => {
      const lines = device
        .autofillResponses(FIXTURE_ID)
        .dump.split('\n')
        .filter((line) => /NUM_DATASETS|mSessionLogs/.test(line))
        .slice(-8);
      throw new Error(`${error.message}; dumpsys autofill: ${lines.map((line) => line.trim()).join(' | ')}`);
    });
    expect(offered).toBeGreaterThanOrEqual(2);
    // Görüntüde klavye ve öneri şeridi görünsün
    await sleep(3000);
    saveShot('and-3-oneri', device.screen());
  }, STEP_TIMEOUT);

  it('uygulamaya bağlı kayıt yokken aynı kullanıcı adı ve parolalı ilgisiz kayda sorusuz bağlanmaz: sorulur, "Geri al" bağı kaldırır (inceleme bulgusu H11)', async () => {
    const other = 'ayse@ornek.com';
    const shared = 'ortakparola789';
    const appOf = async () => JSON.stringify((await records()).find((record) => record.user === other)?.app ?? '');
    await app.vault(`app.saveRecord({ data: { kullaniciAdi: ${JSON.stringify(other)}, parola: ${JSON.stringify(shared)} }, metadata: { serviceName: 'Gmail', url: 'https://mail.google.com' } })`);
    await device.login(other, shared);
    await device.acceptSave();
    device.openApp();
    // Bekleyen giriş yazılmaz, nereye yazılacağı sorulur; giriş cevaba kadar kutuda mühürlü kalır
    await app.waitFor(`__uu.app().getState().savedLoginQuestions.length === 1`, 'bağlama sorusu', 60_000);
    await app.waitFor(`!!__uu.button('Gmail kaydına bağla')`, 'soru penceresi', 30_000);
    expect(await appOf()).not.toContain(FIXTURE_ID);
    expect(device.vaultFiles()).toContain('codeyzer.kaydedilecek.depo');
    saveShot('and-4-baglama-sorusu', await app.screenshot());
    await app.click('Gmail kaydına bağla');
    await waitFor(async () => (await appOf()).includes(FIXTURE_ID), 'Gmail kaydının uygulamaya bağlanması', 30_000);
    expect((await records()).filter((record) => record.user === other)).toHaveLength(1);
    expect(device.vaultFiles()).not.toContain('codeyzer.kaydedilecek.depo');
    // Önceki senaryonun güncelleme bildirimi de "Geri al"la ekranda olabilir: bu bağlamanınki seçilir
    const undoButton = `(() => {
      const isUndo = (b) => b.textContent.trim() === 'Geri al';
      const toastOf = (b) => { let e = b; while (e.parentElement && [...e.parentElement.querySelectorAll('button')].filter(isUndo).length === 1) e = e.parentElement; return e; };
      return [...document.querySelectorAll('button')].filter(isUndo).find((b) => toastOf(b).textContent.includes('Gmail kaydına bağlandı'));
    })()`;
    await app.waitFor(`!!${undoButton}`, 'bağlamanın "Geri al"ı', 15_000);
    saveShot('and-5-baglandi-geri-al', await app.screenshot());
    await app.run(`${undoButton}.click()`);
    await waitFor(async () => !(await appOf()).includes(FIXTURE_ID), 'bağın geri alınması', 30_000);
  }, STEP_TIMEOUT);
});
