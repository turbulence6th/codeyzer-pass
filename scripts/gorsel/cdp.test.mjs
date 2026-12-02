// @vitest-environment node
// Başsız tarayıcının argümanları: Codeyzer Screen'de yaşanan açılış kilidinin önlemi (macOS'ta paket kopyası) ve dosya
// erişimi bayrağının olmaması kilitlenir (promokit tests/test_browser_clone.py, test_html.py'nin karşılığı).
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { browserArgs, findChromium, serveStatic } from './cdp.mjs';

let dir;
afterEach(() => dir && rmSync(dir, { recursive: true, force: true }));

describe('başsız Chromium', () => {
  it('tek --disable-features bayrağı paket kopyasını (MacAppCodeSignClone) kapatır; dosya erişimi bayrağı yok', () => {
    const args = browserArgs({ profile: '/tmp/p', lang: 'tr', platform: 'darwin' });
    const features = args.filter((arg) => arg.startsWith('--disable-features='));
    expect(features).toHaveLength(1);
    expect(features[0].split('=')[1].split(',')).toContain('MacAppCodeSignClone');
    expect(args.some((arg) => arg.includes('allow-file-access'))).toBe(false);
    expect(args).toContain('--headless=new');
    expect(args).toContain('--user-data-dir=/tmp/p');
  });

  it('dil: --lang ve --accept-lang; macOS’ta -AppleLanguages (about:blank verilmez), diğerlerinde about:blank', () => {
    const mac = browserArgs({ profile: 'p', lang: 'en-US', platform: 'darwin' });
    expect(mac).toEqual(expect.arrayContaining(['--lang=en-US', '--accept-lang=en-US']));
    expect(mac.slice(-2)).toEqual(['-AppleLanguages', '(en-US)']);
    expect(mac).not.toContain('about:blank');
    expect(browserArgs({ profile: 'p', lang: 'tr', platform: 'linux' }).at(-1)).toBe('about:blank');
  });

  it('eklenti yüklenecekse eklentiler kapatılmaz', () => {
    const args = browserArgs({ profile: 'p', extension: '/x/dist', platform: 'linux' });
    expect(args).toEqual(expect.arrayContaining(['--load-extension=/x/dist', '--disable-extensions-except=/x/dist']));
    expect(args).not.toContain('--disable-extensions');
  });

  it('Chromium: CHROME_PATH önce gelir; Playwright’ın başsız kabuğu eklentisiz işte seçilir', () => {
    dir = mkdtempSync(path.join(os.tmpdir(), 'gorsel-cdp-'));
    const shell = path.join(dir, '.cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell');
    const full = path.join(dir, '.cache/ms-playwright/chromium-1208/chrome-linux/chrome');
    for (const file of [shell, full]) {
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, '');
    }
    expect(findChromium({ env: {}, home: dir })).toBe(shell);
    expect(findChromium({ env: {}, home: dir, extension: true })).toBe(full);
    expect(findChromium({ env: { CHROME_PATH: full }, home: dir })).toBe(full);
  });

  it('yerel sunucu klasörün dışını vermez', async () => {
    dir = mkdtempSync(path.join(os.tmpdir(), 'gorsel-cdp-'));
    mkdirSync(path.join(dir, 'kok'));
    writeFileSync(path.join(dir, 'kok/sayfa.html'), '<p>ok</p>');
    writeFileSync(path.join(dir, 'gizli.txt'), 'gizli');
    const server = await serveStatic({ '/kod/': path.join(dir, 'kok') });
    try {
      const ok = await fetch(`${server.url}/kod/sayfa.html`);
      expect(ok.status).toBe(200);
      expect(ok.headers.get('content-type')).toMatch(/text\/html/);
      expect((await fetch(`${server.url}/kod/..%2Fgizli.txt`)).status).toBe(403);
      expect((await fetch(`${server.url}/baska/sayfa.html`)).status).toBe(404);
    } finally {
      await server.close();
    }
  });
});
