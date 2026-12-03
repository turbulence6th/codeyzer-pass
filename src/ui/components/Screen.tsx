import React from 'react';
import { Box } from '@mui/material';
import { useIsDesktop } from '../hooks';
import { useContentTop } from '../layout/contentTop';
import { belowTopInset } from '../theme/theme';

/**
 * Kasa açıkken gösterilen ekranların sütunu. Mobilde kenarlara 20 px pay bırakır, üstte saatin ya da (dar masaüstü
 * penceresinde) başlık çubuğunun altından başlar; masaüstünde içerik alanında ortalanır ve başlık çubuğu payını hesaba katar.
 */
export function Screen({ children, gap = 2, maxWidth = 720 }: { children: React.ReactNode; gap?: number; maxWidth?: number }) {
  const desktop = useIsDesktop();
  // Başlık çubuğunun payı; güncelleme şeridi varken 0 (şerit başlık çubuğunun altında, DesktopShell)
  const contentTop = useContentTop();
  return (
    <Box
      sx={{
        width: '100%',
        maxWidth: desktop ? maxWidth : undefined,
        mx: 'auto',
        boxSizing: 'border-box',
        px: desktop ? 5 : 2.5,
        pt: desktop ? `${contentTop + 32}px` : belowTopInset(24),
        pb: desktop ? 5 : 3,
        display: 'flex',
        flexDirection: 'column',
        gap,
      }}
    >
      {children}
    </Box>
  );
}
