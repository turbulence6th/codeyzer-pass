// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { RestartBudget } from '../../../desktop/src/rendererRecovery';

/**
 * Arayüz süreci kapanınca pencere yeniden yüklenir (main.ts › recoverRenderer; 29 Kasım 2026'da Mac'te süreç öldü, ana süreç
 * ayakta kaldı, eklenti zaman aşımına kadar bekledi). Burada döngü sınırı; gerçek çökme ve yeniden yükleme Electron'da.
 */
describe('arayüz sürecinin yeniden yüklenme sınırı (RestartBudget)', () => {
  it('kısa sürede en çok üç kez; ilk yüklemenin süresi dolunca yeniden', () => {
    const budget = new RestartBudget(3, 60_000);
    expect(budget.allow(0)).toBe(true);
    expect(budget.allow(1_000)).toBe(true);
    expect(budget.allow(2_000)).toBe(true);
    expect(budget.allow(3_000)).toBe(false);
    // Reddedilen deneme sayılmaz: ilk yüklemenin dakikası dolunca bir yer açılır
    expect(budget.allow(59_999)).toBe(false);
    expect(budget.allow(60_000)).toBe(true);
    expect(budget.allow(60_500)).toBe(false);
  });

  it('seyrek kapanmalarda her seferinde yeniden yüklenir', () => {
    const budget = new RestartBudget(3, 60_000);
    for (let i = 0; i < 10; i++) expect(budget.allow(i * 61_000)).toBe(true);
  });
});
