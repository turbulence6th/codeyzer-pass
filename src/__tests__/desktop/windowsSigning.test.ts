// @vitest-environment node
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it } from 'vitest';

/**
 * Windows paketinin imzası (desktop/derleme/windows-imza.cjs; inceleme bulgusu H23): IV sertifikası YubiKey'de, her signtool
 * süreci bir PIN ister. Uygulama klasöründeki dosyalar ve electron-builder'ın imzalamadığı yardımcı tek süreçte imzalanır;
 * imzasız ya da zaman damgasız paket çıkmaz. Burada signtool ve imza okuyucu sahtedir.
 */
type Signature = { thumbprint: string | null; timestamped: boolean };
interface Signing {
  CERT_SHA1: string;
  isSigningEnabled(env: Record<string, string | undefined>): boolean;
  ownInstallSigning(development: boolean, env: Record<string, string | undefined>): boolean;
  batchFiles(appOutDir: string, deferred: string[], exists: (file: string) => boolean): string[];
  rememberAppOutDir(dir: string): void;
  sign(configuration: { path: string }): Promise<void>;
  afterSign(context: { electronPlatformName: string; appOutDir: string }): Promise<void>;
  __setTestHooks(hooks: { runner?: (args: string[]) => number; exists?: (file: string) => boolean; env?: Record<string, string | undefined>; readSignatures?: (files: string[]) => Signature[] }): void;
}
const signing = createRequire(import.meta.url)('../../../desktop/derleme/windows-imza.cjs') as Signing;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

const APP = 'C:\\paket\\win-unpacked';
const HELPER = `${APP}\\resources\\Codeyzer Pass Helper.exe`;
let calls: string[][] = [];
let signatures: (files: string[]) => Signature[];

beforeEach(() => {
  calls = [];
  signatures = (files) => files.map(() => ({ thumbprint: signing.CERT_SHA1.toUpperCase(), timestamped: true }));
  signing.__setTestHooks({
    runner: (args) => {
      calls.push(args);
      return 0;
    },
    exists: () => true,
    env: { CZ_WIN_SIGN: '1' },
    readSignatures: (files) => signatures(files),
  });
  signing.rememberAppOutDir(APP);
});

describe('Windows paketinin imzası', () => {
  it('imza kapalıyken (CZ_WIN_SIGN yok) hiçbir şey imzalanmaz', async () => {
    signing.__setTestHooks({ env: {} });
    await signing.sign({ path: `${APP}\\Codeyzer Pass.exe` });
    await signing.afterSign({ electronPlatformName: 'win32', appOutDir: APP });
    expect(calls).toEqual([]);
    expect(signing.isSigningEnabled({})).toBe(false);
  });

  it('uygulama klasöründekiler ve yardımcı tek signtool sürecinde (1 PIN); kurucu kendi anında', async () => {
    await signing.sign({ path: `${APP}\\Codeyzer Pass.exe` });
    await signing.sign({ path: `${APP}\\resources\\elevate.exe` });
    expect(calls).toEqual([]);
    await signing.afterSign({ electronPlatformName: 'win32', appOutDir: APP });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.slice(0, 2)).toEqual(['sign', '/sha1']);
    expect(calls[0]).toContain('/tr');
    expect(calls[0]!.slice(-3)).toEqual([`${APP}\\Codeyzer Pass.exe`, `${APP}\\resources\\elevate.exe`, HELPER]);
    await signing.sign({ path: 'C:\\paket\\Codeyzer Pass Kurulum 4.0.0.exe' });
    expect(calls).toHaveLength(2);
    expect(calls[1]!.at(-1)).toBe('C:\\paket\\Codeyzer Pass Kurulum 4.0.0.exe');
  });

  it('yardımcı pakette yoksa paket çıkmaz (imzasız yardımcıyla Chrome köprüsü çalışmazdı)', () => {
    expect(() => signing.batchFiles(APP, [], () => false)).toThrow(/pakette yok/);
  });

  it('imza yayın ölçütünde değilse (imzasız, başka imzacı, zaman damgasız) paket çıkmaz', async () => {
    for (const wrong of [{ thumbprint: null, timestamped: false }, { thumbprint: 'ABCDEF', timestamped: true }, { thumbprint: signing.CERT_SHA1, timestamped: false }]) {
      signatures = (files) => files.map(() => wrong);
      await expect(signing.sign({ path: 'C:\\paket\\kurulum.exe' })).rejects.toThrow(/yayın ölçütünde değil/);
    }
  });

  it('signtool başarısızsa (PIN girilmedi, YubiKey yok) sebebi söyler', async () => {
    signing.__setTestHooks({ runner: () => 1 });
    await expect(signing.sign({ path: 'C:\\paket\\kurulum.exe' })).rejects.toThrow(/YubiKey/);
  });
});

