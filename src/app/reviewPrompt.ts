import type { ReviewService } from '../services/review/ReviewService';

/**
 * Mağaza değerlendirmesi (ARAYUZ_KURALLARI.md 5.19, IOS_UYGULAMASI.md 8.6, ANDROID_UYGULAMASI.md 14.6; kullanıcının isteği,
 * 25 Aralık 2026: "tam kullanıcının memnun olduğu anda mağaza değerlendirmesi isteyebilir miyiz?"). Telefon mağazanın kendi
 * penceresini (App Store, Google Play, AppGallery) yalnız kullanıcının bir işi iyi bittiği anda ve seyrek ister. Kendi
 * sorumuz ("Uygulamayı beğendin mi?"), düğmemiz ve ödülümüz yoktur: Apple (5.6.1) ve Google buna izin vermez, pencereyi
 * mağaza kotasına göre gösterir ya da göstermez. Sayaçlar cihaza özel ayardadır (AppSettings.review), eşitlenmez, bir yere
 * gönderilmez.
 */

/** Mutlu anlar: kullanıcının bir işi bitti ve uygulama işini gördü. */
export type ReviewMoment =
  /** Formdan kaydedilen kayıt (yeni ya da düzenlenen); eklentinin ve otomatik doldurmanın güncellemesi sayılmaz. */
  | 'recordSaved'
  /** Tarayıcıdan parola ya da Google Authenticator'dan doğrulama kodu aktarıldı (en az bir kayıt yazıldı). */
  | 'importDone'
  /** Kasaya katılan yeni cihaz tanındı ("Tamam"): ikinci cihaz bağlandı, eşleştirme ekranı kapandı. */
  | 'deviceAdded';

/** Cihaza özel sayaçlar (AppSettings.review). */
export interface ReviewHistory {
  /** Sayacın başladığı an (ms): bu cihazda kasanın ilk açıldığı gün; önceki sürümden gelende güncellemeden sonraki ilk açılış. */
  since: number;
  /** Kasanın açıldığı ayrı takvim günlerinin sayısı (yerel saatle). */
  days: number;
  /** Sayılan son gün (yyyymmdd, yerel saat). */
  lastDay: number;
  /** Son isteğin zamanı ve o anki uygulama sürümü: mağaza penceresi istendi (gösterilip gösterilmediği bilinmez). */
  askedAt?: number;
  askedVersion?: string;
}

/**
 * Eşikler. Kurulumdan en az 7 gün ve 5 ayrı kullanım günü: kullanıcı uygulamayı denemiş, kasası dolmuş, alışmış olsun
 * (kurulum ve aktarma çoğunlukla ilk günlerdedir, o zaman sorulmaz). Sürüm başına bir istek ve iki istek arası 120 gün:
 * yılda en çok üç (Apple yılda üç gösterim sınırını kendisi de koyar; Google'ın kotası belirsizdir). Bir iş düştükten sonra
 * 10 dakika sorulmaz. Mutlu andan 1,5 sn sonra istenir: kaydetme penceresi kapanıp liste görünsün, o arada ekran değişirse
 * (kilit, yeni pencere) istenmez.
 */
export const REVIEW_RULES = {
  minAgeDays: 7,
  minActiveDays: 5,
  minGapDays: 120,
  quietAfterFailureMs: 10 * 60 * 1000,
  delayMs: 1500,
} as const;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Yerel takvim günü (yyyymmdd): sıralanabilir, saat dilimi değişse de gün başına bir kez sayılır. */
export function dayNumber(now: number): number {
  const date = new Date(now);
  return date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();
}

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** Ayardan okunan geçmiş; önceki sürümün ayarında yok, bozuksa yok sayılır (sayaç yeniden başlar: en çok geç sorulur). */
export function normalizeReviewHistory(raw: unknown): ReviewHistory | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const value = raw as Partial<ReviewHistory>;
  if (!finite(value.since) || value.since <= 0 || !finite(value.days) || value.days < 0 || !finite(value.lastDay)) return undefined;
  return {
    since: value.since,
    days: Math.floor(value.days),
    lastDay: value.lastDay,
    ...(finite(value.askedAt) && value.askedAt > 0 && { askedAt: value.askedAt }),
    ...(typeof value.askedVersion === 'string' && value.askedVersion.length <= 32 && { askedVersion: value.askedVersion }),
  };
}

