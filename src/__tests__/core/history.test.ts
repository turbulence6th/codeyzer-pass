// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { HybridLogicalClock } from '@/core/hlc';
import { covers, historyOf, MAX_HISTORY, nextHistory } from '@/core/sync/history';

const damga = (nodeId: string, wallMs: number, counter = 0) => HybridLogicalClock.format({ wallMs, counter, nodeId });

describe('Kayıt halinin geçmişi (inceleme bulgusu S7)', () => {
  describe('nextHistory: yerel yazma', () => {
    it('yeni kayıtta yalnız kendi damgası olmalı', () => {
      expect(nextHistory([], damga('mac', 10))).toEqual([damga('mac', 10)]);
    });

    it('üstüne yazılan halin girdileri kalmalı, yazanın eski girdisi yenisiyle değişmeli', () => {
      const base = [damga('iphone', 20), damga('mac', 10)];

      expect(nextHistory(base, damga('mac', 30))).toEqual([damga('mac', 30), damga('iphone', 20)]);
    });

    it('en çok MAX_HISTORY girdi kalmalı; düşen en eskiler olmalı', () => {
      const base = Array.from({ length: MAX_HISTORY }, (_, index) => damga(`cihaz${index}`, 100 + index));

      const history = nextHistory(base, damga('yeni', 1000));

      expect(history).toHaveLength(MAX_HISTORY);
      expect(history[0]).toBe(damga('yeni', 1000));
      expect(history).not.toContain(damga('cihaz0', 100));
      expect(history).toContain(damga('cihaz1', 101));
    });
  });

  describe('historyOf: gelen ya da diskten okunan geçmiş', () => {
    it('halin kendi damgası olmayan geçmiş geçersiz olmalı (başka hale ait ya da bozuk)', () => {
      expect(historyOf([damga('mac', 10)], damga('mac', 20))).toBeUndefined();
      expect(historyOf([damga('iphone', 10)], damga('mac', 20))).toBeUndefined();
    });

    it('geçmiş olmayan ya da dizi olmayan değer geçersiz olmalı (önceki sürüm)', () => {
      expect(historyOf(undefined, damga('mac', 10))).toBeUndefined();
      expect(historyOf('bozuk', damga('mac', 10))).toBeUndefined();
      expect(historyOf({ mac: 10 }, damga('mac', 10))).toBeUndefined();
    });

    it('halin damgasından yeni girdi atılmalı: sonraki değişiklik geçmişte olamaz', () => {
      const hal = damga('mac', 50);

      expect(historyOf([hal, damga('iphone', 40), damga('tablet', 60)], hal)).toEqual([hal, damga('iphone', 40)]);
    });

    it('geçersiz girdiler atılmalı, cihaz başına en yenisi kalmalı, en yeniden eskiye sıralanmalı', () => {
      const hal = damga('mac', 50);

      const history = historyOf([damga('iphone', 10), 'bozuk', 7, damga('iphone', 30), hal, damga('tablet', 20)], hal);

      expect(history).toEqual([hal, damga('iphone', 30), damga('tablet', 20)]);
    });

    it('çok uzun geçmiş bozuk sayılmalı; sınırı aşmayan uzun geçmiş en yenilerine kırpılmalı', () => {
      const hal = damga('mac', 10_000);
      const uzun = Array.from({ length: 300 }, (_, index) => damga(`c${index}`, index + 1));
      const sinirda = [hal, ...Array.from({ length: 40 }, (_, index) => damga(`c${index}`, index + 1))];

      expect(historyOf([hal, ...uzun], hal)).toBeUndefined();
      const kirpilmis = historyOf(sinirda, hal);
      expect(kirpilmis).toHaveLength(MAX_HISTORY);
      expect(kirpilmis?.[0]).toBe(hal);
    });
  });

  describe('covers: hal o değişikliği içeriyor mu', () => {
    it('aynı cihazın aynı ya da daha yeni damgası varsa içermeli', () => {
      const history = [damga('iphone', 30), damga('mac', 20)];

      expect(covers(history, damga('mac', 20))).toBe(true);
      expect(covers(history, damga('mac', 10))).toBe(true);
    });

    it('cihazın daha eski damgası varsa ya da hiç girdisi yoksa içermemeli', () => {
      const history = [damga('iphone', 30), damga('mac', 20)];

      expect(covers(history, damga('mac', 21))).toBe(false);
      expect(covers(history, damga('mac', 20, 1))).toBe(false);
      expect(covers(history, damga('tablet', 5))).toBe(false);
    });
  });
});
