import type { AppPlatform } from '../services/appPlatform';

/**
 * Otomatik kilit "Uygulamadan çıkınca" (AppSettings.lockOnLeave; KASA_VE_ANAHTARLAR.md 3.2, ARAYUZ_KURALLARI.md 5.4):
 * telefonda uygulama arka plana geçince, masaüstünde pencere küçültülünce ya da gizlenince kasa kilitlenir
 * (LockSignalService.onLeave). Bazı işler kullanıcıyı uygulamadan çıkarır ama kasanın açık kalması beklenir: sistemin dosya
 * seçicisi (yedek, tarayıcıdan aktarma), kimlik doğrulama (Face ID, cihaz parolası), QR kamerası, sistemin izin penceresi,
 * Google girişi, mağazanın değerlendirme penceresi; sistem ayarı, tarayıcıda açılan bağlantı ya da e-posta. Bunlar kilitlemez:
 *
 *  · during: sonucu beklenen iş (dosya seçici, doğrulama, kamera) sürerken çıkış ve dönüş kilitlemez. İş dışarıdayken
 *    biterse (sonuç uygulama öne gelmeden döner) dışarıda kalış süresi işin bitişinden sayılır: 6 dakika süren dosya seçimi
 *    dönüşte kilitlemez, işin bitişinden sonra LEAVE_GRACE_MS'den uzun dışarıda kalınırsa kilitler. Muafiyet en çok
 *    LEAVE_HOLD_MS sürer: açık bırakılan seçici kasayı saatlerce açık tutmaz; sınırı aşan iş sürerken hareketsizlik ve
 *    dışarıda kalış sayılır, sonradan bitişi etkinlik sayılmaz.
 *  · expect: dışarıda bir şey açıldı, sonucu beklenmez (sistem ayarı, bağlantı): LEAVE_EXPECT_MS içinde gelen çıkış
 *    kilitlemez; kullanıcı LEAVE_GRACE_MS'den uzun dışarıda kalırsa kilitlenir (overdue: hareketsizlik sayacının
 *    turunda, uygulama arka plandayken de; dönüşte visible).
 *
 * Yerel katmanı ayar sayfasını açıp hemen dönen işler (izin satırı, otomatik doldurmayı açtırmak, mağaza) during ve expect
 * ile birlikte sarılır: uygulama arka plana çağrı bittikten sonra geçer.
 *
 * Platformun bu işleri guardLeaving ile sarılır (src/index.tsx), arayüzdeki bağlantılar ve dosya kutuları tıklanınca expect
 * çağırır (src/ui/leaveClick.ts). Karar saf: testi src/__tests__/app/leaveLock.test.ts.
 */
export const LEAVE_EXPECT_MS = 10_000;
export const LEAVE_GRACE_MS = 5 * 60_000;
/**
 * Uygulamadan çıkaran işin muafiyetinin sınırı. Belgelenen en uzun meşru iş 6 dakikalık dosya seçimi ve masaüstünde en çok
 * 5 dakika bekleyen Google girişidir; 15 dakika (LEAVE_GRACE_MS'nin üç katı) onları rahatça kapsar, açık bırakılıp gidilen
 * seçicide kasanın açık kalışını sınırlar (sonra en geç hareketsizlik süresiyle kilitlenir).
 */
export const LEAVE_HOLD_MS = 15 * 60_000;

export class LeaveGuard {
  /** Süren işlerin başlangıç anları. */
  private readonly holds = new Set<{ start: number }>();
  private expectedUntil = -Infinity;
  /** Kilitlemeyen çıkışın (ya da dışarıdayken biten işin) zamanı; dışarıda kalış ona göre ölçülür. */
  private excusedSince?: number;
  /** Uygulamadan çıkaran son işin bitişi: hareketsizlik sayacı onu etkinlik sayar (VaultApp.checkIdle). */
  private flowEnd?: number;
  /** Arka plana geçişlerin sayısı: dışarıda bir şey açan çağrı sürerken çıkılıp çıkılmadığını söyler (expecting). */
  private leaves = 0;

  constructor(private readonly now: () => number = Date.now) {}

  /** Uygulamadan çıkaran, sonucu beklenen iş: sürerken çıkış ve dönüş kilitlemez. */
  async during<T>(work: () => Promise<T>): Promise<T> {
    const hold = { start: this.now() };
    this.holds.add(hold);
    try {
      return await work();
    } finally {
      this.holds.delete(hold);
      const now = this.now();
      // Sınırı aşan işin bitişi etkinlik değildir: saatler sonra kapanan seçici kasayı açık tutmaz
      if (now - hold.start <= LEAVE_HOLD_MS) {
        this.flowEnd = now;
        // Dışarıdayken biten iş: kalış süresi buradan sayılır
        if (!this.holding() && this.excusedSince !== undefined) this.excusedSince = now;
      }
    }
  }

  /** Dışarıda bir şey açılıyor (sistem ayarı, bağlantı): hemen ardından gelen çıkış beklenir. */
  expect(): void {
    this.expectedUntil = this.now() + LEAVE_EXPECT_MS;
  }

