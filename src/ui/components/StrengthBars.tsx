import React from 'react';
import { Box } from '@mui/material';
import { strengthBars, strengthSummary } from '../../app/recordView';
import type { StrengthLevel } from '../../app/recordSummary';
import { colors } from '../theme/tokens';

const TONE = {
  danger: { bar: colors.danger, text: colors.dangerText },
  warning: { bar: colors.warning, text: colors.warningText },
  success: { bar: colors.success, text: colors.successText },
};

/**
 * Dört çubuklu parola gücü: yazılan parolada "Güçlü · 16 karakter" (form), kasadaki kayıtta özetteki düzeyle yalnız "Güçlü"
 * (ayrıntı: parola çözülmez, uzunluğu da görünmez).
 */
export function StrengthBars(props: { password: string } | { level: StrengthLevel }) {
  const { bars, tone, label } = 'level' in props ? strengthBars(props.level) : strengthSummary(props.password);
  const color = TONE[tone];
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '6px' }} aria-hidden="true">
        {[1, 2, 3, 4].map((bar) => (
          <Box key={bar} sx={{ height: 6, borderRadius: 999, bgcolor: bar <= bars ? color.bar : colors.border }} />
        ))}
      </Box>
      <Box component="span" sx={{ fontSize: 13, fontWeight: 600, color: color.text }}>
        {label}
      </Box>
    </Box>
  );
}
