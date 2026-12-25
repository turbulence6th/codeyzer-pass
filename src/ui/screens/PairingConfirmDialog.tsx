import React from 'react';
import { Box, Button, Dialog } from '@mui/material';
import { useAppState, useVault } from '../AppContext';
import { Icon } from '../components/Icon';
import { Page } from '../components/Page';
import { isDesktopPlatform, platformLabel, spacedCode } from '../format';
import { radius, text } from '../theme/styles';
import { colors, fonts } from '../theme/tokens';
import { useT } from '../i18n';

/**
 * Son onay, karşı cihazın anahtarını ağdan öğrenen tarafta: QR'ı başkası da görmüş olabilir, bu yüzden iki ekrandaki
 * güvenlik kodu karşılaştırılmadan eşleşme tamamlanmaz. Bugünkü yönde QR'ı gösteren kasa sahibi, ters yönde (bilgisayar
 * QR gösterir, telefon okur) yeni cihaz onaylar. Uygulamanın her yerinde açılabilir.
 */
export function PairingConfirmDialog() {
  const t = useT();
  const app = useVault();
  const { pairing } = useAppState();
  if (pairing?.stage !== 'confirm') return null;
  const joining = pairing.role === 'joiner';
  const other = pairing.role === 'joiner' ? pairing.inviter : pairing.joiner;
  const { code } = pairing;

  return (
    <Dialog open fullScreen onClose={() => app.confirmPairing(false)} aria-labelledby="eslesme-basligi">
      <Page center gap={0}>
        <Box sx={{ flex: 1 }} />
        <Box
          component="span"
          sx={{
            width: 72,
            height: 72,
            borderRadius: radius('card', 20),
            bgcolor: colors.surface,
            border: `1px solid ${colors.border}`,
            color: colors.primaryText,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name={isDesktopPlatform(other.platform) ? 'dizustu' : 'telefon'} size={34} strokeWidth={1.6} />
        </Box>
        <Box component="h1" id="eslesme-basligi" sx={{ ...text.title1, fontSize: 24, lineHeight: '30px', mt: 2.5 }}>
          {joining ? t('{device} bu cihazı kasasına eklemek istiyor', { device: other.name }) : t('{device} bağlanmak istiyor', { device: other.name })}
        </Box>
        <Box component="p" sx={{ ...text.muted, mt: 0.75 }}>
          {t('{platform} · aynı ağda', { platform: platformLabel(other.platform) })}
        </Box>
        <Box component="p" sx={{ ...text.body, mt: 5 }}>
          {joining ? t('{device} ekranında da bu kodu görmelisin:', { device: other.name }) : t('Yeni cihazın ekranında da bu kodu görmelisin:')}
        </Box>
        <Box sx={{ mt: 1.5, fontFamily: fonts.mono, fontVariantLigatures: 'none', fontSize: 40, fontWeight: 600, letterSpacing: '0.08em' }}>{spacedCode(code)}</Box>
        <Box sx={{ flex: 1 }} />
        <Box sx={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 1.25 }}>
          <Button variant="contained" size="large" onClick={() => app.confirmPairing(true)}>
            {t('Kodlar aynı, onayla')}
          </Button>
          <Button variant="text" size="large" onClick={() => app.confirmPairing(false)} sx={{ color: colors.danger }}>
            {t('Reddet')}
          </Button>
        </Box>
        <Box component="p" sx={{ m: 0, mt: 1.5, fontSize: 13, color: colors.muted }}>
          {/* Ters yönde QR'ı gören biri teklifiyle araya girerse kasası açık cihaz kod göstermez (inceleme bulgusu H19) */}
          {joining
            ? t('Kodlar farklıysa ya da {device} ekranında kod yoksa reddet: bu cihazın QR kodunu başka biri okumuş olabilir.', { device: other.name })
            : t('Kodlar farklıysa reddet: QR kodunu başka biri görmüş olabilir.')}
        </Box>
      </Page>
    </Dialog>
  );
}
