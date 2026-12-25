import { afterEach, describe, expect, it } from 'vitest';
import type { UiPlatform } from '../../services/uiPlatform';
import { createAppTheme, platformLook } from '../../ui/theme/theme';
import { accent, colors, fonts, inactiveAccent } from '../../ui/theme/tokens';
import { radius } from '../../ui/theme/styles';

// Masaüstünde platforma özgü stil (ARAYUZ_KURALLARI.md 5.6; 25 Aralık 2026): yazı tipi, köşeler, odaksız pencere.
// Tema çizilmeden denetlenir (9.3); görünüşü başsız Chromium'da ekran görüntüsüyle denetlendi
const PHONE_AND_WEB: UiPlatform[] = ['ios', 'android', 'chrome', 'web'];
const DESKTOP: UiPlatform[] = ['macos', 'windows', 'linux'];

const withElectron = <T>(fn: () => T): T => {
  (window as unknown as { codeyzerDesktop?: object }).codeyzerDesktop = {};
  try {
    return fn();
  } finally {
    delete (window as unknown as { codeyzerDesktop?: object }).codeyzerDesktop;
  }
};

afterEach(() => {
  delete (window as unknown as { codeyzerDesktop?: object }).codeyzerDesktop;
});

describe('yazı tipi', () => {
  it('masaüstü sistemin yazısını kullanır', () => {
    expect(platformLook('macos').fontFamily).toBe("-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Helvetica Neue', sans-serif");
    expect(platformLook('windows').fontFamily).toBe("'Segoe UI Variable Text', 'Segoe UI Variable', 'Segoe UI', system-ui, sans-serif");
    expect(platformLook('linux').fontFamily).toBe("system-ui, 'Ubuntu Sans', 'Adwaita Sans', Cantarell, 'Noto Sans', 'DejaVu Sans', sans-serif");
  });

  it.each(PHONE_AND_WEB)('%s: marka yazısında (Manrope) kalır', (ui) => {
    expect(platformLook(ui).fontFamily).toBe(fonts.sans);
  });

  it.each([...DESKTOP, ...PHONE_AND_WEB])('%s: tema yazı tipini tablodan alır, sırlar eş aralıklı kalır', (ui) => {
    const theme = createAppTheme(ui);
    expect(theme.typography.fontFamily).toBe(platformLook(ui).fontFamily);
    expect(fonts.mono).toContain('JetBrains Mono');
  });
});

describe('köşeler', () => {
  it('masaüstünde sistemin ölçüsü: kart, pencere, denetim, küçük kutu', () => {
    expect(platformLook('macos').radii).toEqual({ card: 12, dialog: 12, control: 8, small: 8 });
    expect(platformLook('windows').radii).toEqual({ card: 8, dialog: 8, control: 4, small: 4 });
    expect(platformLook('linux').radii).toEqual({ card: 12, dialog: 12, control: 6, small: 6 });
  });

  it.each(PHONE_AND_WEB)('%s: tablo yok, her bileşen bugünkü kendi değerinde kalır', (ui) => {
    expect(platformLook(ui).radii).toBeNull();
    expect(radius('card', 18)(createAppTheme(ui))).toBe('18px');
    expect(radius('control', 12)(createAppTheme(ui))).toBe('12px');
  });

  it('yardımcı bileşenin seçtiği türü temadan okur', () => {
    expect(radius('card', 18)(createAppTheme('macos'))).toBe('12px');
    expect(radius('dialog', 20)(createAppTheme('windows'))).toBe('8px');
    expect(radius('control', 12)(createAppTheme('linux'))).toBe('6px');
    expect(radius('small', 10)(createAppTheme('windows'))).toBe('4px');
  });

  it('MUI düğmesi, menüsü ve penceresi temada bağlıdır', () => {
    const theme = createAppTheme('windows');
    const button = theme.components?.MuiButton?.styleOverrides?.root as Record<string, unknown>;
    expect(button.borderRadius).toBe(4);
    const menu = theme.components?.MuiMenu?.styleOverrides?.paper as Record<string, unknown>;
    expect(menu.borderRadius).toBe(8);
    const dialog = theme.components?.MuiDialog?.styleOverrides?.paper as Record<string, unknown>;
    expect(dialog.borderRadius).toBe(8);
    expect(theme.shape.borderRadius).toBe(4);
  });

  it.each(PHONE_AND_WEB)('%s: MUI bileşenlerinin köşeleri bugünkü gibi', (ui) => {
    const theme = createAppTheme(ui);
    const button = theme.components?.MuiButton?.styleOverrides?.root as Record<string, unknown>;
    expect(button.borderRadius).toBe(14);
    const menu = theme.components?.MuiMenu?.styleOverrides?.paper as Record<string, unknown>;
    expect(menu.borderRadius).toBe(14);
    const dialog = theme.components?.MuiDialog?.styleOverrides?.paper as Record<string, unknown>;
    expect(dialog.borderRadius).toBeUndefined();
    expect(theme.shape.borderRadius).toBe(12);
  });
});

