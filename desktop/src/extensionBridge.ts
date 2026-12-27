import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { createServer, Server, Socket } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import {
  errorReply,
  errorReplyOf,
  ExtensionClient,
  ExtensionReply,
  ExtensionRequest,
  isExtensionClient,
  isExtensionRequest,
  pairingCode,
} from '../../src/services/desktopLink/protocol';
import { APPROVAL_NOT_READY, ApprovalAnswer } from './extensionApproval';
import type { ExtensionClients } from './extensionClients';
import { encodeFrame, readFrame } from './framing';
import { UnpairedExtensionMark } from './unpairedExtension';
import { HelperBridgeServer } from './windows/bridgeServer';

/**
 * Chrome Web Store'daki eklenti: mağazanın verdiği kimlik (Codeyzer Pass'in v3'ten kalan öğesi, magaza/chrome-web-store.md;
 * mağaza paketinde key yoktur, kimliği Web Store verir). Testle belgeye bağlı (src/__tests__/desktop/extensionOrigins.test.ts).
 */
export const STORE_EXTENSION_ORIGIN = 'chrome-extension://dbbjgbbdbfjpckknlppoalklnmkohhln/';

/**
 * Geliştirme eklentisi: dist/'ten paketlenmemiş yüklenen eklenti; kimlik manifestteki açık anahtardan türer
 * (public/manifest.json › key). Anahtarı kopyalayan her paketlenmemiş eklenti bu kimliği alır.
 */
export const DEVELOPMENT_EXTENSION_ORIGIN = 'chrome-extension://afilhpmoecigmkpafckepgbclnbfbihd/';

/**
 * Köprünün hizmet verdiği eklentiler (bölüm 6.5; inceleme bulgusu H17): mağaza eklentisi her zaman; geliştirme eklentisi
 * yalnız geliştirme çalıştırmasında ve geliştiricinin kendi kurulumu için derlenen pakette (CZ_GELISTIRME_EKLENTISI=1,
 * derleme/ana-surec.mjs). Dağıtılan paket onu kabul etmez, tarayıcı kaydına da yazmaz: manifestteki key'i kopyalayan
 * paketlenmemiş bir eklenti köprüye ulaşamaz.
 */
export function extensionOrigins(developmentExtension: boolean): readonly string[] {
  return developmentExtension ? [STORE_EXTENSION_ORIGIN, DEVELOPMENT_EXTENSION_ORIGIN] : [STORE_EXTENSION_ORIGIN];
}

/**
 * Sadece Mac'in otomatik doldurma uzantısının istekleri (autofillBridge.ts): bütün hesapların listesi ve önerilerin
 * yeniden yazılması. Onaylı tarayıcıya bile verilmez.
 */
const AUTOFILL_ONLY: ReadonlySet<ExtensionRequest['type']> = new Set(['hesaplar', 'oneriler-tazele']);

/** Eşleştirme onayı ve Touch ID kullanıcıyı bekler. */
const REQUEST_TIMEOUT_MS = 3 * 60_000;
/**
 * Chrome köprü programından gelen tek mesajı en çok 1 MB alır; aşan cevapta bağlantıyı koparır, eklenti de masaüstünü
 * kapalı sanardı (inceleme bulgusu C11). Mac'in köprü programı cevabı yeniden yazarken (JSONSerialization) her "/"yi
 * "\/" yapar ve isteğin kimliğini ekler: sınıra o pay da katılır.
 */
const CHROME_MESSAGE_BYTES = 1024 * 1024;
const HOST_OVERHEAD_BYTES = 1024;
const TOO_LARGE: ExtensionReply = errorReply('Cevap tarayıcıya gönderilemeyecek kadar büyük.', { code: 'buyuk' });
/** macOS'ta Unix soket yolu en çok 104 bayt olabilir. */
const MAX_SOCKET_PATH = 100;

