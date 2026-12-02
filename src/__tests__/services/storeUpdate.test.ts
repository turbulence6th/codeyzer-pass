// @vitest-environment node
/**
 * Mağazanın sürüm denetimi (DUYURU_BILDIRIMLERI.md 17; iPhone ve Android): eklentinin cevabının duruma çevrilmesi, kendiliğinden
 * denetimin sıklığı (en çok 12 saatte bir, sonuç saklanır) ve "Güncelle"nin mağazayı açması. Ağ ve mağaza yerine sahte eklenti.
 */
import { describe, expect, it, vi } from 'vitest';
import {
  CHECK_INTERVAL_MS,
  freshResult,
  isNewerVersion,
  StoreUpdateService,
  storeStatus,
  type StoreUpdatePlugin,
} from '../../services/update/storeUpdateService';
import type { UpdateStatus } from '../../services/update/UpdateService';

describe('sürüm karşılaştırması', () => {
  it('noktalı sayılar parça parça karşılaştırılır', () => {
    expect(isNewerVersion('4.0.1', '4.0.0')).toBe(true);
    expect(isNewerVersion('4.0.10', '4.0.9')).toBe(true);
    expect(isNewerVersion('4.1', '4.0.9')).toBe(true);
    expect(isNewerVersion('4.0.0', '4.0.0')).toBe(false);
    expect(isNewerVersion('4.0', '4.0.0')).toBe(false);
    expect(isNewerVersion('3.9.9', '4.0.0')).toBe(false);
    // Okunamayan sürüm yeni sayılmaz: kullanıcıya yanlış teklif gitmesin
    expect(isNewerVersion('', '4.0.0')).toBe(false);
    expect(isNewerVersion('beta', '4.0.0')).toBe(false);
  });
});

describe('eklentinin cevabı', () => {
  it('mağazada yayındaki sürüm kurulu sürümden yeniyse teklif; satır ya da dosya yoksa güncel', () => {
    expect(storeStatus({ state: 'found', version: '4.0.1' }, '4.0.0', false)).toEqual({ status: 'available', version: '4.0.1', manual: false });
    expect(storeStatus({ state: 'found', version: '4.0.0' }, '4.0.0', false)).toEqual({ status: 'none', manual: false });
    // Mağaza henüz onaylamadıysa dosyadaki satır eski kalır: kurulu sürüm daha yeniyse de teklif yok
    expect(storeStatus({ state: 'found', version: '4.0.0' }, '4.0.1', false)).toEqual({ status: 'none', manual: false });
    expect(storeStatus({ state: 'none' }, '4.0.0', true)).toEqual({ status: 'none', manual: true });
  });

  it('denetlenemeyen ya da düşen denetim hata sayılır (arka planda sessiz, elle denetimde söylenir)', () => {
    expect(storeStatus({ state: 'error' }, '4.0.0', true)).toEqual({ status: 'error', during: 'check', manual: true });
    expect(storeStatus({ state: 'unsupported' }, '4.0.0', false)).toEqual({ status: 'error', during: 'check', manual: false });
  });
});

describe('saklanan son denetim', () => {
  const now = 1_800_000_000_000;
  const saved = { at: now - 1000, current: '4.0.0', status: { status: 'available', version: '4.0.1' } };

  it('aynı kurulu sürümde ve 12 saatten yeniyse kullanılır', () => {
    expect(freshResult(saved, '4.0.0', now)).toEqual({ status: 'available', version: '4.0.1' });
  });

  it('süresi geçmişse, uygulama güncellenmişse ya da kayıt bozuksa kullanılmaz', () => {
    expect(freshResult({ ...saved, at: now - CHECK_INTERVAL_MS - 1 }, '4.0.0', now)).toBeNull();
    expect(freshResult(saved, '4.0.1', now)).toBeNull();
    expect(freshResult({ ...saved, at: now + 60_000 }, '4.0.0', now)).toBeNull();
    for (const bozuk of [null, undefined, 'x', {}, { at: 'dün', current: '4.0.0', status: {} }, { ...saved, status: { status: 'downloading' } }]) {
      expect(freshResult(bozuk, '4.0.0', now)).toBeNull();
    }
  });
});

