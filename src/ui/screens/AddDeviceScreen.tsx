import React, { useCallback, useEffect, useState } from 'react';
import { Box, Button } from '@mui/material';
import { useNavigate } from 'react-router-dom';
import { messageOf } from '../../app/errorMessages';
import { useAppState, useRun, useVault } from '../AppContext';
import { BackLink, Notice } from '../components/Controls';
import { Icon, IconName } from '../components/Icon';
import { Pill } from '../components/Pill';
import { QrCode } from '../components/QrCode';
import { QrScanBox, ScanButton, useScanSupported } from '../components/QrScan';
import { Screen } from '../components/Screen';
import { countdown, spacedCode } from '../format';
import { useIsDesktop, useNow } from '../hooks';
import { text } from '../theme/styles';
import { colors, fonts } from '../theme/tokens';
import type { MsgId } from '../../i18n';
import { useT } from '../i18n';

const TIPS: Array<{ icon: IconName; text: MsgId }> = [
  { icon: 'wifi', text: 'İki cihaz aynı Wi-Fi ağında olsun.' },
  { icon: 'kilit', text: 'Kod tek kullanımlıktır; ekranı kimseye gösterme.' },
];

/**
 * QR'ı gösteren taraf. Yeni cihazın isteği gelince onay ekranı (PairingConfirmDialog) açılır. Yeni cihaz bilgisayarsa
 * (kamerası yok) ters yön: onun ekranındaki kod telefondan okutulur, onay önce bilgisayarda verilir. Bu cihaz QR okumuyorsa
 * (bilgisayar) yeni bilgisayarın kodunu kullanıcı telefonuyla okutur: iki bilgisayar telefonsuz eşleşemez. Güvenlik kodu burada
 * bilgisayar bu cihazı bulup selam verince çıkar (inceleme bulgusu H19).
 */
