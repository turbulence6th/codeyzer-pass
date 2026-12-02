// Chrome Web Store ekran görüntüleri (AGENTS.md 10.7): gerçek eklenti, gerçek Chromium, örnek veriler. Bilgisayardaki
// uygulamanın yerine tarayıcı testlerinin sahte köprüsü (src/__tests__/tarayici/sahteKopru.ts) uydurma hesapları verir:
// kullanıcının kasasına hiç dokunulmaz. Eklenti derlenmiş halinden (dist/, manifestteki key'le: geliştirme kimliği)
// yüklenir; sayfalar markasız bir örnek sitedir: tarayıcının ad çözme kuralıyla ornek.com (127.0.0.1'deki sunucu),
// eklentinin katmanlarında IP değil site adı görünsün. Sayfa 640×400 noktada, iki kat ölçekle çizilir: görüntü 1280×800,
// katmanlar okunacak büyüklükte.
//   01-alan-ici.png   giriş alanının altında hesap listesi
//   02-kaydet.png     girişten sonra "Parola kaydedilsin mi?" önerisi
//   03-kod.png        doğrulama kodu alanında kodlu hesaplar
// 1280×800, saydamsız (Web Store'un ölçüsü). Dil: eklentinin dili Chrome'un arayüz dilidir (AGENTS.md 16.4), Chromium o
// dilde açılır; örnek site de o dilde (en: example.com, tr: ornek.com).
// Kullanım: npm run build && node --no-warnings scripts/magaza/chrome-ekran-goruntuleri.ts [--dil en|tr] [--cikti <klasör>]
// (varsayılan en). Görsel aracı (scripts/gorsel/gorsel.mjs chrome) iki dilde çağırır. Çıktı: çalışma klasörü
// calisma/gorseller/magaza/chrome/<dil>/ekran/ (git'e girmez); mağaza aracının okuduğu yere taşıma ayrı adımdır
// (node scripts/gorsel/gorsel.mjs tasi).
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findChromium, launchChromium, serve, sleep, type Box, type TestPage } from '../../src/__tests__/tarayici/chromium.ts';
import { EXTENSION_ID } from '../../src/__tests__/tarayici/eklentiKlasoru.ts';
import { createFakeBridge, type BridgeState } from '../../src/__tests__/tarayici/sahteKopru.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const sharp = createRequire(path.join(ROOT, 'site/pass.codeyzer.com/package.json'))('sharp');
const LANG_FLAG = process.argv.indexOf('--dil');
const LANG = (LANG_FLAG >= 0 ? process.argv[LANG_FLAG + 1] : 'en') as 'en' | 'tr';
if (LANG !== 'en' && LANG !== 'tr') throw new Error(`bilinmeyen dil: ${LANG} (en ya da tr)`);
const OUT_FLAG = process.argv.indexOf('--cikti');
const OUT = OUT_FLAG >= 0 ? path.resolve(process.argv[OUT_FLAG + 1]) : path.join(ROOT, `calisma/gorseller/magaza/chrome/${LANG}/ekran`);

/** Örnek sitenin metinleri ve hesapları, dile göre. */
const TEXT = {
  tr: {
    brand: 'örnek',
    host: 'ornek.com',
    signInTitle: 'Giriş · örnek',
    heading: 'Hesabına giriş yap',
    email: 'E-posta',
    password: 'Parola',
    submit: 'Giriş yap',
    welcome: 'Hoş geldin, Deniz',
    welcomeText: 'Hesabına giriş yaptın.',
    codeTitle: 'Doğrulama · örnek',
    codeHeading: 'İki adımlı doğrulama',
    codeLabel: 'Doğrulama kodu',
    verify: 'Doğrula',
    work: 'deniz@ornek.com',
    personal: 'deniz.yilmaz@ornek.com',
  },
  en: {
    brand: 'example',
    host: 'example.com',
    signInTitle: 'Sign in · example',
    heading: 'Sign in to your account',
    email: 'Email',
    password: 'Password',
    submit: 'Sign in',
    welcome: 'Welcome back, Alex',
    welcomeText: "You're signed in.",
    codeTitle: 'Verification · example',
    codeHeading: 'Two-step verification',
    codeLabel: 'Verification code',
    verify: 'Verify',
    work: 'alex@example.com',
    personal: 'alex.morgan@example.com',
  },
}[LANG];
const CHROMIUM = findChromium();
if (!CHROMIUM) throw new Error('Chromium yok: npx playwright install chromium');

