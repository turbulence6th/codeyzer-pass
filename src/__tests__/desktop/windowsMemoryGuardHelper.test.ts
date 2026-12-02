// @vitest-environment node
import { type ChildProcessWithoutNullStreams, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

// Yardımcının bellek koruması (desktop/windows/yardimci.cpp › bellek-bekcisi; MASAUSTU_WINDOWS.md 7.9), gerçek programla.
// Uygulamanın yerine küçük bir Node süreci bekçiyi başlatır (bekçinin üst süreci o olur); erişimi bu test, başka bir
// süreçten (PowerShell) yalnız tutamak isteyip kapatarak sınar: belleğe yazılmaz, iş parçacığı açılmaz. Yönetici SSH
// oturumunda bütün ayrıcalıklar açıktır (SeDebugPrivilege erişim listesini atlar): sınayan süreç ayrıcalıkları
// belirtecinden kaldırır (kapatmak yetmez: taskkill gibi araçlar SeDebugPrivilege'ı kendisi yeniden açıyordu, kaldırılan
// ayrıcalık açılamaz ve çocuk süreçlere de geçmez), aynı kullanıcının sıradan bir programı gibi olur (yöneticiler grubu
// sahip sayılır, OWNER RIGHTS onu da kısar).
const HELPER = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../desktop/out/yardimci/Codeyzer Pass Helper.exe');

const PROCESS_TERMINATE = 0x0001;
const PROCESS_CREATE_THREAD = 0x0002;
const PROCESS_VM_OPERATION = 0x0008;
const PROCESS_VM_READ = 0x0010;
const PROCESS_VM_WRITE = 0x0020;
const PROCESS_DUP_HANDLE = 0x0040;
const PROCESS_SET_INFORMATION = 0x0200;
const PROCESS_SUSPEND_RESUME = 0x0800;
const PROCESS_QUERY_INFORMATION = 0x0400;
const PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;
const READ_CONTROL = 0x20000;
const WRITE_DAC = 0x40000;
const SYNCHRONIZE = 0x100000;
const THREAD_SET_CONTEXT = 0x0010;
const THREAD_SUSPEND_RESUME = 0x0002;
const THREAD_QUERY_LIMITED_INFORMATION = 0x0800;

const KAPALI = { PROCESS_QUERY_INFORMATION, PROCESS_VM_READ, PROCESS_VM_WRITE: PROCESS_VM_WRITE | PROCESS_VM_OPERATION, PROCESS_CREATE_THREAD, PROCESS_DUP_HANDLE, PROCESS_SET_INFORMATION, PROCESS_SUSPEND_RESUME, READ_CONTROL, WRITE_DAC };
const ACIK = { PROCESS_QUERY_LIMITED_INFORMATION, SYNCHRONIZE, PROCESS_TERMINATE };

/** Her süreç için her hak: açılabildi mi; iş parçacıkları için açılabilen ve toplam sayı. */
type Erisim = Record<number, { haklar: Record<string, boolean>; isParcaciklari: Record<string, [number, number]> }>;

const PROBE = `
param([string]$Pids, [string]$SurecHaklari, [string]$IsParcacigiHaklari)
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class CzErisim {
  [DllImport("kernel32.dll", SetLastError=true)] static extern IntPtr OpenProcess(uint a, bool i, int p);
  [DllImport("kernel32.dll", SetLastError=true)] static extern IntPtr OpenThread(uint a, bool i, int t);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  [DllImport("kernel32.dll")] static extern IntPtr GetCurrentProcess();
  [DllImport("advapi32.dll", SetLastError=true)] static extern bool OpenProcessToken(IntPtr p, uint a, out IntPtr t);
  [DllImport("advapi32.dll", SetLastError=true)] static extern bool AdjustTokenPrivileges(IntPtr t, bool hepsi, byte[] y, uint u, IntPtr o, IntPtr d);
  [DllImport("advapi32.dll", SetLastError=true, CharSet=CharSet.Unicode)] static extern bool LookupPrivilegeValue(string s, string n, out long l);
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool TerminateProcess(IntPtr h, uint c);
  // Erişim listesini atlatan ayrıcalıklar belirteçten kaldırılır (SE_PRIVILEGE_REMOVED): yeniden açılamaz, çocuğa geçmez
  public static void Ayricaliksiz() {
    IntPtr t; if (!OpenProcessToken(GetCurrentProcess(), 0x28, out t)) return;
    foreach (var ad in new[] { "SeDebugPrivilege", "SeTakeOwnershipPrivilege", "SeRestorePrivilege", "SeBackupPrivilege", "SeSecurityPrivilege", "SeRelabelPrivilege" }) {
      long luid; if (!LookupPrivilegeValue(null, ad, out luid)) continue;
      var tp = new byte[16]; BitConverter.GetBytes(1).CopyTo(tp, 0); BitConverter.GetBytes(luid).CopyTo(tp, 4); BitConverter.GetBytes(4).CopyTo(tp, 12);
      AdjustTokenPrivileges(t, false, tp, 0, IntPtr.Zero, IntPtr.Zero);
    }
    CloseHandle(t);
  }
  // Kurulum paketinin yolu (desktop/windows/kurulum.nsh): yalnız sonlandırma hakkıyla aç ve sonlandır
  public static bool Sonlandir(int p) { IntPtr h = OpenProcess(0x0001, false, p); if (h == IntPtr.Zero) return false; bool ok = TerminateProcess(h, 1); CloseHandle(h); return ok; }
  public static bool Surec(int p, uint a) { IntPtr h = OpenProcess(a, false, p); if (h == IntPtr.Zero) return false; CloseHandle(h); return true; }
  public static bool IsParcacigi(int t, uint a) { IntPtr h = OpenThread(a, false, t); if (h == IntPtr.Zero) return false; CloseHandle(h); return true; }
}
"@
[CzErisim]::Ayricaliksiz()
# Haklar "ad:deger,ad:deger" (komut satırında JSON'un tırnakları düşer)
function Ayir([string]$metin) { $h = @{}; foreach ($p in ($metin -split ',')) { $a, $d = $p -split ':'; $h[$a] = [uint32]$d }; $h }
$haklar = Ayir $SurecHaklari
$isHaklari = Ayir $IsParcacigiHaklari
$sonuc = @{}
foreach ($p in ($Pids -split ',')) {
  $h = @{}; foreach ($ad in $haklar.Keys) { $h[$ad] = [CzErisim]::Surec([int]$p, $haklar[$ad]) }
  $t = @{}
  $surec = Get-Process -Id ([int]$p) -ErrorAction SilentlyContinue
  foreach ($ad in $isHaklari.Keys) {
    $acilan = 0; $toplam = 0
    if ($surec) { foreach ($i in $surec.Threads) { $toplam++; if ([CzErisim]::IsParcacigi([int]$i.Id, $isHaklari[$ad])) { $acilan++ } } }
    $t[$ad] = @($acilan, $toplam)
  }
  $sonuc[$p] = @{ haklar = $h; isParcaciklari = $t }
}
[Console]::Out.Write(($sonuc | ConvertTo-Json -Depth 5 -Compress))
`;

/** Uygulamanın yerine: bekçiyi başlatır, satırlarını iletir; komutla çocuk süreç açar. */
const UYGULAMA = `
const { spawn } = require('node:child_process');
const readline = require('node:readline');
const bekci = spawn(process.argv[2], ['bellek-bekcisi'], { stdio: ['pipe', 'pipe', 'inherit'] });
console.log('uygulama ' + process.pid + ' ' + bekci.pid);
readline.createInterface({ input: bekci.stdout }).on('line', (line) => console.log('bekci ' + line));
bekci.on('exit', (code) => console.log('bekci-bitti ' + code));
const cocuklar = [];
readline.createInterface({ input: process.stdin }).on('line', (line) => {
  if (line === 'tara') bekci.stdin.write('tara\\n');
  if (line === 'bekci-kapat') bekci.stdin.end();
  if (line === 'cocuk-node' || line === 'cocuk-baska') {
    const cocuk = line === 'cocuk-node'
      ? spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' })
      : spawn(process.env.ComSpec || 'cmd.exe', ['/c', 'ping -n 60 127.0.0.1 >nul'], { stdio: 'ignore' });
    cocuklar.push(cocuk);
    console.log(line + ' ' + cocuk.pid);
  }
});
process.on('exit', () => cocuklar.forEach((c) => c.kill()));
setInterval(() => {}, 1000);
`;

let klasor = '';
const temizlik: Array<() => void> = [];

beforeAll(() => {
  if (process.platform !== 'win32') return;
  klasor = mkdtempSync(path.join(tmpdir(), 'codeyzer-bellek-'));
  writeFileSync(path.join(klasor, 'erisim.ps1'), PROBE);
  writeFileSync(path.join(klasor, 'uygulama.cjs'), UYGULAMA);
  // Sınayıcının ayrıcalık kaldıran kısmı ve kapatma yolları: Windows PowerShell'in Stop-Process'i ve taskkill /F
  // (electron-builder'ın varsayılanı; ikisi de reddedilir), yalnız sonlandırma hakkı (kurulum paketimizin yolu,
  // desktop/windows/kurulum.nsh)
  writeFileSync(
    path.join(klasor, 'durdur.ps1'),
    `${PROBE.slice(PROBE.indexOf('Add-Type'), PROBE.indexOf('"@') + 2)}
[CzErisim]::Ayricaliksiz()
if ($args[1] -eq 'stop') { try { Stop-Process -Id ([int]$args[0]) -ErrorAction Stop; 'durdu' } catch { 'reddedildi' } }
elseif ($args[1] -eq 'taskkill') { & taskkill /F /PID $args[0] > $null 2>&1; if ($LASTEXITCODE -eq 0) { 'durdu' } else { 'reddedildi' } }
else { if ([CzErisim]::Sonlandir([int]$args[0])) { 'durdu' } else { 'reddedildi' } }
`,
  );
});
afterAll(() => {
  if (klasor) rmSync(klasor, { recursive: true, force: true });
});
afterEach(() => {
  temizlik.splice(0).forEach((temizle) => temizle());
});

const haklar = (liste: Record<string, number>) =>
  Object.entries(liste)
    .map(([ad, deger]) => `${ad}:${deger}`)
    .join(',');

function erisim(pids: number[]): Erisim {
  const sonuc = spawnSync(
    'powershell',
    [
      '-NoProfile',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      path.join(klasor, 'erisim.ps1'),
      pids.join(','),
      haklar({ ...KAPALI, ...ACIK }),
      haklar({ THREAD_SET_CONTEXT, THREAD_SUSPEND_RESUME, THREAD_QUERY_LIMITED_INFORMATION }),
    ],
    { encoding: 'utf8', timeout: 60_000 },
  );
  if (sonuc.status !== 0) throw new Error(sonuc.stderr);
  return JSON.parse(sonuc.stdout) as Erisim;
}

interface Uygulama {
  surec: ChildProcessWithoutNullStreams;
  satirlar: string[];
  bekle(desen: RegExp, ms?: number): Promise<RegExpMatchArray>;
  yaz(satir: string): void;
}

function uygulamaAc(): Uygulama {
  const surec = spawn(process.execPath, [path.join(klasor, 'uygulama.cjs'), HELPER], { stdio: ['pipe', 'pipe', 'pipe'] });
  temizlik.push(() => surec.kill());
  const satirlar: string[] = [];
  let parca = '';
  surec.stdout.setEncoding('utf8');
  surec.stdout.on('data', (veri: string) => {
    const bolunmus = (parca + veri).split(/\r?\n/);
    parca = bolunmus.pop() ?? '';
    satirlar.push(...bolunmus);
  });
  const bekle = async (desen: RegExp, ms = 15_000) => {
    const basla = Date.now();
    let kalan = 0;
    for (;;) {
      for (; kalan < satirlar.length; kalan++) {
        const eslesme = desen.exec(satirlar[kalan]);
        if (eslesme) {
          kalan++;
          return eslesme;
        }
      }
      if (Date.now() - basla > ms) throw new Error(`Beklenen satır gelmedi: ${desen} (${satirlar.join(' | ')})`);
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  };
  return { surec, satirlar, bekle: (desen, ms) => bekle(desen, ms), yaz: (satir) => surec.stdin.write(`${satir}\n`) };
}

/** Açılabilen kapalı haklar ve açılamayan açık haklar; sınanmayan hak hatadır (sınama sessizce bozulmasın). */
const sinanan = (sonuc: Erisim[number], ad: string) => {
  if (typeof sonuc.haklar[ad] !== 'boolean') throw new Error(`${ad} sınanmadı`);
  return sonuc.haklar[ad];
};
const kapali = (sonuc: Erisim[number]) => Object.keys(KAPALI).filter((ad) => sinanan(sonuc, ad));
const acik = (sonuc: Erisim[number]) => Object.keys(ACIK).filter((ad) => !sinanan(sonuc, ad));

describe.runIf(process.platform === 'win32' && existsSync(HELPER))('Windows yardımcısının bellek koruması (gerçek program)', () => {
  it('bekçi uygulamayı ve kendini korur: okuma, yazma, iş parçacığı, tutamak çoğaltma ve listeyi değiştirme kapanır; sorgu, bekleme ve sonlandırma açık kalır', async () => {
    const uygulama = uygulamaAc();
    const [, uygulamaPid, bekciPid] = (await uygulama.bekle(/^uygulama (\d+) (\d+)$/)).map(Number);
    await uygulama.bekle(/^bekci hazir \d+ \d+ 0$/);
    const sonuc = erisim([uygulamaPid, bekciPid]);
    for (const pid of [uygulamaPid, bekciPid]) {
      expect(kapali(sonuc[pid]), `${pid} açık kalan haklar`).toEqual([]);
      expect(acik(sonuc[pid]), `${pid} kapanan haklar`).toEqual([]);
      expect(sonuc[pid].isParcaciklari.THREAD_SET_CONTEXT[0], `${pid} SET_CONTEXT`).toBe(0);
      expect(sonuc[pid].isParcaciklari.THREAD_SUSPEND_RESUME[0], `${pid} SUSPEND_RESUME`).toBe(0);
      const [sorgulanan, toplam] = sonuc[pid].isParcaciklari.THREAD_QUERY_LIMITED_INFORMATION;
      expect(sorgulanan).toBe(toplam);
    }
  }, 60_000);

  it('sonradan doğan çocuk aynı programdansa taramada korunur; başka programın çocuğuna dokunulmaz', async () => {
    const uygulama = uygulamaAc();
    await uygulama.bekle(/^bekci hazir /);
    uygulama.yaz('cocuk-node');
    const ayni = Number((await uygulama.bekle(/^cocuk-node (\d+)$/))[1]);
    uygulama.yaz('cocuk-baska');
    const baska = Number((await uygulama.bekle(/^cocuk-baska (\d+)$/))[1]);
    uygulama.yaz('tara');
    await uygulama.bekle(/^bekci tarandi \d+ \d+ 0$/);
    const sonuc = erisim([ayni, baska]);
    expect(kapali(sonuc[ayni])).toEqual([]);
    expect(sonuc[baska].haklar.PROCESS_VM_READ).toBe(true);
    expect(sonuc[baska].haklar.WRITE_DAC).toBe(true);
  }, 60_000);

  it('her "tara" isteğine bir "tarandi" ile cevap verir', async () => {
    const uygulama = uygulamaAc();
    await uygulama.bekle(/^bekci hazir /);
    uygulama.yaz('tara');
    uygulama.yaz('tara');
    await uygulama.bekle(/^bekci tarandi /);
    await uygulama.bekle(/^bekci tarandi /);
  }, 30_000);

  it('uygulama standart girişi kapatınca ya da kapanınca bekçi biter; korunan uygulamayı yalnız sonlandırma hakkı kapatır, Stop-Process ve taskkill kapatamaz (kurulum paketi)', async () => {
    const uygulama = uygulamaAc();
    await uygulama.bekle(/^bekci hazir /);
    uygulama.yaz('bekci-kapat');
    expect((await uygulama.bekle(/^bekci-bitti (\d+)$/))[1]).toBe('0');

    const ikinci = uygulamaAc();
    const bekciPid = Number((await ikinci.bekle(/^uygulama \d+ (\d+)$/))[1]);
    await ikinci.bekle(/^bekci hazir /);
    // Ayrıcalıksız: Stop-Process ve taskkill sonlandırmadan fazlasını ister, reddedilir; kurulum paketinin yolu kapatır
    const durdur = (yol: string) =>
      spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(klasor, 'durdur.ps1'), String(ikinci.surec.pid), yol], {
        encoding: 'utf8',
        timeout: 60_000,
      }).stdout.trim();
    expect(durdur('stop')).toBe('reddedildi');
    expect(durdur('taskkill')).toBe('reddedildi');
    expect(durdur('sonlandir')).toBe('durdu');
    const basla = Date.now();
    while (spawnSync('tasklist', ['/FI', `PID eq ${bekciPid}`, '/NH'], { encoding: 'utf8' }).stdout.includes(String(bekciPid))) {
      if (Date.now() - basla > 5000) throw new Error('Bekçi üst süreç kapanınca bitmedi');
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }, 30_000);

  it('tek seferlik kipler de kendini korur (anahtar ve parola taşırlar)', async () => {
    // pano-yaz standart girişi bekler: o sırada süreç açıktır
    const pano = spawn(HELPER, ['pano-yaz', '--gizli'], { stdio: ['pipe', 'pipe', 'ignore'] });
    temizlik.push(() => pano.kill());
    await new Promise((resolve) => setTimeout(resolve, 1000));
    const sonuc = erisim([pano.pid!]);
    expect(kapali(sonuc[pano.pid!])).toEqual([]);
    pano.stdin.end('');
  }, 30_000);
});
