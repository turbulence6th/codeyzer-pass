// @vitest-environment node
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DEVELOPMENT_EXTENSION_ORIGIN, extensionOrigins, STORE_EXTENSION_ORIGIN } from '../../../desktop/src/extensionBridge';
import { extensionStoreUrl } from '../../ui/links';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

/** Chrome'un kimliği: açık anahtarın (DER) SHA-256'sının ilk 16 baytı, her yarım bayt a–p harfiyle. */
function extensionId(publicKeyBase64: string): string {
  const hex = createHash('sha256').update(Buffer.from(publicKeyBase64, 'base64')).digest('hex').slice(0, 32);
  return [...hex].map((digit) => String.fromCharCode(97 + parseInt(digit, 16))).join('');
}

describe('köprünün tanıdığı eklentiler (bölüm 6.5)', () => {
  it('geliştirme kimliği manifestteki anahtardan türer', () => {
    const manifest = JSON.parse(readFileSync(path.join(ROOT, 'public/manifest.json'), 'utf8'));
    expect(DEVELOPMENT_EXTENSION_ORIGIN).toBe(`chrome-extension://${extensionId(manifest.key)}/`);
  });

  it('Chrome Web Store kimliği mağaza belgesindeki öğe kimliğiyle aynı', () => {
    const doc = readFileSync(path.join(ROOT, 'magaza/chrome-web-store.md'), 'utf8');
    const itemId = /^- Öğe kimliği: `([a-p]{32})`$/m.exec(doc)?.[1];
    expect(itemId).toBeDefined();
    expect(STORE_EXTENSION_ORIGIN).toBe(`chrome-extension://${itemId}/`);
  });

  it('uygulamanın gösterdiği Web Store sayfası köprünün hizmet verdiği mağaza eklentisinin (ARAYUZ_KURALLARI.md 5.14)', () => {
    const id = STORE_EXTENSION_ORIGIN.slice('chrome-extension://'.length, -1);
    expect(extensionStoreUrl('tr')).toBe(`https://chromewebstore.google.com/detail/${id}?hl=tr`);
    expect(extensionStoreUrl('en')).toBe(`https://chromewebstore.google.com/detail/${id}?hl=en`);
  });

  it('dağıtılan paket yalnız mağaza eklentisini tanır; geliştirme kurulumu geliştirme eklentisini de (inceleme bulgusu H17)', () => {
    expect(extensionOrigins(false)).toEqual([STORE_EXTENSION_ORIGIN]);
    expect(extensionOrigins(true)).toEqual([STORE_EXTENSION_ORIGIN, DEVELOPMENT_EXTENSION_ORIGIN]);
    for (const origin of extensionOrigins(true)) expect(origin).toMatch(/^chrome-extension:\/\/[a-p]{32}\/$/);
  });

  it('derleme bayrağı ana sürece yalnız CZ_GELISTIRME_EKLENTISI=1 ile girer; main.ts onu geliştirme çalıştırmasıyla birleştirir', () => {
    const script = readFileSync(path.join(ROOT, 'desktop/derleme/ana-surec.mjs'), 'utf8');
    expect(script).toContain(`process.env.CZ_GELISTIRME_EKLENTISI === '1'`);
    expect(script).toContain('CZ_GELISTIRME_EKLENTISI: JSON.stringify(developmentExtension),');
    const main = readFileSync(path.join(ROOT, 'desktop/src/main.ts'), 'utf8');
    expect(main).toContain(`extensionOrigins(development || (typeof CZ_GELISTIRME_EKLENTISI !== 'undefined' && CZ_GELISTIRME_EKLENTISI))`);
    expect(JSON.parse(readFileSync(path.join(ROOT, 'desktop/package.json'), 'utf8')).scripts.build).toContain('node derleme/ana-surec.mjs');
  });
});
