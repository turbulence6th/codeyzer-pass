import { describe, expect, it } from 'vitest';
import type { UiPlatform } from '../../services/uiPlatform';
import { belowTopInset, createAppTheme } from '../../ui/theme/theme';
import { colors } from '../../ui/theme/tokens';

// Tema çizilmeden denetlenir (bölüm 9.3: arayüz çizim testi yok); görünüşü ekran görüntüsü ve ölçümle denetlenir
const PLATFORMS: UiPlatform[] = ['ios', 'android', 'macos', 'windows', 'linux', 'chrome', 'web'];

const baseline = (ui: UiPlatform) => createAppTheme(ui).components?.MuiCssBaseline?.styleOverrides as Record<string, unknown>;

describe('tema', () => {
  it.each(PLATFORMS)('%s: düğme ve form öğeleri uygulamanın yazı tipini devralır (inceleme bulgusu A4)', (ui) => {
    // Tarayıcı bu öğelere kendi yazı tipini verir (Mac'te Arial): ButtonBase ile çizilen satırlar Manrope'la çıkmıyordu.
    // Sadece aile devralınır: boyut ve satır yüksekliği satırların kendi ayarında kalır (düzen değişmesin)
    expect(baseline(ui)['button, input, select, textarea']).toEqual({ fontFamily: 'inherit' });
  });

  it.each(PLATFORMS)('%s: klavyeyle odaklanan her düğmede odak izi görünür (inceleme bulgusu A5)', (ui) => {
    // MUI'nin odak göstergesi dalgadır: macOS ve iOS'ta dalga kapalı, ButtonBase satırlarında hiçbir platformda yok.
    // İz düğmenin içine çizilir: taşanı kesen kartlardaki (ayar ve ayrıntı satırları) satırlarda da görünsün
    const theme = createAppTheme(ui);
    const root = theme.components?.MuiButtonBase?.styleOverrides?.root as Record<string, unknown>;
    expect(root['&.Mui-focusVisible']).toEqual({ outline: `2px solid ${colors.primaryText}`, outlineOffset: -2 });
    // Tek iz: düğmenin odak dalgası (Windows ve Android'de) çizginin üstüne ikinci bir gösterge eklemesin
    expect(theme.components?.MuiButton?.defaultProps?.disableFocusRipple).toBe(true);
  });

  it.each(PLATFORMS)('%s: bildirim satırının boş kısmı dokunmayı yutmaz (inceleme bulgusu A6)', (ui) => {
    // notistack her bildirimi kabın genişliğinde bir satıra koyar ve satıra satır içi stille pointer-events: all verir:
    // mobilde bildirimin yanındaki boşluğa (alt menünün görünen öğelerine) dokunmak bildirime gidiyordu. Satır dokunmayı
    // geçirir (satır içi stili ancak !important geçer); bildirimin kendisi (Toast) dokunmayı alır
    expect(baseline(ui)['.notistack-SnackbarContainer > div']).toEqual({ pointerEvents: 'none !important' });
  });
  it('üst pay: telefonda güvenli alan, masaüstünde başlık çubuğu (inceleme bulgusu A3)', () => {
    // Pencere 960 px'ten darken masaüstü mobil düzene geçer; içerik başlık çubuğunun (sistem düğmeleri ve sürükleme
    // şeridi) altından başlamalı: Windows'ta formun kapat düğmesi pencerenin kapat düğmesinin altına, Mac'te düğmeler
    // sürükleme şeridinin altına giriyordu. Güvenli alan masaüstünde 0, telefonda başlık çubuğu yok
    for (const ui of ['ios', 'android', 'chrome', 'web'] as const) expect(createAppTheme(ui).platform.topInset).toBe('env(safe-area-inset-top)');
    expect(createAppTheme('macos').platform.topInset).toBe('max(env(safe-area-inset-top), 52px)');
    expect(createAppTheme('windows').platform.topInset).toBe('max(env(safe-area-inset-top), 40px)');
    // Linux'ta yükseklik Electron'un bildirdiği pencere düğmesi alanından
    expect(createAppTheme('linux', { left: 0, right: 120, height: 36 }).platform.topInset).toBe('max(env(safe-area-inset-top), 36px)');
    expect(belowTopInset(16)(createAppTheme('windows'))).toBe('calc(max(env(safe-area-inset-top), 40px) + 16px)');
  });

  it.each(PLATFORMS)('%s: ortada açılan pencere de üst payın altında kalır', (ui) => {
    const theme = createAppTheme(ui);
    const paper = theme.components?.MuiDialog?.styleOverrides?.paper as Record<string, Record<string, string>>;
    expect(paper['&:not(.MuiDialog-paperFullScreen)'].marginTop).toBe(`calc(${theme.platform.topInset} + 32px)`);
    expect(paper['&:not(.MuiDialog-paperFullScreen)'].maxHeight).toBe(`calc(100% - 64px - ${theme.platform.topInset} - env(safe-area-inset-bottom))`);
  });
});