/** Cevabın çerçevesi; köprü programından Chrome'a sığmayacaksa (ya da çerçeve sınırını aşıyorsa) yerine 'buyuk' hatası. */
function replyFrame(reply: ExtensionReply): Buffer {
  let frame: Buffer;
  try {
    frame = encodeFrame(reply);
  } catch {
    return encodeFrame(TOO_LARGE);
  }
  let slashes = 0;
  for (let at = frame.indexOf(0x2f); at !== -1; at = frame.indexOf(0x2f, at + 1)) slashes++;
  return frame.length + slashes + HOST_OVERHEAD_BYTES <= CHROME_MESSAGE_BYTES ? frame : encodeFrame(TOO_LARGE);
}

/**
 * Köprü programının bağlandığı yerel soket: kullanıcı veri klasöründe (Chromium onu yalnız bu kullanıcıya açık kurar).
 * Veri klasörünün yolu soket için uzunsa yine yalnız bu kullanıcının klasöründe (privateSocketDir): paylaşımlı geçici
 * klasörde açılan soketi, izni dinlemeden sonra verildiği için başka bir kullanıcı arada bulabilirdi (inceleme bulgusu
 * G10).
 */
export function extensionSocketPath(userData: string): string {
  const tag = createHash('sha256').update(userData).digest('hex').slice(0, 12);
  if (process.platform === 'win32') {
    return `\\\\.\\pipe\\codeyzer-pass-${tag}`;
  }
  const preferred = path.join(userData, 'eklenti.sock');
  return Buffer.byteLength(preferred) <= MAX_SOCKET_PATH ? preferred : path.join(privateSocketDir(), `codeyzer-pass-${tag}.sock`);
}

/**
 * Kısa soket yolu için yalnız bu kullanıcıya açık klasör: Linux'ta $XDG_RUNTIME_DIR (oturumun 0700 klasörü), yoksa geçici
 * klasörde kendi klasörümüz. Dinlemeden önce sahibi ve izni denetlenir (ensurePrivateDirectory).
 */
function privateSocketDir(): string {
  const runtime = process.env.XDG_RUNTIME_DIR;
  if (runtime && path.isAbsolute(runtime)) return runtime;
  return path.join(os.tmpdir(), `codeyzer-pass-${process.getuid?.() ?? 'kullanici'}`);
}

/**
 * Klasör yalnız bu kullanıcıya açık olmalı: yoksa 0700 izinle açılır; varsa sahibi bu kullanıcı olmalı, grup ve başkaları
 * erişememeli. Paylaşımlı geçici klasörde başkasının önceden açtığı klasöre soket açılmaz.
 */
async function ensurePrivateDirectory(dir: string): Promise<void> {
  await fs.mkdir(dir, { recursive: true, mode: 0o700 });
  const stat = await fs.lstat(dir);
  const uid = process.getuid?.();
  if (!stat.isDirectory() || (uid !== undefined && stat.uid !== uid) || (stat.mode & 0o077) !== 0) {
    throw new Error(`Eklenti köprüsünün klasörü yalnız bu kullanıcıya açık değil: ${dir}`);
  }
}

export interface ExtensionBridgeHandlers {
  /** Onaylı tarayıcının isteğini açık kasaya sorar. */
  answer(request: ExtensionRequest): Promise<ExtensionReply>;
  /**
   * Yeni bir tarayıcı için kullanıcıdan onay ister (iki tarafta aynı kod gösterilir). `'hazir-degil'`: arayüz henüz soramadı
   * (uygulama açılıyor, onay penceresi kurulmadı); kullanıcı bir şey reddetmedi, bekleme süresi başlamaz.
   */
  approve(client: ExtensionClient, code: string): Promise<ApprovalAnswer>;
  /**
   * Bağlanan süreç bizim köprü programımız mı (inceleme bulgusu H23): macOS'ta imzası (codeSignatures.ts), Linux'ta
   * bağlantıdaki setgid grubu (linux/bridgePeer.ts). Verilmezse denetlenmez: Linux'un geliştirme çalıştırması ve testler.
   */
  verifyPeer?(socket: Socket): Promise<boolean>;
}

/**
 * Yerel soket sunucusu: köprü programından gelen isteği eklenti kökeni, istemci onayı ve sözleşmeyle
 * doğrular, cevabı açık kasaya sorar. Her bağlantı tek istek–tek cevaptır.
 */
