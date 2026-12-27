import type { CloudKind } from '../services/cloudPost/CloudPostService';
import { ownPart } from './seen';

/**
 * Söyleme kuyruğu (POSTA_VE_BULUT.md 3.8 › Söyleme kuyruğu; 27 Aralık 2026): eşe söylenecek bilgi (geçişli bilgi, gelen kutusu
 * olguları, ulaştı) eş başına tek girdide toplanır, zaman en erkenidir (`due = min(eski, yeni)`): "zamanlayıcı varsa dön" yoktur,
 * iş yutulmaz. Aciliyet tek kuraldan, borçtan gelir. Saat ve kanal (aynı ağ mı, bulut mu) dışarıdan verilir: sınıf düz girdiyle
 * çalışır, zamanlayıcıyı ve gönderimi SyncCoordinator yapar.
 */

/**
 * Acil bilgi bulutta bu kadar toplanıp tek durum mektubunda gider (zincirde birkaç adımın "aldı" bilgisi birkaç saniye arayla
 * gelir; K1). Aynı ağda acil bilgi beklemez (konuşma). Ulaştı bilgisi (eşin kendi değişikliği bu cihaza geldi) bulutta da
 * beklemez (26 Aralık 2026; 46b0c57).
 */
export const SETTLE_MS = 10_000;
/**
 * Acil olmayan bilgi (eşin değişikliğiyle ilgisiz: başkalarının değişiklikleri başka cihazlara ulaştı) bulutta en sık bu
 * aralıkla, son söylenenden sayılır (K2; Drive'ın açık dosya özelliklerinde daha az etkinlik izi). Arada giden güncelleme
 * mektubu bilgiyi zaten taşır. Aynı ağda bir sonraki konuşmanın tablosunda gider.
 */
export const LAZY_MS = 5 * 60_000;
/**
 * Borç: bu cihaz eşin değişikliğini eşin ulaşamadığı bir cihaza götürdü. O cihazın durumu değişince eşe söylemek acildir;
 * borç o cihazın sırası aktarılanı kapsayınca söylenip kapanır, en geç bu sürede düşer. Süreyle ya da eski halle tükenmez.
 */
export const OWED_MS = 24 * 60 * 60_000;

/**
 * Eş başına girdi: zamanı (due), acil mi, ulaştı bilgisi mi (confirm: eşin değişikliği bu cihaza geldi, kısa özet gitmeli) ve
 * onu getiren bulut (via). lazy: aynı ağda tablo konuşan eşe, bir sonraki konuşmayı bekler (eş konuşulmadan ağdan çıkarsa
 * bulut kuralına geçer, drop).
 */
export interface Tell {
  due: number;
  urgent: boolean;
  confirm?: true;
  via?: CloudKind;
  lazy?: true;
}

/** Kuyruğa eklerken eşin durumu: şimdi, aynı ağda tablo konuşuyor mu, bilgi ona en son ne zaman söylendi. */
export interface TellContext {
  now: number;
  nearby: boolean;
  toldAt?: number;
}

export class TellQueue {
  private readonly tells = new Map<string, Tell>();
  /** Borç: eş → bu cihazın onun değişikliğini götürdüğü, onun ulaşamadığı cihazlar, o anki geliş sırası (n) ve anı. */
  private readonly owed = new Map<string, Map<string, { n: number; at: number }>>();

  constructor(private readonly lazyMs: number = LAZY_MS) {}

  /**
   * Kuyruğa ekler (eş başına bir girdi; zaman en erkeni, aciliyet ve ulaştı birleşir). Zaman: ulaştı hemen; aynı ağda tablo
   * konuşan eşe acilse hemen (konuşma), değilse bir sonraki konuşma (lazy); bulutta acilse SETTLE_MS toplanır (en çok lazyMs),
   * değilse son söylenenden lazyMs (en az toplama süresi).
   */
  add(peerId: string, tell: { urgent?: boolean; confirm?: boolean; via?: CloudKind }, context: TellContext): Tell {
    const { now, nearby } = context;
    const settle = Math.min(SETTLE_MS, this.lazyMs);
    const urgent = tell.urgent === true || tell.confirm === true;
    const lazy = !urgent && nearby;
    const due = tell.confirm || (urgent && nearby) ? now : urgent ? now + settle : lazy ? Infinity : Math.max(now + settle, (context.toldAt ?? -Infinity) + this.lazyMs);
    const previous = this.tells.get(peerId);
    const confirm = tell.confirm === true || previous?.confirm === true;
    const via = tell.via ?? previous?.via;
    const next: Tell = {
      due: Math.min(previous?.due ?? Infinity, due),
      urgent: urgent || previous?.urgent === true,
      ...(confirm && { confirm: true as const }),
      ...(via !== undefined && { via }),
      ...(lazy && (previous === undefined || previous.lazy) && { lazy: true as const }),
    };
    this.tells.set(peerId, next);
    return next;
  }

  /** Zamanlayıcının kurulacağı en erken zaman (bir sonraki konuşmayı bekleyenler sayılmaz); yoksa Infinity. */
  nextDue(): number {
    return Math.min(...Array.from(this.tells.values()).map((tell) => (tell.lazy ? Infinity : tell.due)));
  }

