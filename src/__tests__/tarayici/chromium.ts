import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Kullanılacak Chromium: CHROME_PATH, yoksa Playwright'ın indirdiği Chrome for Testing, yoksa kurulu Chrome. */
export function findChromium(): string | undefined {
  const candidates: Array<string | undefined> = [process.env.CHROME_PATH];
  for (const cache of [path.join(os.homedir(), 'Library/Caches/ms-playwright'), path.join(os.homedir(), '.cache/ms-playwright')]) {
    if (!existsSync(cache)) continue;
    const versions = readdirSync(cache)
      .filter((name) => /^chromium-\d+$/.test(name))
      .sort((a, b) => Number(b.slice(9)) - Number(a.slice(9)));
    for (const version of versions) {
      const app = 'Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing';
      candidates.push(
        path.join(cache, version, 'chrome-mac-arm64', app),
        path.join(cache, version, 'chrome-mac', app),
        path.join(cache, version, 'chrome-linux', 'chrome'),
      );
    }
  }
  candidates.push(
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/chromium',
    '/usr/bin/google-chrome',
  );
  return candidates.find((candidate): candidate is string => Boolean(candidate && existsSync(candidate)));
}

export interface ServedFile {
  type: string;
  body: string;
  headers?: Record<string, string>;
}

/** Test sayfalarını gerçek bir kökenden (http://127.0.0.1) verir. */
export async function serve(files: Record<string, ServedFile>) {
  const server = http.createServer((request, response) => {
    const file = files[new URL(request.url ?? '/', 'http://yerel').pathname];
    if (!file) response.writeHead(404).end();
    else response.writeHead(200, { 'content-type': `${file.type}; charset=utf-8`, ...file.headers }).end(file.body);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return { url: `http://127.0.0.1:${port}`, close: () => new Promise<void>((resolve) => server.close(() => resolve())) };
}

interface CdpMessage {
  id?: number;
  method?: string;
  params?: Record<string, any>;
  result?: any;
  error?: { message: string };
}

/** Bir hedefe (sekme ya da çerçeve) DevTools protokolüyle bağlanır. */
/** Bir DevTools hedefine (sayfa, çerçeve, çalışan) bağlanır; uçtan uca testler Electron'un sayfasına da bununla bağlanır. */
export async function connect(webSocketUrl: string) {
  const socket = new WebSocket(webSocketUrl);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = reject;
  });
  let sequence = 0;
  const pending = new Map<number, (message: CdpMessage) => void>();
  const listeners = new Map<string, Array<(params: any) => void>>();
  const errors: string[] = [];
  socket.onmessage = (event) => {
    const message = JSON.parse(String(event.data)) as CdpMessage;
    if (message.method === 'Runtime.exceptionThrown') {
      const details = message.params?.exceptionDetails;
      errors.push(details?.exception?.description ?? details?.text ?? 'bilinmeyen hata');
    }
    if (message.method) listeners.get(message.method)?.splice(0).forEach((listener) => listener(message.params));
    if (message.id !== undefined) {
      pending.get(message.id)?.(message);
      pending.delete(message.id);
    }
  };
  const send = (method: string, params: Record<string, unknown> = {}) =>
    new Promise<any>((resolve, reject) => {
      const id = ++sequence;
      pending.set(id, (message) => (message.error ? reject(new Error(`${method}: ${message.error.message}`)) : resolve(message.result)));
      socket.send(JSON.stringify({ id, method, params }));
    });
  const once = (method: string) => new Promise<any>((resolve) => listeners.set(method, [...(listeners.get(method) ?? []), resolve]));
  const run = async <T>(expression: string, contextId?: number): Promise<T> => {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, ...(contextId ? { contextId } : {}) });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    return result.result.value;
  };
  return { socket, send, once, run, errors };
}

