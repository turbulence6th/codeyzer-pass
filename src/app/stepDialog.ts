import type { AppState } from './VaultApp';

/**
 * İlk adımların açtığı aktarma penceresi (ARAYUZ_KURALLARI.md 5.12): Chrome'dan parolalar ya da Google Authenticator. Pencere
 * adımların içinde değil kasa ekranında durur (FirstSteps.tsx › FirstStepsDialogs): aktarma kasayı doldurunca ilk adımlar
 * gider, pencere onlarla gitseydi sonuç ekranı (eklenen sayı, "dosyayı sil" hatırlatması) hiç görünmezdi. Kasa kilitlenince
 * (ya da açık olmaktan çıkınca) kapanır: kasanın ekranları gider ama bu durum gitmez; dosya seçerken kendiliğinden kilitlenen
 * kasada pencere kilit açılınca boş olarak yeniden çıkıyordu (23 Aralık 2026, inceleme bulgusu). İpucu şeridinin "Yedek
 * al"ı da buradan açar (backup): şerit güncelleme şeridi gelince ya da ipucu değişince kalkar, pencere onunla gitseydi
 * yazılan yedek parolası kaybolur, süren yedek penceresiz kaydetme açardı (25 Aralık 2026, inceleme bulgusu).
 */
export type StepDialog = 'chrome' | 'codes' | 'backup' | undefined;

export interface StepDialogStore {
  get(): StepDialog;
  open(dialog: StepDialog): void;
  subscribe(listener: () => void): () => void;
}

interface AppLike {
  getState(): Pick<AppState, 'phase'>;
  subscribe(listener: () => void): () => void;
}

export function connectStepDialog(app: AppLike): StepDialogStore {
  let dialog: StepDialog;
  const listeners = new Set<() => void>();
  const unlocked = () => app.getState().phase === 'unlocked';
  const set = (next: StepDialog) => {
    if (next === dialog) return;
    dialog = next;
    listeners.forEach((listener) => listener());
  };
  app.subscribe(() => {
    if (!unlocked()) set(undefined);
  });
  return {
    get: () => dialog,
    open: (next) => set(unlocked() ? next : undefined),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
