import { createTheme, Theme } from '@mui/material/styles';
import { UiPlatform } from '../../services/uiPlatform';
import { getPlatformType, PlatformType } from '../../utils/platformUtil';
import { accent, colors, fonts, inactiveAccent } from './tokens';
import { MIN_TOUCH } from './styles';
import { scaledFontSize, scaledLineHeight, TEXT_SCALE_VAR } from './textScale';
import type { WindowControls } from './windowControls';

/**
 * Platforma göre görünüm farkları. Marka renkleri ve bileşenler ortak; burada sadece işletim sisteminin
 * beklentisine uyan ayrıntılar değişir. Yeni bir fark (renk tonu, köşe, yazı) bu tabloya eklenir.
 */
export interface PlatformLook {
  ui: UiPlatform;
  /**
   * Masaüstünde pencere başlık alanı: macOS'ta soldaki, Windows'ta sağdaki sistem düğmeleri için pay; Linux'ta düğmeler
   * masaüstünün düzenine göre sağda ya da soldadır.
   */
  titleBar: { height: number; reserveLeft: number; reserveRight: number };
  /**
   * Ekranın üst kenarında içeriğin girmediği pay (CSS uzunluğu): telefonda saatin ve çentiğin güvenli alanı, masaüstünde
   * pencerenin başlık çubuğu (sistem düğmeleri ve sürükleme şeridi, WindowDragRegion). Mobil düzen (pencere 960 px'ten
   * darken) ve tam ekran pencereler içeriği bunun altından başlatır (inceleme bulgusu A3: dar masaüstü penceresinde içerik
   * başlık çubuğunun altına giriyordu).
   */
  topInset: string;
  /** Kısayol etiketlerindeki değiştirici tuş. */
  modKey: '⌘' | 'Ctrl';
  /**
   * Pencere zemini saydam: macOS vibrancy ve Windows Mica sadece gerçek Electron penceresinde vardır.
   * Tarayıcıdaki ?arayuz= önizlemesinde kapalıdır, yoksa saydam alanlardan sayfanın beyazı görünür.
   */
  translucent: boolean;
  /** Kenar çubuğu zemini: saydam pencerede yarı saydam, değilse koyu ton. */
  sidebarBackground: string;
  /**
   * İnce özel kaydırma çubuğu (masaüstü). Mobil sistemin kendi çubuğunu kullanır. macOS'un kendi çubuğu farede (ya da
   * "her zaman göster" ayarında) koyu arayüzde açık renkli, düz bir çubuktu: Mac de Windows'takini kullanır.
   */
  thinScrollbars: boolean;
  /**
   * Arayüzün yazı tipi: masaüstünde sistemin yazısı (macOS SF, Windows Segoe UI Variable, Linux masaüstünün yazısı),
   * telefonda, eklentide ve web'de marka yazısı Manrope. Sırlar ve kodlar her yerde JetBrains Mono'da, "Codeyzer Pass"
   * kelime işareti her yerde Manrope'ta kalır (5.6).
   */
  fontFamily: string;
  /**
   * Köşe yarıçapları (px), bileşen türüne göre: kart ve panel, pencere ve menü, denetim (düğme, girdi, satır, rozet),
   * küçük kutu (avatar, simge karosu). Masaüstünde sistemin ölçüsü; telefonda, eklentide ve web'de `null`: her bileşen
   * bugünkü kendi değerinde kalır (`radius(tür, bugünkü)`, styles.ts). Hap biçimleri (çipler, anahtar) tabloya girmez.
   */
  radii: Radii | null;
  /** Odaksız pencerede vurgu renkleri griye döner (yalnız macOS'ta, gerçek Electron penceresinde; windowActivation.ts). */
  dimsWhenInactive: boolean;
}

export interface Radii {
  card: number;
  dialog: number;
  control: number;
  small: number;
}

/** Masaüstünün sistem yazıları; sıra yedeklerin sırasıdır (Windows 10'da Segoe UI Variable yok: Segoe UI). */
const SYSTEM_FONTS = {
  macos: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Helvetica Neue', sans-serif",
  windows: "'Segoe UI Variable Text', 'Segoe UI Variable', 'Segoe UI', system-ui, sans-serif",
  linux: "system-ui, 'Ubuntu Sans', 'Adwaita Sans', Cantarell, 'Noto Sans', 'DejaVu Sans', sans-serif",
} as const;

