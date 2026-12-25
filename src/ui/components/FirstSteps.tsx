import { useEffect, useSyncExternalStore } from 'react';
import { Box, Button } from '@mui/material';
import { useNavigate } from 'react-router-dom';
import { emptyVaultLead, firstSteps, FirstStep } from '../../app/firstSteps';
import { connectStepDialog, StepDialogStore } from '../../app/stepDialog';
import type { VaultApp } from '../../app/VaultApp';
import { useAppState, usePermissionMonitor, usePermissions, usePlatform, useRun, useVault } from '../AppContext';
import { useExtensionClients } from '../extensionClients';
import { extensionStoreUrl } from '../links';
import { AuthenticatorImportDialog } from '../screens/AuthenticatorImportDialog';
import { BackupDialog } from '../screens/BackupDialog';
import { ChromeImportDialog } from '../screens/ChromeImportDialog';
import { surface, text } from '../theme/styles';
import { colors } from '../theme/tokens';
import { useLocale, useT } from '../i18n';
import { Icon, IconName } from './Icon';

/** Adımların ve ipucu şeridinin açtığı pencere, kasa başına tek (src/app/stepDialog.ts: kasa kilitlenince kapanır). */
const stepDialogs = new WeakMap<VaultApp, StepDialogStore>();

export function useStepDialog(): StepDialogStore {
  const app = useVault();
  let store = stepDialogs.get(app);
  if (!store) {
    store = connectStepDialog(app);
    stepDialogs.set(app, store);
  }
  return store;
}

/** Kasa ekranına (telefon ve geniş düzen) bir kez konur; kasa dolsa da yerinde kalır. */
export function FirstStepsDialogs() {
  const store = useStepDialog();
  const dialog = useSyncExternalStore(store.subscribe, store.get);
  return (
    <>
      <AuthenticatorImportDialog open={dialog === 'codes'} onClose={() => store.open(undefined)} />
      <ChromeImportDialog open={dialog === 'chrome'} onClose={() => store.open(undefined)} />
      <BackupDialog open={dialog === 'backup'} onClose={() => store.open(undefined)} />
    </>
  );
}

/** Boş kasanın adımları (src/app/firstSteps.ts); boş kasanın giriş metni de bunlara bakar (emptyVaultLead). */
export function useFirstSteps(): FirstStep[] {
  const { items } = usePermissions();
  const { autofill, files } = usePlatform();
  const { devices } = useAppState();
  const extension = useExtensionClients();
  return firstSteps({
    permissions: items,
    saveLogins: autofill.saveLogins === true,
    paired: devices.some((device) => !device.isSelf),
    canImport: files.isSupported(),
    extensionMissing: extension.missing,
  });
}

/**
 * Kasa boşken ilk adımlar (src/app/firstSteps.ts): eklentiyi kurmak (masaüstü), otomatik doldurmayı açmak, Chrome'daki
 * parolaları taşımak, ikinci cihaz, doğrulama kodlarını aktarmak.
 * Telefonun kasa ekranı ve masaüstünün boş detay alanı gösterir; ilk kayıtla kendiliğinden gider.
 */
