import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sealBackup } from '../../core/backup';
import type { BackupContents } from '../../core/backup';
import { parseOtpAuth, totp } from '../../core/otp';
import { findChromium, launchChromium, serve, sleep } from './chromium';
import type { TestPage } from './chromium';

/**
 * Yedek açıcı gerçek tarayıcıda (YEDEK_VE_KURTARMA.md 3.13): sayfa dosyadan (file://) açılır, uygulamanın gerçek yedek
 * koduyla 600 000 turla alınmış yedek seçilir, parola yazılır. Kayıtlar, gizli parola, doğrulama kodu, arama ve hata
 * iletileri denenir. Açıcı yalnız gösterir: sayfanın bütün istekleri kaydedilir (ağa, yani http, https ya da ws'ye hiçbiri
 * gitmemeli), indirmeye izin verilen boş klasör sayfadaki her düğmeye basıldıktan sonra da boş kalmalı, tarayıcının
 * depolarına bir şey yazılmamalı, yazdırılan sayfada kayıtlar olmamalı. YEDEK_ACICI_EKRAN verilirse ekran görüntüleri o
 * klasöre yazılır (arayüz gözle denetlenir, 9.3).
 */

const chromium = findChromium();
const ACICI = fileURLToPath(new URL('../../../yedek-acici/yedek-acici.html', import.meta.url));
const EKRAN = process.env.YEDEK_ACICI_EKRAN;

interface OrnekYedek {
  password: string;
  createdAt: number;
  device: BackupContents['device'];
  records: BackupContents['records'];
}

const ornek = JSON.parse(readFileSync(new URL('../../../test-verileri/yedek/ornek.json', import.meta.url), 'utf8')) as OrnekYedek;
const PAROLA = ornek.password;
const icerik: BackupContents = { createdAt: ornek.createdAt, device: ornek.device, records: ornek.records };

/** Örnek kayıtların ekrandaki sırası (uygulamanın listesindeki sıra; birim testi bunu uygulamanın sıralamasıyla sınar). */
const BASLIKLAR = [
  'Ali\'nin "eski" e-postası',
  'amazon',
  'Apple',
  'com.ornek.banka',
  'Çiçek Sepeti',
  'e-Devlet',
  'Eski Posta',
  'GitHub',
  'GitHub',
  'Işık Üniversitesi',
  'İş Bankası',
  'Kargo 26',
  'Kargo 104',
  'ornek.com.tr',
  'Örnek',
  'Steam',
  'Şekerbank',
  'WhatsApp',
];

/** Sayfanın DevTools hedefine ikinci bir bağlantı: bütün olayları (ağ istekleri, indirmeler, günlük) toplar. */
async function oturum(webSocketUrl: string) {
  const socket = new WebSocket(webSocketUrl);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = reject;
  });
  let sira = 0;
  const bekleyen = new Map<number, (mesaj: { result?: any; error?: { message: string } }) => void>();
  const olaylar: Array<{ method: string; params: any }> = [];
  socket.onmessage = (event) => {
    const mesaj = JSON.parse(String(event.data));
    if (mesaj.method) olaylar.push(mesaj);
    if (mesaj.id !== undefined) bekleyen.get(mesaj.id)?.(mesaj);
  };
  const gonder = (method: string, params: Record<string, unknown> = {}) =>
    new Promise<any>((resolve, reject) => {
      const id = ++sira;
      bekleyen.set(id, (mesaj) => (mesaj.error ? reject(new Error(`${method}: ${mesaj.error.message}`)) : resolve(mesaj.result)));
      socket.send(JSON.stringify({ id, method, params }));
    });
  return { gonder, olaylar, kapat: () => socket.close() };
}

type Oturum = Awaited<ReturnType<typeof oturum>>;

async function bekle(kosul: () => Promise<boolean>, sure = 20_000) {
  const basla = Date.now();
  while (!(await kosul())) {
    if (Date.now() - basla > sure) throw new Error('Koşul zamanında sağlanmadı.');
    await sleep(100);
  }
}

