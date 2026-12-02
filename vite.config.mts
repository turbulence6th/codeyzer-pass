import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { backupOpenerPlugin } from './scripts/yedek-acici/paket.mjs';

export default defineConfig({
  // Yedek açıcı pakete depodaki kaynaktan kopyalanır (YEDEK_VE_KURTARMA.md 3.13)
  plugins: [react(), backupOpenerPlugin()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    // Yazı tipleri hep dosya olarak çıkar: 4 KB'tan küçükleri (Kiril-ek alt kümeleri) data: adresine gömülüyordu,
    // masaüstünün CSP'si (font-src 'self') onları reddediyordu. Diğer küçük dosyalarda Vite'ın varsayılanı.
    assetsInlineLimit: (file) => (/\.(woff2?|ttf|otf)$/.test(file) ? false : undefined),
  },
  server: {
    open: true,
    port: 3000,
  },
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
});