async function waitFor<T>(probe: () => Promise<T | undefined | null | false>, what: string, timeoutMs = 10000): Promise<T> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const value = await probe();
    if (value) return value;
    await sleep(150);
  }
  throw new Error(`Beklenen olmadı: ${what}`);
}

// ── örnek site: markasız, açık zemin (eklentinin koyu katmanı üstünde ayırt edilsin) ──
const STYLE = `body{margin:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',system-ui,sans-serif;background:#f4f6f8;color:#1b1f24}
header{height:48px;display:flex;align-items:center;gap:10px;padding:0 28px;background:#fff;border-bottom:1px solid #e3e7eb;font-weight:800;font-size:20px;letter-spacing:-.02em}
header i{width:24px;height:24px;border-radius:8px;background:linear-gradient(135deg,#3b82f6,#1d4ed8)}
main{display:flex;justify-content:center;padding-top:20px}
main.sol{justify-content:flex-start;padding:118px 0 0 28px}
.card{width:400px;background:#fff;border:1px solid #e3e7eb;border-radius:16px;padding:22px 28px 26px;box-shadow:0 12px 32px rgba(20,30,40,.07)}
h1{font-size:22px;margin:0 0 4px;letter-spacing:-.01em} p{margin:0;color:#5b6570;font-size:15px}
label{display:block;font-size:14px;font-weight:600;margin:14px 0 6px}
input{width:100%;box-sizing:border-box;height:46px;border:1px solid #cfd6dd;border-radius:10px;padding:0 14px;font-size:16px;background:#fff}
button{margin-top:22px;width:100%;height:48px;border:0;border-radius:10px;background:#1d4ed8;color:#fff;font-size:16px;font-weight:700}`;
const page = (title: string, body: string, mainClass = '') =>
  `<!doctype html><html lang="${LANG}"><head><meta charset="utf-8"><title>${title}</title><style>${STYLE}</style></head><body><header><i></i>${TEXT.brand}</header><main class="${mainClass}">${body}</main></body></html>`;
const html = (body: string) => ({ type: 'text/html', body });

const SITE = {
  '/giris': html(
    page(
      TEXT.signInTitle,
      `<form class="card" method="post" action="/hosgeldin"><h1>${TEXT.heading}</h1>
       <label for="u">${TEXT.email}</label><input id="u" type="email" name="email" autocomplete="username">
       <label for="p">${TEXT.password}</label><input id="p" type="password" name="password" autocomplete="current-password">
       <button id="gonder">${TEXT.submit}</button></form>`,
    ),
  ),
  // Kaydetme önerisi sağ üstte açılır: kart solda ve aşağıda, öneri başlığı örtmesin
  '/hosgeldin': html(page(TEXT.brand, `<div class="card" style="width:300px"><h1>${TEXT.welcome}</h1><p>${TEXT.welcomeText}</p></div>`, 'sol')),
  '/kod': html(
    page(
      TEXT.codeTitle,
      `<form class="card" method="post" action="/hosgeldin"><h1>${TEXT.codeHeading}</h1>
       <label for="k">${TEXT.codeLabel}</label><input id="k" name="otp" inputmode="numeric" autocomplete="one-time-code">
       <button id="gonder">${TEXT.verify}</button></form>`,
    ),
  ),
};

const ACCOUNTS: BridgeState = {
  paired: true,
  unlocked: true,
  host: TEXT.host,
  accounts: [
    { id: 'is', title: TEXT.brand, username: TEXT.work, otp: true },
    { id: 'kisisel', title: TEXT.brand, username: TEXT.personal, otp: true },
  ],
  credentials: { is: { username: TEXT.work, password: 'Gz7#qL2v!rT9' }, kisisel: { username: TEXT.personal, password: 'p4R!m8@wKs1x' } },
  codes: { is: '482913', kisisel: '730561' },
  saved: [],
};

