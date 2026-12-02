// @vitest-environment node
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { addUndumpable, UNDUMPABLE_LIBRARY } from '../../../desktop/linux/linux-paket.mjs';

/**
 * Linux'ta uygulamanın süreçleri dökülemez (MASAUSTU_LINUX.md 7.10): kütüphane (desktop/linux/dokulemez.c) Electron
 * programının bağımlılıklarına eklenir, kurucusu PR_SET_DUMPABLE 0 yapar. Kararı ana süreç verir: programın yanındaki
 * chrome-sandbox root'un setuid programıysa ve setuid çalışabiliyorsa (dökülemez ana süreç kullanıcı ad alanı kuramaz,
 * Chromium setuid korumalı alana geçer; o da yoksa uygulama açılmazdı). Chromium'un süreçleri (--type=) kararı ortamdan
 * alır. Paket chrome-sandbox'ı her sistemde setuid root kurar ve /opt'taki klasörün adında boşluk olmaz: Chromium korumalı
 * alanın yolunu boşluktan böler ("/opt/Codeyzer Pass" çalışmadı).
 *
 * Kütüphanenin denemesi yalnız Linux'ta ve C derleyicisiyle: root'suz setuid root dosya kurulamadığı için kütüphane
 * testte chrome-sandbox'ın sahibi olarak testin kullanıcısını bekleyecek şekilde derlenir (KORUMALI_ALAN_SAHIBI).
 * Gerçek uygulamayla ölçüm 7.10'da.
 */
const ROOT = path.join(__dirname, '..', '..', '..');
const read = (file: string) => readFileSync(path.join(ROOT, file), 'utf8');
const desktopPackage = JSON.parse(read('desktop/package.json'));
const build = desktopPackage.build;

const LINUX = process.platform === 'linux' && spawnSync('cc', ['--version']).status === 0;
const DECISION = 'CODEYZER_PASS_DOKULEMEZ';

/** Uygulamanın yerine: ana sürecin kararını (ortam değişkeni) yazıp bekleyen program. */
const PROGRAM = `#include <stdio.h>
#include <stdlib.h>
#include <unistd.h>
int main(void) {
  const char *k = getenv("${DECISION}");
  printf("%s\\n", k ? k : "-");
  fflush(stdout);
  pause();
  return 0;
}
`;

