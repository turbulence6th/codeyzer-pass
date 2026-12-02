import React, { useState } from 'react';
import { Box, Button, Checkbox } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import { useAppState, usePlatform, useVault } from '../AppContext';
import { Notice } from '../components/Controls';
import { Icon, IconName } from '../components/Icon';
import { LogoMark, Wordmark } from '../components/Logo';
import { Page } from '../components/Page';
import { UnlockSetupNotice, useUnlockReadiness } from '../components/UnlockSetupNotice';
import { inSentence, unlockIcon, unlockLabel } from '../format';
import { colors } from '../theme/tokens';
import { privacyPolicyUrl } from '../links';
import { leftBehindNotice } from '../resetNotice';
import { useLocale, useT } from '../i18n';

/**
 * Gizlilik politikasının onayı (AppGallery kural 7.5: ilk açılışta politikaya açık yönlendirme). Oturum boyunca hatırlanır,
 * geri dönünce yeniden sorulmaz; diske yazılmaz: yeni cihaz eşleşme bitmeden bir şey yazmaz (AGENTS.md 3.5).
 */
let privacyAccepted = false;

export function WelcomeScreen() {
  const t = useT();
  const locale = useLocale();
  const [accepted, setAccepted] = useState(privacyAccepted);
  const { unlockMethod } = useAppState();
  const { ui, files } = usePlatform();
  const method = unlockLabel(unlockMethod, ui);
  // Kilidi açacak doğrulama yoksa kurulan kasa ilk kilitten sonra açılamazdı: girişler kurulana kadar kapalı
  const readiness = useUnlockReadiness();
  const features: Array<{ icon: IconName; title: string; detail: string }> = [
    { icon: 'kalkan', title: t('Uçtan uca şifreli'), detail: t('Her cihaz kasayı kendi anahtarıyla saklar.') },
    { icon: 'qr', title: t('QR ile eşleşme'), detail: t('Hesap, IP adresi ya da parola girmeden.') },
    {
      icon: unlockIcon(unlockMethod),
      title: t('Ana parola yok'),
      detail: method ? t('Kilidi {method} açar.', { method: inSentence(method) }) : t('Kasa bu cihazın kilidiyle korunur.'),
    },
  ];

  return (
    <Page gap={4}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
        <LogoMark size={48} />
        <Wordmark size={22} />
      </Box>

      <LeftBehindNotice />

      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
        <Box component="h1" sx={{ m: 0, fontSize: 30, lineHeight: '36px', fontWeight: 800, letterSpacing: '-0.02em' }}>
          {t('Parolaların sadece senin cihazlarında')}
        </Box>
        <Box component="p" sx={{ m: 0, fontSize: 16, lineHeight: '24px', color: colors.muted }}>
          {t('Sunucu yok, ana parola yok. Cihazların birbirini QR ile tanır ve aynı ağda kendiliğinden eşitlenir.')}
        </Box>
      </Box>

      <Box component="ul" sx={{ m: 0, p: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 2.25 }}>
        {features.map((feature) => (
          <Box component="li" key={feature.title} sx={{ display: 'flex', alignItems: 'center', gap: 1.75 }}>
            <Box
              component="span"
              sx={{
                width: 44,
                height: 44,
                flex: 'none',
                borderRadius: '12px',
                bgcolor: colors.surface,
                border: `1px solid ${colors.border}`,
                color: colors.primaryText,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon name={feature.icon} size={22} />
            </Box>
            <Box component="span" sx={{ display: 'flex', flexDirection: 'column', gap: 0.25 }}>
              <Box component="span" sx={{ fontSize: 15, fontWeight: 700 }}>
                {feature.title}
              </Box>
              <Box component="span" sx={{ fontSize: 13, lineHeight: '18px', color: colors.muted }}>
                {feature.detail}
              </Box>
            </Box>
          </Box>
        ))}
      </Box>

      <Box sx={{ flex: 1 }} />

      <UnlockSetupNotice readiness={readiness} />

      {/* Bağlantı etiketin içinde: ona dokunmak kutuyu işaretlemez, politikayı tarayıcıda açar */}
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
        <Checkbox
          id="gizlilik-onayi"
          checked={accepted}
          onChange={(event) => {
            privacyAccepted = event.target.checked;
            setAccepted(event.target.checked);
          }}
          sx={{ ml: '-9px', color: colors.muted, '&.Mui-checked': { color: colors.primaryLight } }}
        />
        <Box component="label" htmlFor="gizlilik-onayi" sx={{ fontSize: 14, lineHeight: '20px', color: colors.muted, cursor: 'pointer' }}>
          {t('Gizlilik politikasını okudum ve kabul ediyorum.')}{' '}
          <Box
            component="a"
            href={privacyPolicyUrl(locale)}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={t('Gizlilik politikasını oku')}
            sx={{ color: colors.primaryText, fontWeight: 700, textDecoration: 'none', whiteSpace: 'nowrap' }}
          >
            {t('Oku ›')}
          </Box>
        </Box>
      </Box>

      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
        <Button component={RouterLink} to="/yeni-kasa" variant="contained" size="large" disabled={!readiness.ready || !accepted}>
          {t('Yeni kasa oluştur')}
        </Button>
        <Button component={RouterLink} to="/baglan" variant="outlined" size="large" disabled={!readiness.ready || !accepted}>
          <Icon name="qr" />
          {t('Diğer cihazımdan bağlan')}
        </Button>
        {files.isSupported() && (
          <Button component={RouterLink} to="/yedekten" variant="text" size="large" disabled={!readiness.ready || !accepted}>
            <Icon name="yukle" />
            {t('Yedekten geri yükle')}
          </Button>
        )}
      </Box>
    </Page>
  );
}

/**
 * Kasa bu cihazdan silindi ama kendini çıkaran işlem bazı cihazlara bırakılamadı (AppState.leftBehind, KASA_VE_ANAHTARLAR.md
 * 3.16): onları adlarıyla söyler, kullanıcı bu cihazı orada elle çıkarır. "Tamam" denene kadar durur (yalnız bellekte).
 */
function LeftBehindNotice() {
  const t = useT();
  const app = useVault();
  const { leftBehind } = useAppState();
  if (!leftBehind) return null;
  return (
    <Notice
      icon="cihazlar"
      actions={
        <Button size="small" variant="contained" onClick={() => app.dismissLeftBehind()}>
          {t('Tamam')}
        </Button>
      }
    >
      {leftBehindNotice(leftBehind)}
    </Notice>
  );
}
