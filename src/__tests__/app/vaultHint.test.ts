// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { PermissionItem } from '../../app/permissions';
import { DEFAULT_SETTINGS, normalizeSettings } from '../../app/settings';
import { compactKeepsDetail, dismissHint, HINT_MAX_DISMISSALS, HINT_REAPPEAR_DAYS, normalizeHintDismissal, SAFETY_DAYS, vaultHint, VaultHintInput } from '../../app/vaultHint';

const DAY = 24 * 60 * 60 * 1000;
const now = Date.UTC(2026, 11, 23);
const autofill = (status: PermissionItem['status']): PermissionItem => ({ id: 'autofill', status, blocking: false });
const chrome = (status: PermissionItem['status']): PermissionItem => ({
  id: 'browserAutofill',
  status,
  blocking: false,
  detail: 'Chrome',
  target: 'com.android.chrome',
});
/** Tek cihazlı, kayıtlı kasa; otomatik doldurması ve eklenti köprüsü olmayan platform (tarayıcı). */
const alone: VaultHintInput = { records: 3, paired: false, selfRemoved: false, permissions: [], saveLogins: false, dismissed: {}, now };
/** Eklenti köprüsü olan cihaz (masaüstü). */
const desktop: VaultHintInput = { ...alone, extensionSupported: true };

describe('vaultHint: "Kayıtların yalnız bu cihazda" (5.13)', () => {
  it('kasa tek cihazda ve kayıt varsa çıkar', () => {
    expect(vaultHint(alone)).toEqual({ kind: 'pair' });
  });

  it('başka cihaz varsa, bu cihaz kasadan çıkarıldıysa ya da kasa boşsa (İlk adımlar) çıkmaz', () => {
    expect(vaultHint({ ...alone, paired: true })).toBeUndefined();
    expect(vaultHint({ ...alone, selfRemoved: true })).toBeUndefined();
    expect(vaultHint({ ...alone, records: 0 })).toBeUndefined();
  });

  it('ilk kapatmadan sonra belirli gün geçince bir kez daha çıkar, ikinci kapatmada bir daha çıkmaz', () => {
    const first = dismissHint(undefined, now);
    expect(first).toEqual({ at: now, count: 1 });
    expect(vaultHint({ ...alone, dismissed: { pair: first }, now: now + (HINT_REAPPEAR_DAYS - 1) * DAY })).toBeUndefined();
    const later = now + HINT_REAPPEAR_DAYS * DAY;
    expect(vaultHint({ ...alone, dismissed: { pair: first }, now: later })).toEqual({ kind: 'pair' });
    const second = dismissHint(first, later);
    expect(second.count).toBe(HINT_MAX_DISMISSALS);
    // Yedek yakın zamanda alındıysa yerine bir şey çıkmaz; alınmadıysa güvence şeridi çıkar (aşağıda)
    expect(vaultHint({ ...alone, dismissed: { pair: second }, now: later + 365 * DAY, lastBackupAt: later + 300 * DAY })).toBeUndefined();
    expect(vaultHint({ ...alone, dismissed: { pair: second }, now: later + 365 * DAY })).not.toEqual({ kind: 'pair' });
  });
});

