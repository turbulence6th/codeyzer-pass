import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { connect, sleep } from '../tarayici/chromium';
import { ROOT } from '../tarayici/eklentiKlasoru';
import { freePort, waitFor } from './ortam';

/**
 * Uçtan uca testin masaüstü uygulaması: geliştirme derlemesi (npm --prefix desktop run build; arayüz dist/), test kipinde
 * (--uctan-uca, desktop/src/endToEnd.ts: sistemin doğrulaması kendiliğinden onaylanır, iCloud kapalı, pencere öne gelmez),
 * kendi profiliyle (uctan-uca-<ad>, her koşuda taze), gizli pencere. Arayüz DevTools'tan sürülür.
 */
export function userDataOf(profile: string): string {
  const appData =
    process.platform === 'darwin'
      ? path.join(os.homedir(), 'Library', 'Application Support')
      : process.platform === 'win32'
        ? (process.env.APPDATA ?? path.join(os.homedir(), 'AppData', 'Roaming'))
        : (process.env.XDG_CONFIG_HOME ?? path.join(os.homedir(), '.config'));
  return path.join(appData, `Codeyzer Pass-${profile}`);
}

/** Sayfaya bir kez eklenen yardımcılar: metinle düğme, etiketle alan, React bağlamındaki VaultApp (iphone.ts de kullanır). */
export const HELPERS = `window.__uu = window.__uu || {
  visible(e) { return e.getClientRects().length > 0; },
  button(text) {
    const all = [...document.querySelectorAll('button, a, [role=button], [role=menuitem]')].filter((e) => __uu.visible(e));
    return all.find((e) => e.textContent.trim() === text) || all.find((e) => e.textContent.trim().startsWith(text));
  },
  click(text) { const e = __uu.button(text); if (!e) throw new Error('Düğme yok: ' + text); e.click(); return true; },
  fill(label, value) {
    const lab = [...document.querySelectorAll('label')].find((l) => l.textContent.trim() === label);
    const input = lab && (document.getElementById(lab.htmlFor) || lab.querySelector('input'));
    if (!input) throw new Error('Alan yok: ' + label);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  },
  app() {
    const root = document.getElementById('root');
    const key = Object.keys(root).find((k) => k.startsWith('__reactContainer'));
    const stack = [root[key].stateNode ? root[key].stateNode.current : root[key]];
    while (stack.length) {
      const f = stack.pop();
      if (!f) continue;
      const v = f.memoizedProps && f.memoizedProps.value;
      if (v && typeof v === 'object' && typeof v.createVault === 'function') return v;
      if (f.sibling) stack.push(f.sibling);
      if (f.child) stack.push(f.child);
    }
    throw new Error('VaultApp bulunamadı');
  },
}; true`;

export interface DesktopApp {
  name: string;
  profile: string;
  userData: string;
  /** Eklenti köprüsünün başlatıcısı: uygulama her açılışta profilin klasörüne yazar (desktop/src/nativeHost.ts). */
  launcher: string;
  run<T>(expression: string): Promise<T>;
  waitFor<T>(expression: string, what: string, timeoutMs?: number): Promise<T>;
  text(): Promise<string>;
  click(text: string): Promise<void>;
  fill(label: string, value: string): Promise<void>;
  /** VaultApp üzerinde kod: `app` adıyla örneği alır, sonucu döner (ör. `app.getState().phase`). */
  vault<T>(code: string): Promise<T>;
  screenshot(): Promise<Buffer>;
  stop(): Promise<void>;
}

/** Eşitleme testindeki cihaz: masaüstü (yerel ya da uzak) ya da iPhone simülatörü (iphone.ts). */
export type Peer = Pick<DesktopApp, 'name' | 'run' | 'waitFor' | 'vault' | 'screenshot' | 'stop'>;

/**
 * Kasadaki kayıtların tam içeriği, testin okuması için. Durumdaki liste yalnız özettir (parola yok; KASA_VE_ANAHTARLAR.md
 * 3.6): içerik revealRecords'la, yalnız silinmemiş kayıtlar için çözülür. map sayfada çalışan `(id, payload) => …` işlevidir.
 */
export function revealedRecords<T>(app: Pick<Peer, 'vault'>, map: string): Promise<T[]> {
  return app.vault<T[]>(`app.revealRecords(app.getState().records.map((r) => r.id)).then((full) => [...full].map(([id, payload]) => (${map})(id, payload)))`);
}

/**
 * Masaüstü uygulamasını test kipinde açar. Seçenekler iki sürüm kipi içindir (ikiSurum.test.ts): desktop başka bir
 * derlemenin masaüstü klasörü (eski sürümün ayrık çalışma ağacı; Electron yine bu deponunki), profile uctan-uca- önekli
 * profil (varsayılan uctan-uca-<ad>), keep profili açarken ve kapatırken silmez (sürümler arası veri kalır).
 */
