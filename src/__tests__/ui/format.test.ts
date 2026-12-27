// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { clockOffsetAmount, clockOffsetLabel, inSentence, lastBackupLabel, otpSecondsLeft, unlockIcon, unlockLabel } from '../../ui/format';
import { setLocale } from '../../i18n/locale';

describe('Kilit açma yazıları', () => {
  it("Mac'te yöntem adı yazılmaz: hangisinin sorulacağını sistemin penceresi gösterir, düğmede sadece \"Kilidi aç\"", () => {
    expect(unlockLabel('system', 'macos')).toBe('');
    expect(unlockLabel('fingerprint', 'ios')).toBe('Touch ID');
    expect(unlockLabel('passcode', 'ios')).toBe('Cihaz parolası');
    expect(unlockLabel('none', 'windows')).toBe('');
  });

  it('simge yöntemin kendisi olmalı: Face ID simgesi sadece yüz tanımada; sistemin seçtiği yöntemde kilit', () => {
    expect(unlockIcon('face')).toBe('yuz');
    expect(unlockIcon('fingerprint')).toBe('parmakIzi');
    // Mac ve Windows Hello: Touch ID, Apple Watch, parola ya da PIN olabilir, pencere seçer
    expect(unlockIcon('system')).toBe('kilit');
    expect(unlockIcon('biometric')).toBe('kilit');
    expect(unlockIcon('passcode')).toBe('kilit');
    expect(unlockIcon('none')).toBe('kilit');
  });

  it('cümle ortasında marka adları küçülmemeli, diğerleri küçük harfle başlamalı', () => {
    expect(inSentence('Touch ID')).toBe('Touch ID');
    expect(inSentence('Face ID')).toBe('Face ID');
    expect(inSentence('Windows Hello')).toBe('Windows Hello');
    expect(inSentence('Cihaz parolası')).toBe('cihaz parolası');
    expect(inSentence('Parmak izi')).toBe('parmak izi');
  });
});

describe('saat farkı', () => {
  const DAKIKA = 60_000;

  it('iki dakikadan küçük fark gösterilmemeli; kartta "Saati", pencerede yalnız miktar ve yön yazmalı', () => {
    expect(clockOffsetAmount(undefined)).toBeUndefined();
    expect(clockOffsetAmount(DAKIKA)).toBeUndefined();
    expect(clockOffsetAmount(7 * DAKIKA)).toBe('7 dk ileri');
    expect(clockOffsetAmount(-7 * DAKIKA)).toBe('7 dk geri');
    expect(clockOffsetAmount(3 * 60 * DAKIKA)).toBe('3 sa ileri');
    expect(clockOffsetAmount(47 * 60 * DAKIKA)).toBe('47 sa ileri');
    // Bir günden çok fark (eşitleme durur, inceleme bulgusu S4) günle
    expect(clockOffsetAmount(3 * 24 * 60 * DAKIKA)).toBe('3 gün ileri');
    expect(clockOffsetAmount(-2 * 24 * 60 * DAKIKA)).toBe('2 gün geri');
    expect(clockOffsetLabel(7 * DAKIKA)).toBe('Saati 7 dk ileri');
    expect(clockOffsetLabel(DAKIKA)).toBeUndefined();
  });
});

describe('son yedek (Ayarlar › Yedekleme)', () => {
  const GUN = 24 * 60 * 60_000;
  const simdi = new Date(2026, 11, 23, 15, 0).getTime();

  it('hiç alınmadıysa "hiç", sonra gün, hafta, ay ve yıl olarak söyler', () => {
    expect(lastBackupLabel(undefined, simdi)).toBe('Son yedek: hiç');
    expect(lastBackupLabel(simdi - 60_000, simdi)).toBe('Son yedek: bugün');
    expect(lastBackupLabel(simdi - GUN, simdi)).toBe('Son yedek: dün');
    expect(lastBackupLabel(simdi - 3 * GUN, simdi)).toBe('Son yedek: 3 gün önce');
    expect(lastBackupLabel(simdi - 7 * GUN, simdi)).toBe('Son yedek: 1 hafta önce');
    expect(lastBackupLabel(simdi - 20 * GUN, simdi)).toBe('Son yedek: 2 hafta önce');
    expect(lastBackupLabel(simdi - 31 * GUN, simdi)).toBe('Son yedek: 1 ay önce');
    expect(lastBackupLabel(simdi - 95 * GUN, simdi)).toBe('Son yedek: 3 ay önce');
    expect(lastBackupLabel(simdi - 400 * GUN, simdi)).toBe('Son yedek: 1 yıl önce');
    expect(lastBackupLabel(simdi - 800 * GUN, simdi)).toBe('Son yedek: 2 yıl önce');
  });

  it('saat ileri alınmışsa (gelecekteki zaman) "bugün" der', () => {
    expect(lastBackupLabel(simdi + 3 * GUN, simdi)).toBe('Son yedek: bugün');
  });

  it('İngilizcede tekil ve çoğul ayrı cümledir', () => {
    setLocale('en');
    try {
      expect(lastBackupLabel(undefined, simdi)).toBe('Last backup: never');
      expect(lastBackupLabel(simdi - 31 * GUN, simdi)).toBe('Last backup: 1 month ago');
      expect(lastBackupLabel(simdi - 95 * GUN, simdi)).toBe('Last backup: 3 months ago');
    } finally {
      setLocale('tr');
    }
  });
});

describe('doğrulama kodunun kalan süresi', () => {
  it('halkanın yanında kısa yazı: "12 sn"; İngilizcede "12s"', () => {
    expect(otpSecondsLeft(12)).toBe('12 sn');
    expect(otpSecondsLeft(5)).toBe('5 sn');
    setLocale('en');
    try {
      expect(otpSecondsLeft(12)).toBe('12s');
    } finally {
      setLocale('tr');
    }
  });
});

describe('Saat', () => {
  it("saati dilin kısa biçimiyle yazar: İngilizcede başta sıfır yok (3:01 PM), Türkçede 09:05 (27 Aralık 2026, site görselinde 'today 03:01 PM')", async () => {
    const { momentLabel } = await import('../../ui/format');
    const { setLanguage } = await import('../../i18n/locale');
    const sabah = new Date(2026, 11, 27, 9, 5).getTime();
    const ogleden = new Date(2026, 11, 27, 15, 1).getTime();
    try {
      // Sistemin bölgesi ABD (görsel üretimi de en-US'le çeker)
      setLanguage('en', 'en-US');
      expect(momentLabel(ogleden, ogleden + 60_000)).toContain('3:01 PM');
      expect(momentLabel(ogleden, ogleden + 60_000)).not.toContain('03:01');
      setLanguage('tr', 'tr-TR');
      expect(momentLabel(sabah, sabah + 60_000)).toContain('09:05');
    } finally {
      setLanguage('tr');
    }
  });
});
