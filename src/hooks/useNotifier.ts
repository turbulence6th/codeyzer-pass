import { useSnackbar, VariantType, SnackbarKey, SnackbarMessage } from 'notistack';
import { createElement, useCallback, useMemo } from 'react';
import { ToastAction } from '../ui/components/Toast';

/** Bildirimdeki düğme ("Geri al") ve bildirimin ekranda kalma süresi (ms; varsayılan 2,5 sn). */
export interface NotifyOptions {
  action?: { label: string; onClick(): void };
  duration?: number;
}

/** Bildirimin anahtarı döner: uzun duran bildirim ("Geri al") gerekince kapatılabilsin (closeSnackbar). */
export type NotifyFunction = (message: SnackbarMessage, variant?: VariantType, options?: NotifyOptions) => SnackbarKey;

interface UseNotifierReturn {
  notify: NotifyFunction;
  notifySuccess: (message: SnackbarMessage) => void;
  notifyError: (message: SnackbarMessage) => void;
  notifyInfo: (message: SnackbarMessage) => void;
  notifyWarning: (message: SnackbarMessage) => void;
}

const useNotifier = (): UseNotifierReturn => {
  const { enqueueSnackbar } = useSnackbar();

  const notify: NotifyFunction = useCallback((message, variant = 'default', options) => {
    const action = options?.action;
    return enqueueSnackbar(message, {
      variant,
      ...(options?.duration !== undefined && { autoHideDuration: options.duration }),
      // Düğmeyi Toast çizer; dokununca bildirim de kapanır
      ...(action && { action: createElement(ToastAction, { label: action.label, onClick: action.onClick }) }),
    });
  }, [enqueueSnackbar]);

  const notifySuccess = useCallback((message: SnackbarMessage) => {
    notify(message, 'success');
  }, [notify]);

  const notifyError = useCallback((message: SnackbarMessage) => {
    notify(message, 'error');
  }, [notify]);

  const notifyInfo = useCallback((message: SnackbarMessage) => {
    notify(message, 'info');
  }, [notify]);

  const notifyWarning = useCallback((message: SnackbarMessage) => {
    notify(message, 'warning');
  }, [notify]);

  return useMemo(() => ({
    notify,
    notifySuccess,
    notifyError,
    notifyInfo,
    notifyWarning
  }), [notify, notifySuccess, notifyError, notifyInfo, notifyWarning]);
};

export default useNotifier; 