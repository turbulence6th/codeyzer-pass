// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Google'a giden HTTP isteği (Capacitor): bağlantıyı kesmek Google'a istek göndermemeli
const http = vi.hoisted(() => ({ istekler: [] as Array<{ url: string }> }));
vi.mock('@capacitor/core', async (original) => ({
  ...(await original<typeof import('@capacitor/core')>()),
  CapacitorHttp: {
    request: async (request: { url: string }) => {
      http.istekler.push(request);
      return { status: 200, data: '' };
    },
  },
}));

import { NativeDriveTransport } from '@/services/cloudPost/driveTransportFactory';

/** Yerel eklentinin (GoogleDrivePlugin) bellekteki karşılığı: verdiği belirteçler sırayla. */
class Eklenti {
  istekler: Array<{ stale?: string }> = [];
  constructor(private readonly siradakiler: Array<{ token: string; expiresAt?: number }>) {}

  async connect() {
    return this.siradaki();
  }

  async token(options: { stale?: string }) {
    this.istekler.push(options);
    return this.siradaki();
  }

  kesilen: Array<{ token?: string }> = [];
  async disconnect(options: { token?: string }) {
    this.kesilen.push(options);
  }

  private siradaki() {
    const next = this.siradakiler.shift();
    if (!next) throw new Error('bağlı değil');
    return next;
  }
}

const dakika = 60_000;

describe('Android ve iPhone: Drive erişim belirteci (yerel katman)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(1_800_000_000_000);
  });
  afterEach(() => vi.useRealTimers());

  it('yerel katman bitişi bildirirse belirteç bitişinden yarım dakika öncesine kadar kullanılmalı (iPhone: uzantının aldığı belirteç)', async () => {
    const eklenti = new Eklenti([
      { token: 'b1', expiresAt: Date.now() + 10 * dakika },
      { token: 'b2', expiresAt: Date.now() + 70 * dakika },
    ]);
    const transport = new NativeDriveTransport(eklenti);

    expect(await transport.token()).toBe('b1');
    vi.advanceTimersByTime(9 * dakika);
    expect(await transport.token()).toBe('b1');
    // Kırk beş dakikayı beklemez: süresi dolmuş belirteçle Drive reddederdi
    vi.advanceTimersByTime(30_000);
    expect(await transport.token()).toBe('b2');
    expect(eklenti.istekler).toEqual([{ stale: undefined }, { stale: undefined }]);
  });

  it('bitiş bildirilmezse (Android) belirteç 45 dakika kullanılmalı; bitiş uzaksa da 45 dakikada bir sorulmalı', async () => {
    const eklenti = new Eklenti([{ token: 'b1' }, { token: 'b2', expiresAt: Date.now() + 120 * dakika }, { token: 'b3' }]);
    const transport = new NativeDriveTransport(eklenti);

    expect(await transport.token()).toBe('b1');
    vi.advanceTimersByTime(45 * dakika - 1);
    expect(await transport.token()).toBe('b1');
    vi.advanceTimersByTime(1);
    expect(await transport.token()).toBe('b2');
    vi.advanceTimersByTime(45 * dakika);
    expect(await transport.token()).toBe('b3');
  });

  it('reddedilen belirteç yerel katmana bildirilmeli; bağlanırken alınan belirteç de bitişine göre kullanılmalı', async () => {
    const eklenti = new Eklenti([
      { token: 'giris', expiresAt: Date.now() + 2 * dakika },
      { token: 'b2', expiresAt: Date.now() + 60 * dakika },
      { token: 'b3', expiresAt: Date.now() + 60 * dakika },
    ]);
    const transport = new NativeDriveTransport(eklenti);

    await transport.connect();
    expect(await transport.token()).toBe('giris');
    vi.advanceTimersByTime(90_000);
    expect(await transport.token()).toBe('b2');
    expect(await transport.token(true)).toBe('b3');
    expect(eklenti.istekler).toEqual([{ stale: undefined }, { stale: 'b2' }]);
  });
});

describe('Android ve iPhone: Drive bu cihazda kullanılabilir mi', () => {
  const tasiyici = (available?: () => Promise<{ available: boolean }>) =>
    new NativeDriveTransport({ available, connect: async () => ({ token: 'b' }), token: async () => ({ token: 'b' }), disconnect: async () => undefined });

  it('yerel katmanın cevabı geçer: Google Play hizmetleri yoksa kullanılamaz', async () => {
    expect(await tasiyici(async () => ({ available: false })).isAvailable()).toBe(false);
    expect(await tasiyici(async () => ({ available: true })).isAvailable()).toBe(true);
  });

  it('yerel katman bilmiyor ya da sorulamıyorsa kullanılabilir sayılır (ayar görünür, bağlanırken hata söylenir)', async () => {
    expect(await tasiyici().isAvailable()).toBe(true);
    expect(await tasiyici(async () => Promise.reject(new Error('not implemented'))).isAvailable()).toBe(true);
  });
});

describe('Android ve iPhone: Drive bağlantısını kesmek', () => {
  it('yalnız bu cihazın belirtecini siler; izin Google’da geri alınmaz (izin hesap ve uygulama başınadır, diğer cihazlar bağlı kalır)', async () => {
    http.istekler.length = 0;
    const eklenti = new Eklenti([{ token: 'giris' }, { token: 'sonraki' }]);
    const transport = new NativeDriveTransport(eklenti);
    await transport.connect();

    await transport.disconnect();

    expect(http.istekler).toEqual([]);
    expect(eklenti.kesilen).toEqual([{ token: 'giris' }]);
    // Önbellekteki belirteç de bırakılır: sonraki istek yerel katmana sorar
    expect(await transport.token()).toBe('sonraki');
  });
});
