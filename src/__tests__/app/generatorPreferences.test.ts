// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, normalizeSettings } from '../../app/settings';
import { DEFAULT_GENERATOR_PREFERENCES } from '../../utils/passwordGenerator';

describe('üreticinin son ayarları (cihaza özel ayar)', () => {
  it('önceki sürümün ayarında yok: alan eklenmez, üretici varsayılanla açılır', () => {
    expect(normalizeSettings({ autoLockMinutes: 5 })).not.toHaveProperty('generator');
    expect(DEFAULT_SETTINGS).not.toHaveProperty('generator');
  });

  it('kaydedilen ayar okunur, bozuk alanları düzeltilir', () => {
    const settings = normalizeSettings({ generator: { kind: 'pin', pinLength: 8, length: 30, symbols: false } });
    expect(settings.generator).toEqual({ ...DEFAULT_GENERATOR_PREFERENCES, kind: 'pin', pinLength: 8, length: 30, symbols: false });
    expect(normalizeSettings({ generator: { kind: 'pin', pinLength: 99 } }).generator).toEqual({ ...DEFAULT_GENERATOR_PREFERENCES, kind: 'pin', pinLength: 12 });
  });

  it('nesne olmayan değer yok sayılır', () => {
    expect(normalizeSettings({ generator: 'pin' })).not.toHaveProperty('generator');
    expect(normalizeSettings({ generator: null })).not.toHaveProperty('generator');
  });
});
