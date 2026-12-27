import { ChildProcess, spawn } from 'node:child_process';
import readline from 'node:readline';
import type { DiscoveryAdvertisement } from '../../../src/core/discovery';
import type { SealedEnvelope } from '../../../src/core/types';
import type { DesktopNetwork, PeerNetworkEvents } from '../network';
import type { CloudAccount, CloudBoxState, RawCloudLetter } from '../../../src/services/cloudPost/CloudPostService';
import type { LocalNetworkAccess } from '../../../src/services/peerNetwork/PeerNetworkService';

/** Beklenmedik kapanıştan sonra yeniden başlatmadan önce beklenir (hemen çöken yardımcı döngüye girmesin). */
const RESTART_DELAY_MS = 2_000;
/**
 * iCloud işleminin en uzun süresi (inceleme bulgusu S14): ağ değişirken takılan bir CloudKit isteği koordinatörün o bulutla
 * gönderimini ve alımını uygulama yeniden başlayana kadar durdurmasın. Geç gelen cevap atılır; gönderim tekrarlanabilir
 * (kaydın adı mektubun kimliğidir), alınmayan mektup kutuda kalır.
 */
const CLOUD_CALL_MS = 120_000;

interface Reply {
  envelope: SealedEnvelope | null;
  failed: boolean;
}

/**
 * macOS: ağ işleri yardımcı uygulamada (desktop/mac/ag, Codeyzer Pass Sync.app), iOS uygulamasıyla aynı Swift ağ çekirdeğiyle
 * (CodeyzerAg, Network.framework). Bonjour'u Apple'ın API'si yaptığı için macOS yerel ağ iznini doğru sorar. iCloud posta
 * kutusu da (CodeyzerBulut) burada: iCloud yetkisi yardımcının kendi imza profilindedir.
 * Yardımcıyla satır başına bir JSON konuşulur; zarflar JSON metni olarak taşınır.
 */
export class NativePeerNetwork implements DesktopNetwork {
  private child?: ChildProcess;
  private seq = 0;
  private readonly waiting = new Map<number, { resolve(message: Record<string, unknown>): void; reject(error: Error): void }>();
  /** Yardımcı yeniden başlarsa ilan ve tarama baştan kurulur. */
  private advertisement?: DiscoveryAdvertisement;
  private readonly browseIds = new Set<string>();
  /** Yardımcının taramadan öğrendiği yerel ağ izni. */
  private access: LocalNetworkAccess = 'unknown';

  constructor(
    private readonly binary: string,
    private readonly events: PeerNetworkEvents
  ) {}

  async serve(advertisement: DiscoveryAdvertisement): Promise<void> {
    this.advertisement = advertisement;
    await this.call({ op: 'serve', advertisement });
  }

  updateAdvertisement(advertisement: DiscoveryAdvertisement): void {
    if (!this.advertisement) return;
    this.advertisement = advertisement;
    void this.call({ op: 'update', advertisement }).catch(() => undefined);
  }

  async stop(): Promise<void> {
    this.advertisement = undefined;
    this.browseIds.clear();
    if (this.child) await this.call({ op: 'stop' }).catch(() => undefined);
  }

  browse(id: string): void {
    this.browseIds.add(id);
    void this.call({ op: 'browse', browseId: id }).catch(() => undefined);
  }

  stopBrowse(id: string): void {
    this.browseIds.delete(id);
    if (this.child) void this.call({ op: 'stopBrowse', browseId: id }).catch(() => undefined);
  }

  localNetworkAccess(): LocalNetworkAccess {
    return this.access;
  }

  recheck(): void {
    if (this.child) void this.call({ op: 'yeniden-dene' }).catch(() => undefined);
  }

  /** Uykudan uyanınca yardımcı dinleyiciyi ve taramaları yeniden kurar (inceleme bulgusu S3). */
  wake(): void {
    if (this.child) void this.call({ op: 'uyandi' }).catch(() => undefined);
  }

  async exchange(endpoint: { address: string }, envelope: SealedEnvelope): Promise<SealedEnvelope | null> {
    const { reply } = await this.call({ op: 'exchange', address: endpoint.address, envelope: JSON.stringify(envelope) });
    const parsed = JSON.parse(String(reply)) as Partial<Reply> | null;
    if (parsed?.failed) throw new Error('Karşı cihaz isteği işleyemedi.');
    return parsed?.envelope ?? null;
  }

  // --- iCloud posta kutusu ---

  async cloudAccount(): Promise<CloudAccount> {
    const { state } = await this.call({ op: 'bulut-durum' }, CLOUD_CALL_MS);
    return typeof state === 'string' ? (state as CloudAccount) : 'unknown';
  }

  async cloudSend(recipient: string, letters: RawCloudLetter[]): Promise<void> {
    await this.call({ op: 'bulut-gonder', recipient, letters }, CLOUD_CALL_MS);
  }

