import React, { useEffect, useRef, useState } from 'react';
import { Box, Button } from '@mui/material';
import { usePlatform, useRun } from '../AppContext';
import { colors } from '../theme/tokens';
import { Icon } from './Icon';
import { useT } from '../i18n';

/** Bu cihaz kamerayla QR okuyabilir mi (Windows ve Linux'ta Electron'da okuyucu yok); sorulurken undefined. */
export function useScanSupported(): boolean | undefined {
  const { qrScanner } = usePlatform();
  const [supported, setSupported] = useState<boolean>();
  useEffect(() => {
    void qrScanner.isSupported().then(setSupported, () => setSupported(false));
  }, [qrScanner]);
  return supported;
}

/** Kamerayla QR okutma düğmesi; kamerası olmayan platformda görünmez. */
export function ScanButton({ onScan, label }: { onScan(): void; label?: string }) {
  const t = useT();
  const supported = useScanSupported();
  if (!supported) return null;
  return (
    <Button variant="outlined" size="large" onClick={onScan}>
      <Icon name="kamera" />
      {label ?? t('Kamerayla okut')}
    </Button>
  );
}

/** QR tarama: platform kendi ekranını açar ya da kamera görüntüsü burada gösterilir. hint: ne okutulacağı, çevrilmiş (platformun ekranında). */
export function QrScanBox({ hint, onResult, onCancel }: { hint: string; onResult(value: string): void; onCancel(): void }) {
  const t = useT();
  const { qrScanner } = usePlatform();
  const run = useRun();
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const abort = new AbortController();
    void run(() => qrScanner.scan({ video: video.current ?? undefined, signal: abort.signal, hint })).then((value) => {
      if (abort.signal.aborted) return;
      if (value) onResult(value);
      else onCancel();
    });
    return () => abort.abort();
    // Tarama bir kez başlar; geri çağrılar değişse de yeniden başlatılmaz
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qrScanner]);

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.25 }}>
      {qrScanner.usesPreview && (
        <Box
          component="video"
          ref={video}
          muted
          playsInline
          aria-label={t('Kamera görüntüsü')}
          sx={{ width: '100%', aspectRatio: '1', objectFit: 'cover', borderRadius: '18px', bgcolor: colors.surface, border: `1px solid ${colors.border}` }}
        />
      )}
      <Button variant="text" onClick={onCancel}>
        {t('Taramayı durdur')}
      </Button>
    </Box>
  );
}