export interface ExtensionBridgeOptions {
  /**
   * Windows: borunun sunucusu bu yardımcı programdır (windows/bridgeServer.ts; bağlananın imzasını o denetler, H23). Verilmezse
   * Node'un kendi sunucusu açılır (testler).
   */
  windowsHelper?: string;
  /** Hizmet verilen eklentilerin kökenleri (extensionOrigins); verilmezse yalnız mağaza eklentisi. */
  origins?: readonly string[];
  /** Saat (testler); verilmezse Date.now. */
  now?: () => number;
  /**
   * Bağlanmamış eklentinin izi (unpairedExtension.ts): ana süreç veri klasöründeki dosyasıyla verir. Verilmezse yalnız
   * bellekte tutulur (testler).
   */
  unpaired?: UnpairedExtensionMark;
}

/**
 * Reddedilen ya da cevapsız kalan eşleştirme onayından sonra bu süre yeni onay penceresi açılmaz: art arda açılan
 * pencereler kullanıcıyı yanlışlıkla onaylamaya itmesin (ikinci inceleme, 6.8'in genişleyen kısmı; Linux'ta sokete aynı
 * kullanıcının her programı bağlanabilir).
 */
export const APPROVAL_COOLDOWN_MS = 30_000;

export class ExtensionBridge {
  private server?: Server;
  private helperServer?: HelperBridgeServer;
  private approving = false;
  private rejectedAt = -Infinity;
  /**
   * Bağlanmamış (onaysız) bir eklenti masaüstüne ulaştı mı: eklenti kurulu ama bağlı değil. Kasa ekranının şeridi
   * "Eklentiyi kur" yerine "Eklentiyi bağla" der (eklenti:eslesmemis, ARAYUZ_KURALLARI.md 5.14). Bir tarayıcı bağlanınca
   * silinir.
   */
  private readonly unpaired: UnpairedExtensionMark;

  constructor(
    private readonly socketPath: string,
    private readonly clients: ExtensionClients,
    private readonly handlers: ExtensionBridgeHandlers,
    private readonly options: ExtensionBridgeOptions = {}
  ) {
    this.unpaired = options.unpaired ?? new UnpairedExtensionMark(undefined, options.now);
  }

