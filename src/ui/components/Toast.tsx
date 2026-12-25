import React, { forwardRef } from 'react';
import { Box, ButtonBase } from '@mui/material';
import { CustomContentProps, SnackbarContent, useSnackbar } from 'notistack';
import { MIN_TOUCH, radius } from '../theme/styles';
import { accent, colors } from '../theme/tokens';
import { Icon, IconName } from './Icon';

const VARIANTS: Record<CustomContentProps['variant'], { icon: IconName; color: string }> = {
  default: { icon: 'bilgi', color: colors.muted },
  info: { icon: 'bilgi', color: colors.primaryText },
  success: { icon: 'onay', color: colors.success },
  warning: { icon: 'uyari', color: colors.warning },
  error: { icon: 'uyari', color: colors.danger },
};

/**
 * notistack bildirimi (window.alert yerine; useNotifier ile tetiklenir). notistack içeriğe mobilde satırın tamamını, geniş
 * ekranda en az 288 px verir: bildirim o alanın ortasındadır (önceden soluna yaslanıyordu: kısa bildirim masaüstünde 36 px,
 * mobilde 71 px soldaydı). Dokunmayı yalnız görünen bildirim alır, satırın boş kısmı geçirir (tema; inceleme bulgusu A6).
 */
export const Toast = forwardRef<HTMLDivElement, CustomContentProps>(function Toast({ id, message, variant, style, action }, ref) {
  const { closeSnackbar } = useSnackbar();
  const look = VARIANTS[variant];
  return (
    <SnackbarContent ref={ref} style={{ ...style, justifyContent: 'center' }} role={variant === 'error' ? 'alert' : 'status'}>
      <Box
        onClick={() => closeSnackbar(id)}
        sx={{
          pointerEvents: 'auto',
          display: 'flex',
          alignItems: 'center',
          gap: 1.25,
          minHeight: 48,
          px: 2,
          py: 1.25,
          borderRadius: radius('card', 14),
          bgcolor: colors.elevated,
          border: `1px solid ${colors.border}`,
          color: colors.text,
          fontSize: 14,
          fontWeight: 600,
          boxShadow: '0 10px 24px rgba(0, 0, 0, 0.45)',
          cursor: 'pointer',
        }}
      >
        <Icon name={look.icon} size={18} strokeWidth={2.2} color={look.color} />
        {message}
        {typeof action === 'function' ? action(id) : action}
      </Box>
    </SnackbarContent>
  );
});

/**
 * Bildirimdeki düğme ("Geri al"; useNotifier'ın action seçeneği). Dokunma alanı 44 px, bildirimi büyütmez; dokununca
 * bildirim de kapanır (dokunma bildirime geçer). Uzun iletide düğme daralmaz, yazısı tek satırda kalır (iki satıra
 * bölünen "Geri / al" görülmüştü).
 */
export function ToastAction({ label, onClick }: { label: string; onClick(): void }) {
  return (
    <ButtonBase
      onClick={onClick}
      sx={{
        flex: 'none',
        whiteSpace: 'nowrap',
        minHeight: MIN_TOUCH,
        my: '-8px',
        mr: -1,
        ml: 0.5,
        px: 1.25,
        borderRadius: radius('control', 10),
        color: colors.primaryText,
        fontSize: 14,
        fontWeight: 700,
        '&.Mui-focusVisible': { outline: `2px solid ${accent.ring}` },
      }}
    >
      {label}
    </ButtonBase>
  );
}
