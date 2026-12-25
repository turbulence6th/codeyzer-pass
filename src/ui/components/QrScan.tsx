import React, { useEffect, useRef, useState } from 'react';
import { Box, Button, Divider, Menu, MenuItem } from '@mui/material';
import { clipboardClearMessage, clipboardNoteAfterRead, otpImageSources } from '../../app/otpImage';
import useNotifier from '../../hooks/useNotifier';
import { messageOf } from '../../app/errorMessages';
import { usePlatform, useRun } from '../AppContext';
import { colors } from '../theme/tokens';
import { radius } from '../theme/styles';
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
export function ScanButton({ onScan, label, primary }: { onScan(): void; label?: string; primary?: boolean }) {
  const t = useT();
  const supported = useScanSupported();
  if (!supported) return null;
  return (
    <Button variant={primary ? 'contained' : 'outlined'} size="large" onClick={onScan}>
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
          sx={{ width: '100%', aspectRatio: '1', objectFit: 'cover', borderRadius: radius('card', 18), bgcolor: colors.surface, border: `1px solid ${colors.border}` }}
        />
      )}
      <Button variant="text" onClick={onCancel}>
        {t('Durdur')}
      </Button>
    </Box>
  );
}

/**
 * Kamerasız cihazda (bilgisayar) QR görselinin verilebileceği yollar: dosya ve pano; tip: ekran görüntüsünün bu sistemde
 * nasıl alınacağı. Kamerası olan cihazda ikisi de false (QR kamerayla okunur).
 */
export function useQrImageSources(): { file: boolean; clipboard: boolean; tip?: string } {
  const { qrScanner } = usePlatform();
  const camera = useScanSupported();
  const [abilities, setAbilities] = useState({ images: false, clipboard: false });
  useEffect(() => {
    let cancelled = false;
    void Promise.all([qrScanner.canReadImages().catch(() => false), qrScanner.canReadClipboard().catch(() => false)]).then(
      ([images, clipboard]) => !cancelled && setAbilities({ images, clipboard }),
    );
    return () => {
      cancelled = true;
    };
  }, [qrScanner]);
  const sources = otpImageSources({ camera, ...abilities });
  return { ...sources, tip: sources.file ? qrScanner.screenshotTip() : undefined };
}

/**
 * "QR görselini seç" ve "Panodaki görseli kullan": görsel cihazda okunur, okunduktan sonra tutulmaz (seçilen dosyanın
 * değeri hemen boşaltılır). onValues: QR içerikleri (null: panoda görsel yok); kabul edildiyse true döner. onFailure:
 * görüntü okunamadı. Panodan okunup kabul edilen görsel panoda kalır (pano sessizce silinmez): altında sakin bir not ve
 * "Panoyu temizle" çıkar (otpImage.ts › clipboardNoteAfterRead; DOGRULAMA_KODLARI.md 3.10). initialClipboardNote: önceki
 * pencerede panodan okundu (kayıt formundan aktarmaya geçiş).
 */
