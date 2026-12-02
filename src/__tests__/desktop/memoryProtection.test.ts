// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { memoryReport, readableProcesses, selfUndumpable } from '../../../desktop/src/linux/memoryProtection';

/**
 * Linux'ta süreçlerin belleği (MASAUSTU_LINUX.md 7.10): ana süreç kendi dökülemezliğini /proc/self/mem'in sahibinden,
 * diğer süreçlerinkini belleklerini açmayı deneyerek öğrenir ve günlüğe yazar. Gerçek süreçlerle deneme Linux'ta
 * (dokulemez.test.ts ve 7.10'daki ölçüm).
 */
describe('süreçlerin belleği', () => {
  it('dökülemez sürecin /proc dosyaları root\'un olur', () => {
    expect(selfUndumpable(() => 0, 1000)).toBe(true);
    expect(selfUndumpable(() => 1000, 1000)).toBe(false);
  });

  it('root olarak çalışan uygulamada ve /proc okunamazken dökülemez sayılmaz', () => {
    expect(selfUndumpable(() => 0, 0)).toBe(false);
    expect(
      selfUndumpable(() => {
        throw new Error('ENOENT');
      }, 1000)
    ).toBe(false);
  });

  const processes = [
    { pid: 10, type: 'Browser' },
    { pid: 11, type: 'Zygote' },
    { pid: 12, type: 'GPU' },
    { pid: 13, type: 'Tab' },
    { pid: 14, type: 'Tab' },
  ];

  it('ana süreç kendi belleğini her zaman açar: onun için dökülebilirliğine bakılır', () => {
    const opened: number[] = [];
    const opens = (pid: number) => {
      opened.push(pid);
      return false;
    };
    expect(readableProcesses(processes, { pid: 10, undumpable: true }, opens)).toEqual([]);
    expect(opened).toEqual([11, 12, 13, 14]);
    expect(readableProcesses(processes, { pid: 10, undumpable: false }, opens)).toEqual(['Browser']);
  });

  it('belleği açılabilen süreçler türleriyle, tekrarsız yazılır', () => {
    const readable = readableProcesses(processes, { pid: 10, undumpable: false }, (pid) => pid !== 12);
    expect(readable).toEqual(['Browser', 'Zygote', 'Tab', 'Tab']);
    expect(memoryReport(readable)).toContain('Browser, Zygote, Tab (');
  });

  it('hepsi kapalıysa tek satır, alarm dili yok', () => {
    expect(memoryReport([])).toBe('[bellek] uygulamanın süreçleri dökülemez: aynı kullanıcının programları belleklerini okuyamaz');
  });
});