export interface OpenOptions {
  /** Sayfanın ayrı dünyasına (içerik betiklerinin dünyası) yüklenecek kod; yoksa her şey sayfanın dünyasında. */
  isolated?: string;
  /** Sayfa hazır sayılmadan önce doğru olması beklenen ifade (React gibi sonradan çizen sayfalar için). */
  ready?: string;
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface TestPage {
  /** Varsayılan: içerik betiklerinin çalıştığı ayrı dünya. "sayfa": sayfanın kendi betiklerinin dünyası. */
  evaluate<T>(expression: string, world?: 'betik' | 'sayfa'): Promise<T>;
  /**
   * Sayfanın aynı süreçteki bir alt çerçevesinde (adresi urlPart'ı içeren) kod çalıştırır; DOM ortaktır. Başka sitenin
   * çerçevesi ayrı süreçtedir: ona browser.frame ile bağlanılır.
   */
  frameEvaluate<T>(urlPart: string, expression: string): Promise<T>;
  /** Sekmede başka bir sayfaya geçer ve yüklenmesini bekler. */
  navigate(url: string): Promise<void>;
  /** Sekmeyi öne getirir: sayfa görünür ve odakta olur (gerçek kullanıcıdaki gibi). */
  bringToFront(): Promise<void>;
  /**
   * Gerçek fare tıklaması (isTrusted), sayfa koordinatında; çerçevelerin içine de gider. hoverMs: imleç noktaya gelip bu
   * kadar bekledikten sonra basar (eklentinin çerçeveleri yerinde 400 ms durmadan tıklama kabul etmez: bekleme bunu
   * kesinleştirir). move: false ise imleç zaten oradadır, önce hareket olayı gönderilmez (liste imlecin altına kaydı).
   */
  click(x: number, y: number, options?: { hoverMs?: number; move?: boolean }): Promise<void>;
  /** İmleci noktaya götürür, basmaz (gerçek fare hareketi). */
  move(x: number, y: number): Promise<void>;
  /** Gerçek tuş basışı (isTrusted). */
  press(key: Key): Promise<void>;
  /** Odaktaki kutuya kullanıcı yazmış gibi metin (gerçek input olayları, isTrusted). */
  type(text: string): Promise<void>;
  /**
   * Gölge kökleri (kapalılar dahil) içinden bir öğenin ekrandaki kutusu; DevTools bunları görebilir, sayfa göremez.
   * Bulunamazsa ya da çizilmiyorsa undefined.
   */
  boxOf(match: (node: { nodeName: string; attributes: Record<string, string> }) => boolean): Promise<Box | undefined>;
  /** Sayfanın ekran görüntüsü (PNG); arayüz değişiklikleri gözle denetlenir. */
  screenshot(): Promise<Buffer>;
  /** Sayfada yakalanmamış hatalar. */
  errors: string[];
  close(): Promise<void>;
}

/** Tuşlar: Windows sanal tuş kodu; text: tuşun ürettiği karakter (Enter ve Boşluk düğmeyi onunla etkinleştirir). */
const KEYS = {
  ArrowDown: { code: 40 },
  ArrowUp: { code: 38 },
  Escape: { code: 27 },
  Tab: { code: 9 },
  Enter: { code: 13, text: '\r' },
  Space: { code: 32, text: ' ', key: ' ' },
} as const;
export type Key = keyof typeof KEYS;

/**
 * Başsız Chromium, geçici profille (kullanıcının tarayıcı profiline dokunmaz). Sayfalar DevTools protokolüyle sürülür;
 * test edilen kod içerik betikleri gibi sayfanın ayrı dünyasında (isolated world) çalışabilir: sayfanın betikleri onun
 * değişkenlerini görmez, DOM ortaktır. setupProfile, tarayıcı açılmadan önce profil klasörüne yazmak içindir
 * (örneğin sahte native messaging köprüsünün kaydı).
 */
export async function launchChromium(
  executable: string,
  /**
   * windowSize: pencere (görünüm alanı çerçeve kadar kısadır; 1280×900'de 1280×757). args: ek bayraklar (ölçek, ad
   * çözme kuralı). İkisini mağaza ekran görüntüleri kullanır (scripts/magaza/chrome-ekran-goruntuleri.ts). lang: Chrome'un
   * arayüz dili, eklentinin dili de odur (AGENTS.md 16.4); varsayılan Türkçe (testler kaynak dilde karşılaştırır).
   * macOS'ta Chrome --lang'ı dinlemez, dili sistemin tercihinden okur: süreç argümanı -AppleLanguages onu ezer (Kasım 2026,
   * Chrome for Testing 1208'de ölçüldü). Değeri "(tr)" Chrome'a da açılacak adres görünür: başsız Chrome ikinci adresle
   * açılmaz ("Multiple targets are not supported"), bu yüzden macOS'ta about:blank verilmez; sayfaları zaten /json/new açar.
   * navigator.language --accept-lang'dan gelir.
   */
  options: { extension?: string; setupProfile?(profile: string): void; windowSize?: [number, number]; args?: string[]; lang?: string } = {},
) {
  const lang = options.lang ?? 'tr';
  const profile = mkdtempSync(path.join(os.tmpdir(), 'codeyzer-tarayici-'));
  options.setupProfile?.(profile);
  const extension = options.extension ? [`--disable-extensions-except=${options.extension}`, `--load-extension=${options.extension}`] : [];
  const child = spawn(
    executable,
    [
      '--headless=new',
      '--remote-debugging-port=0',
      `--user-data-dir=${profile}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--hide-scrollbars',
      // macOS'ta Chromium her açılışta paketinin kopyasını (code-sign clone) açar ve yalnız düzenli kapanışta siler; bu
      // yardımcı SIGTERM'le kapatır, kalan kopyalar Mac'in açılışını bekletir (Codeyzer Screen, Ekim 2026). Tek
      // --disable-features bayrağı olmalı: ikincisi birincisini ezer (scripts/gorsel/cdp.mjs).
      '--disable-features=MacAppCodeSignClone',
      `--window-size=${(options.windowSize ?? [1280, 900]).join(',')}`,
      `--lang=${lang}`,
      `--accept-lang=${lang}`,
      ...extension,
      ...(options.args ?? []),
      ...(process.platform === 'darwin' ? ['-AppleLanguages', `(${lang})`] : ['about:blank']),
    ],
    { stdio: 'ignore' },
  );
  const portFile = path.join(profile, 'DevToolsActivePort');
  let port = 0;
  for (let attempt = 0; attempt < 150 && !port; attempt++) {
    if (existsSync(portFile)) port = Number(readFileSync(portFile, 'utf8').split('\n')[0]) || 0;
    if (!port) await sleep(100);
  }
  if (!port) {
    child.kill();
    throw new Error(`Chromium açılmadı: ${executable}`);
  }

  async function targets(): Promise<Array<{ id: string; type: string; url: string; webSocketDebuggerUrl: string }>> {
    return (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  }

  async function open(url: string, openOptions: OpenOptions = {}): Promise<TestPage> {
    const ready = openOptions.ready ?? 'true';
    const target = (await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json()) as {
      id: string;
      webSocketDebuggerUrl: string;
    };
    const { socket, send, once, run, errors } = await connect(target.webSocketDebuggerUrl);
    await send('Page.enable');
    await send('Runtime.enable');
    const navigate = async (to: string) => {
      const loaded = once('Page.loadEventFired');
      await send('Page.navigate', { url: to });
      await loaded;
    };
    await navigate(url);
    // Sayfanın kendi betikleri (React gibi) hazır olsun
    for (let attempt = 0; attempt < 100 && !(await run(ready)); attempt++) await sleep(50);

    let executionContextId: number | undefined;
    if (openOptions.isolated) {
      const { frameTree } = await send('Page.getFrameTree');
      ({ executionContextId } = await send('Page.createIsolatedWorld', { frameId: frameTree.frame.id, worldName: 'codeyzer-icerik-betigi' }));
      await run(openOptions.isolated, executionContextId);
    }

    type FrameNode = { frame: { id: string; url: string }; childFrames?: FrameNode[] };
    const findFrame = (node: FrameNode, urlPart: string): FrameNode | undefined =>
      node.frame.url.includes(urlPart) ? node : node.childFrames?.map((child) => findFrame(child, urlPart)).find(Boolean);

    return {
      errors,
      navigate,
      evaluate: (expression, world = 'betik') => run(expression, world === 'betik' ? executionContextId : undefined),
      async frameEvaluate<T>(urlPart: string, expression: string) {
        const { frameTree } = await send('Page.getFrameTree');
        const found = (frameTree.childFrames as FrameNode[] | undefined)?.map((child) => findFrame(child, urlPart)).find(Boolean);
        if (!found) throw new Error(`Alt çerçeve bulunamadı: ${urlPart}`);
        const { executionContextId: contextId } = await send('Page.createIsolatedWorld', { frameId: found.frame.id, worldName: 'codeyzer-test' });
        return run<T>(expression, contextId);
      },
      async bringToFront() {
        await send('Page.bringToFront');
        await send('Emulation.setFocusEmulationEnabled', { enabled: true });
      },
      async click(x, y, clickOptions = {}) {
        if (clickOptions.move !== false) await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', clickCount: 0 });
        if (clickOptions.hoverMs) await sleep(clickOptions.hoverMs);
        for (const type of ['mousePressed', 'mouseReleased']) {
          await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
        }
      },
      async move(x, y) {
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', clickCount: 0 });
      },
      async press(name) {
        // Tuşlar öndeki sekmeye gider: sekme öne alınmazsa ilk tuş başka sekmeye düşebiliyor (eklentili testlerde görüldü)
        await send('Page.bringToFront');
        const spec: { code: number; text?: string; key?: string } = KEYS[name];
        const key = spec.key ?? name;
        const base = { key, code: name, windowsVirtualKeyCode: spec.code, nativeVirtualKeyCode: spec.code };
        // Karakter üreten tuş keyDown ile (keydown ve keypress), diğerleri rawKeyDown ile
        await send('Input.dispatchKeyEvent', spec.text ? { type: 'keyDown', text: spec.text, ...base } : { type: 'rawKeyDown', ...base });
        await send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
      },
      async type(text) {
        await send('Input.insertText', { text });
      },
      async boxOf(match) {
        const { root } = await send('DOM.getDocument', { depth: -1, pierce: true });
        const stack = [root];
        while (stack.length) {
          const node = stack.pop();
          const attributes: Record<string, string> = {};
          for (let index = 0; index + 1 < (node.attributes?.length ?? 0); index += 2) attributes[node.attributes[index]] = node.attributes[index + 1];
          if (node.nodeType === 1 && match({ nodeName: node.nodeName, attributes })) {
            // Çizilmeyen öğenin (display: none) kutusu yoktur: görünmüyor sayılır
            const model = await send('DOM.getBoxModel', { backendNodeId: node.backendNodeId }).then(
              (result) => result.model,
              () => undefined,
            );
            if (!model) continue;
            const [x1, y1, x2, , , y3] = model.border;
            return { x: x1, y: y1, width: x2 - x1, height: y3 - y1 };
          }
          stack.push(...(node.children ?? []), ...(node.shadowRoots ?? []), ...(node.contentDocument ? [node.contentDocument] : []));
        }
        return undefined;
      },
      async screenshot() {
        // Arkada kalan sekme yeni kare çizmez, captureScreenshot dönmez: Windows'ta eşleşmeden sonra eklenti sayfasının
        // görüntüsü test süresi dolana kadar bekledi (uçtan uca, 25 Aralık 2026)
        await send('Page.bringToFront');
        const { data } = await send('Page.captureScreenshot', { format: 'png' });
        return Buffer.from(data, 'base64');
      },
      async close() {
        socket.close();
        await fetch(`http://127.0.0.1:${port}/json/close/${target.id}`).catch(() => undefined);
      },
    };
  }

