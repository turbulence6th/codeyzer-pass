// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { APPROVAL_NOT_READY, approvalAnswerOf, PendingApprovals } from '../../../desktop/src/extensionApproval';

afterEach(() => {
  vi.useRealTimers();
});

describe('Tarayıcı onayı arayüz hazır olmadan gelirse (CHROME_EKLENTISI.md 6.6)', () => {
  it('arayüzün cevabı: yalnız true onaydır, hazır değil ayrıca tanınır', () => {
    expect(approvalAnswerOf(true)).toBe(true);
    expect(approvalAnswerOf(false)).toBe(false);
    expect(approvalAnswerOf(undefined)).toBe(false);
    expect(approvalAnswerOf('true')).toBe(false);
    expect(approvalAnswerOf(APPROVAL_NOT_READY)).toBe(APPROVAL_NOT_READY);
  });

  it('onay penceresi kurulmadan gelen istek bekletilir, pencere kurulunca sorulur (ret sayılmaz)', async () => {
    vi.useFakeTimers();
    const giden: Array<[string, unknown]> = [];
    const bekleyen = new PendingApprovals<string>((id, cevap) => giden.push([id, cevap]), 20_000);

    bekleyen.ask('1', 'Chrome');
    await vi.advanceTimersByTimeAsync(5_000);
    expect(giden).toEqual([]);

    const sorulan: string[] = [];
    bekleyen.setHandler(async (onay) => {
      sorulan.push(onay);
      return true;
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(sorulan).toEqual(['Chrome']);
    expect(giden).toEqual([['1', true]]);
    // Süre dolunca ikinci cevap gitmez
    await vi.advanceTimersByTimeAsync(30_000);
    expect(giden).toEqual([['1', true]]);
  });

  it('pencere süresinde kurulmazsa "hazır değil" döner, reddedildi değil', async () => {
    vi.useFakeTimers();
    const giden: Array<[string, unknown]> = [];
    const bekleyen = new PendingApprovals<string>((id, cevap) => giden.push([id, cevap]), 20_000);
    bekleyen.ask('1', 'Chrome');
    await vi.advanceTimersByTimeAsync(20_000);
    expect(giden).toEqual([['1', APPROVAL_NOT_READY]]);
    // Sonradan kurulan pencere eski isteği sormaz
    const sorulan: string[] = [];
    bekleyen.setHandler(async (onay) => {
      sorulan.push(onay);
      return true;
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(sorulan).toEqual([]);
  });

  it('pencere kuruluyken doğrudan sorar; cevap hatası ya da true olmayan cevap redtir', async () => {
    const giden: Array<[string, unknown]> = [];
    const bekleyen = new PendingApprovals<string>((id, cevap) => giden.push([id, cevap]), 20_000);
    bekleyen.setHandler(async (onay) => {
      if (onay === 'hata') throw new Error('x');
      return onay === 'evet';
    });
    bekleyen.ask('1', 'evet');
    bekleyen.ask('2', 'hayir');
    bekleyen.ask('3', 'hata');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(giden).toEqual([
      ['1', true],
      ['2', false],
      ['3', false],
    ]);
  });

  it('pencere kaldırılınca (ekran değişti) yeni istek yine bekletilir', async () => {
    vi.useFakeTimers();
    const giden: Array<[string, unknown]> = [];
    const bekleyen = new PendingApprovals<string>((id, cevap) => giden.push([id, cevap]), 20_000);
    bekleyen.setHandler(async () => true);
    bekleyen.setHandler(undefined);
    bekleyen.ask('1', 'Chrome');
    await vi.advanceTimersByTimeAsync(1_000);
    expect(giden).toEqual([]);
    bekleyen.setHandler(async () => false);
    await vi.advanceTimersByTimeAsync(0);
    expect(giden).toEqual([['1', false]]);
  });

  it('süresi dolan onay (ana süreç beklemeyi bıraktı) açık onay penceresini kapatır; sonra gelen cevap gitmez', async () => {
    const giden: Array<[string, unknown]> = [];
    const bekleyen = new PendingApprovals<string>((id, cevap) => giden.push([id, cevap]), 20_000);
    const kapanan: string[] = [];
    let cevapla: ((onay: boolean) => void) | undefined;
    bekleyen.setHandler(
      (onay, bitince) =>
        new Promise<boolean>((resolve) => {
          cevapla = resolve;
          bitince(() => kapanan.push(onay));
        })
    );
    bekleyen.ask('1', 'Chrome');
    bekleyen.cancel('1');
    expect(kapanan).toEqual(['Chrome']);
    cevapla?.(true);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(giden).toEqual([]);
    // Bilinmeyen ya da cevaplanmış istek için bir şey olmaz
    bekleyen.cancel('1');
    bekleyen.cancel('yok');
    expect(kapanan).toEqual(['Chrome']);
  });

  it('pencere kurulmadan süresi dolan istek sonradan sorulmaz, "hazır değil" de gitmez', async () => {
    vi.useFakeTimers();
    const giden: Array<[string, unknown]> = [];
    const bekleyen = new PendingApprovals<string>((id, cevap) => giden.push([id, cevap]), 20_000);
    bekleyen.ask('1', 'Chrome');
    bekleyen.cancel('1');
    const sorulan: string[] = [];
    bekleyen.setHandler(async (onay) => {
      sorulan.push(onay);
      return true;
    });
    await vi.advanceTimersByTimeAsync(30_000);
    expect(sorulan).toEqual([]);
    expect(giden).toEqual([]);
  });

  it('main.ts: süresi dolan onay arayüze bildirilir; köprü onay penceresini kapatır', () => {
    const main = readFileSync(path.join(__dirname, '..', '..', '..', 'desktop', 'src', 'main.ts'), 'utf8');
    const preload = readFileSync(path.join(__dirname, '..', '..', '..', 'desktop', 'src', 'preload.ts'), 'utf8');
    expect(main).toContain("if (channel === 'eklenti:onay' && !target.isDestroyed()) target.webContents.send('eklenti:onay-bitti', id);");
    expect(preload).toContain("ipcRenderer.on('eklenti:onay-bitti', (_event, id: string) => approvals.cancel(id));");
  });
});
