// @vitest-environment node
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Kayıt defterinin sahtesi: hangi tarayıcının bu kullanıcıda açıldığını (anahtar var mı) ve köprünün kaydındaki değeri
// (varsayılan değer: bildirimin yolu) test belirler; gerçek reg.exe çalışmaz
const kayit = vi.hoisted(() => ({ var: new Set<string>(), degerler: new Map<string, string>(), komutlar: [] as string[][] }));

vi.mock('node:child_process', () => ({
  execFile: (_file: string, args: string[], _options: unknown, callback: (error: Error | null, stdout?: string) => void) => {
    kayit.komutlar.push(args);
    if (args[0] === 'query' && args.includes('/ve')) {
      const deger = kayit.degerler.get(args[1]);
      // reg.exe'nin çıktısı: değerin adı sistemin dilinde ("(Varsayılan)", "(Default)"), türü ve verisi
      callback(deger === undefined ? new Error('yok') : null, deger === undefined ? '' : `\r\n${args[1]}\r\n    (Varsayılan)    REG_SZ    ${deger}\r\n\r\n`);
      return;
    }
    if (args[0] === 'add') kayit.degerler.set(args[1], args[args.indexOf('/d') + 1]);
    callback(args[0] === 'query' && !kayit.var.has(args[1]) ? new Error('yok') : null, '');
  },
}));

import { registerNativeHost, registerWindowsNativeHost, singleFlight, writeWindowsLauncher } from '../../../desktop/src/nativeHost';

const klasorler: string[] = [];
const klasor = () => {
  const yol = mkdtempSync(path.join(os.tmpdir(), 'codeyzer-kopru-'));
  klasorler.push(yol);
  return yol;
};

// Ev klasörü geçici bir klasördür: kayıt tarayıcı klasörlerini yanlışlıkla evden okusa da gerçek tarayıcıların kaydına
// dokunulmaz (bu testin ilk hâli, tarayıcı listesini almayan sürümde bu Mac'in gerçek kayıtlarının üstüne yazmıştı)
beforeEach(() => {
  vi.spyOn(os, 'homedir').mockReturnValue(klasor());
});

afterEach(() => {
  vi.restoreAllMocks();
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
    kayit.degerler = new Map();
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
    kayit.degerler = new Map();
    kayit.komutlar = [];

    const kayitli = await registerWindowsNativeHost(yer, 'C:\\veri\\eklenti-koprusu.cmd', ['chrome-extension://abc/']);

    expect(kayitli).toEqual(['Google\\Chrome', 'Chromium']);
    expect(kayit.komutlar.filter((komut) => komut[0] === 'add').map((komut) => komut[1])).toEqual([
      'HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts\\com.codeyzer.pass',
      'HKCU\\Software\\Chromium\\NativeMessagingHosts\\com.codeyzer.pass',
    ]);
  });

  it('sonraki denemede kayıt değişmediyse kayıt defterine ve bildirime yazmamalı; sonradan kurulan tarayıcıya yazmalı', async () => {
    const yer = klasor();
    kayit.var = new Set(['HKCU\\Software\\Google\\Chrome']);
    kayit.degerler = new Map();
    kayit.komutlar = [];
    await registerWindowsNativeHost(yer, 'C:\\veri\\eklenti-koprusu.cmd', ['chrome-extension://abc/']);
    const bildirim = path.join(yer, 'com.codeyzer.pass.json');
    const eski = new Date(2020, 0, 1);
    utimesSync(bildirim, eski, eski);

    // Uygulama açıkken Edge kuruldu ve bir kez açıldı
    kayit.var.add('HKCU\\Software\\Microsoft\\Edge');
    kayit.komutlar = [];
    const kayitli = await registerWindowsNativeHost(yer, 'C:\\veri\\eklenti-koprusu.cmd', ['chrome-extension://abc/']);

    expect(kayitli).toEqual(['Microsoft\\Edge']);
    expect(kayit.komutlar.filter((komut) => komut[0] === 'add').map((komut) => komut[1])).toEqual([
      'HKCU\\Software\\Microsoft\\Edge\\NativeMessagingHosts\\com.codeyzer.pass',
    ]);
    expect(statSync(bildirim).mtime.getTime()).toBe(eski.getTime());
  });

  it('kayıt başka bir bildirimi gösteriyorsa düzeltmeli', async () => {
    const yer = klasor();
    kayit.var = new Set(['HKCU\\Software\\Google\\Chrome']);
    kayit.degerler = new Map([['HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts\\com.codeyzer.pass', 'C:\\eski\\com.codeyzer.pass.json']]);
    kayit.komutlar = [];

    const kayitli = await registerWindowsNativeHost(yer, 'C:\\veri\\eklenti-koprusu.cmd', ['chrome-extension://abc/']);

    expect(kayitli).toEqual(['Google\\Chrome']);
    expect(kayit.degerler.get('HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts\\com.codeyzer.pass')).toBe(path.join(yer, 'com.codeyzer.pass.json'));
  });
});

