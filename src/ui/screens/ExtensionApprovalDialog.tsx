import React, { useEffect, useState } from 'react';
import { Box, Button, Dialog } from '@mui/material';
import type { ExtensionApproval } from '../../services/extensionLink/ExtensionLinkService';
import { usePlatform } from '../AppContext';
import { Icon } from '../components/Icon';
import { spacedCode } from '../format';
import { text } from '../theme/styles';
import { colors, fonts } from '../theme/tokens';
import { useT } from '../i18n';

type Pending = ExtensionApproval & { answer(approved: boolean): void };

/**
 * Masaüstü: yeni bir tarayıcı eklentisinin bağlanma onayı. Kod eklentidekiyle aynıysa onaylanır;
 * onaylanan tarayıcı kasa açıkken hesapları görebilir, doldurabilir ve düzenleyebilir.
 */
export function ExtensionApprovalDialog() {
  const t = useT();
  const { extensionLink } = usePlatform();
  const [pending, setPending] = useState<Pending>();

  useEffect(() => {
    extensionLink.onApproval((approval) => new Promise<boolean>((answer) => setPending({ ...approval, answer })));
    return () => extensionLink.onApproval(undefined);
  }, [extensionLink]);

  if (!pending) return null;
  const answer = (approved: boolean) => {
    pending.answer(approved);
    setPending(undefined);
  };

  return (
    <Dialog
      open
      onClose={() => answer(false)}
      aria-labelledby="eklenti-onay-basligi"
      slotProps={{ paper: { sx: { m: 2, p: 3, width: '100%', maxWidth: 420, borderRadius: '20px', bgcolor: colors.surface, border: `1px solid ${colors.border}` } } }}
    >
      <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 1.25 }}>
        <Box
          component="span"
          sx={{ width: 56, height: 56, borderRadius: '16px', bgcolor: colors.elevated, color: colors.primaryText, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
        >
          <Icon name="ag" size={28} strokeWidth={1.6} />
        </Box>
        <Box component="h2" id="eklenti-onay-basligi" sx={{ ...text.title2, mt: 1 }}>
          {t('{device} bağlanmak istiyor', { device: pending.name })}
        </Box>
        <Box component="p" sx={{ ...text.muted, fontSize: 14, lineHeight: '20px' }}>
          {t('Onaylarsan bu tarayıcı, kasa açıkken hesapları görebilir, doldurabilir ve düzenleyebilir. Eklentide de bu kodu görmelisin:')}
        </Box>
        <Box sx={{ fontFamily: fonts.mono, fontVariantLigatures: 'none', fontSize: 34, fontWeight: 600, letterSpacing: '0.08em', my: 1 }}>{spacedCode(pending.code)}</Box>
        <Box sx={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 1 }}>
          <Button variant="contained" onClick={() => answer(true)}>
            {t('Kodlar aynı, onayla')}
          </Button>
          <Button variant="text" onClick={() => answer(false)} sx={{ color: colors.danger }}>
            {t('Reddet')}
          </Button>
        </Box>
        <Box component="p" sx={{ m: 0, fontSize: 12, color: colors.muted }}>
          {t('Bu isteği sen başlatmadıysan reddet.')}
        </Box>
      </Box>
    </Dialog>
  );
}
