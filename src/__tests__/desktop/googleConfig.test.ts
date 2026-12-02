// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GOOGLE_DESKTOP_CLIENT } from '../../../desktop/src/googleConfig';

// Google Drive'ın masaüstü istemcisi depoda durmaz (LISANS_VE_GUVEN.md 7): derleme onu depo dışındaki dosyadan ya da ortam
// değişkenlerinden koda gömer (desktop/derleme/ana-surec.mjs). Testlerde derleme yok: istemci boştur, Drive görünmez.
describe('Google Drive masaüstü istemcisi', () => {
  it('kaynakta kimlik ve gizli değer yok; derleme vermediyse istemci boş', () => {
    const source = readFileSync(new URL('../../../desktop/src/googleConfig.ts', import.meta.url), 'utf8');
    expect(source).not.toMatch(/GOCSPX-|\.apps\.googleusercontent\.com/);
    expect(GOOGLE_DESKTOP_CLIENT).toEqual({ id: '', secret: '' });
  });
});
