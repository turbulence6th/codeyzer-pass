// @vitest-environment node
// Telefon paketinde eklentinin dosyaları kalmaz (eklentisiz.mjs); uygulamanın kendi dosyaları kalır.
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { EXTENSION_ONLY, removeExtensionFiles } from './eklentisiz.mjs';

const PUBLIC = fileURLToPath(new URL('../../public', import.meta.url));
const manifest = JSON.parse(readFileSync(path.join(PUBLIC, 'manifest.json'), 'utf8'));
let dir;

afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = undefined;
});

describe('telefon paketinden eklentiyi çıkarmak', () => {
  it("listede manifestin andığı bütün eklenti dosyaları var", () => {
    const referenced = [
      'manifest.json',
      '_locales',
      manifest.background.service_worker,
      ...manifest.content_scripts.flatMap((s) => s.js),
      ...manifest.web_accessible_resources.flatMap((r) => r.resources),
    ];
    for (const name of referenced) expect(EXTENSION_ONLY).toContain(name);
    // Çerçeve sayfalarının betikleri (inline.html › inline.js, kaydet.html › kaydet.js)
    for (const page of manifest.web_accessible_resources.flatMap((r) => r.resources)) {
      expect(EXTENSION_ONLY).toContain(page.replace(/\.html$/, '.js'));
    }
  });

  it('uygulamanın kullandıklarına dokunmaz', () => {
    for (const name of ['index.html', 'assets', 'fonts', 'favicon.ico', 'lisanslar.json', 'yedek-acici.html', 'logo32.png', 'logo128.png']) {
      expect(EXTENSION_ONLY).not.toContain(name);
    }
  });

  it('klasördeki eklenti dosyalarını siler, kalanı bırakır', () => {
    dir = mkdtempSync(path.join(tmpdir(), 'eklentisiz-'));
    cpSync(PUBLIC, dir, { recursive: true });
    const before = readdirSync(dir);
    const removed = removeExtensionFiles(dir);
    expect(removed).toEqual(EXTENSION_ONLY.filter((name) => before.includes(name)));
    for (const name of EXTENSION_ONLY) expect(existsSync(path.join(dir, name))).toBe(false);
    expect(existsSync(path.join(dir, 'logo128.png'))).toBe(true);
    expect(removeExtensionFiles(dir)).toEqual([]);
  });
});
