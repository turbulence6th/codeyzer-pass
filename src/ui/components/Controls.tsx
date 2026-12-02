import React from 'react';
import { Box, ButtonBase, InputBase, InputBaseProps } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import { colors } from '../theme/tokens';
import { useT } from '../i18n';
import { MIN_TOUCH, surface, text } from '../theme/styles';
import { Icon, IconName } from './Icon';

/** 44 px saydam simge düğmesi (kopyala, göster...). Erişilebilir ad zorunlu. */
export function GhostIconButton({
  icon,
  label,
  onClick,
  pressed,
  size = 44,
  bordered,
}: {
  icon: IconName;
  label: string;
  onClick?: () => void;
  pressed?: boolean;
  size?: number;
  bordered?: boolean;
}) {
  return (
    <ButtonBase
      aria-label={label}
      aria-pressed={pressed}
      onClick={onClick}
      sx={{
        width: size,
        height: size,
        flex: 'none',
        borderRadius: '12px',
        color: bordered ? colors.text : colors.muted,
        bgcolor: bordered ? colors.surface : 'transparent',
        border: bordered ? `1px solid ${colors.border}` : 'none',
        '&:hover': { bgcolor: bordered ? colors.elevated : 'rgba(255, 255, 255, 0.05)', color: colors.text },
        '&.Mui-focusVisible': { outline: `2px solid ${colors.primaryText}`, outlineOffset: 2 },
      }}
    >
      <Icon name={icon} size={20} />
    </ButtonBase>
  );
}

/** "‹ Kasa" biçiminde geri bağlantısı. */
export function BackLink({ to, label }: { to: string; label: string }) {
  return (
    <ButtonBase
      component={RouterLink}
      to={to}
      sx={{
        alignSelf: 'flex-start',
        height: 44,
        ml: '-8px',
        pr: 1,
        borderRadius: '12px',
        gap: 0.5,
        color: colors.text,
        fontSize: 15,
        fontWeight: 600,
        '&.Mui-focusVisible': { outline: `2px solid ${colors.primaryText}` },
      }}
    >
      <Icon name="geri" size={22} />
      {label}
    </ButtonBase>
  );
}

interface FieldProps extends Omit<InputBaseProps, 'sx'> {
  label: string;
  mono?: boolean;
  trailing?: React.ReactNode;
}

/** Etiketli girdi: tasarımdaki "Kullanıcı adı" / "Parola" alanları. */
export function Field({ label, mono, trailing, id, ...props }: FieldProps) {
  const inputId = id ?? `alan-${label.replace(/\s+/g, '-').toLocaleLowerCase('tr')}`;
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
      <Box component="label" htmlFor={inputId} sx={text.label}>
        {label}
      </Box>
      <Box sx={{ display: 'flex', gap: 1 }}>
        <InputBase
          id={inputId}
          {...props}
          sx={{
            ...surface.input,
            flex: 1,
            minWidth: 0,
            ...(mono && { fontFamily: text.mono.fontFamily, fontVariantLigatures: text.mono.fontVariantLigatures }),
            // Çok satırlı alan yazdıkça uzar; tek satırken diğer alanlarla aynı boydadır
            ...(props.multiline && { height: 'auto', minHeight: surface.input.height, py: '12px' }),
          }}
        />
        {trailing}
      </Box>
    </Box>
  );
}

/** Arama kutusu. */
export function SearchField({
  value,
  onChange,
  placeholder,
  label,
  height = 48,
  shortcut,
  inputRef,
}: {
  value: string;
  onChange(value: string): void;
  placeholder: string;
  label: string;
  height?: number;
  shortcut?: string;
  inputRef?: React.Ref<HTMLInputElement>;
}) {
  const t = useT();
  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 1.25,
        height,
        px: '14px',
        borderRadius: '14px',
        bgcolor: colors.surface,
        border: `1px solid ${colors.border}`,
        boxSizing: 'border-box',
        '&:focus-within': { borderColor: colors.primary },
      }}
    >
      <Icon name="ara" color={colors.muted} />
      {/* Site adları düzeltilmez, büyük harfle başlamaz, altı çizilmez */}
      <InputBase
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        inputProps={{
          'aria-label': label,
          ref: inputRef,
          autoComplete: 'off',
          autoCorrect: 'off',
          autoCapitalize: 'none',
          spellCheck: false,
          enterKeyHint: 'search',
        }}
        sx={{
          flex: 1,
          minWidth: 0,
          fontSize: 15,
          color: colors.text,
          // Tarayıcının kendi temizleme düğmesi (Chrome'da mavi ×) yerine temanın düğmesi (inceleme bulgusu A18); Escape yine temizler
          '& input::-webkit-search-cancel-button, & input::-webkit-search-decoration': { WebkitAppearance: 'none', display: 'none' },
        }}
      />
      {value && (
        <Box sx={{ flex: 'none', mr: '-12px' }}>
          <GhostIconButton icon="kapat" label={t('Aramayı temizle')} onClick={() => onChange('')} />
        </Box>
      )}
      {shortcut && !value && (
        <Box component="kbd" sx={{ fontFamily: 'inherit', fontSize: 12, fontWeight: 700, color: colors.muted }}>
          {shortcut}
        </Box>
      )}
    </Box>
  );
}

