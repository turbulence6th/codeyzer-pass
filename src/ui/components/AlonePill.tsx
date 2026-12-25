import React, { useId, useState } from 'react';
import { Box, Button, ButtonBase, Dialog } from '@mui/material';
import { useNavigate } from 'react-router-dom';
import { radius, text } from '../theme/styles';
import { accent, colors } from '../theme/tokens';
import { useT } from '../i18n';
import { Pill } from './Pill';

/**
 * Kasa ekranının "Sadece bu cihazda" etiketi (SyncPill, tek cihazlı kasa; ARAYUZ_KURALLARI.md 5.13): dokununca küçük bir
 * pencere ne demek olduğunu söyler ve ikinci cihazı önerir ("Yeni cihaz ekle"; yedek önerisi güvence şeridinde, 5.13).
 * "Kayıtların yalnız bu cihazda" şeridi kapatıldıktan sonra da öneri bir dokunuş uzakta kalır (23 Aralık 2026).
 */
export function AlonePill() {
  const t = useT();
  const id = useId();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  return (
    <>
      <ButtonBase
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        // 44 px dokunma alanı, yerleşimi kaydırmadan (etiket 30 px)
        sx={{ alignSelf: 'flex-start', maxWidth: '100%', borderRadius: 999, py: '7px', my: '-7px', '&.Mui-focusVisible': { outline: `2px solid ${accent.ring}`, outlineOffset: 2 } }}
      >
        <Pill tone="neutral" icon="bilgi">
          {t('Sadece bu cihazda')}
        </Pill>
      </ButtonBase>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        aria-labelledby={`${id}-baslik`}
        aria-describedby={`${id}-ileti`}
        slotProps={{ paper: { sx: { m: 2, p: 3, width: '100%', maxWidth: 400, borderRadius: radius('dialog', 20), bgcolor: colors.surface, border: `1px solid ${colors.border}` } } }}
      >
        <Box component="h2" id={`${id}-baslik`} sx={text.title2}>
          {t('Kayıtların yalnız bu cihazda')}
        </Box>
        <Box component="p" id={`${id}-ileti`} sx={{ ...text.muted, mt: 1.25 }}>
          {t('İkinci bir cihaz eklersen kayıtların ona da eşitlenir; bu cihaz kaybolursa orada kalır.')}
        </Box>
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.25, mt: 3 }}>
          <Button
            variant="contained"
            fullWidth
            onClick={() => {
              setOpen(false);
              navigate('/cihazlar/ekle');
            }}
          >
            {t('Yeni cihaz ekle')}
          </Button>
          <Button variant="text" fullWidth onClick={() => setOpen(false)}>
            {t('Kapat')}
          </Button>
        </Box>
      </Dialog>
    </>
  );
}
