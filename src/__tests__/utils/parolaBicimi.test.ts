// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { androidAppsOf, androidCertsOf, isWarningHidden, normalizeParolaData, normalizeParolaPayload, withAndroidApps, withAndroidCerts, withPasswordCheck, withWarningHidden } from '@/types/Parola';

describe('Parola kaydının biçimi: eski alan adı (sifre)', () => {
  it('eski alan parolaya taşınmalı, bilinmeyen gizli alanlar korunmalı', () => {
    expect(normalizeParolaData({ kullaniciAdi: 'u', sifre: 'p', otp: 'otpauth://x', gelecek: 1 })).toEqual({
      kullaniciAdi: 'u',
      parola: 'p',
      otp: 'otpauth://x',
      gelecek: 1,
    });
  });

  it('iki alan birden varsa parola geçerli olmalı ve eski alan kalmamalı', () => {
    expect(normalizeParolaData({ kullaniciAdi: 'u', parola: 'yeni', sifre: 'eski' })).toEqual({ kullaniciAdi: 'u', parola: 'yeni' });
  });

  it('bugünkü biçimdeki içerik ve silinmiş kaydın boş içeriği olduğu gibi kalmalı', () => {
    const payload = { data: { kullaniciAdi: 'u', parola: 'p' }, metadata: {} };

    expect(normalizeParolaPayload(payload)).toBe(payload);
    expect(normalizeParolaPayload(undefined)).toBeUndefined();
    expect(normalizeParolaPayload({ data: { kullaniciAdi: 'u', sifre: 'p' }, metadata: { serviceName: 'GitHub' } })).toEqual({
      data: { kullaniciAdi: 'u', parola: 'p' },
      metadata: { serviceName: 'GitHub' },
    });
  });

  it('v3\'ün simge alanı okurken atılmalı; girdi ve diğer alanlar değişmemeli (inceleme bulgusu S28)', () => {
    const metadata = { serviceName: 'GitHub', favicon: 'https://www.google.com/s2/favicons?domain=github.com', lastUpdated: '2024-03-01T10:00:00.000Z' };

    expect(normalizeParolaPayload({ data: { kullaniciAdi: 'u', sifre: 'p' }, metadata })).toEqual({
      data: { kullaniciAdi: 'u', parola: 'p' },
      metadata: { serviceName: 'GitHub', lastUpdated: '2024-03-01T10:00:00.000Z' },
    });
    expect(metadata).toHaveProperty('favicon');
  });
});

describe('Bağlı Android uygulamaları: ilki android alanında, diğerleri androidApps alanında (inceleme bulgusu O4)', () => {
  it('bütün uygulamalar sırayla, tekrarsız ve boşsuz okunmalı', () => {
    expect(androidAppsOf(undefined)).toEqual([]);
    expect(androidAppsOf({})).toEqual([]);
    expect(androidAppsOf({ android: 'com.instagram.android' })).toEqual(['com.instagram.android']);
    expect(
      androidAppsOf({ android: ' com.instagram.android ', androidApps: ['com.instagram.barcelona', 'com.instagram.android', '', 'com.facebook.katana'] }),
    ).toEqual(['com.instagram.android', 'com.instagram.barcelona', 'com.facebook.katana']);
    // Önceki sürüm (yalnız android alanını bilir) ilk uygulamayı sildi: diğerleri kalır
    expect(androidAppsOf({ androidApps: ['com.instagram.barcelona'] })).toEqual(['com.instagram.barcelona']);
    // Bozuk alan yok sayılır
    expect(androidAppsOf({ android: 'com.a.b', androidApps: 'com.c.d' as unknown as string[] })).toEqual(['com.a.b']);
    expect(androidAppsOf({ androidApps: [7, 'com.c.d'] as unknown as string[] })).toEqual(['com.c.d']);
  });

  it('yazarken ilki android alanına, diğerleri androidApps alanına gitmeli; kaydın diğer alanları korunmalı', () => {
    const meta = { serviceName: 'Instagram', ios: 'com.burbn.instagram', android: 'eski.uygulama', androidApps: ['eski.ikinci'] };

    expect(withAndroidApps(meta, ['com.instagram.android', 'com.instagram.barcelona'])).toEqual({
      serviceName: 'Instagram',
      ios: 'com.burbn.instagram',
      android: 'com.instagram.android',
      androidApps: ['com.instagram.barcelona'],
    });
    // Tek uygulamada önceki sürümün biçimi: androidApps alanı yok
    expect(Object.keys(withAndroidApps(meta, ['com.instagram.android']))).toEqual(['serviceName', 'ios', 'android']);
    expect(Object.keys(withAndroidApps(meta, []))).toEqual(['serviceName', 'ios']);
    expect(withAndroidApps({}, [' com.a.b ', 'com.a.b', ''])).toEqual({ android: 'com.a.b' });
  });
});

