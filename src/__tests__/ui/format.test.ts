// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { clockOffsetAmount, clockOffsetLabel, inSentence, unlockIcon, unlockLabel } from '../../ui/format';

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
