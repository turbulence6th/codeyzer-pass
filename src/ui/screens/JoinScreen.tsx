import React, { useEffect, useRef, useState } from 'react';
import { Box, Button } from '@mui/material';
import { messageOf } from '../../app/errorMessages';
import type { PairingView } from '../../app/VaultApp';
import useNotifier from '../../hooks/useNotifier';
import { isDesktopOs } from '../../services/uiPlatform';
import { useAppState, usePlatform, useRun, useVault } from '../AppContext';
import { Field, Notice } from '../components/Controls';
import { Icon } from '../components/Icon';
import { UnlockSetupNotice, useUnlockReadiness } from '../components/UnlockSetupNotice';
import { Page, StepHeader } from '../components/Page';
import { Pill } from '../components/Pill';
import { QrCode } from '../components/QrCode';
import { QrScanBox, useScanSupported } from '../components/QrScan';
import { countdown, isDesktopPlatform, platformLabel, spacedCode } from '../format';
import { useNow } from '../hooks';
import { radius, text } from '../theme/styles';
import { colors, fonts } from '../theme/tokens';
import { useT } from '../i18n';
import { LeftBehindNotice } from './WelcomeScreen';

type JoinProgress = Extract<PairingView, { role: 'joiner'; stage: 'searching' | 'waiting' }>;
type ShowingCode = Extract<PairingView, { role: 'joiner'; stage: 'showing' }>;

export function JoinScreen() {
  const t = useT();
  const app = useVault();
  const state = useAppState();
  const run = useRun();
  const { ui } = usePlatform();
  const { notifySuccess, notifyError } = useNotifier();
  const [name, setName] = useState('');
  const [scanning, setScanning] = useState(false);
  const canScan = useScanSupported();
  const readiness = useUnlockReadiness();
  // Masaüstünde (ve kamerası olmayan cihazda) kamera yerine QR: bu cihaz kodunu gösterir, kasası açık telefon okur
  const showsCode = isDesktopOs(ui) || canScan === false;
  const cancelled = useRef(false);
  const pairing = state.pairing?.role === 'joiner' ? state.pairing : undefined;

  useEffect(() => {
    void app.defaultDeviceName().then((suggested) => setName((current) => current || suggested));
  }, [app]);

  // Ekrandan çıkılırsa süren arama iptal edilir
  useEffect(
    () => () => {
      cancelled.current = true;
      app.closePairing();
    },
    [app]
  );

  const join = async (value: string) => {
    const joined = await run(async () => {
      await app.joinWithCode(name, value);
      return true;
    });
    if (joined) notifySuccess(t('Kasa bu cihaza geldi'));
  };

  const showCode = async () => {
    cancelled.current = false;
    try {
      await app.joinShowingCode(name);
      notifySuccess(t('Kasa bu cihaza geldi'));
    } catch (error) {
      // Eşleşmenin hatası ekranda yazar; vazgeçilince bir şey gösterilmez
      if (!cancelled.current && app.getState().pairing?.stage !== 'failed') notifyError(messageOf(error));
    }
  };

  const cancel = () => {
    cancelled.current = true;
    app.closePairing();
  };

  if (pairing?.stage === 'showing') {
    return <ShowCodeView pairing={pairing} onCancel={cancel} />;
  }
  if (pairing && (pairing.stage === 'searching' || pairing.stage === 'waiting')) {
    return <JoinProgressView pairing={pairing} onCancel={cancel} />;
  }

  return (
    <Page gap={2.75}>
      <StepHeader to="/" label={t('Diğer cihazımdan bağlan')} />
      {/* "Yeniden bağlan"dan sonra: silmenin ulaşamadığı cihazlar (karşılama ekranındaki not) */}
      <LeftBehindNotice />
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.25 }}>
        <Box component="h1" sx={{ ...text.title1, fontSize: 26, lineHeight: '32px' }}>
          {t('Bu cihazı kasana ekle')}
        </Box>
        <Box component="p" sx={text.muted}>
          {showsCode
            ? t('Bu cihaz bir QR kodu gösterecek; kasanın açık olduğu telefonda okutman yeterli.')
            : t("Kasanın açık olduğu cihazda Cihazlar › Yeni cihaz ekle'ye dokun ve orada çıkan kodu okut.")}
        </Box>
      </Box>

      {!state.networkSupported && (
        <Notice>{t('Bu platformda cihazlar arası bağlantı henüz hazır değil. Şimdilik bu cihazda yeni bir kasa oluşturabilirsin.')}</Notice>
      )}
      {pairing?.stage === 'failed' && <Notice>{pairing.message}</Notice>}

      <Box
        component="form"
        onSubmit={(event: React.FormEvent) => {
          event.preventDefault();
          if (showsCode) void showCode();
          else setScanning(true);
        }}
        sx={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}
      >
        <Field label={t('Bu cihazın adı')} value={name} onChange={(event) => setName(event.target.value)} inputProps={{ maxLength: 40 }} />
        {scanning && (
          <QrScanBox
            hint={t("Kasanın açık olduğu cihazda Cihazlar › Yeni cihaz ekle'deki kodu çerçeveye getir.")}
            onResult={(value) => {
              setScanning(false);
              void join(value);
            }}
            onCancel={() => setScanning(false)}
          />
        )}
        <Box sx={{ flex: 1 }} />
        <UnlockSetupNotice readiness={readiness} />
        {!scanning && (showsCode || canScan) && (
          <Button type="submit" variant="contained" size="large" disabled={!name.trim() || !state.networkSupported || !readiness.ready}>
            <Icon name={showsCode ? 'qr' : 'kamera'} />
            {showsCode ? t('QR kodunu göster') : t('Kamerayla okut')}
          </Button>
        )}
      </Box>
    </Page>
  );
}