describe.skipIf(!LINUX)('kütüphane gerçek süreçte', () => {
  let dir: string;
  let library: string;
  let program: string;
  const children: ChildProcess[] = [];
  const compile = (args: string[]) => {
    const compiled = spawnSync('cc', ['-std=c11', '-O2', '-Wall', '-Wextra', '-Werror', ...args], { encoding: 'utf8' });
    expect(compiled.stderr).toBe('');
    expect(compiled.status).toBe(0);
  };

  beforeAll(() => {
    // /tmp çoğu dağıtımda nosuid bağlıdır (kütüphane orada koruma açmaz): klasör masaüstünün derleme klasöründe
    mkdirSync(path.join(ROOT, 'desktop', 'out'), { recursive: true });
    dir = mkdtempSync(path.join(ROOT, 'desktop', 'out', 'dokulemez-deneme-'));
    library = path.join(dir, UNDUMPABLE_LIBRARY);
    compile(['-fPIC', '-shared', `-DKORUMALI_ALAN_SAHIBI=${process.getuid!()}`, '-o', library, path.join(ROOT, 'desktop/linux/dokulemez.c')]);
    // Sistemin sleep'i başka adla çalışmayabilir (uutils tek programdır): kendi programımız
    const source = path.join(dir, 'uygulama.c');
    writeFileSync(source, PROGRAM);
    program = path.join(dir, 'uygulama');
    compile(['-o', program, source]);
  });

  afterEach(() => {
    for (const child of children.splice(0)) child.kill('SIGKILL');
  });

  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  interface Start {
    /** chrome-sandbox'ın izni; null: yok */
    sandbox: number | null;
    args?: string[];
    /** Programı başlatan (setpriv) */
    wrapper?: string[];
    /** Ortamda gelen karar */
    decision?: string;
    parent?: string;
  }

  /**
   * Klasöre programın kopyası ve istenirse chrome-sandbox konur; program kütüphaneyle (LD_PRELOAD, pakette bağımlılık)
   * başlar. Döner: süreç ve programın gördüğü karar.
   */
  async function start(name: string, { sandbox, args = [], wrapper = [], decision, parent = dir }: Start): Promise<{ pid: number; decision: string }> {
    const appDir = mkdtempSync(path.join(parent, `${name.replace(/\W+/g, '-')}-`));
    const copy = path.join(appDir, 'uygulama');
    copyFileSync(program, copy);
    chmodSync(copy, 0o755);
    if (sandbox !== null) {
      const file = path.join(appDir, 'chrome-sandbox');
      writeFileSync(file, '');
      chmodSync(file, sandbox);
    }
    const env: NodeJS.ProcessEnv = { ...process.env, LD_PRELOAD: library };
    delete env[DECISION];
    if (decision !== undefined) env[DECISION] = decision;
    const command = [...wrapper, copy, ...args];
    const child = spawn(command[0], command.slice(1), { env, stdio: ['ignore', 'pipe', 'ignore'] });
    children.push(child);
    // Program kararı yazınca kurucu çoktan çalışmıştır
    const seen = await new Promise<string>((resolve, reject) => {
      let output = '';
      child.stdout!.on('data', (chunk: Buffer) => {
        output += chunk.toString();
        if (output.includes('\n')) resolve(output.trim());
      });
      child.on('exit', () => reject(new Error('program başlamadı')));
    });
    return { pid: child.pid!, decision: seen };
  }

  const owner = (pid: number) => statSync(`/proc/${pid}/mem`).uid;
  const uid = () => process.getuid!();
  const setpriv = existsSync('/usr/bin/setpriv') ? ['/usr/bin/setpriv', '--no-new-privs'] : null;

  it("ana süreç: chrome-sandbox setuid ise dökülemez (/proc dosyaları root'un, belleği açılamaz), kararı ortama yazar", async () => {
    const { pid, decision } = await start('korunan', { sandbox: 0o4755 });
    expect(owner(pid)).toBe(0);
    expect(() => openSync(`/proc/${pid}/mem`, 'r')).toThrow(/EACCES|EPERM/);
    expect(() => readFileSync(`/proc/${pid}/environ`)).toThrow(/EACCES|EPERM/);
    expect(decision).toBe('1');
  });

  it.each([
    ['chrome-sandbox yok', null],
    ['chrome-sandbox setuid değil', 0o755],
    ['chrome-sandbox başkalarına çalıştırılamaz', 0o4750],
  ])('ana süreç, %s: korumasız açılır (Chromium setuid korumalı alanı kullanamazdı); dışarıdan gelen karar silinir', async (name, sandbox) => {
    const { pid, decision } = await start(name, { sandbox, decision: '1' });
    expect(owner(pid)).toBe(uid());
    expect(decision).toBe('-');
  });

  it.skipIf(!setpriv)('ana süreç no_new_privs açıkken korumasız (setuid yetki vermez)', async () => {
    const { pid, decision } = await start('yeni-yetki-yok', { sandbox: 0o4755, wrapper: setpriv! });
    expect(owner(pid)).toBe(uid());
    expect(decision).toBe('-');
  });

  it("Chromium'un süreci (--type=) ana sürecin kararına uyar: Chromium onu no_new_privs'le başlatsa da korunur", async () => {
    const { pid } = await start('gpu', { sandbox: 0o4755, args: ['--type=gpu-process'], wrapper: setpriv ?? [], decision: '1' });
    expect(owner(pid)).toBe(0);
  });

  it("Chromium'un süreci ana süreç korumasızsa korumasız kalır (ad alanlı korumalı alanın zygote'u bozulmasın)", async () => {
    const { pid } = await start('zygote', { sandbox: 0o4755, args: ['--type=zygote'] });
    expect(owner(pid)).toBe(uid());
  });

  const tmpNosuid = LINUX && /(^|,)nosuid(,|$)/.test(spawnSync('findmnt', ['-n', '-o', 'OPTIONS', '-T', tmpdir()], { encoding: 'utf8' }).stdout ?? '');
  it.skipIf(!tmpNosuid)('ana süreç nosuid bağlı diskte korumasız (setuid yetki vermez)', async () => {
    const parent = mkdtempSync(path.join(tmpdir(), 'dokulemez-'));
    try {
      const { pid, decision } = await start('nosuid', { sandbox: 0o4755, parent });
      expect(owner(pid)).toBe(uid());
      expect(decision).toBe('-');
    } finally {
      rmSync(parent, { recursive: true, force: true });
    }
  });
});