  async start(): Promise<void> {
    if (process.platform === 'win32' && this.options.windowsHelper) {
      const helperServer = new HelperBridgeServer(this.options.windowsHelper, this.socketPath, (message) => this.respond(message));
      await helperServer.start();
      this.helperServer = helperServer;
      return;
    }
    if (process.platform !== 'win32') {
      if (path.dirname(this.socketPath) === privateSocketDir()) await ensurePrivateDirectory(privateSocketDir());
      // Çöken bir önceki çalışmadan kalan soket dosyası yeni dinlemeyi engellerdi
      await fs.rm(this.socketPath, { force: true });
    }
    const server = createServer((socket) => this.accept(socket));
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(this.socketPath, () => {
        server.off('error', reject);
        resolve();
      });
    });
    if (process.platform !== 'win32') {
      await fs.chmod(this.socketPath, 0o600);
    }
    this.server = server;
  }

  stop(): void {
    this.server?.close();
    this.server = undefined;
    this.helperServer?.stop();
    this.helperServer = undefined;
  }

  private accept(socket: Socket): void {
    socket.on('error', () => socket.destroy());
    socket.setTimeout(REQUEST_TIMEOUT_MS, () => socket.destroy());
    const verifyPeer = this.handlers.verifyPeer;
    if (!verifyPeer) return this.serve(socket);
    // İmza doğrulanana kadar istek okunmaz, gelen veri soketin içinde bekler (inceleme bulgusu H23)
    verifyPeer(socket).then(
      (trusted) => (trusted ? this.serve(socket) : socket.destroy()),
      () => socket.destroy()
    );
  }

  /**
   * Bağlantıyı kuran süreç hâlâ bizim köprümüz mü: imza denetimi karşı ucu bağlanma anının belirteciyle bulur; o süreç
   * bağlantıyı devredip kapandıysa ya da başka bir programa dönüştüyse (exec) belirteç tutmaz. Cevap yazılmadan önce
   * yinelenir: cevabı yalnız bağlanan köprü okur (otomatik doldurma soketindeki gibi, inceleme bulgusu G5).
   */
  private stillTrusted(socket: Socket): Promise<boolean> {
    const verifyPeer = this.handlers.verifyPeer;
    if (!verifyPeer) return Promise.resolve(!socket.destroyed);
    if (socket.destroyed) return Promise.resolve(false);
    return verifyPeer(socket).catch(() => false);
  }

  private serve(socket: Socket): void {
    readFrame(socket).then(
      async (message) => {
        // İstek (kaydetme, silme) işlenmeden önce de: bağlanan köprü bağlantıyı başka bir sürece devretmiş olabilir
        if (!(await this.stillTrusted(socket))) return socket.destroy();
        const frame = await this.respond(message);
        // Eşleştirme onayı ve kilit açma dakikalarca bekleyebilir: cevap bağlanan köprüye gitmeli
        if (!(await this.stillTrusted(socket))) return socket.destroy();
        socket.end(frame);
      },
      () => socket.destroy()
    );
  }

  /**
   * Köprünün tek isteğinin cevabı, çerçevesiyle: köken, istemci ve sözleşme denetlenir, cevap açık kasaya sorulur. Unix
   * soketi ve Windows'un yardımcısı (bağlananın imzasını kendisi denetler) bunu kullanır.
   */
  async respond(message: unknown): Promise<Buffer> {
    const { origin, client, request } = (message ?? {}) as { origin?: unknown; client?: unknown; request?: unknown };
    let reply: ExtensionReply;
    if (typeof origin !== 'string' || !(this.options.origins ?? extensionOrigins(false)).includes(origin)) {
      reply = errorReply('Bu eklentiye izin verilmiyor.');
    } else if (!isExtensionClient(client) || !isExtensionRequest(request) || AUTOFILL_ONLY.has(request.type)) {
      reply = errorReply('Geçersiz istek.', { code: 'gecersiz' });
    } else {
      try {
        reply = await this.handle(client, request);
      } catch (error) {
        // Kasanın kullanıcı iletisi (Kasa cevap vermedi) olduğu gibi gider, teknik ileti günlükte kalır (inceleme bulgusu A7)
        reply = errorReplyOf(error, 'İstek işlenemedi.');
      }
    }
    return replyFrame(reply);
  }

  private async handle(client: ExtensionClient, request: ExtensionRequest): Promise<ExtensionReply> {
    const approved = await this.clients.isApproved(client);
    if (request.type === 'eslestir') {
      if (approved) return { result: true };
      // Aynı anda tek onay penceresi: tekrar tekrar açılan pencereler kullanıcıyı onaylamaya zorlamasın
      if (this.approving) return errorReply(process.platform === 'darwin' ? "Mac'te bekleyen bir bağlantı onayı var." : 'Bilgisayarda bekleyen bir bağlantı onayı var.');
      const now = this.options.now ?? Date.now;
      if (now() - this.rejectedAt < APPROVAL_COOLDOWN_MS) {
        return errorReply('Bağlantı az önce reddedildi; biraz sonra yeniden dene.', { code: 'reddedildi' });
      }
      this.approving = true;
      try {
        const answer = await this.handlers.approve(client, await pairingCode(client.key));
        // Arayüz henüz soramadı: ret sayılmaz, eklenti biraz sonra yeniden ister (karşılama sekmesi, 6.6)
        if (answer === APPROVAL_NOT_READY) return errorReply('Uygulama henüz açılıyor; birazdan yeniden dene.', { code: 'hazir-degil' });
        if (answer !== true) {
          this.rejectedAt = now();
          return errorReply('Bağlantı reddedildi.', { code: 'reddedildi' });
        }
        await this.clients.approve(client);
        await this.unpaired.clear();
        return { result: true };
      } finally {
        this.approving = false;
      }
    }
    if (!approved) {
      // Hata çıkarmaz; günde en çok bir kez yazar
      await this.unpaired.record();
      return errorReply(
        process.platform === 'darwin' ? 'Bu tarayıcı Mac uygulamasına bağlanmamış.' : 'Bu tarayıcı masaüstü uygulamasına bağlanmamış.',
        { code: 'eslesmemis' },
      );
    }
    return this.handlers.answer(request);
  }
}