  /** Zamanı gelen ilk girdi kuyruktan çıkar (sırayla ateşlemek için); yoksa undefined. */
  takeDue(now: number): [string, Tell] | undefined {
    for (const [peerId, tell] of this.tells) {
      if (tell.lazy || tell.due > now) continue;
      this.tells.delete(peerId);
      return [peerId, tell];
    }
    return undefined;
  }

  /**
   * Gidemeyen bilgi: kuyrukta yenisi yoksa aralık sonra yeniden denenir. Ulaştı bilgisi ve bulutu kalır: iki cihazlı kasada
   * söylenecek iz boştur, girdiyi yalnız ulaştı götürür (düşseydi yeniden deneme hiç gitmezdi).
   */
  retry(peerId: string, now: number, tell?: Tell): void {
    if (this.tells.has(peerId)) return;
    this.tells.set(peerId, {
      due: now + this.lazyMs,
      urgent: false,
      ...(tell?.confirm && { confirm: true as const }),
      ...(tell?.via !== undefined && { via: tell.via }),
    });
  }

  /**
   * Eş konuşulmadan ağdan çıktı: bir sonraki konuşmayı bekleyen girdi, ya da tabloyu hemen bekleyen eş (waiting: acil) bulut
   * kuralına geçer, hemen. Değişiklik olduysa true.
   */
  drop(peerId: string, now: number, waiting: boolean): boolean {
    const tell = this.tells.get(peerId);
    if (!tell?.lazy && !waiting) return false;
    const { lazy: _lazy, ...rest } = tell ?? { urgent: waiting };
    this.tells.set(peerId, { ...rest, due: now, urgent: tell?.urgent ?? waiting });
    return true;
  }

  /**
   * Bilgi eşe söylendi: girdi düşer; ulaştı bilgisi yalnız çerçeveyle (konuşma kısa özeti taşır) düşer, mektubun tablosuyla
   * düşmez (ulaştı durum mektubunun kısa özetiyle gider). Aktarılanı alan cihazların borcu kapanır (knownSeq: cihazın bu
   * cihazdan taşıdığı bilinen sıra).
   */
  told(peerId: string, frame: boolean, now: number, knownSeq: (deviceId: string) => number | undefined): void {
    const tell = this.tells.get(peerId);
    if (tell && (frame || !tell.confirm)) this.tells.delete(peerId);
    const debts = this.owed.get(peerId);
    for (const [deviceId, debt] of Array.from(debts ?? [])) {
      if ((knownSeq(deviceId) ?? -1) >= debt.n || now - debt.at > OWED_MS) debts?.delete(deviceId);
    }
  }

  /** Bu cihaz, `from` cihazının değişikliğini (bu cihazdaki geliş sırası n) onun ulaşamadığı cihazlara götürdü. */
  owe(from: string, to: readonly string[], n: number, now: number): void {
    if (to.length === 0) return;
    let debts = this.owed.get(from);
    if (!debts) this.owed.set(from, (debts = new Map()));
    for (const deviceId of to) debts.set(deviceId, { n, at: now });
  }

  /** Borç açık mı (OWED_MS içinde); süresi dolan düşer. */
  owes(peerId: string, deviceId: string, now: number): boolean {
    const debt = this.owed.get(peerId)?.get(deviceId);
    if (!debt) return false;
    if (now - debt.at <= OWED_MS) return true;
    this.owed.get(peerId)?.delete(deviceId);
    return false;
  }

  /**
   * Eşe söylenecek bilgi değişti: değişen cihazlar son söylenen parçalarla karşılaştırılarak bulunur (before yoksa, uygulama
   * yeniden açıldı: hepsi değişmiş sayılır). Acil: değişen cihazlardan birine borç var, ya da bu cihazın kendi gözlemi (o:)
   * değişti.
   */
  urgentFor(peerId: string, parts: ReadonlyMap<string, string>, before: ReadonlyMap<string, string> | undefined, now: number): boolean {
    const changed = [...new Set([...parts.keys(), ...(before?.keys() ?? [])])].filter((id) => !before || before.get(id) !== parts.get(id));
    return changed.some((id) => this.owes(peerId, id, now) || ownPart(parts.get(id)) !== ownPart(before?.get(id)));
  }

  has(peerId: string): boolean {
    return this.tells.has(peerId);
  }

  get(peerId: string): Tell | undefined {
    return this.tells.get(peerId);
  }

  /** Bekleyen ulaştı bilgisi var mı (testler ve "giden iş bitti" için). */
  confirming(): boolean {
    return Array.from(this.tells.values()).some((tell) => tell.confirm);
  }

  /** Listeden çıkan cihazların girdileri ve borçları. */
  keepOnly(trusted: ReadonlySet<string>): void {
    for (const peerId of Array.from(this.tells.keys())) if (!trusted.has(peerId)) this.tells.delete(peerId);
    for (const [peerId, debts] of Array.from(this.owed)) {
      if (!trusted.has(peerId)) this.owed.delete(peerId);
      else for (const deviceId of Array.from(debts.keys())) if (!trusted.has(deviceId)) debts.delete(deviceId);
    }
  }
}