export function AddDeviceScreen() {
  const t = useT();
  const app = useVault();
  const { pairing } = useAppState();
  const run = useRun();
  const navigate = useNavigate();
  const now = useNow();
  const desktop = useIsDesktop();
  const canScan = useScanSupported();
  const [scanning, setScanning] = useState(false);
  // Davet açılamadı: kimlik doğrulanmadı ya da ağ hazır değil (inceleme bulgusu H1); sebep ve yeniden deneme gösterilir
  const [failure, setFailure] = useState<string>();
  const invite = pairing?.role === 'inviter' ? pairing : undefined;

  const start = useCallback(async () => {
    setFailure(undefined);
    try {
      await app.startInvite();
    } catch (error) {
      setFailure(messageOf(error));
    }
  }, [app]);

  useEffect(() => {
    void start();
    return () => app.closePairing();
  }, [app, start]);

  return (
    <Screen gap={2.75} maxWidth={520}>
      <BackLink to="/cihazlar" label={t('Cihazlar')} />
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.25 }}>
        <Box component="h1" sx={{ ...text.title1, fontSize: 26, lineHeight: '32px' }}>
          {t('Yeni cihaz ekle')}
        </Box>
        <Box component="p" sx={text.muted}>
          {t("Yeni cihazda Codeyzer Pass'i aç, “Diğer cihazımdan bağlan”a dokun ve bu kodu okut.")}
          {canScan === true && ` ${t('Yeni cihaz bilgisayarsa onun ekranındaki kodu “Yeni bilgisayarın ekranındaki kodu okut” ile okut.')}`}
          {canScan === false && ` ${t("Yeni cihaz bilgisayarsa onun ekranındaki kodu telefonundaki Codeyzer Pass'le okut (Cihazlar › Yeni cihaz ekle).")}`}
        </Box>
      </Box>

      {failure && !invite && (
        <>
          <Notice>{failure}</Notice>
          <Button variant="outlined" onClick={() => void start()}>
            <Icon name="yenile" size={18} />
            {t('Tekrar dene')}
          </Button>
        </>
      )}

      {invite?.stage === 'waiting' && scanning && (
        <QrScanBox
          hint={t('Yeni bilgisayarın ekranındaki kodu çerçeveye getir.')}
          onResult={(value) => {
            setScanning(false);
            void run(() => app.addDeviceFromCode(value));
          }}
          onCancel={() => setScanning(false)}
        />
      )}

      {invite?.stage === 'waiting' && !scanning && (
        <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1.75 }}>
          {/* Büyük çizilir: odağı zayıf kamera da uzaktan okusun */}
          <QrCode value={invite.qr} size={desktop ? 340 : 288} label={t('Eşleştirme QR kodu')} />
          <Pill tone="neutral" icon="saat" align="center">
            {t('Kod {time} sonra geçersiz olur', { time: countdown(invite.expiresAt - now) })}
          </Pill>
          <Box sx={{ alignSelf: 'stretch', display: 'flex', flexDirection: 'column' }}>
            <ScanButton label={t('Yeni bilgisayarın ekranındaki kodu okut')} onScan={() => setScanning(true)} />
          </Box>
        </Box>
      )}

      {invite?.stage === 'scanned' && (
        <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1.25, py: 2, textAlign: 'center' }}>
          <Box
            component="span"
            sx={{ width: 64, height: 64, borderRadius: '18px', bgcolor: colors.surface, border: `1px solid ${colors.border}`, color: colors.primaryText, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon name="dizustu" size={30} strokeWidth={1.6} />
          </Box>
          <Box component="p" sx={text.title2}>
            {invite.joiner.name}
          </Box>
          {/* Kod yeni cihazın selamıyla gelir (inceleme bulgusu H19): o zamana kadar kod yerine ne beklendiği yazar */}
          {invite.code ? (
            <>
              <Box component="p" sx={{ ...text.body, mt: 1.5 }}>
                {t('{device} ekranında da bu kodu görmelisin. Önce orada onayla, sonra bu cihaz da onay isteyecek:', { device: invite.joiner.name })}
              </Box>
              <Box sx={{ fontFamily: fonts.mono, fontVariantLigatures: 'none', fontSize: 40, fontWeight: 600, letterSpacing: '0.08em' }}>{spacedCode(invite.code)}</Box>
            </>
          ) : (
            <Box component="p" sx={{ ...text.body, mt: 1.5 }}>
              {t('Kod okundu. {device} bu cihazı aynı ağda bulunca iki ekranda da aynı güvenlik kodu çıkar.', { device: invite.joiner.name })}
            </Box>
          )}
          <Pill tone="neutral" icon="saat" align="center">
            {t('Kod {time} sonra geçersiz olur', { time: countdown(invite.expiresAt - now) })}
          </Pill>
        </Box>
      )}

      {invite?.stage === 'confirm' && (
        <Notice tone="neutral" icon="bilgi">
          {t('{device} bağlanmak istiyor. Açılan ekranda güvenlik kodunu karşılaştır.', { device: invite.joiner.name })}
        </Notice>
      )}

      {invite?.stage === 'done' && (
        <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1.5, py: 3, textAlign: 'center' }}>
          <Box
            component="span"
            sx={{ width: 64, height: 64, borderRadius: 999, bgcolor: colors.successTint, color: colors.success, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon name="onay" size={32} strokeWidth={2.4} />
          </Box>
          <Box component="p" sx={text.title2}>
            {t('{device} eklendi', { device: invite.joiner.name })}
          </Box>
          <Box component="p" sx={text.muted}>
            {t('Kasa yeni cihaza gönderildi. Bundan sonra aynı ağdayken kendiliğinden eşitlenirler.')}
          </Box>
          <Button variant="contained" onClick={() => navigate('/cihazlar')} sx={{ mt: 1 }}>
            {t('Cihazlara dön')}
          </Button>
        </Box>
      )}

      {invite?.stage === 'failed' && (
        <>
          <Notice>{invite.message}</Notice>
          <Button variant="outlined" onClick={() => void start()}>
            <Icon name="yenile" size={18} />
            {t('Yeni kod oluştur')}
          </Button>
        </>
      )}

      {invite?.stage !== 'done' && (
        <Box component="ul" sx={{ m: 0, p: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 1.5 }}>
          {TIPS.map((tip) => (
            <Box component="li" key={tip.icon} sx={{ display: 'flex', gap: 1.5, fontSize: 14, lineHeight: '20px', color: colors.muted }}>
              <Icon name={tip.icon} color={colors.primaryText} />
              {t(tip.text)}
            </Box>
          ))}
        </Box>
      )}

      {(invite?.stage === 'waiting' || invite?.stage === 'scanned') && !scanning && (
        <Box
          aria-live="polite"
          sx={{ mt: 'auto', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 1.25, height: 54, borderRadius: '14px', bgcolor: colors.surface, border: `1px solid ${colors.border}`, fontSize: 15, fontWeight: 700 }}
        >
          <Box
            component="span"
            sx={{
              width: 10,
              height: 10,
              borderRadius: 999,
              bgcolor: colors.primaryText,
              animation: 'nabiz 1.4s ease-in-out infinite',
              '@keyframes nabiz': { '0%, 100%': { opacity: 0.35 }, '50%': { opacity: 1 } },
              '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
            }}
          />
          {invite.stage === 'waiting'
            ? t('Yeni cihaz bekleniyor…')
            : invite.code
              ? t('{device} onayı bekleniyor…', { device: invite.joiner.name })
              : t('{device} bu cihazı arıyor…', { device: invite.joiner.name })}
        </Box>
      )}
    </Screen>
  );
}
