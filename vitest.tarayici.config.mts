import { defineConfig } from 'vitest/config';

// Gerçek tarayıcı testleri (npm run test:tarayici): başsız Chromium açar, birim testlerinden ayrı çalışır.
export default defineConfig({
  test: {
    include: ['src/__tests__/tarayici/**/*.test.ts'],
    environment: 'node',
    // Dosyalar eklentiyi aynı yere (public/) derler: aynı anda çalışmasınlar
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