/**
 * Geliştiricinin kendi kurulumu (kullanıcının isteği, 1 Aralık 2026: "dev ortamında sadece benim için test imzası da kabul
 * ettir"): CZ_GELISTIRME_EKLENTISI=1 ile IV imzası olmadan derlenen pakette yardımcı geliştirme sertifikasıyla (Codeyzer
 * Test) imzalanır ve onu da kabul eder; Chrome köprüsü YubiKey'siz çalışır. Dağıtılan (IV imzalı) pakette asla.
 */
describe('kendi kurulumunda geliştirme imzası', () => {
  const read = (...parts: string[]) => readFileSync(path.join(ROOT, ...parts), 'utf8');

  it('yalnız CZ_GELISTIRME_EKLENTISI=1 ile, IV imzası ve geliştirme çalıştırması dışında açılır', () => {
    expect(signing.ownInstallSigning(false, { CZ_GELISTIRME_EKLENTISI: '1' })).toBe(true);
    expect(signing.ownInstallSigning(false, {})).toBe(false);
    expect(signing.ownInstallSigning(false, { CZ_GELISTIRME_EKLENTISI: '0' })).toBe(false);
    // IV imzalı paket dağıtılabilir: geliştirme imzasını tanımaz
    expect(signing.ownInstallSigning(false, { CZ_GELISTIRME_EKLENTISI: '1', CZ_WIN_SIGN: '1' })).toBe(false);
    // Geliştirme çalıştırması zaten GELISTIRME ile derlenir
    expect(signing.ownInstallSigning(true, { CZ_GELISTIRME_EKLENTISI: '1' })).toBe(false);
  });

  it('yardımcı geliştirme sertifikasını yalnız GELISTIRME ya da KENDI_KURULUMU ile tanır (desktop/windows/yardimci.cpp)', () => {
    const helper = read('desktop', 'windows', 'yardimci.cpp');
    const signers = /constexpr std::wstring_view kOwnSigners\[\] = \{([\s\S]*?)\};/.exec(helper)?.[1] ?? '';
    const guarded = /#if defined\(GELISTIRME\) \|\| defined\(KENDI_KURULUMU\)([\s\S]*?)#endif/.exec(signers)?.[1] ?? '';
    expect(guarded).toContain('L"Codeyzer Test"');
    expect(signers.replace(/#if[\s\S]*?#endif/g, '')).not.toContain('Codeyzer Test');
    // Chrome for Testing yalnız geliştirme derlemesinde: kendi kurulumu onu tanımaz
    expect(helper).not.toMatch(/KENDI_KURULUMU[^\n]*\n[^\n]*Chrome for Testing/);
  });

  it('derleme betiği kendi kurulumunda yardımcıyı KENDI_KURULUMU ile derler ve geliştirme sertifikasıyla imzalar', () => {
    const build = read('desktop', 'derleme', 'build.mjs');
    expect(build).toContain('const ownInstall = ownInstallSigning(development, process.env);');
    expect(build).toContain("${ownInstall ? '/DKENDI_KURULUMU ' : ''}");
    expect(build).toContain("if (development || ownInstall) signWindowsDevelopment(path.join(target, 'Codeyzer Pass Helper.exe'));");
  });
});

