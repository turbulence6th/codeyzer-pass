import { promises as fs } from 'node:fs';
import { createServer, Server, Socket } from 'node:net';
import { errorReply, errorReplyOf, ExtensionReply, ExtensionRequest, isExtensionRequest, localizeReply } from '../../../src/services/desktopLink/protocol';
import { encodeFrame, readFrame } from '../framing';

/**
 * Mac otomatik doldurma uzantısı (desktop/mac/doldurma) ile uygulamanın ortak uygulama grubu. Uzantı korumalı alanda çalışır ve
 * diskte sadece bu grubun klasörüne ulaşır; macOS klasörü takım dışındaki uygulamalardan korur. Klasörün yolu sistemden
 * alınır (yerel modül › groupContainer): macOS 15 ve sonrası erişimi bu çağrıyla verir, yolu elle kurup erişen uygulamayı
 * "Veri erişimi engellendi" bildirimiyle durdurur.
 */
export const AUTOFILL_GROUP = '4JNG5348BY.com.codeyzer.pass';
export const AUTOFILL_SOCKET = 'doldurma.sock';

/**
 * Uzantının işi: hesapları listelemek (siteye uyanlar listede işaretli, Chrome eklentisiyle aynı eşleştirmeyle), kilidi
 * açtırmak, seçilen hesabın parolasını ve kodunu almak, sistemin önerilerini yeniden yazdırmak. Kayıt yazamaz, silemez,
 * kasayı kilitleyemez. Sitenin hesaplarını ayrıca sormaz (`site-hesaplari` simge taşır; inceleme bulgusu O6).
 */
export const AUTOFILL_REQUESTS: ReadonlySet<ExtensionRequest['type']> = new Set([
  'durum',
  'kilit-ac',
  'hesaplar',
  'kimlik-bilgisi',
  'dogrulama-kodu',
  'oneriler-tazele',
]);

/** Kilit açma kullanıcıyı (Touch ID ya da parola) bekler. */
const REQUEST_TIMEOUT_MS = 3 * 60_000;
/** macOS'ta Unix soket yolu en çok 104 bayt olabilir. */
const MAX_SOCKET_PATH = 103;

export interface AutofillBridgeOptions {
  answer(request: ExtensionRequest): Promise<ExtensionReply>;
  /**
   * Bağlanan süreç bizim uzantımız mı (yerel modül › verifyPeer): Apple'ın verdiği sertifika, takımımız ve uzantının
   * kimliği; paketli uygulamada yalnız Developer ID (codeSignatures.ts).
   */
  verifyPeer(socket: Socket): Promise<boolean>;
}

/** Bağlantının dosya numarası (Node'un iç tutamağı); imza denetimi karşı ucu bununla bulur. */
export function socketDescriptor(socket: Socket): number | undefined {
  const fd = (socket as unknown as { _handle?: { fd?: unknown } })._handle?.fd;
  return typeof fd === 'number' && fd >= 0 ? fd : undefined;
}

/**
 * Otomatik doldurma uzantısının soketi: Chrome köprüsüyle aynı çerçeve (4 bayt büyük endian + JSON), her bağlantı tek
 * istek–tek cevap. Eşleştirme yoktur: uzantı uygulamanın kendi parçasıdır, aynı imza ve profille paketin içinde gelir.
 * Bağlanan sürecin imzası doğrulanmadan istek okunmaz: aynı kullanıcının başka bir programı klasöre ulaşsa da cevap almaz.
 * İstekler açık kasaya Chrome köprüsününkiler gibi sorulur, ama sadece AUTOFILL_REQUESTS kabul edilir.
 */
export class AutofillBridge {
  private server?: Server;

  constructor(
    private readonly socketPath: string,
    private readonly options: AutofillBridgeOptions
  ) {}

  /** Klasör var olmalı (uygulama grubunun klasörünü sistem açar). */
  async start(): Promise<void> {
    if (Buffer.byteLength(this.socketPath) > MAX_SOCKET_PATH) {
      throw new Error(`Otomatik doldurma soketinin yolu çok uzun: ${this.socketPath}`);
    }
    // Çöken bir önceki çalışmadan kalan soket dosyası yeni dinlemeyi engellerdi
    await fs.rm(this.socketPath, { force: true });
    const server = createServer((socket) => this.accept(socket));
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(this.socketPath, () => {
        server.off('error', reject);
        resolve();
      });
    });
    await fs.chmod(this.socketPath, 0o600);
    this.server = server;
  }

  stop(): void {
    this.server?.close();
    this.server = undefined;
  }

  private accept(socket: Socket): void {
    socket.on('error', () => socket.destroy());
    socket.setTimeout(REQUEST_TIMEOUT_MS, () => socket.destroy());
    // Doğrulanana kadar gelen veri soketin içinde bekler
    this.options.verifyPeer(socket).then(
      (trusted) => (trusted ? this.serve(socket) : socket.destroy()),
      () => socket.destroy()
    );
  }

  /**
   * Bağlantıyı kuran süreç hâlâ bizim uzantımız mı. İmza denetimi karşı ucu bağlanma anının belirteciyle (süreç numarası ve
   * sürümü) bulur: o süreç bağlantıyı başka bir sürece devredip kapandıysa ya da başka bir programa dönüştüyse (exec) belirteç
   * artık tutmaz. Bu yüzden istek okunduktan sonra ve cevap yazılmadan önce yinelenir (inceleme bulgusu G5): cevabı yalnız
   * bağlanan uzantı okur. Uzantı yaşarken bağlantısını kendisi devrederse anlaşılamaz; bu, imzalı uzantının içinde kod
   * çalıştırmayı gerektirir.
   */
  private stillTrusted(socket: Socket): Promise<boolean> {
    if (socket.destroyed) return Promise.resolve(false);
    return this.options.verifyPeer(socket).catch(() => false);
  }

  private serve(socket: Socket): void {
    readFrame(socket).then(
      async (message) => {
        if (!(await this.stillTrusted(socket))) {
          socket.destroy();
          return;
        }
        const request = (message as { request?: unknown } | null)?.request;
        let reply: ExtensionReply;
        if (!isExtensionRequest(request) || !AUTOFILL_REQUESTS.has(request.type)) {
          reply = errorReply('Geçersiz istek.', { code: 'gecersiz' });
        } else {
          try {
            reply = await this.options.answer(request);
          } catch (error) {
            // Kasanın kullanıcı iletisi (Kasa cevap vermedi) olduğu gibi gider, teknik ileti günlükte kalır (inceleme bulgusu A7)
            reply = errorReplyOf(error, 'İstek işlenemedi.');
          }
        }
        // Kilit açma Touch ID'yi dakikalarca bekleyebilir: cevap bağlanan uzantıya gitmeli
        if (!(await this.stillTrusted(socket))) {
          socket.destroy();
          return;
        }
        // Uzantı iletiyi olduğu gibi gösterir: uygulamanın dilinde (ana süreç onu bilir, AGENTS.md 16)
        socket.end(encodeFrame(localizeReply(reply)));
      },
      () => socket.destroy()
    );
  }
}
