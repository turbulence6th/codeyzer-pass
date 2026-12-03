// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Masaüstü paketi arayüzü kökün `dist/` derlemesinden alır (desktop/package.json › build.extraResources; MASAUSTU_UYGULAMASI.md
 * 7.1). Derleme Chrome eklentisiyle ortaktır: eklentinin kendi dosyaları (bildirim, diller, arka plan çalışanı, içerik betiği,
 * alan içi sayfalar ve betikleri, yalnız eklentinin kullandığı simgeler) masaüstünde hiç yüklenmez, pakete girmez. Eklenti yeni
 * bir dosya eklerse süzgeç de güncellenir; arayüzün kullandıkları dışarıda kalmaz.
 */
interface Manifest {
  icons: Record<string, string>;
  action: { default_popup: string };
  background: { service_worker: string };
  content_scripts: { js: string[] }[];
  web_accessible_resources: { resources: string[] }[];
}

const ROOT = path.join(__dirname, '..', '..', '..');
const read = (file: string) => readFileSync(path.join(ROOT, file), 'utf8');
const resources = JSON.parse(read('desktop/package.json')).build.extraResources as { from: string; to: string; filter?: string[] }[];
const manifest = JSON.parse(read('public/manifest.json')) as Manifest;
const renderer = resources.find((entry) => entry.from === '../dist');
const excluded = new Set((renderer?.filter ?? []).filter((pattern) => pattern.startsWith('!')).map((pattern) => pattern.slice(1)));
/** index.html'in kökten andığı dosyalar (simgeler). */
const usedByApp = [...read('index.html').matchAll(/(?:href|src)="\/([^"/]+)"/g)].map((match) => match[1]);

describe('masaüstü paketindeki arayüz dosyaları', () => {
  it("dist/'in hepsi alınır, yalnız eklentinin dosyaları dışarıda kalır", () => {
    expect(renderer?.to).toBe('dist');
    expect(renderer?.filter?.[0]).toBe('**/*');
  });

  it('eklentinin dosyaları pakete girmez', () => {
    const pages = manifest.web_accessible_resources.flatMap((entry) => entry.resources);
    const pageScripts = pages.flatMap((page) => [...read(`public/${page}`).matchAll(/<script src="([^"]+)"/g)].map((match) => match[1]));
    const extensionFiles = [
      'manifest.json',
      '_locales/**',
      manifest.background.service_worker,
      ...manifest.content_scripts.flatMap((entry) => entry.js),
      ...pages,
      ...pageScripts,
      ...Object.values(manifest.icons),
    ].filter((file) => file !== manifest.action.default_popup && !usedByApp.includes(file));
    expect(extensionFiles.length).toBeGreaterThan(5);
    for (const file of extensionFiles) expect(excluded).toContain(file);
  });

  it("arayüzün kullandıkları dışarıda kalmaz: index.html ve andığı simgeler, lisans bildirimi, yedek açıcı, Linux'un tepsi simgesi", () => {
    expect(usedByApp).toEqual(expect.arrayContaining(['logo32.png', 'logo128.png']));
    for (const file of ['index.html', 'assets/**', 'fonts/**', 'lisanslar.json', 'yedek-acici.html', 'logo32.png', ...usedByApp]) {
      expect(excluded).not.toContain(file);
    }
  });
});
