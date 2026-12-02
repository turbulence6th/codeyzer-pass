// Başsız Chromium sürücüsü (DevTools protokolü, bağımlılıksız): Codeyzer Screen'in promokit/cdp.py'sinin Node karşılığı.
// Görsel betikleri (scripts/gorsel/) uygulamanın ekranlarını ve pazarlama karelerini bununla çeker. Screen'de yaşanan iki
// arızanın önlemi buraya taşındı:
//   - macOS'ta Chromium her açılışta kendi paketinin ~1.400 dosyalık bir kopyasını (code-sign clone) /var/folders/…/X/
//     altına açar ve yalnız düzenli kapanışta siler; SIGTERM'le öldürülen tarayıcıların bıraktığı on binlerce kopya Mac'in
//     açılışını saatlerce bekletti (Screen, Ekim 2026). Kopya hiç açılmaz (--disable-features=…,MacAppCodeSignClone; TEK
//     bayrak: ikinci --disable-features birincisini ezer) ve tarayıcı önce SIGINT'le (düzenli kapanış) kapatılır.
//   - Tarayıcıyı bir gözcü süreç başlatır: bu süreç ölünce (Ctrl-C, SIGKILL dahil) gözcünün girdisi kapanır, gözcü tarayıcıyı
//     kapatır ve geçici profili siler. Arkada açık DevTools portlu sahipsiz tarayıcı kalmaz.
// --allow-file-access-from-files kullanılmaz: sayfalar ve yazı tipleri yerel bir HTTP sunucusundan gelir (serveStatic).
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Kullanıcıya yığın izi olmadan gösterilecek hata (promokit'teki PromoError). */
export class GorselError extends Error {}

/**
 * Kullanılacak Chromium: CHROME_PATH, yoksa Playwright'ın indirdiği başsız kabuk (chrome-headless-shell: arayüz görüntüleri
 * için daha sağlam, TEST_STRATEJISI 9.4) ya da Chrome for Testing, yoksa kurulu Chrome, Brave, Chromium. `extension`: eklenti
 * yüklenecekse başsız kabuk olmaz (eklenti yüklemez).
 */
export function findChromium({ extension = false, env = process.env, home = os.homedir() } = {}) {
  const candidates = [env.CHROME_PATH];
  for (const cache of [path.join(home, 'Library/Caches/ms-playwright'), path.join(home, '.cache/ms-playwright')]) {
    if (!existsSync(cache)) continue;
    const newest = (prefix) =>
      readdirSync(cache)
        .filter((name) => name.startsWith(prefix) && /^\d+$/.test(name.slice(prefix.length)))
        .sort((a, b) => Number(b.slice(prefix.length)) - Number(a.slice(prefix.length)));
    if (!extension) {
      for (const version of newest('chromium_headless_shell-')) {
        candidates.push(
          path.join(cache, version, 'chrome-headless-shell-mac-arm64/chrome-headless-shell'),
          path.join(cache, version, 'chrome-headless-shell-mac-x64/chrome-headless-shell'),
          path.join(cache, version, 'chrome-headless-shell-linux64/chrome-headless-shell'),
        );
      }
    }
    const app = 'Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing';
    for (const version of newest('chromium-')) {
      candidates.push(path.join(cache, version, 'chrome-mac-arm64', app), path.join(cache, version, 'chrome-mac', app), path.join(cache, version, 'chrome-linux', 'chrome'));
    }
  }
  candidates.push(
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
    '/usr/bin/chromium',
    '/usr/bin/google-chrome',
  );
  const found = candidates.find((candidate) => candidate && existsSync(candidate));
  if (!found) throw new GorselError('Chromium yok: `npx playwright install chromium chromium-headless-shell` ya da CHROME_PATH');
  return found;
}

/**
 * Tarayıcının argümanları (saf: test edilir). lang: arayüz dili ve navigator.language (--lang, --accept-lang; macOS'ta Chrome
 * --lang'ı dinlemez, -AppleLanguages ezer ve oraya about:blank verilmez: parantezli değer de adres sayılır, başsız Chrome iki
 * adresle açılmaz; sayfaları /json/new açar). extension: paketlenmemiş eklenti klasörü.
 */
export function browserArgs({ profile, lang = 'tr', extension, windowSize = [1280, 900], extra = [], platform = process.platform }) {
  const args = [
    '--headless=new',
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-sync',
    '--disable-background-networking',
    '--disable-component-update',
    '--hide-scrollbars',
    '--mute-audio',
    '--force-color-profile=srgb',
    // Tek --disable-features: ikincisi birincisini ezer (Screen'de ölçüldü, kopya yine açıldı)
    '--disable-features=Translate,MediaRouter,MacAppCodeSignClone',
    `--window-size=${windowSize.join(',')}`,
    `--lang=${lang}`,
    `--accept-lang=${lang}`,
    ...(extension ? [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`] : ['--disable-extensions']),
    ...extra,
  ];
  return platform === 'darwin' ? [...args, '-AppleLanguages', `(${lang})`] : [...args, 'about:blank'];
}

// Gözcü: tarayıcının ebeveyni. Girdisi kapanınca (çağıran close() dedi ya da öldü) tarayıcıyı SIGINT → SIGTERM → SIGKILL
// sırasıyla kapatır (macOS'ta Chromium SIGTERM'de kopyasını bırakıyor, SIGINT'te siliyor; aşama başına 3 sn) ve geçici
// profili siler. Ctrl-C bütün süreç grubuna gider: gözcü onu yok sayar, işini girdisi kapanınca yapar.
const WATCHDOG = `
const { spawn } = require('node:child_process');
const { rmSync } = require('node:fs');
const [profile, exe, ...args] = process.argv.slice(1);
const child = spawn(exe, args, { stdio: 'ignore' });
let closing = false;
const done = new Promise((resolve) => child.once('exit', resolve));
child.once('exit', () => { if (!closing) { rmSync(profile, { recursive: true, force: true }); process.exit(3); } });
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => {});
async function stop() {
  if (closing) return;
  closing = true;
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGKILL']) {
    if (child.exitCode !== null || child.signalCode !== null) break;
    try { child.kill(signal); } catch {}
    const exited = await Promise.race([done.then(() => true), new Promise((r) => setTimeout(() => r(false), 3000))]);
    if (exited) break;
  }
  rmSync(profile, { recursive: true, force: true });
  process.exit(0);
}
process.stdin.on('data', () => {});
process.stdin.on('end', stop);
process.stdin.on('close', stop);
process.stdin.on('error', stop);
`;

/** DevTools hedefine bağlanır: send (komut), on (olay), close. */
async function connect(webSocketUrl) {
  const socket = new WebSocket(webSocketUrl);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = () => reject(new GorselError(`tarayıcıya bağlanılamadı: ${webSocketUrl}`));
  });
  let sequence = 0;
  const pending = new Map();
  const listeners = new Map();
  socket.onmessage = (event) => {
    const message = JSON.parse(String(event.data));
    if (message.id !== undefined) {
      pending.get(message.id)?.(message);
      pending.delete(message.id);
    } else if (message.method) {
      for (const listener of listeners.get(message.method) ?? []) listener(message.params);
    }
  };
  socket.onclose = () => {
    for (const resolve of pending.values()) resolve({ error: { message: 'bağlantı kapandı' } });
    pending.clear();
  };
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++sequence;
      pending.set(id, (message) => (message.error ? reject(new GorselError(`${method}: ${message.error.message}`)) : resolve(message.result)));
      socket.send(JSON.stringify({ id, method, params }));
    });
  const on = (method, listener) => listeners.set(method, [...(listeners.get(method) ?? []), listener]);
  /** Olayın bir sonraki gelişi (dinleyici sonra kalkar). */
  const once = (method) =>
    new Promise((resolve) => {
      const listener = (params) => {
        listeners.set(method, (listeners.get(method) ?? []).filter((other) => other !== listener));
        resolve(params);
      };
      on(method, listener);
    });
  return { send, on, once, close: () => socket.close() };
}

/**
 * Başsız tarayıcı, geçici profille (kullanıcının profiline dokunmaz). open(adres, görünüm) sekme açar; close() tarayıcıyı
 * kapatır ve profili siler (gözcü). lang: arayüzün ve navigator.language'ın dili (uygulama "Sistem dili"yle onu seçer).
 */
export async function launchBrowser({ executable, lang = 'tr', extension, windowSize, args = [] } = {}) {
  const exe = executable ?? findChromium({ extension: Boolean(extension) });
  const profile = mkdtempSync(path.join(os.tmpdir(), 'codeyzer-gorsel-'));
  const watchdog = spawn(process.execPath, ['-e', WATCHDOG, profile, exe, ...browserArgs({ profile, lang, extension, windowSize, extra: args })], {
    stdio: ['pipe', 'ignore', 'ignore'],
  });
  const exited = new Promise((resolve) => watchdog.once('exit', resolve));
  const close = async () => {
    watchdog.stdin.end();
    await Promise.race([exited, sleep(12000)]);
    if (watchdog.exitCode === null) watchdog.kill('SIGKILL');
    rmSync(profile, { recursive: true, force: true });
  };
  const portFile = path.join(profile, 'DevToolsActivePort');
  let port = 0;
  for (let attempt = 0; attempt < 200 && !port; attempt++) {
    if (watchdog.exitCode !== null) break;
    if (existsSync(portFile)) port = Number(readFileSync(portFile, 'utf8').split('\n')[0]) || 0;
    if (!port) await sleep(100);
  }
  if (!port) {
    await close();
    throw new GorselError(`tarayıcı açılmadı: ${exe}`);
  }
  return { port, executable: exe, lang, open: (url, view) => openTab(port, url, view), close };
}

/**
 * Sekme. view: { width, height, scale, mobile, insets } — görünüm alanı (nokta), cihaz piksel oranı ve güvenli alan payları
 * (env(safe-area-inset-*): telefonda saat ve çentik, ana ekran çubuğu). Sayfadaki yakalanmamış hatalar ve konsol hataları
 * `errors`'a düşer ve uyarı olarak yazılır: beyaz kalan bir görüntü sessizce mağazaya gitmesin.
 */
export async function openTab(port, url, view = {}) {
  const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  const cdp = await connect(target.webSocketDebuggerUrl);
  const errors = [];
  cdp.on('Runtime.exceptionThrown', (params) => {
    const text = params.exceptionDetails?.exception?.description ?? params.exceptionDetails?.text ?? 'bilinmeyen hata';
    errors.push(text);
    console.error('  sayfa hatası:', text.split('\n')[0].slice(0, 300));
  });
  cdp.on('Runtime.consoleAPICalled', (params) => {
    if (params.type !== 'error') return;
    const text = params.args.map((arg) => arg.value ?? arg.description).join(' ');
    errors.push(text);
    console.error('  konsol:', text.slice(0, 300));
  });
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');

  const run = async (expression) => {
    const result = await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
    if (result.exceptionDetails) throw new GorselError(`sayfa betiği hata verdi: ${result.exceptionDetails.exception?.description ?? result.exceptionDetails.text}`);
    return result.result.value;
  };
  const waitFor = async (expression, { timeout = 20000, what = expression } = {}) => {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      const value = await run(expression).catch(() => undefined);
      if (value) return value;
      await sleep(150);
    }
    throw new GorselError(`beklenen olmadı (${Math.round(timeout / 1000)} sn): ${what}`);
  };
  const page = {
    errors,
    send: cdp.send,
    run,
    waitFor,
    /** Görünüm alanı ve güvenli alan payları; aynı sekme başka bir cihaz boyunda yeniden çizilebilir. */
    async view({ width, height, scale = 1, mobile = false, insets } = {}) {
      if (width) await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile });
      if (insets) {
        const full = { top: 0, bottom: 0, left: 0, right: 0, ...insets };
        await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { ...full, topMax: full.top, bottomMax: full.bottom, leftMax: full.left, rightMax: full.right } });
      }
    },
    async goto(to) {
      const loaded = cdp.once('Page.loadEventFired');
      await cdp.send('Page.navigate', { url: to });
      await Promise.race([loaded, sleep(30000)]);
      await run(`document.fonts ? document.fonts.ready.then(() => true) : true`);
    },
    /** Sayfanın görünen metninde `text` belirene kadar bekler. */
    async waitText(text, timeout = 20000) {
      try {
        await waitFor(`(document.body?.innerText ?? '').includes(${JSON.stringify(text)})`, { timeout, what: `"${text}" görünmedi` });
      } catch (error) {
        const body = await run(`document.body?.innerText ?? ''`).catch(() => '');
        throw new GorselError(`${error.message}; sayfada: ${String(body).replace(/\s+/g, ' ').slice(0, 240)}`);
      }
    },
    /** Ekran görüntüsü (PNG ya da JPEG tampon); clip: nokta cinsinden kesit (ölçek 1). */
    async screenshot({ format = 'png', quality, clip } = {}) {
      const { data } = await cdp.send('Page.captureScreenshot', {
        format,
        ...(quality ? { quality } : {}),
        ...(clip ? { clip: { ...clip, scale: 1 } } : {}),
        captureBeyondViewport: false,
      });
      return Buffer.from(data, 'base64');
    },
    async close() {
      cdp.close();
      await fetch(`http://127.0.0.1:${port}/json/close/${target.id}`).catch(() => undefined);
    },
  };
  await page.view(view);
  if (url) await page.goto(url);
  return page;
}

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};