  /** have: gelen kutusundakiler; "alındı" diye işaretli olanlardan bunlar verilmez (POSTA_VE_BULUT.md 3.12 › Alındı işareti). */
  async cloudFetch(self: string, have?: string[]): Promise<RawCloudLetter[]> {
    const { letters } = await this.call({ op: 'bulut-getir', deviceId: self, ...(Array.isArray(have) && { have: have.map(String) }) }, CLOUD_CALL_MS);
    return Array.isArray(letters) ? (letters as RawCloudLetter[]) : [];
  }

  /** Alıcının kutusunda hâlâ duran mektuplar (verilenler arasından): bekleyenler ve alıcının işaretledikleri. */
  async cloudLookup(recipient: string, ids: string[]): Promise<CloudBoxState> {
    const { ids: left, held } = await this.call({ op: 'bulut-kalan', recipient, ids }, CLOUD_CALL_MS);
    return { waiting: Array.isArray(left) ? left.map(String) : [], held: Array.isArray(held) ? held.map(String) : [] };
  }

  /** Gelen kutusuna alınan mektuplar silinmez, "alındı" diye işaretlenir. */
  async cloudHold(self: string, ids: string[]): Promise<void> {
    await this.call({ op: 'bulut-isaretle', deviceId: self, ids }, CLOUD_CALL_MS);
  }

  async cloudRemove(self: string, ids: string[]): Promise<void> {
    await this.call({ op: 'bulut-sil', deviceId: self, ids }, CLOUD_CALL_MS);
  }

  /** Kutuya mektup gelince yardımcı CloudKit bildirimini alır ve "bulut" olayı yayar. */
  async cloudSubscribe(self: string): Promise<void> {
    await this.call({ op: 'bulut-abone', deviceId: self }, CLOUD_CALL_MS);
  }

  /** timeoutMs: cevap bu sürede gelmezse hata (geç gelen cevap atılır). */
  private call(command: Record<string, unknown>, timeoutMs?: number): Promise<Record<string, unknown>> {
    const child = this.process();
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      const timer =
        timeoutMs === undefined
          ? undefined
          : setTimeout(() => {
              this.waiting.delete(id);
              reject(new Error('Ağ yardımcısı zamanında cevap vermedi.'));
            }, timeoutMs);
      const done = () => clearTimeout(timer);
      this.waiting.set(id, {
        resolve: (value) => {
          done();
          resolve(value);
        },
        reject: (error) => {
          done();
          reject(error);
        },
      });
      child.stdin?.write(`${JSON.stringify({ ...command, id })}\n`);
    });
  }

  private process(): ChildProcess {
    if (this.child) return this.child;
    // Ana süreç kapanınca yardımcının girdisi kapanır, o da kendiliğinden biter
    const child = spawn(this.binary, [], { stdio: ['pipe', 'pipe', 'inherit'] });
    this.child = child;
    readline.createInterface({ input: child.stdout! }).on('line', (line) => this.onLine(line));
    child.stdin?.on('error', () => undefined);
    child.on('exit', () => {
      if (this.child !== child) return;
      this.child = undefined;
      this.waiting.forEach(({ reject }) => reject(new Error('Ağ yardımcısı kapandı.')));
      this.waiting.clear();
      setTimeout(() => this.restore(), RESTART_DELAY_MS);
    });
    return child;
  }

  private restore(): void {
    if (this.child) return;
    if (this.advertisement) void this.serve(this.advertisement).catch(() => undefined);
    Array.from(this.browseIds).forEach((id) => this.browse(id));
  }

  private onLine(line: string): void {
    let message: Record<string, unknown>;
    try {
      message = JSON.parse(line) as Record<string, unknown>;
    } catch {
      return;
    }
    if (typeof message.id === 'number') {
      const waiting = this.waiting.get(message.id);
      this.waiting.delete(message.id);
      // Kod: iCloud'un reddi (icloud-dolu, icloud-hesap); arayüze kadar taşınır
      if (typeof message.error === 'string') waiting?.reject(Object.assign(new Error(message.error), typeof message.code === 'string' ? { code: message.code } : {}));
      else waiting?.resolve(message);
    } else if (message.event === 'istek') {
      void this.answer(String(message.requestId), String(message.envelope));
    } else if (message.event === 'bulut') {
      this.events.onCloudMail?.();
    } else if (message.event === 'bulundu') {
      const txt = (message.txt ?? {}) as Record<string, string>;
      this.events.onFound(String(message.browseId), { address: String(message.address), txt });
    } else if (message.event === 'kayboldu') {
      this.events.onLost?.(String(message.browseId), String(message.address));
    } else if (message.event === 'yerel-ag' && (message.state === 'granted' || message.state === 'denied')) {
      this.access = message.state;
      this.events.onAccess?.(message.state);
    }
  }

  private async answer(requestId: string, body: string): Promise<void> {
    let reply: Reply;
    try {
      reply = { envelope: await this.events.onEnvelope(JSON.parse(body) as SealedEnvelope), failed: false };
    } catch {
      // Hata ayrıntısı karşı tarafa gönderilmez
      reply = { envelope: null, failed: true };
    }
    this.child?.stdin?.write(`${JSON.stringify({ op: 'reply', requestId, reply: JSON.stringify(reply) })}\n`);
  }
}
