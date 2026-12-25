import React from 'react';
import { Box, ButtonBase } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import { Link as RouterLink } from 'react-router-dom';
import { colors } from '../theme/tokens';
import { radius } from '../theme/styles';
import { Icon } from './Icon';
import { useT } from '../i18n';

/**
 * Kurulum ve kilit gibi tek sütunlu tam ekranlar: mobilde kenardan kenara, masaüstünde ortada dar sütun. `banner` (geniş
 * düzende güncelleme şeridi) başlık çubuğunun altında tam genişlikte durur, sütun onun altından başlar.
 */
export function Page({ children, gap = 3, center, banner }: { children: React.ReactNode; gap?: number; center?: boolean; banner?: React.ReactNode }) {
  const { platform } = useTheme();
  const top = Math.max(platform.titleBar.height, 48);
  return (
    <Box sx={{ minHeight: '100dvh', display: 'flex', flexDirection: 'column', bgcolor: colors.ground }}>
      {banner && <Box sx={{ flex: 'none', pt: `calc(env(safe-area-inset-top) + ${platform.titleBar.height}px)` }}>{banner}</Box>}
      <Box sx={{ flex: 1, display: 'flex', justifyContent: 'center' }}>
        <Box
          component="main"
          sx={{
            width: '100%',
            maxWidth: 440,
            boxSizing: 'border-box',
            px: 3,
            pt: banner ? '48px' : `calc(env(safe-area-inset-top) + ${top}px)`,
            pb: 'calc(env(safe-area-inset-bottom) + 32px)',
            display: 'flex',
            flexDirection: 'column',
            gap,
            ...(center && { alignItems: 'center', textAlign: 'center' }),
          }}
        >
          {children}
        </Box>
      </Box>
    </Box>
  );
}

/** Kurulum adımlarının başlığı: geri düğmesi ve soluk adım adı. */
export function StepHeader({ to, label }: { to: string; label: string }) {
  const t = useT();
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
      <ButtonBase
        component={RouterLink}
        to={to}
        aria-label={t('Geri')}
        sx={{ width: 44, height: 44, ml: '-10px', borderRadius: radius('control', 12), color: colors.text }}
      >
        <Icon name="geri" size={22} />
      </ButtonBase>
      <Box component="span" sx={{ fontSize: 14, fontWeight: 600, color: colors.muted }}>
        {label}
      </Box>
    </Box>
  );
}

/** Masaüstünde pencereyi sürüklemek için başlık alanı (Electron: -webkit-app-region). */
export function WindowDragRegion() {
  const { platform } = useTheme();
  if (platform.titleBar.height === 0) return null;
  return (
    <Box
      aria-hidden="true"
      style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
      sx={{
        position: 'fixed',
        top: 0,
        left: platform.titleBar.reserveLeft,
        right: platform.titleBar.reserveRight,
        height: platform.titleBar.height,
        zIndex: 1200,
      }}
    />
  );
}
