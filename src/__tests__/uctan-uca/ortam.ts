import { execFileSync, spawn } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { sleep } from '../tarayici/chromium';
import { ROOT } from '../tarayici/eklentiKlasoru';

/** Uçtan uca testin ortak parçaları: boş port, deneme sitesi, eklenti köprüsünün kaydı, çıktı klasörü. */

/** Eklentinin kimliği (manifestteki açık anahtardan; CHROME_EKLENTISI.md 6.5). */
export const EXTENSION_ID = 'afilhpmoecigmkpafckepgbclnbfbihd';

/** Çıktılar (ekran görüntüleri): UCTAN_UCA_CIKTI ya da calisma/uctan-uca (git dışı). */
export const OUTPUT = process.env.UCTAN_UCA_CIKTI ?? path.join(ROOT, 'calisma', 'uctan-uca');

export function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as net.AddressInfo;
      server.close(() => resolve(port));
    });
  });
}

export async function waitFor<T>(check: () => Promise<T | undefined | null | false> | T | undefined | null | false, what: string, timeoutMs = 20_000): Promise<T> {
  const started = Date.now();
  let last: unknown;
  while (Date.now() - started < timeoutMs) {
    try {
      const value = await check();
      if (value) return value as T;
    } catch (error) {
      last = error;
    }
    await sleep(150);
  }
  throw new Error(`Beklenen olmadı (${Math.round(timeoutMs / 1000)} sn): ${what}${last instanceof Error ? ` — ${last.message.split('\n')[0]}` : ''}`);
}

/** Deneme sitesi (deneme-sitesi/sunucu.mjs) boş bir portta: http://deneme.localhost:<port> ve ayrı site sayılan baska.localhost. */
export async function startTestSite() {
  const port = await freePort();
  const child = spawn(process.execPath, [path.join(ROOT, 'deneme-sitesi', 'sunucu.mjs')], { env: { ...process.env, PORT: String(port) }, stdio: 'ignore' });
  // Sunucu 127.0.0.1'i deneme.localhost'a yönlendirir; *.localhost'u Chrome her sistemde çözer, Node Windows'ta çözmez: izlenmez
  await waitFor(() => fetch(`http://127.0.0.1:${port}/`, { redirect: 'manual' }).then((response) => response.status < 500), 'deneme sitesi');
  return {
    url: `http://deneme.localhost:${port}`,
    other: `http://baska.localhost:${port}`,
    stop: async () => {
      child.kill();
      await sleep(200);
    },
  };
}

/**
 * Test eklentisinin köprü adı. Gerçek ad (com.codeyzer.pass) kullanılmaz: Windows'ta Chrome for Testing köprü kaydını
 * Chrome'un ve Chromium'un anahtarlarından okur (Kasım 2026'da denendi), orada kurulu uygulamanın kaydı durur; test eklentisi
 * gerçek adla kullanıcının kurulu uygulamasına bağlanırdı.
 */