export function QrImageButtons({
  sources,
  onValues,
  onFailure,
  initialClipboardNote = false,
  menu = false,
}: {
  sources: { file: boolean; clipboard: boolean; tip?: string };
  /**
   * İki yol da varken tek "QR ekle" düğmesi ve küçük menüsü (ARAYUZ_KURALLARI.md 5.18); ekran görüntüsü ipucu menünün
   * altında. Tek yol varken o düğme, ipucu altında.
   */
  menu?: boolean;
  onValues(values: string[] | null, source: 'clipboard' | 'file'): boolean;
  onFailure(message: string): void;
  initialClipboardNote?: boolean;
}) {
  const t = useT();
  const { qrScanner } = usePlatform();
  const { notify, notifyError } = useNotifier();
  const fileInput = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  const [clipboardNote, setClipboardNote] = useState(initialClipboardNote);
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const canClear = qrScanner.clearClipboardImage !== undefined;

  const read = async (source: 'clipboard' | 'file', work: () => Promise<string[] | null>) => {
    setReading(true);
    try {
      const accepted = onValues(await work(), source);
      if (clipboardNoteAfterRead({ source, accepted, canClear })) setClipboardNote(true);
    } catch (error) {
      onFailure(messageOf(error, t('Görüntü okunamadı.')));
    } finally {
      setReading(false);
    }
  };

  const clearClipboard = async () => {
    setClipboardNote(false);
    try {
      const result = (await qrScanner.clearClipboardImage?.()) ?? 'changed';
      notify(t(clipboardClearMessage(result)), result === 'cleared' ? 'success' : 'default');
      // Görsel kaldıysa not ve düğme yerinde kalır: kullanıcı geçmişten silip yeniden deneyebilir
      if (result === 'remained') setClipboardNote(true);
    } catch (error) {
      notifyError(messageOf(error, t('Pano temizlenemedi.')));
    }
  };

  if (!sources.file && !sources.clipboard) return null;
  const readClipboard = () => void read('clipboard', () => qrScanner.readClipboardImage());
  const fileField = (
    <input
      ref={fileInput}
      type="file"
      accept="image/png,image/jpeg"
      hidden
      onChange={(event) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (file) void read('file', () => qrScanner.readImage(file));
      }}
    />
  );
  const note = clipboardNote && (
    <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', columnGap: 1 }}>
      <Box component="span" role="status" sx={{ flex: '1 1 220px', fontSize: 13, lineHeight: '18px', color: colors.muted }}>
        {t('Panoda QR görseli duruyor (kurulum anahtarı içerir).')}
      </Box>
      <Button variant="text" size="small" onClick={() => void clearClipboard()}>
        {t('Panoyu temizle')}
      </Button>
    </Box>
  );
  if (menu) {
    const both = sources.file && sources.clipboard;
    return (
      <>
        <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 0.75 }}>
          <Button
            variant="outlined"
            disabled={reading}
            aria-haspopup={both ? 'menu' : undefined}
            aria-expanded={both ? Boolean(menuAnchor) : undefined}
            onClick={(event) => (both ? setMenuAnchor(event.currentTarget) : sources.file ? fileInput.current?.click() : readClipboard())}
          >
            <Icon name="qr" />
            {both ? t('QR ekle') : sources.file ? t('QR görselini seç') : t('Panodaki görseli kullan')}
            {both && <Icon name="asagi" size={16} />}
          </Button>
          {!both && sources.tip && (
            <Box component="span" sx={{ fontSize: 13, lineHeight: '18px', color: colors.muted }}>
              {sources.tip}
            </Box>
          )}
        </Box>
        {fileField}
        <Menu
          anchorEl={menuAnchor}
          open={Boolean(menuAnchor)}
          onClose={() => setMenuAnchor(null)}
          slotProps={{ list: { 'aria-label': t('QR ekle') } as object, paper: { sx: { maxWidth: 320, mt: 0.5 } } }}
        >
          <MenuItem
            onClick={() => {
              setMenuAnchor(null);
              fileInput.current?.click();
            }}
            sx={{ gap: 1.5 }}
          >
            <Icon name="resim" size={18} color={colors.muted} />
            {t('QR görselini seç')}
          </MenuItem>
          <MenuItem
            onClick={() => {
              setMenuAnchor(null);
              readClipboard();
            }}
            sx={{ gap: 1.5 }}
          >
            <Icon name="yapistir" size={18} color={colors.muted} />
            {t('Panodaki görseli kullan')}
          </MenuItem>
          {sources.tip && <Divider sx={{ borderColor: colors.border }} />}
          {sources.tip && (
            <Box component="li" role="none" sx={{ px: 2, py: 1, fontSize: 13, lineHeight: '18px', color: colors.muted }}>
              {sources.tip}
            </Box>
          )}
        </Menu>
        {note}
      </>
    );
  }
  return (
    <>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.25, '& > button': { flex: '1 1 200px' } }}>
        {sources.clipboard && (
          <Button variant="outlined" size="large" disabled={reading} onClick={readClipboard}>
            <Icon name="yapistir" />
            {t('Panodaki görseli kullan')}
          </Button>
        )}
        {sources.file && (
          <>
            <Button variant="outlined" size="large" disabled={reading} onClick={() => fileInput.current?.click()}>
              <Icon name="resim" />
              {t('QR görselini seç')}
            </Button>
            {fileField}
          </>
        )}
      </Box>
      {note}
    </>
  );
}
