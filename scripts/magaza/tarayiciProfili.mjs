// Mağaza panellerini süren ayrı tarayıcı profili ve DevTools bağlantısı (Codeyzer Screen'in promokit/social.py'sindeki
// düzen): komut satırı aracı (tarayici.mjs) ve panel betikleri (chromePanel.mjs) bunu kullanır. Ayrı profil: Chromium
// 136'dan beri varsayılan profilde uzaktan hata ayıklama kapalı; otomasyon da kişisel tarayıcının parolalarına ve
// oturumlarına erişmemeli. Profil ~/.config/codeyzer-promo/magaza-browser (700; panellerin oturum çerezleri, depoya girmez).
// Google, uzaktan hata ayıklama açık tarayıcıda girişi "güvenli olmayabilir" diye reddeder: giriş profil hata
// ayıklamasız açılarak yapılır (openForLogin), oturum profilde kalır.
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const PROFILE = path.join(os.homedir(), '.config/codeyzer-promo/magaza-browser');
const BROWSERS = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser'];
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const executable = () => {
  const exe = BROWSERS.find((candidate) => fs.existsSync(candidate));
  if (!exe) throw new Error('Chrome ya da Brave yok');
  return exe;
};

export function port() {
  const file = path.join(PROFILE, 'DevToolsActivePort');
  if (!fs.existsSync(file)) return 0;
  return Number(fs.readFileSync(file, 'utf8').split('\n')[0]) || 0;
}

export async function alive(p = port()) {
  if (!p) return false;
  return fetch(`http://127.0.0.1:${p}/json/version`).then(
    () => true,
    () => false,
  );
}

/** Profili kullanan tarayıcıyı kapatır (aynı profil iki kez açılamaz). */
export async function closeProfile() {
  const running = () => {
    try {
      return execFileSync('pgrep', ['-f', `user-data-dir=${PROFILE}`], { encoding: 'utf8' }).split('\n').filter(Boolean).map(Number);
    } catch {
      return [];
    }
  };
  for (const pid of running()) {
    try {
      process.kill(pid, 'SIGTERM');
    } catch {
      // zaten kapanmış
    }
  }
  for (let i = 0; i < 50 && running().length; i++) await sleep(200);
}

const launch = (args, url) => {
  fs.mkdirSync(PROFILE, { recursive: true, mode: 0o700 });
  fs.chmodSync(PROFILE, 0o700);
  fs.rmSync(path.join(PROFILE, 'DevToolsActivePort'), { force: true });
  spawn(executable(), [`--user-data-dir=${PROFILE}`, '--no-first-run', '--no-default-browser-check', '--window-size=1400,1000', ...args, url || 'about:blank'], {
    detached: true,
    stdio: 'ignore',
  }).unref();
};

/** Hata ayıklamasız açar: Google'a giriş için. Kullanıcı giriş yapıp pencereyi kapatır. */
export async function openForLogin(url) {
  await closeProfile();
  launch([], url);
}

/** Hata ayıklamayla açar (açıksa adresi yeni sekmede açar); DevTools portunu döndürür. */
export async function openBrowser(url) {
  let p = port();
  if (await alive(p)) {
    if (url) await fetch(`http://127.0.0.1:${p}/json/new?${url}`, { method: 'PUT' });
    return p;
  }
  await closeProfile();
  launch(['--remote-debugging-port=0'], url);
  for (let i = 0; i < 100 && !(await alive((p = port()))); i++) await sleep(200);
  if (!(await alive(p))) throw new Error('tarayıcı açılmadı');
  return p;
}

export async function pages(p = port()) {
  return (await (await fetch(`http://127.0.0.1:${p}/json/list`)).json()).filter((t) => t.type === 'page');
}

/** Adresinde `part` geçen ilk sekmeye bağlanır: send (DevTools komutu), js (ifade, sonuç değer olarak), close. */
export async function connect(p, part) {
  const list = await pages(p);
  const target = part ? list.find((t) => t.url.includes(part)) : list[0];
  if (!target) throw new Error(`sekme yok${part ? `: ${part}` : ''}`);
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  let seq = 0;
  const pending = new Map();
  ws.onmessage = (event) => {
    const message = JSON.parse(event.data);
    pending.get(message.id)?.(message);
    pending.delete(message.id);
  };
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++seq;
      pending.set(id, (message) => (message.error ? reject(new Error(`${method}: ${message.error.message}`)) : resolve(message.result)));
      ws.send(JSON.stringify({ id, method, params }));
    });
  const js = async (expression) => {
    const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  return { send, js, target, close: () => ws.close() };
}
