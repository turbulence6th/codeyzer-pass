import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CssBaseline, GlobalStyles, LinearProgress } from '@mui/material';
import { ThemeProvider } from '@mui/material/styles';
import { SnackbarKey, SnackbarProvider, useSnackbar } from 'notistack';
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { type AppPhase, UNDO_WINDOW_MS, type VaultApp } from '../app/VaultApp';
import { recordTitle } from '../app/recordView';
import type { PermissionMonitor } from '../app/permissions';
import type { UpdateMonitor } from '../app/updates';
import type { AppPlatform } from '../services/appPlatform';
import { PermissionsProvider, PlatformProvider, UpdatesProvider, useAppState, usePlatform, useRun, useVault, VaultProvider } from './AppContext';
import { bottomChrome, toastContainerBottom } from './bottomLayout';
import { LeavingDialog } from './components/LeavingDialog';
import { WindowDragRegion } from './components/Page';
import { Toast } from './components/Toast';
import { useIsDesktop } from './hooks';
import { DesktopShell } from './layout/DesktopShell';
import { MobileShell } from './layout/MobileShell';
import { AddDeviceScreen } from './screens/AddDeviceScreen';
import { AuthenticatorImportDialog } from './screens/AuthenticatorImportDialog';
import { CodesScreen } from './screens/CodesScreen';
import { DesktopVault } from './screens/DesktopVault';
import { DevicesScreen } from './screens/DevicesScreen';
import { GeneratorScreen } from './screens/GeneratorScreen';
import { JoinScreen } from './screens/JoinScreen';
import { LicensesScreen } from './screens/LicensesScreen';
import { RecentlyDeletedScreen } from './screens/RecentlyDeletedScreen';
import { LockScreen } from './screens/LockScreen';
import { NewVaultScreen } from './screens/NewVaultScreen';
import { PairingConfirmDialog } from './screens/PairingConfirmDialog';
import { ExtensionApprovalDialog } from './screens/ExtensionApprovalDialog';
import { RecordScreen } from './screens/RecordDetail';
import { RestoreVaultScreen } from './screens/RestoreBackup';
import { SavedLoginDialog } from './screens/SavedLoginDialog';
import { AboutSettingsScreen, BackupSettingsScreen, SettingsScreen } from './screens/SettingsScreen';
import { FailedScreen, LoadingScreen } from './screens/StatusScreens';
import { ListMemoryContext, newListMemory, VaultScreen } from './screens/VaultScreen';
import { WelcomeScreen } from './screens/WelcomeScreen';
import { createAppTheme } from './theme/theme';
import { useWindowControls } from './theme/windowControls';
import { watchWindowActivation } from './theme/windowActivation';
import { useSystemTextScale } from './theme/useSystemTextScale';
import useNotifier from '../hooks/useNotifier';
import { localeTag } from '../i18n';
import { tCount } from '../i18n/locale';
import { useLocale, useT } from './i18n';
import { leavesApp } from './leaveClick';

/** iOS, Android ve masaüstünün ortak arayüzü. Chrome eklentisi ExtensionApp'i kullanır. */
export function App({
  app,
  platform,
  permissions,
  updates,
}: {
  app: VaultApp;
  platform: AppPlatform;
  permissions: PermissionMonitor;
  updates: UpdateMonitor;
}) {
  // Linux'ta pencere düğmelerinin yeri masaüstüne göre değişir: Electron'un bildirdiği alandan
  const controls = useWindowControls(platform.ui === 'linux');
  const theme = useMemo(() => createAppTheme(platform.ui, controls), [platform.ui, controls]);
  // Telefonda yazılar sistemin yazı boyutunu izler (5.6)
  useSystemTextScale();
  // macOS'ta odaksız pencerede vurgu renkleri griye döner (5.6)
  const dims = theme.platform.dimsWhenInactive;
  useEffect(() => watchWindowActivation(dims), [dims]);
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <SnackbarProvider
        maxSnack={3}
        autoHideDuration={2500}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        Components={{ default: Toast, success: Toast, error: Toast, warning: Toast, info: Toast }}
      >
        <PlatformProvider platform={platform}>
          <VaultProvider app={app}>
            <PermissionsProvider monitor={permissions}>
              <UpdatesProvider monitor={updates}>
                <HashRouter>
                  <Root />
                </HashRouter>
              </UpdatesProvider>
            </PermissionsProvider>
          </VaultProvider>
        </PlatformProvider>
      </SnackbarProvider>
    </ThemeProvider>
  );
}

