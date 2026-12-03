import { spawn, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

/**
 * Uygulamayı yeniden açmak, no_new_privs olmadan (MASAUSTU_LINUX.md 7.10). Electron'un app.relaunch()'ı Linux'ta yeni süreci
 * Chromium'un başlatıcısıyla açar ve ona PR_SET_NO_NEW_PRIVS koyar (3 Aralık 2026, Electron 45, Ubuntu'da denendi: ilk süreç
 * 0, yeniden açılan 1). Bu bayrakla setuid pkexec yetki alamaz ("pkexec must be setuid root"): güncellemeden sonra kendiliğinden
 * açılan uygulamada kasanın anahtarı açılmıyordu (Ubuntu ve Fedora, 4.0.0'dan 4.0.1'e). Bayrak süreçten kaldırılamaz ve
 * çocuklarına geçer: uygulama ancak bayraksız bir süreçten yeniden açılarak kurtulur.
 */

/** Kendini bayraksız yeniden açan sürecin işareti: o da bayraklıysa bir daha denenmez (döngü olmaz). */
export const RELAUNCH_MARKER = 'CZ_YETKI_YENIDEN';

/** /proc/self/status'ta no_new_privs açık mı. */
export function hasNoNewPrivs(status: string): boolean {
  return /^NoNewPrivs:\s*1\s*$/m.test(status);
}

/** Eski süreç çıkınca komutu başlatan kabuk: tek örnek kilidi eski süreç kapanmadan alınamazdı. */
export function waitThenExec(pid: number, command: readonly string[]): string[] {
  return ['/bin/sh', '-c', 'while kill -0 "$1" 2>/dev/null; do sleep 0.2; done; shift; exec "$@"', 'codeyzer-pass-yeniden', String(pid), ...command];
}

/**
 * systemd-run'ın argümanları: kabuğu kullanıcı yöneticisi (bayraksız) geçici hizmet olarak başlatır. Ortamın gerisi (dil,
 * masaüstü) yöneticinin kendi ortamındandır (masaüstü oturum açılırken oraya aktarır); pencere ve D-Bus değişkenleri bu
 * süreçten verilir.
 */
export function systemdRunArgs(pid: number, command: readonly string[], env: NodeJS.ProcessEnv): string[] {
  const session = ['DISPLAY', 'WAYLAND_DISPLAY', 'XAUTHORITY', 'DBUS_SESSION_BUS_ADDRESS', 'XDG_RUNTIME_DIR'];
  return [
    '--user',
    '--collect',
    '--quiet',
    ...session.flatMap((name) => (env[name] ? [`--setenv=${name}=${env[name]}`] : [])),
    `--setenv=${RELAUNCH_MARKER}=1`,
    '--',
    ...waitThenExec(pid, command),
  ];
}

function noNewPrivs(): boolean {
  try {
    return hasNoNewPrivs(readFileSync('/proc/self/status', 'utf8'));
  } catch {
    return false;
  }
}

/** Bu uygulamanın komutu: aynı program, aynı argümanlar. */
function ownCommand(): string[] {
  return [process.execPath, ...process.argv.slice(1)];
}

/**
 * Açılışta: uygulama no_new_privs ile açıldıysa (4.0.1'in güncelleyicisi app.relaunch() ile böyle açıyordu) kendini systemd'nin
 * kullanıcı yöneticisi üzerinden bayraksız yeniden açar; true dönerse bu süreç hemen çıkmalı. Yeniden açılan da bayraklıysa
 * ya da systemd-run yoksa false: kilit açılırken pkexec'in hatası sebebiyle söylenir (polkit.ts).
 */
export function relaunchWithoutNoNewPrivs(): boolean {
  const retried = process.env[RELAUNCH_MARKER] === '1';
  // İşaret sonraki açılışlara (güncellemeden sonraki yeniden açılış) geçmesin
  delete process.env[RELAUNCH_MARKER];
  if (retried || !noNewPrivs()) return false;
  const result = spawnSync('systemd-run', systemdRunArgs(process.pid, ownCommand(), process.env), { stdio: 'ignore', timeout: 10_000 });
  return result.status === 0;
}

/**
 * Uygulama kapanınca yeniden açılır (güncellemenin "Yeniden başlat"ı). Linux'ta Electron'un app.relaunch()'ı (`electronRelaunch`)
 * yerine: bayraksız süreç kabuğu kendisi başlatır, bayraklıysa systemd-run'a bırakır. Öteki sistemlerde Electron'unki.
 */
export function relaunchAfterQuit(electronRelaunch: () => void): void {
  if (process.platform !== 'linux') {
    electronRelaunch();
    return;
  }
  if (noNewPrivs()) {
    const result = spawnSync('systemd-run', systemdRunArgs(process.pid, ownCommand(), process.env), { stdio: 'ignore', timeout: 10_000 });
    if (result.status === 0) return;
  }
  const [shell, ...args] = waitThenExec(process.pid, ownCommand());
  spawn(shell, args, { detached: true, stdio: 'ignore' }).unref();
}
