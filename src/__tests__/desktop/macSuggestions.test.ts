// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Mac'in öneri yazıcısı (desktop/mac/oneriler/oneriler.mm) uygulamanın kimliklerini (src/app/autofill.ts ›
 * autofillIdentities) sisteme yazar. Sistem sınıfı (ASCredentialIdentityStore) taklit edilmez: yerel modülün kimlikten
 * okuduğu alanlar ve kullanıcı adı yokken kullandığı ad kaynağından denetlenir; derlemesi `desktop/derleme/build.mjs`.
 */
const ROOT = path.join(__dirname, '..', '..', '..');
const native = readFileSync(path.join(ROOT, 'desktop/mac/oneriler/oneriler.mm'), 'utf8');

describe('Mac öneri yazıcısı', () => {
  it('kullanıcı adı olmayan parolalı kayıt kaydın adıyla önerilir (passwordLabel; iPhone ve Android gibi, 24 Aralık 2026 incelemesi)', () => {
    expect(native).toContain('StringProperty(env, item, "passwordLabel")');
    // Parola önerisinin adı: kullanıcı adı, yoksa passwordLabel
    expect(native).toMatch(/identity\.user\.empty\(\)\s*\?\s*identity\.passwordLabel\s*:\s*identity\.user/);
  });
});
