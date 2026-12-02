import { AddressInfo, createServer, Server, Socket } from 'node:net';
import type { SealedEnvelope } from '../../src/core/types';
import { encodeFrame, readFrame } from './framing';

/** Eşleştirmede QR sahibi kullanıcının onayını bekler (en çok 2 dk); bağlantı o kadar açık kalır. */
export const EXCHANGE_TIMEOUT_MS = 3 * 60_000;
/**
 * Bağlanan isteğini bu sürede göndermeli. Boşta ya da damla damla bayt göndererek tutulan bağlantı yuvayı en çok bu kadar
 * tutar (inceleme bulgusu G8: boşta süre her baytta yeniden başladığı için 16 yuva süresiz tutulabiliyordu).
 */
export const FIRST_FRAME_MS = 15_000;
const MAX_CONNECTIONS = 16;
/** Tek bir adres bütün yuvaları tutamaz: aynı ağdaki biri gelen eşitlemeyi tıkayamasın. */
const MAX_PER_ADDRESS = 4;

/** Gelen bağlantı yuvaları: toplam ve adres başına sınır. */
export class IncomingSlots {
  private total = 0;
  private readonly byAddress = new Map<string, number>();

  constructor(
    private readonly max = MAX_CONNECTIONS,
    private readonly maxPerAddress = MAX_PER_ADDRESS
  ) {}

  /** Yuva verildiyse true; bağlantı kapanınca release ile geri verilir. */
  take(address: string): boolean {
    const used = this.byAddress.get(address) ?? 0;
    if (this.total >= this.max || used >= this.maxPerAddress) return false;
    this.total++;
    this.byAddress.set(address, used + 1);
    return true;
  }

  release(address: string): void {
    const used = this.byAddress.get(address) ?? 0;
    if (used === 0) return;
    this.total--;
    if (used === 1) this.byAddress.delete(address);
    else this.byAddress.set(address, used - 1);
  }
}

interface Reply {
  envelope: SealedEnvelope | null;
  failed: boolean;
}

export interface EnvelopeServerTiming {
  firstFrameMs: number;
  exchangeMs: number;
}

/**
 * Gelen zarf alışverişi: TCP üzerinden tek istek–tek cevap (framing.ts). İstek ilk FIRST_FRAME_MS içinde gelmeli,
 * yuvalar adres başına sınırlı; istek geldikten sonra cevap EXCHANGE_TIMEOUT_MS boyunca beklenebilir (eşleştirmede
 * kullanıcının onayı). Taşınan zarfın içeriği bu katmanda görülmez.
 */
export class EnvelopeServer {
  private server?: Server;
  private readonly sockets = new Set<Socket>();
  private readonly slots = new IncomingSlots();

  constructor(
    private readonly onEnvelope: (envelope: SealedEnvelope) => Promise<SealedEnvelope | null>,
    private readonly timing: EnvelopeServerTiming = { firstFrameMs: FIRST_FRAME_MS, exchangeMs: EXCHANGE_TIMEOUT_MS }
  ) {}

  get listening(): boolean {
    return this.server !== undefined;
  }

  /** Bütün arayüzlerde, sistemin seçtiği boş bir portta dinler; portu döner. */
  async listen(host?: string): Promise<number> {
    const server = createServer((socket) => this.accept(socket));
    server.maxConnections = MAX_CONNECTIONS;
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, host, () => {
        server.off('error', reject);
        resolve();
      });
    });
    this.server = server;
    return (server.address() as AddressInfo).port;
  }

  close(): void {
    this.sockets.forEach((socket) => socket.destroy());
    this.sockets.clear();
    this.server?.close();
    this.server = undefined;
  }

  private accept(socket: Socket): void {
    const address = socket.remoteAddress ?? '';
    if (!this.slots.take(address)) {
      socket.destroy();
      return;
    }
    this.sockets.add(socket);
    socket.once('close', () => {
      this.sockets.delete(socket);
      this.slots.release(address);
    });
    socket.on('error', () => socket.destroy());
    const firstFrame = setTimeout(() => socket.destroy(), this.timing.firstFrameMs);
    socket.setTimeout(this.timing.exchangeMs, () => socket.destroy());
    readFrame(socket).then(
      async (envelope) => {
        clearTimeout(firstFrame);
        let reply: Reply;
        try {
          reply = { envelope: await this.onEnvelope(envelope as SealedEnvelope), failed: false };
        } catch {
          // Hata ayrıntısı karşı tarafa gönderilmez
          reply = { envelope: null, failed: true };
        }
        if (!socket.destroyed) socket.end(encodeFrame(reply));
      },
      () => {
        clearTimeout(firstFrame);
        socket.destroy();
      }
    );
  }
}
