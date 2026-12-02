/** Tasarım belirteçleri: Codeyzer Pass koyu tema (tasarım tuvalindeki "Renkler, yazı ve bileşenler"). */
export const colors = {
  /** Gece: zemin */
  ground: '#0E1013',
  /** Yüzey: kartlar */
  surface: '#16191E',
  /** Yükselti: girdiler ve menüler */
  elevated: '#1D2127',
  elevatedHover: '#232830',
  /** Alt menü ve kenar çubuğu */
  chrome: '#12151A',
  border: '#2A2F37',
  text: '#ECEEF2',
  muted: '#A2A9B4',
  placeholder: '#8F97A4',

  /** Petrol: ana renk */
  primary: '#0B7A75',
  primaryHover: '#0A6C68',
  primaryText: '#5EEAD4',
  primaryLight: '#99F6E4',
  primaryTint: '#0F3330',

  /** Nane: eşitlendi, güçlü */
  success: '#4ADE80',
  successText: '#86EFAC',
  successTint: '#14321F',
  /** Kehribar: bekliyor, uyarı */
  warning: '#FBBF24',
  warningText: '#FCD34D',
  warningTint: '#3A2F12',
  warningPanel: '#2B2412',
  warningPanelBorder: '#4A3B14',
  warningPanelText: '#F5E3B3',
  /** Mercan: tehlike, silme */
  danger: '#F87171',
  dangerText: '#FCA5A5',
  dangerTint: '#3D1E1E',
  dangerBorder: '#5A2A2E',
  info: '#93C5FD',
  infoTint: '#16304A',
} as const;

/**
 * Yazı tipleri. Eş aralıklı yazı her kullanıldığı yerde birleşimsizdir (`fontVariantLigatures: 'none'`): JetBrains Mono
 * `<=`'yi ≤, `>-`'yi oka çevirir; üretilen ya da açılan parolada her karakter olduğu gibi görünmeli (ARAYUZ_KURALLARI.md 5.7).
 */
export const fonts = {
  sans: "'Manrope Variable', Manrope, system-ui, -apple-system, 'Segoe UI', sans-serif",
  mono: "'JetBrains Mono Variable', 'JetBrains Mono', ui-monospace, Menlo, Consolas, monospace",
} as const;

/** Kayıt avatarlarının zemin/yazı çiftleri; sıra recordView.avatarTone ile eşleşir. */
export const avatarTones = [
  { bg: colors.primaryTint, fg: colors.primaryLight },
  { bg: colors.dangerTint, fg: colors.dangerText },
  { bg: colors.infoTint, fg: colors.info },
  { bg: colors.successTint, fg: colors.successText },
  { bg: colors.warningTint, fg: colors.warningText },
] as const;
