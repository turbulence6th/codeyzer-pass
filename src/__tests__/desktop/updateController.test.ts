// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Locale } from '../../i18n';
import type { UpdateStatus } from '../../services/update/UpdateService';
import { CHECK_INTERVAL_MS, FIRST_CHECK_DELAY_MS, UpdateController, type FoundUpdate, type UpdateDriver } from '../../../desktop/src/updateController';

/**
 * Güncellemenin denetleyicisi (MASAUSTU_UYGULAMASI.md 7.11): kendiliğinden denetim cihaza özel ayardır (varsayılan açık).
 * Arayüz bildirene kadar ve kapalıyken GitHub'a kendiliğinden hiç bağlanılmaz; elle denetim her zaman çalışır. Açılışta ve
 * 6 saatte bir denetlenir; indirme yalnız istenince.
 */
const HOUR = 60 * 60 * 1000;

function setup(found: FoundUpdate | null = { version: '4.0.1', tag: 'v4.0.1' }) {
  const calls = { check: 0, download: 0, install: 0, notes: [] as string[] };
  const published: UpdateStatus[] = [];
  let quitting = false;
  let locale: Locale = 'tr';
  const driver: UpdateDriver = {
    check: async () => {
      calls.check += 1;
      return found;
    },
    download: async (onProgress) => {
      calls.download += 1;
      onProgress(50);
      onProgress(100);
    },
    install: (quit) => {
      calls.install += 1;
      quit();
    },
    readNotes: async (tag, file) => {
      calls.notes.push(`${tag}/${file}`);
      return `<!-- summary -->\n- ${file}\n<!-- /summary -->`;
    },
    notesUrl: (tag) => `https://github.com/turbulence6th/codeyzer-pass/releases/tag/${tag}`,
  };
  const controller = new UpdateController({
    driver,
    currentVersion: '4.0.0',
    locale: () => locale,
    publish: (status) => published.push(status),
    markQuitting: () => {
      quitting = true;
    },
  });
  return { controller, calls, published, quitting: () => quitting, setLocale: (next: Locale) => (locale = next) };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('kendiliğinden denetim', () => {
  it('arayüz ayarı bildirmeden hiç denetlenmez (GitHub\'a bağlanılmaz)', async () => {
    const { calls, controller } = setup();
    await vi.advanceTimersByTimeAsync(24 * HOUR);
    expect(calls.check).toBe(0);
    controller.stop();
  });

  it('anahtar kapalıyken hiç denetlenmez; elle denetim yine çalışır ve sonucu manual', async () => {
    const { calls, controller, published } = setup();
    controller.setAutoCheck(false);
    await vi.advanceTimersByTimeAsync(25 * HOUR);
    expect(calls.check).toBe(0);
    const status = await controller.check(true);
    expect(calls.check).toBe(1);
    expect(status).toMatchObject({ status: 'available', version: '4.0.1', manual: true });
    expect(published.at(-1)).toEqual(status);
    await vi.advanceTimersByTimeAsync(25 * HOUR);
    expect(calls.check).toBe(1);
    controller.stop();
  });

  it('açıkken açılışta (kısa süre sonra) ve 6 saatte bir; kapatılınca bekleyen denetim iptal olur', async () => {
    const { calls, controller } = setup(null);
    controller.setAutoCheck(true);
    await vi.advanceTimersByTimeAsync(FIRST_CHECK_DELAY_MS - 1);
    expect(calls.check).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls.check).toBe(1);
    await vi.advanceTimersByTimeAsync(CHECK_INTERVAL_MS);
    expect(calls.check).toBe(2);
    controller.setAutoCheck(false);
    await vi.advanceTimersByTimeAsync(3 * CHECK_INTERVAL_MS);
    expect(calls.check).toBe(2);
    controller.stop();
  });

  it('aynı ayarın yeniden bildirilmesi (arayüz yeniden yüklendi) ikinci bir denetim kurmaz; yeniden açılınca 6 saat dolmadan denetlenmez', async () => {
    const { calls, controller } = setup(null);
    controller.setAutoCheck(true);
    controller.setAutoCheck(true);
    await vi.advanceTimersByTimeAsync(FIRST_CHECK_DELAY_MS);
    expect(calls.check).toBe(1);
    controller.setAutoCheck(false);
    controller.setAutoCheck(true);
    await vi.advanceTimersByTimeAsync(HOUR);
    expect(calls.check).toBe(1);
    // Son denetimden 6 saat sonra
    await vi.advanceTimersByTimeAsync(CHECK_INTERVAL_MS - HOUR - 1);
    expect(calls.check).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls.check).toBe(2);
    controller.stop();
  });

  it('desteklenmeyen çalıştırmada (sürücü yok) hiçbir şey yapılmaz', async () => {
    const published: UpdateStatus[] = [];
    const controller = new UpdateController({ driver: null, currentVersion: '4.0.0', locale: () => 'tr', publish: (status) => published.push(status), markQuitting: () => undefined });
    controller.setAutoCheck(true);
    await vi.advanceTimersByTimeAsync(HOUR);
    expect(await controller.check(true)).toBeNull();
    expect(controller.state()).toEqual({ supported: false, currentVersion: '4.0.0', status: null });
    expect(published).toEqual([]);
  });
});

describe('indirme ve kurulum', () => {
  it('yeni sürüm indirilmez; kullanıcı isteyince indirilir, ilerleme ve hazır yayınlanır', async () => {
    const { calls, controller, published } = setup();
    controller.setAutoCheck(true);
    await vi.advanceTimersByTimeAsync(FIRST_CHECK_DELAY_MS);
    expect(controller.state().status).toMatchObject({ status: 'available', version: '4.0.1' });
    expect(calls.download).toBe(0);
    await controller.download();
    expect(calls.download).toBe(1);
    expect(published.map((status) => status.status)).toEqual(['checking', 'available', 'downloading', 'downloading', 'downloading', 'ready']);
    controller.stop();
  });

  it('kurulum yalnız hazır güncellemede; uygulama çıkmadan önce pencere kapanabilir olur', async () => {
    const { calls, controller, quitting } = setup();
    controller.install();
    expect(calls.install).toBe(0);
    await controller.check(true);
    await controller.download();
    controller.install();
    expect(calls.install).toBe(1);
    expect(quitting()).toBe(true);
  });

  it('indirmenin imza hatası "Tekrar dene" ister ve türünü taşır', async () => {
    const { controller } = setup();
    await controller.check(true);
    const failing = controller as unknown as { options: { driver: UpdateDriver } };
    failing.options.driver.download = async () => Promise.reject(Object.assign(new Error('x'), { code: 'linux-imza' }));
    await controller.download();
    expect(controller.state().status).toEqual({ status: 'error', during: 'download', version: '4.0.1', failure: 'signature' });
  });
});

describe('notlar', () => {
  it('kullanıcının dilinde ve İngilizce birlikte istenir; dil değişince yeni dilde alınır, aynısı önbellekten', async () => {
    const { calls, controller, setLocale } = setup();
    await controller.check(true);
    expect(controller.state().status?.notes).toEqual(['release-notes.tr.md']);
    expect(controller.state().status?.notesUrl).toBe('https://github.com/turbulence6th/codeyzer-pass/releases/tag/v4.0.1');
    expect(calls.notes).toEqual(['v4.0.1/release-notes.tr.md', 'v4.0.1/release-notes.en.md']);
    setLocale('en');
    controller.localeChanged();
    await vi.advanceTimersByTimeAsync(0);
    expect(controller.state().status?.notes).toEqual(['release-notes.en.md']);
    await controller.check(true);
    expect(calls.notes).toHaveLength(3);
  });
});
