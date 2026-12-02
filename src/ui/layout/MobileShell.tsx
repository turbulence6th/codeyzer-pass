import React from 'react';
import { Box, ButtonBase } from '@mui/material';
import { Link as RouterLink, useLocation } from 'react-router-dom';
import { usePermissions } from '../AppContext';
import { BOTTOM_NAV_HEIGHT, bottomNavShown } from '../bottomLayout';
import { Icon, IconName } from '../components/Icon';
import { AttentionDot } from '../components/SyncPill';
import { colors } from '../theme/tokens';
import type { MsgId } from '../../i18n';
import { useT } from '../i18n';

export const NAV_ITEMS: Array<{ to: string; label: MsgId; icon: IconName }> = [
  { to: '/kasa', label: 'Kasa', icon: 'kalkan' },
  { to: '/kodlar', label: 'Kodlar', icon: 'kod' },
  { to: '/uretici', label: 'Üretici', icon: 'uret' },
  { to: '/cihazlar', label: 'Cihazlar', icon: 'cihazlar' },
  { to: '/ayarlar', label: 'Ayarlar', icon: 'ayarlar' },
];

export function MobileShell({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();
  // Alt sayfalarda (kayıt detayı, yeni cihaz) alt menü gizlenir
  const showNav = bottomNavShown(pathname);
  return (
    <Box sx={{ minHeight: '100dvh', bgcolor: colors.ground, display: 'flex', flexDirection: 'column' }}>
      {/* Kaydırılan içerik saatin ve çentiğin, dar masaüstü penceresinde başlık çubuğunun altından geçmesin (tarayıcıda
          güvenli alan 0'dır) */}
      <Box
        aria-hidden
        sx={{ position: 'fixed', top: 0, left: 0, right: 0, zIndex: 10, height: (theme) => theme.platform.topInset, bgcolor: colors.ground }}
      />
      {/* Alt menü yokken (kayıt detayı, yeni cihaz) de son öğe ana ekran çubuğunun altında kalmasın */}
      <Box
        component="main"
        sx={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          pb: showNav ? `calc(${BOTTOM_NAV_HEIGHT}px + env(safe-area-inset-bottom))` : 'env(safe-area-inset-bottom)',
        }}
      >
        {children}
      </Box>
      {showNav && <BottomNav pathname={pathname} />}
    </Box>
  );
}

function BottomNav({ pathname }: { pathname: string }) {
  const t = useT();
  const { blocking } = usePermissions();
  return (
    <Box
      component="nav"
      aria-label={t('Ana menü')}
      sx={{
        position: 'fixed',
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 10,
        height: `calc(${BOTTOM_NAV_HEIGHT}px + env(safe-area-inset-bottom))`,
        boxSizing: 'border-box',
        px: 1,
        pt: 1,
        pb: 'env(safe-area-inset-bottom)',
        bgcolor: colors.chrome,
        borderTop: `1px solid ${colors.border}`,
        display: 'flex',
      }}
    >
      {NAV_ITEMS.map((item) => {
        const active = pathname === item.to || pathname.startsWith(`${item.to}/`);
        return (
          <ButtonBase
            key={item.to}
            component={RouterLink}
            to={item.to}
            aria-current={active ? 'page' : undefined}
            sx={{
              flex: 1,
              flexDirection: 'column',
              gap: 0.5,
              borderRadius: '12px',
              color: active ? colors.primaryText : colors.muted,
              fontSize: 12,
              fontWeight: 700,
            }}
          >
            <Box component="span" sx={{ position: 'relative', display: 'inline-flex' }}>
              <Icon name={item.icon} size={22} />
              {item.to === '/ayarlar' && blocking > 0 && (
                <Box component="span" sx={{ position: 'absolute', top: -1, right: -3, display: 'inline-flex' }}>
                  <AttentionDot ring={colors.chrome} />
                </Box>
              )}
            </Box>
            {t(item.label)}
          </ButtonBase>
        );
      })}
    </Box>
  );
}
