// @vitest-environment node
/**
 * Mağaza değerlendirmesinin VaultApp'e bağlanışı (ARAYUZ_KURALLARI.md 5.19; karar src/app/reviewPrompt.ts): kilit açılışı
 * kullanım gününü cihazın ayarına yazar; formdan kaydedilen kayıt, içe aktarma ve yeni cihazın tanınması mutlu andır.
 * Değerlendirme penceresi olmayan platformda (masaüstü, eklenti, web) hiçbir şey sayılmaz, istenmez.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { VaultApp } from '../../app/VaultApp';
import { dayNumber } from '../../app/reviewPrompt';
import { createExtensionGateway } from '../../app/extensionGateway';
import type { ChromeEntry } from '../../app/chromeImport';
import { kayit, NetworkHub, testPlatform, waitFor } from './appTestHelpers';

const DAY = 24 * 60 * 60 * 1000;
const now = new Date(2026, 11, 25, 12).getTime();

const acik: VaultApp[] = [];
afterEach(() => {
  acik.splice(0).forEach((app) => app.lock());
});

const ayarlar = (test: ReturnType<typeof testPlatform>) => JSON.parse(test.storage.items.get('test.ayarlar') ?? '{}');

async function kasa(options: { review?: boolean; history?: unknown; isCalm?: () => boolean; delayMs?: number } = {}) {
  const test = testPlatform({ review: options.review ?? true });
  if (options.history) test.storage.items.set('test.ayarlar', JSON.stringify({ review: options.history }));
  const app = new VaultApp(test.platform, {
    now: () => now,
    reviewDelayMs: options.delayMs ?? 0,
    ...(options.isCalm && { isCalm: options.isCalm }),
  });
  acik.push(app);
  await app.start();
  await app.createVault('Telefon');
  return { ...test, app };
}

/** Bir ay önce kurulmuş, altı gün kullanılmış, hiç sorulmamış cihaz. */
const uygun = { since: now - 30 * DAY, days: 6, lastDay: dayNumber(now - DAY) };

const bekle = () => new Promise((resolve) => setTimeout(resolve, 20));

