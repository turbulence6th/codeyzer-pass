import React, { useCallback } from 'react';
import { Box, Button, useMediaQuery } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import { compactKeepsDetail, dismissHint, vaultHint, VaultHint } from '../../app/vaultHint';
import { useAppState, usePermissionMonitor, usePermissions, usePlatform, useRun, useVault } from '../AppContext';
import { useExtensionClients } from '../extensionClients';
import { extensionStoreUrl } from '../links';
import { colors } from '../theme/tokens';
import { radius } from '../theme/styles';
import { useLocale, useT } from '../i18n';
import { Icon, IconName } from './Icon';
import { GhostIconButton } from './Controls';
import { useStepDialog } from './FirstSteps';

/**
 * Kasa ekranının ipucu şeritleri (ARAYUZ_KURALLARI.md 5.13, 5.14; hangisinin çıktığı src/app/vaultHint.ts): eklentiyi kur
 * (masaüstü, bağlı tarayıcı yok), otomatik doldurmayı aç, tarayıcının ayarı, "Kayıtların yalnız bu cihazda", "Yedek al ya da
 * ikinci cihaz ekle" (iki düğmeli tek şerit; yedek penceresi kasa ekranında durur, şerit kalkınca kalır). Aynı anda tek
 * şerit. Dar düzende kasa ekranında başlığın altında kart (VaultHintCard), geniş düzende içerik alanının en üstünde tam
 * genişlikte şerit (VaultHintStrip, DesktopShell; güncelleme şeridi varken o önce gelir). Kullanıcı 22 Aralık 2026'da üç
 * taslaktan bu biçimi seçti: sade, baskısız, faydayı anlatıyor; ✕ yok, "Şimdi değil" kapatır. Kısa ekranda (telefonda
 * yükseklik COMPACT_MAX_HEIGHT'ten azsa) kart sıkışır: başlık ve düğmeler, açıklama yalnız ekran okuyucuya (yapılacak işi
 * yalnız açıklamanın söylediği şeritte iki satıra kadar görünür, compactKeepsDetail), "Şimdi değil" başlığın yanında küçük ✕
 * (23 Aralık 2026: 320×640'ta kart ~200 px tutuyor, listede tek kayıt görünüyordu).
 */
export function useVaultHint(): { hint: VaultHint | undefined; dismiss(): void } {
  const app = useVault();
  const run = useRun();
  const { autofill } = usePlatform();
  const { items } = usePermissions();
  const extension = useExtensionClients();
  const { devices, records, selfRemoved, settings } = useAppState();
  const now = Date.now();
  const hint = vaultHint({
    records: records.length,
    paired: devices.some((device) => !device.isSelf),
    selfRemoved,
    permissions: items,
    saveLogins: autofill.saveLogins === true,
    extensionSupported: extension.supported,
    browserClients: extension.clients?.length,
    extensionUnpaired: extension.unpaired,
    lastBackupAt: settings.lastBackupAt,
    dismissed: { ...settings.hints, pair: settings.pairHint },
    now,
  });
  const kind = hint?.kind;
  const dismiss = useCallback(() => {
    if (!kind) return;
    void run(() => {
      const current = app.getState().settings;
      return kind === 'pair'
        ? app.updateSettings({ pairHint: dismissHint(current.pairHint, Date.now()) })
        : app.updateSettings({ hints: { ...current.hints, [kind]: dismissHint(current.hints?.[kind], Date.now()) } });
    });
  }, [app, run, kind]);
  return { hint, dismiss };
}

interface HintView {
  icon: IconName;
  title: string;
  detail: string;
  /** Birincil düğme: uygulamanın içinde bir yer, dışarıda bir sayfa (sistemin tarayıcısı açar) ya da bir iş; iş başka yerdeyse yok. */
  action?: HintAction;
  /** İkinci düğme (güvence şeridi: "Yeni cihaz ekle"). */
  secondary?: HintAction;
}

type HintAction = { label: string } & ({ to: string } | { href: string } | { onClick(): void });