export async function startDesktop(name: string, options: { desktop?: string; profile?: string; keep?: boolean } = {}): Promise<DesktopApp> {
  const profile = options.profile ?? `uctan-uca-${name}`;
  if (!profile.startsWith('uctan-uca-')) throw new Error(`Test profili uctan-uca- ile başlamalı: ${profile}`);
  const userData = userDataOf(profile);
  if (!options.keep) rmSync(userData, { recursive: true, force: true });
  const electron = createRequire(path.join(ROOT, 'desktop', 'package.json'))('electron') as string;
  const port = await freePort();
  const platformArgs = process.platform === 'darwin' ? ['--use-mock-keychain'] : process.platform === 'win32' ? ['--disable-gpu'] : [];
  // --lang=tr: testler düğmeleri Türkçe adıyla bulur; arayüz sistemin dilini izler (Ubuntu makinesi İngilizce)
  const child = spawn(electron, [options.desktop ?? path.join(ROOT, 'desktop'), `--profil=${profile}`, '--uctan-uca', '--gizli', '--lang=tr', `--remote-debugging-port=${port}`, ...platformArgs], {
    stdio: 'ignore',
  });
  const app = await attachDesktop(`http://127.0.0.1:${port}`, name, {
    userData,
    stop: async () => {
      child.kill();
      await sleep(1500);
      if (!options.keep) rmSync(userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
    },
  });
  return { ...app, profile };
}

/**
 * Çalışan bir uygulamaya bağlanır (uzak makinedeki test örneği: DevTools portu SSH'la tünellenir; açan ve kapatan
 * scripts/uctan-uca/calistir.mjs). devtools: http://127.0.0.1:<port>. page: sayfanın adres öneki (masaüstü app://,
 * Android'in web görünümü https://localhost; android.ts).
 */
export async function attachDesktop(
  devtools: string,
  name: string,
  options: { userData?: string; page?: string; stop?: () => Promise<void> } = {},
): Promise<DesktopApp> {
  const profile = `uctan-uca-${name}`;
  const userData = options.userData ?? '';
  const target = await waitFor(
    async () =>
      ((await (await fetch(`${devtools}/json/list`)).json()) as Array<{ type: string; url: string; webSocketDebuggerUrl: string }>).find(
        (entry) => entry.type === 'page' && entry.url.startsWith(options.page ?? 'app://'),
      ),
    `${name}: uygulamanın sayfası`,
    60_000,
  );
  // Tünelden gelen adres uzaktaki portu taşır: bağlantı yereldeki (tünelin) portuna gider
  const local = new URL(devtools);
  const socketUrl = new URL(target.webSocketDebuggerUrl);
  socketUrl.host = local.host;
  const { socket, send, run } = await connect(socketUrl.toString());
  // Bağlantı koparsa (Android'de adb yönlendirmesi düşebiliyor) bekleyen çağrı hiç dönmezdi: hepsi hemen hata verir
  const closed = new Promise<never>((_resolve, reject) => {
    socket.addEventListener('close', () => reject(new Error(`${name}: uygulamayla bağlantı koptu`)), { once: true });
  });
  closed.catch(() => undefined);
  await send('Runtime.enable');
  await waitFor(() => run<boolean>(`document.getElementById('root')?.children.length > 0`), `${name}: arayüz`);
  const evaluate = <T>(expression: string): Promise<T> =>
    Promise.race([
      (async () => {
        await run(HELPERS);
        return run<T>(expression);
      })(),
      closed,
    ]);
  return {
    name,
    profile,
    userData,
    launcher: path.join(userData, process.platform === 'win32' ? 'eklenti-koprusu.cmd' : 'eklenti-koprusu'),
    run: evaluate,
    waitFor: (expression, what, timeoutMs) => waitFor(() => evaluate(expression), `${name}: ${what}`, timeoutMs),
    text: () => evaluate<string>('document.body.innerText'),
    click: async (text) => {
      await waitFor(() => evaluate<boolean>(`Boolean(__uu.button(${JSON.stringify(text)}))`), `${name}: "${text}" düğmesi`);
      await evaluate(`__uu.click(${JSON.stringify(text)})`);
    },
    fill: async (label, value) => {
      await evaluate(`__uu.fill(${JSON.stringify(label)}, ${JSON.stringify(value)})`);
    },
    vault: (code) => evaluate(`(async () => { const app = __uu.app(); return (${code}); })()`),
    // Wayland'da gizli pencere çizilmez, görüntü isteği cevapsız kalır: 5 sn'de gelmezse boş döner (saveShot yazmaz)
    screenshot: async () => {
      const shot = await Promise.race([send('Page.captureScreenshot', { format: 'png' }), sleep(5000).then(() => undefined)]);
      return shot?.data ? Buffer.from(shot.data, 'base64') : Buffer.alloc(0);
    },
    stop: async () => {
      socket.close();
      await options.stop?.();
    },
  };
}

/** Yeni kasa, arayüzden: gizlilik onayı, "Yeni kasa oluştur", cihaz adı, "Kasayı oluştur"; kasa açılana kadar bekler. */
export async function createVault(desktop: DesktopApp, deviceName: string): Promise<void> {
  await desktop.waitFor(`document.getElementById('gizlilik-onayi') !== null`, 'karşılama ekranı');
  await desktop.run(`(() => { const box = document.getElementById('gizlilik-onayi'); if (!box.checked) box.click(); return true; })()`);
  await desktop.click('Yeni kasa oluştur');
  await desktop.waitFor(`[...document.querySelectorAll('label')].some((l) => l.textContent.trim() === 'Cihaz adı')`, 'kurulum ekranı');
  await desktop.fill('Cihaz adı', deviceName);
  await desktop.click('Kasayı oluştur');
  await desktop.waitFor(`__uu.app().getState().phase === 'unlocked'`, 'kasanın açılması', 30_000);
}