describe('mağaza değerlendirmesi (VaultApp)', () => {
  it('kasa açılınca kullanım günü cihazın ayarına yazılır', async () => {
    const test = await kasa();
    await waitFor(() => ayarlar(test).review?.days === 1);
    expect(test.app.getState().settings.review).toEqual({ since: now, days: 1, lastDay: dayNumber(now) });
  });

  it('yeni kurulumda kayıt kaydetmek istemez', async () => {
    const test = await kasa();
    await test.app.saveRecord(kayit('GitHub', 'deniz', 'p'));
    await bekle();
    expect(test.review!.requests).toBe(0);
  });

  it('uygun cihazda formdan kaydedilen kayıt mağazanın penceresini ister, sürümle kaydedilir', async () => {
    const test = await kasa({ history: uygun });
    await test.app.saveRecord(kayit('GitHub', 'deniz', 'p'));
    await waitFor(() => test.review!.requests === 1);
    await waitFor(() => ayarlar(test).review?.askedVersion === '4.1.0');
    expect(ayarlar(test).review).toMatchObject({ askedAt: now, days: 7 });

    await test.app.saveRecord(kayit('GitLab', 'deniz', 'p'));
    await bekle();
    expect(test.review!.requests).toBe(1);
  });

  it('eklentinin ya da otomatik doldurmanın güncellemesi (geri alınabilen) mutlu an sayılmaz', async () => {
    const test = await kasa({ history: uygun });
    await test.app.saveRecord({ data: { kullaniciAdi: 'deniz', parola: 'p' }, metadata: { serviceName: 'GitHub' } }, undefined, { undoable: true });
    await bekle();
    expect(test.review!.requests).toBe(0);
  });

  it('içe aktarma mutlu andır', async () => {
    const test = await kasa({ history: uygun });
    await test.app.importRecords([{ id: 'ga-1', data: { kullaniciAdi: 'deniz', otp: 'otpauth://totp/A?secret=JBSWY3DPEHPK3PXP' } }]);
    await waitFor(() => test.review!.requests === 1);
  });

  it('tarayıcıdan aktarma mutlu andır', async () => {
    const test = await kasa({ history: uygun });
    const entries: ChromeEntry[] = [{ payload: { data: { kullaniciAdi: 'deniz', parola: 'p' }, metadata: { serviceName: 'GitHub' } }, hasOtp: false }];
    expect(await test.app.importChromePasswords(entries)).toBe(1);
    await waitFor(() => test.review!.requests === 1);
  });

  it('arayüzde bir pencere açıkken (aktarmanın sonuç ekranı: düz metin dosyasını sil uyarısı) istemez', async () => {
    const test = await kasa({ history: uygun, isCalm: () => false });
    const entries: ChromeEntry[] = [{ payload: { data: { kullaniciAdi: 'deniz', parola: 'p' }, metadata: { serviceName: 'GitHub' } }, hasOtp: false }];
    await test.app.importChromePasswords(entries);
    await test.app.saveRecord(kayit('GitLab', 'deniz', 'p'));
    await bekle();
    expect(test.review!.requests).toBe(0);
  });

  it('karar istek anında yeniden verilir: beklerken pencere açılır ya da uygulama arka plana geçerse istemez', async () => {
    let sakin = true;
    const test = await kasa({ history: uygun, isCalm: () => sakin, delayMs: 30 });
    await test.app.saveRecord(kayit('GitHub', 'deniz', 'p'));
    sakin = false;
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(test.review!.requests).toBe(0);
  });

  it('beklerken kullanıcı bir şey kopyalarsa istemez', async () => {
    const test = await kasa({ history: uygun, delayMs: 30 });
    await test.app.saveRecord(kayit('GitHub', 'deniz', 'p'));
    await test.app.copy('deniz', 'username');
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(test.review!.requests).toBe(0);
  });

  it('eklentinin "Kaydet"i (masaüstü köprüsü) mutlu an sayılmaz', async () => {
    const test = await kasa({ history: uygun });
    const gateway = createExtensionGateway(test.app);
    await gateway({ type: 'kaydet', record: { serviceName: 'GitHub', url: 'https://github.com', username: 'deniz', password: 'p' } });
    await bekle();
    expect(test.app.getState().records).toHaveLength(1);
    expect(test.review!.requests).toBe(0);
  });

  it('bir iş düştükten hemen sonra istemez', async () => {
    const test = await kasa({ history: uygun });
    await expect(test.app.saveRecord({ data: { parola: 'q' } }, 'olmayan-kayit')).rejects.toThrow('Kayıt bulunamadı.');
    await test.app.saveRecord(kayit('GitHub', 'deniz', 'p'));
    await bekle();
    expect(test.review!.requests).toBe(0);
  });

  describe('yeni cihazın tanınması', () => {
    /** Gerçek saatle (eşleştirmenin süreleri) bir ay önce kurulmuş, altı gün kullanılmış cihaz. */
    const uygunSimdi = () => ({ since: Date.now() - 30 * DAY, days: 6, lastDay: dayNumber(Date.now() - DAY) });

    async function cihaz(hub: NetworkHub, ad: string, review = false) {
      const test = testPlatform({ network: hub.join(), review });
      if (review) test.storage.items.set('test.ayarlar', JSON.stringify({ review: uygunSimdi() }));
      const app = new VaultApp(test.platform, { reviewDelayMs: 0 });
      acik.push(app);
      await app.start();
      return { ...test, app, ad };
    }

    /** davet eden, katılanı kasaya ekler (onay davet edende); eşleştirme ekranı kapanır. */
    async function ekle(davetEden: VaultApp, katilan: VaultApp, ad: string) {
      await davetEden.startInvite();
      const davet = davetEden.getState().pairing;
      if (davet?.role !== 'inviter' || davet.stage !== 'waiting') throw new Error('Davet açılmadı');
      const katilim = katilan.joinWithCode(ad, davet.qr);
      await waitFor(() => davetEden.getState().pairing?.stage === 'confirm');
      davetEden.confirmPairing(true);
      await katilim;
      davetEden.closePairing();
      katilan.closePairing();
      return katilan.getState().self?.deviceId as string;
    }

    afterEach(async () => {
      await Promise.all(acik.map((app) => (app.getState().phase === 'unlocked' ? app.updateSettings({ autoSync: false }) : undefined)));
    });

    it('yeni cihazı bu cihaz eklediyse "Tamam" mutlu andır', async () => {
      const hub = new NetworkHub();
      const a = await cihaz(hub, 'Telefon', true);
      await a.app.createVault('Telefon');
      const b = await cihaz(hub, 'Tablet');
      const tabletId = await ekle(a.app, b.app, 'Tablet');
      await waitFor(() => a.app.getState().newDevices.includes(tabletId));
      await a.app.acknowledgeNewDevices([tabletId]);
      await waitFor(() => a.review!.requests === 1);
    });

    it('başka bir cihazın eklediği cihazın bildirimi (güvenlik bildirimi) mutlu an sayılmaz', async () => {
      const hub = new NetworkHub();
      const a = await cihaz(hub, 'Telefon');
      await a.app.createVault('Telefon');
      const b = await cihaz(hub, 'Tablet', true);
      await ekle(a.app, b.app, 'Tablet');
      await b.app.updateSettings({ review: uygunSimdi() });
      // Mac'i telefon ekler: tablet eşleştirmede yoktu, bildirimi yalnız güvenlik içindir
      const c = await cihaz(hub, 'Mac');
      const macId = await ekle(a.app, c.app, 'Mac');
      await waitFor(() => b.app.getState().newDevices.includes(macId), 10_000);
      await b.app.acknowledgeNewDevices([macId]);
      await bekle();
      expect(b.app.getState().newDevices).toEqual([]);
      expect(b.review!.requests).toBe(0);
    }, 20_000);
  });

  it('değerlendirme penceresi olmayan platformda hiçbir şey sayılmaz, istenmez', async () => {
    const test = await kasa({ review: false, history: uygun });
    await test.app.saveRecord(kayit('GitHub', 'deniz', 'p'));
    await bekle();
    expect(test.review).toBeUndefined();
    expect(ayarlar(test).review).toEqual(uygun);
  });
});
