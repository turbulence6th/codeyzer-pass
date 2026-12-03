// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseGuardLine, splitLines, SweepWaiters } from '../../../desktop/src/windows/memoryGuard';

const DESKTOP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../desktop');
const kaynak = (dosya: string) => readFileSync(path.join(DESKTOP, dosya), 'utf8');

describe('bellek bekçisinin satırları (memoryGuard.ts)', () => {
  it('hazır ve tarandı satırlarını sayılarıyla okur, başka satırı tanımaz', () => {
    expect(parseGuardLine('hazir 4 120 0')).toEqual({ kind: 'hazir', processes: 4, threads: 120, failed: 0 });
    expect(parseGuardLine('tarandi 5 2 1\r')).toEqual({ kind: 'tarandi', processes: 5, threads: 2, failed: 1 });
    for (const satir of ['', 'tarandi', 'tarandi 1 2', 'tarandi -1 0 0', 'hata:x', 'tarandi 1 2 3 4', 'TARANDI 1 2 3']) {
      expect(parseGuardLine(satir), satir).toBeUndefined();
    }
  });

  it('çıktıyı satırlara böler, yarım kalan satırı bir sonraki parçaya bırakır', () => {
    expect(splitLines('hazir 1 2 0\r\ntaran')).toEqual({ lines: ['hazir 1 2 0'], rest: 'taran' });
    expect(splitLines('taran' + 'di 1 0 0\r\n')).toEqual({ lines: ['tarandi 1 0 0'], rest: '' });
  });
});

describe('taramayı bekleyenler (SweepWaiters)', () => {
  afterEach(() => vi.useRealTimers());

  it('cevaplar istek sırasıyla gider', async () => {
    const bekleyenler = new SweepWaiters();
    const ilk = bekleyenler.add(1000);
    const ikinci = bekleyenler.add(1000);
    bekleyenler.answer();
    expect(await ilk).toBe(true);
    expect(bekleyenler.size).toBe(1);
    bekleyenler.answer();
    expect(await ikinci).toBe(true);
  });

  it('cevap gelmezse süre dolunca false döner (kilit açmayı engellemez)', async () => {
    vi.useFakeTimers();
    const bekleyenler = new SweepWaiters();
    const sonuc = bekleyenler.add(3000);
    vi.advanceTimersByTime(3000);
    expect(await sonuc).toBe(false);
    expect(bekleyenler.size).toBe(0);
    // Geç gelen cevap kimseyi bozmaz
    bekleyenler.answer();
  });

  it('bekçi kapanınca bekleyenlerin hepsi false alır', async () => {
    const bekleyenler = new SweepWaiters();
    const sonuclar = [bekleyenler.add(1000), bekleyenler.add(1000)];
    bekleyenler.failAll();
    expect(await Promise.all(sonuclar)).toEqual([false, false]);
  });
});

/**
 * Kaynak denetimi: erişim listesinin içeriği ve bekçinin bağlandığı yerler. Gerçek davranış Windows'ta gerçek programla
 * sınanır (windowsMemoryGuardHelper.test.ts).
 */
describe('bellek korumasının kaynağı', () => {
  const yardimci = kaynak('windows/yardimci.cpp');
  const main = kaynak('src/main.ts');

  it('kullanıcıya, sahibe (OWNER RIGHTS) ve yükseltilmiş yöneticilere (BA) yalnız bekleme, sınırlı sorgu ve sonlandırma kalır; SYSTEM tam', () => {
    expect(yardimci).toContain('kProcessAllowed = SYNCHRONIZE | PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_TERMINATE;');
    expect(yardimci).toContain('kThreadAllowed = SYNCHRONIZE | THREAD_QUERY_LIMITED_INFORMATION;');
    // BA: başka bir Windows hesabının Program Files'taki kurulumu bu hesapta açık kalan uygulamayı bulup kapatabilsin
    // (MASAUSTU_WINDOWS.md 7.9, Kurulum); yalnız yükseltilmiş belirteçte geçerli, belleğe erişim vermez
    expect(yardimci).toContain(
      'std::wstring(L"D:P(A;;") + full + L";;;SY)(A;;" + limited + L";;;" + sid + L")(A;;" + limited + L";;;OW)(A;;" + limited + L";;;BA)"'
    );
  });

  it('her kip açılışta kendini korur, köprünün iş parçacıkları da', () => {
    expect(yardimci).toMatch(/int wmain\([^)]*\) \{\n(?:\s*\/\/[^\n]*\n)*\s*guard_self\(\);/);
    for (const islev of ['static void forward(', 'static void read_app_replies(', 'static void serve_connection(']) {
      const govde = yardimci.slice(yardimci.indexOf(islev));
      expect(govde.slice(govde.indexOf('{') + 1).trimStart().startsWith('guard_current_thread();'), islev).toBe(true);
    }
  });

  it('ana süreç bekçiyi açılışta başlatır ve sırları arayüze vermeden önce bir tarama bekler', () => {
    expect(main).toMatch(/process\.platform === 'win32'\) \{\n\s*memoryGuard = new MemoryGuard\(WINDOWS_HELPER\);\n\s*memoryGuard\.start\(\);/);
    expect(main.indexOf('memoryGuard.start()')).toBeLessThan(main.indexOf('app.whenReady().then(start)'));
    for (const kanal of ["'sir:oku'", "'sir:arka-oku'", "'sir:yaz'"]) {
      const govde = main.slice(main.indexOf(`handle(${kanal}`));
      expect(govde.slice(0, govde.indexOf('});')), kanal).toContain('await memoryGuard?.sweep();');
    }
    // Yeni arayüz süreci bekçinin aralığını beklemeden korunur
    expect(main).toContain("win.webContents.on('did-start-loading', () => void memoryGuard?.sweep());");
  });

  it('kurulum paketi açık uygulamayı yalnız sonlandırma hakkıyla bulur ve kapatır (korunan süreç fazlasını vermez)', () => {
    const paket = JSON.parse(kaynak('package.json')) as { build: { nsis: { include?: string } } };
    expect(paket.build.nsis.include).toBe('windows/kurulum.nsh');
    const nsh = kaynak('windows/kurulum.nsh');
    const kod = nsh
      .split('\n')
      .filter((satir) => !satir.replace('\ufeff', '').trimStart().startsWith(';'))
      .join('\n');
    expect(kod).toContain('!macro customCheckAppRunning');
    // Süreçler adıyla listelenir (açılmadan); sayarken sınırlı sorgu, kapatırken yalnız sonlandırma hakkı
    expect(kod).toContain('kernel32::CreateToolhelp32Snapshot(i 2, i 0)');
    expect(kod).toContain('kernel32::OpenProcess(i 0x1000, i 0, i r4)');
    expect(kod).toContain('kernel32::OpenProcess(i 0x0001, i 0, i r4)');
    expect(kod).toContain('kernel32::TerminateProcess(p r6, i 1)');
    // Kullanıcıya sorulur, kapanmazsa elle kapatması istenir; yardımcılar da kapatılır
    expect(kod).toContain('"$(appRunning)"');
    expect(kod).toContain('"$(appCannotBeClosed)"');
    expect(kod).toContain('!insertmacro CZ_PROCESSES "Codeyzer Pass Helper.exe" 1 $R0');
    // Korunan süreçte sıradan kullanıcıya reddedilen araçlar kullanılmaz (bütün hakları ya da belleği okumayı isterler)
    for (const arac of ['Stop-Process', 'Get-CimInstance', 'tasklist', 'taskkill', 'nsProcess', '_CHECK_APP_RUNNING']) expect(kod, arac).not.toContain(arac);
  });
});
