import React, { useEffect } from 'react';
import { Box, Button } from '@mui/material';
import type { UnlockReadiness } from '../../services/secretStore/SecretStore';
import { useAppState, usePlatform, useRun, useVault } from '../AppContext';
import { Notice } from './Controls';
import { useT } from '../i18n';

/**
 * Kilidi açacak doğrulama bu cihazda kurulu mu (AppState.unlockReadiness). Ekran açılınca ve uygulamaya dönülünce
 * (kullanıcı sistem ayarından döner; masaüstünde pencere zaten görünürken odak gelir) yeniden sorulur.
 */
export function useUnlockReadiness(): UnlockReadiness {
  const app = useVault();
  const { unlockReadiness } = useAppState();
  const { visibility } = usePlatform();

  useEffect(() => {
    const recheck = () => void app.recheckUnlock();
    recheck();
    window.addEventListener('focus', recheck);
    const stop = visibility.onVisible(recheck);
    return () => {
      window.removeEventListener('focus', recheck);
      stop();
    };
  }, [app, visibility]);

  return unlockReadiness;
}

/** Doğrulama kurulu değilse ne yapılacağı (platformun metni) ve sistem ayarını açan düğme; kuruluysa hiçbir şey. */
export function UnlockSetupNotice({ readiness }: { readiness: UnlockReadiness }) {
  const t = useT();
  const app = useVault();
  const run = useRun();
  if (readiness.ready) return null;
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.25, width: '100%', textAlign: 'left' }}>
      <Notice>{readiness.message ?? t('Bu cihazda kilidi açacak doğrulama kurulu değil.')}</Notice>
      {readiness.setupAction && (
        <Button variant="outlined" size="large" onClick={() => void run(() => app.openUnlockSetup())}>
          {readiness.setupAction}
        </Button>
      )}
    </Box>
  );
}
