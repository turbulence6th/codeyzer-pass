import React from 'react';
import { Box, Button } from '@mui/material';
import { useAppState, useVault } from '../AppContext';
import { LogoMark } from '../components/Logo';
import { Page } from '../components/Page';
import { text } from '../theme/styles';
import { useT } from '../i18n';

export function LoadingScreen() {
  const t = useT();
  return (
    <Page center>
      <Box sx={{ flex: 1, display: 'flex', alignItems: 'center' }} aria-busy="true" aria-label={t('Yükleniyor')}>
        <LogoMark size={72} />
      </Box>
    </Page>
  );
}

/** Depo okunamadığında: kurulum ekranına düşmek yerine hatayı gösterir (eski kasanın üstüne yazılmasın). */
export function FailedScreen() {
  const t = useT();
  const app = useVault();
  const { error } = useAppState();
  return (
    <Page center gap={0}>
      <Box sx={{ flex: 1 }} />
      <LogoMark size={72} />
      <Box component="h1" sx={{ ...text.title1, fontSize: 24, mt: 3 }}>
        {t('Kasa açılamadı')}
      </Box>
      <Box component="p" sx={{ ...text.muted, mt: 1 }}>
        {error}
      </Box>
      <Box sx={{ flex: 1 }} />
      <Button variant="contained" size="large" fullWidth onClick={() => void app.start()}>
        {t('Tekrar dene')}
      </Button>
    </Page>
  );
}