function useHintView(hint: VaultHint, openBackup: () => void): HintView {
  const t = useT();
  const locale = useLocale();
  const monitor = usePermissionMonitor();
  const run = useRun();
  const { files } = usePlatform();
  const { settings } = useAppState();
  switch (hint.kind) {
    case 'extension':
      // Eklenti kurulu ama bağlı değil: yapılacak iş tarayıcıda, düğme yok
      if (hint.installed)
        return { icon: 'ag', title: t('Eklentiyi bu uygulamaya bağla'), detail: t("Tarayıcıdaki Codeyzer Pass simgesine tıkla, Bağla'ya dokun.") };
      return {
        icon: 'ag',
        title: t('Tarayıcında otomatik doldursun'),
        detail: t('Codeyzer Pass eklentisini tarayıcına kur; giriş sayfalarında parolanı o doldurur. Parolaların bu uygulamada kalır, eklenti yalnız gerektiğinde buradan alır.'),
        action: { label: t('Eklentiyi kur'), href: extensionStoreUrl(locale) },
      };
    case 'autofill':
      return {
        icon: 'kalkan',
        title: t('Otomatik doldurma kapalı'),
        detail: hint.saveLogins
          ? t('Açarsan Codeyzer Pass giriş ekranlarında hesaplarını önerir, yeni parolaları kaydetmeyi de teklif eder.')
          : t('Açarsan Codeyzer Pass giriş ekranlarında hesaplarını önerir.'),
        action: { label: t('Aç'), onClick: () => void run(() => monitor.open('autofill')) },
      };
    case 'browser':
      return {
        icon: 'ag',
        title: t('Tarayıcıda da doldursun'),
        detail: t('{browser} kendi parola yöneticisini kullanıyor. Ayarında "Başka bir hizmet kullanarak otomatik doldur"u seç.', { browser: hint.browser }),
        action: { label: t('Ayarı aç'), onClick: () => void run(() => monitor.open('browserAutofill', hint.target)) },
      };
    case 'pair':
      return {
        icon: 'cihazlar',
        title: t('Kayıtların yalnız bu cihazda'),
        detail: t('İkinci bir cihaz eklersen kayıtların ona da eşitlenir; bu cihaz kaybolursa orada kalır.'),
        action: { label: t('Yeni cihaz ekle'), to: '/cihazlar/ekle' },
      };
    case 'safety': {
      const addDevice = { label: t('Yeni cihaz ekle'), to: '/cihazlar/ekle' };
      return {
        icon: 'kalkan',
        title: t('Yedek al ya da ikinci cihaz ekle'),
        detail: t('Kayıtların hâlâ yalnız bu cihazda ve yakın zamanda yedek alınmadı. Şifreli bir yedek ya da ikinci bir cihaz, bu cihaz kaybolsa da kayıtlarını korur.'),
        // Dosya kaydedilemeyen yerde yalnız ikinci cihaz
        ...(files.isSupported() ? { action: { label: t('Yedek al'), onClick: openBackup }, secondary: addDevice } : { action: addDevice }),
      };
    }
  }
}

/**
 * Şeridin görünümü. "Yedek al"ın açtığı pencere şeritte değil kasa ekranında durur (FirstStepsDialogs, stepDialog.ts):
 * şerit güncelleme şeridi gelince, ipucu değişince ya da yedek kaydedilince kalkar, pencere yerinde kalır.
 */
function useHint(hint: VaultHint): { view: HintView } {
  const dialogs = useStepDialog();
  const view = useHintView(hint, () => dialogs.open('backup'));
  return { view };
}

function actionTarget(action: HintAction) {
  return 'to' in action
    ? { component: RouterLink, to: action.to }
    : 'href' in action
      ? { component: 'a' as const, href: action.href, target: '_blank', rel: 'noopener noreferrer' }
      : { onClick: action.onClick };
}

function Actions({ view, dismiss, compact }: { view: HintView; dismiss(): void; compact?: boolean }) {
  const t = useT();
  const { action, secondary } = view;
  return (
    <>
      {action && (
        <Button size="small" variant="contained" {...actionTarget(action)}>
          {action.label}
        </Button>
      )}
      {secondary && (
        <Button size="small" variant="outlined" {...actionTarget(secondary)}>
          {secondary.label}
        </Button>
      )}
      {/* Sıkışık kartta "Şimdi değil" başlığın yanındaki ✕ */}
      {!compact && (
        <Button size="small" variant="text" onClick={dismiss} sx={{ color: colors.muted }}>
          {t('Şimdi değil')}
        </Button>
      )}
    </>
  );
}

function Title({ children }: { children: React.ReactNode }) {
  return (
    <Box component="p" sx={{ m: 0, fontSize: 14, lineHeight: '20px', fontWeight: 700, color: colors.text }}>
      {children}
    </Box>
  );
}

function Detail({ children }: { children: React.ReactNode }) {
  return (
    <Box component="p" sx={{ m: 0, fontSize: 13, lineHeight: '19px', color: colors.muted }}>
      {children}
    </Box>
  );
}