describe('vaultHint: eklenti (masaüstü, bağlı tarayıcı yok)', () => {
  it('eklenti köprüsü olan cihazda bağlı tarayıcı yoksa çıkar; varsa çıkmaz', () => {
    expect(vaultHint({ ...desktop, browserClients: 0 })).toEqual({ kind: 'extension' });
    expect(vaultHint({ ...desktop, browserClients: 1 })).toEqual({ kind: 'pair' });
    expect(vaultHint({ ...desktop, paired: true, browserClients: 0 })).toEqual({ kind: 'extension' });
    expect(vaultHint({ ...desktop, paired: true, browserClients: 2 })).toBeUndefined();
  });

  it('bağlanmamış bir eklenti masaüstüne ulaştıysa şerit kurmayı değil bağlamayı söyler (eklenti kurulu)', () => {
    expect(vaultHint({ ...desktop, browserClients: 0, extensionUnpaired: true })).toEqual({ kind: 'extension', installed: true });
    expect(vaultHint({ ...desktop, browserClients: 0, extensionUnpaired: false })).toEqual({ kind: 'extension' });
    expect(vaultHint({ ...desktop, paired: true, browserClients: 1, extensionUnpaired: true })).toBeUndefined();
  });

  it('tarayıcı listesi henüz okunmamışken sıradaki şerit de çıkmaz (önce çıkıp yerini eklentiye bırakmasın)', () => {
    expect(vaultHint({ ...desktop, browserClients: undefined })).toBeUndefined();
    expect(vaultHint({ ...desktop, permissions: [autofill('denied')], browserClients: undefined })).toBeUndefined();
  });

  it('eklenti şeridi kapatılmışsa listeyi beklemez', () => {
    const dismissed = { extension: dismissHint(undefined, now) };
    expect(vaultHint({ ...desktop, browserClients: undefined, dismissed })).toEqual({ kind: 'pair' });
  });

  it('eklenti köprüsü olmayan cihazda liste beklenmez', () => {
    expect(vaultHint({ ...alone, extensionSupported: false, browserClients: undefined })).toEqual({ kind: 'pair' });
    expect(vaultHint({ ...alone, browserClients: 0 })).toEqual({ kind: 'pair' });
  });

  it('boş kasada (İlk adımlar) ve kasadan çıkarılmış cihazda çıkmaz', () => {
    expect(vaultHint({ ...desktop, records: 0, browserClients: 0 })).toBeUndefined();
    expect(vaultHint({ ...desktop, selfRemoved: true, browserClients: 0 })).toBeUndefined();
  });

  it('kapatılınca sıradaki şerit çıkar; 14 gün sonra eklenti yine önce gelir, ikinci kapatmada bir daha çıkmaz', () => {
    const first = dismissHint(undefined, now);
    expect(vaultHint({ ...desktop, browserClients: 0, dismissed: { extension: first } })).toEqual({ kind: 'pair' });
    const later = now + HINT_REAPPEAR_DAYS * DAY;
    expect(vaultHint({ ...desktop, browserClients: 0, dismissed: { extension: first }, now: later })).toEqual({ kind: 'extension' });
    const second = dismissHint(first, later);
    expect(vaultHint({ ...desktop, paired: true, browserClients: 0, dismissed: { extension: second }, now: later + 365 * DAY })).toBeUndefined();
  });
});

