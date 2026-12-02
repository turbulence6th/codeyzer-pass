import { execFile } from 'node:child_process';
import os from 'node:os';

/** Kurulumda önerilen cihaz adı: macOS'ta "Deniz'in MacBook Pro'su" gibi bilgisayar adı. */
export function computerName(): Promise<string> {
  if (process.platform !== 'darwin') {
    return Promise.resolve(hostName());
  }
  return new Promise((resolve) => {
    execFile('/usr/sbin/scutil', ['--get', 'ComputerName'], { timeout: 2000 }, (error, stdout) => {
      const name = String(stdout ?? '').trim();
      resolve(!error && name ? name : hostName());
    });
  });
}

function hostName(): string {
  return os.hostname().replace(/\.local$/, '') || 'Bilgisayar';
}