  /** Sayfaya gömülü, ayrı süreçteki bir çerçeveye (eklentinin liste çerçevesi gibi) bağlanır. */
  async function frame(urlPart: string, timeoutMs = 5000) {
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
      const found = (await targets()).find((target) => target.type === 'iframe' && target.url.includes(urlPart));
      if (found) {
        const { socket, run } = await connect(found.webSocketDebuggerUrl);
        return { evaluate: <T>(expression: string) => run<T>(expression), close: () => socket.close() };
      }
      await sleep(50);
    }
    throw new Error(`Çerçeve bulunamadı: ${urlPart}`);
  }

  /** Eklentinin arka plan çalışanında (service worker) kod çalıştırır; DevTools bağlıyken çalışan uyumaz. */
  async function worker(urlPart: string, timeoutMs = 5000) {
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
      const found = (await targets()).find((target) => target.type === 'service_worker' && target.url.includes(urlPart));
      if (found) {
        const { socket, run } = await connect(found.webSocketDebuggerUrl);
        return { evaluate: <T>(expression: string) => run<T>(expression), close: () => socket.close() };
      }
      await sleep(50);
    }
    throw new Error(`Arka plan çalışanı bulunamadı: ${urlPart}`);
  }

  return {
    open,
    frame,
    worker,
    targets,
    async close() {
      child.kill();
      await sleep(300);
      rmSync(profile, { recursive: true, force: true });
    },
  };
}