describe.skipIf(!chromium)('Yedek açıcı gerçek tarayıcıda', () => {
  let klasor: string;
  let yedekYolu: string;

  beforeAll(async () => {
    klasor = mkdtempSync(path.join(os.tmpdir(), 'codeyzer-yedek-acici-'));
    yedekYolu = path.join(klasor, 'codeyzer-pass-yedek-2026-11-01.json');
    // Uygulamanın gerçek yedek kodu; tur, yedeği alan cihazda ölçülmeden önceki yedeklerinki (en azı)
    writeFileSync(yedekYolu, await sealBackup(icerik, PAROLA, { iterations: 600_000 }));
    writeFileSync(path.join(klasor, 'yedek-degil.txt'), 'bu bir yedek değil');
    if (EKRAN) mkdirSync(EKRAN, { recursive: true });
  });

  afterAll(() => {
    rmSync(klasor, { recursive: true, force: true });
  });

  /**
   * Tarayıcıyı açar, açıcıyı yükler. genislik: sayfanın genişliği (macOS'ta başsız pencere 500 px'in altına inmez, dar
   * ekran sayfanın ölçüsüyle öykünülür; TANITIM_SITESI.md 12.5). tema: sistemin renk düzeni. İndirmeye boş bir klasöre izin
   * verilir: açıcı bir şey indirmeye kalkarsa dosya oraya düşer, olay da kaydedilir.
   */
  async function ac(lang: 'tr' | 'en', { genislik, tema, adres = `file://${ACICI}` }: { genislik?: number; tema: 'light' | 'dark'; adres?: string }) {
    const browser = await launchChromium(chromium!, { lang, windowSize: [1100, 1000] });
    // Sayfanın hedefi açılıştan sonra beliren hedeftir; ikinci bağlantı açıcı yüklenmeden önce dinlemeye başlar
    const onceki = new Set((await browser.targets()).map((target) => target.id));
    const page = await browser.open('about:blank');
    const hedef = (await browser.targets()).find((target) => target.type === 'page' && !onceki.has(target.id));
    if (!hedef) throw new Error('Sayfanın hedefi bulunamadı.');
    const cdp = await oturum(hedef.webSocketDebuggerUrl);
    await cdp.gonder('Network.enable');
    await cdp.gonder('Page.enable');
    await cdp.gonder('Log.enable');
    const indirilen = path.join(klasor, `indirilen-${lang}-${Date.now()}`);
    mkdirSync(indirilen, { recursive: true });
    await cdp.gonder('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: indirilen });
    await cdp.gonder('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: tema }] });
    if (genislik) await cdp.gonder('Emulation.setDeviceMetricsOverride', { width: genislik, height: 844, deviceScaleFactor: 2, mobile: true });
    await page.navigate(adres);
    return { browser, page, cdp, indirilen };
  }

  const metin = (page: TestPage, secici: string) => page.evaluate<string>(`document.querySelector(${JSON.stringify(secici)})?.textContent ?? ''`, 'sayfa');

  async function dosyaSec(cdp: Oturum, yol: string) {
    const { root } = await cdp.gonder('DOM.getDocument');
    const { nodeId } = await cdp.gonder('DOM.querySelector', { nodeId: root.nodeId, selector: '#dosya' });
    await cdp.gonder('DOM.setFileInputFiles', { nodeId, files: [yol] });
  }

  async function parolaYaz(page: TestPage, parola: string) {
    await page.evaluate("document.getElementById('parola').value = ''; document.getElementById('parola').focus()", 'sayfa');
    await page.type(parola);
  }

  async function yedegiAc(page: TestPage, cdp: Oturum) {
    await dosyaSec(cdp, yedekYolu);
    await parolaYaz(page, PAROLA);
    await page.evaluate("document.getElementById('ac').click()", 'sayfa');
    await bekle(() => page.evaluate<boolean>("!document.getElementById('sonuc').hidden", 'sayfa'));
  }

  /** Bir kaydı açar ve alanlarının kurulmasını bekler (alanlar kayıt açılınca sayfaya girer). */
  async function kaydiAc(page: TestPage, kayit: string) {
    await page.evaluate(`${kayit}.querySelector('details').open = true`, 'sayfa');
    await bekle(() => page.evaluate<boolean>(`${kayit}.querySelectorAll('.alan').length > 0`, 'sayfa'));
  }

  async function ekranGoruntusu(cdp: Oturum, page: TestPage, ad: string) {
    if (!EKRAN) return;
    const genislik = await page.evaluate<number>('document.documentElement.clientWidth', 'sayfa');
    const yukseklik = await page.evaluate<number>('document.documentElement.scrollHeight', 'sayfa');
    const { data } = await cdp.gonder('Page.captureScreenshot', {
      format: 'png',
      captureBeyondViewport: true,
      clip: { x: 0, y: 0, width: genislik, height: yukseklik, scale: 1 },
    });
    writeFileSync(path.join(EKRAN, `${ad}.png`), Buffer.from(data, 'base64'));
  }

  /** Sayfanın bütün istekleri dosyadan ya da veri adresinden: ağa giden yok. */
  function agaGitmedi(cdp: Oturum) {
    const adresler = cdp.olaylar.filter((olay) => olay.method === 'Network.requestWillBeSent').map((olay) => String(olay.params.request.url));
    expect(adresler.filter((adres) => !/^(file|data):/.test(adres))).toEqual([]);
    // İçerik güvenliği politikası hiçbir şeyi engellemek zorunda kalmadı (sayfa yüklemeye kalkmadı)
    const ihlaller = cdp.olaylar.filter((olay) => olay.method === 'Log.entryAdded' && /Content Security Policy/i.test(olay.params.entry.text));
    expect(ihlaller).toEqual([]);
  }

  /**
   * Açıcı dışarı hiçbir şey yazmadı: indirme başlamadı ve izin verilen klasör boş, blob adresi oluşturulmadı, tarayıcının
   * depoları (localStorage, sessionStorage, IndexedDB, çerez) boş. Dosyadan açılan sayfada depolar kullanılamayabilir
   * (köken yok): erişim hata verirse boş sayılır; sunucudan açılan sayfada gerçekten bakılır.
   */
  async function disariYazmadi(page: TestPage, cdp: Oturum, indirilen: string) {
    expect(cdp.olaylar.filter((olay) => /download/i.test(olay.method)).map((olay) => olay.method)).toEqual([]);
    expect(readdirSync(indirilen)).toEqual([]);
    const adresler = cdp.olaylar.filter((olay) => olay.method === 'Network.requestWillBeSent').map((olay) => String(olay.params.request.url));
    expect(adresler.filter((adres) => adres.startsWith('blob:'))).toEqual([]);
    const depolar = await page.evaluate<Record<string, number | string>>(
      `(async () => {
        const say = async (oku) => { try { return await oku(); } catch { return 0; } };
        return {
          local: await say(() => localStorage.length),
          session: await say(() => sessionStorage.length),
          indexedDB: await say(async () => (await indexedDB.databases()).length),
          cookie: document.cookie,
        };
      })()`,
      'sayfa',
    );
    expect(depolar).toEqual({ local: 0, session: 0, indexedDB: 0, cookie: '' });
  }

  /** Sayfadaki her düğmeye (dil düğmeleri ve "Kapat" dışında) basar: göster, gizle. */
  async function herDugmeyeBas(page: TestPage) {
    return page.evaluate<number>(
      `(() => {
        const dugmeler = [...document.querySelectorAll('#sonuc button')].filter((dugme) => dugme.id !== 'kapat');
        for (const dugme of dugmeler) dugme.click();
        for (const dugme of dugmeler) dugme.click();
        return dugmeler.length;
      })()`,
      'sayfa',
    );
  }

  it('Türkçe: yedek açılır, kayıtlar sırada, parola gizli başlar, kod uygulamanınkiyle aynı; ağa istek ve dışarı yazma yok', async () => {
    const { browser, page, cdp, indirilen } = await ac('tr', { tema: 'light' });
    try {
      expect(await page.evaluate<string>('document.documentElement.lang', 'sayfa')).toBe('tr');
      expect(await metin(page, 'h1')).toBe('Şifreli yedeğini aç');

      // Hatalar: yedek olmayan dosya, yanlış parola
      await dosyaSec(cdp, path.join(klasor, 'yedek-degil.txt'));
      await parolaYaz(page, PAROLA);
      await page.evaluate("document.getElementById('ac').click()", 'sayfa');
      await bekle(async () => (await metin(page, '#hata')) !== '');
      expect(await metin(page, '#hata')).toMatch(/^Bu dosya bir Codeyzer Pass yedeği değil\./);

      await dosyaSec(cdp, yedekYolu);
      await parolaYaz(page, 'yanlış parola');
      await page.evaluate("document.getElementById('hata').textContent = ''; document.getElementById('ac').click()", 'sayfa');
      await bekle(async () => (await metin(page, '#hata')) !== '');
      expect(await metin(page, '#hata')).toMatch(/^Yedek bu parolayla açılmadı\./);
      await ekranGoruntusu(cdp, page, 'yedek-acici-tr-hata');

      await yedegiAc(page, cdp);
      expect(await metin(page, '#sonuc-baslik')).toBe('18 kayıt');
      expect(await metin(page, '#ozet')).toMatch(/^Deniz'in MacBook'u \(macOS\) cihazında .*2026.* tarihinde alınmış yedek\.$/);
      expect(await page.evaluate<string>("document.getElementById('parola').value", 'sayfa')).toBe('');
      expect(await page.evaluate<string[]>("[...document.querySelectorAll('.kayit-ad')].map((oge) => oge.textContent)", 'sayfa')).toEqual(BASLIKLAR);
      // Kapalı kayıtların alanları sayfada yok: parola ve kod ancak kayıt açılınca girer
      expect(await page.evaluate<number>("document.querySelectorAll('.alan').length", 'sayfa')).toBe(0);

      // GitHub: parola gizli başlar, "Göster" açar; doğrulama kodu kayıt açılınca hesaplanır
      const github = "document.querySelectorAll('.kayit')[7]";
      expect(await page.evaluate<string>(`${github}.querySelector('.kayit-ad').textContent`, 'sayfa')).toBe('GitHub');
      await kaydiAc(page, github);
      expect(await page.evaluate<string>(`${github}.querySelector('.gizli').textContent`, 'sayfa')).toBe('••••••••');
      await page.evaluate(`[...${github}.querySelectorAll('button')].find((dugme) => dugme.textContent === 'Göster').click()`, 'sayfa');
      expect(await page.evaluate<string>(`${github}.querySelector('.gizli').textContent`, 'sayfa')).toBe('Tz9#vQ2!"pL,4');
      await bekle(async () => /^\d{3} \d{3}$/.test(await page.evaluate<string>(`${github}.querySelector('.kod').textContent`, 'sayfa')));
      const kod = (await page.evaluate<string>(`${github}.querySelector('.kod').textContent`, 'sayfa')).replace(' ', '');
      const baglanti = icerik.records.find((kayit) => kayit.payload.data.otp?.includes('GitHub'))!.payload.data.otp!;
      const simdi = Date.now();
      const kodlar = await Promise.all([-30_000, 0, 30_000].map(async (fark) => (await totp(parseOtpAuth(baglanti), simdi + fark)).code));
      expect(kodlar).toContain(kod);
      expect(await page.evaluate<string>(`${github}.querySelector('.sure').textContent`, 'sayfa')).toMatch(/^\d+ sn$/);

      // Örnek: yalnız doğrulama kodlu kayıt (SHA256, 8 hane)
      const ornekKayit = "[...document.querySelectorAll('.kayit')].find((oge) => oge.querySelector('.kayit-ad').textContent === 'Örnek')";
      await kaydiAc(page, ornekKayit);
      await bekle(async () => /^\d{8}$/.test(await page.evaluate<string>(`${ornekKayit}.querySelector('.kod').textContent`, 'sayfa')));
      await ekranGoruntusu(cdp, page, 'yedek-acici-tr-kayitlar');

      // Kapanan kayıt alanlarını sayfadan çıkarır, yeniden açılınca parola yine gizli
      await page.evaluate(`${github}.querySelector('details').open = false`, 'sayfa');
      await bekle(() => page.evaluate<boolean>(`${github}.querySelectorAll('.alan').length === 0`, 'sayfa'));
      await kaydiAc(page, github);
      expect(await page.evaluate<string>(`${github}.querySelector('.gizli').textContent`, 'sayfa')).toBe('••••••••');

      // Arama
      await page.evaluate("document.getElementById('ara').focus()", 'sayfa');
      await page.type('kargo');
      expect(await page.evaluate<number>("[...document.querySelectorAll('.kayit')].filter((oge) => !oge.hidden).length", 'sayfa')).toBe(2);
      await ekranGoruntusu(cdp, page, 'yedek-acici-tr-arama');
      await page.evaluate("const ara = document.getElementById('ara'); ara.value = ''; ara.dispatchEvent(new Event('input'))", 'sayfa');

      // Bütün kayıtlar açılır, her düğmeye basılır: dışarı hiçbir şey yazılmaz
      await page.evaluate("for (const ayrinti of document.querySelectorAll('.kayit details')) ayrinti.open = true", 'sayfa');
      await bekle(() => page.evaluate<boolean>("[...document.querySelectorAll('.kayit')].every((oge) => oge.querySelectorAll('.alan').length > 0)", 'sayfa'));
      // 16 parola, 2 kurulum anahtarı ve 1 gizli not: her biri gösterilip yeniden gizlenir
      expect(await herDugmeyeBas(page)).toBe(19);
      await sleep(1_500);
      await disariYazmadi(page, cdp, indirilen);

      // Yazdırılan sayfada kayıtlar yok, yerine kısa bir not var
      await cdp.gonder('Emulation.setEmulatedMedia', { media: 'print', features: [{ name: 'prefers-color-scheme', value: 'light' }] });
      expect(await page.evaluate<string>("getComputedStyle(document.getElementById('sonuc')).display", 'sayfa')).toBe('none');
      expect(await page.evaluate<string>("getComputedStyle(document.querySelector('.yazdirma')).display", 'sayfa')).toBe('block');
      await cdp.gonder('Emulation.setEmulatedMedia', { media: '', features: [{ name: 'prefers-color-scheme', value: 'light' }] });

      // Kapat: kayıtlar sayfadan gider, form boş döner
      await page.evaluate("document.getElementById('kapat').click()", 'sayfa');
      expect(await page.evaluate<number>("document.querySelectorAll('.kayit').length", 'sayfa')).toBe(0);
      expect(await page.evaluate<boolean>("!document.getElementById('giris').hidden && document.getElementById('dosya').files.length === 0", 'sayfa')).toBe(true);

      expect(page.errors).toEqual([]);
      agaGitmedi(cdp);
    } finally {
      cdp.kapat();
      await page.close();
      await browser.close();
    }
  }, 90_000);

  it('İngilizce: tarayıcının dili İngilizceyse sayfa İngilizce açılır; 390 px’te yana taşmaz', async () => {
    const { browser, page, cdp, indirilen } = await ac('en', { genislik: 390, tema: 'dark' });
    try {
      expect(await page.evaluate<number>('document.documentElement.clientWidth', 'sayfa')).toBe(390);
      expect(await page.evaluate<string>('document.documentElement.lang', 'sayfa')).toBe('en');
      expect(await metin(page, 'h1')).toBe('Open your encrypted backup');
      await ekranGoruntusu(cdp, page, 'yedek-acici-en-giris-390');

      await yedegiAc(page, cdp);
      expect(await metin(page, '#sonuc-baslik')).toBe('18 items');

      const whatsapp = "[...document.querySelectorAll('.kayit')].find((oge) => oge.querySelector('.kayit-ad').textContent === 'WhatsApp')";
      await kaydiAc(page, whatsapp);
      expect(await page.evaluate<string>(`${whatsapp}.querySelector('.alanlar').textContent`, 'sayfa')).toContain('whatsapp.com · +90 555 111 22 33');
      const github = "document.querySelectorAll('.kayit')[7]";
      await kaydiAc(page, github);
      await bekle(async () => /^\d{3} \d{3}$/.test(await page.evaluate<string>(`${github}.querySelector('.kod').textContent`, 'sayfa')));
      expect(await page.evaluate<number>('document.documentElement.scrollWidth - document.documentElement.clientWidth', 'sayfa')).toBe(0);
      await ekranGoruntusu(cdp, page, 'yedek-acici-en-kayitlar-390');

      // Dil düğmesi sayfayı Türkçeye çevirir
      await page.evaluate("document.querySelector('[data-dil=tr]').click()", 'sayfa');
      expect(await metin(page, '#sonuc-baslik')).toBe('18 kayıt');
      expect(await page.evaluate<boolean>("[...document.querySelectorAll('[data-t]')].every((oge) => oge.textContent.trim() !== '')", 'sayfa')).toBe(true);

      expect(page.errors).toEqual([]);
      agaGitmedi(cdp);
      await disariYazmadi(page, cdp, indirilen);
    } finally {
      cdp.kapat();
      await page.close();
      await browser.close();
    }
  }, 90_000);

  it('sitedeki gibi sunucudan: #en dili seçer, sayfanın kendisinden başka istek yok, depolara bir şey yazılmaz', async () => {
    const sunucu = await serve({ '/yedek-acici.html': { type: 'text/html', body: readFileSync(ACICI, 'utf8') } });
    const { browser, page, cdp, indirilen } = await ac('tr', { tema: 'dark', adres: `${sunucu.url}/yedek-acici.html#en` });
    try {
      expect(await metin(page, 'h1')).toBe('Open your encrypted backup');
      await yedegiAc(page, cdp);
      expect(await metin(page, '#sonuc-baslik')).toBe('18 items');
      await page.evaluate("for (const ayrinti of document.querySelectorAll('.kayit details')) ayrinti.open = true", 'sayfa');
      await bekle(() => page.evaluate<boolean>("[...document.querySelectorAll('.kayit')].every((oge) => oge.querySelectorAll('.alan').length > 0)", 'sayfa'));
      await herDugmeyeBas(page);
      await sleep(1_500);

      // Tek istek sayfanın kendisi: sekme simgesi veri adresidir, /favicon.ico da istenmez
      const istekler = cdp.olaylar.filter((olay) => olay.method === 'Network.requestWillBeSent').map((olay) => String(olay.params.request.url));
      expect(istekler.filter((adres) => !adres.startsWith('data:'))).toEqual([`${sunucu.url}/yedek-acici.html`]);
      await disariYazmadi(page, cdp, indirilen);
      expect(page.errors).toEqual([]);
    } finally {
      cdp.kapat();
      await page.close();
      await browser.close();
      await sunucu.close();
    }
  }, 90_000);
});
