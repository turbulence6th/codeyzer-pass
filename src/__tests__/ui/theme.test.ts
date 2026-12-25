import { describe, expect, it } from 'vitest';
import type { UiPlatform } from '../../services/uiPlatform';
import { belowTopInset, createAppTheme } from '../../ui/theme/theme';
import { accent, colors } from '../../ui/theme/tokens';
import { contrastRatio } from '../../ui/theme/contrast';
import { surface } from '../../ui/theme/styles';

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
    // İzin rengi vurgu değişkeninden: odaksız macOS penceresinde griye döner (5.6)
    expect(root['&.Mui-focusVisible']).toEqual({ outline: `2px solid ${accent.ring}`, outlineOffset: -2 });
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

  it.each(PLATFORMS)('%s: girdinin yer tutucusu girilen değerden belirgin sönük, kendi rengiyle (MUI\'nin yarı saydamlığı değil)', (ui) => {
    // MUI yer tutucuyu yazının rengiyle %50 saydam çizer; temanın genel kuralı (input::placeholder) onu geçemiyordu:
    // "Trendyol", "deniz@ornek.com" girilmiş değer gibi görünüyordu
    const input = createAppTheme(ui).components?.MuiInputBase?.styleOverrides?.input as Record<string, unknown>;
    expect(input['&::placeholder']).toEqual({ color: colors.placeholder, opacity: 1 });
    expect(baseline(ui)['input::placeholder, textarea::placeholder']).toEqual({ color: colors.placeholder, opacity: 1 });
  });
});

describe('renk karşıtlığı', () => {
  it("WCAG'in formülüyle hesaplanır", () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrastRatio('#FFFFFF', '#000000')).toBeCloseTo(21, 5);
    expect(contrastRatio('#777777', '#777777')).toBeCloseTo(1, 5);
    // WebAIM'in hesaplayıcısıyla aynı: #767676 beyaz üstünde 4.54
    expect(contrastRatio('#767676', '#FFFFFF')).toBeCloseTo(4.54, 2);
  });

  it('girdinin kenarı çevresindeki zeminden en az 3:1 ayrılır (WCAG 1.4.11)', () => {
    // Girdiler kartın (yüzey) ve sayfanın ya da pencerenin (gece) üstünde durur; eski kenar (#2A2F37) yüzeyle 1.3:1'di
    for (const ground of [colors.surface, colors.ground]) expect(contrastRatio(colors.inputBorder, ground)).toBeGreaterThanOrEqual(3);
    // Kartların ve ayırıcıların kenarı süs: sakin kalır, girdinin kenarından sönüktür
    expect(contrastRatio(colors.border, colors.surface)).toBeLessThan(contrastRatio(colors.inputBorder, colors.surface));
  });

  it('ortak girdi ve arama kutusu girdi kenarını kullanır', () => {
    expect(surface.input.border).toBe(`1px solid ${colors.inputBorder}`);
    expect(surface.searchField.border).toBe(`1px solid ${colors.inputBorder}`);
  });

  it('yer tutucu okunur ama girilen yazıdan ve etiketten belirgin sönük', () => {
    // Yer tutucu örnektir ("ör. Trendyol"), alanın adı her zaman üstündeki etikette yazar. Okunur: metin gibi WCAG 1.4.3'ün
    // 4.5:1'i, girdinin zemininde (yükselti) ve arama kutusunun zemininde (yüzey; 23 Aralık 2026, önceden 3.7:1)
    for (const ground of [colors.elevated, colors.surface]) expect(contrastRatio(colors.placeholder, ground)).toBeGreaterThanOrEqual(4.5);
    // Sönük: girilen yazı yer tutucudan belirgin parlak (MUI'nin yarı saydam yer tutucusu girilmiş değer gibi görünüyordu, UX
    // denetimi); girilmiş değerden ayrılmayı "ör." öneki de söyler. Etiketten (muted) de sönük
    expect(contrastRatio(colors.text, colors.placeholder)).toBeGreaterThanOrEqual(2.8);
    expect(contrastRatio(colors.muted, colors.elevated)).toBeGreaterThan(contrastRatio(colors.placeholder, colors.elevated));
  });
});
