import { configDefaults, defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  test: {
    globals: true,
    environment: 'happy-dom',
    // happy-dom 21 çerçevenin sayfasını varsayılan olarak yüklemez, çerçevenin penceresi (contentWindow) de olmaz. Testlerdeki
    // çerçevelerin adresi yok ya da about:blank (eklentinin sayfaları): ağa istek gitmez.
    environmentOptions: { happyDOM: { settings: { enableIframePageLoading: true } } },
    // Node'un WebCrypto'sunda ML-KEM yoksa (Node 24.7 öncesi) testler başlamadan sebebiyle durur
    globalSetup: ['src/__tests__/onkosul.ts'],
    // Arayüzün dili her test dosyasında Türkçe (kaynak dil; navigator.language en-US'tir)
    setupFiles: ['src/__tests__/dil.ts'],
    // scripts/: derleme dışı Node araçları (mağaza girişi); tsc görmez, testleri .mjs
    include: ['src/**/*.{test,spec}.{ts,tsx}', 'scripts/**/*.test.mjs'],
    // Gerçek tarayıcı testleri ayrı çalışır: npm run test:tarayici (vitest.tarayici.config.mts); uçtan uca testler gerçek
    // uygulamayı açar: npm run test:uctan-uca (vitest.uctan-uca.config.mts)
    exclude: [...configDefaults.exclude, 'src/__tests__/tarayici/**', 'src/__tests__/uctan-uca/**'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.d.ts', 'src/**/*.test.{ts,tsx}', 'src/index.tsx'],
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
});