describe('Bağlı Android uygulamalarının imza özetleri (androidCerts, inceleme bulgusu O11)', () => {
  // SHA-256 özeti, Android'in TrustedBrowsers.fingerprint biçiminde: "AB:AB:…" (32 bayt)
  const imza = (bayt: string) => Array(32).fill(bayt).join(':');

  it('yalnız bağlı uygulamaların geçerli özetleri okunmalı; bozuk alan yok sayılmalı', () => {
    expect(androidCertsOf(undefined)).toEqual({});
    expect(androidCertsOf({ android: 'com.a.b' })).toEqual({});
    expect(
      androidCertsOf({
        android: 'com.a.b',
        androidApps: ['com.c.d'],
        androidCerts: { 'com.c.d': [imza('CD')], 'com.a.b': [imza('AB'), 'bozuk', imza('ab'), imza('AB')], 'com.baglı.degil': [imza('EF')] },
      }),
    ).toEqual({ 'com.a.b': [imza('AB')], 'com.c.d': [imza('CD')] });
    expect(androidCertsOf({ android: 'com.a.b', androidCerts: [imza('AB')] as unknown as Record<string, string[]> })).toEqual({});
    expect(androidCertsOf({ android: 'com.a.b', androidCerts: { 'com.a.b': imza('AB') } as unknown as Record<string, string[]> })).toEqual({});
  });

  it('yazarken yalnız bağlı uygulamalarınki kalmalı; uygulama listeden çıkınca özeti de kalkmalı', () => {
    const meta = { serviceName: 'Instagram', android: 'com.instagram.android', androidCerts: { 'com.instagram.android': [imza('AB')] } };
    expect(withAndroidCerts(meta, { 'com.instagram.android': [imza('AB'), imza('CD')], 'com.baska': [imza('EF')] }).androidCerts).toEqual({
      'com.instagram.android': [imza('AB'), imza('CD')],
    });
    expect('androidCerts' in withAndroidCerts(meta, {})).toBe(false);
    // Kayıt formunda uygulama değişince: kalanın özeti korunur, çıkanınki kalkar, yeni eklenenin özeti yoktur
    const iki = withAndroidCerts(withAndroidApps(meta, ['com.instagram.android', 'com.instagram.barcelona']), {
      'com.instagram.android': [imza('AB')],
      'com.instagram.barcelona': [imza('CD')],
    });
    expect(withAndroidApps(iki, ['com.instagram.barcelona', 'com.yeni.uygulama']).androidCerts).toEqual({ 'com.instagram.barcelona': [imza('CD')] });
    expect('androidCerts' in withAndroidApps(iki, ['com.yeni.uygulama'])).toBe(false);
    expect('androidCerts' in withAndroidApps(iki, [])).toBe(false);
  });
});

describe('Parola uyarısını gizleme (uyariGizli; ARAYUZ_KURALLARI.md 5.16)', () => {
  it('bayrak yalnız true iken gizli sayılmalı; bozuk değer gizlemez', () => {
    expect(isWarningHidden({ uyariGizli: true as const })).toBe(true);
    expect(isWarningHidden({})).toBe(false);
    expect(isWarningHidden(undefined)).toBe(false);
    expect(isWarningHidden({ uyariGizli: 'evet' } as never)).toBe(false);
  });

  it('gizlemek bayrağı yazmalı, yeniden göstermek alanı kaldırmalı; diğer alanlar ve bilinmeyenler korunmalı', () => {
    const metadata = { serviceName: 'Banka', url: 'banka.com', lastUpdated: '2026-12-01T00:00:00.000Z', gelecek: 1 };
    expect(withWarningHidden(metadata, true)).toEqual({ ...metadata, uyariGizli: true as const });
    expect(withWarningHidden({ ...metadata, uyariGizli: true as const }, false)).toEqual(metadata);
    expect(withWarningHidden({ ...metadata, uyariGizli: true as const }, false)).not.toHaveProperty('uyariGizli');
  });

  it('parola değişince bayrak kalkmalı: yeni parola yeniden denetlenir', () => {
    const before = { data: { kullaniciAdi: 'd', parola: '482913' }, metadata: { serviceName: 'Banka', uyariGizli: true as const } };
    const after = { data: { kullaniciAdi: 'd', parola: '777111' }, metadata: { serviceName: 'Banka', uyariGizli: true as const, lastUpdated: 'x' } };
    expect(withPasswordCheck(before, after)).toEqual({ data: after.data, metadata: { serviceName: 'Banka', lastUpdated: 'x' } });
  });

  it('parola aynıysa (ad, adres, not değişti) bayrak kalmalı; yeni kayıtta olduğu gibi kalmalı', () => {
    const before = { data: { kullaniciAdi: 'd', parola: '482913' }, metadata: { serviceName: 'Banka', uyariGizli: true as const } };
    const after = { data: { kullaniciAdi: 'deniz', parola: '482913', not: 'n' }, metadata: { serviceName: 'Banka A.Ş.', uyariGizli: true as const } };
    expect(withPasswordCheck(before, after)).toBe(after);
    expect(withPasswordCheck(undefined, after)).toBe(after);
  });

  it('eski alan adlı (sifre) önceki parola da karşılaştırılmalı', () => {
    const before = { data: { kullaniciAdi: 'd', sifre: '482913' }, metadata: { uyariGizli: true as const } };
    const after = { data: { kullaniciAdi: 'd', parola: '482913' }, metadata: { uyariGizli: true as const } };
    expect(withPasswordCheck(before, after)).toBe(after);
  });
});