/** Ters yön: bu cihazın QR'ı. Kasası açık telefon Cihazlar › Yeni cihaz ekle › Bilgisayar ile okur (ARAYUZ_KURALLARI.md 5.13). */
function ShowCodeView({ pairing, onCancel }: { pairing: ShowingCode; onCancel(): void }) {
  const t = useT();
  const now = useNow();
  return (
    <Page gap={2.75}>
      <StepHeader to="/" label={t('Diğer cihazımdan bağlan')} />
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.25 }}>
        <Box component="h1" sx={{ ...text.title1, fontSize: 26, lineHeight: '32px' }}>
          {t('Telefonunla bu kodu okut')}
        </Box>
        <Box component="p" sx={text.muted}>
          {t(
            "Kasanın açık olduğu telefonda Codeyzer Pass'te Cihazlar › Yeni cihaz ekle'ye dokun, “Bilgisayar”ı seç ve bu kodu okut. Telefonun kamera uygulamasıyla değil, Codeyzer Pass'in içinden okut.",
          )}
        </Box>
      </Box>
      <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1.75 }}>
        {/* Büyük çizilir: telefon kamerası uzaktan da okusun */}
        <QrCode value={pairing.qr} size={320} label={t('Bu cihazın eşleştirme kodu')} />
        <Pill tone="neutral" icon="saat" align="center">
          {t('Kod {time} sonra geçersiz olur', { time: countdown(pairing.expiresAt - now) })}
        </Pill>
      </Box>
      <Box component="p" sx={{ ...text.muted, fontSize: 13, textAlign: 'center' }}>
        {t('İki cihaz aynı Wi-Fi ağında olsun. Telefon okuyunca burada bir güvenlik kodu çıkar.')}
      </Box>
      <Box sx={{ flex: 1 }} />
      <Button variant="text" onClick={onCancel}>
        {t('Vazgeç')}
      </Button>
    </Page>
  );
}

function JoinProgressView({ pairing, onCancel }: { pairing: JoinProgress; onCancel(): void }) {
  const t = useT();
  const { inviter, code, stage } = pairing;
  return (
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
        <Icon name={isDesktopPlatform(inviter.platform) ? 'dizustu' : 'telefon'} size={34} strokeWidth={1.6} />
      </Box>
      <Box component="h1" sx={{ ...text.title1, fontSize: 24, lineHeight: '30px', mt: 2.5 }}>
        {t('{device} ile bağlanılıyor', { device: inviter.name })}
      </Box>
      <Box component="p" sx={{ ...text.muted, mt: 0.75 }} aria-live="polite">
        {stage === 'searching'
          ? t('{platform} · aynı ağda aranıyor…', { platform: platformLabel(inviter.platform) })
          : t('{device} ekranında onay bekleniyor…', { device: inviter.name })}
      </Box>
      {/* Taahhütlü eşleşmede (3.14) kod diğer cihaz bulunup cevap verince gelir */}
      {code && (
        <>
          <Box component="p" sx={{ ...text.body, mt: 5 }}>
            {t('Diğer cihazında da bu kodu görmelisin:')}
          </Box>
          <Box sx={{ mt: 1.5, fontFamily: fonts.mono, fontVariantLigatures: 'none', fontSize: 40, fontWeight: 600, letterSpacing: '0.08em' }}>{spacedCode(code)}</Box>
        </>
      )}
      <Box sx={{ flex: 1 }} />
      <Button variant="text" onClick={onCancel}>
        {t('Vazgeç')}
      </Button>
    </Page>
  );
}
