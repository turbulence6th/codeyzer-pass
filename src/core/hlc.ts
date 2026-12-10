import { ClockDriftError } from './errors';

export interface HlcParts {
  wallMs: number;
  counter: number;
  nodeId: string;
}

export interface HlcOptions {
  /** Fiziksel saat (varsayılan Date.now). */
  now?: () => number;
  /** Uzak damgalarda izin verilen en fazla ileri kayma (varsayılan 24 saat). */
  maxDriftMs?: number;
  /** Yeniden başlatmada sıralamanın korunması için bilinen en son damga. */
  last?: string;
}

const WALL_DIGITS = 15;
const COUNTER_DIGITS = 6;
const MAX_WALL = Math.pow(10, WALL_DIGITS) - 1;
const MAX_COUNTER = Math.pow(10, COUNTER_DIGITS) - 1;
/** Başka cihazın damgasında izin verilen en fazla ileri kayma: bundan ileri tarihli kayıt ve işlem alınmaz (S4). */
export const MAX_CLOCK_DRIFT_MS = 24 * 60 * 60 * 1000;
const DEFAULT_MAX_DRIFT_MS = MAX_CLOCK_DRIFT_MS;
const NODE_ID_PATTERN = /^[A-Za-z0-9_-]+$/;
const HLC_PATTERN = /^(\d{15}):(\d{6}):([A-Za-z0-9_-]+)$/;

/**
 * Hibrit Mantıksal Saat (HLC).
 * Duvar saati + sayaç + cihaz kimliğinden oluşan, metin olarak sıralanabilen zaman damgası üretir.
 * Cihaz saati geri gitse bile damgalar artar ve görülen her damgadan sonra üretilen damga ondan büyüktür;
 * "son yazan kazanır" birleştirmesi bu sıralamaya dayanır.
 */
export class HybridLogicalClock {
  private wallMs = 0;
  private counter = 0;
  private readonly clock: () => number;
  private readonly maxDriftMs: number;

  constructor(private readonly nodeId: string, options: HlcOptions = {}) {
    if (!NODE_ID_PATTERN.test(nodeId)) {
      throw new Error('Geçersiz HLC cihaz kimliği.');
    }
    this.clock = options.now ?? Date.now;
    this.maxDriftMs = options.maxDriftMs ?? DEFAULT_MAX_DRIFT_MS;
    if (options.last) {
      this.observe(HybridLogicalClock.parse(options.last));
    }
  }

  /**
   * Yerel bir olay için yeni zaman damgası üretir. Saat kayma sınırından daha ileride kaldıysa (cihazın saati ileriyken
   * yazılan kendi damgaları, ya da saat çalışırken bir günden fazla geri alındı) fiziksel saatten yeniden başlar: o
   * damgalardan devam etseydi sonraki her yazma eşlerin reddettiği ileri tarihli damga taşırdı (inceleme bulgusu S4). Var
   * olan bir kaydın sırası `nowAfter` ile korunur.
   */
  now(): string {
    const physical = this.clock();
    if (this.wallMs - physical > this.maxDriftMs) {
      this.wallMs = physical;
      this.counter = 0;
      return HybridLogicalClock.format({ wallMs: this.wallMs, counter: this.counter, nodeId: this.nodeId });
    }
    if (physical > this.wallMs) {
      this.wallMs = physical;
      this.counter = 0;
    } else if (this.counter >= MAX_COUNTER) {
      // Sayaç dolduysa mantıksal olarak bir sonraki milisaniyeye geçilir; sıra korunur, yazma engellenmez
      this.wallMs += 1;
      this.counter = 0;
    } else {
      this.counter += 1;
    }
    return HybridLogicalClock.format({ wallMs: this.wallMs, counter: this.counter, nodeId: this.nodeId });
  }

  /**
   * Var olan bir şeyin (kayıt, cihazın kendi duyurusu) yeni damgası: `now()`, ama önceki damgadan küçükse onun hemen
   * ardından gelen damga. Son yazan kazanır kuralı için kayıt başına sıra yeter: önceki damga ileri tarihliyse (kayma
   * sınırının ötesinde) saat ona çekilmez, yalnız bu damga onu geçer (inceleme bulgusu S4).
   */
  nowAfter(previous?: string): string {
    const stamp = this.now();
    if (previous === undefined || HybridLogicalClock.compare(stamp, previous) > 0) return stamp;
    const { wallMs, counter } = HybridLogicalClock.parse(previous);
    return counter >= MAX_COUNTER
      ? HybridLogicalClock.format({ wallMs: wallMs + 1, counter: 0, nodeId: this.nodeId })
      : HybridLogicalClock.format({ wallMs, counter: counter + 1, nodeId: this.nodeId });
  }

  /** Uzak bir damgayı görür; sonraki yerel damgalar ondan büyük olur. Aşırı ileri tarihli damgayı reddeder. */
  receive(remote: string): void {
    const parts = HybridLogicalClock.parse(remote);
    if (parts.wallMs - this.clock() > this.maxDriftMs) {
      throw new ClockDriftError(`Zaman damgası izin verilen saat kaymasını aşıyor: ${remote}`);
    }
    this.observe(parts);
  }

  /** receive'in hata fırlatmayan hali: damga geçersizse veya kayma sınırını aşıyorsa false döner. */
  tryReceive(remote: string): boolean {
    try {
      this.receive(remote);
      return true;
    } catch {
      return false;
    }
  }

  /** Damga geçerli ve izin verilen kayma içinde mi? Saatin durumunu değiştirmez. */
  isWithinDrift(remote: string): boolean {
    try {
      return HybridLogicalClock.parse(remote).wallMs - this.clock() <= this.maxDriftMs;
    } catch {
      return false;
    }
  }

  private observe(parts: HlcParts): void {
    if (parts.wallMs > this.wallMs) {
      this.wallMs = parts.wallMs;
      this.counter = parts.counter;
    } else if (parts.wallMs === this.wallMs && parts.counter > this.counter) {
      this.counter = parts.counter;
    }
  }

  static format({ wallMs, counter, nodeId }: HlcParts): string {
    if (!Number.isSafeInteger(wallMs) || wallMs < 0 || wallMs > MAX_WALL || !Number.isInteger(counter) || counter < 0 || counter > MAX_COUNTER) {
      throw new Error('Geçersiz HLC değeri.');
    }
    if (!NODE_ID_PATTERN.test(nodeId)) {
      throw new Error('Geçersiz HLC cihaz kimliği.');
    }
    return `${String(wallMs).padStart(WALL_DIGITS, '0')}:${String(counter).padStart(COUNTER_DIGITS, '0')}:${nodeId}`;
  }

  static parse(value: string): HlcParts {
    const match = typeof value === 'string' ? HLC_PATTERN.exec(value) : null;
    if (!match) {
      throw new Error(`Geçersiz HLC zaman damgası: ${value}`);
    }
    return { wallMs: Number(match[1]), counter: Number(match[2]), nodeId: match[3] };
  }

  /** Damgayı atan cihaz (HLC'nin düğüm kimliği cihaz kimliğidir); geçersiz damgada undefined. */
  static nodeIdOf(value: string): string | undefined {
    const match = typeof value === 'string' ? HLC_PATTERN.exec(value) : null;
    return match?.[3];
  }

  static isValid(value: unknown): value is string {
    return typeof value === 'string' && HLC_PATTERN.test(value);
  }

  /** Sabit genişlikli alanlar sayesinde metin karşılaştırması zaman sırasını verir. */
  static compare(a: string, b: string): number {
    if (a < b) return -1;
    if (a > b) return 1;
    return 0;
  }
}
