import { closeSync, openSync, statSync } from 'node:fs';

/**
 * Linux'ta süreçlerin belleği (MASAUSTU_LINUX.md 7.10). Paketteki program, süreçleri dökülemez yapan kütüphaneyle
 * (desktop/linux/dokulemez.c) açılır: aynı kullanıcının programı /proc/<pid>/mem ya da ptrace ile açık kasanın belleğini
 * okuyamaz. Kütüphane yalnız Chromium'un setuid korumalı alanı kullanılabiliyorsa koruma açar; açamadıysa (chrome-sandbox
 * setuid root değil, no_new_privs açık, geliştirme çalıştırması) uygulama yine açılır, durum günlüğe yazılır. Kullanıcıya
 * gösterilmez (ARAYUZ_KURALLARI.md 5.11): normal kurulumda koruma vardır.
 */

/** Uygulamanın bir süreci (app.getAppMetrics'ten). */
export interface AppProcess {
  pid: number;
  type: string;
}

/**
 * Bu süreç dökülemez mi: dökülemez sürecin /proc dosyalarının sahibi root olur. Root olarak çalışan uygulamada (sahip
 * her zaman root) bilinemez, false.
 */
export function selfUndumpable(ownerOf: (file: string) => number = (file) => statSync(file).uid, uid = process.getuid?.()): boolean {
  try {
    return uid !== undefined && uid !== 0 && ownerOf('/proc/self/mem') === 0;
  } catch {
    return false;
  }
}

/** Sürecin belleği bu süreçten açılabiliyor mu (yalnız açılır, okunmaz). */
export function memoryOpens(pid: number): boolean {
  try {
    closeSync(openSync(`/proc/${pid}/mem`, 'r'));
    return true;
  } catch {
    return false;
  }
}

/**
 * Belleği açılabilen süreçlerin türleri. Ana süreç kendi belleğini her zaman açar: onun için dökülebilirliğine bakılır.
 * Ana süreç arayüz süreçlerinin atasıdır: Yama'nın ptrace_scope 1 ayarında başka bir program dökülebilir süreci de
 * açamazdı; burada açılan süreç ptrace_scope 0 olan sistemde (Fedora) aynı kullanıcının her programına açıktır.
 */
export function readableProcesses(processes: readonly AppProcess[], self: { pid: number; undumpable: boolean }, opens: (pid: number) => boolean): string[] {
  return processes.filter(({ pid }) => (pid === self.pid ? !self.undumpable : opens(pid))).map(({ type }) => type);
}

/** Günlük satırı. */
export function memoryReport(readable: readonly string[]): string {
  if (readable.length === 0) return '[bellek] uygulamanın süreçleri dökülemez: aynı kullanıcının programları belleklerini okuyamaz';
  return (
    `[bellek] şu süreçler dökülebilir, aynı kullanıcının programları belleklerini okuyabilir: ${[...new Set(readable)].join(', ')} ` +
    "(paket dışında açılış, chrome-sandbox'ın setuid root olmaması ya da no_new_privs; MASAUSTU_LINUX.md 7.10)"
  );
}
