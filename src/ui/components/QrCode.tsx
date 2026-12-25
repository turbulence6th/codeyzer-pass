import React, { useMemo } from 'react';
import { Box } from '@mui/material';
import { encode } from 'uqr';
import { colors } from '../theme/tokens';
import { radius } from '../theme/styles';

/**
 * QR kodunu tek bir SVG yolu olarak çizer; beyaz kenar boşluğu okuma için gereken sessiz alanı sağlar. Hata düzeltmesi
 * orta (M): ekrandaki yansımaya dayanır. Eşleştirme kodu sadece rakam olduğu için M ile de seyrek kalır (45–49 modül).
 */
export function QrCode({ value, size = 248, label }: { value: string; size?: number; label: string }) {
  const { path, modules } = useMemo(() => {
    const { data } = encode(value, { ecc: 'M', border: 0 });
    let d = '';
    data.forEach((row, y) =>
      row.forEach((dark, x) => {
        if (dark) d += `M${x} ${y}h1v1h-1z`;
      })
    );
    return { path: d, modules: data.length };
  }, [value]);

  return (
    <Box sx={{ p: 2, bgcolor: '#FFFFFF', borderRadius: radius('card', 20), lineHeight: 0 }}>
      <svg role="img" aria-label={label} width={size} height={size} viewBox={`0 0 ${modules} ${modules}`} shapeRendering="crispEdges">
        <path d={path} fill={colors.ground} />
      </svg>
    </Box>
  );
}