/** Açık/kapalı anahtarı (tasarımdaki 48 × 28 anahtar). */
export function ToggleSwitch({ checked, onChange, label }: { checked: boolean; onChange(checked: boolean): void; label: string }) {
  return (
    <ButtonBase
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      sx={{
        width: 48,
        height: 28,
        flex: 'none',
        borderRadius: 999,
        boxSizing: 'border-box',
        p: '3px',
        justifyContent: checked ? 'flex-end' : 'flex-start',
        bgcolor: checked ? colors.primary : colors.elevated,
        border: `1px solid ${checked ? colors.primary : colors.border}`,
        transition: 'background-color 120ms',
        '&.Mui-focusVisible': { outline: `2px solid ${colors.primaryText}`, outlineOffset: 2 },
      }}
    >
      <Box component="span" sx={{ width: 20, height: 20, borderRadius: 999, bgcolor: checked ? '#FFFFFF' : colors.muted }} />
    </ButtonBase>
  );
}

/**
 * Filtre çipi (Tümü · 48). Dokunma alanı 44 px, görünen çip 34 px (inceleme bulgusu A16): düğme görünen çipten büyüktür.
 * Görünmez uzantı (touchArea) burada işlemiyor: çiplerin satırı yatay kayar, Chrome kaydırılan kapsayıcıda çocuğun alt
 * paya taşan alanını isabet denetimine katmıyor.
 */
export function FilterChip({ selected, onClick, children }: { selected: boolean; onClick(): void; children: React.ReactNode }) {
  return (
    <ButtonBase
      aria-pressed={selected}
      onClick={onClick}
      disableRipple
      sx={{ height: MIN_TOUCH, flex: 'none', borderRadius: 999, '&.Mui-focusVisible > span': { outline: `2px solid ${colors.primaryText}`, outlineOffset: 2 } }}
    >
      <Box
        component="span"
        sx={{
          height: 34,
          px: '14px',
          display: 'inline-flex',
          alignItems: 'center',
          boxSizing: 'border-box',
          borderRadius: 999,
          fontSize: 13,
          fontWeight: 700,
          bgcolor: selected ? colors.primary : colors.surface,
          color: selected ? '#FFFFFF' : colors.text,
          border: selected ? 'none' : `1px solid ${colors.border}`,
        }}
      >
        {children}
      </Box>
    </ButtonBase>
  );
}

/** Uyarı veya bilgi paneli; actions verilirse düğmeler metnin altında. */
export function Notice({
  tone = 'warning',
  icon = 'uyari',
  children,
  actions,
}: {
  tone?: 'warning' | 'neutral';
  icon?: IconName;
  children: React.ReactNode;
  actions?: React.ReactNode;
}) {
  const warning = tone === 'warning';
  const body = (
    <Box component="p" sx={{ m: 0, fontSize: 13, lineHeight: '19px', color: warning ? colors.warningPanelText : colors.muted }}>
      {children}
    </Box>
  );
  return (
    <Box
      sx={{
        display: 'flex',
        gap: 1.5,
        p: '14px',
        borderRadius: '14px',
        bgcolor: warning ? colors.warningPanel : colors.surface,
        border: `1px solid ${warning ? colors.warningPanelBorder : colors.border}`,
      }}
    >
      <Icon name={icon} color={warning ? colors.warning : colors.muted} strokeWidth={2} style={{ marginTop: 1 }} />
      {actions ? (
        <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1.25 }}>
          {body}
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>{actions}</Box>
        </Box>
      ) : (
        body
      )}
    </Box>
  );
}