function Root() {
  const t = useT();
  const locale = useLocale();
  const app = useVault();
  // Ekran okuyucunun dili ve CSS'in büyük harfi (Türkçede i → İ) arayüzün diline göre
  useEffect(() => {
    document.documentElement.lang = localeTag(locale);
  }, [locale]);
  const { phase, busy } = useAppState();
  useActivityTracking(app);
  useSavedLoginsNotice();

  return (
    <>
      <WindowDragRegion />
      <ToastPlacement phase={phase} />
      {busy > 0 && (
        <LinearProgress aria-label={t('İşlem sürüyor')} sx={{ position: 'fixed', top: 0, left: 0, right: 0, height: 2, zIndex: 1400 }} />
      )}
      <PairingConfirmDialog />
      <LeavingDialog />
      <ExtensionApprovalDialog />
      <CodeLinkDialog />
      <SavedLoginDialog />
      <PhaseRoutes phase={phase} />
    </>
  );
}

/**
 * Bildirimler ekranın altındaki sabit öğelerin üstünde açılır: mobilde alt menü, kasa listesinde yeni kayıt düğmesi,
 * iPhone'da ana ekran çubuğunun payı (`bottomLayout.ts`; inceleme bulgusu A6). notistack kabın yerini kendi sınıfıyla
 * verir, body önekli kural onu geçer. Masaüstünde yer değişmez.
 */
function ToastPlacement({ phase }: { phase: AppPhase }) {
  const { pathname } = useLocation();
  const desktop = useIsDesktop();
  const bottom = toastContainerBottom(bottomChrome(phase, desktop, pathname));
  return <GlobalStyles styles={{ 'body .notistack-SnackbarContainer': { bottom } }} />;
}

/**
 * İşletim sisteminin açtırdığı doğrulama kodu kurulum bağlantısı (Mac'te "Doğrulama kodlarını ayarlayın" Codeyzer Pass
 * ise): kasa açıksa hemen, kilitliyse kilit açılınca kodun hangi kayda bağlanacağı sorulur.
 */
function CodeLinkDialog() {
  const { codeLinks } = usePlatform();
  const { phase } = useAppState();
  const [link, setLink] = useState<string>();
  useEffect(() => codeLinks.subscribe(setLink), [codeLinks]);
  return <AuthenticatorImportDialog open={phase === 'unlocked' && link !== undefined} link={link} onClose={() => setLink(undefined)} />;
}