describe('macOS ve Linux: Chrome köprüsünün kaydı', () => {
  const kaynaklar = ['chrome-extension://abc/'];
  const bildirimi = (tarayici: string) => path.join(tarayici, 'NativeMessagingHosts', 'com.codeyzer.pass.json');

  it('kurulu olmayan tarayıcı için klasör açmamalı; tarayıcı sonradan kurulunca sonraki denemede yazmalı', async () => {
    const ev = klasor();
    const chrome = path.join(ev, 'google-chrome');
    const brave = path.join(ev, 'BraveSoftware', 'Brave-Browser');
    mkdirSync(brave, { recursive: true });

    expect(await registerNativeHost('/veri/eklenti-koprusu', kaynaklar, [chrome, brave])).toEqual([bildirimi(brave)]);
    expect(existsSync(chrome)).toBe(false);

    // Uygulama açıkken Chrome kuruldu ve bir kez açıldı (Fedora 45, Aralık 2026)
    mkdirSync(chrome);
    expect(await registerNativeHost('/veri/eklenti-koprusu', kaynaklar, [chrome, brave])).toEqual([bildirimi(chrome)]);
    expect(JSON.parse(readFileSync(bildirimi(chrome), 'utf8'))).toMatchObject({ name: 'com.codeyzer.pass', path: '/veri/eklenti-koprusu', allowed_origins: kaynaklar });
  });

  it('değişmeyen bildirimi yeniden yazmamalı; başlatıcının yolu değişince yazmalı', async () => {
    const ev = klasor();
    const chrome = path.join(ev, 'google-chrome');
    mkdirSync(chrome);
    await registerNativeHost('/veri/eklenti-koprusu', kaynaklar, [chrome]);
    const eski = new Date(2020, 0, 1);
    utimesSync(bildirimi(chrome), eski, eski);

    expect(await registerNativeHost('/veri/eklenti-koprusu', kaynaklar, [chrome])).toEqual([]);
    expect(statSync(bildirimi(chrome)).mtime.getTime()).toBe(eski.getTime());

    expect(await registerNativeHost('/yeni/eklenti-koprusu', kaynaklar, [chrome])).toEqual([bildirimi(chrome)]);
    expect(JSON.parse(readFileSync(bildirimi(chrome), 'utf8')).path).toBe('/yeni/eklenti-koprusu');
  });

  it('elle bozulan bildirimi düzeltmeli', async () => {
    const ev = klasor();
    const chrome = path.join(ev, 'google-chrome');
    mkdirSync(path.join(chrome, 'NativeMessagingHosts'), { recursive: true });
    writeFileSync(bildirimi(chrome), '{');

    expect(await registerNativeHost('/veri/eklenti-koprusu', kaynaklar, [chrome])).toEqual([bildirimi(chrome)]);
    expect(JSON.parse(readFileSync(bildirimi(chrome), 'utf8')).path).toBe('/veri/eklenti-koprusu');
  });
});

describe('Kaydın yenilenmesi', () => {
  it('süren deneme bitmeden gelen çağrılar yeni deneme başlatmamalı; bitince yeniden denenebilmeli', async () => {
    let bitir = () => {};
    const is = vi.fn(() => new Promise<void>((resolve) => (bitir = resolve)));
    const yenile = singleFlight(is);

    const ilk = yenile();
    const ikinci = yenile();
    expect(is).toHaveBeenCalledTimes(1);
    bitir();
    await Promise.all([ilk, ikinci]);

    void yenile();
    expect(is).toHaveBeenCalledTimes(2);
    bitir();
  });

  it('hata yenilemeyi durdurmamalı', async () => {
    const is = vi.fn().mockRejectedValueOnce(new Error('disk')).mockResolvedValue(undefined);
    const yenile = singleFlight(is, () => {});

    await expect(yenile()).resolves.toBeUndefined();
    await yenile();
    expect(is).toHaveBeenCalledTimes(2);
  });
});
