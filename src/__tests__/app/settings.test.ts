// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { AUTO_LOCK_CHOICES, autoLockChoice, autoLockUpdate, DEFAULT_SETTINGS, idleLockMinutes, LEAVE_IDLE_MINUTES, normalizeSettings } from '../../app/settings';

const now = Date.UTC(2026, 11, 23);

describe('otomatik kilit: "Uygulamadan çıkınca"', () => {
  it('varsayılan değişmez: 5 dakika, uygulamadan çıkınca kilitlemez', () => {
    expect(DEFAULT_SETTINGS.autoLockMinutes).toBe(5);
    expect(DEFAULT_SETTINGS.lockOnLeave).toBeUndefined();
    expect(autoLockChoice(DEFAULT_SETTINGS)).toBe(5);
  });

  it('önceki sürümün ayarında yok: kapalı; yalnız açıkça true açar', () => {
    expect(normalizeSettings({ autoLockMinutes: 15 }).lockOnLeave).toBeUndefined();
    expect(normalizeSettings({ lockOnLeave: 'evet' }).lockOnLeave).toBeUndefined();
    expect(normalizeSettings({ lockOnLeave: false }).lockOnLeave).toBeUndefined();
    expect(normalizeSettings({ lockOnLeave: true }).lockOnLeave).toBe(true);
  });

  it('seçenekler listede önce gelir; seçim ayara ve ayar seçime çevrilir', () => {
    expect(AUTO_LOCK_CHOICES).toEqual(['leave', 1, 5, 15, 60, 0]);
    expect(autoLockUpdate('leave')).toEqual({ lockOnLeave: true });
    expect(autoLockUpdate(15)).toEqual({ autoLockMinutes: 15, lockOnLeave: false });
    expect(autoLockChoice(normalizeSettings({ autoLockMinutes: 15, lockOnLeave: true }))).toBe('leave');
    expect(autoLockChoice(normalizeSettings({ autoLockMinutes: 15 }))).toBe(15);
  });

  it('dakika ayarı korunur: önceki sürüme dönen cihaz hareketsizlik süresini okumaya devam eder', () => {
    const settings = normalizeSettings({ ...DEFAULT_SETTINGS, autoLockMinutes: 15, ...autoLockUpdate('leave') });
    expect(settings.autoLockMinutes).toBe(15);
  });
});

describe('hareketsizlik süresi (idleLockMinutes)', () => {
  it('dakika seçiliyken o süre; kapalıyken 0', () => {
    expect(idleLockMinutes({ autoLockMinutes: 15 })).toBe(15);
    expect(idleLockMinutes({ autoLockMinutes: 0 })).toBe(0);
  });

  it('"Uygulamadan çıkınca" seçiliyken de sayılır: saklanan dakikadan bağımsız 5 dakika (masaüstünde açık bırakılan pencere)', () => {
    expect(LEAVE_IDLE_MINUTES).toBe(5);
    expect(idleLockMinutes({ autoLockMinutes: 60, lockOnLeave: true })).toBe(5);
    expect(idleLockMinutes({ autoLockMinutes: 0, lockOnLeave: true })).toBe(5);
    expect(idleLockMinutes({ autoLockMinutes: 1, lockOnLeave: true })).toBe(5);
  });
});

describe('son yedeğin zamanı', () => {
  it('önceki sürümün ayarında yok: hiç yedek alınmamış sayılır', () => {
    expect(normalizeSettings({}).lastBackupAt).toBeUndefined();
    expect(normalizeSettings(DEFAULT_SETTINGS)).toEqual(DEFAULT_SETTINGS);
  });

  it('geçerli zaman okunur; bozuk değer yok sayılır', () => {
    expect(normalizeSettings({ lastBackupAt: now }).lastBackupAt).toBe(now);
    expect(normalizeSettings({ lastBackupAt: 'dün' }).lastBackupAt).toBeUndefined();
    expect(normalizeSettings({ lastBackupAt: Number.NaN }).lastBackupAt).toBeUndefined();
    expect(normalizeSettings({ lastBackupAt: -5 }).lastBackupAt).toBeUndefined();
  });
});
