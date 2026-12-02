// @vitest-environment node
/**
 * Ekran koruması (inceleme bulgusu H21; ANDROID_UYGULAMASI.md 14.2, KASA_VE_ANAHTARLAR.md 3.4): uygulama korumalı açılır
 * (Android'de MainActivity, ScreenGuard), kullanıcı Ayarlar › Güvenlik'te ekran görüntüsüne izin verdiyse arayüz yüklenince
 * koruma kalkar, kasa kilitliyken de. Ayar cihaza özeldir. Yerel kısım ince: burada bellek içi platformla.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { normalizeSettings } from '../../app/settings';
import { VaultApp } from '../../app/VaultApp';
import { testPlatform } from './appTestHelpers';

const acik: VaultApp[] = [];

afterEach(() => {
  acik.splice(0).forEach((app) => app.lock());
});

function uygulama(platform: ReturnType<typeof testPlatform>['platform']): VaultApp {
  const app = new VaultApp(platform);
  acik.push(app);
  return app;
}

/** Uygulama kapanıp yeniden açıldı: yerel katman korumalı başlar (ScreenGuard.start). */
function yenidenAcildi(test: ReturnType<typeof testPlatform>) {
  test.screenCapture.allowed = false;
  test.screenCapture.calls.splice(0);
}

const ayarlar = (test: ReturnType<typeof testPlatform>) => JSON.parse(test.storage.items.get('test.ayarlar') ?? '{}');

describe('Ekran koruması (Android)', () => {
  it('ayar yokken (ilk açılış, önceki sürümün ayarı) ekran korumalı kalmalı', async () => {
    const test = testPlatform({ screenCapture: true });
    test.storage.items.set('test.ayarlar', JSON.stringify({ autoLockMinutes: 15 }));
    const app = uygulama(test.platform);
    await app.start();

    expect(app.getState().settings.allowScreenCapture).toBe(false);
    expect(test.screenCapture.calls).toEqual([false]);
    expect(test.screenCapture.allowed).toBe(false);
  });

  it('izin verilince hemen kalkmalı ve cihaza özel ayara yazılmalı; kapatılınca hemen korumalı olmalı', async () => {
    const test = testPlatform({ screenCapture: true });
    const app = uygulama(test.platform);
    await app.start();
    await app.createVault('Tablet');

    await app.updateSettings({ allowScreenCapture: true });
    expect(test.screenCapture.allowed).toBe(true);
    expect(app.getState().settings.allowScreenCapture).toBe(true);
    expect(ayarlar(test)).toMatchObject({ allowScreenCapture: true });

    await app.updateSettings({ allowScreenCapture: false });
    expect(test.screenCapture.allowed).toBe(false);
    expect(ayarlar(test)).toMatchObject({ allowScreenCapture: false });
  });

  it('izin verildiyse yeniden açılışta koruma arayüz yüklenince kalkmalı, kasa kilitliyken de', async () => {
    const test = testPlatform({ screenCapture: true });
    const ilk = uygulama(test.platform);
    await ilk.start();
    await ilk.createVault('Tablet');
    await ilk.updateSettings({ allowScreenCapture: true });
    ilk.lock();

    yenidenAcildi(test);
    const ikinci = uygulama(test.platform);
    await ikinci.start();
    expect(ikinci.getState().phase).toBe('locked');
    expect(test.screenCapture.calls).toEqual([true]);
    expect(test.screenCapture.allowed).toBe(true);
  });

  it('başka bir ayar değişince ekran izni yeniden bildirilmemeli', async () => {
    const test = testPlatform({ screenCapture: true });
    const app = uygulama(test.platform);
    await app.start();
    await app.createVault('Tablet');
    test.screenCapture.calls.splice(0);

    await app.updateSettings({ autoLockMinutes: 15, clipboardClearSeconds: 60 });
    expect(test.screenCapture.calls).toEqual([]);
  });

  it('ayar yazılamazsa izin verilmemeli; korumaya dönerken bayrak ayardan önce değişmeli', async () => {
    const test = testPlatform({ screenCapture: true });
    const app = uygulama(test.platform);
    await app.start();
    await app.createVault('Tablet');
    const setItem = test.storage.setItem.bind(test.storage);
    const yazilamaz = async (key: string, value: string) => {
      if (key === 'test.ayarlar') throw new Error('disk dolu');
      return setItem(key, value);
    };

    // İzin verirken önce ayar: yazılamazsa koruma kalkmaz
    test.storage.setItem = yazilamaz;
    await expect(app.updateSettings({ allowScreenCapture: true })).rejects.toThrow('disk dolu');
    expect(test.screenCapture.allowed).toBe(false);
    expect(app.getState().settings.allowScreenCapture).toBe(false);

    // Korumaya dönerken önce bayrak: ayar yazılamasa da ekran korumalı
    test.storage.setItem = setItem;
    await app.updateSettings({ allowScreenCapture: true });
    test.storage.setItem = yazilamaz;
    await expect(app.updateSettings({ allowScreenCapture: false })).rejects.toThrow('disk dolu');
    expect(test.screenCapture.allowed).toBe(false);
  });

  it('yerel katman bildirimi reddederse açılış sürmeli, ekran korumalı kalmalı', async () => {
    const test = testPlatform({ screenCapture: true });
    test.storage.items.set('test.ayarlar', JSON.stringify({ allowScreenCapture: true }));
    test.screenCapture.failure = new Error('ekran yok');
    const app = uygulama(test.platform);
    await app.start();

    expect(app.getState().phase).toBe('setup');
    expect(app.getState().error).toBeUndefined();
    expect(test.screenCapture.allowed).toBe(false);
  });

  it('ekranını koruyamayan platformda (iPhone, masaüstü) bildirilmemeli', async () => {
    const test = testPlatform();
    const app = uygulama(test.platform);
    await app.start();
    await app.createVault('Mac');
    await app.updateSettings({ allowScreenCapture: true });

    expect(test.screenCapture.calls).toEqual([]);
  });

  it('ayarda yalnız açıkça true izin sayılmalı', () => {
    expect(normalizeSettings(undefined).allowScreenCapture).toBe(false);
    expect(normalizeSettings({}).allowScreenCapture).toBe(false);
    expect(normalizeSettings({ allowScreenCapture: 'true' }).allowScreenCapture).toBe(false);
    expect(normalizeSettings({ allowScreenCapture: 1 }).allowScreenCapture).toBe(false);
    expect(normalizeSettings({ allowScreenCapture: true }).allowScreenCapture).toBe(true);
  });
});
