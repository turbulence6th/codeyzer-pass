import React from 'react';
import { Box } from '@mui/material';
import { useIsDesktop } from '../hooks';
import { useContentTop } from '../layout/contentTop';
import { belowTopInset } from '../theme/theme';

/**
 * Form, ayar ve araç ekranlarının içerik genişliği; kasanın ayrıntı bölmesi de bu kadardır (ARAYUZ_KURALLARI.md 5.5).
 * Daha geniş satırda etiket solda, anahtar ya da değer en sağda kalır, göz satırı izleyemez.
 */
export const CONTENT_WIDTH = 680;
/** Geniş düzende sol pay: kasa listesinin başlığıyla aynı yerden başlar, ekran değişince başlık yerinde kalır. */
const DESKTOP_LEFT = 20;
const DESKTOP_RIGHT = 40;

/**
 * Kasa açıkken gösterilen ekranların sütunu. Mobilde kenarlara 20 px pay bırakır, üstte saatin ya da (dar masaüstü
 * penceresinde) başlık çubuğunun altından başlar. Geniş masaüstünde içerik alanının soluna yaslanır (kalıcı sol gezinmenin
 * yanında içerik ona yaslanır: Windows 11 Ayarlar, kasa ekranı; 24 Aralık 2026 duyarlı arayüz incelemesi: ortalanınca
 * 1920 px'te Kasa'dan Kodlar'a geçen başlık ~500 px sağa sıçrıyordu), içerik en fazla `maxWidth` olur, fazlası sağda boş kalır.
 */
export function Screen({ children, gap = 2, maxWidth = CONTENT_WIDTH }: { children: React.ReactNode; gap?: number; maxWidth?: number }) {
  const desktop = useIsDesktop();
  // Başlık çubuğunun payı; güncelleme şeridi varken 0 (şerit başlık çubuğunun altında, DesktopShell)
  const contentTop = useContentTop();
  return (
    <Box
      sx={{
        width: '100%',
        maxWidth: desktop ? maxWidth + DESKTOP_LEFT + DESKTOP_RIGHT : undefined,
        boxSizing: 'border-box',
        pl: desktop ? `${DESKTOP_LEFT}px` : 2.5,
        pr: desktop ? `${DESKTOP_RIGHT}px` : 2.5,
        pt: desktop ? `${contentTop + 32}px` : belowTopInset(24),
        pb: desktop ? 5 : 3,
        display: 'flex',
        flexDirection: 'column',
        gap,
      }}
    >
      {children}
    </Box>
  );
}
