// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { loginCommand, loginItemRepair, parseRegValue } from '../../../desktop/src/windows/loginItem';

/**
 * Girişte başlatma kaydının bu kopyaya çevrilmesi (MASAUSTU_WINDOWS.md 7.9): 4.0.1'e kadar kurulum kullanıcının
 * klasöründeydi, 4.0.2'den beri Program Files'ta. Örnek çıktı Windows 11'deki 4.0.1 kurulumundan (3 Aralık 2026).
 */
const NAME = 'electron.app.Codeyzer Pass';
const OLD = 'C:\\Users\\turbu\\AppData\\Local\\Programs\\codeyzer-pass-desktop\\Codeyzer Pass.exe';
const NEW = 'C:\\Program Files\\Codeyzer Pass\\Codeyzer Pass.exe';
const QUERY = ['', 'HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', `    ${NAME}    REG_SZ    "${OLD}" --gizli`, '', ''].join('\r\n');

describe('Windows girişte başlatma kaydı', () => {
  it("komut Electron'un yazdığı biçimde: tırnaklı yol, ardından argümanlar", () => {
    expect(loginCommand(OLD, ['--gizli'])).toBe(`"${OLD}" --gizli`);
  });

  it('reg query çıktısından değeri adıyla okur', () => {
    expect(parseRegValue(QUERY, NAME)).toBe(`"${OLD}" --gizli`);
    expect(parseRegValue(QUERY, 'electron.app.Codeyzer')).toBeNull();
    expect(parseRegValue('', NAME)).toBeNull();
  });

  it('eski yolu gösteren kayıt bu kopyaya çevrilir', () => {
    expect(loginItemRepair(parseRegValue(QUERY, NAME), loginCommand(NEW, ['--gizli']))).toBe(`"${NEW}" --gizli`);
  });

  it('kayıt yoksa (kullanıcı kapattı) ya da zaten bu kopyayı gösteriyorsa dokunulmaz', () => {
    const expected = loginCommand(NEW, ['--gizli']);
    expect(loginItemRepair(null, expected)).toBeNull();
    expect(loginItemRepair('', expected)).toBeNull();
    expect(loginItemRepair(expected, expected)).toBeNull();
  });
});
