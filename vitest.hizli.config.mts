import { configDefaults, defineConfig, mergeConfig } from 'vitest/config';
import base from './vitest.config.mts';

// Geliştirmede hızlı koşu (npm run test:hizli): birkaç gerçek VaultApp'i bellek içi ağda konuşturan eşitleme testleri hariç.
// Onlar bütün koşunun çoğunu tutar (27 Aralık 2026, 4 çalışan: 148 sn'nin ~140'ı) ve paketlemeden önce `npm run test:run`
// ile koşar; geliştirmede TDD birim testiyle yapılır (TEST_STRATEJISI.md 9.4).
export const ESITLEME_TESTLERI = [
  'src/__tests__/app/VaultApp.test.ts',
  'src/__tests__/app/syncLoad.test.ts',
  'src/__tests__/app/VaultApp.zincir.test.ts',
  'src/__tests__/app/connected.test.ts',
  'src/__tests__/app/VaultApp.gelenKutusu.test.ts',
  'src/__tests__/app/VaultApp.reachUnknown.test.ts',
];

export default mergeConfig(
  base,
  defineConfig({
    test: {
      exclude: [...configDefaults.exclude, 'src/__tests__/tarayici/**', 'src/__tests__/uctan-uca/**', ...ESITLEME_TESTLERI],
      maxWorkers: 4,
    },
  }),
);
