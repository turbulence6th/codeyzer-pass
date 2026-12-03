// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { developmentRun, launchViolations } from '../../../desktop/src/launchGuard';

/**
 * Paketli uygulamanın açılış argümanları (inceleme bulgusu H2): yalnız kendi argümanları kabul edilir. Chromium tek tireli,
 * Windows'ta / ile başlayan ve büyük harfli yazımları da anahtar sayar; eski denetim yalnız `--remote-debugging-…`
 * yazımına bakıyordu. Geliştirme çalıştırması yalnız varsayılan uygulamayla (`electron .`) olur (H3).
 */
describe('açılış argümanları', () => {
  it.each([
    [[]],
    [['--gizli']],
    [['--profil=b']],
    [['--gizli', '--profil=deneme-2']],
    // Windows kurulumu güncellemeden sonra uygulamayı böyle açar (electron-builder › StartApp); tanınmayınca açılmıyordu
    [['--updated']],
    [['codeyzer-pass://eslestir?k=1']],
    [['otpauth://totp/Ornek:deniz?secret=JBSWY3DPEHPK3PXP']],
    [['otpauth-migration://offline?data=CgYKBA']],
    [['OTPAUTH://totp/x']],
  ])('uygulamanın kendi argümanları kabul edilir: %j', (args) => {
    expect(launchViolations(args, 'darwin')).toEqual([]);
    expect(launchViolations(args, 'win32')).toEqual([]);
    expect(launchViolations(args, 'linux')).toEqual([]);
  });

  it.each([
    '--remote-debugging-port=9222',
    '-remote-debugging-port=9222',
    '--remote-debugging-pipe',
    '--REMOTE-DEBUGGING-PORT=9222',
    '--load-extension=/tmp/x',
    '--proxy-server=127.0.0.1:8080',
    '--ssl-key-log-file=/tmp/anahtar',
    '--ignore-certificate-errors',
    '--',
  ])('tanınmayan anahtar açılışı durdurur: %s', (arg) => {
    for (const platform of ['darwin', 'win32', 'linux'] as const) expect(launchViolations(['--gizli', arg], platform)).toEqual([arg]);
  });

  it('geliştirme bayrakları paketli uygulamada tanınmaz: test kipi, yerel sunucu, köprü kaydı', () => {
    expect(launchViolations(['--uctan-uca', '--profil=uctan-uca-x', '--gelistirme', '--kopru-kaydi'], 'darwin')).toEqual(['--uctan-uca', '--gelistirme', '--kopru-kaydi']);
  });

  it('geçersiz profil adı ve değer alan gizli açılış kabul edilmez', () => {
    expect(launchViolations(['--profil=../kasa', '--profil=', '--gizli=1', '--updated=1', '--UPDATED'], 'linux')).toEqual(['--profil=../kasa', '--profil=', '--gizli=1', '--updated=1', '--UPDATED']);
  });

  it("Windows'ta / ile başlayan anahtar da anahtardır; diğer sistemlerde konum argümanıdır", () => {
    expect(launchViolations(['/remote-debugging-port=9222'], 'win32')).toEqual(['/remote-debugging-port=9222']);
    expect(launchViolations(['/remote-debugging-port=9222'], 'darwin')).toEqual([]);
  });

  it("macOS'ta Finder'ın süreç seri numarası kabul edilir, başka sistemde edilmez", () => {
    expect(launchViolations(['-psn_0_12345'], 'darwin')).toEqual([]);
    expect(launchViolations(['-psn_0_12345'], 'win32')).toEqual(['-psn_0_12345']);
  });

  it('geliştirme çalıştırması yalnız varsayılan uygulamayla: process.defaultApp true', () => {
    expect(developmentRun(true)).toBe(true);
    expect(developmentRun(undefined)).toBe(false);
    expect(developmentRun(false)).toBe(false);
  });
});
