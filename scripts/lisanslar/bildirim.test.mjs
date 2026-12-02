// @vitest-environment node
// Lisans bildiriminin diskten okunan kısmı (ARAYUZ_KURALLARI.md 5.10): geçici klasörde kurgu depo (kök ve masaüstü, kilit
// dosyaları, kurulu paketler); ağ yok.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildNotice } from './bildirim.mjs';

let root;
const put = (relative, content) => {
  const file = path.join(root, relative);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content));
};
const lock = (packages) => ({ lockfileVersion: 3, packages: { '': {}, ...packages } });

beforeEach(() => {
  root = mkdtempSync(path.join(os.tmpdir(), 'lisans-kok-'));
  // Kök: arayüzün paketi ve derleme aracı (typescript) dependencies'te
  put('package.json', { dependencies: { arayuz: '^1', typescript: '^7' }, devDependencies: { vite: '^8' } });
  put('package-lock.json', lock({ 'node_modules/arayuz': { version: '1.2.0' }, 'node_modules/typescript': { version: '7.0.2' }, 'node_modules/vite': { version: '8.0.0', dev: true } }));
  put('node_modules/arayuz/package.json', { name: 'arayuz', version: '1.2.0', license: 'MIT' });
  put('node_modules/arayuz/LICENSE', 'MIT License\r\n\r\nCopyright (c) Örnek\r\n');
  put('node_modules/arayuz/README.md', '# arayuz');
  // Masaüstü: ana süreç paketlendiği için bütün paketler devDependencies'te
  put('desktop/package.json', { devDependencies: { 'dns-ornek': '1.0.0', electron: '45', esbuild: '0.28' } });
  put('desktop/package-lock.json', lock({ 'node_modules/dns-ornek': { version: '1.0.0', dev: true }, 'node_modules/electron': { version: '45.4.1', dev: true } }));
  put('desktop/node_modules/dns-ornek/package.json', { name: 'dns-ornek', version: '1.0.0', license: 'ISC', author: { name: 'Örnek Kişi', email: 'ornek@example.com' } });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('lisans bildirimi (disk)', () => {
  it('kök ve masaüstünün dağıtılan paketleri; yalnız lisans dosyaları okunur, derleme araçları yok, yol yok', () => {
    const notice = buildNotice(root);
    expect(notice.packages).toEqual([
      { name: 'arayuz', version: '1.2.0', license: 'MIT', text: 'MIT License\n\nCopyright (c) Örnek' },
      { name: 'dns-ornek', version: '1.0.0', license: 'ISC', author: 'Örnek Kişi <ornek@example.com>' },
    ]);
    // Platform bileşenleri ve Apache 2.0'ın metni (bilesenler.mjs, Apache-2.0.txt)
    expect(notice.components.map((component) => component.name)).toEqual(expect.arrayContaining(['Electron', 'AndroidX', 'Public Suffix List']));
    expect(notice.licenseTexts['Apache-2.0']).toMatch(/^ +Apache License\n +Version 2\.0, January 2004/);
    expect(notice.licenseTexts['Apache-2.0']).toMatch(/END OF TERMS AND CONDITIONS$/);
    // Makine bilgisi girmez: geçici klasörün yolu çıktıda yok
    expect(JSON.stringify(notice)).not.toContain(root);
  });

  it('kurulmamış paket: hangi klasörde ne kurulacağını söyleyen hata', () => {
    rmSync(path.join(root, 'desktop/node_modules'), { recursive: true });
    expect(() => buildNotice(root)).toThrow(/dns-ornek kurulu değil: önce `npm --prefix desktop install`/);
  });

  it('kurulu sürüm kilit dosyasından farklıysa kurulu olan yazılır ve uyarılır', () => {
    put('node_modules/arayuz/package.json', { name: 'arayuz', version: '1.3.0', license: 'MIT' });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      expect(buildNotice(root).packages[0].version).toBe('1.3.0');
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('kurulu 1.3.0, kilit dosyasında 1.2.0'));
    } finally {
      warn.mockRestore();
    }
  });
});
