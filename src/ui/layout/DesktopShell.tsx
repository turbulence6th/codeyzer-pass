import React from 'react';
import { Box, Button, ButtonBase } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import { Link as RouterLink, useLocation } from 'react-router-dom';
import { useAppState, usePermissions, useVault } from '../AppContext';
import { Icon } from '../components/Icon';
import { BareMark, Wordmark } from '../components/Logo';
import { PeerStatusIcon, peerStatus } from '../components/PeerStatus';
import { AttentionDot, PermissionNotice } from '../components/SyncPill';
import { UpdateStrip, useUpdateBanner } from '../components/UpdateNotice';
import { LettersDialog } from '../screens/LettersDialog';
import { colors } from '../theme/tokens';
import { ContentTopContext } from './contentTop';
import { NAV_ITEMS } from './MobileShell';
import { useT } from '../i18n';

const SIDEBAR_WIDTH = 232;

/** Geniş düzende kayan içerik alanı (pencere kaymaz): uzun listeler sonsuz kaydırmayı buna bağlar (`scrollableTarget`). */
export const CONTENT_SCROLL_ID = 'icerik';

/** Masaüstü (Electron) ve geniş pencere (yatay tablet dahil): sol kenar çubuğu ve içerik alanı. */
export function DesktopShell({ children }: { children: React.ReactNode }) {
  const { platform } = useTheme();
  // Tablette (Android, iPad) durum çubuğu ve hareket çubuğu ekranın üstündedir: içerik güvenli alanda kalır, payın zemini
  // altındaki kenar çubuğuyla ve içerikle aynı renktir. Masaüstünde güvenli alan 0'dır; macOS'ta yarı saydam kenar
  // çubuğunun arkası boş kalmalı.
  const touch = platform.ui === 'android' || platform.ui === 'ios';
  // Güncelleme şeridi içerik alanının en üstünde, başlık çubuğunun altında; içerik şeridin altından başlar (useContentTop)
  const update = useUpdateBanner();
  return (
    <Box
      sx={{
        height: '100dvh',
        display: 'flex',
        overflow: 'hidden',
        boxSizing: 'border-box',
        pt: 'env(safe-area-inset-top)',
        pb: 'env(safe-area-inset-bottom)',
        pl: 'env(safe-area-inset-left)',
        pr: 'env(safe-area-inset-right)',
        ...(touch && {
          background: `linear-gradient(to right, ${platform.sidebarBackground} calc(env(safe-area-inset-left) + ${SIDEBAR_WIDTH - 1}px), ${colors.border} 0 calc(env(safe-area-inset-left) + ${SIDEBAR_WIDTH}px), ${colors.ground} 0)`,
        }),
      }}
    >
      <Sidebar />
      <Box component="main" sx={{ flex: 1, minWidth: 0, height: '100%', display: 'flex', flexDirection: 'column', bgcolor: colors.ground }}>
        {update && (
          <Box sx={{ flex: 'none', pt: `${platform.titleBar.height}px` }}>
            <UpdateStrip view={update} />
          </Box>
        )}
        <ContentTopContext.Provider value={update ? 0 : platform.titleBar.height}>
          <Box id={CONTENT_SCROLL_ID} sx={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
            {children}
          </Box>
        </ContentTopContext.Provider>
      </Box>
    </Box>
  );
}

function Sidebar() {
  const t = useT();
  const app = useVault();
  const state = useAppState();
  const { blocking } = usePermissions();
  const { pathname } = useLocation();
  const { platform } = useTheme();
  const counts: Record<string, number | undefined> = {
    '/kasa': state.records.length,
    '/kodlar': state.records.filter((record) => record.otp).length,
    '/cihazlar': state.devices.length,
  };
  const peers = state.devices.filter((device) => !device.isSelf);
  // Mektupları açılan cihaz: pencere kapanırken (geçiş) aynı cihazla çizilir; cihaz listeden çıkarsa pencere de gider
  const [lettersOf, setLettersOf] = React.useState<string>();
  const [lettersOpen, setLettersOpen] = React.useState(false);
  const lettersPeer = lettersOf === undefined ? undefined : peers.find((peer) => peer.info.deviceId === lettersOf);

  return (
    <Box
      component="aside"
      sx={{
        width: SIDEBAR_WIDTH,
        flex: 'none',
        boxSizing: 'border-box',
        // Pencere düğmeleri soldaysa (macOS, Linux'ta düğmeleri sola alan masaüstü) kenar çubuğunun üstünde dururlar
        pt: `${(platform.titleBar.reserveLeft > 0 ? platform.titleBar.height : 0) + 24}px`,
        px: 2,
        pb: 3,
        bgcolor: platform.sidebarBackground,
        borderRight: `1px solid ${colors.border}`,
        display: 'flex',
        flexDirection: 'column',
        gap: 3,
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, px: 1 }}>
        <BareMark height={30} />
        <Wordmark size={16} />
      </Box>

      <Box component="nav" aria-label={t('Ana menü')} sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
        {NAV_ITEMS.map((item) => {
          const active = pathname === item.to || pathname.startsWith(`${item.to}/`);
          return (
            <ButtonBase
              key={item.to}
              component={RouterLink}
              to={item.to}
              aria-current={active ? 'page' : undefined}
              sx={{
                height: 42,
                px: 1.25,
                gap: 1.25,
                justifyContent: 'flex-start',
                borderRadius: '12px',
                bgcolor: active ? colors.primaryTint : 'transparent',
                color: active ? colors.primaryLight : colors.text,
                fontSize: 14,
                fontWeight: 700,
                '&:hover': { bgcolor: active ? colors.primaryTint : colors.surface },
              }}
            >
              <Icon name={item.icon} />
              <Box component="span" sx={{ flex: 1, textAlign: 'left' }}>
                {t(item.label)}
              </Box>
              {counts[item.to] !== undefined && (
                <Box component="span" sx={{ fontSize: 12, fontWeight: 700, color: active ? colors.primaryLight : colors.muted }}>
                  {counts[item.to]}
                </Box>
              )}
              {item.to === '/ayarlar' && blocking > 0 && <AttentionDot />}
            </ButtonBase>
          );
        })}
      </Box>

      <Box sx={{ flex: 1 }} />

      <Box sx={{ borderRadius: '16px', bgcolor: colors.surface, border: `1px solid ${colors.border}`, p: 1.75, display: 'flex', flexDirection: 'column', gap: 1.25 }}>
        <PermissionNotice compact />
        {peers.length === 0 ? (
          <Box component="span" sx={{ fontSize: 13, color: colors.muted }}>
            {t('Henüz başka cihaz yok')}
          </Box>
        ) : (
          // Cihaz başına durum: tek bir "Eşitlendi" birden çok cihazda yanıltıyordu. Ad ve durum ayrı satırlarda, sığmayan ad
          // alt satıra geçer: dar kenar çubuğunda (tablet) kesilip okunmaz olmasın
          peers.map((peer) => {
            const status = peerStatus(peer, state.cloudIssues);
            const content = (
              <>
                <Box component="span" sx={{ display: 'flex', mt: '1px' }}>
                  <PeerStatusIcon status={status} />
                </Box>
                <Box component="span" sx={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                  <Box component="span" sx={{ fontSize: 13, fontWeight: 600, color: colors.text, overflowWrap: 'anywhere' }}>
                    {peer.info.name}
                  </Box>
                  <Box component="span" sx={{ fontSize: 12, color: status.icon === 'onay' ? colors.muted : status.color }}>
                    {status.text}
                  </Box>
                </Box>
              </>
            );
            // Bu cihaza mektup varsa satır onları açar (Cihazlar'daki "Mektuplar" satırıyla aynı pencere; POSTA_VE_BULUT.md
            // 3.8 › Mektuplar). Ne olunca gideceği ipucunda; ayrıntısı Cihazlar'da kartın altında
            return (peer.waiting.letters ?? 0) > 0 ? (
              <ButtonBase
                key={peer.info.deviceId}
                title={status.hint}
                aria-haspopup="dialog"
                onClick={() => {
                  setLettersOf(peer.info.deviceId);
                  setLettersOpen(true);
                }}
                sx={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  justifyContent: 'flex-start',
                  gap: 1,
                  minWidth: 0,
                  textAlign: 'left',
                  // Üzerine gelince açılan zemin satırı kaydırmasın: pay kadar dışarı taşar
                  m: '-6px -8px',
                  p: '6px 8px',
                  borderRadius: '10px',
                  '&:hover': { bgcolor: colors.elevated },
                }}
              >
                {content}
                <Box component="span" sx={{ display: 'flex', alignSelf: 'center', color: colors.muted }}>
                  <Icon name="ileri" size={14} />
                </Box>
              </ButtonBase>
            ) : (
              <Box key={peer.info.deviceId} title={status.hint} sx={{ display: 'flex', alignItems: 'flex-start', gap: 1, minWidth: 0 }}>
                {content}
              </Box>
            );
          })
        )}
      </Box>
      {lettersPeer && <LettersDialog device={lettersPeer} open={lettersOpen} onClose={() => setLettersOpen(false)} />}

      <Button variant="outlined" onClick={() => app.lock()} sx={{ height: 44, bgcolor: 'transparent' }}>
        <Icon name="kilit" size={18} />
        {t('Kasayı kilitle')}
      </Button>
    </Box>
  );
}