/**
 * Kasa açıldı: bugün sayılmadıysa bir kullanım günü eklenir. Değişiklik yoksa undefined (diske yazılmaz). Saat geri gidince
 * (son sayılan günden önceki gün) sayılmaz.
 */
export function countActiveDay(history: ReviewHistory | undefined, now: number): ReviewHistory | undefined {
  const today = dayNumber(now);
  if (!history) return { since: now, days: 1, lastDay: today };
  if (today <= history.lastDay) return undefined;
  return { ...history, days: history.days + 1, lastDay: today };
}

/** O anki ekran: kullanıcıyı başka bir işin ortasında yakalamamak için. */
export interface ReviewCalm {
  /** Kasa açık (kurulum, eşleştirmeyle katılma, kilit ekranı ve kilit açma penceresi değil). */
  unlocked: boolean;
  /** Bir iş sürüyor (yükleme çizgisi). */
  busy: boolean;
  /** Ekranda kullanıcıdan cevap bekleyen ya da bir sorunu anlatan bir şey var (eşleştirme, onay, uyarı). */
  interrupted: boolean;
  /** Son düşen işin zamanı (yalnız bellekte). */
  lastFailureAt?: number;
}

/** calmOf'un okuduğu durum alanları (AppState'in parçası). */
export interface ReviewScreen {
  phase: string;
  busy: number;
  pairing?: unknown;
  newDevices: readonly unknown[];
  savedLoginQuestions: readonly unknown[];
  extensionApproval?: unknown;
  keysLost?: string;
  selfRemoved: boolean;
  leaving: boolean;
  conflicts: readonly unknown[];
  unreadable: readonly unknown[];
}

/**
 * Durumdan sakin an. Eşleştirme ekranı bitmiş olsa da (done, failed) açıkken araya girer; yeni cihaz bildirimi, otomatik
 * doldurmanın kaydetme sorusu, tarayıcı onayı, kaybolan anahtarlar, kasadan çıkarılma ve ayrılış da. Ezilen değişiklik
 * (çakışma) ve okunamayan kayıt uyarısı ekrandayken de sorulmaz: kullanıcı bir sorunla uğraşıyor olabilir. VaultApp yalnız
 * kendi durumunu bilir: arayüzün kendi pencereleri (aktarmanın sonuç ekranı, onay, ayrıntı penceresi) ve sayfanın görünmesi
 * uiCalm'la gelir (VaultApp'in isCalm seçeneği; arayüz verir).
 */
export function calmOf(screen: ReviewScreen, uiCalm = true): ReviewCalm {
  const interrupted =
    !uiCalm ||
    screen.pairing !== undefined ||
    screen.newDevices.length > 0 ||
    screen.savedLoginQuestions.length > 0 ||
    screen.extensionApproval !== undefined ||
    screen.keysLost !== undefined ||
    screen.selfRemoved ||
    screen.leaving ||
    screen.conflicts.length > 0 ||
    screen.unreadable.length > 0;
  return { unlocked: screen.phase === 'unlocked', busy: screen.busy > 0, interrupted };
}

export type ReviewVerdict =
  | 'ask'
  | 'not-calm'
  | 'after-failure'
  | 'no-history'
  | 'no-version'
  | 'too-new'
  | 'too-little-use'
  | 'asked-this-version'
  | 'asked-recently';

/** Şimdi istenir mi; nedeniyle (testler ve günlük için). */
export function reviewVerdict(history: ReviewHistory | undefined, calm: ReviewCalm, appVersion: string, now: number): ReviewVerdict {
  if (!calm.unlocked || calm.busy || calm.interrupted) return 'not-calm';
  if (calm.lastFailureAt !== undefined && now - calm.lastFailureAt < REVIEW_RULES.quietAfterFailureMs) return 'after-failure';
  if (!history) return 'no-history';
  if (!appVersion) return 'no-version';
  if (history.since > now || now - history.since < REVIEW_RULES.minAgeDays * DAY_MS) return 'too-new';
  if (history.days < REVIEW_RULES.minActiveDays) return 'too-little-use';
  if (history.askedVersion === appVersion) return 'asked-this-version';
  if (history.askedAt !== undefined && (history.askedAt > now || now - history.askedAt < REVIEW_RULES.minGapDays * DAY_MS)) return 'asked-recently';
  return 'ask';
}