export function FirstSteps() {
  const t = useT();
  const locale = useLocale();
  const navigate = useNavigate();
  const monitor = usePermissionMonitor();
  const run = useRun();
  const stepDialog = useStepDialog();

  // İzinlerin durumu Ayarlar'da olduğu gibi sorulur; sistem ayarından dönünce (odak) adım kendiliğinden gider
  useEffect(() => {
    void monitor.refresh();
    const onFocus = () => void monitor.refresh();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [monitor]);

  const steps = useFirstSteps();
  // Otomatik doldurma kasayı kendiliğinden dolduracaksa birincil vurgu onun "Aç"ında ("Parola ekle" ikincil olur)
  const autofillLeads = emptyVaultLead(steps) === 'autofill';
  if (steps.length === 0) return null;

  const row = (step: FirstStep) => {
    switch (step.kind) {
      case 'extension':
        return (
          <StepRow
            key="extension"
            icon="ag"
            title={t('Tarayıcında otomatik doldursun')}
            detail={t('Codeyzer Pass eklentisini tarayıcına kur; giriş sayfalarında parolanı o doldurur. Parolaların bu uygulamada kalır, eklenti yalnız gerektiğinde buradan alır.')}
            action={t('Eklentiyi kur')}
            href={extensionStoreUrl(locale)}
            // Bilgisayar uygulamasının asıl getirisi: kartın düğmesi birincil, diğer adımlar çerçeveli kalır
            primary
          />
        );
      case 'autofill':
        return (
          <StepRow
            key="autofill"
            icon="kalkan"
            title={t('Otomatik doldurmayı aç')}
            detail={
              step.saveLogins
                ? t('Codeyzer Pass giriş ekranlarında hesaplarını önerir, yeni parolaları kaydetmeyi de teklif eder.')
                : t('Codeyzer Pass giriş ekranlarında hesaplarını önerir.')
            }
            action={t('Aç')}
            primary={autofillLeads}
            onAction={() => void run(() => monitor.open('autofill'))}
          />
        );
      case 'browser':
        return (
          <StepRow
            key={`browser:${step.target}`}
            icon="ag"
            title={t('Tarayıcıda da doldursun')}
            detail={t('{browser} kendi parola yöneticisini kullanıyor. Ayarında "Başka bir hizmet kullanarak otomatik doldur"u seç.', {
              browser: step.browser,
            })}
            action={t('Ayarı aç')}
            onAction={() => void run(() => monitor.open('browserAutofill', step.target))}
          />
        );
      case 'saves':
        return (
          <StepRow
            key="saves"
            icon="onay"
            title={t('Parolalarını tek tek yazman gerekmiyor')}
            detail={t('Uygulamalarda ve sitelerde giriş yaptıkça Codeyzer Pass kaydetmeyi önerir.')}
          />
        );
      case 'import':
        return (
          <StepRow
            key="import"
            icon="anahtar"
            title={t("Tarayıcındaki parolalarını taşı")}
            detail={t("Chrome, Brave ya da Edge'in dışa aktardığı parola dosyasını seç; parolaların tek seferde kasana eklenir.")}
            action={t('Aktar')}
            onAction={() => stepDialog.open('chrome')}
          />
        );
      case 'device':
        return (
          <StepRow
            key="device"
            icon="cihazlar"
            title={t('Diğer cihazına da kur')}
            detail={t('Telefonun ve bilgisayarın birbirine eşitlenir; bir cihazı kaybedersen kayıtların diğerinde kalır.')}
            action={t('Yeni cihaz ekle')}
            onAction={() => navigate('/cihazlar/ekle')}
          />
        );
      case 'codes':
        return (
          <StepRow
            key="codes"
            icon="kod"
            title={t('Doğrulama kodlarını taşı')}
            detail={t("Google Authenticator'daki kodlarını buraya aktar.")}
            action={t('Aktar')}
            onAction={() => stepDialog.open('codes')}
          />
        );
    }
  };

  return (
    <Box component="section" aria-label={t('İlk adımlar')} sx={{ display: 'flex', flexDirection: 'column', gap: 1, width: '100%', textAlign: 'left' }}>
      <Box component="h2" sx={text.sectionLabel}>
        {t('İlk adımlar')}
      </Box>
      <Box component="ol" sx={{ m: 0, p: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 1 }}>
        {steps.map(row)}
      </Box>
    </Box>
  );
}

/** Adımın satırı; düğmesi bir iş (onAction) ya da sistemin tarayıcısında açılan bir sayfadır (href). */
function StepRow({
  icon,
  title,
  detail,
  action,
  onAction,
  href,
  primary,
}: {
  icon: IconName;
  title: string;
  detail: string;
  action?: string;
  onAction?(): void;
  href?: string;
  primary?: boolean;
}) {
  return (
    <Box component="li" sx={{ ...surface.card, display: 'flex', gap: 1.5, p: '14px', textAlign: 'left' }}>
      <Icon name={icon} color={colors.primaryText} strokeWidth={2} style={{ marginTop: 2, flex: 'none' }} />
      <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0.5 }}>
        <Box component="p" sx={{ ...text.body, fontWeight: 700 }}>
          {title}
        </Box>
        <Box component="p" sx={{ m: 0, fontSize: 13, lineHeight: '19px', color: colors.muted }}>
          {detail}
        </Box>
        {action && (onAction || href) && (
          <Box sx={{ mt: 0.75 }}>
            <Button
              size="small"
              variant={primary ? 'contained' : 'outlined'}
              {...(href ? { component: 'a' as const, href, target: '_blank', rel: 'noopener noreferrer' } : { onClick: onAction })}
            >
              {action}
            </Button>
          </Box>
        )}
      </Box>
    </Box>
  );
}
