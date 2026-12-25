import { describe, expect, it } from 'vitest';
import { cappedFontSize, rootTextScale, scaledFontSize, scaledLineHeight, TEXT_SCALE_VAR } from '../../ui/theme/textScale';
import { createAppTheme } from '../../ui/theme/theme';

describe('sistemin yazı boyutu', () => {
  it('arayüzün ölçeği sistemin ölçeğidir, düzen bozulmasın diye 0.9–1.4 arasında', () => {
    expect(rootTextScale(1)).toBe(1);
    expect(rootTextScale(1.12)).toBe(1.12);
    // iPhone "En küçük" (14/17) ve Android "Küçük" (0.85) 0.9'da durur
    expect(rootTextScale(14 / 17)).toBe(0.9);
    expect(rootTextScale(0.85)).toBe(0.9);
    // Erişilebilirlik boyutları (iPhone 3.1×'e, Android 2×'e kadar) 1.4'te durur
    expect(rootTextScale(23 / 17)).toBe(1.35);
    expect(rootTextScale(2)).toBe(1.4);
    expect(rootTextScale(53 / 17)).toBe(1.4);
  });

  it('bilinmeyen ya da bozuk değer ölçeği değiştirmez', () => {
    for (const value of [undefined, Number.NaN, Number.POSITIVE_INFINITY, 0, -1]) expect(rootTextScale(value)).toBe(1);
  });

  it('yazı boyutu ve px satır yüksekliği ölçek değişkeniyle çarpılır; birimsiz satır yüksekliği zaten yazıyla büyür', () => {
    expect(scaledFontSize(15)).toBe(`calc(15px * var(${TEXT_SCALE_VAR}, 1))`);
    expect(scaledFontSize('13px')).toBe(`calc(13px * var(${TEXT_SCALE_VAR}, 1))`);
    expect(scaledFontSize('inherit')).toBe('inherit');
    expect(scaledFontSize('1.2em')).toBe('1.2em');
    expect(scaledLineHeight('22px')).toBe(`calc(22px * var(${TEXT_SCALE_VAR}, 1))`);
    expect(scaledLineHeight(1.4)).toBe(1.4);
    expect(scaledLineHeight('normal')).toBe('normal');
  });

  it('temanın sx yazı boyutları ve bileşen yazıları ölçeklenir (240 yerdeki sabit px elle değişmez)', () => {
    const theme = createAppTheme('ios');
    expect(theme.unstable_sx({ fontSize: 15, lineHeight: '22px' })).toEqual({
      fontSize: `calc(15px * var(${TEXT_SCALE_VAR}, 1))`,
      lineHeight: `calc(22px * var(${TEXT_SCALE_VAR}, 1))`,
    });
    const button = theme.components?.MuiButton?.styleOverrides?.root as Record<string, unknown>;
    expect(button.fontSize).toBe(scaledFontSize(15));
    const item = theme.components?.MuiMenuItem?.styleOverrides?.root as Record<string, unknown>;
    expect(item.fontSize).toBe(scaledFontSize(15));
  });
});

describe('sınırlı yazı büyümesi', () => {
  it('dar yuvadaki yazı sistemin ölçeğiyle en çok verilen kata kadar büyür (alt menünün etiketleri)', () => {
    expect(cappedFontSize(12, 1.15)).toBe(`calc(12px * min(var(${TEXT_SCALE_VAR}, 1), 1.15))`);
  });
});
