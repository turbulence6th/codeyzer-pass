// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { dialogPhase, resetsContent } from '../../ui/dialogPhase';

describe('pencerenin evresi', () => {
  it('açık, kapanıyor (çıkış geçişi sürüyor) ya da kayboldu', () => {
    expect(dialogPhase(true, false)).toBe('open');
    expect(dialogPhase(false, false)).toBe('closing');
    expect(dialogPhase(false, true)).toBe('closed');
  });

  it('değerler açılınca ve pencere kaybolunca sıfırlanır; kapanırken değil (pencere boşalarak kaybolmaz)', () => {
    expect(resetsContent('open')).toBe(true);
    expect(resetsContent('closing')).toBe(false);
    expect(resetsContent('closed')).toBe(true);
  });
});