/** Dar düzen (telefon): kasa ekranında başlığın altında kart. */
export function VaultHintCard() {
  const { hint, dismiss } = useVaultHint();
  return hint ? <HintCard hint={hint} dismiss={dismiss} /> : null;
}

/** Bu yükseklikten kısa ekranda kart sıkışır (320×640 gibi küçük telefonlar; 360×740 ve üstü tam kart). */
const COMPACT_MAX_HEIGHT = 720;

function HintCard({ hint, dismiss }: { hint: VaultHint; dismiss(): void }) {
  const t = useT();
  const { view } = useHint(hint);
  const compact = useMediaQuery(`(max-height: ${COMPACT_MAX_HEIGHT}px)`);
  const detailId = `ipucu-${hint.kind}`;
  if (compact) {
    return (
      <>
        <Box
          component="section"
          aria-label={view.title}
          aria-describedby={detailId}
          sx={{ display: 'flex', flexDirection: 'column', gap: 0.75, p: '10px 12px', borderRadius: radius('card', 14), bgcolor: colors.surface, border: `1px solid ${colors.border}` }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, minHeight: 24 }}>
            <Icon name={view.icon} color={colors.primaryText} strokeWidth={2} style={{ flex: 'none' }} />
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Title>{view.title}</Title>
            </Box>
            {/* 44 px dokunma alanı, kartı uzatmadan (negatif pay) */}
            <Box sx={{ m: '-10px -8px -10px 0' }}>
              <GhostIconButton icon="kapat" label={t('Şimdi değil')} onClick={dismiss} />
            </Box>
          </Box>
          {/* Açıklama sıkışık kartta görünmez, ekran okuyucu okur; yapılacak işi yalnız açıklamanın söylediği şeritte iki satıra kadar görünür */}
          {compactKeepsDetail(hint.kind) ? (
            <Box
              component="p"
              id={detailId}
              sx={{ m: 0, ml: '32px', fontSize: 13, lineHeight: '19px', color: colors.muted, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}
            >
              {view.detail}
            </Box>
          ) : (
            <Box id={detailId} sx={visuallyHidden}>
              {view.detail}
            </Box>
          )}
          <Box sx={{ pl: '32px', display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center' }}>
            <Actions view={view} dismiss={dismiss} compact />
          </Box>
        </Box>
      </>
    );
  }
  return (
    <>
      <Box
        component="section"
        aria-label={view.title}
        sx={{ display: 'flex', flexDirection: 'column', gap: 1, p: '14px', borderRadius: radius('card', 14), bgcolor: colors.surface, border: `1px solid ${colors.border}` }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, minHeight: 20 }}>
          <Icon name={view.icon} color={colors.primaryText} strokeWidth={2} style={{ flex: 'none' }} />
          <Title>{view.title}</Title>
        </Box>
        <Box sx={{ pl: '32px', display: 'flex', flexDirection: 'column', gap: 1.25 }}>
          <Box sx={{ mt: -0.5 }}>
            <Detail>{view.detail}</Detail>
          </Box>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center' }}>
            <Actions view={view} dismiss={dismiss} />
          </Box>
        </Box>
      </Box>
    </>
  );
}

const visuallyHidden = {
  position: 'absolute',
  // sx'te 1 yüzde yüz demek: ekran okuyucuya kalan kutu 1 piksel
  width: '1px',
  height: '1px',
  p: 0,
  m: '-1px',
  overflow: 'hidden',
  clip: 'rect(0 0 0 0)',
  whiteSpace: 'nowrap',
  border: 0,
} as const;

/** Geniş düzen: içerik alanının en üstünde tam genişlikte şerit (güncelleme şeridiyle aynı yerde ve biçimde). */
export function VaultHintStrip({ hint, dismiss }: { hint: VaultHint; dismiss(): void }) {
  const { view } = useHint(hint);
  return (
    <>
      <Box
        component="section"
        aria-label={view.title}
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1.5,
          minHeight: 56,
          boxSizing: 'border-box',
          pl: 3,
          pr: 1.5,
          py: 1.25,
          bgcolor: colors.surface,
          borderTop: `1px solid ${colors.border}`,
          borderBottom: `1px solid ${colors.border}`,
        }}
      >
        <Icon name={view.icon} color={colors.primaryText} strokeWidth={2} style={{ flex: 'none' }} />
        <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0.25 }}>
          <Title>{view.title}</Title>
          <Detail>{view.detail}</Detail>
        </Box>
        <Box sx={{ flex: 'none', display: 'flex', gap: 1, alignItems: 'center' }}>
          <Actions view={view} dismiss={dismiss} />
        </Box>
      </Box>
    </>
  );
}
