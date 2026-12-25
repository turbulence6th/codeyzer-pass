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
  /** Kartların ve ayırıcıların kenarı: süs, sakin kalır. */
  border: '#2A2F37',
  /** Girdilerin kenarı: yüzeyden ve geceden en az 3:1 ayrılır (WCAG 1.4.11; ARAYUZ_KURALLARI.md 5.7). */
  inputBorder: '#636A76',
  text: '#ECEEF2',
  muted: '#A2A9B4',
  /**
   * Yer tutucu: girdinin zemininde metin gibi okunur (yükseltide 4.8:1, yüzeyde 5.3:1; WCAG 1.4.3), girilen yazıdan ve
   * etiketten belirgin sönük. Örnektir ve bunu metinle de söyler ("ör. Trendyol"); alanın adı her zaman etikette yazar
   * (ARAYUZ_KURALLARI.md 5.7).
   */
  placeholder: '#868D98',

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
 * Vurgu renkleri: dolu birincil düğme, seçili gezinme satırı ve onun yazısı, seçili çip ve anahtar, odak izi, girdinin
 * odak kenarı. CSS değişkeninden okunur, değişken yoksa bugünkü renk: macOS'ta pencere odağı gidince tek kural
 * (`html[data-window-inactive="true"]`, temada) hepsini griye çevirir, yerel macOS denetimleri gibi (ARAYUZ_KURALLARI.md
 * 5.6). Bağlantılar, logo, metin düğmeleri, güç çubukları ve kayıt avatarları sönmez: onlar `colors`'tan okumaya devam eder.
 */
export const accent = {
  fill: `var(--cz-accent, ${colors.primary})`,
  fillHover: `var(--cz-accent-hover, ${colors.primaryHover})`,
  tint: `var(--cz-accent-tint, ${colors.primaryTint})`,
  /** Seçili öğenin vurgulu yazısı ve simgesi. */
  text: `var(--cz-accent-text, ${colors.primaryText})`,
  textLight: `var(--cz-accent-light, ${colors.primaryLight})`,
  /** Seçili ya da odaktaki öğenin kenarı. */
  border: `var(--cz-accent-border, ${colors.primary})`,
  /** Klavye odağının izi. */
  ring: `var(--cz-accent-ring, ${colors.primaryText})`,
} as const;

/** Odaksız pencerede vurgu değişkenlerinin grileri (macOS; 25 Aralık 2026 taslağındaki değerler). */
export const inactiveAccent = {
  '--cz-accent': '#4A4F58',
  '--cz-accent-hover': '#4A4F58',
  '--cz-accent-tint': colors.border,
  '--cz-accent-text': '#D5D9E0',
  '--cz-accent-light': '#D5D9E0',
  '--cz-accent-border': '#6A707A',
  '--cz-accent-ring': '#6A707A',
} as const;

/**
 * Yazı tipleri. Eş aralıklı yazı her kullanıldığı yerde birleşimsizdir (`fontVariantLigatures: 'none'`): JetBrains Mono
 * `<=`'yi ≤, `>-`'yi oka çevirir; üretilen ya da açılan parolada her karakter olduğu gibi görünmeli (ARAYUZ_KURALLARI.md 5.7).
 */
export const fonts = {
  /**
   * Marka yazısı: telefonda, eklentide ve web'de bütün arayüz; masaüstünde yalnız "Codeyzer Pass" kelime işareti
   * (Wordmark). Masaüstü arayüzü sistemin yazısını kullanır (`PlatformLook.fontFamily`, 5.6).
   */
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
