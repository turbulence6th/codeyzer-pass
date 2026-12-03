import React, { useContext } from 'react';
import { useTheme } from '@mui/material/styles';

/**
 * Geniş düzende içerik alanındaki ekranların üst payı (Screen, DesktopVault): başlık çubuğunun yüksekliği. Güncelleme şeridi
 * görünürken 0'dır: şerit başlık çubuğunun altında durur, içerik şeridin altından başlar (DesktopShell).
 */
export const ContentTopContext = React.createContext<number | null>(null);

export function useContentTop(): number {
  const { platform } = useTheme();
  return useContext(ContentTopContext) ?? platform.titleBar.height;
}
