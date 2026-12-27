// @vitest-environment node
/**
 * Uygulamanın güncellenmesi, arayüzün tarafı (MASAUSTU_UYGULAMASI.md 7.11): 'Güncellemeleri kendiliğinden kontrol et' cihaza
 * özel ayardır (varsayılan açık) ve kasa varken bildirilir: açılışta (kilitliyken de) ya da kasa kurulunca. Karşılama
 * ekranında, gizlilik onayından önce bildirilmez, uygulama GitHub'a bağlanmaz. Şeridin ne çizeceği ve kapatılan aşama.
 * Denetimin zamanlaması ana süreçte (src/__tests__/desktop/updateController.test.ts).
 */
import { afterEach, describe, expect, it } from 'vitest';
import { aboutVersionView, connectUpdates, dismissKey, manualCheckNotice, updateBannerView } from '../../app/updates';
import { VaultApp } from '../../app/VaultApp';
import type { UpdateService, UpdateState, UpdateStatus } from '../../services/update/UpdateService';
import { testPlatform } from './appTestHelpers';

const acik: VaultApp[] = [];

afterEach(() => {
  acik.splice(0).forEach((app) => app.lock());
});

function uygulama(reject = false) {
  const test = testPlatform();
  const bildirilen: boolean[] = [];
  const app = new VaultApp({
    ...test.platform,
    updates: {
      setAutoCheck: async (enabled) => {
        bildirilen.push(enabled);
        if (reject) throw new Error('köprü yok');
      },
    },
  });
  acik.push(app);
  return { app, test, bildirilen };
}

describe('Güncellemeleri kendiliğinden kontrol et (cihaza özel ayar)', () => {
  it('ilk açılışta ve önceki sürümün ayarında açık; karşılama ekranında (gizlilik onayından önce) bildirilmez, kasa kurulunca bildirilir', async () => {
    const ilk = uygulama();
    await ilk.app.start();
    expect(ilk.app.getState().phase).toBe('setup');
    expect(ilk.app.getState().settings.autoUpdateCheck).toBe(true);
    expect(ilk.bildirilen).toEqual([]);
    await ilk.app.createVault('Mac');
    expect(ilk.bildirilen).toEqual([true]);

    const eski = uygulama();
    eski.test.storage.items.set('test.ayarlar', JSON.stringify({ autoLockMinutes: 15 }));
    await eski.app.start();
    await eski.app.createVault('Mac');
    expect(eski.bildirilen).toEqual([true]);
  });

  it('kapatılınca ana sürece bildirilir ve cihaza yazılır; yeniden açılışta kapalı başlar, kasa kilitliyken de', async () => {
    const { app, test, bildirilen } = uygulama();
    await app.start();
    await app.createVault('Mac');
    await app.updateSettings({ autoUpdateCheck: false });
    expect(bildirilen).toEqual([true, false]);
    expect(JSON.parse(test.storage.items.get('test.ayarlar') ?? '{}')).toMatchObject({ autoUpdateCheck: false });
    app.lock();

    const ikinci = new VaultApp({ ...test.platform, updates: { setAutoCheck: async (enabled) => void bildirilen.push(enabled) } });
    acik.push(ikinci);
    await ikinci.start();
    expect(ikinci.getState().phase).toBe('locked');
    expect(bildirilen).toEqual([true, false, false]);
  });

  it('başka ayar değişince yeniden bildirilmez; bozuk değer açık sayılır', async () => {
    const { app, test, bildirilen } = uygulama();
    test.storage.items.set('test.ayarlar', JSON.stringify({ autoUpdateCheck: 'evet' }));
    await app.start();
    await app.createVault('Mac');
    await app.updateSettings({ autoLockMinutes: 1 });
    expect(bildirilen).toEqual([true]);
  });

  it('bildirilemezse (köprü hatası) kasa kurulur, açılış sürer', async () => {
    const { app, test } = uygulama(true);
    await app.start();
    await app.createVault('Mac');
    expect(app.getState().phase).toBe('unlocked');
    app.lock();

    const ikinci = new VaultApp({ ...test.platform, updates: { setAutoCheck: async () => Promise.reject(new Error('köprü yok')) } });
    acik.push(ikinci);
    await ikinci.start();
    expect(ikinci.getState().phase).toBe('locked');
  });

  it('okunamayan depoda da bildirilir: kasa vardı, düzeltmesi yeni sürümde olabilir', async () => {
    const { app, test, bildirilen } = uygulama();
    test.storage.items.set('test.cihaz', '{bozuk');
    await app.start();
    expect(app.getState().phase).toBe('failed');
    expect(bildirilen).toEqual([true]);
  });

  it('platform güncellemeyi desteklemiyorsa (mobil) bir şey bildirilmez', async () => {
    const test = testPlatform();
    const app = new VaultApp(test.platform);
    acik.push(app);
    await app.start();
    expect(app.getState().settings.autoUpdateCheck).toBe(true);
  });
});