function setup(options: { supported?: boolean; answer?: Awaited<ReturnType<StoreUpdatePlugin['check']>>; saved?: unknown; version?: string } = {}) {
  const plugin = {
    isSupported: vi.fn(async () => ({ supported: options.supported ?? true })),
    check: vi.fn(async () => options.answer ?? { state: 'none' as const }),
    open: vi.fn(async () => undefined),
  };
  let saved = options.saved;
  let foreground: (() => void) | undefined;
  let clock = 1_800_000_000_000;
  const service = new StoreUpdateService(plugin, {
    appVersion: async () => options.version ?? '4.0.0',
    now: () => clock,
    cache: { read: () => saved, write: (value) => (saved = value) },
    onForeground: (listener) => (foreground = listener),
  });
  const seen: UpdateStatus[] = [];
  service.onStatus((status) => seen.push(status));
  return {
    plugin,
    service,
    seen,
    saved: () => saved,
    advance: (ms: number) => (clock += ms),
    foreground: () => foreground?.(),
  };
}

describe('mağaza güncelleme servisi', () => {
  it('kurulu sürümü ve desteği bildirir; güncellemeyi mağaza yapar', async () => {
    const { service } = setup({ version: '4.0.2' });
    expect(await service.state()).toEqual({ supported: true, currentVersion: '4.0.2', status: null, store: true });
  });

  it('kendiliğinden denetim açılınca mağazaya sorar, sonucu yayınlar ve saklar', async () => {
    const { service, plugin, seen, saved } = setup({ answer: { state: 'found', version: '4.0.1' } });
    await service.setAutoCheck(true);
    expect(plugin.check).toHaveBeenCalledTimes(1);
    expect(seen.at(-1)).toEqual({ status: 'available', version: '4.0.1', manual: false });
    expect(saved()).toMatchObject({ current: '4.0.0', status: { status: 'available', version: '4.0.1' } });
  });

  it('12 saat dolmadan yeniden sormaz, saklanan sonucu gösterir; dolunca ve uygulamaya dönülünce yeniden sorar', async () => {
    const { service, plugin, seen, advance, foreground } = setup({ answer: { state: 'found', version: '4.0.1' } });
    await service.setAutoCheck(true);
    await service.setAutoCheck(true);
    expect(plugin.check).toHaveBeenCalledTimes(1);
    expect(seen.at(-1)).toMatchObject({ status: 'available' });
    advance(CHECK_INTERVAL_MS + 1);
    foreground();
    await vi.waitFor(() => expect(plugin.check).toHaveBeenCalledTimes(2));
  });

  it('kapalıyken ve desteklenmeyen kurulumda mağazaya hiç sorulmaz', async () => {
    const kapalı = setup();
    await kapalı.service.setAutoCheck(false);
    kapalı.advance(CHECK_INTERVAL_MS + 1);
    kapalı.foreground();
    expect(kapalı.plugin.check).not.toHaveBeenCalled();

    const desteksiz = setup({ supported: false });
    await desteksiz.service.setAutoCheck(true);
    expect(desteksiz.plugin.check).not.toHaveBeenCalled();
    expect((await desteksiz.service.state()).supported).toBe(false);
  });

  it('elle denetim her zaman sorar ve sonucu elle denetim olarak yayınlar; düşen eklenti hata olur', async () => {
    const { service, plugin, seen } = setup({ answer: { state: 'none' } });
    await service.setAutoCheck(false);
    expect(await service.check()).toEqual({ status: 'none', manual: true });
    expect(plugin.check).toHaveBeenCalledTimes(1);
    expect(seen.at(-1)).toEqual({ status: 'none', manual: true });

    plugin.check.mockRejectedValueOnce(new Error('ağ yok'));
    expect(await service.check()).toEqual({ status: 'error', during: 'check', manual: true });
  });

  it('"Güncelle" mağazayı açar; indirme ve kurulum mağazada', async () => {
    const { service, plugin } = setup();
    await service.download();
    expect(plugin.open).toHaveBeenCalledTimes(1);
    await service.install();
    expect(plugin.open).toHaveBeenCalledTimes(1);
  });
});