describe('odaksız pencere', () => {
  it('yalnız Electron penceresinde macOS vurguyu grileştirir', () => {
    for (const ui of [...DESKTOP, ...PHONE_AND_WEB]) expect(platformLook(ui).dimsWhenInactive).toBe(false);
    withElectron(() => {
      expect(platformLook('macos').dimsWhenInactive).toBe(true);
      expect(platformLook('windows').dimsWhenInactive).toBe(false);
      expect(platformLook('linux').dimsWhenInactive).toBe(false);
    });
  });

  it('vurgu renkleri değişkenden okunur, değişken yoksa bugünkü renk', () => {
    expect(accent.fill).toBe(`var(--cz-accent, ${colors.primary})`);
    expect(accent.fillHover).toBe(`var(--cz-accent-hover, ${colors.primaryHover})`);
    expect(accent.tint).toBe(`var(--cz-accent-tint, ${colors.primaryTint})`);
    expect(accent.text).toBe(`var(--cz-accent-text, ${colors.primaryText})`);
    expect(accent.textLight).toBe(`var(--cz-accent-light, ${colors.primaryLight})`);
    expect(accent.border).toBe(`var(--cz-accent-border, ${colors.primary})`);
    expect(accent.ring).toBe(`var(--cz-accent-ring, ${colors.primaryText})`);
  });

  it('odaksız pencerenin kuralı her vurgu değişkenini griye çevirir', () => {
    expect(inactiveAccent).toEqual({
      '--cz-accent': '#4A4F58',
      '--cz-accent-hover': '#4A4F58',
      '--cz-accent-tint': '#2A2F37',
      '--cz-accent-text': '#D5D9E0',
      '--cz-accent-light': '#D5D9E0',
      '--cz-accent-border': '#6A707A',
      '--cz-accent-ring': '#6A707A',
    });
    const baseline = createAppTheme('macos').components?.MuiCssBaseline?.styleOverrides as Record<string, unknown>;
    expect(baseline['html[data-window-inactive="true"]']).toEqual(inactiveAccent);
  });

  it('dolu düğme ve odak izi değişkeni kullanır; bağlantı ve metin düğmesi değişmez', () => {
    const theme = createAppTheme('macos');
    const root = theme.components?.MuiButtonBase?.styleOverrides?.root as Record<string, unknown>;
    expect(root['&.Mui-focusVisible']).toEqual({ outline: `2px solid ${accent.ring}`, outlineOffset: -2 });
    const variants = (theme.components?.MuiButton?.styleOverrides?.root as { variants: { props: object; style: Record<string, unknown> }[] }).variants;
    const contained = variants.find((v) => JSON.stringify(v.props) === '{"variant":"contained"}')!;
    expect(contained.style.backgroundColor).toBe(accent.fill);
    const textVariant = variants.find((v) => JSON.stringify(v.props) === '{"variant":"text"}')!;
    expect(textVariant.style.color).toBe(colors.primaryText);
    const baseline = theme.components?.MuiCssBaseline?.styleOverrides as Record<string, unknown>;
    expect(baseline.a).toEqual({ color: colors.primaryText });
  });
});
