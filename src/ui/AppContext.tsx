import React, { createContext, useCallback, useContext, useSyncExternalStore } from 'react';
import { isVerificationCancelled, messageOf } from '../app/errorMessages';
import { AppState, VaultApp } from '../app/VaultApp';
import type { PermissionMonitor, PermissionsView } from '../app/permissions';
import type { UpdateMonitor, UpdatesView } from '../app/updates';
import type { AppPlatform } from '../services/appPlatform';
import useNotifier from '../hooks/useNotifier';
import type { MsgId } from '../i18n';
import { t } from '../i18n/locale';

const VaultContext = createContext<VaultApp | null>(null);
const PlatformContext = createContext<AppPlatform | null>(null);
const PermissionsContext = createContext<PermissionMonitor | null>(null);
const UpdatesContext = createContext<UpdateMonitor | null>(null);

export function PlatformProvider({ platform, children }: { platform: AppPlatform; children: React.ReactNode }) {
  return <PlatformContext.Provider value={platform}>{children}</PlatformContext.Provider>;
}

/** Arayüzün doğrudan kullandığı platform servisleri (QR okuyucu) ve arayüz platformu. */
export function usePlatform(): AppPlatform {
  const platform = useContext(PlatformContext);
  if (!platform) {
    throw new Error('PlatformProvider bulunamadı.');
  }
  return platform;
}

export function VaultProvider({ app, children }: { app: VaultApp; children: React.ReactNode }) {
  return <VaultContext.Provider value={app}>{children}</VaultContext.Provider>;
}

export function useVault(): VaultApp {
  const app = useContext(VaultContext);
  if (!app) {
    throw new Error('VaultProvider bulunamadı.');
  }
  return app;
}

export function useAppState(): AppState {
  const app = useVault();
  return useSyncExternalStore(app.subscribe, app.getState);
}

export function PermissionsProvider({ monitor, children }: { monitor: PermissionMonitor; children: React.ReactNode }) {
  return <PermissionsContext.Provider value={monitor}>{children}</PermissionsContext.Provider>;
}

/** Sistem izinleri (Ayarlar › İzinler): durumlar ve satıra dokununca yapılacak iş (src/app/permissions.ts). */
export function usePermissionMonitor(): PermissionMonitor {
  const monitor = useContext(PermissionsContext);
  if (!monitor) {
    throw new Error('PermissionsProvider bulunamadı.');
  }
  return monitor;
}

export function usePermissions(): PermissionsView {
  const monitor = usePermissionMonitor();
  return useSyncExternalStore(monitor.subscribe, monitor.getState);
}

export function UpdatesProvider({ monitor, children }: { monitor: UpdateMonitor; children: React.ReactNode }) {
  return <UpdatesContext.Provider value={monitor}>{children}</UpdatesContext.Provider>;
}

/** Uygulamanın güncellenmesi (masaüstü; src/app/updates.ts): denetim, indirme, kurulum ve şeridi kapatma. */
export function useUpdateMonitor(): UpdateMonitor {
  const monitor = useContext(UpdatesContext);
  if (!monitor) {
    throw new Error('UpdatesProvider bulunamadı.');
  }
  return monitor;
}

export function useUpdates(): UpdatesView {
  const monitor = useUpdateMonitor();
  return useSyncExternalStore(monitor.subscribe, monitor.getState);
}

/** Bir işlemi çalıştırır; hata olursa bildirim gösterir ve undefined döner. */
export function useRun() {
  const { notifyError } = useNotifier();
  return useCallback(
    async <T,>(work: () => Promise<T>): Promise<T | undefined> => {
      try {
        return await work();
      } catch (error) {
        // Sistemin sorusundan vazgeçmek hata değildir: bildirim çıkmaz, ekran olduğu gibi kalır
        if (!isVerificationCancelled(error)) notifyError(messageOf(error));
        return undefined;
      }
    },
    [notifyError]
  );
}

type CopyKind = 'username' | 'password' | 'otp' | 'note';

/** Kopyalama onayı; parola, doğrulama kodu ve not süre dolunca panodan silinir (ayardaki saniye). */
const COPIED: Record<CopyKind, { done: MsgId; clears?: MsgId }> = {
  username: { done: 'Kullanıcı adı kopyalandı' },
  password: { done: 'Parola kopyalandı', clears: 'Parola kopyalandı · {seconds} sn sonra silinir' },
  otp: { done: 'Doğrulama kodu kopyalandı', clears: 'Doğrulama kodu kopyalandı · {seconds} sn sonra silinir' },
  note: { done: 'Not kopyalandı', clears: 'Not kopyalandı · {seconds} sn sonra silinir' },
};

/** Panoya kopyalar ve kısa bir onay gösterir. */
export function useCopy() {
  const app = useVault();
  const copied = useCopied();
  return useCallback((value: string, kind: CopyKind) => copied(kind, () => app.copy(value, kind)), [app, copied]);
}

/**
 * Kaydın alanını panoya kopyalar (VaultApp.copyField): parola ve kod anahtarı arayüze gelmez, yalnız o kayıt çözülür.
 * Doğrulama kodunda o anki kod kopyalanır.
 */
export function useCopyField() {
  const app = useVault();
  const copied = useCopied();
  return useCallback((id: string, kind: CopyKind) => copied(kind, () => app.copyField(id, kind)), [app, copied]);
}

function useCopied() {
  const app = useVault();
  const run = useRun();
  const { notifySuccess } = useNotifier();
  return useCallback(
    async (kind: CopyKind, work: () => Promise<void>) => {
      const done = await run(async () => {
        await work();
        return true;
      });
      if (done) {
        const seconds = app.getState().settings.clipboardClearSeconds;
        const { done: copied, clears } = COPIED[kind];
        notifySuccess(clears && seconds > 0 ? t(clears, { seconds }) : t(copied));
      }
    },
    [app, run, notifySuccess]
  );
}
