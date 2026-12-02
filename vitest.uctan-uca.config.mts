import { defineConfig } from 'vitest/config';

// Uçtan uca testler (npm run test:uctan-uca; scripts/uctan-uca/calistir.mjs bütün cihazlarda koşturur): gerçek masaüstü
// uygulaması (test kipi, desktop/src/endToEnd.ts), Chrome for Testing'de gerçek eklenti, deneme sitesi. Birim ve tarayıcı
// testlerinden ayrı; dosyalar sırayla (aynı uygulamayı ve tarayıcıyı açarlar). TEST_STRATEJISI.md 9.6.
export default defineConfig({
  test: {
    // Windows köprü yardımcısının ve bellek korumasının gerçek programla testleri de: Windows makinesinde Node 22 var,
    // birim testlerinin ML-KEM ön koşulu orada durdurur (calistir.mjs onları Windows'ta bu yapılandırmayla koşturur)
    include: [
      'src/__tests__/uctan-uca/**/*.test.ts',
      'src/__tests__/desktop/windowsBridgeHelper.test.ts',
      'src/__tests__/desktop/windowsMemoryGuardHelper.test.ts',
    ],
    environment: 'node',
    fileParallelism: false,
    testTimeout: 90_000,
    hookTimeout: 180_000,
  },
});
