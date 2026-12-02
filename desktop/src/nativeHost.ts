import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NATIVE_HOST_NAME } from '../../src/services/desktopLink/protocol';

/**
 * Chrome'un köprü programını bulabilmesi için kayıt. Uygulama her açılışta yeniden yazar; böylece
 * uygulama taşınsa veya güncellense de kayıt güncel kalır.
 * - Başlatıcı betik: köprü programını (apple/Sources/codeyzer-pass-host/main.swift) bu profilin soket yoluyla çalıştırır.
 * - Tarayıcı kaydı: Chromium tabanlı tarayıcıların kullanıcı başına NativeMessagingHosts klasörüne yazılır; Windows'ta
 *   kayıt defterine (registerWindowsNativeHost).
 */
export async function writeLauncher(dir: string, socketPath: string, hostBinary: string): Promise<string> {
  const launcher = path.join(dir, 'eklenti-koprusu');
  const quote = (value: string) => `'${value.replace(/'/g, `'\\''`)}'`;
  const script = [
    '#!/bin/sh',
    '# Codeyzer Pass: Chrome eklentisi köprüsü. Uygulama her açılışta yeniden yazar.',
    `exec ${quote(hostBinary)} ${quote(socketPath)} "$@"`,
    '',
  ].join('\n');
  await fs.writeFile(launcher, script, { mode: 0o700 });
  await fs.chmod(launcher, 0o700);
  return launcher;
}

/**
 * Windows: Chrome köprüyü cmd.exe ile çalıştırır, başlatıcı .cmd olur: yardımcı programı (desktop/windows) köprü kipinde bu
 * profilin pipe adıyla çalıştırır; Chrome kökeni ve --parent-window'u ekler. Çıktıya hiçbir şey yazılmamalı (Chrome'un
 * mesaj kanalıdır): chcp'nin iletisi atılır, kod sayfası UTF-8 (yollarda Türkçe harf olabilir).
 */
export async function writeWindowsLauncher(dir: string, pipe: string, helper: string): Promise<string> {
  const launcher = path.join(dir, 'eklenti-koprusu.cmd');
  const script = [
    '@echo off',
    'chcp 65001 >nul',
    'rem Codeyzer Pass: Chrome eklentisi koprusu. Uygulama her acilista yeniden yazar.',
    `"${helper}" kopru "${pipe}" %*`,
    '',
  ].join('\r\n');
  await fs.writeFile(launcher, script);
  return launcher;
}

function hostManifest(launcher: string, allowedOrigins: readonly string[]): string {
  return JSON.stringify(
    { name: NATIVE_HOST_NAME, description: 'Codeyzer Pass masaüstü köprüsü', path: launcher, type: 'stdio', allowed_origins: allowedOrigins },
    null,
    2
  );
}

/** Kurulu tarayıcılara kayıt yazar; kurulu olmayan tarayıcı için klasör açılmaz. */
export async function registerNativeHost(launcher: string, allowedOrigins: readonly string[]): Promise<string[]> {
  const manifest = hostManifest(launcher, allowedOrigins);
  const written: string[] = [];
  for (const browserDir of browserDirs()) {
    try {
      await fs.access(browserDir);
    } catch {
      continue;
    }
    const hostDir = path.join(browserDir, 'NativeMessagingHosts');
    await fs.mkdir(hostDir, { recursive: true });
    const file = path.join(hostDir, `${NATIVE_HOST_NAME}.json`);
    await fs.writeFile(file, manifest);
    written.push(file);
  }
  return written;
}

/**
 * Chromium tabanlı tarayıcıların kullanıcı veri klasörleri (macOS, Linux); Windows'ta kayıt defteri. Opera'nınki Mac'te
 * paket kimliğidir (`com.operasoftware.Opera`; kaydı orada okur, Opera 139'da denendi), Linux'ta `opera`.
 */
function browserDirs(): string[] {
  const home = os.homedir();
  if (process.platform === 'darwin') {
    const support = path.join(home, 'Library', 'Application Support');
    return ['Google/Chrome', 'Chromium', 'BraveSoftware/Brave-Browser', 'Microsoft Edge', 'com.operasoftware.Opera'].map((dir) =>
      path.join(support, dir),
    );
  }
  if (process.platform === 'linux') {
    const config = path.join(home, '.config');
    return ['google-chrome', 'chromium', 'BraveSoftware/Brave-Browser', 'microsoft-edge', 'opera'].map((dir) => path.join(config, dir));
  }
  return [];
}

/** Kayıt defterinde tarayıcıların kullanıcı anahtarları (HKCU\Software\…). */
const WINDOWS_BROWSERS = ['Google\\Chrome', 'Chromium', 'BraveSoftware\\Brave-Browser', 'Microsoft\\Edge'];
/**
 * Opera Windows'ta kendi anahtarına bakmaz, Chrome'un ve Chromium'un anahtarlarını okur (programında ikisi geçer; Opera
 * 139'da ikisi de kayıtlıyken denendi). Opera kuruluysa ikisine de yazılır, Chrome ya da Chromium hiç açılmamış olsa da.
 */
const WINDOWS_OPERA = 'Opera Software';
const WINDOWS_OPERA_READS = ['Google\\Chrome', 'Chromium'];

function reg(args: string[]): Promise<boolean> {
  return new Promise((resolve) => execFile('reg.exe', args, { windowsHide: true }, (error) => resolve(!error)));
}

/**
 * Windows: bildirim uygulamanın veri klasörüne yazılır, Chromium tabanlı tarayıcılar onu kayıt defterinden bulur
 * (HKCU\Software\<tarayıcı>\NativeMessagingHosts\com.codeyzer.pass, varsayılan değer bildirimin yolu). Bu kullanıcıda hiç
 * açılmamış tarayıcıya kayıt yazılmaz; Opera'nın okuduğu Chrome ve Chromium anahtarları istisnadır.
 */
export async function registerWindowsNativeHost(dir: string, launcher: string, allowedOrigins: readonly string[]): Promise<string[]> {
  const file = path.join(dir, `${NATIVE_HOST_NAME}.json`);
  await fs.writeFile(file, hostManifest(launcher, allowedOrigins));
  const registered: string[] = [];
  const opera = await reg(['query', `HKCU\\Software\\${WINDOWS_OPERA}`]);
  for (const browser of WINDOWS_BROWSERS) {
    const root = `HKCU\\Software\\${browser}`;
    const forOpera = opera && WINDOWS_OPERA_READS.includes(browser);
    if (!forOpera && !(await reg(['query', root]))) continue;
    if (await reg(['add', `${root}\\NativeMessagingHosts\\${NATIVE_HOST_NAME}`, '/ve', '/t', 'REG_SZ', '/d', file, '/f'])) registered.push(browser);
  }
  return registered;
}
