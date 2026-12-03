// @vitest-environment node
import { spawn } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { hasNoNewPrivs, RELAUNCH_MARKER, systemdRunArgs, waitThenExec } from '../../../desktop/src/linux/noNewPrivs';

/**
 * Linux'ta uygulamayı no_new_privs olmadan yeniden açmak (MASAUSTU_LINUX.md 7.10): Electron'un app.relaunch()'ı yeni sürece
 * bayrağı koyuyordu, pkexec yetki alamadığı için güncellemeden sonra kilit açılmıyordu (3 Aralık 2026).
 */
const posix = process.platform !== 'win32';

/** Komutu çalıştırır; çıktısı ve süresi. */
function run(command: string[]): Promise<{ output: string; ms: number }> {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const child = spawn(command[0], command.slice(1));
    let output = '';
    child.stdout.on('data', (chunk: Buffer) => (output += chunk.toString('utf8')));
    child.once('error', reject);
    child.once('close', () => resolve({ output: output.trim(), ms: Date.now() - started }));
  });
}

describe('no_new_privs', () => {
  it("/proc/self/status'tan okunur", () => {
    expect(hasNoNewPrivs('Name:\tcodeyzer-pass\nNoNewPrivs:\t1\nSeccomp:\t0\n')).toBe(true);
    expect(hasNoNewPrivs('Name:\tcodeyzer-pass\nNoNewPrivs:\t0\nSeccomp:\t0\n')).toBe(false);
    expect(hasNoNewPrivs('Name:\tcodeyzer-pass\n')).toBe(false);
  });

  it('systemd-run: kullanıcı yöneticisinin geçici hizmeti, pencere ve D-Bus değişkenleri ve işaretle; gerisi verilmez', () => {
    const env = { DISPLAY: ':0', WAYLAND_DISPLAY: 'wayland-0', DBUS_SESSION_BUS_ADDRESS: 'unix:path=/run/user/1000/bus', HOME: '/home/a', SECRET: 'x' };
    const args = systemdRunArgs(42, ['/opt/codeyzer-pass/codeyzer-pass', '--gizli'], env);
    expect(args.slice(0, 3)).toEqual(['--user', '--collect', '--quiet']);
    expect(args).toContain('--setenv=DISPLAY=:0');
    expect(args).toContain('--setenv=WAYLAND_DISPLAY=wayland-0');
    expect(args).toContain(`--setenv=${RELAUNCH_MARKER}=1`);
    expect(args.some((arg) => arg.includes('HOME') || arg.includes('SECRET'))).toBe(false);
    expect(args.slice(args.indexOf('--') + 1)).toEqual(waitThenExec(42, ['/opt/codeyzer-pass/codeyzer-pass', '--gizli']));
  });

  it.runIf(posix)('kabuk eski süreç yoksa komutu hemen başlatır', async () => {
    const result = await run(waitThenExec(99_999_999, ['/bin/echo', 'tamam']));
    expect(result.output).toBe('tamam');
  });

  it.runIf(posix)('kabuk eski süreç çıkana kadar bekler, sonra komutu başlatır', async () => {
    const old = spawn('sleep', ['0.6']);
    const result = await run(waitThenExec(old.pid ?? 0, ['/bin/echo', 'tamam']));
    expect(result.output).toBe('tamam');
    expect(result.ms).toBeGreaterThanOrEqual(400);
  });
});
