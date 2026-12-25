import React, { useEffect, useState } from 'react';
import { Box, Button } from '@mui/material';
import { useAppState, useRun, useVault } from '../AppContext';
import { Field } from '../components/Controls';
import { Page, StepHeader } from '../components/Page';
import { UnlockSetupNotice, useUnlockReadiness } from '../components/UnlockSetupNotice';
import { text } from '../theme/styles';
import { colors } from '../theme/tokens';
import { useT } from '../i18n';

export function NewVaultScreen() {
  const t = useT();
  const app = useVault();
  const { busy } = useAppState();
  const run = useRun();
  const [name, setName] = useState('');
  const readiness = useUnlockReadiness();

  useEffect(() => {
    void app.defaultDeviceName().then((suggested) => setName((current) => current || suggested));
  }, [app]);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    void run(() => app.createVault(name));
  };

  return (
    <Page gap={2.75}>
      <StepHeader to="/" label={t('Yeni kasa')} />
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.25 }}>
        <Box component="h1" sx={{ ...text.title1, fontSize: 26, lineHeight: '32px' }}>
          {t('Bu cihaza bir ad ver')}
        </Box>
        <Box component="p" sx={text.muted}>
          {t("Kasana eklediğin diğer cihazlar bu cihazı bu adla görür. Adı sonra Cihazlar'dan değiştirebilirsin.")}
        </Box>
      </Box>
      <Box component="form" onSubmit={submit} sx={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <Field
          label={t('Cihaz adı')}
          value={name}
          onChange={(event) => setName(event.target.value)}
          autoFocus
          inputProps={{ maxLength: 40, autoComplete: 'off' }}
        />
        {/* Hesap yok, kurtaran da yok: ilk adımda sakin bir cümleyle (ARAYUZ_KURALLARI.md 5.13) */}
        <Box component="p" sx={{ m: 0, mt: -0.5, fontSize: 13, lineHeight: '19px', color: colors.muted }}>
          {t('Hesap yok, kasan yalnız cihazlarında. İkinci bir cihaz ya da şifreli yedek kayıtlarını korur.')}
        </Box>
        <Box sx={{ flex: 1 }} />
        <UnlockSetupNotice readiness={readiness} />
        <Button type="submit" variant="contained" size="large" disabled={!name.trim() || busy > 0 || !readiness.ready}>
          {t('Kasayı oluştur')}
        </Button>
      </Box>
    </Page>
  );
}