  /**
   * Dışarıda bir şey açan çağrı (sistem ayarı, mağaza): çıkış çağrı sürerken ya da hemen ardından beklenir. Yerel katman
   * sayfayı çağrı bittikten sonra açabilir (iPhone, Android): beklenti bitişte yenilenir; çağrı sürerken çıkılmışsa
   * yenilenmez (beklenen çıkış oldu; dönüşten sonra biten çağrı yeni bir muafiyet açmasın).
   */
  async expecting<T>(work: () => Promise<T>): Promise<T> {
    const leaves = this.leaves;
    this.expect();
    try {
      return await work();
    } finally {
      if (this.leaves === leaves) this.expect();
    }
  }

  /** Uygulama arka plana geçti; true: kilitlenmeli. */
  hidden(): boolean {
    this.leaves++;
    const now = this.now();
    if (!this.holding() && now > this.expectedUntil) return true;
    this.excusedSince ??= now;
    return false;
  }

  /** Uygulama öne geldi; true: beklenen çıkış uzun sürdü, kilitlenmeli. */
  visible(): boolean {
    const late = this.overdue();
    this.excusedSince = undefined;
    this.expectedUntil = -Infinity;
    return late;
  }

  /** Kilitlemeyen çıkıştan beri LEAVE_GRACE_MS'den uzun dışarıda kalındı mı (iş sürerken, sınırına dek, kalınmamış sayılır). */
  overdue(): boolean {
    const since = this.excusedSince;
    if (since === undefined || this.holding()) return false;
    return this.now() - since > LEAVE_GRACE_MS;
  }

  /** Uygulamadan çıkaran iş sürüyor mu: sürerken (LEAVE_HOLD_MS'ye dek) hareketsizlik sayılmaz. */
  busy(): boolean {
    return this.holding();
  }

  /** Sınırını (LEAVE_HOLD_MS) aşmamış süren bir iş var mı. */
  private holding(): boolean {
    const now = this.now();
    for (const { start } of this.holds) if (now - start <= LEAVE_HOLD_MS) return true;
    return false;
  }

  /** Uygulamadan çıkaran son işin bittiği an; hiç olmadıysa yok. */
  lastFlowEnd(): number | undefined {
    return this.flowEnd;
  }
}

/**
 * Platformun uygulamadan çıkaran işlerini sarar: VaultApp ve arayüz aynı sarılmış platformu kullanır. Servisin diğer üyeleri
 * olduğu gibi kalır (sınıf yöntemleri kendi nesnesinde çalışır).
 */
export function guardLeaving<
  P extends Pick<AppPlatform, 'secrets' | 'files' | 'qrScanner' | 'permissions' | 'autofill' | 'drive' | 'updates' | 'review'>,
>(
  platform: P,
  guard: LeaveGuard
): P {
  const during =
    <A extends unknown[], R>(call: (...args: A) => Promise<R>) =>
    (...args: A) =>
      guard.during(() => call(...args));
  const expecting =
    <A extends unknown[], R>(call: (...args: A) => Promise<R>) =>
    (...args: A) =>
      guard.expecting(() => call(...args));
  const { secrets, files, qrScanner, permissions, autofill, drive, updates, review } = platform;
  const download = updates.download.bind(updates);
  return {
    ...platform,
    // Kasa açıkken kimliği yeniden doğrulamak (yedek, yeni cihaz, cihaz çıkarmak): Face ID ya da cihaz parolası
    secrets: wrap(secrets, { load: during(secrets.load.bind(secrets)), openUnlockSetup: expecting(secrets.openUnlockSetup.bind(secrets)) }),
    // Sistemin kaydetme ve açma pencereleri (Android'de ayrı ekran, iPhone'da paylaşım sayfası)
    files: wrap(files, { save: during(files.save.bind(files)), open: during(files.open.bind(files)) }),
    // Platformun kendi tarama ekranı (telefon kamerası)
    qrScanner: wrap(qrScanner, { scan: during(qrScanner.scan.bind(qrScanner)) }),
    // İzin satırı: iPhone'da sistemin izin penceresi (sonucu beklenir), Android'de ve iPhone'un reddedilmiş izninde ayar
    // sayfası (yerel katman açıp hemen döner)
    permissions: wrap(permissions, {
      request: during(expecting(permissions.request.bind(permissions))),
      openSettings: expecting(permissions.openSettings.bind(permissions)),
    }),
    autofill: wrap(autofill, {
      requestEnable: during(expecting(autofill.requestEnable.bind(autofill))),
      openSettings: expecting(autofill.openSettings.bind(autofill)),
      openBrowserSettings: expecting(autofill.openBrowserSettings.bind(autofill)),
    }),
    // Google'ın hesap ve izin ekranı
    drive: wrap(drive, { connect: during(drive.connect.bind(drive)) }),
    // Mağazanın değerlendirme penceresi: AppGallery'ninki ayrı bir uygulama, Play'inki ayrı bir ekran (yerel katman pencere
    // kapanınca döner; reviewPrompt.ts)
    review: wrap(review, { request: during(review.request.bind(review)) }),
    // Telefonda "Güncelle" mağazayı açar (yerel katman hemen döner); masaüstü kendisi indirir, uygulamadan çıkmaz
    updates: wrap(updates, { download: async () => ((await updates.state()).store ? expecting(download)() : download()) }),
  };
}

function wrap<T extends object>(target: T, overrides: Partial<T>): T {
  return new Proxy(target, {
    get(object, property) {
      if (Object.prototype.hasOwnProperty.call(overrides, property)) return overrides[property as keyof T];
      const value: unknown = Reflect.get(object, property, object);
      return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(object) : value;
    },
  });
}
