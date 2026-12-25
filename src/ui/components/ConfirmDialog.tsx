import React, { useId } from 'react';
import { Box, Button, Dialog } from '@mui/material';
import { colors } from '../theme/tokens';
import { radius, text } from '../theme/styles';
import { useT } from '../i18n';

/**
 * Onay (window.confirm yerine). Varsayılan geri alınamayan işlem içindir (kırmızı); primary: kullanıcının başlattığı,
 * önce ne olacağının anlatıldığı işlem (ör. Google Drive'a bağlanmak). `extra`: onaydan önce yapılması önerilen iş
 * (ör. silmeden önce yedek almak); en üstte, asıl düğme olarak durur. `children`: iletinin altında, düğmelerden önce
 * (ör. cihazla birlikte çıkarılacakların seçimi). İleti pencerenin açıklamasıdır (aria-describedby): açılınca başlıkla
 * birlikte okunur ("kalıcı olarak silinir" gibi sonuç; inceleme bulgusu A17). `cancelLabel`: vazgeçmek bir cevapsa ("Şimdi
 * değil"), varsayılanı "Vazgeç".
 */
export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  onConfirm,
  onClose,
  tone = 'danger',
  extra,
  children,
  cancelLabel,
}: {
  open: boolean;
  title: string;
  message: React.ReactNode;
  confirmLabel: string;
  onConfirm(): void;
  onClose(): void;
  tone?: 'danger' | 'primary';
  extra?: { label: string; onClick(): void };
  children?: React.ReactNode;
  cancelLabel?: string;
}) {
  const id = useId();
  const t = useT();
  return (
    <Dialog
      open={open}
      onClose={onClose}
      aria-labelledby={`${id}-baslik`}
      aria-describedby={`${id}-ileti`}
      slotProps={{ paper: { sx: { m: 2, p: 3, width: '100%', maxWidth: 400, borderRadius: radius('dialog', 20), bgcolor: colors.surface, border: `1px solid ${colors.border}` } } }}
    >
      <Box component="h2" id={`${id}-baslik`} sx={text.title2}>
        {title}
      </Box>
      <Box component="p" id={`${id}-ileti`} sx={{ ...text.muted, mt: 1.25 }}>
        {message}
      </Box>
      {children && <Box sx={{ mt: 2 }}>{children}</Box>}
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.25, mt: 3 }}>
        {extra && (
          <Button variant="contained" onClick={extra.onClick} fullWidth>
            {extra.label}
          </Button>
        )}
        <Button variant={tone === 'primary' ? 'contained' : 'outlined'} color={tone === 'primary' ? 'primary' : 'error'} onClick={onConfirm} fullWidth>
          {confirmLabel}
        </Button>
        <Button variant="text" onClick={onClose} fullWidth>
          {cancelLabel ?? t('Vazgeç')}
        </Button>
      </Box>
    </Dialog>
  );
}
