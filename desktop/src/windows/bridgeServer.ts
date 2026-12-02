import { type ChildProcess, spawn } from 'node:child_process';

/**
 * Windows'ta Chrome köprüsünün borusunun sunucusu yardımcı programdadır (desktop/windows/yardimci.cpp › kopru-sunucu;
 * inceleme bulguları H23, H18): Node, named pipe'a bağlanan sürecin numarasını vermez, bağlananın imzası ancak orada
 * denetlenir. Yardımcı boruyu yalnız bu kullanıcıya ve SYSTEM'e açık, uzak istemciyi reddederek açar; bağlananın bizim
 * imzalı yardımcımız (köprü kipinde) olduğunu bağlanınca, istek okununca ve cevaptan önce denetler, doğrulanan isteği
 * buraya verir. Uygulama yardımcıyla standart giriş ve çıkıştan konuşur (büyük endian):
 * - yardımcıdan: [bağlantı u32][uzunluk u32][isteğin JSON'u]; açılınca bir kez [0][0] (hazır);
 * - yardımcıya: [bağlantı u32][uzunluk u32][cevabın çerçevesi]; uzunluk 0xFFFFFFFF cevapsız kapatır.
 */

/** Köprüden gelen istekler küçüktür (yardımcı da 64 KB'tan büyüğünü okumaz). */
const MAX_REQUEST_BYTES = 64 * 1024;
const NO_REPLY = 0xffffffff;
const READY_TIMEOUT_MS = 15_000;
/** Yardımcı beklenmedik biçimde kapanırsa yeniden başlatılır; dakikada bundan fazla kapanırsa bırakılır. */
const MAX_RESTARTS_PER_MINUTE = 5;

export interface HelperFrame {
  connection: number;
  body: Buffer;
}

/** Yardımcının çıktısındaki tam çerçeveler; yarım kalan baytlar bir sonraki parçayla tamamlanır. */
export function readHelperFrames(buffer: Buffer): { frames: HelperFrame[]; rest: Buffer } {
  const frames: HelperFrame[] = [];
  let at = 0;
  while (buffer.length - at >= 8) {
    const connection = buffer.readUInt32BE(at);
    const length = buffer.readUInt32BE(at + 4);
    if (length > MAX_REQUEST_BYTES) throw new Error(`Yardımcıdan sınırı aşan istek: ${length} bayt`);
    if (buffer.length - at - 8 < length) break;
    frames.push({ connection, body: buffer.subarray(at + 8, at + 8 + length) });
    at += 8 + length;
  }
  return { frames, rest: buffer.subarray(at) };
}

/** Yardımcıya cevap: cevabın çerçevesi ya da (null) cevapsız kapatma. */
export function helperReply(connection: number, frame: Buffer | null): Buffer {
  const header = Buffer.alloc(8);
  header.writeUInt32BE(connection, 0);
  header.writeUInt32BE(frame ? frame.length : NO_REPLY, 4);
  return frame ? Buffer.concat([header, frame]) : header;
}

export class HelperBridgeServer {
  private child?: ChildProcess;
  private stopped = false;
  private restarts: number[] = [];

  constructor(
    private readonly helper: string,
    private readonly pipe: string,
    /** İsteğin cevabının çerçevesi (ExtensionBridge.respond). */
    private readonly respond: (message: unknown) => Promise<Buffer>
  ) {}

  /** Yardımcıyı başlatır; borusu açılınca (hazır çerçevesi) döner, açılamazsa yardımcının iletisiyle hata verir. */
  start(): Promise<void> {
    const child = spawn(this.helper, ['kopru-sunucu', this.pipe], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    this.child = child;
    let buffer: Buffer = Buffer.alloc(0);
    let errors = '';
    child.stderr?.on('data', (chunk: Buffer) => (errors = (errors + chunk.toString('utf8')).slice(-2000)));
    child.stdin?.on('error', () => undefined);
    return new Promise<void>((resolve, reject) => {
      let ready = false;
      const timer = setTimeout(() => fail(new Error('Chrome köprüsünün yardımcısı açılmadı.')), READY_TIMEOUT_MS);
      const fail = (error: Error) => {
        clearTimeout(timer);
        if (!ready) reject(error);
        child.kill();
      };
      child.stdout?.on('data', (chunk: Buffer) => {
        let frames: HelperFrame[];
        try {
          ({ frames, rest: buffer } = readHelperFrames(Buffer.concat([buffer, chunk])));
        } catch (error) {
          return fail(error as Error);
        }
        for (const frame of frames) {
          if (frame.connection === 0 && frame.body.length === 0) {
            if (!ready) {
              ready = true;
              clearTimeout(timer);
              resolve();
            }
            continue;
          }
          void this.answer(child, frame);
        }
      });
      child.once('error', (error) => fail(error));
      child.once('exit', (code) => {
        clearTimeout(timer);
        if (!ready) return reject(new Error(errors.trim() || `Chrome köprüsünün yardımcısı açılmadı (çıkış kodu ${code}).`));
        if (this.child === child) this.restart(code, errors);
      });
    });
  }

  stop(): void {
    this.stopped = true;
    this.child?.stdin?.end();
    this.child?.kill();
    this.child = undefined;
  }

  private async answer(child: ChildProcess, frame: HelperFrame): Promise<void> {
    let reply: Buffer | null = null;
    try {
      reply = await this.respond(JSON.parse(frame.body.toString('utf8')));
    } catch {
      // Bozuk istek cevapsız kapanır (Unix soketinde readFrame'in reddettiği gibi)
    }
    if (child === this.child && child.stdin?.writable) child.stdin.write(helperReply(frame.connection, reply));
  }

  private restart(code: number | null, errors: string): void {
    this.child = undefined;
    if (this.stopped) return;
    const now = Date.now();
    this.restarts = [...this.restarts.filter((at) => now - at < 60_000), now];
    console.error('[eklenti köprüsü] yardımcı kapandı', code, errors.trim());
    if (this.restarts.length > MAX_RESTARTS_PER_MINUTE) return;
    setTimeout(() => {
      if (!this.stopped) this.start().catch((error: unknown) => console.error('[eklenti köprüsü]', error));
    }, 2000);
  }
}
