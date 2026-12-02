import { type ChildProcess, spawn } from 'node:child_process';
import { RestartBudget } from '../rendererRecovery';

/**
 * Windows'ta uygulamanın süreçlerinin belleği aynı kullanıcının diğer programlarına kapalıdır (MASAUSTU_WINDOWS.md 7.9,
 * Aralık 2026). Varsayılan olarak aynı kullanıcının her programı ana sürecin, arayüz sürecinin (kasa onda) ve
 * yardımcıların belleğini okuyup yazabiliyordu (ReadProcessMemory, WriteProcessMemory, uzak iş parçacığı; ölçüldü).
 * Yardımcının bellek-bekcisi kipi (desktop/windows/yardimci.cpp) süreç ve iş parçacığı nesnelerinin erişim listesini
 * daraltır: kullanıcıya yalnız bekleme, sınırlı sorgu ve sonlandırma kalır. Ana süreç onu açılışta başlatır; bekçi
 * uygulamanın sonradan doğan süreçlerini ve iş parçacıklarını iki saniyede bir tarar. Sırlar arayüze verilmeden önce
 * (sir:oku) bir tarama daha beklenir: kasa açılırken bütün süreçler korunmuş olur.
 *
 * Koruma görünmezdir: bekçi açılamazsa ya da geç kalırsa kilit açma engellenmez, sebep günlüğe yazılır.
 */

/** Bekçinin satırı: "hazir|tarandi <korunan süreç> <yeni korunan iş parçacığı> <korunamayan nesne>". */
export interface GuardSweep {
  kind: 'hazir' | 'tarandi';
  processes: number;
  threads: number;
  failed: number;
}

const LINE = /^(hazir|tarandi) (\d{1,9}) (\d{1,9}) (\d{1,9})$/;

export function parseGuardLine(line: string): GuardSweep | undefined {
  const match = LINE.exec(line.trim());
  if (!match) return undefined;
  return { kind: match[1] as GuardSweep['kind'], processes: Number(match[2]), threads: Number(match[3]), failed: Number(match[4]) };
}

/** Tam satırlar ve yarım kalan son parça (bir sonraki parçayla tamamlanır). */
export function splitLines(buffer: string): { lines: string[]; rest: string } {
  const parts = buffer.split('\n');
  const rest = parts.pop() ?? '';
  return { lines: parts.map((line) => line.replace(/\r$/, '')), rest: rest.slice(-1024) };
}

/**
 * Taramayı bekleyenler, istek sırasıyla. Bekçi her "tara" isteğine bir "tarandi" ile cevap verir; cevap gelmezse
 * (bekçi kapandı, geç kaldı) bekleyen false ile bırakılır.
 */
export class SweepWaiters {
  private readonly queue: Array<{ settle(done: boolean): void }> = [];

  add(timeoutMs: number): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      const waiter = {
        settle: (done: boolean) => {
          clearTimeout(timer);
          const at = this.queue.indexOf(waiter);
          if (at >= 0) this.queue.splice(at, 1);
          resolve(done);
        },
      };
      const timer = setTimeout(() => waiter.settle(false), timeoutMs);
      this.queue.push(waiter);
    });
  }

  /** En eski bekleyen cevabını aldı. */
  answer(): void {
    this.queue[0]?.settle(true);
  }

  failAll(): void {
    for (const waiter of [...this.queue]) waiter.settle(false);
  }

  get size(): number {
    return this.queue.length;
  }
}

/** Sırları vermeden önce en çok bu kadar beklenir (tarama birkaç milisaniye sürer). */
const SWEEP_TIMEOUT_MS = 3000;
const RESTART_DELAY_MS = 1000;

export class MemoryGuard {
  private child?: ChildProcess;
  private stopped = false;
  private readonly waiters = new SweepWaiters();
  private readonly restarts = new RestartBudget(5, 60_000);

  constructor(private readonly helper: string) {}

  start(): void {
    if (this.stopped) return;
    let child: ChildProcess;
    try {
      child = spawn(this.helper, ['bellek-bekcisi'], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    } catch (error) {
      console.error('[bellek koruması] bekçi başlatılamadı', error);
      return;
    }
    this.child = child;
    let output = '';
    let errors = '';
    child.stdout?.setEncoding('utf8');
    child.stdout?.on('data', (chunk: string) => {
      const { lines, rest } = splitLines(output + chunk);
      output = rest;
      for (const line of lines) this.receive(line);
    });
    child.stderr?.on('data', (chunk: Buffer) => (errors = (errors + chunk.toString('utf8')).slice(-2000)));
    child.stdin?.on('error', () => undefined);
    child.once('error', (error) => console.error('[bellek koruması] bekçi başlatılamadı', error));
    child.once('exit', (code) => {
      if (this.child !== child) return;
      this.child = undefined;
      this.waiters.failAll();
      if (this.stopped) return;
      console.error('[bellek koruması] bekçi kapandı', code, errors.trim());
      if (!this.restarts.allow(Date.now())) return console.error('[bellek koruması] bekçi çok sık kapandı, yeniden başlatılmıyor');
      setTimeout(() => this.start(), RESTART_DELAY_MS);
    });
  }

  /**
   * Bir tarama daha: o ana kadar doğan bütün süreçler ve iş parçacıkları korunmuş olur. Bekçi yoksa ya da cevap
   * gelmezse false döner, hata vermez (koruma kilit açmayı engellemez).
   */
  sweep(): Promise<boolean> {
    const child = this.child;
    if (!child?.stdin?.writable) return Promise.resolve(false);
    const done = this.waiters.add(SWEEP_TIMEOUT_MS);
    child.stdin.write('tara\n');
    return done;
  }

  stop(): void {
    this.stopped = true;
    this.child?.stdin?.end();
    this.waiters.failAll();
  }

  private receive(line: string): void {
    const sweep = parseGuardLine(line);
    if (!sweep) return;
    if (sweep.failed > 0) console.error('[bellek koruması] korunamayan nesne', sweep.failed, sweep.kind);
    if (sweep.kind === 'tarandi') this.waiters.answer();
  }
}
