import type { SxProps, Theme } from '@mui/material/styles';
import { accent, colors, fonts } from './tokens';

/** Köşe türü (PlatformLook.radii): kart ve panel, pencere ve menü, denetim (düğme, girdi, satır, rozet), küçük kutu. */
export type RadiusKind = 'card' | 'dialog' | 'control' | 'small';

/**
 * sx değeri: bileşenin seçtiği türün köşesi. Masaüstünde sistemin ölçüsü (theme.platform.radii), telefonda, eklentide ve
 * web'de bileşenin bugünkü değeri (`base`, px): görünümleri değişmez (ARAYUZ_KURALLARI.md 5.6). Hap biçimleri (999) ve
 * daireler ('50%') bunu kullanmaz. Değer px'li metindir: sx'te sayı `shape.borderRadius` ile çarpılırdı.
 */
export const radius = (kind: RadiusKind, base: number) => (theme: Theme) => `${theme.platform.radii?.[kind] ?? base}px`;

/** Ekranlarda tekrar eden yazı ve yüzey stilleri (tasarımdaki yazı ölçeği). */
export const text = {
  title1: { m: 0, fontSize: 28, lineHeight: '34px', fontWeight: 800, letterSpacing: '-0.02em' },
  title2: { m: 0, fontSize: 20, lineHeight: '26px', fontWeight: 700 },
  body: { m: 0, fontSize: 15, lineHeight: '22px', fontWeight: 500 },
  small: { m: 0, fontSize: 13, lineHeight: '18px', fontWeight: 600, color: colors.muted },
  muted: { m: 0, fontSize: 15, lineHeight: '22px', color: colors.muted },
  // Birleşimsiz: JetBrains Mono `<=`'yi ≤, `>-`'yi oka çevirir; parolada ve kodda her karakter olduğu gibi görünmeli
  mono: { fontFamily: fonts.mono, fontWeight: 500, fontVariantLigatures: 'none' },
  label: { fontSize: 13, fontWeight: 600, color: colors.muted },
  sectionLabel: {
    m: '0 0 0 4px',
    fontSize: 12,
    fontWeight: 700,
    letterSpacing: '0.08em',
    textTransform: 'uppercase',
    color: colors.muted,
  },
} satisfies Record<string, SxProps<Theme>>;

export const surface = {
  card: { borderRadius: radius('card', 18), bgcolor: colors.surface, border: `1px solid ${colors.border}` },
  row: { borderRadius: radius('control', 16), bgcolor: colors.surface },
  input: {
    height: 48,
    px: '14px',
    borderRadius: radius('control', 12),
    border: `1px solid ${colors.inputBorder}`,
    bgcolor: colors.elevated,
    color: colors.text,
    fontSize: 15,
    '&.Mui-focused': { borderColor: accent.border },
  },
  /** Arama kutusunun çerçevesi (SearchField): girdi gibi kenarlı. */
  searchField: {
    borderRadius: radius('control', 14),
    bgcolor: colors.surface,
    border: `1px solid ${colors.inputBorder}`,
    boxSizing: 'border-box',
    '&:focus-within': { borderColor: accent.border },
  },
} satisfies Record<string, SxProps<Theme>>;

/** Dokunma hedefinin en küçük yüksekliği (Apple ve Google'ın önerisi 44–48 px). */
export const MIN_TOUCH = 44;

/**
 * Görünüşü değiştirmeden dokunma alanını en az MIN_TOUCH yüksekliğe çıkarır: görünmez bir alan öğenin üstüne ve altına
 * uzar, dokunuşu öğe alır (inceleme bulgusu A16: filtre çipleri 34 px, "N cihazda eşitlendi" 30 px). visible: öğenin
 * görünen yüksekliği.
 */
export const touchArea = (visible: number) => {
  const extra = Math.max(0, (MIN_TOUCH - visible) / 2);
  return { position: 'relative', '&::before': { content: '""', position: 'absolute', left: 0, right: 0, top: -extra, bottom: -extra } } as const;
};