function PhaseRoutes({ phase }: { phase: AppPhase }) {
  // Kasa bu açılışta bir kez açıldıysa sonraki kilitlerde doğrulama kendiliğinden istenmez
  const [openedOnce, setOpenedOnce] = useState(false);
  useEffect(() => {
    if (phase === 'unlocked') setOpenedOnce(true);
  }, [phase]);

  switch (phase) {
    case 'loading':
      return <LoadingScreen />;
    case 'failed':
      return <FailedScreen />;
    case 'locked':
      return <LockScreen autoPrompt={!openedOnce} />;
    case 'setup':
      return (
        <Routes>
          <Route path="/" element={<WelcomeScreen />} />
          <Route path="/yeni-kasa" element={<NewVaultScreen />} />
          <Route path="/baglan" element={<JoinScreen />} />
          <Route path="/yedekten" element={<RestoreVaultScreen />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      );
    default:
      return <UnlockedRoutes />;
  }
}

function UnlockedRoutes() {
  const desktop = useIsDesktop();
  // Mobil listenin kaldığı yer: kasa açık kaldıkça yaşar, kilitlenince bu ağaçla birlikte gider
  const [listMemory] = useState(newListMemory);
  const routes = (
    <Routes>
      <Route path="/kasa" element={desktop ? <DesktopVault /> : <VaultScreen />} />
      <Route path="/kasa/:id" element={desktop ? <DesktopVault /> : <RecordScreen />} />
      <Route path="/kodlar" element={<CodesScreen />} />
      <Route path="/uretici" element={<GeneratorScreen />} />
      <Route path="/cihazlar" element={<DevicesScreen />} />
      <Route path="/cihazlar/ekle" element={<AddDeviceScreen />} />
      <Route path="/ayarlar" element={<SettingsScreen />} />
      <Route path="/ayarlar/yedekleme" element={<BackupSettingsScreen />} />
      <Route path="/ayarlar/hakkinda" element={<AboutSettingsScreen />} />
      <Route path="/ayarlar/lisanslar" element={<LicensesScreen />} />
      <Route path="/ayarlar/silinenler" element={<RecentlyDeletedScreen />} />
      <Route path="*" element={<Navigate to="/kasa" replace />} />
    </Routes>
  );
  return (
    <ListMemoryContext.Provider value={listMemory}>
      {desktop ? <DesktopShell>{routes}</DesktopShell> : <MobileShell>{routes}</MobileShell>}
    </ListMemoryContext.Provider>
  );
}

/**
 * Otomatik doldurmada kaydedilen parolalar kasa açılınca yazılır (Android, AppState.savedLogins): kullanıcı "Kaydet"i başka
 * bir uygulamada demişti, sonucu burada bir kez söylenir. Kayıtlar adlarıyla (inceleme bulgusu H11). Parolası güncellenen
 * ya da uygulamaya bağlanan kayıt birkaç dakika geri alınabilir (UNDO_WINDOW_MS; eski parola kasada saklanmaz): "Geri al"lı
 * bildirim o süre ekranda kalır, kilitte kapanır (önceki hal de kilitte bellekten çıkar). Kayıt sonradan değiştiği için
 * yazılmayan da söylenir.
 */
function useSavedLoginsNotice() {
  const t = useT();
  const app = useVault();
  const run = useRun();
  const { savedLogins: saved, records, phase } = useAppState();
  const { notify, notifySuccess, notifyWarning } = useNotifier();
  const { closeSnackbar } = useSnackbar();
  const shown = useRef(saved?.seq ?? 0);
  const undoNotices = useRef<SnackbarKey[]>([]);

  useEffect(() => {
    if (phase === 'unlocked') return;
    undoNotices.current.forEach((key) => closeSnackbar(key));
    undoNotices.current = [];
  }, [phase, closeSnackbar]);

  useEffect(() => {
    if (!saved || saved.seq === shown.current) return;
    shown.current = saved.seq;
    const nameOf = (id: string) => recordTitle(records.find((record) => record.id === id));
    const names = (ids: string[]) => ids.map(nameOf).join(', ');
    const created = saved.written.filter((entry) => entry.change === 'yeni').map((entry) => entry.id);
    if (created.length > 0) {
      notifySuccess(
        tCount(
          created.length,
          'Otomatik doldurmayla kaydettiğin parola kasaya yazıldı: {names}.',
          'Otomatik doldurmayla kaydettiğin parolalar kasaya yazıldı: {names}.',
          { names: names(created) }
        )
      );
    }
    const changed = saved.written.filter((entry) => entry.change !== 'yeni');
    const [only] = changed;
    if (only) {
      const message =
        changed.length > 1
          ? t('Otomatik doldurmayla kaydettiğin parolalar bu kayıtları değiştirdi: {names}.', { names: names(changed.map((entry) => entry.id)) })
          : only.change === 'baglandi'
            ? t('{app} uygulaması {name} kaydına bağlandı.', { app: only.app ?? '', name: nameOf(only.id) })
            : t('{name} kaydının parolası güncellendi.', { name: nameOf(only.id) });
      const undo = () =>
        void run(async () => {
          const results: Array<Awaited<ReturnType<VaultApp['undoUpdate']>>> = [];
          for (const entry of changed) results.push(await app.undoUpdate(entry.id));
          if (results.every((result) => result === 'undone')) notifySuccess(t('Değişiklik geri alındı.'));
          else if (results.includes('changed')) notifyWarning(t('Kayıt bu arada değiştiği için geri alınmadı.'));
          else notifyWarning(t('Geri almak için süre doldu.'));
        });
      undoNotices.current.push(notify(message, 'success', { duration: UNDO_WINDOW_MS, action: { label: t('Geri al'), onClick: undo } }));
    }
    if (saved.stale.length > 0) {
      notifyWarning(
        tCount(
          saved.stale.length,
          '{names} için kaydettiğin parola yazılmadı: kayıt sonradan değişmiş.',
          'Kaydettiğin parolalar yazılmadı, kayıtlar sonradan değişmiş: {names}.',
          { names: names(saved.stale) }
        )
      );
    }
  }, [saved, records, app, run, t, notify, notifySuccess, notifyWarning]);
}

/**
 * Dokunma ve tuş vuruşları otomatik kilit sayacını sıfırlar; uygulama öne gelince süre kontrol edilir. Dış bağlantıya ya da
 * dosya kutusuna dokunmak "Uygulamadan çıkınca" kilidine çıkışın beklendiğini söyler (leaveClick.ts).
 */
function useActivityTracking(app: VaultApp) {
  useEffect(() => {
    const touch = () => app.touch();
    const onClick = (event: MouseEvent) => {
      if (leavesApp(event.target)) app.expectLeave();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') app.onForeground();
    };
    window.addEventListener('pointerdown', touch, { passive: true });
    window.addEventListener('keydown', touch);
    window.addEventListener('click', onClick, { capture: true });
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('click', onClick, { capture: true });
      window.removeEventListener('pointerdown', touch);
      window.removeEventListener('keydown', touch);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [app]);
}