/** Masaüstünün köşeleri: macOS Sonoma/Sequoia, Windows 11 (Fluent), GNOME (libadwaita). */
const SYSTEM_RADII: Record<'macos' | 'windows' | 'linux', Radii> = {
  macos: { card: 12, dialog: 12, control: 8, small: 8 },
  windows: { card: 8, dialog: 8, control: 4, small: 4 },
  linux: { card: 12, dialog: 12, control: 6, small: 6 },
};

declare module '@mui/material/styles' {
  interface Theme {
    platform: PlatformLook;
  }
  interface ThemeOptions {
    platform?: PlatformLook;
  }
}

const isMacLike = () => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.userAgent);

/** Üst pay: güvenli alanla başlık çubuğundan büyüğü (masaüstünde güvenli alan 0, telefonda başlık çubuğu yok). */
function topInsetOf(titleBarHeight: number): string {
  return titleBarHeight > 0 ? `max(env(safe-area-inset-top), ${titleBarHeight}px)` : 'env(safe-area-inset-top)';
}

/** sx değeri: üst payın `offset` px altı (mobil düzenin ve tam ekran pencerelerin ilk satırı). */
export const belowTopInset = (offset: number) => (theme: Theme) => `calc(${theme.platform.topInset} + ${offset}px)`;

export function platformLook(ui: UiPlatform, controls?: WindowControls): PlatformLook {
  const look = lookWithoutInset(ui, controls);
  return { ...look, topInset: topInsetOf(look.titleBar.height) };
}

function lookWithoutInset(ui: UiPlatform, controls?: WindowControls): Omit<PlatformLook, 'topInset'> {
  const electron = getPlatformType() === PlatformType.DESKTOP;
  const base: Omit<PlatformLook, 'topInset'> = {
    ui,
    titleBar: { height: 0, reserveLeft: 0, reserveRight: 0 },
    modKey: isMacLike() ? '⌘' : 'Ctrl',
    translucent: false,
    sidebarBackground: colors.chrome,
    thinScrollbars: !/iPhone|iPad|Android/i.test(typeof navigator === 'undefined' ? '' : navigator.userAgent),
    fontFamily: fonts.sans,
    radii: null,
    dimsWhenInactive: false,
  };
  switch (ui) {
    case 'macos':
      // BrowserWindow: titleBarStyle 'hiddenInset', vibrancy 'sidebar', transparent
      return {
        ...base,
        titleBar: { height: 52, reserveLeft: 80, reserveRight: 0 },
        modKey: '⌘',
        translucent: electron,
        sidebarBackground: electron ? 'rgba(18, 21, 26, 0.72)' : colors.chrome,
        thinScrollbars: true,
        fontFamily: SYSTEM_FONTS.macos,
        radii: SYSTEM_RADII.macos,
        dimsWhenInactive: electron,
      };
    case 'windows':
      // BrowserWindow: titleBarStyle 'hidden' + titleBarOverlay, backgroundMaterial 'mica'
      return {
        ...base,
        titleBar: { height: 40, reserveLeft: 0, reserveRight: 140 },
        modKey: 'Ctrl',
        translucent: electron,
        sidebarBackground: electron ? 'rgba(18, 21, 26, 0.88)' : colors.chrome,
        thinScrollbars: true,
        fontFamily: SYSTEM_FONTS.windows,
        radii: SYSTEM_RADII.windows,
      };
    case 'linux':
      // BrowserWindow: titleBarStyle 'hidden' + titleBarOverlay. Düğmeleri Electron masaüstünün düzenine göre çizer
      // (GNOME'da sağda, düğmeleri sola alan masaüstünde solda), pay Electron'un bildirdiği alandan (useWindowControls);
      // bilinmeden önce Windows'taki gibi sağda
      return {
        ...base,
        titleBar: { height: controls?.height ?? 40, reserveLeft: controls?.left ?? 0, reserveRight: controls?.right ?? 140 },
        modKey: 'Ctrl',
        thinScrollbars: true,
        fontFamily: SYSTEM_FONTS.linux,
        radii: SYSTEM_RADII.linux,
      };
    case 'ios':
    case 'android':
      return { ...base, thinScrollbars: false };
    default:
      return base;
  }
}