/**
 * Yerel dosyaları http://127.0.0.1'den verir: { '/': klasör, '/yazi/': klasör } (önek → klasör). Klasörün dışına çıkan
 * yol verilmez. Pazarlama kareleri ve yazı tipleri buradan yüklenir (file:// sayfası yazı tipini CORS'a takılır).
 */
export async function serveStatic(mounts) {
  const entries = Object.entries(mounts).sort((a, b) => b[0].length - a[0].length);
  const server = http.createServer((request, response) => {
    const pathname = decodeURIComponent(new URL(request.url ?? '/', 'http://yerel').pathname);
    const mount = entries.find(([prefix]) => pathname.startsWith(prefix));
    if (!mount) return response.writeHead(404).end();
    const root = path.resolve(mount[1]);
    const file = path.resolve(root, `.${path.sep}${pathname.slice(mount[0].length)}`);
    if (file !== root && !file.startsWith(root + path.sep)) return response.writeHead(403).end();
    if (!existsSync(file)) return response.writeHead(404).end();
    response.writeHead(200, { 'content-type': TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream', 'cache-control': 'no-store' });
    response.end(readFileSync(file));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return { url: `http://127.0.0.1:${port}`, close: () => new Promise((resolve) => server.close(() => resolve())) };
}

/** Boş bir TCP portu (127.0.0.1). */
export function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}
