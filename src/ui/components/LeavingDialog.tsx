import React from 'react';
import { Box, CircularProgress, Dialog } from '@mui/material';
import { useAppState } from '../AppContext';
import { text } from '../theme/styles';
import { colors } from '../theme/tokens';
import { useT } from '../i18n';

/**
 * Kasa bu cihazdan silinmeden önce diğer cihazlara bildirilirken (AppState.leaving, KASA_VE_ANAHTARLAR.md 3.16): bekleyiş
 * en çok birkaç saniye sürer, ekran boş kalmaz (ARAYUZ_KURALLARI.md 5.11). Kapatılamaz: silme başladı, iş kendisi biter.
 */
export function LeavingDialog() {
  const t = useT();
  const { leaving } = useAppState();
  return (
    <Dialog open={leaving} aria-labelledby="ayrilis-basligi" aria-describedby="ayrilis-aciklamasi">
      <Box sx={{ p: 3, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1.5, textAlign: 'center', maxWidth: 360 }}>
        <CircularProgress size={28} thickness={4} sx={{ color: colors.primaryText }} />
        <Box component="h2" id="ayrilis-basligi" sx={{ ...text.body, m: 0, fontWeight: 700 }}>
          {t('Diğer cihazlara bildiriliyor…')}
        </Box>
        <Box component="p" id="ayrilis-aciklamasi" sx={{ ...text.muted, m: 0 }}>
          {t('Bu cihaz kendini diğer cihazlarının listesinden çıkarıyor; ardından kasa bu cihazdan silinir.')}
        </Box>
      </Box>
    </Dialog>
  );
}