describe('güncelleme şeridi', () => {
  it('denetleniyor, güncel ve arka plan denetiminin hatası sessiz', () => {
    expect(updateBannerView(null, null).kind).toBe('hidden');
    for (const status of [{ status: 'checking' }, { status: 'none' }, { status: 'error', during: 'check', failure: 'other' }] as UpdateStatus[]) {
      expect(updateBannerView(status, null).kind, status.status).toBe('hidden');
    }
  });

  it('yeni sürüm indirilmeden gösterilir: sürüm, en çok dört madde özet, sürüm sayfası', () => {
    const view = updateBannerView({ status: 'available', version: '4.0.1', notes: ['1', '2', '3', '4', '5'], notesUrl: 'https://x' }, null);
    expect(view).toEqual({ kind: 'available', version: '4.0.1', notes: ['1', '2', '3', '4'], notesUrl: 'https://x' });
  });

  it('indiriliyor, hazır; kullanıcının indirmesi ya da kurulumu düşerse sebebiyle "Tekrar dene"', () => {
    expect(updateBannerView({ status: 'downloading', version: '4.0.1', percent: 40 }, null)).toEqual({ kind: 'downloading', percent: 40 });
    expect(updateBannerView({ status: 'ready', version: '4.0.1' }, null)).toEqual({ kind: 'ready', version: '4.0.1' });
    expect(updateBannerView({ status: 'error', during: 'download', version: '4.0.1', failure: 'signature' }, null)).toEqual({ kind: 'failed', failure: 'signature' });
    expect(updateBannerView({ status: 'error', during: 'download', version: '4.0.1' }, null)).toEqual({ kind: 'failed', failure: 'other' });
  });

  it('kapatma aşama başınadır: teklifi kapatmak hazır ve hata şeridini gizlemez, yeni sürüm yine görünür', () => {
    const offer = dismissKey({ status: 'downloading', version: '4.0.1', percent: 10 });
    expect(offer).toBe(dismissKey({ status: 'available', version: '4.0.1' }));
    expect(updateBannerView({ status: 'available', version: '4.0.1' }, offer).kind).toBe('hidden');
    expect(updateBannerView({ status: 'ready', version: '4.0.1' }, offer).kind).toBe('ready');
    expect(updateBannerView({ status: 'error', during: 'download', version: '4.0.1', failure: 'other' }, offer).kind).toBe('failed');
    expect(updateBannerView({ status: 'available', version: '4.0.2' }, offer).kind).toBe('available');
    for (const status of [null, { status: 'none' }, { status: 'error', during: 'check' }] as Array<UpdateStatus | null>) {
      expect(dismissKey(status)).toBeNull();
    }
  });

  it('elle denetimin sonucu: güncel ve denetlenemedi bildirilir, yeni sürüm şeritte', () => {
    expect(manualCheckNotice({ status: 'none', manual: true })).toBe('upToDate');
    expect(manualCheckNotice({ status: 'error', during: 'check', failure: 'other', manual: true })).toBe('failed');
    expect(manualCheckNotice(null)).toBe('failed');
    expect(manualCheckNotice({ status: 'available', version: '4.0.1', manual: true })).toBeNull();
    expect(manualCheckNotice({ status: 'error', during: 'download', version: '4.0.1', manual: true })).toBeNull();
  });
});

describe('güncelleme izleyicisi', () => {
  function service(state: UpdateState) {
    const listeners = new Set<(status: UpdateStatus) => void>();
    const fake: UpdateService = {
      state: async () => state,
      onStatus: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      check: async () => null,
      download: async () => undefined,
      install: async () => undefined,
      setAutoCheck: async () => undefined,
    };
    return { fake, emit: (status: UpdateStatus) => listeners.forEach((listener) => listener(status)) };
  }

  it('desteklenip desteklenmediğini ve sürümü ana süreçten alır; önce gelen olay ezilmez', async () => {
    const { fake, emit } = service({ supported: true, currentVersion: '4.0.0', status: null });
    const monitor = connectUpdates(fake);
    expect(monitor.getState().supported).toBe(false);
    emit({ status: 'available', version: '4.0.1' });
    await Promise.resolve();
    await Promise.resolve();
    expect(monitor.getState()).toMatchObject({ supported: true, currentVersion: '4.0.0', status: { status: 'available', version: '4.0.1' } });
    monitor.stop();
  });

  it('kapatılan şerit arka plan denetiminde kapalı kalır, elle denetimin sonucu geri getirir', async () => {
    const { fake, emit } = service({ supported: true, currentVersion: '4.0.0', status: { status: 'available', version: '4.0.1' } });
    const monitor = connectUpdates(fake);
    await Promise.resolve();
    emit({ status: 'available', version: '4.0.1' });
    monitor.dismiss();
    const { status, dismissed } = monitor.getState();
    expect(updateBannerView(status, dismissed).kind).toBe('hidden');
    emit({ status: 'available', version: '4.0.1' });
    expect(updateBannerView(monitor.getState().status, monitor.getState().dismissed).kind).toBe('hidden');
    emit({ status: 'available', version: '4.0.1', manual: true });
    expect(updateBannerView(monitor.getState().status, monitor.getState().dismissed).kind).toBe('available');
    monitor.stop();
  });
});

// Ayarlar › Hakkında'nın "Sürüm" grubu (ARAYUZ_KURALLARI.md 5.18): kurulu sürüm biliniyorsa hep görünür (elle kurulan
// Android APK'sında mağaza denetimi desteklenmez, sürüm yine görünür); güncelleme satırları yalnız denetlenebilen kurulumda.
describe('Hakkında: sürüm ve güncelleme satırları', () => {
  it('denetlenebilen kurulumda sürüm ve güncelleme satırları', () => {
    expect(aboutVersionView({ supported: true, currentVersion: '4.1.0' })).toEqual({ version: '4.1.0', checks: true });
  });

  it('mağaza denetimi desteklenmiyor (elle kurulan APK): yalnız sürüm', () => {
    expect(aboutVersionView({ supported: false, currentVersion: '4.1.0' })).toEqual({ version: '4.1.0', checks: false });
  });

  it('sürüm bilinmiyorsa (eklenti, tarayıcı) grup yok', () => {
    expect(aboutVersionView({ supported: false, currentVersion: '' })).toBeUndefined();
    expect(aboutVersionView({ supported: true, currentVersion: '' })).toBeUndefined();
  });
});