describe('vaultHint: otomatik doldurma kapalı', () => {
  it('kayıtlı kasada otomatik doldurma kapalıysa ikinci cihaz şeridinden önce çıkar; kaydetme önerisi şeritte söylenir', () => {
    expect(vaultHint({ ...alone, permissions: [autofill('denied')], saveLogins: true })).toEqual({ kind: 'autofill', saveLogins: true });
    expect(vaultHint({ ...alone, paired: true, permissions: [autofill('denied')] })).toEqual({ kind: 'autofill', saveLogins: false });
  });

  it('durumu bilinmeyen izin şerit çıkarmaz; açıksa çıkmaz', () => {
    expect(vaultHint({ ...alone, paired: true, permissions: [autofill('unknown')] })).toBeUndefined();
    expect(vaultHint({ ...alone, paired: true, permissions: [autofill('granted')] })).toBeUndefined();
  });

  it('izin henüz okunmamışken sıradaki şerit de çıkmaz (önce "yalnız bu cihazda" çıkıp yerini bırakmasın)', () => {
    expect(vaultHint({ ...alone, permissions: [autofill('unknown')] })).toBeUndefined();
    expect(vaultHint({ ...alone, permissions: [autofill('granted'), chrome('unknown')] })).toBeUndefined();
    // Otomatik doldurma şeridi kapatılmış olsa da durumu bilinmezken tarayıcının şeridi sırada olabilir
    const dismissed = { autofill: dismissHint(undefined, now) };
    expect(vaultHint({ ...alone, permissions: [autofill('unknown')], dismissed })).toBeUndefined();
    // Bekleyen şeritlerin hepsi kapatılmışsa sıradaki çıkar
    const all = { autofill: dismissHint(undefined, now), browser: dismissHint(undefined, now) };
    expect(vaultHint({ ...alone, permissions: [autofill('unknown')], dismissed: all })).toEqual({ kind: 'pair' });
    // Otomatik doldurma kapalıyken tarayıcının durumu beklenmez
    expect(vaultHint({ ...alone, permissions: [autofill('denied'), chrome('unknown')], dismissed })).toEqual({ kind: 'pair' });
  });

  it("otomatik doldurma açılınca Codeyzer Pass'e sormayan tarayıcı sıraya girer", () => {
    expect(vaultHint({ ...alone, permissions: [autofill('denied'), chrome('denied')] })).toEqual({ kind: 'autofill', saveLogins: false });
    expect(vaultHint({ ...alone, permissions: [autofill('granted'), chrome('denied')] })).toEqual({
      kind: 'browser',
      browser: 'Chrome',
      target: 'com.android.chrome',
    });
    expect(vaultHint({ ...alone, paired: true, permissions: [autofill('granted'), chrome('granted')] })).toBeUndefined();
  });

  it('her şeridin kapatılması ayrıdır: kapatılan atlanır, sıradaki çıkar', () => {
    const dismissed = { autofill: dismissHint(undefined, now) };
    expect(vaultHint({ ...alone, permissions: [autofill('denied')], dismissed })).toEqual({ kind: 'pair' });
    expect(vaultHint({ ...alone, permissions: [autofill('granted'), chrome('denied')], dismissed })).toEqual({
      kind: 'browser',
      browser: 'Chrome',
      target: 'com.android.chrome',
    });
  });

  it('eklenti ve otomatik doldurma birlikteyse (Mac) önce eklenti', () => {
    expect(vaultHint({ ...desktop, permissions: [autofill('denied')], browserClients: 0 })).toEqual({ kind: 'extension' });
  });
});

describe('vaultHint: "Yedek al ya da ikinci cihaz ekle" (tek cihazlı kasanın güvencesi)', () => {
  /** "Kayıtların yalnız bu cihazda" iki kez kapatıldı: bir daha çıkmaz. */
  const pairRetired = (at: number) => ({ pair: { at, count: HINT_MAX_DISMISSALS } });
  const later = now + SAFETY_DAYS * DAY;

  it('ikinci cihaz şeridi emekli olduktan SAFETY_DAYS gün sonra, yedeği hiç yoksa çıkar', () => {
    expect(vaultHint({ ...alone, dismissed: pairRetired(now), now: later - 1 })).toBeUndefined();
    expect(vaultHint({ ...alone, dismissed: pairRetired(now), now: later })).toEqual({ kind: 'safety' });
  });

  it('ikinci cihaz şeridi hâlâ çıkabiliyorken onun yerine geçmez (o daha önce gelir)', () => {
    expect(vaultHint(alone)).toEqual({ kind: 'pair' });
    // Bir kez kapatıldı, 14 günü dolmadı: araya güvence şeridi girmez
    expect(vaultHint({ ...alone, dismissed: { pair: dismissHint(undefined, now) }, now: now + DAY })).toBeUndefined();
  });

  it('son SAFETY_DAYS günde yedek alındıysa çıkmaz; yedek eskidiyse çıkar', () => {
    expect(vaultHint({ ...alone, dismissed: pairRetired(now), now: later, lastBackupAt: later - (SAFETY_DAYS - 1) * DAY })).toBeUndefined();
    expect(vaultHint({ ...alone, dismissed: pairRetired(now), now: later, lastBackupAt: later - SAFETY_DAYS * DAY })).toEqual({ kind: 'safety' });
  });

  it('kasa başka cihazdaysa, boşsa ya da bu cihaz çıkarıldıysa çıkmaz', () => {
    const input = { ...alone, dismissed: pairRetired(now), now: later };
    expect(vaultHint({ ...input, paired: true })).toBeUndefined();
    expect(vaultHint({ ...input, records: 0 })).toBeUndefined();
    expect(vaultHint({ ...input, selfRemoved: true })).toBeUndefined();
  });

  it('kapatılınca en erken SAFETY_DAYS gün sonra yeniden çıkar; kaç kez kapatıldığına bakılmaz', () => {
    let dismissal = dismissHint(undefined, later);
    for (let round = 1; round <= 4; round++) {
      const at = dismissal.at;
      expect(vaultHint({ ...alone, dismissed: { ...pairRetired(now), safety: dismissal }, now: at + SAFETY_DAYS * DAY - 1 })).toBeUndefined();
      expect(vaultHint({ ...alone, dismissed: { ...pairRetired(now), safety: dismissal }, now: at + SAFETY_DAYS * DAY })).toEqual({ kind: 'safety' });
      dismissal = dismissHint(dismissal, at + SAFETY_DAYS * DAY);
    }
  });

  it('daha önceki bir şerit beklenirken (izin henüz okunmadı) çıkmaz; önceki şerit varsa o çıkar', () => {
    const input = { ...alone, dismissed: pairRetired(now), now: later };
    expect(vaultHint({ ...input, permissions: [autofill('unknown')] })).toBeUndefined();
    expect(vaultHint({ ...input, permissions: [autofill('denied')] })).toEqual({ kind: 'autofill', saveLogins: false });
    expect(vaultHint({ ...input, extensionSupported: true, browserClients: undefined })).toBeUndefined();
  });
});