const bridgeDirectory = mkdtempSync(path.join(os.tmpdir(), 'codeyzer-magaza-kopru-'));
const bridge = createFakeBridge(bridgeDirectory, EXTENSION_ID, ACCOUNTS);
const server = await serve(SITE);
// Görünüm alanı pencereden çerçeve kadar kısa (143 nokta): 640×400 nokta kalsın diye pencere 640×543
const browser = await launchChromium(CHROMIUM, {
  extension: path.join(ROOT, 'dist'),
  setupProfile: (profile) => bridge.register(profile),
  windowSize: [640, 543],
  args: ['--force-device-scale-factor=2', `--host-resolver-rules=MAP ${TEXT.host} 127.0.0.1`],
  lang: LANG === 'en' ? 'en-US' : 'tr',
});
const SITE_URL = server.url.replace('127.0.0.1', TEXT.host);
mkdirSync(OUT, { recursive: true });

const rectOf = (tab: TestPage, id: string) =>
  tab.evaluate<Box>(`(() => { const r = document.getElementById('${id}').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()`, 'sayfa');
const frameBox = (tab: TestPage, part: string) => tab.boxOf((node) => node.nodeName === 'IFRAME' && (node.attributes.src ?? '').includes(part));

async function shot(tab: TestPage, name: string) {
  await sleep(900);
  const png = await tab.screenshot();
  const { width = 0, height = 0 } = await sharp(png).metadata();
  // Başsız pencere 1280×900 açılır ama görünüm alanı birkaç piksel kısa ya da yüksek ölçekli olabilir: genişliğe göre
  // 1280'e indirilir, üstten 800 alınır (sayfanın üst kısmı; eklentinin katmanları orada)
  const scaled = sharp(png).resize({ width: 1280 });
  const scaledHeight = Math.round((height * 1280) / width);
  if (scaledHeight < 800) throw new Error(`görüntü kısa: ${width}×${height}`);
  await sharp(await scaled.toBuffer()).extract({ left: 0, top: 0, width: 1280, height: 800 }).removeAlpha().png().toFile(path.join(OUT, name));
  console.log('görüntü', name);
}

try {
  // Tarayıcı eşleşmesi: gerçek eklenti ilk kullanımda istemci kimliğini kendisi üretir; burada önceden yazılır
  const popup = await browser.open(`chrome-extension://${EXTENSION_ID}/index.html`);
  await popup.evaluate(`chrome.storage.local.set({ 'codeyzer.eklenti.istemci': { id: 'magaza', key: 'magaza-anahtar' } })`, 'sayfa');

  // 1. Alan içi liste
  let tab = await browser.open(`${SITE_URL}/giris`);
  await tab.bringToFront();
  const field = await rectOf(tab, 'u');
  await waitFor(async () => {
    await tab.click(field.x + 30, field.y + field.height / 2);
    return frameBox(tab, '/inline.html#');
  }, 'alan içi liste');
  await shot(tab, '01-alan-ici.png');
  await tab.close();

  // 2. Kaydetme önerisi: kasada olmayan yeni hesapla giriş
  bridge.set({ accounts: [], credentials: {}, saved: [] });
  tab = await browser.open(`${SITE_URL}/giris`);
  await tab.bringToFront();
  for (const [id, text] of [['u', TEXT.work], ['p', 'Gz7#qL2v!rT9']] as const) {
    const box = await rectOf(tab, id);
    await tab.click(box.x + 30, box.y + box.height / 2);
    await sleep(150);
    await tab.type(text);
  }
  await tab.press('Escape');
  const button = await rectOf(tab, 'gonder');
  await tab.click(button.x + button.width / 2, button.y + button.height / 2);
  await waitFor(() => frameBox(tab, '/kaydet.html#'), 'kaydetme önerisi');
  await shot(tab, '02-kaydet.png');
  await tab.close();

  // 3. Doğrulama kodu alanı
  bridge.set(ACCOUNTS);
  tab = await browser.open(`${SITE_URL}/kod`);
  await tab.bringToFront();
  const code = await rectOf(tab, 'k');
  await waitFor(async () => {
    await tab.click(code.x + 30, code.y + code.height / 2);
    return frameBox(tab, '/inline.html#');
  }, 'kod listesi');
  await shot(tab, '03-kod.png');
  await tab.close();
  await popup.close();
  console.log('CHROME EKRAN GORUNTULERI TAMAM');
} finally {
  await browser.close();
  await server.close();
  rmSync(bridgeDirectory, { recursive: true, force: true });
}