export interface ReviewPrompterDeps {
  service: Pick<ReviewService, 'request' | 'version'>;
  now(): number;
  /** Cihazın ayarındaki geçmiş. */
  history(): ReviewHistory | undefined;
  save(history: ReviewHistory): Promise<void>;
  /** O anki ekran (VaultApp'in durumundan ve arayüzün isCalm'ından, calmOf); istek anında yeniden okunur. */
  calm(): Omit<ReviewCalm, 'lastFailureAt'>;
  /** Bekletme (varsayılan setTimeout); testler elle çalıştırır. */
  later?(run: () => void, ms: number): void;
  delayMs?: number;
}

/**
 * VaultApp'in mağaza değerlendirmesi: kilit açılışında kullanım gününü sayar (active), düşen işi bellekte not eder (failed),
 * mutlu anda (happy) kısa bir beklemeden sonra kararı o anki ekranla yeniden verip mağazanın penceresini ister. İstek
 * mağazaya gittiyse sürümle kaydedilir; gidemediyse (elle kurulan Android) sorulmuş sayılmaz. Hiçbir hata kullanıcıya
 * gösterilmez.
 */
export class ReviewPrompter {
  private lastFailureAt?: number;
  private pending = false;
  /** Mağazadan istek sürüyor: cancel onu bırakamaz, bitene kadar yeni istek başlamaz. */
  private asking = false;
  /** Bekleyen isteğin sırası: cancel ya da yeni istek eskisini geçersiz kılar. */
  private ticket = 0;
  private appVersion?: Promise<string>;

  constructor(private readonly deps: ReviewPrompterDeps) {}

  async active(): Promise<void> {
    const next = countActiveDay(this.deps.history(), this.deps.now());
    if (next) await this.deps.save(next).catch((error) => console.warn('Kullanım günü yazılamadı', error));
  }

  failed(): void {
    this.lastFailureAt = this.deps.now();
  }

  /** Mutlu an; an türü bugün kararı değiştirmez, çağrıldığı yeri belgeler. */
  happy(moment: ReviewMoment): void {
    if (this.pending) return;
    this.pending = true;
    const ticket = ++this.ticket;
    const later = this.deps.later ?? ((run: () => void, ms: number) => void setTimeout(run, ms));
    later(() => {
      if (ticket !== this.ticket) return;
      this.asking = true;
      void this.ask(moment).finally(() => {
        this.asking = false;
        if (ticket === this.ticket) this.pending = false;
      });
    }, this.deps.delayMs ?? REVIEW_RULES.delayMs);
  }

  /**
   * Bekleyen istek bırakılır: kullanıcı beklerken yeni bir işe başladı (kopyaladı). Sonraki mutlu an yeniden bekler. Başlamış
   * istek bırakılmaz (mağazanın penceresi zaten istendi): bitene kadar ikinci istek başlamaz.
   */
  cancel(): void {
    if (this.asking) return;
    this.ticket++;
    this.pending = false;
  }

  private async ask(_moment: ReviewMoment): Promise<void> {
    try {
      const version = await (this.appVersion ??= this.deps.service.version().catch(() => ''));
      const now = this.deps.now();
      const calm = { ...this.deps.calm(), ...(this.lastFailureAt !== undefined && { lastFailureAt: this.lastFailureAt }) };
      const history = this.deps.history();
      if (reviewVerdict(history, calm, version, now) !== 'ask' || !history) return;
      if (!(await this.deps.service.request())) return;
      await this.deps.save({ ...(this.deps.history() ?? history), askedAt: now, askedVersion: version });
    } catch (error) {
      console.warn('Mağaza değerlendirmesi istenemedi', error);
    }
  }
}