export const TEST_HOST_NAME = 'com.codeyzer.pass.uctanuca';
const REAL_HOST_LITERAL = /(["'`])com\.codeyzer\.pass\1/g;

/**
 * Test eklentisi: dist/'in geçici bir kopyası, köprü adı (protocol.ts › NATIVE_HOST_NAME) test adıyla değişmiş. Yama
 * tutmazsa (derleme değişti, gerçek ad hâlâ duruyor) test durur: hiçbir koşulda gerçek köprüye bağlanılmaz.
 */
export function prepareTestExtension(): { dir: string; cleanup(): void } {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'codeyzer-uctan-uca-eklenti-'));
  cpSync(path.join(ROOT, 'dist'), dir, { recursive: true });
  const scripts = readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.js'));
  let replaced = 0;
  for (const file of scripts) {
    const full = path.join(dir, file);
    const text = readFileSync(full, 'utf8');
    const patched = text.replace(REAL_HOST_LITERAL, (_whole, quote: string) => {
      replaced++;
      return `${quote}${TEST_HOST_NAME}${quote}`;
    });
    if (patched !== text) writeFileSync(full, patched);
  }
  const left = scripts.filter((file) => new RegExp(REAL_HOST_LITERAL.source).test(readFileSync(path.join(dir, file), 'utf8')));
  if (replaced === 0 || left.length > 0) {
    rmSync(dir, { recursive: true, force: true });
    throw new Error(`Test eklentisinin köprü adı değiştirilemedi (değişen ${replaced}, gerçek ad kalan: ${left.join(', ') || 'yok'})`);
  }
  return { dir, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

/**
 * Test köprüsünün kaydı: Chrome bu adı isteyen eklenti için masaüstünün test profilindeki başlatıcıyı çalıştırır. macOS
 * ve Linux'ta tarayıcının geçici profiline (<profil>/NativeMessagingHosts), Windows'ta kayıt defterine (Chrome for Testing
 * Chrome'un anahtarını okur) yalnız test adıyla; dönen işlev kaydı siler. Kullanıcının Chrome'una ve gerçek kayda dokunmaz.
 * Gerçek bir tarayıcıyla denerken (CHROME_PATH; örneğin imzalı Brave'le başlatma kısıtı, inceleme bulgusu H20) markalı
 * tarayıcı kaydı geçici profilde aramayabilir: macOS'ta Brave geçici profille Chrome'un klasörüne bakar
 * (~/Library/Application Support/Google/Chrome/NativeMessagingHosts; Kasım 2026, Brave 1.100). O klasör
 * UCTAN_UCA_KOPRU_KLASORU ile verilir; kayıt orada da yalnız test adıyla durur, test bitince silinir.
 */
export function registerBridge(profile: string, launcher: string): () => void {
  const manifest = JSON.stringify({
    name: TEST_HOST_NAME,
    description: 'Codeyzer Pass uçtan uca test köprüsü',
    path: launcher,
    type: 'stdio',
    allowed_origins: [`chrome-extension://${EXTENSION_ID}/`],
  });
  if (process.platform === 'win32') {
    const file = path.join(profile, `${TEST_HOST_NAME}.json`);
    writeFileSync(file, manifest);
    const key = `HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts\\${TEST_HOST_NAME}`;
    execFileSync('reg', ['add', key, '/ve', '/t', 'REG_SZ', '/d', file, '/f'], { stdio: 'ignore' });
    return () => execFileSync('reg', ['delete', key, '/f'], { stdio: 'ignore' });
  }
  const hosts = path.join(profile, 'NativeMessagingHosts');
  mkdirSync(hosts, { recursive: true });
  writeFileSync(path.join(hosts, `${TEST_HOST_NAME}.json`), manifest);
  const browserHosts = process.env.UCTAN_UCA_KOPRU_KLASORU;
  if (!browserHosts) return () => undefined;
  const file = path.join(browserHosts, `${TEST_HOST_NAME}.json`);
  writeFileSync(file, manifest);
  return () => rmSync(file, { force: true });
}

/**
 * Test tarayıcısının sisteme göre ek bayrakları. Ubuntu 23.10 ve sonrası ayrıcalıksız kullanıcı ad alanlarını AppArmor'la
 * kısıtlar (kernel.apparmor_restrict_unprivileged_userns = 1); indirilen Chrome for Testing'in AppArmor profili olmadığından
 * korumalı alanı (sandbox) kurulamaz ve tarayıcı açılmaz. Test tarayıcısı geçici profille yalnız yerel deneme sitesini açar:
 * kısıt varsa korumalı alan kapatılır. Kullanıcının Chrome'u bundan etkilenmez.
 */
export function browserArgs(): string[] {
  if (process.platform !== 'linux') return [];
  try {
    return readFileSync('/proc/sys/kernel/apparmor_restrict_unprivileged_userns', 'utf8').trim() === '1' ? ['--no-sandbox'] : [];
  } catch {
    return [];
  }
}

/** Ekran görüntüsünü çıktı klasörüne yazar; yolunu döner. */
export function saveShot(name: string, png: Buffer): string {
  if (png.length === 0) return '';
  mkdirSync(OUTPUT, { recursive: true });
  const file = path.join(OUTPUT, `${name}.png`);
  writeFileSync(file, png);
  return file;
}
