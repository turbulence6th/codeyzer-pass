// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { guardLeaving, LEAVE_EXPECT_MS, LEAVE_GRACE_MS, LEAVE_HOLD_MS, LeaveGuard } from '../../app/leaveLock';
import type { AppPlatform } from '../../services/appPlatform';

function saat() {
  let now = Date.UTC(2026, 11, 23, 12);
  return { now: () => now, ilerle: (ms: number) => (now += ms) };
}

/** Elle bitirilen iş: dosya seçici açıkken uygulama arka planda. */
function bekleyen<T>() {
  let bitir!: (value: T) => void;
  const promise = new Promise<T>((resolve) => (bitir = resolve));
  return { promise, bitir };
}

describe('LeaveGuard: uygulamadan çıkınca kilit', () => {
  it('sıradan çıkış kilitler', () => {
    const { now } = saat();
    expect(new LeaveGuard(now).hidden()).toBe(true);
  });

  it('uygulamadan çıkaran iş sürerken (dosya seçici, biyometri, kamera) çıkış kilitlemez, dönüş de kilitlemez', async () => {
    const { now, ilerle } = saat();
    const guard = new LeaveGuard(now);
    const secici = bekleyen<string>();
    const sonuc = guard.during(() => secici.promise);
    expect(guard.hidden()).toBe(false);
    // Kullanıcı dosyayı uzun süre arar: iş sürdükçe dönüş de kilitlemez
    ilerle(LEAVE_GRACE_MS * 3);
    expect(guard.visible()).toBe(false);
    secici.bitir('yedek.json');
    await expect(sonuc).resolves.toBe('yedek.json');
    // İş bitince çıkış yine kilitler
    expect(guard.hidden()).toBe(true);
  });

  it('iş hata verse de biter: sonraki çıkış kilitler', async () => {
    const { now } = saat();
    const guard = new LeaveGuard(now);
    await expect(guard.during(() => Promise.reject(new Error('vazgeçti')))).rejects.toThrow('vazgeçti');
    expect(guard.hidden()).toBe(true);
  });

  it('dışarıda bir şey açıldıysa (sistem ayarı, tarayıcı) hemen ardından gelen çıkış kilitlemez', () => {
    const { now, ilerle } = saat();
    const guard = new LeaveGuard(now);
    guard.expect();
    ilerle(LEAVE_EXPECT_MS);
    expect(guard.hidden()).toBe(false);
  });

  it('beklenen çıkış gecikirse beklenmez: sonradan gelen çıkış kilitler', () => {
    const { now, ilerle } = saat();
    const guard = new LeaveGuard(now);
    guard.expect();
    ilerle(LEAVE_EXPECT_MS + 1);
    expect(guard.hidden()).toBe(true);
  });

  it('beklenen çıkıştan kısa sürede dönülürse açık kalır; uzun kalınırsa dönüşte kilitler', () => {
    const { now, ilerle } = saat();
    const guard = new LeaveGuard(now);
    guard.expect();
    expect(guard.hidden()).toBe(false);
    ilerle(LEAVE_GRACE_MS);
    expect(guard.visible()).toBe(false);

    guard.expect();
    expect(guard.hidden()).toBe(false);
    ilerle(LEAVE_GRACE_MS + 1);
    expect(guard.visible()).toBe(true);
  });

  it('dönüşten sonra beklenti biter: bir sonraki çıkış kilitler', () => {
    const { now, ilerle } = saat();
    const guard = new LeaveGuard(now);
    guard.expect();
    expect(guard.hidden()).toBe(false);
    ilerle(1_000);
    expect(guard.visible()).toBe(false);
    expect(guard.hidden()).toBe(true);
  });

  it('uzun süren iş (dosya seçici, Google girişi) dışarıdayken biterse dönüş hemen kilitlemez: süre işin bitişinden sayılır', async () => {
    const { now, ilerle } = saat();
    const guard = new LeaveGuard(now);
    const secici = bekleyen<void>();
    const sonuc = guard.during(() => secici.promise);
    expect(guard.hidden()).toBe(false);
    ilerle(LEAVE_GRACE_MS * 2);
    // Sonuç uygulama öne gelmeden hemen önce döner (Android'de etkinliğin sonucu)
    secici.bitir();
    await sonuc;
    expect(guard.visible()).toBe(false);
  });

  it('iş bittikten sonra dışarıda uzun kalınırsa dönüşte kilitler', async () => {
    const { now, ilerle } = saat();
    const guard = new LeaveGuard(now);
    const giris = bekleyen<void>();
    const sonuc = guard.during(() => giris.promise);
    expect(guard.hidden()).toBe(false);
    ilerle(LEAVE_GRACE_MS);
    // Masaüstünde Google girişi süresi dolunca biter (kullanıcı tarayıcıyı bıraktı)
    giris.bitir();
    await sonuc;
    ilerle(LEAVE_GRACE_MS + 1);
    expect(guard.visible()).toBe(true);
  });

  it('dışarıda kalış süreyi aşınca dönüşü beklemeden kilitlenmeli (overdue); iş sürerken ve öndeyken aşmaz', async () => {
    const { now, ilerle } = saat();
    const guard = new LeaveGuard(now);
    expect(guard.overdue()).toBe(false);
    guard.expect();
    expect(guard.hidden()).toBe(false);
    ilerle(LEAVE_GRACE_MS);
    expect(guard.overdue()).toBe(false);
    ilerle(1);
    expect(guard.overdue()).toBe(true);
    guard.visible();
    expect(guard.overdue()).toBe(false);

    const is = bekleyen<void>();
    const sonuc = guard.during(() => is.promise);
    expect(guard.hidden()).toBe(false);
    ilerle(LEAVE_GRACE_MS * 3);
    expect(guard.overdue()).toBe(false);
    is.bitir();
    await sonuc;
    expect(guard.overdue()).toBe(false);
    ilerle(LEAVE_GRACE_MS + 1);
    expect(guard.overdue()).toBe(true);
  });

  it('iş sürerken bekçi meşgul; bitince bitiş anı hareketsizlik sayacına etkinlik sayılır', async () => {
    const { now, ilerle } = saat();
    const guard = new LeaveGuard(now);
    expect(guard.busy()).toBe(false);
    expect(guard.lastFlowEnd()).toBeUndefined();
    const is = bekleyen<void>();
    const sonuc = guard.during(() => is.promise);
    expect(guard.busy()).toBe(true);
    ilerle(60_000);
    is.bitir();
    await sonuc;
    expect(guard.busy()).toBe(false);
    expect(guard.lastFlowEnd()).toBe(now());
  });

  it('iş sınırsız muaf tutmaz: LEAVE_HOLD_MS\'yi geçen iş sürerken dışarıda kalış kilitler, sonradan bitişi etkinlik sayılmaz', async () => {
    const { now, ilerle } = saat();
    const guard = new LeaveGuard(now);
    // Telefonda yedek için dosya seçici açıldı, kullanıcı ana ekrana çıkıp gitti
    const secici = bekleyen<void>();
    const sonuc = guard.during(() => secici.promise);
    expect(guard.hidden()).toBe(false);
    ilerle(LEAVE_HOLD_MS);
    expect(guard.busy()).toBe(true);
    expect(guard.overdue()).toBe(false);
    ilerle(1);
    // Sınır aşıldı: iş artık hareketsizliği durdurmaz, dışarıda kalış sayılır
    expect(guard.busy()).toBe(false);
    expect(guard.overdue()).toBe(true);
    ilerle(3 * 60 * 60_000);
    // Saatler sonra biri dönüp seçiciyi kapatıyor: bitiş etkinlik ve kalışın başı sayılmaz, dönüş kilitler
    const once = guard.lastFlowEnd();
    secici.bitir();
    await sonuc;
    expect(guard.lastFlowEnd()).toBe(once);
    expect(guard.visible()).toBe(true);
  });

  it('sınırı aşmış iş sürerken gelen çıkış kilitler', async () => {
    const { now, ilerle } = saat();
    const guard = new LeaveGuard(now);
    const secici = bekleyen<void>();
    void guard.during(() => secici.promise);
    ilerle(LEAVE_HOLD_MS + 1);
    expect(guard.hidden()).toBe(true);
    secici.bitir();
  });

  it('sınırın içindeki uzun iş (6 dk dosya seçimi) muaf kalır: ne çıkış ne dönüş kilitler', async () => {
    const { now, ilerle } = saat();
    const guard = new LeaveGuard(now);
    const secici = bekleyen<void>();
    const sonuc = guard.during(() => secici.promise);
    ilerle(6 * 60_000);
    expect(guard.busy()).toBe(true);
    expect(guard.overdue()).toBe(false);
    expect(guard.hidden()).toBe(false);
    expect(guard.visible()).toBe(false);
    secici.bitir();
    await sonuc;
    expect(guard.lastFlowEnd()).toBe(now());
  });

  it('çıkmadan dönüş (sayfa yeniden görünür sayıldı) kilitlemez', () => {
    const { now } = saat();
    expect(new LeaveGuard(now).visible()).toBe(false);
  });
});

