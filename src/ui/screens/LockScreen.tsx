import React, { useCallback, useEffect, useState } from 'react';
import { Box, Button, ButtonBase } from '@mui/material';
import { SecretLostError } from '../../services/secretStore/SecretStore';
import { useAppState, usePlatform, useRun, useVault } from '../AppContext';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Notice } from '../components/Controls';
import { Icon } from '../components/Icon';
import { LogoMark } from '../components/Logo';
import { Page } from '../components/Page';
import { UnlockSetupNotice, useUnlockReadiness } from '../components/UnlockSetupNotice';
import { UpdateNotice, UpdateStrip, useUpdateBanner } from '../components/UpdateNotice';
import { minutesLabel, unlockIcon, unlockLabel } from '../format';
import { useIsDesktop } from '../hooks';
import { lostKeysResetNotice } from '../resetNotice';
import { text } from '../theme/styles';
import { accent, colors } from '../theme/tokens';
import { tCount } from '../../i18n/locale';
import { useT } from '../i18n';

/**
 * Doğrulama kendiliğinden sadece açılışta, kasa henüz açılmamışken ve bir kez istenir; masaüstünde pencere gizli
 * başladıysa (girişte, menü çubuğunda) kullanıcı pencereyi ilk açtığında. Kasa açıldıktan sonra kilitlenince
 * (elle, hareketsizlik, ekran kilidi) sorulmaz: ekran kilitlenirken Touch ID penceresi çıkmaz, kullanıcı düğmeye basar.
 */
let promptedOnLaunch = false;


export function LockScreen({ autoPrompt }: { autoPrompt: boolean }) {
  const t = useT();
  const app = useVault();
  const { self, recordCount, unlockMethod, settings, busy, keysLost } = useAppState();
  const { ui, visibility } = usePlatform();
  const run = useRun();
  // Güncelleme kasa kilitliyken de gösterilir (masaüstünde çoğu kullanıcı pencereyi yalnız kilidi açmak için görür): geniş
  // düzende en üstte şerit, dar düzende sütunda kart
  const desktop = useIsDesktop();
  const update = useUpdateBanner();
  const method = unlockLabel(unlockMethod, ui);
  const unlock = useCallback(
    () =>
      void run(() =>
        app.unlock().catch((error: unknown) => {
          // Anahtarlar kaybolduysa ne olduğunu ve çıkış yolunu kart söyler: bildirim aynı metni tekrarlamaz
          if (!(error instanceof SecretLostError)) throw error;
        })
      ),
    [app, run]
  );
  // Doğrulama kurulu değilse kendiliğinden sorulmaz (hata verirdi): ne yapılacağı yazar, kurulunca düğmeyle açılır
  const readiness = useUnlockReadiness();

  useEffect(() => {
    if (!autoPrompt || promptedOnLaunch || unlockMethod === 'none' || !readiness.ready) return;
    let active = true;
    const prompt = () => {
      if (!active || promptedOnLaunch) return;
      promptedOnLaunch = true;
      unlock();
    };
    const stop = visibility.onVisible(prompt);
    void visibility.isVisible().then((visible) => visible && prompt());
    return () => {
      active = false;
      stop();
    };
  }, [autoPrompt, unlockMethod, unlock, visibility, readiness.ready]);

  return (
    <Page center gap={0} banner={desktop && update ? <UpdateStrip view={update} /> : undefined}>
      <Box sx={{ flex: 1 }} />
      <LogoMark size={72} />
      <Box component="h1" sx={{ ...text.title1, fontSize: 26, lineHeight: '32px', mt: 3 }}>
        {t('Kasa kilitli')}
      </Box>
      <Box component="p" sx={{ m: 0, mt: 0.75, fontSize: 15, color: colors.muted }}>
        {self?.name} · {tCount(recordCount, '{count} kayıt·tekil', '{count} kayıt')}
      </Box>

      <ButtonBase
        onClick={unlock}
        disabled={busy > 0}
        aria-label={method ? t('{method} ile kilidi aç', { method }) : t('Kilidi aç')}
        sx={{
          mt: 7,
          width: 112,
          height: 112,
          borderRadius: 999,
          bgcolor: colors.surface,
          border: `2px solid ${accent.border}`,
          color: colors.primaryText,
          '&:hover': { bgcolor: colors.elevated },
          '&.Mui-focusVisible': { outline: `2px solid ${accent.ring}`, outlineOffset: 4 },
        }}
      >
        <Icon name={unlockIcon(unlockMethod)} size={48} strokeWidth={1.6} />
      </ButtonBase>
      <Box component="p" sx={{ m: 0, mt: 2, fontSize: 16, fontWeight: 700 }}>
        {method ? t('{method} ile aç', { method }) : t('Kilidi aç')}
      </Box>
      <Box sx={{ mt: 3, width: '100%', maxWidth: 420, display: 'flex', flexDirection: 'column', gap: 1.25 }}>
        <UnlockSetupNotice readiness={readiness} />
        {keysLost && <LostKeys message={keysLost} />}
        {!desktop && <UpdateNotice />}
      </Box>

      <Box sx={{ flex: 1 }} />
      <Box component="p" sx={{ m: 0, mt: 1.5, fontSize: 13, color: colors.muted }}>
        {settings.lockOnLeave
          ? t('Uygulamadan çıkınca kasa kendiliğinden kilitlenir.')
          : settings.autoLockMinutes > 0
            ? t('{duration} işlem yapılmazsa kasa kendiliğinden kilitlenir.', { duration: minutesLabel(settings.autoLockMinutes) })
            : t('Otomatik kilit kapalı.')}
      </Box>
      {ui === 'web' && unlockMethod === 'none' && (
        <Box component="p" sx={{ m: 0, mt: 1, fontSize: 12, color: colors.muted }}>
          {t('Geliştirme ortamı: tarayıcıda biyometri yok, kilit dokununca açılır.')}
        </Box>
      )}
    </Page>
  );
}

/**
 * Bu cihazın anahtarları kayboldu (AppState.keysLost): kasa burada artık açılamaz. Ne olduğu (platformun iletisi) ve
 * çıkış yolu: bu cihazdaki kasayı silmek (kimlik sorulmaz). Onaydan önce kasanın nerede durduğu ve henüz hiçbir yere
 * gitmemiş değişiklikler gösterilir; silinince kurulum ekranına dönülür (yeniden bağlanma ya da yedekten kurma).
 */
function LostKeys({ message }: { message: string }) {
  const t = useT();
  const app = useVault();
  const run = useRun();
  const { busy } = useAppState();
  const [asking, setAsking] = useState(false);
  // Pencere kapanırken metin boşalmasın: son metin kalır
  const [notice, setNotice] = useState('');
  const ask = () =>
    void run(async () => {
      setNotice(lostKeysResetNotice(await app.lostVaultInfo()));
      setAsking(true);
    });

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.25, width: '100%', textAlign: 'left' }}>
      <Notice>{message}</Notice>
      <Button variant="outlined" color="error" size="large" disabled={busy > 0} onClick={ask}>
        {t('Bu cihazdaki kasayı sil')}
      </Button>
      <ConfirmDialog
        open={asking}
        title={t('Bu cihazdaki kasa silinsin mi?')}
        message={notice}
        confirmLabel={t('Kasayı sil')}
        onConfirm={() => {
          setAsking(false);
          void run(() => app.resetDevice());
        }}
        onClose={() => setAsking(false)}
      />
    </Box>
  );
}