export function createAppTheme(ui: UiPlatform, controls?: WindowControls): Theme {
  const look = platformLook(ui, controls);
  // Masaüstünde sistemin köşeleri; telefonda, eklentide ve web'de bugünkü değerler
  const r = look.radii;
  return createTheme({
    platform: look,
    // sx'teki yazı boyutları ve px satır yükseklikleri sistemin yazı boyutuyla büyür (textScale.ts; 5.6)
    unstable_sxConfig: {
      fontSize: { themeKey: 'typography', transform: scaledFontSize },
      lineHeight: { transform: scaledLineHeight },
    },
    palette: {
      mode: 'dark',
      primary: { main: colors.primary, contrastText: '#FFFFFF' },
      error: { main: colors.danger },
      warning: { main: colors.warning },
      success: { main: colors.success },
      info: { main: colors.info },
      background: { default: colors.ground, paper: colors.surface },
      text: { primary: colors.text, secondary: colors.muted },
      divider: colors.border,
    },
    shape: { borderRadius: r?.control ?? 12 },
    typography: {
      fontFamily: look.fontFamily,
      button: { textTransform: 'none', fontWeight: 700 },
    },
    components: {
      MuiCssBaseline: {
        styleOverrides: {
          // MUI'nin rem'le verilen kendi yazıları da (seçenek listeleri) sistemin yazı boyutunu izler; yüzde: tarayıcının
          // yazı boyutu ayarı korunur
          html: { fontSize: `calc(100% * var(${TEXT_SCALE_VAR}, 1))` },
          body: {
            backgroundColor: look.translucent ? 'transparent' : colors.ground,
            color: colors.text,
            WebkitFontSmoothing: 'antialiased',
            overscrollBehavior: 'none',
          },
          '#root': { minHeight: '100dvh', backgroundColor: look.translucent ? 'transparent' : colors.ground },
          // Tarayıcı bu öğelere kendi yazı tipini verir (Mac'te Arial): ButtonBase ile çizilen satırlar (kasa listesi,
          // kenar çubuğu, ayar satırları) ve içlerindeki yazı Manrope'la çıkmıyordu (inceleme bulgusu A4). Sadece aile:
          // bütün yazı tipi (font) satır yüksekliğini de devralır, kasa satırı 54 px'ten 59 px'e çıkıyordu
          'button, input, select, textarea': { fontFamily: 'inherit' },
          // notistack bildirimi kabın genişliğinde bir satıra koyar, satıra satır içi stille pointer-events: all verir:
          // bildirimin yanındaki boşluğa (mobilde alt menünün görünen öğelerine) dokunmak bildirime gidiyordu (inceleme
          // bulgusu A6). Satır dokunmayı geçirir, bildirimin kendisi (Toast) alır; satır içi stili ancak !important geçer
          '.notistack-SnackbarContainer > div': { pointerEvents: 'none !important' },
          'input::placeholder, textarea::placeholder': { color: colors.placeholder, opacity: 1 },
          // Odaksız pencere (macOS): vurgu değişkenleri griye döner. İşareti yalnız grileşen platformda pencere odağını
          // izleyen yazar (windowActivation.ts), başka yerde kural boşta kalır
          'html[data-window-inactive="true"]': inactiveAccent,
          // Renk değişirken geçişler kapalı: hepsi aynı anda döner (windowActivation.ts, iki kare)
          'html[data-window-switching] *, html[data-window-switching] *::before, html[data-window-switching] *::after': {
            transition: 'none !important',
          },
          a: { color: colors.primaryText },
          ...(look.thinScrollbars && {
            '*': { scrollbarWidth: 'thin', scrollbarColor: `${colors.border} transparent` },
          }),
        },
      },
      MuiInputBase: {
        // MUI yer tutucuyu yazının rengiyle %50 saydam çizer ve genel kuralı (input::placeholder) geçer: "Trendyol",
        // "deniz@ornek.com" girilmiş değer gibi görünüyordu. Kendi rengi, okunur ama belirgin sönük (tokens.ts, 5.7)
        styleOverrides: { input: { '&::placeholder': { color: colors.placeholder, opacity: 1 } } },
      },
      MuiButtonBase: {
        defaultProps: { disableRipple: ui === 'ios' || ui === 'macos' },
        // Klavyeyle odaklanan düğmenin izi (WCAG 2.4.7). MUI'nin odak göstergesi dalgadır: macOS ve iOS'ta dalga kapalı,
        // ButtonBase satırlarında (kasa listesi, kenar çubuğu, ayar satırları) hiçbir platformda yoktu (inceleme bulgusu
        // A5). İz içe çizilir: dışa çizilen iz taşanı kesen kartlardaki satırlarda kesiliyordu. Kendi izini veren
        // denetimler (Controls.tsx, kilit ekranı) onu korur.
        styleOverrides: {
          root: { '&.Mui-focusVisible': { outline: `2px solid ${accent.ring}`, outlineOffset: -2 } },
        },
      },
      MuiButton: {
        // Odak izi temadaki çizgidir (MuiButtonBase); dalga (Windows ve Android'de) ikinci bir gösterge olurdu
        defaultProps: { disableElevation: true, disableFocusRipple: true },
        styleOverrides: {
          root: {
            height: 48,
            padding: '0 22px',
            borderRadius: r?.control ?? 14,
            fontSize: scaledFontSize(15),
            fontWeight: 700,
            letterSpacing: 0,
            gap: 8,
            whiteSpace: 'nowrap',
            variants: [
              {
                props: { variant: 'contained' },
                style: {
                  backgroundColor: accent.fill,
                  color: '#FFFFFF',
                  '&:hover': { backgroundColor: accent.fillHover },
                  '&.Mui-disabled': { backgroundColor: colors.elevated, color: colors.muted },
                },
              },
              {
                props: { variant: 'outlined' },
                style: {
                  backgroundColor: colors.elevated,
                  borderColor: colors.border,
                  color: colors.text,
                  '&:hover': { backgroundColor: colors.elevatedHover, borderColor: colors.border },
                },
              },
              {
                props: { variant: 'outlined', color: 'error' },
                style: {
                  backgroundColor: 'transparent',
                  borderColor: colors.dangerBorder,
                  color: colors.danger,
                  '&:hover': { backgroundColor: colors.dangerTint, borderColor: colors.dangerBorder },
                },
              },
              {
                props: { variant: 'text' },
                style: { color: colors.primaryText, '&:hover': { backgroundColor: 'rgba(94, 234, 212, 0.08)' } },
              },
              { props: { size: 'large' }, style: { height: 54, fontSize: scaledFontSize(16) } },
              // Dokunmatikte küçük düğme de 44 px (5.5, MIN_TOUCH; 23 Aralık 2026, erişilebilirlik denetimi): fareyle 40 px kalır
              {
                props: { size: 'small' },
                style: { height: 40, padding: '0 14px', fontSize: scaledFontSize(14), borderRadius: r?.control ?? 12, '@media (pointer: coarse)': { height: MIN_TOUCH } },
              },
            ],
          },
        },
      },
      MuiDialog: {
        styleOverrides: {
          paper: {
            backgroundColor: colors.ground,
            backgroundImage: 'none',
            ...(r && { borderRadius: r.dialog }),
            // Ortada açılan pencere tablette durum ve hareket çubuğunun, masaüstünde başlık çubuğunun altına girmesin (tam
            // ekranda içerik kendisi pay bırakır)
            '&:not(.MuiDialog-paperFullScreen)': {
              marginTop: `calc(${look.topInset} + 32px)`,
              marginBottom: 'calc(env(safe-area-inset-bottom) + 32px)',
              maxHeight: `calc(100% - 64px - ${look.topInset} - env(safe-area-inset-bottom))`,
            },
          },
        },
      },
      MuiMenu: {
        styleOverrides: {
          paper: { backgroundColor: colors.elevated, border: `1px solid ${colors.border}`, borderRadius: r?.dialog ?? 14 },
        },
      },
      MuiMenuItem: {
        styleOverrides: {
          root: { fontSize: scaledFontSize(15), fontWeight: 600, minHeight: 44, '&.Mui-selected': { color: accent.text } },
        },
      },
      // Masaüstünde MUI'nin kendi kartları ve açılır kutuları da sistemin köşesini alır (telefonda MUI'nin varsayılanı)
      ...(r && {
        MuiPaper: { styleOverrides: { rounded: { borderRadius: r.card } } },
        MuiPopover: { styleOverrides: { paper: { borderRadius: r.dialog } } },
        MuiOutlinedInput: { styleOverrides: { root: { borderRadius: r.control } } },
      }),
      MuiLinearProgress: {
        styleOverrides: {
          root: { backgroundColor: 'transparent' },
          bar: { backgroundColor: colors.primaryText },
        },
      },
    },
  });
}