describe('paket', () => {
  it('kütüphane programın yanına konur ve bağımlılıklarına eklenir; eklenemezse derleme durur', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'dokulemez-paket-'));
    try {
      const source = path.join(dir, 'kaynak.so');
      writeFileSync(source, 'kutuphane');
      const appOutDir = path.join(dir, 'uygulama');
      mkdirSync(appOutDir);
      const calls: string[][] = [];
      const run = (program: string, args: string[]) => {
        calls.push([program, ...args]);
        return args[0] === '--print-needed' ? `${UNDUMPABLE_LIBRARY}\nlibffmpeg.so\nlibc.so.6\n` : '';
      };
      await addUndumpable(appOutDir, 'codeyzer-pass', { source, run });
      const program = path.join(appOutDir, 'codeyzer-pass');
      expect(calls).toEqual([
        ['patchelf', '--add-needed', UNDUMPABLE_LIBRARY, program],
        ['patchelf', '--print-needed', program],
      ]);
      expect(readFileSync(path.join(appOutDir, UNDUMPABLE_LIBRARY), 'utf8')).toBe('kutuphane');
      expect(statSync(path.join(appOutDir, UNDUMPABLE_LIBRARY)).mode & 0o777).toBe(0o644);

      await expect(addUndumpable(appOutDir, 'codeyzer-pass', { source, run: () => 'libffmpeg.so\n' })).rejects.toThrow(/eklenemedi/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('chrome-sandbox her sistemde setuid root kurulur (electron-builder yalnız ad alanı yoksa yapardı)', () => {
    expect(build.deb.afterInstall).toBe('linux/after-install.tpl');
    expect(build.rpm.afterInstall).toBe('linux/after-install.tpl');
    const script = read('desktop/linux/after-install.tpl');
    expect(script).toContain("chmod 4755 '/opt/${sanitizedProductName}/chrome-sandbox'");
    expect(script).not.toContain('0755');
    expect(script).not.toContain('unshare');
    // Paket izni kendisi de taşır (rpm -V temiz): paket adımı chrome-sandbox'ı 4755 yapar
    expect(read('desktop/linux/linux-paket.mjs')).toContain("chmod(path.join(context.appOutDir, 'chrome-sandbox'), 0o4755)");
  });

  it('eski klasörün (/opt/Codeyzer Pass) /usr/bin kaydı güncellemede silinir: bağlantı silinen programı göstermesin', () => {
    const script = read('desktop/linux/after-install.tpl');
    const remove = script.indexOf("update-alternatives --remove '${executable}' '/opt/Codeyzer Pass/${executable}'");
    expect(remove).toBeGreaterThan(0);
    expect(remove).toBeLessThan(script.indexOf("update-alternatives --install '/usr/bin/${executable}'"));
  });

  it("/opt'taki klasörün adında boşluk yok, menüdeki ad yine Codeyzer Pass", () => {
    expect(desktopPackage.scripts['paket:linux']).toMatch(/electron-builder --linux .* -c\.productName=codeyzer-pass$/);
    expect(build.linux.desktop.entry.Name).toBe('Codeyzer Pass');
    expect(build.rpm.fpm).toContain('/opt/codeyzer-pass');
    expect(build.rpm.fpm).not.toContain('/opt/Codeyzer Pass');
    // Veri klasörü ve anahtarlıktaki ad ürün adından (uygulamanın package.json'ı): değişmez (updateIdentity.test.ts)
    expect(build.productName).toBe('Codeyzer Pass');
  });

  it('kütüphane paketteki derlemede derlenir, geliştirme çalıştırmasında değil', () => {
    const script = read('desktop/derleme/build.mjs');
    expect(script).toContain("path.join(desktop, 'linux', 'dokulemez.c')");
    expect(script).toContain("'libcodeyzer-dokulemez.so'");
    expect(read('desktop/linux/dokulemez.c')).toContain('prctl(PR_SET_DUMPABLE, 0, 0, 0, 0)');
  });
});
