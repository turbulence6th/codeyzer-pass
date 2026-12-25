import React, { useState } from 'react';
import { Box, Button, Dialog } from '@mui/material';
import { useAppState, usePlatform, useRun, useVault } from '../AppContext';
import { refreshExtensionClientsSoon } from '../extensionClients';
import { Icon } from '../components/Icon';
import { spacedCode } from '../format';
import { text } from '../theme/styles';
import { colors, fonts } from '../theme/tokens';
import { useT } from '../i18n';

/**
 * Masaüstü: yeni bir tarayıcı eklentisinin bağlanma onayı. Kod eklentidekiyle aynıysa onaylanır; onaylanan tarayıcı kasa
 * açıkken hesapları görebilir, doldurabilir ve düzenleyebilir. İstek ve cevap VaultApp'tedir: onaylamak kimliği yeniden
 * doğrular (approveExtension; vazgeçilirse pencere açık kalır), reddetmek sormaz. Süresi dolan istek durumdan düşer.
 */
export function ExtensionApprovalDialog() {
  const t = useT();
  const app = useVault();
  const run = useRun();
  const { extensionLink } = usePlatform();
  const { extensionApproval: pending } = useAppState();
  const [approving, setApproving] = useState(false);

  if (!pending) return null;
  const approve = async () => {
    if (approving) return;
    setApproving(true);
    try {
      // Onaylanan tarayıcıyla eklentiyi kurma önerileri gider (5.14)
      if (await run(() => app.approveExtension())) refreshExtensionClientsSoon(extensionLink);
    } finally {
      setApproving(false);
    }
  };
  // Sistemin doğrulama penceresi açıkken pencerenin dışına tıklamak isteği reddetmez
  const reject = () => {
    if (!approving) app.rejectExtension();
  };

  return (
    <Dialog
      open
      onClose={reject}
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
          <Button variant="contained" onClick={() => void approve()} disabled={approving}>
            {t('Kodlar aynı, onayla')}
          </Button>
          <Button variant="text" onClick={reject} disabled={approving} sx={{ color: colors.danger }}>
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
