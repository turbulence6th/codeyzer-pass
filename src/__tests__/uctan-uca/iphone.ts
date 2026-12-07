import { execFileSync, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { sleep } from '../tarayici/chromium';
import { HELPERS, type Peer } from './masaustu';
import { waitFor } from './ortam';
import { decodePlist, encodePlist, type PlistValue } from './plist';

/**
 * iPhone simülatörü, uçtan uca: uygulamanın debug derlemesi (simülatör için imzalı: imzasız derlemede iCloud yetkisi yok,
 * CKContainer açılışta düşer; scripts/uctan-uca/calistir.mjs derler ve yolunu UCTAN_UCA_IPHONE'a yazar) bu teste ayrılmış
 * simülatörde kurulur ve açılır. Simülatör her koşuda silinir (temiz kasa), kullanıcının simülatörlerine dokunulmaz.
 * Simülatörde cihaz parolası olmadığından anahtarlar doğrulamasız saklanır: Face ID sorulmaz (TEST_STRATEJISI.md 9.3).
 *
 * Web görünümü Safari'nin Web Denetçisi protokolüyle sürülür: simülatörün webinspectord_sim soketi, iletiler 4 baytlık
 * uzunluk ve ikili plist (plist.ts). Sayfanın komutları Target.sendMessageToTarget içinde gider, cevapları
 * Target.dispatchMessageFromTarget'la gelir. Capacitor debug derlemede web görünümünü denetlenebilir yapar (isInspectable);
 * yayın derlemesi yapmaz.
 */
export const SIMULATOR_NAME = 'Codeyzer uçtan uca';
const BUNDLE_ID = 'com.codeyzer.pass';
const DEVICE_TYPE = 'com.apple.CoreSimulator.SimDeviceType.iPhone-17-Pro';

const simctl = (...args: string[]) => execFileSync('xcrun', ['simctl', ...args], { encoding: 'utf8' }).trim();

const compareVersions = (a: string, b: string) => {
  const left = a.split('.').map(Number);
  const right = b.split('.').map(Number);
  for (let index = 0; index < Math.max(left.length, right.length); index++) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
};

/** Teste ayrılmış simülatör; yoksa en yeni genel iOS çalışma zamanıyla iPhone 17 Pro olarak kurulur. */
function testDevice(): string {
  const { devices } = JSON.parse(simctl('list', 'devices', '-j')) as { devices: Record<string, Array<{ name: string; udid: string; isAvailable: boolean }>> };
  const existing = Object.values(devices)
    .flat()
    .find((device) => device.name === SIMULATOR_NAME && device.isAvailable);
  if (existing) return existing.udid;
  const { runtimes } = JSON.parse(simctl('list', 'runtimes', '-j')) as { runtimes: Array<{ identifier: string; platform: string; version: string; isAvailable: boolean }> };
  // Cihaza özel çalışma zamanları (…iOS-27-2-iPhone19-4) her cihaz türünü desteklemez
  const runtime = runtimes
    .filter((entry) => entry.platform === 'iOS' && entry.isAvailable && /SimRuntime\.iOS-\d+-\d+$/.test(entry.identifier))
    .sort((a, b) => compareVersions(a.version, b.version))
    .at(-1);
  if (!runtime) throw new Error('iOS simülatörünün çalışma zamanı yok (Xcode › Settings › Components)');
  return simctl('create', SIMULATOR_NAME, DEVICE_TYPE, runtime.identifier);
}

type RpcMessage = { __selector: string; __argument: { [key: string]: PlistValue } };
/** Sayfanın protokol iletisi: komutun cevabı (id, result ya da error) ya da olay (method, params). */
type InspectorMessage = { id?: number; method?: string; params?: Record<string, unknown>; result?: Record<string, unknown>; error?: { message?: string } };

/** webinspectord_sim bağlantısı: iletileri yazar, gelenleri sırayla saklar ve bekleyene verir. */
class InspectorSocket {
  private buffer = Buffer.alloc(0);
  private readonly received: RpcMessage[] = [];
  private readonly listeners = new Set<(message: RpcMessage) => void>();
  readonly connection = randomUUID().toUpperCase();

  private constructor(private readonly socket: net.Socket) {
    socket.on('data', (chunk: Buffer) => {
      this.buffer = Buffer.concat([this.buffer, chunk]);
      while (this.buffer.length >= 4) {
        const size = this.buffer.readUInt32BE(0);
        if (this.buffer.length < 4 + size) break;
        const message = decodePlist(this.buffer.subarray(4, 4 + size)) as RpcMessage;
        this.buffer = this.buffer.subarray(4 + size);
        this.received.push(message);
        for (const listener of this.listeners) listener(message);
      }
    });
  }

  static open(socketPath: string): Promise<InspectorSocket> {
    return new Promise((resolve, reject) => {
      const socket = net.connect(socketPath, () => resolve(new InspectorSocket(socket)));
      socket.once('error', reject);
    });
  }

  send(selector: string, argument: { [key: string]: PlistValue } = {}): void {
    const body = encodePlist({ __selector: selector, __argument: { WIRConnectionIdentifierKey: this.connection, ...argument } });
    const header = Buffer.alloc(4);
    header.writeUInt32BE(body.length);
    this.socket.write(Buffer.concat([header, body]));
  }

  on(listener: (message: RpcMessage) => void): void {
    this.listeners.add(listener);
  }

  /** Şimdiye kadar gelenler (en yenisi sonda). */
  history(): readonly RpcMessage[] {
    return this.received;
  }

  close(): void {
    this.socket.destroy();
  }
}

/** Sayfaya bağlanmış denetçi: Runtime komutları, gerekiyorsa Target içinde. */
class PageInspector {
  private sequence = 0;
  private target: string | undefined;
  private readonly pending = new Map<number, (message: InspectorMessage) => void>();
  private readonly sender = randomUUID().toUpperCase();

  constructor(
    private readonly socket: InspectorSocket,
    private readonly app: string,
    private readonly page: number,
  ) {
    socket.on((message) => {
      if (message.__selector !== '_rpc_applicationSentData:' || message.__argument.WIRDestinationKey !== this.sender) return;
      const data = message.__argument.WIRMessageDataKey;
      const outer = JSON.parse(Buffer.isBuffer(data) ? data.toString('utf8') : String(data)) as InspectorMessage;
      if (outer.method === 'Target.targetCreated') {
        const info = outer.params?.targetInfo as { targetId: string; type: string } | undefined;
        if (info?.type === 'page') this.target = info.targetId;
        return;
      }
      // Sayfa yeniden yüklenince hedef değişir
      if (outer.method === 'Target.didCommitProvisionalTarget') {
        this.target = String(outer.params?.newTargetId);
        return;
      }
      const inner = outer.method === 'Target.dispatchMessageFromTarget' ? (JSON.parse(String(outer.params?.message)) as InspectorMessage) : outer;
      if (typeof inner.id === 'number') {
        this.pending.get(inner.id)?.(inner);
        this.pending.delete(inner.id);
      }
    });
  }

  async attach(): Promise<void> {
    this.socket.send('_rpc_forwardSocketSetup:', {
      WIRApplicationIdentifierKey: this.app,
      WIRPageIdentifierKey: this.page,
      WIRSenderKey: this.sender,
      WIRAutomaticallyPause: false,
    });
    // Hedefli arka uç önce Target.targetCreated gönderir; gelmezse komutlar doğrudan gider
    const deadline = Date.now() + 3000;
    while (!this.target && Date.now() < deadline) await sleep(100);
  }

  command(method: string, params: Record<string, unknown> = {}, timeoutMs = 30_000): Promise<Record<string, unknown>> {
    const id = ++this.sequence;
    const inner = { id, method, params };
    const outer = this.target ? { id: ++this.sequence, method: 'Target.sendMessageToTarget', params: { targetId: this.target, message: JSON.stringify(inner) } } : inner;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Web Denetçisi cevap vermedi: ${method}`));
      }, timeoutMs);
      this.pending.set(id, (message) => {
        clearTimeout(timer);
        if (message.error) reject(new Error(`${method}: ${message.error.message ?? JSON.stringify(message.error)}`));
        else resolve(message.result ?? {});
      });
      this.socket.send('_rpc_forwardSocketData:', {
        WIRApplicationIdentifierKey: this.app,
        WIRPageIdentifierKey: this.page,
        WIRSenderKey: this.sender,
        WIRSocketDataKey: Buffer.from(JSON.stringify(outer)),
      });
    });
  }

  /** Betik olarak çalıştırır (yardımcıların kurulumu gibi, değer beklenmez). */
  async script(source: string): Promise<void> {
    const result = (await this.command('Runtime.evaluate', { expression: source, returnByValue: true })) as { wasThrown?: boolean; result?: { description?: string } };
    if (result.wasThrown) throw new Error(result.result?.description ?? 'betik hatası');
  }

  /** İfadenin değeri; söz (Promise) dönerse sonucu beklenir. */
  async evaluate<T>(expression: string): Promise<T> {
    const started = (await this.command('Runtime.evaluate', { expression: `Promise.resolve().then(() => (${expression}))`, returnByValue: false, emulateUserGesture: true })) as {
      wasThrown?: boolean;
      result?: { objectId?: string; description?: string };
    };
    if (started.wasThrown || !started.result?.objectId) throw new Error(started.result?.description ?? 'değerlendirme başarısız');
    const settled = (await this.command('Runtime.awaitPromise', { promiseObjectId: started.result.objectId, returnByValue: true })) as {
      wasThrown?: boolean;
      result?: { value?: unknown; description?: string };
    };
    if (settled.wasThrown) throw new Error(settled.result?.description ?? JSON.stringify(settled.result?.value));
    return settled.result?.value as T;
  }
}

/** Uygulamanın web sayfası: uygulama denetçiye bağlanınca listesi istenir, capacitor:// sayfası seçilir. */
async function findPage(socket: InspectorSocket): Promise<{ app: string; page: number }> {
  socket.send('_rpc_reportIdentifier:');
  return waitFor(
    async () => {
      socket.send('_rpc_getConnectedApplications:');
      await sleep(300);
      const apps = new Map<string, { bundle: string; host?: string }>();
      for (const message of socket.history()) {
        if (message.__selector === '_rpc_reportConnectedApplicationList:') {
          for (const [id, info] of Object.entries(message.__argument.WIRApplicationDictionaryKey as Record<string, Record<string, PlistValue>>)) {
            apps.set(id, { bundle: String(info.WIRApplicationBundleIdentifierKey), host: info.WIRHostApplicationIdentifierKey as string | undefined });
          }
        }
        if (message.__selector === '_rpc_applicationConnected:') {
          const info = message.__argument;
          apps.set(String(info.WIRApplicationIdentifierKey), { bundle: String(info.WIRApplicationBundleIdentifierKey), host: info.WIRHostApplicationIdentifierKey as string | undefined });
        }
      }
      const own = [...apps].filter(([, info]) => info.bundle === BUNDLE_ID).map(([id]) => id);
      // WKWebView'ın sayfası uygulamanın kendisinde ya da onun adına çalışan web içeriği sürecinde (vekil) listelenir
      const candidates = [...apps].filter(([id, info]) => own.includes(id) || (info.host && own.includes(info.host))).map(([id]) => id);
      for (const app of candidates) socket.send('_rpc_forwardGetListing:', { WIRApplicationIdentifierKey: app });
      await sleep(500);
      for (const message of [...socket.history()].reverse()) {
        if (message.__selector !== '_rpc_applicationSentListing:') continue;
        const app = String(message.__argument.WIRApplicationIdentifierKey);
        if (!candidates.includes(app)) continue;
        const pages = Object.values(message.__argument.WIRListingKey as Record<string, Record<string, PlistValue>>);
        const page = pages.find((entry) => String(entry.WIRURLKey ?? '').startsWith('capacitor://'));
        if (page) return { app, page: Number(page.WIRPageIdentifierKey) };
      }
      return undefined;
    },
    'iPhone: uygulamanın web sayfası (Web Denetçisi)',
    90_000,
  );
}

/**
 * Uygulamayı temiz simülatörde açar ve web görünümüne bağlanır. name: eşleşmedeki cihaz adı ve günlükteki etiket.
 * appPath: derlenmiş App.app (Debug-iphonesimulator). keep (iki sürüm kipi, ikiSurum.test.ts): simülatör silinmez,
 * uygulama silinmeden üstüne kurulur (mağazadan güncelleme gibi: depo ve anahtar zinciri kalır).
 */
export async function startIphone(appPath: string, name: string, options: { keep?: boolean } = {}): Promise<Peer> {
  const udid = testDevice();
  spawnSync('xcrun', ['simctl', 'shutdown', udid], { stdio: 'ignore' });
  if (!options.keep) simctl('erase', udid);
  simctl('boot', udid);
  simctl('bootstatus', udid, '-b');
  simctl('install', udid, appPath);
  simctl('launch', udid, BUNDLE_ID);
  const socketPath = await waitFor(async () => simctl('getenv', udid, 'RWI_LISTEN_SOCKET') || undefined, 'iPhone: Web Denetçisi soketi', 30_000);
  const socket = await InspectorSocket.open(socketPath);
  const { app, page } = await findPage(socket);
  const inspector = new PageInspector(socket, app, page);
  await inspector.attach();
  await waitFor(() => inspector.evaluate<boolean>(`document.getElementById('root')?.children.length > 0`), `${name}: arayüz`, 60_000);
  const evaluate = async <T>(expression: string): Promise<T> => {
    await inspector.script(HELPERS);
    return inspector.evaluate<T>(expression);
  };
  return {
    name,
    run: evaluate,
    waitFor: (expression, what, timeoutMs) => waitFor(() => evaluate(expression), `${name}: ${what}`, timeoutMs),
    vault: (code) => evaluate(`(async () => { const app = __uu.app(); return (${code}); })()`),
    screenshot: async () => {
      const dir = mkdtempSync(path.join(os.tmpdir(), 'codeyzer-uctan-uca-iphone-'));
      try {
        execFileSync('xcrun', ['simctl', 'io', udid, 'screenshot', '--type=png', path.join(dir, 'ekran.png')], { stdio: 'ignore' });
        return readFileSync(path.join(dir, 'ekran.png'));
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
    stop: async () => {
      socket.close();
      spawnSync('xcrun', ['simctl', 'terminate', udid, BUNDLE_ID], { stdio: 'ignore' });
      spawnSync('xcrun', ['simctl', 'shutdown', udid], { stdio: 'ignore' });
    },
  };
}