describe('ipucu ayarları', () => {
  it('önceki sürümün ayarında yok: kapatılmamış sayılır; önceki sürümün pairHint alanı okunmaya devam eder', () => {
    expect(normalizeSettings({}).pairHint).toBeUndefined();
    expect(normalizeSettings({}).hints).toBeUndefined();
    expect(normalizeSettings(DEFAULT_SETTINGS)).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings({ pairHint: { at: now, count: 1 } }).pairHint).toEqual({ at: now, count: 1 });
  });

  it('bozuk değer ve bilinmeyen şerit yok sayılır', () => {
    expect(normalizeHintDismissal({ at: 'dün', count: 1 })).toBeUndefined();
    expect(normalizeHintDismissal({ at: now, count: 0 })).toBeUndefined();
    expect(normalizeSettings({ hints: { extension: { at: now, count: 1 }, autofill: { at: 'dün' }, pair: { at: now, count: 1 }, baska: { at: now, count: 1 } } }).hints).toEqual({
      extension: { at: now, count: 1 },
    });
    expect(normalizeSettings({ hints: 'bozuk' }).hints).toBeUndefined();
    expect(normalizeSettings({ hints: { autofill: { at: 'dün' } } }).hints).toBeUndefined();
  });

  it('güvence şeridinin kapatılması hints.safety\'de durur', () => {
    expect(normalizeSettings({ hints: { safety: { at: now, count: 3 } } }).hints).toEqual({ safety: { at: now, count: 3 } });
  });
});

describe('Kısa ekranda sıkışık kartın açıklaması (ARAYUZ_KURALLARI.md 5.14)', () => {
  it('açıklaması yapılacak işin kendisi olan şeritte açıklama görünür kalır; diğerlerinde yalnız ekran okuyucuya', () => {
    // "Ayarında 'Başka bir hizmet kullanarak otomatik doldur'u seç": düğme ayarı açar, ne seçileceğini açıklama söyler
    expect(compactKeepsDetail('browser')).toBe(true);
    // Düğmenin adı yeter ("Aç", "Eklentiyi kur", "Yeni cihaz ekle", "Yedek al")
    expect(compactKeepsDetail('autofill')).toBe(false);
    expect(compactKeepsDetail('extension')).toBe(false);
    expect(compactKeepsDetail('pair')).toBe(false);
    expect(compactKeepsDetail('safety')).toBe(false);
  });
});

describe('vaultHint: "Kasaya katıldın" kaldırıldı (2. aşama, 25 Aralık 2026: bunu eşin kartı söyler)', () => {
  it('ayarda kalan eski kapatma bir şerit doğurmaz ve okunurken atılır', () => {
    const settings = normalizeSettings({ ...DEFAULT_SETTINGS, hints: { joined: { at: now, count: 1 } } as never });
    expect(settings.hints).toBeUndefined();
    expect(vaultHint({ ...alone, paired: true })).toBeUndefined();
  });
});
