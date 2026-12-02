import { readFileSync } from 'node:fs';

/**
 * Diller arası ortak test verisi (`test-verileri/`, TEST_STRATEJISI.md 9.5): aynı biçimi yazan ve okuyan TypeScript,
 * Kotlin ve Swift testleri aynı dosyayı okur. Yol `test-verileri/`'ye göredir.
 */
export function testVerisi<T>(yol: string): T {
  return JSON.parse(readFileSync(new URL(`../../test-verileri/${yol}`, import.meta.url), 'utf8')) as T;
}
