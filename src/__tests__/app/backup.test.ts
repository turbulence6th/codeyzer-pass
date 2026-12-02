// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { backupPasswordProblem, generateBackupPassword, MIN_BACKUP_PASSWORD, MIN_STRONG_BACKUP_PASSWORD } from '../../app/backup';
import { analyzePasswordStrength } from '../../utils/passwordUtils';

const KISA = 'Yedek parolası en az {count} karakter olmalı; gösterge en az “Güçlü” diyorsa {strong} karakter yeter.';
const duzey = (parola: string) => analyzePasswordStrength(parola).level;

/** Yedek parolasının kuralı ve üretici (AGENTS.md 3.13, inceleme bulgusu H9). */
describe('Yedek parolası', () => {
  it('en az 14 karakter olmalı; karakter sayılır, bayt değil', () => {
    expect(MIN_BACKUP_PASSWORD).toBe(14);
    expect(backupPasswordProblem('')).toBe(KISA);
    // İki sık kelime: gösterge "Zayıf" diyor, 14 karakterden kısa olduğu için önce uzunluk söylenir
    expect(duzey('kirmizi elma')).toBe('zayif');
    expect(backupPasswordProblem('kirmizi elma')).toBe(KISA);
    // 14 karakter, 17 bayt (UTF-8)
    expect(Array.from('Çiğ köfte 2026')).toHaveLength(14);
    expect(backupPasswordProblem('Çiğ köfte 2026')).toBeUndefined();
    expect(backupPasswordProblem('usb-bellek-2026')).toBeUndefined();
  });

  it('gösterge en az "Güçlü" diyorsa 10 karakter yetmeli; daha kısası yetmemeli', () => {
    expect(MIN_STRONG_BACKUP_PASSWORD).toBe(10);
    expect(duzey('Kz8!mq2Vr4')).toMatch(/guclu/);
    expect(backupPasswordProblem('Kz8!mq2Vr4')).toBeUndefined();
    // Dokuz rastgele karakter de güçlü sayılır ama kısadır
    expect(duzey('Kz8!mq2Vr')).toMatch(/guclu/);
    expect(backupPasswordProblem('Kz8!mq2Vr')).toBe(KISA);
    expect(backupPasswordProblem('Ab1!xY')).toBe(KISA);
  });

  it('güç göstergesinin zayıf dediği parola alınmamalı (uzun olsa da)', () => {
    const zayif = 'Bu parola kolay tahmin edilir. Sıralı ya da tekrar eden karakterlerden kaçın, kelimelerin arasına rakam ya da işaret koy.';
    expect(backupPasswordProblem('aaaaaaaaaaaaaa')).toBe(zayif);
    expect(backupPasswordProblem('12345678901234')).toBe(zayif);
    expect(backupPasswordProblem('qwertyuiopasdf')).toBe(zayif);
    // İki kelime, yalnız harf
    expect(backupPasswordProblem('kirmizielmalar')).toBe(zayif);
    // Uzun cümle ve kelimeleri ayıran işaretler geçer
    expect(backupPasswordProblem('kirmizi elmalar sever')).toBeUndefined();
    expect(backupPasswordProblem('kirmizi-elmalar-7')).toBeUndefined();
  });

  it('üretilen parola dörder karakterlik beş grup olmalı, karışan karakter içermemeli ve kuralı her zaman geçmeli', () => {
    const uretilenler = Array.from({ length: 300 }, () => generateBackupPassword());
    for (const parola of uretilenler) {
      expect(parola).toMatch(/^[a-hjkmnp-z2-9]{4}(-[a-hjkmnp-z2-9]{4}){4}$/);
      expect(backupPasswordProblem(parola)).toBeUndefined();
    }
    expect(new Set(uretilenler).size).toBe(uretilenler.length);
    // Her karakter kullanılıyor (eşit dağılım, sapma yok: 300 × 20 karakterde 31 harfin hepsi çıkar)
    expect(new Set(uretilenler.join('').replace(/-/g, '')).size).toBe(31);
  });
});
