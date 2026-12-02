import React from 'react';
import { Box } from '@mui/material';
import { colors } from '../theme/tokens';
import { Icon, IconName } from './Icon';

export type PillTone = 'success' | 'warning' | 'danger' | 'neutral' | 'accent';

const TONES: Record<PillTone, { bg: string; fg: string; border?: string; dot: string }> = {
  success: { bg: colors.successTint, fg: colors.successText, dot: colors.success },
  warning: { bg: colors.warningTint, fg: colors.warningText, dot: colors.warning },
  danger: { bg: colors.dangerTint, fg: colors.dangerText, dot: colors.danger },
  neutral: { bg: colors.elevated, fg: colors.muted, border: colors.border, dot: colors.muted },
  accent: { bg: colors.primaryTint, fg: colors.primaryLight, dot: colors.primaryText },
};

const SIZES = {
  md: { height: 30, px: '12px', fontSize: 13, icon: 14 },
  sm: { height: 22, px: '8px', fontSize: 12, icon: 12 },
  xs: { height: 20, px: '8px', fontSize: 11, icon: 11 },
};

interface PillProps {
  tone: PillTone;
  icon?: IconName;
  dot?: boolean;
  size?: keyof typeof SIZES;
  /** Dikey yerleşimde ortalamak için 'center'. */
  align?: 'start' | 'center';
  children: React.ReactNode;
}

/** Durum etiketi: eşitlendi, bekliyor, bu cihaz, zayıf parola... */
export function Pill({ tone, icon, dot, size = 'md', align = 'start', children }: PillProps) {
  const t = TONES[tone];
  const s = SIZES[size];
  return (
    <Box
      component="span"
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        // Sütunda satırı kaplayacak kadar uzamaz; satırda kapsayıcının dikey hizasına uyar
        width: 'fit-content',
        // Satırdaki başlık kısalır, etiket kısalmaz ("Zayıf" 320 px'te "Z…" oluyordu, inceleme bulgusu A15)
        flexShrink: 0,
        alignSelf: align === 'center' ? 'center' : undefined,
        gap: '6px',
        height: s.height,
        px: s.px,
        borderRadius: 999,
        bgcolor: t.bg,
        color: t.fg,
        border: t.border ? `1px solid ${t.border}` : undefined,
        boxSizing: 'border-box',
        fontSize: s.fontSize,
        fontWeight: 700,
        whiteSpace: 'nowrap',
        maxWidth: '100%',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
      }}
    >
      {icon && <Icon name={icon} size={s.icon} strokeWidth={2.3} />}
      {dot && <Box component="span" sx={{ width: 8, height: 8, flex: 'none', borderRadius: 999, bgcolor: t.dot }} />}
      <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
        {children}
      </Box>
    </Box>
  );
}