describe('guardLeaving: uygulamadan çıkaran platform işleri', () => {
  function platform(secici: Promise<unknown>) {
    const cagrilar: string[] = [];
    class Dosyalar {
      private readonly ad = 'dosyalar';
      isSupported() {
        return this.ad === 'dosyalar';
      }
      save() {
        cagrilar.push('save');
        return secici as Promise<boolean>;
      }
      open() {
        cagrilar.push('open');
        return secici as Promise<null>;
      }
    }
    const fake = {
      secrets: { load: () => secici, openUnlockSetup: async () => void cagrilar.push('unlockSetup'), save: async () => undefined },
      files: new Dosyalar(),
      qrScanner: { usesPreview: false, scan: () => secici },
      permissions: { kinds: [], pages: [], request: () => secici, openSettings: async () => void cagrilar.push('settings') },
      autofill: { supported: true, requestEnable: () => secici, openSettings: async () => void cagrilar.push('autofill'), openBrowserSettings: async () => undefined },
      drive: { connect: () => secici },
      review: { isSupported: () => true, request: () => secici, version: async () => '4.1.0' },
      updates: { state: async () => ({ supported: true, currentVersion: '4.0.6', status: null, store: true }), download: async () => void cagrilar.push('download') },
    };
    return { fake: fake as unknown as AppPlatform, cagrilar };
  }

  it('dosya seçici, biyometri, kamera, Google girişi ve mağazanın değerlendirme penceresi sürerken çıkış kilitlemez', async () => {
    const { now } = saat();
    const calls: Array<(p: AppPlatform) => Promise<unknown>> = [
      (p) => p.files.save({ name: 'a', mimeType: 'x', text: '' }),
      (p) => p.files.open({ extensions: [], mimeTypes: [] }),
      (p) => p.secrets.load('k', 'neden'),
      (p) => p.qrScanner.scan({ signal: new AbortController().signal }),
      (p) => p.drive.connect(),
      // AppGallery'nin yorum penceresi ayrı bir uygulamadır; Play'inki ayrı bir ekran (ANDROID_UYGULAMASI.md 14.6)
      (p) => p.review.request(),
    ];
    for (const call of calls) {
      const guard = new LeaveGuard(now);
      const is = bekleyen<unknown>();
      const { fake } = platform(is.promise);
      const sarili = guardLeaving(fake, guard);
      const sonuc = call(sarili);
      expect(guard.hidden()).toBe(false);
      is.bitir(true);
      await sonuc;
      expect(guard.hidden()).toBe(true);
    }
  });

  it('sistem ayarını açmak ardından gelen çıkışı bekletir', async () => {
    const { now } = saat();
    const calls: Array<(p: AppPlatform) => Promise<unknown>> = [
      (p) => p.permissions.openSettings('app'),
      (p) => p.autofill.openSettings(),
      (p) => p.autofill.openBrowserSettings('com.android.chrome'),
      (p) => p.secrets.openUnlockSetup(),
      // Otomatik doldurmayı açtırmak: iOS 18'de sistem penceresi, daha eskide ayarlar
      (p) => p.autofill.requestEnable(),
      // İzin satırı: yerel katman ayar sayfasını (Android pil sayfası, iPhone Ayarlar) açar ve hemen döner, uygulama
      // arka plana çağrı bittikten sonra geçer
      (p) => p.permissions.request('backgroundRefresh'),
      // Telefonda "Güncelle" mağazayı açar ve hemen döner
      (p) => p.updates.download(),
    ];
    for (const call of calls) {
      const guard = new LeaveGuard(now);
      await call(guardLeaving(platform(Promise.resolve()).fake, guard));
      expect(guard.hidden()).toBe(false);
    }
  });

  it('çağrı sürerken çıkılıp dönüldüyse çağrının bitişi yeni bir beklenti açmaz: sonraki çıkış kilitler', async () => {
    const { now } = saat();
    const guard = new LeaveGuard(now);
    const is = bekleyen<void>();
    const { fake } = platform(Promise.resolve());
    const ayar = guardLeaving({ ...fake, permissions: { ...fake.permissions, openSettings: () => is.promise } } as AppPlatform, guard).permissions.openSettings('app');
    // Ayar sayfası açıldı (çıkış beklenen), kullanıcı döndü; yerel katman çağrıyı ancak dönüşte bitiriyor
    expect(guard.hidden()).toBe(false);
    expect(guard.visible()).toBe(false);
    is.bitir();
    await ayar;
    expect(guard.hidden()).toBe(true);
  });

  it('izin penceresi (kamera) sürerken de çıkış kilitlemez', async () => {
    const { now } = saat();
    const guard = new LeaveGuard(now);
    const is = bekleyen<unknown>();
    const sonuc = guardLeaving(platform(is.promise).fake, guard).permissions.request('camera');
    expect(guard.hidden()).toBe(false);
    is.bitir({ state: 'granted' });
    await sonuc;
  });

  it('masaüstünde indirme uygulamadan çıkarmaz: ardından gelen çıkış kilitler', async () => {
    const { now } = saat();
    const guard = new LeaveGuard(now);
    const { fake } = platform(Promise.resolve());
    const masaustu = { ...fake, updates: { ...fake.updates, state: async () => ({ supported: true, currentVersion: '4.0.6', status: null }) } } as AppPlatform;
    await guardLeaving(masaustu, guard).updates.download();
    expect(guard.hidden()).toBe(true);
  });

  it('sarılan servisin diğer üyeleri olduğu gibi çalışır (sınıf yöntemleri kendi nesnesinde)', async () => {
    const { now } = saat();
    const { fake, cagrilar } = platform(Promise.resolve(true));
    const sarili = guardLeaving(fake, new LeaveGuard(now));
    expect(sarili.files.isSupported()).toBe(true);
    expect(sarili.qrScanner.usesPreview).toBe(false);
    await sarili.files.save({ name: 'a', mimeType: 'x', text: '' });
    expect(cagrilar).toEqual(['save']);
    // Arka planda okunan sırlar ve yazma sarılmaz
    expect(sarili.secrets.save).toBeTypeOf('function');
  });
});
