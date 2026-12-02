// @vitest-environment node
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

// Kayıt defterinin sahtesi: hangi tarayıcının bu kullanıcıda açıldığını test belirler; gerçek reg.exe çalışmaz
const kayit = vi.hoisted(() => ({ var: new Set<string>(), komutlar: [] as string[][] }));

vi.mock('node:child_process', () => ({
  execFile: (_file: string, args: string[], _options: unknown, callback: (error: Error | null) => void) => {
    kayit.komutlar.push(args);
    callback(args[0] === 'query' && !kayit.var.has(args[1]) ? new Error('yok') : null);
  },
}));

import { registerWindowsNativeHost, writeWindowsLauncher } from '../../../desktop/src/nativeHost';

const klasorler: string[] = [];
const klasor = () => {
  const yol = mkdtempSync(path.join(os.tmpdir(), 'codeyzer-kopru-'));
  klasorler.push(yol);
  return yol;
};

afterEach(() => {
  klasorler.splice(0).forEach((yol) => rmSync(yol, { recursive: true, force: true }));
});

describe('Windows: Chrome köprüsünün kaydı', () => {
  it('başlatıcı yardımcıyı köprü kipinde bu profilin pipe adıyla çalıştırmalı; çıktıya hiçbir şey yazmamalı', async () => {
    const yer = klasor();
    const baslatici = await writeWindowsLauncher(yer, '\\\\.\\pipe\\codeyzer-pass-abc', 'C:\\Program Files\\Codeyzer Pass\\Codeyzer Pass Helper.exe');

    expect(path.basename(baslatici)).toBe('eklenti-koprusu.cmd');
    expect(readFileSync(baslatici, 'utf8').split('\r\n')).toEqual([
      '@echo off',
      'chcp 65001 >nul',
      'rem Codeyzer Pass: Chrome eklentisi koprusu. Uygulama her acilista yeniden yazar.',
      '"C:\\Program Files\\Codeyzer Pass\\Codeyzer Pass Helper.exe" kopru "\\\\.\\pipe\\codeyzer-pass-abc" %*',
      '',
    ]);
  });

  it('bildirim veri klasörüne yazılmalı; kayıt defterine sadece bu kullanıcıda açılmış tarayıcılar için', async () => {
    const yer = klasor();
    kayit.var = new Set(['HKCU\\Software\\Google\\Chrome', 'HKCU\\Software\\Microsoft\\Edge']);
    kayit.komutlar = [];

    const kayitli = await registerWindowsNativeHost(yer, 'C:\\veri\\eklenti-koprusu.cmd', ['chrome-extension://abc/']);

    const bildirim = path.join(yer, 'com.codeyzer.pass.json');
    expect(JSON.parse(readFileSync(bildirim, 'utf8'))).toMatchObject({
      name: 'com.codeyzer.pass',
      path: 'C:\\veri\\eklenti-koprusu.cmd',
      type: 'stdio',
      allowed_origins: ['chrome-extension://abc/'],
    });
    expect(kayitli).toEqual(['Google\\Chrome', 'Microsoft\\Edge']);
    expect(kayit.komutlar.filter((komut) => komut[0] === 'add')).toEqual([
      ['add', 'HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts\\com.codeyzer.pass', '/ve', '/t', 'REG_SZ', '/d', bildirim, '/f'],
      ['add', 'HKCU\\Software\\Microsoft\\Edge\\NativeMessagingHosts\\com.codeyzer.pass', '/ve', '/t', 'REG_SZ', '/d', bildirim, '/f'],
    ]);
  });

  it('Opera kuruluysa okuduğu Chrome ve Chromium anahtarlarına yazılmalı, o tarayıcılar hiç açılmamış olsa da', async () => {
    const yer = klasor();
    kayit.var = new Set(['HKCU\\Software\\Opera Software']);
    kayit.komutlar = [];

    const kayitli = await registerWindowsNativeHost(yer, 'C:\\veri\\eklenti-koprusu.cmd', ['chrome-extension://abc/']);

    expect(kayitli).toEqual(['Google\\Chrome', 'Chromium']);
    expect(kayit.komutlar.filter((komut) => komut[0] === 'add').map((komut) => komut[1])).toEqual([
      'HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts\\com.codeyzer.pass',
      'HKCU\\Software\\Chromium\\NativeMessagingHosts\\com.codeyzer.pass',
    ]);
  });
});
