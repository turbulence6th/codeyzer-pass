import React from 'react';
import { Box, ButtonBase } from '@mui/material';
import { Link as RouterLink, useLocation } from 'react-router-dom';
import { usePermissions } from '../AppContext';
import { BOTTOM_NAV_HEIGHT, bottomNavShown } from '../bottomLayout';
import { Icon, IconName } from '../components/Icon';
import { AttentionDot } from '../components/SyncPill';
import { cappedFontSize } from '../theme/textScale';
import { accent, colors } from '../theme/tokens';
import { radius } from '../theme/styles';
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

/** Alt menünün etiketleri sistemin yazı ölçeğiyle en çok bu kadar büyür (beş yuva 320 px'e sığsın). */
const NAV_LABEL_MAX_SCALE = 1.15;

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
              borderRadius: radius('control', 12),
              minWidth: 0,
              px: 0.25,
              color: active ? accent.text : colors.muted,
              // Beş etiket 320 px'e sığsın: yazı sistemin ölçeğiyle en çok 1,15 kat büyür, sığmayan üç noktayla biter
              // (5.6; 23 Aralık 2026, erişilebilirlik denetimi: 1,3–1,4'te etiketler birbirine değiyordu)
              fontSize: cappedFontSize(12, NAV_LABEL_MAX_SCALE),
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
            <Box component="span" sx={{ maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {t(item.label)}
            </Box>
          </ButtonBase>
        );
      })}
    </Box>
  );
}
